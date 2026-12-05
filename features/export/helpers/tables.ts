import { accountLabel, directionLabel, isAccountDomain } from "../../../helpers/accounts";
import { translate, translator } from "../../../helpers/i18n";
import { paymentMethodLabel } from "../../../helpers/paymentMethodLabel";
import { tagNames } from "../../../helpers/tags";
import { COMMON_MESSAGES } from "../../../messages/common";
import type { XlsxCell } from "../../../utils/xlsx";
import type {
  Account,
  Category,
  Language,
  PaymentMethod,
  RecurrentTransaction,
  Tag,
  Transaction,
} from "../../../types";
import { EXPORT_MESSAGES } from "../messages";
import { isoDay, type ExportRange } from "./range";

/** What the file names instead of ids. Archived ones included: old rows point at them. */
export interface ExportLookups {
  categories: Pick<Category, "id" | "name" | "parentId">[];
  tags: Pick<Tag, "id" | "name">[];
  methods: Pick<PaymentMethod, "id" | "name" | "type" | "last4">[];
  accounts: Pick<Account, "id" | "name" | "provider">[];
}

interface Context {
  language: Language;
  timeZone?: string;
}

const byId = <T extends { id?: string }>(list: T[]) =>
  new Map(list.filter((x) => x.id).map((x) => [x.id as string, x]));

/** [category, subcategory]: a child category is written under its parent. */
function categoryPair(id: string, categories: Map<string, ExportLookups["categories"][number]>) {
  const cat = categories.get(id);
  if (!cat) return ["", ""];
  const parent = cat.parentId ? categories.get(cat.parentId) : undefined;
  return parent ? [parent.name, cat.name] : [cat.name, ""];
}

function resolvers(lookups: ExportLookups) {
  const categories = byId(lookups.categories);
  const methods = byId(lookups.methods);
  const accounts = byId(lookups.accounts);
  return {
    category: (id: string) => categoryPair(id, categories),
    method: (id?: string) => (id && methods.has(id) ? paymentMethodLabel(methods.get(id)) : ""),
    account: (id?: string) => (id && accounts.has(id) ? accountLabel(accounts.get(id)!) : ""),
    tags: (ids?: string[]) => tagNames(ids, lookups.tags).join(", "),
  };
}

/**
 * The Activity sheet: one row per ledger entry dated inside the range, oldest
 * first. Amounts are positive, as logged; Type and Movement say which way the
 * money went. A variable row still estimated carries its band: Amount is the
 * top, Lowest estimate the bottom.
 *
 * SKIPPED rows are left out: that status is the soft delete (a payment removed
 * from Activity, or an old schedule's rows after the item changed cadence),
 * so the app never lists them and the file must not either.
 */
export function activityTable(
  transactions: Transaction[],
  lookups: ExportLookups,
  range: ExportRange,
  { language, timeZone }: Context
): XlsxCell[][] {
  const t = translator(EXPORT_MESSAGES, language);
  const r = resolvers(lookups);
  const header = [
    t("col.date"),
    t("col.month"),
    t("col.type"),
    t("col.movement"),
    t("col.name"),
    t("col.category"),
    t("col.subcategory"),
    t("col.amount"),
    t("col.amountLow"),
    t("col.currency"),
    t("col.charged"),
    t("col.chargedCurrency"),
    t("col.method"),
    t("col.account"),
    t("col.tags"),
    t("col.fromPlan"),
    t("col.status"),
    t("col.note"),
  ];

  const dated = transactions
    .filter((tx) => tx.status !== "SKIPPED")
    .map((tx) => ({ tx, day: isoDay(tx.occurredAt.toDate(), timeZone) }))
    .filter(({ day }) => day >= range.from && day <= range.to)
    .sort((a, b) => a.day.localeCompare(b.day) || a.tx.name.localeCompare(b.tx.name));

  const rows = dated.map(({ tx, day }): XlsxCell[] => {
    const [category, subcategory] = r.category(tx.categoryId);
    return [
      { date: day },
      day.slice(0, 7),
      t(`type.${tx.domain}`),
      isAccountDomain(tx.domain) ? directionLabel(tx.domain, tx.direction ?? "IN", language) : "",
      tx.name,
      category,
      subcategory,
      tx.amount,
      tx.amountFloor ?? null,
      tx.currency,
      tx.chargedAmount ?? null,
      tx.chargedCurrency ?? "",
      r.method(tx.paymentMethodId),
      r.account(tx.accountId),
      r.tags(tx.tags),
      tx.recurrentTransactionId ? t("yes") : t("no"),
      t(`status.${tx.status}`),
      tx.note ?? "",
    ];
  });
  return [header, ...rows];
}

/** The Plan sheet: every recurring item, active first, then by type and name. */
export function planTable(
  items: RecurrentTransaction[],
  lookups: ExportLookups,
  { language, timeZone }: Context
): XlsxCell[][] {
  const t = translator(EXPORT_MESSAGES, language);
  const r = resolvers(lookups);
  const header = [
    t("col.name"),
    t("col.type"),
    t("col.category"),
    t("col.subcategory"),
    t("col.amount"),
    t("col.amountLow"),
    t("col.currency"),
    t("col.frequency"),
    t("col.start"),
    t("col.end"),
    t("col.method"),
    t("col.account"),
    t("col.tags"),
    t("col.active"),
    t("col.note"),
  ];
  const DOMAIN_ORDER = ["INCOME", "EXPENSE", "INVESTMENT", "SAVING", "DEBT"];
  const sorted = [...items].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      DOMAIN_ORDER.indexOf(a.domain) - DOMAIN_ORDER.indexOf(b.domain) ||
      a.name.localeCompare(b.name)
  );
  const rows = sorted.map((item): XlsxCell[] => {
    const [category, subcategory] = r.category(item.categoryId);
    return [
      item.name,
      t(`type.${item.domain}`),
      category,
      subcategory,
      item.amount,
      item.amountFloor ?? null,
      item.currency,
      translate(COMMON_MESSAGES, language, `frequency.${item.frequency}`),
      { date: isoDay(item.startDate.toDate(), timeZone) },
      item.endDate ? { date: isoDay(item.endDate.toDate(), timeZone) } : null,
      r.method(item.paymentMethodId),
      r.account(item.accountId),
      r.tags(item.tags),
      item.active ? t("yes") : t("no"),
      item.note ?? "",
    ];
  });
  return [header, ...rows];
}

/** Dates as YYYY-MM-DD text: CSV has no date type, and every tool reads ISO. */
export function toCsvRows(table: XlsxCell[][]): (string | number | null)[][] {
  return table.map((row) =>
    row.map((cell) =>
      cell && typeof cell === "object" ? cell.date : cell === undefined ? null : cell
    )
  );
}
