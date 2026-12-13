import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { serverExchangeRates } from "../../../helpers/exchangeRates";
import { CURRENCIES } from "../../../constants";
import { listActivity, monthActivity, ACTIVITY_LIMIT } from "../helpers/activity";
import { reportContext, SCENARIO_NAMES } from "../helpers/context";
import { monthOf, previousMonth } from "../helpers/month";
import { planItems } from "../helpers/planItems";
import { planSummary } from "../helpers/planSummary";
import { runwaySummary } from "../helpers/runway";
import { worthSummary } from "../helpers/worth";
import { loadData } from "./loadData";
import { userIdOf } from "./verifyToken";
import { createRateLimiter } from "../../../helpers/rateLimit";

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;

const currency = z
  .enum(CURRENCIES)
  .optional()
  .describe("Report totals in this currency instead of the user's display currency.");
const scenario = z
  .enum(SCENARIO_NAMES)
  .optional()
  .describe(
    "How variable amounts (a range like 400–600) count: best, average or worst case. Defaults to the scenario saved in the app."
  );
const month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .optional()
  .describe("Calendar month as YYYY-MM. Defaults to the current month.");
const timeZone = z
  .string()
  .optional()
  .describe(
    "The user's IANA time zone (e.g. Europe/Stockholm), so each payment lands on the right day and month. Defaults to UTC."
  );
const domain = z
  .enum(["INCOME", "EXPENSE", "SAVING", "INVESTMENT", "DEBT"])
  .optional()
  .describe("Only this area of the app. Omit for all five.");

const report = { currency, scenario };

type ToolContext = { http?: { authInfo?: Parameters<typeof userIdOf>[0] } };

function reply(result: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(result) }],
    structuredContent: result,
  };
}

/** Each tool reads the caller's whole plan or activity, so calls are counted per user. */
const toolCalls = createRateLimiter({ limit: 30, windowMs: 60 * 1000 });

/** Runs a tool for the signed-in user; a failure is reported, never thrown at the client. */
async function forUser(
  ctx: ToolContext,
  name: string,
  run: (userId: string) => Promise<Record<string, unknown>>
) {
  const userId = userIdOf(ctx.http?.authInfo);
  if (!userId) {
    return { isError: true, content: [{ type: "text" as const, text: "Not signed in." }] };
  }
  if (!toolCalls.check(userId).ok) {
    return {
      isError: true,
      content: [{ type: "text" as const, text: "Too many requests. Wait a minute and try again." }],
    };
  }
  try {
    return reply(await run(userId));
  } catch (err) {
    console.error(`[mcp] ${name} failed:`, err);
    return {
      isError: true,
      content: [{ type: "text" as const, text: "Walleto couldn't read the data. Try again." }],
    };
  }
}

/** The read-only tools: the same figures the app's screens show, for the signed-in user. */
export function registerTools(server: McpServer) {
  server.registerTool(
    "get_plan_summary",
    {
      title: "Monthly plan summary",
      description:
        "The user's monthly plan in Walleto (the Dashboard): recurring income, expenses, savings, investments and debt payments as monthly amounts, what is left over, and the top expense categories. This is what is planned to happen each month, not what was actually paid.",
      inputSchema: z.object(report),
      annotations: READ_ONLY,
    },
    (args, ctx) =>
      forUser(ctx, "get_plan_summary", async (userId) => {
        const [data, rates] = await Promise.all([
          loadData(userId, ["plan", "categories", "tags", "methods", "accounts"]),
          serverExchangeRates(),
        ]);
        const { ctx: money, meta } = reportContext(data.user, rates, args);
        return { ...meta, ...planSummary(data, money) };
      })
  );

  server.registerTool(
    "list_plan_items",
    {
      title: "Plan items",
      description:
        "Every recurring item in the user's plan: name, area (income, expense, saving, investment, debt), category, amount and currency, how often it repeats, its monthly equivalent, next payment date, and for expenses whether it is essential. Use it to find subscriptions, the priciest items or what could be cancelled.",
      inputSchema: z.object({ domain, ...report }),
      annotations: READ_ONLY,
    },
    (args, ctx) =>
      forUser(ctx, "list_plan_items", async (userId) => {
        const [data, rates] = await Promise.all([
          loadData(userId, ["plan", "categories", "tags", "methods", "accounts"]),
          serverExchangeRates(),
        ]);
        const { ctx: money, meta } = reportContext(data.user, rates, args);
        const items = planItems(data, money, { domain: args.domain });
        return { ...meta, count: items.length, items };
      })
  );

  server.registerTool(
    "get_month_summary",
    {
      title: "Month activity summary",
      description:
        "What actually happened in one month (the Activity): real income, expenses, savings, investments and debt payments recorded in the ledger, compared with the month before and with the monthly plan, plus the top expense categories of that month.",
      inputSchema: z.object({ month, timeZone, ...report }),
      annotations: READ_ONLY,
    },
    (args, ctx) =>
      forUser(ctx, "get_month_summary", async (userId) => {
        const [data, rates] = await Promise.all([
          loadData(userId, ["plan", "transactions", "categories", "tags", "methods", "accounts"]),
          serverExchangeRates(),
        ]);
        const { ctx: money, meta } = reportContext(data.user, rates, args);
        const selected = args.month ?? monthOf(new Date(), args.timeZone);
        return {
          ...meta,
          ...monthActivity(data, money, {
            month: selected,
            previous: previousMonth(selected),
            timeZone: args.timeZone,
          }),
          plannedPerMonth: planSummary(data, money).monthly,
        };
      })
  );

  server.registerTool(
    "list_activity",
    {
      title: "Activity (transactions)",
      description:
        "The payments recorded in one month, newest first: date, name, area, category, amount and currency, the amount in the reporting currency, payment method, account, tags and note. Filter by area or search by text.",
      inputSchema: z.object({
        month,
        domain,
        search: z
          .string()
          .max(100)
          .optional()
          .describe("Only rows whose name, category, note or tags contain this text."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(ACTIVITY_LIMIT)
          .optional()
          .describe(`How many rows to return (default 50, at most ${ACTIVITY_LIMIT}).`),
        timeZone,
        ...report,
      }),
      annotations: READ_ONLY,
    },
    (args, ctx) =>
      forUser(ctx, "list_activity", async (userId) => {
        const [data, rates] = await Promise.all([
          loadData(userId, ["transactions", "categories", "tags", "methods", "accounts"]),
          serverExchangeRates(),
        ]);
        const { ctx: money, meta } = reportContext(data.user, rates, args);
        return {
          ...meta,
          ...listActivity(data, money, {
            month: args.month ?? monthOf(new Date(), args.timeZone),
            domain: args.domain,
            search: args.search,
            limit: args.limit,
            timeZone: args.timeZone,
          }),
        };
      })
  );

  server.registerTool(
    "get_net_worth",
    {
      title: "Net worth",
      description:
        "Where the user stands today (Worth): what the investment accounts and savings pockets are worth, minus what the debts still owe, with each account, pocket and debt listed (invested, value, gain, last check).",
      inputSchema: z.object({ currency }),
      annotations: READ_ONLY,
    },
    (args, ctx) =>
      forUser(ctx, "get_net_worth", async (userId) => {
        const [data, rates] = await Promise.all([
          loadData(userId, ["transactions", "categories", "accounts", "valuations"]),
          serverExchangeRates(),
        ]);
        const { ctx: money, meta } = reportContext(data.user, rates, args);
        return { ...meta, ...worthSummary(data, money, new Date()) };
      })
  );

  server.registerTool(
    "get_runway",
    {
      title: "Emergency runway",
      description:
        "How many months the user's cushion would last if their regular income stopped (Prospect's emergency mode): non-essential spending and contributions pause, savings (plus the investments the user counts as cash, severance and any unemployment benefit) pay essentials and debt. Lists the essentials kept and the non-essentials paused.",
      inputSchema: z.object(report),
      annotations: READ_ONLY,
    },
    (args, ctx) =>
      forUser(ctx, "get_runway", async (userId) => {
        const [data, rates] = await Promise.all([
          loadData(userId, ["plan", "transactions", "categories", "accounts", "valuations"]),
          serverExchangeRates(),
        ]);
        const { ctx: money, meta } = reportContext(data.user, rates, args);
        return { ...meta, ...runwaySummary(data, money, new Date()) };
      })
  );
}
