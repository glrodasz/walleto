import { useMemo } from "react";
import { useRecurrentTransactions } from "../../../hooks/useRecurrentTransactions";
import { useDomainTransactions } from "../../../hooks/useDomainTransactions";
import { useUpcomingItems } from "./useUpcomingItems";
import { useCategories } from "../../../hooks/useCategories";
import { useMoneyContext } from "../../../hooks/useMoneyContext";
import { useSelectedMonth } from "../../../hooks/useSelectedMonth";
import { usePreferences } from "../../../hooks/usePreferences";
import {
  groupByCategory,
  computeMoM,
  computeFlow,
  countsInMonth,
  shareByCurrency,
} from "../../../helpers";
import type { MoneyContext } from "../../../helpers";
import { hiddenItemIds, withoutHidden } from "../../../helpers/hidden";
import { monthWindows } from "../../domains/helpers/months";
import { INCEPTION } from "../../investments/helpers/valuation";
import { cashFlowSeries } from "../helpers/cashFlowSeries";
import type { CashFlowGroupBy } from "../helpers/cashFlowSeries";
import type { Domain, Language, Transaction } from "../../../types";
import { translate } from "../../../helpers/i18n";
import { DASHBOARD_MESSAGES } from "../messages";

interface Options {
  /** Months on the cash-flow chart, ending with the current one. */
  period: number;
  groupBy: CashFlowGroupBy;
}

function buildCategoryList(
  items: ReturnType<typeof useRecurrentTransactions>["items"],
  categories: ReturnType<typeof useCategories>["categories"],
  ctx: MoneyContext,
  language: Language
) {
  const grouped = groupByCategory(items, ctx);
  const total = Object.values(grouped).reduce((a, b) => a + b, 0);
  return Object.entries(grouped)
    .map(([categoryId, amount]) => ({
      categoryId,
      name:
        categories.find((c) => c.id === categoryId)?.name ??
        translate(DASHBOARD_MESSAGES, language, "category.unknown"),
      amount,
      percent: total === 0 ? 0 : (amount / total) * 100,
    }))
    .sort((a, b) => b.amount - a.amount);
}

/** The owner's "hide from dashboard": out of every number and list here. */
const visible = <T extends { hiddenFromDashboard?: boolean }>(rows: T[]) =>
  rows.filter((r) => !r.hiddenFromDashboard);

export function useDashboard({ period, groupBy }: Options) {
  const { now, selectedKey, window } = useSelectedMonth();
  const { items: allIncomes, loading: l1, error: e1 } = useRecurrentTransactions("INCOME");
  const { items: allExpenses, loading: l2, error: e2 } = useRecurrentTransactions("EXPENSE");
  const { items: allInvestments, loading: l3, error: e3 } = useRecurrentTransactions("INVESTMENT");
  const { items: allSavings, loading: l7, error: e7 } = useRecurrentTransactions("SAVING");
  const { items: allDebts, loading: l8, error: e8 } = useRecurrentTransactions("DEBT");
  const incomes = useMemo(() => visible(allIncomes), [allIncomes]);
  const expenses = useMemo(() => visible(allExpenses), [allExpenses]);
  const investments = useMemo(() => visible(allInvestments), [allInvestments]);
  const savings = useMemo(() => visible(allSavings), [allSavings]);
  const debts = useMemo(() => visible(allDebts), [allDebts]);
  const { categories, loading: l4, error: e4 } = useCategories();
  // Hidden is a property of the recurring item; its ledger rows follow it.
  const hiddenItems = useMemo(
    () =>
      hiddenItemIds([...allIncomes, ...allExpenses, ...allInvestments, ...allSavings, ...allDebts]),
    [allIncomes, allExpenses, allInvestments, allSavings, allDebts]
  );
  const { items: upcoming, loading: l6, error: e6, markPaid } = useUpcomingItems(5);

  // The chart's months always end with the current one; the selected month
  // is highlighted, and the query reaches back far enough to include it.
  const { language } = usePreferences();
  const windows = useMemo(() => monthWindows(period, now, language), [period, now, language]);
  const chartStart = useMemo(
    () => (window.start < windows[0].start ? window.start : windows[0].start),
    [window.start, windows]
  );
  const income = useDomainTransactions("INCOME", chartStart);
  const expense = useDomainTransactions("EXPENSE", chartStart);
  // The net-worth card already listens to these three ledgers whole; asking
  // for the same query shares its listener instead of reading the chart's
  // months a second time.
  const investment = useDomainTransactions("INVESTMENT", INCEPTION);
  const saving = useDomainTransactions("SAVING", INCEPTION);
  const debt = useDomainTransactions("DEBT", INCEPTION);
  const txByDomain = useMemo<Record<Domain, Transaction[]>>(() => {
    const inChart = (t: Transaction) => t.occurredAt.toDate() >= chartStart;
    return {
      INCOME: withoutHidden(income.transactions, hiddenItems),
      EXPENSE: withoutHidden(expense.transactions, hiddenItems),
      INVESTMENT: withoutHidden(investment.transactions.filter(inChart), hiddenItems),
      SAVING: withoutHidden(saving.transactions.filter(inChart), hiddenItems),
      DEBT: withoutHidden(debt.transactions.filter(inChart), hiddenItems).filter(countsInMonth),
    };
  }, [
    income.transactions,
    expense.transactions,
    investment.transactions,
    saving.transactions,
    debt.transactions,
    hiddenItems,
    chartStart,
  ]);
  const { ctx, target, fxStale, fxMissing, setDisplayCurrency } = useMoneyContext();
  // One flag per section, so each card shows as soon as its own data lands
  // instead of waiting on the slowest of the dashboard's queries.
  const recurrentsLoading = l1 || l2 || l3 || l7 || l8;
  const loading = {
    // Needs every recurrent too: hidden items drop their ledger rows.
    cashFlow:
      recurrentsLoading ||
      l4 ||
      income.loading ||
      expense.loading ||
      investment.loading ||
      saving.loading ||
      debt.loading,
    expenseCategories: l2 || l4,
    upcoming: l6 || l4,
  };
  const error =
    e1 ??
    e2 ??
    e3 ??
    e4 ??
    e6 ??
    e7 ??
    e8 ??
    income.error ??
    expense.error ??
    investment.error ??
    saving.error ??
    debt.error;

  // "≈" only means something when conversion actually happened: at least one
  // item lives in a currency other than the reporting target.
  const hasForeign = [incomes, expenses, investments, savings, debts].some((arr) =>
    arr.some((i) => i.currency !== target)
  );

  const flow = useMemo(
    () =>
      computeFlow(
        {
          INCOME: incomes,
          EXPENSE: expenses,
          INVESTMENT: investments,
          SAVING: savings,
          DEBT: debts,
        },
        ctx
      ),
    [incomes, expenses, investments, savings, debts, ctx]
  );

  const totals = useMemo(
    () => ({
      income: flow.income,
      expense: flow.expenses,
      investment: flow.investments,
      saving: flow.savings,
      debt: flow.debts,
    }),
    [flow]
  );

  const expensesByCategory = useMemo(
    () => buildCategoryList(expenses, categories, ctx, language),
    [expenses, categories, ctx, language]
  );
  const incomesByCategory = useMemo(
    () => buildCategoryList(incomes, categories, ctx, language),
    [incomes, categories, ctx, language]
  );
  const investmentsByCategory = useMemo(
    () => buildCategoryList(investments, categories, ctx, language),
    [investments, categories, ctx, language]
  );
  const savingsByCategory = useMemo(
    () => buildCategoryList(savings, categories, ctx, language),
    [savings, categories, ctx, language]
  );
  const debtsByCategory = useMemo(
    () => buildCategoryList(debts, categories, ctx, language),
    [debts, categories, ctx, language]
  );

  const currencyMix = useMemo(
    () => ({
      income: shareByCurrency(incomes, ctx),
      expense: shareByCurrency(expenses, ctx),
      investment: shareByCurrency(investments, ctx),
      saving: shareByCurrency(savings, ctx),
      debt: shareByCurrency(debts, ctx),
    }),
    [incomes, expenses, investments, savings, debts, ctx]
  );

  const momDelta = useMemo(
    () => computeMoM(txByDomain.EXPENSE, { ...ctx, domain: "EXPENSE", now }),
    [txByDomain.EXPENSE, ctx, now]
  );

  const cashFlow = useMemo(
    () => cashFlowSeries(txByDomain, categories, ctx, windows, { groupBy, top: 5, language }),
    [txByDomain, categories, ctx, windows, groupBy, language]
  );

  return {
    currency: target,
    fxStale,
    fxMissing,
    approximate: hasForeign && !fxMissing,
    fxUnavailable: hasForeign && fxMissing,
    setDisplayCurrency,
    totals,
    flow,
    expensesByCategory,
    incomesByCategory,
    investmentsByCategory,
    savingsByCategory,
    debtsByCategory,
    currencyMix,
    categories,
    upcoming,
    markPaid,
    momDelta,
    cashFlow,
    windows,
    selectedKey,
    window,
    loading,
    error,
  };
}
