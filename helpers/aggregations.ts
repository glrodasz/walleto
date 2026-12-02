import { convert } from "./fx";
import type { ExchangeRates } from "./fx";
import { scenarioAmount } from "./variable";
import type {
  Currency,
  Domain,
  RecurrentTransaction,
  Scenario,
  Transaction,
  TransactionDirection,
} from "../types";

/** Every aggregation converts into one reporting currency — never a raw mixed sum. */
export interface MoneyContext {
  rates: ExchangeRates;
  target: Currency;
  /** Best, average or worst case of each variable amount; unset = "top" (worst case). */
  scenario?: Scenario;
}

/** Occurrences per month of each cadence — the monthly run-rate factor. */
export const FREQ_TO_MONTHS: Record<RecurrentTransaction["frequency"], number> = {
  ONE_TIME: 0,
  WEEKLY: 4.345,
  BIWEEKLY: 2,
  MONTHLY: 1,
  QUARTERLY: 1 / 3,
  YEARLY: 1 / 12,
};

export interface MoneyFields {
  amount: number;
  /** Variable amounts: the band's bottom (`amount` is its top). */
  amountFloor?: number;
  /** INCOME reads a band the other way round: its worst case is the bottom. */
  domain?: string;
  currency: Currency;
  chargedAmount?: number;
  chargedCurrency?: Currency;
  /** One-off rows on account domains: OUT is a withdrawal (or money borrowed). */
  direction?: TransactionDirection;
}

/**
 * The one place a row carries a sign. Amounts are stored positive; an OUT
 * row counts against the position it belongs to, so every sum built on
 * `convertedAmount` — cost bases, month totals, stacks, the gain chain —
 * nets withdrawals out without knowing they exist.
 */
/**
 * Whether a ledger row is money of the month. Borrowing on a debt is not: it
 * raises what is owed (net worth), but it is neither income nor a payment.
 */
export function countsInMonth(row: { domain?: string; direction?: TransactionDirection }): boolean {
  return !(row.domain === "DEBT" && row.direction === "OUT");
}

export function rowSign(row: Pick<MoneyFields, "direction">): 1 | -1 {
  return row.direction === "OUT" ? -1 : 1;
}

/**
 * The item's value expressed in the target currency, signed by direction.
 *
 * Charged-pair precedence: when the doc records what was actually debited in
 * the target currency, that ground truth beats any market rate.
 *
 * A variable amount counts for the end of its band that `ctx.scenario`
 * picks (the worst case is the top of an expense, the bottom of an income), so the Best / Average / Worst toggle reaches every total from here.
 */
export function convertedAmount(item: MoneyFields, ctx: MoneyContext): number {
  const magnitude =
    item.chargedAmount !== undefined && item.chargedCurrency === ctx.target
      ? item.chargedAmount
      : convert(scenarioAmount(item, ctx.scenario), item.currency, ctx.target, ctx.rates);
  return rowSign(item) * magnitude;
}

/** Both ends of a variable row's band in the target currency; null for a fixed amount. */
export function convertedBand(
  item: MoneyFields,
  ctx: MoneyContext
): { floor: number; top: number } | null {
  if (item.amountFloor === undefined) return null;
  const end = (amount: number) => convertedAmount({ ...item, amount, amountFloor: undefined }, ctx);
  return { floor: end(item.amountFloor), top: end(item.amount) };
}

export function toMonthlyAmount(item: RecurrentTransaction, ctx: MoneyContext): number {
  return convertedAmount(item, ctx) * FREQ_TO_MONTHS[item.frequency];
}

export function sumMonthly(items: RecurrentTransaction[], ctx: MoneyContext): number {
  return items.reduce((acc, i) => acc + toMonthlyAmount(i, ctx), 0);
}

export function groupByCategory(
  items: RecurrentTransaction[],
  ctx: MoneyContext
): Record<string, number> {
  return items.reduce<Record<string, number>>((acc, i) => {
    acc[i.categoryId] = (acc[i.categoryId] ?? 0) + toMonthlyAmount(i, ctx);
    return acc;
  }, {});
}

/** Share of the monthly run-rate held by each currency in use, largest first. */
export function shareByCurrency(
  items: RecurrentTransaction[],
  ctx: MoneyContext
): { currency: Currency; pct: number }[] {
  const byCurrency = new Map<Currency, number>();
  for (const i of items) {
    byCurrency.set(i.currency, (byCurrency.get(i.currency) ?? 0) + toMonthlyAmount(i, ctx));
  }
  const total = Array.from(byCurrency.values()).reduce((a, b) => a + b, 0);
  if (total <= 0) return [];
  return Array.from(byCurrency.entries())
    .filter(([, amount]) => amount > 0)
    .map(([currency, amount]) => ({ currency, pct: (amount / total) * 100 }))
    .sort((a, b) => b.pct - a.pct);
}

/**
 * Monthly money flow across all five domains. `net` follows the owner's
 * definition: what is left unallocated after spending, saving, investing and
 * paying down debt.
 */
export interface MoneyFlow {
  income: number;
  expenses: number;
  savings: number;
  investments: number;
  debts: number;
  net: number;
}

export function computeFlow(
  itemsByDomain: Partial<Record<Domain, RecurrentTransaction[]>>,
  ctx: MoneyContext
): MoneyFlow {
  const income = sumMonthly(itemsByDomain.INCOME ?? [], ctx);
  const expenses = sumMonthly(itemsByDomain.EXPENSE ?? [], ctx);
  const savings = sumMonthly(itemsByDomain.SAVING ?? [], ctx);
  const investments = sumMonthly(itemsByDomain.INVESTMENT ?? [], ctx);
  const debts = sumMonthly(itemsByDomain.DEBT ?? [], ctx);
  return {
    income,
    expenses,
    savings,
    investments,
    debts,
    net: income - expenses - savings - investments - debts,
  };
}

interface MoMOptions extends MoneyContext {
  /** Restrict to one domain — a mixed array would otherwise pollute the delta. */
  domain?: Domain;
  /** Injectable clock for tests. */
  now?: Date;
}

export function computeMoM(
  transactions: Transaction[],
  opts: MoMOptions
): { current: number; previous: number; deltaPct: number; previousThrough: Date } {
  const now = opts.now ?? new Date();
  const currentFrom = new Date(now.getFullYear(), now.getMonth(), 1);
  const previousFrom = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  // Same point last month: the same day-of-month and time, clamped to that
  // month's length (Mar 31 compares against all of February). Comparing
  // month-to-date against a whole month would print "-99%" every 2nd.
  const previousThrough = sameTimeLastMonth(now, previousFrom);

  let current = 0;
  let previous = 0;

  for (const t of transactions) {
    if (opts.domain && t.domain !== opts.domain) continue;

    const d =
      typeof (t.occurredAt as { toDate?: () => Date }).toDate === "function"
        ? (t.occurredAt as { toDate: () => Date }).toDate()
        : new Date(t.occurredAt as unknown as string);

    const value = convertedAmount(t, opts);
    if (d >= currentFrom && d <= now) current += value;
    else if (d >= previousFrom && d <= previousThrough) previous += value;
  }

  const deltaPct = previous === 0 ? 0 : ((current - previous) / previous) * 100;
  return { current, previous, deltaPct, previousThrough };
}

function sameTimeLastMonth(now: Date, previousFrom: Date): Date {
  const daysInPrevious = new Date(
    previousFrom.getFullYear(),
    previousFrom.getMonth() + 1,
    0
  ).getDate();
  return new Date(
    previousFrom.getFullYear(),
    previousFrom.getMonth(),
    Math.min(now.getDate(), daysInPrevious),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    now.getMilliseconds()
  );
}
