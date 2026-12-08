import { convertedAmount, countsInMonth } from "../../../helpers/aggregations";
import type { MoneyContext } from "../../../helpers/aggregations";
import { isoDay } from "../../export/helpers/range";
import type { Domain, Transaction } from "../../../types";
import type { WalletoData } from "../types";
import { money } from "./context";
import { nameResolvers } from "./lookups";
import { monthOf } from "./month";

export const ACTIVITY_LIMIT = 200;

export interface ActivityFilter {
  /** YYYY-MM. */
  month: string;
  domain?: Domain;
  /** Case-insensitive match on the name, category, note or tags. */
  search?: string;
  limit?: number;
  timeZone?: string;
}

type Lookups = Pick<WalletoData, "categories" | "tags" | "methods" | "accounts">;

function describe(
  row: Transaction,
  names: ReturnType<typeof nameResolvers>,
  ctx: MoneyContext,
  timeZone?: string
) {
  return {
    id: row.id,
    date: isoDay(row.occurredAt.toDate(), timeZone),
    name: row.name,
    domain: row.domain,
    category: names.category(row.categoryId),
    amount: row.amount,
    currency: row.currency,
    /** In the reporting currency; negative for a withdrawal (or money borrowed). */
    converted: money(convertedAmount(row, ctx)),
    ...(row.amountFloor !== undefined && {
      /** Still an estimate: the real amount hasn't been confirmed. */
      estimate: { lowest: row.amountFloor, highest: row.amount },
    }),
    ...(row.direction === "OUT" && { direction: "OUT" as const }),
    fromPlan: Boolean(row.recurrentTransactionId),
    paymentMethod: names.method(row.paymentMethodId),
    account: names.account(row.accountId),
    tags: names.tags(row.tags),
    note: row.note,
  };
}

/** The ledger rows of one calendar month, newest first: what actually happened. */
export function listActivity(
  data: Lookups & Pick<WalletoData, "transactions">,
  ctx: MoneyContext,
  filter: ActivityFilter
) {
  const names = nameResolvers(data);
  const needle = filter.search?.trim().toLowerCase();
  const limit = Math.min(Math.max(1, filter.limit ?? 50), ACTIVITY_LIMIT);

  const rows = data.transactions
    .filter((row) => monthOf(row.occurredAt.toDate(), filter.timeZone) === filter.month)
    .filter((row) => !filter.domain || row.domain === filter.domain)
    .map((row) => describe(row, names, ctx, filter.timeZone))
    .filter(
      (row) =>
        !needle ||
        [row.name, row.category, row.note, ...(row.tags ?? [])].some((text) =>
          text?.toLowerCase().includes(needle)
        )
    )
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));

  return {
    month: filter.month,
    total: rows.length,
    truncated: rows.length > limit,
    rows: rows.slice(0, limit),
  };
}

const KEYS: Record<Domain, "income" | "expenses" | "savings" | "investments" | "debtPayments"> = {
  INCOME: "income",
  EXPENSE: "expenses",
  SAVING: "savings",
  INVESTMENT: "investments",
  DEBT: "debtPayments",
};

function totals(rows: Transaction[], ctx: MoneyContext) {
  const sums = { income: 0, expenses: 0, savings: 0, investments: 0, debtPayments: 0 };
  for (const row of rows) {
    // Borrowing raises what is owed; it is neither income nor a payment.
    if (!countsInMonth(row)) continue;
    sums[KEYS[row.domain]] += convertedAmount(row, ctx);
  }
  return {
    income: money(sums.income),
    expenses: money(sums.expenses),
    savings: money(sums.savings),
    investments: money(sums.investments),
    debtPayments: money(sums.debtPayments),
    leftOver: money(
      sums.income - sums.expenses - sums.savings - sums.investments - sums.debtPayments
    ),
  };
}

/**
 * What one month's activity adds up to, per domain, next to the month before:
 * the real payments as dated in the ledger (a yearly bill counts whole in the
 * month it was paid). Savings and investments are net of withdrawals.
 */
export function monthActivity(
  data: Lookups & Pick<WalletoData, "transactions">,
  ctx: MoneyContext,
  options: { month: string; previous: string; timeZone?: string }
) {
  const names = nameResolvers(data);
  const inMonth = (month: string) =>
    data.transactions.filter((row) => monthOf(row.occurredAt.toDate(), options.timeZone) === month);
  const rows = inMonth(options.month);

  const byCategory = new Map<string, number>();
  for (const row of rows) {
    if (row.domain !== "EXPENSE") continue;
    byCategory.set(
      row.categoryId,
      (byCategory.get(row.categoryId) ?? 0) + convertedAmount(row, ctx)
    );
  }
  const spent = Array.from(byCategory.values()).reduce((a, b) => a + b, 0);

  return {
    month: options.month,
    actual: totals(rows, ctx),
    previousMonth: { month: options.previous, actual: totals(inMonth(options.previous), ctx) },
    transactionCount: rows.length,
    /** Rows still carrying a band: their real amount isn't confirmed yet. */
    unconfirmedEstimates: rows.filter((row) => row.amountFloor !== undefined).length,
    topExpenseCategories: Array.from(byCategory.entries())
      .map(([categoryId, amount]) => ({
        category: names.category(categoryId) ?? "Unknown category",
        amount: money(amount),
        percent: spent <= 0 ? 0 : Math.round((amount / spent) * 1000) / 10,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8),
  };
}
