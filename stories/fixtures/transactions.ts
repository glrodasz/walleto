import {
  materializeOccurrences,
  occurrenceToTransaction,
} from "../../helpers/materializeOccurrences";
import type { Domain, Transaction } from "../../types";
import { STORY_RECURRENT } from "./recurrent";
import { monthsAgo, NOW, ts, STORY_USER_ID } from "./time";

/** How far back the ledger goes — one month past the charts, so an older
 *  month picked in the header still has something to show. */
const HISTORY_START = monthsAgo(6);

/** The current month's charges after today are still pending. */
function statusFor(occurredAt: Date): Transaction["status"] {
  return occurredAt > NOW ? "PENDING" : "PAID";
}

/**
 * The ledger, derived from the plan exactly the way the app's materializer
 * does it (deterministic ids, native + charged pairs), plus a few one-offs.
 */
function buildLedger(): Transaction[] {
  const monthEnd = new Date(NOW.getFullYear(), NOW.getMonth() + 1, 1);
  const rows: Transaction[] = [];

  for (const item of STORY_RECURRENT) {
    for (const occ of materializeOccurrences(item, HISTORY_START, monthEnd)) {
      const base = occurrenceToTransaction(item, occ.occurredAt);
      rows.push({
        ...base,
        id: occ.id,
        occurredAt: ts(occ.occurredAt),
        status: statusFor(occ.occurredAt),
        createdAt: ts(occ.occurredAt),
      });
    }
  }

  const oneOff = (
    id: string,
    domain: Domain,
    categoryId: string,
    name: string,
    amount: number,
    currency: Transaction["currency"],
    date: Date,
    extra: Partial<Transaction> = {}
  ): Transaction => ({
    id,
    userId: STORY_USER_ID,
    domain,
    categoryId,
    name,
    amount,
    currency,
    occurredAt: ts(date),
    status: "PAID",
    createdAt: ts(date),
    ...extra,
  });

  rows.push(
    oneOff(
      "tx-flight",
      "EXPENSE",
      "cat-expense-travel",
      "Flight to Tokyo",
      1180,
      "USD",
      monthsAgo(1, 8),
      {
        paymentMethodId: "pm-chase",
        tags: ["tag-trip"],
        note: "Round trip, October",
      }
    ),
    oneOff(
      "tx-coffee",
      "EXPENSE",
      "cat-expense-variable",
      "Coffee beans",
      64000,
      "COP",
      monthsAgo(0, 4),
      {
        paymentMethodId: "pm-cash",
        chargedAmount: 64000,
        chargedCurrency: "COP",
      }
    ),
    oneOff(
      "tx-bonus",
      "INCOME",
      "cat-income-extra",
      "Referral bonus",
      500,
      "USD",
      monthsAgo(2, 19),
      {
        paymentMethodId: "pm-wise",
      }
    ),
    oneOff(
      "tx-eth",
      "INVESTMENT",
      "cat-investment-crypto",
      "Ethereum buy",
      250,
      "USD",
      monthsAgo(3, 11),
      {
        accountId: "acc-coinbase",
        paymentMethodId: "pm-wise",
      }
    ),
    // Money leaving an account, and money borrowed on a debt.
    oneOff(
      "tx-eth-sell",
      "INVESTMENT",
      "cat-investment-crypto",
      "Ethereum sale",
      180,
      "USD",
      monthsAgo(1, 14),
      {
        accountId: "acc-coinbase",
        paymentMethodId: "pm-wise",
        direction: "OUT",
        note: "Moved to the emergency fund",
      }
    ),
    oneOff(
      "tx-visa-flights",
      "DEBT",
      "cat-debt-cards",
      "Flights on the card",
      320,
      "USD",
      monthsAgo(1, 9),
      {
        accountId: "acc-visa",
        direction: "OUT",
      }
    ),
    // A loan from a friend: written down as borrowed, never balance-checked.
    oneOff(
      "tx-ana-loan",
      "DEBT",
      "cat-debt-friends",
      "Loan from Ana",
      1500,
      "USD",
      monthsAgo(4, 3),
      { accountId: "acc-friend", direction: "OUT" }
    ),
    oneOff(
      "tx-ana-back",
      "DEBT",
      "cat-debt-friends",
      "Paid Ana back",
      400,
      "USD",
      monthsAgo(1, 20),
      { accountId: "acc-friend" }
    )
  );

  return rows.sort((a, b) => a.occurredAt.seconds - b.occurredAt.seconds);
}

export const STORY_TRANSACTIONS: Transaction[] = buildLedger();

export function transactionsFor(domain: Domain, startDate?: Date): Transaction[] {
  const from = startDate ? startDate.getTime() / 1000 : 0;
  // Mirrors the Firestore query: paid rows in the domain from `startDate` on.
  return STORY_TRANSACTIONS.filter(
    (t) => t.domain === domain && t.status === "PAID" && t.occurredAt.seconds >= from
  );
}

/** Fourteen transfers of borrowed money into the "No debt" bucket, two a month. */
export const STORY_DEBT_TRANSFERS: Transaction[] = Array.from({ length: 14 }, (_, i) => {
  const date = monthsAgo(Math.floor(i / 2), i % 2 === 0 ? 5 : 19);
  return {
    id: `tx-transfer-${i}`,
    userId: STORY_USER_ID,
    domain: "DEBT",
    categoryId: "cat-debt-friends",
    name: i % 3 === 0 ? "Transfer to Ana" : "Transfer to savings",
    amount: 250 + i * 25,
    currency: "USD",
    direction: i % 4 === 3 ? "IN" : "OUT",
    occurredAt: ts(date),
    status: "PAID",
  };
});
