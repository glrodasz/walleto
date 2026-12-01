import { useMemo, useState } from "react";
import { SectionTitle } from "../../../components/atoms/SectionTitle";
import { Pager } from "../../../components/molecules/Pager";
import { useMoneyFormat } from "../../../hooks/useMoneyFormat";
import { useDateFormat } from "../../../hooks/usePreferences";
import { useT } from "../../../hooks/useT";
import { convertedAmount } from "../../../helpers/aggregations";
import type { MoneyContext } from "../../../helpers/aggregations";
import { LABEL_MESSAGES } from "../../../messages/labels";
import { paginate } from "../../../utils/paginate";
import { INVESTMENT_MESSAGES } from "../messages";
import { accountHistory } from "../helpers/accountHistory";
import type { ValueSelector } from "../helpers/valuation";
import type { AccountDomain, Category, Currency, Transaction } from "../../../types";

export const HISTORY_PAGE_SIZE = 10;

interface Props {
  domain: AccountDomain;
  selector: ValueSelector;
  /** Inception-to-date rows of the domain; the history picks its own. */
  transactions: Transaction[];
  categories?: Pick<Category, "id" | "name">[];
  ctx: MoneyContext;
  currency: Currency;
  now: Date;
}

/**
 * Every movement of one account, pocket or debt since it began — not just
 * the month on screen — newest first, ten per page.
 */
export function AccountHistory({
  domain,
  selector,
  transactions,
  categories = [],
  ctx,
  currency,
  now,
}: Props) {
  const { formatDate } = useDateFormat();
  const { formatAmount, formatNative } = useMoneyFormat();
  const t = useT(INVESTMENT_MESSAGES);
  const tl = useT(LABEL_MESSAGES);
  const [page, setPage] = useState(1);
  const rows = useMemo(
    () => accountHistory(transactions, selector, now),
    [transactions, selector, now]
  );
  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  if (rows.length === 0) return null;
  const paged = paginate(rows, page, HISTORY_PAGE_SIZE);
  const direction = (row: Transaction) =>
    tl(
      domain === "DEBT"
        ? `direction.DEBT.${row.direction ?? "IN"}`
        : `direction.${row.direction ?? "IN"}`
    );

  return (
    <section className="history-tx">
      <SectionTitle
        title={t("history.title", { count: rows.length })}
        info={t(`history.info.${domain === "DEBT" ? "debt" : "asset"}`)}
      />
      <ul className="tx-list">
        {paged.rows.map((row) => {
          const out = row.direction === "OUT";
          const category = categoryName.get(row.categoryId);
          return (
            <li key={row.id} className="tx">
              <span className="tx-date">{formatDate(row.occurredAt.toDate(), "dayYear")}</span>
              <span className="tx-what">
                <span className="tx-name">{row.name}</span>
                <span className="tx-meta">
                  {[direction(row), category].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="tx-amount">
                <span className={`tx-value${out ? " out" : ""}`}>
                  {formatAmount(Math.abs(convertedAmount(row, ctx)), currency)}
                </span>
                {row.currency !== currency && (
                  <span className="tx-original">
                    {formatNative(row.amount, row.currency, currency)}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <Pager page={paged.page} pageCount={paged.pageCount} onChange={setPage} />

      <style jsx>{`
        .history-tx {
          margin-top: 12px;
          padding-top: 12px;
          border-top: 1px solid var(--line);
        }

        .tx-list {
          list-style: none;
          margin: 8px 0 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .tx {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .tx-date {
          flex: 0 0 120px;
          font-size: 0.82rem;
          color: var(--fg-1);
        }

        .tx-what {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 1px;
        }

        .tx-name {
          font-size: 0.85rem;
          color: var(--fg-0);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .tx-meta {
          font-size: 0.72rem;
          color: var(--fg-2);
        }

        .tx-amount {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 1px;
        }

        .tx-value {
          font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);
          font-variant-numeric: tabular-nums;
          font-size: 0.85rem;
          font-weight: 600;
          color: var(--fg-0);
        }

        .tx-value.out {
          color: var(--fg-1);
        }

        .tx-original {
          font-size: 0.72rem;
          color: var(--fg-2);
        }

        @media (max-width: 480px) {
          .tx-date {
            flex-basis: 84px;
          }
        }
      `}</style>
    </section>
  );
}
