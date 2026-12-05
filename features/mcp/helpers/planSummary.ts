import { computeFlow, groupByCategory } from "../../../helpers/aggregations";
import type { MoneyContext } from "../../../helpers/aggregations";
import type { Domain, RecurrentTransaction } from "../../../types";
import type { WalletoData } from "../types";
import { money } from "./context";
import { nameResolvers } from "./lookups";

const DOMAINS: Domain[] = ["INCOME", "EXPENSE", "SAVING", "INVESTMENT", "DEBT"];

function byDomain(items: RecurrentTransaction[]) {
  const groups = Object.fromEntries(DOMAINS.map((d) => [d, []])) as unknown as Record<
    Domain,
    RecurrentTransaction[]
  >;
  for (const item of items) groups[item.domain]?.push(item);
  return groups;
}

function topCategories(
  items: RecurrentTransaction[],
  data: Pick<WalletoData, "categories" | "tags" | "methods" | "accounts">,
  ctx: MoneyContext,
  limit: number
) {
  const names = nameResolvers(data);
  const grouped = groupByCategory(items, ctx);
  const total = Object.values(grouped).reduce((a, b) => a + b, 0);
  return Object.entries(grouped)
    .map(([categoryId, amount]) => ({
      category: names.category(categoryId) ?? "Unknown category",
      monthly: money(amount),
      percent: total === 0 ? 0 : Math.round((amount / total) * 1000) / 10,
    }))
    .sort((a, b) => b.monthly - a.monthly)
    .slice(0, limit);
}

/**
 * The dashboard's monthly plan: every recurring item as a monthly run-rate
 * (a yearly bill counts for a twelfth), per domain, and what is left over.
 * Items the owner hid from the dashboard are left out, as they are there.
 */
export function planSummary(
  data: Pick<WalletoData, "plan" | "categories" | "tags" | "methods" | "accounts">,
  ctx: MoneyContext
) {
  const visible = data.plan.filter((item) => !item.hiddenFromDashboard);
  const groups = byDomain(visible);
  const flow = computeFlow(groups, ctx);
  return {
    monthly: {
      income: money(flow.income),
      expenses: money(flow.expenses),
      savings: money(flow.savings),
      investments: money(flow.investments),
      debtPayments: money(flow.debts),
      /** income − expenses − savings − investments − debt payments. */
      leftOver: money(flow.net),
    },
    verdict: flow.net >= 0 ? "on plan" : "over-committed",
    itemCounts: Object.fromEntries(DOMAINS.map((d) => [d.toLowerCase(), groups[d].length])),
    topExpenseCategories: topCategories(groups.EXPENSE, data, ctx, 8),
    hiddenItemsLeftOut: data.plan.length - visible.length,
  };
}
