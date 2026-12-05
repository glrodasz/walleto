import type { MoneyContext } from "../../../helpers/aggregations";
import { netWorth } from "../../dashboard/helpers/netWorth";
import type { PositionPart } from "../../dashboard/helpers/netWorth";
import { domainValueRows, domainValueTotals } from "../../investments/helpers/domainValue";
import type { AccountValueRow } from "../../investments/helpers/domainValue";
import { withDomain } from "../../investments/helpers/valuation";
import type { AccountDomain } from "../../../types";
import type { WalletoData } from "../types";
import { money } from "./context";

type WorthData = Pick<WalletoData, "accounts" | "transactions" | "valuations" | "categories">;

/** One account domain's positions today, the way the Worth view computes them. */
export function domainPositions(
  data: WorthData,
  domain: AccountDomain,
  ctx: MoneyContext,
  now: Date
) {
  const accounts = data.accounts.filter((a) => a.domain === domain && !a.archived);
  const transactions = data.transactions.filter((t) => t.domain === domain);
  const valuations = withDomain(data.valuations, data.categories);
  const rows = domainValueRows(accounts, transactions, valuations, domain, ctx, now);
  return { rows, accounts, ...domainValueTotals(rows) };
}

function part(v: ReturnType<typeof domainPositions>): PositionPart {
  return {
    value: v.value,
    hasRows: v.rows.length > 0,
    lastCheckedAt: v.lastCheckedAt,
    estimated: !v.lastCheckedAt && v.rows.some((r) => r.rate),
    known: v.known,
  };
}

const day = (date: Date | null | undefined) => date?.toISOString().slice(0, 10);

function asset(row: AccountValueRow) {
  return {
    name: row.name,
    provider: row.sub,
    currency: row.currency,
    /** Contributed, net of withdrawals. */
    invested: money(row.invested),
    value: money(row.value),
    gainPercent: row.gainPct === null ? undefined : Math.round(row.gainPct * 10) / 10,
    lastValueCheck: day(row.latest?.asOf.toDate()),
  };
}

function debt(row: AccountValueRow) {
  return {
    name: row.name,
    provider: row.sub,
    currency: row.currency,
    /** Unknown until a balance or a borrowing is recorded. */
    owed: row.known ? money(row.value) : undefined,
    repaid: money(row.invested + row.borrowed),
    lastBalanceCheck: day(row.latest?.asOf.toDate()),
  };
}

/**
 * Where the owner stands today: what the investment accounts and savings
 * pockets are worth, minus what the debts still owe — the dashboard's net
 * worth, with the positions behind it.
 */
export function worthSummary(data: WorthData, ctx: MoneyContext, now: Date) {
  const investments = domainPositions(data, "INVESTMENT", ctx, now);
  const savings = domainPositions(data, "SAVING", ctx, now);
  const debts = domainPositions(data, "DEBT", ctx, now);
  const net = netWorth({
    investments: part(investments),
    savings: part(savings),
    debts: part(debts),
  });

  return {
    netWorth: money(net.net),
    investments: money(net.investments),
    savings: money(net.savings),
    debts: money(net.debts),
    /** A debt exists whose balance was never recorded: it isn't counted. */
    debtsUnknown: net.debtsUnknown,
    /** Some figure is compounded from a quoted rate, not a stated value. */
    estimated: net.estimated,
    empty: net.empty,
    lastChecked: day(net.lastCheckedAt),
    investmentAccounts: investments.rows.map(asset),
    savingsPockets: savings.rows.map(asset),
    debtList: debts.rows.map(debt),
  };
}
