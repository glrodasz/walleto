import { isAccountDomain } from "../../../helpers/accounts";
import type { Transaction } from "../../../types";
import { happenedBy } from "./interest";
import { matchesSelector } from "./valuation";
import type { ValueSelector } from "./valuation";

/**
 * Every movement filed under one position, from inception, newest first:
 * what already happened, so a skipped row or one dated after today stays
 * out.
 */
export function accountHistory(
  transactions: Transaction[],
  selector: ValueSelector,
  now: Date
): Transaction[] {
  return transactions
    .filter(
      (t) =>
        isAccountDomain(t.domain) &&
        t.status !== "SKIPPED" &&
        matchesSelector(t, selector) &&
        happenedBy(t.occurredAt.toDate(), now)
    )
    .sort((a, b) => b.occurredAt.toDate().getTime() - a.occurredAt.toDate().getTime());
}
