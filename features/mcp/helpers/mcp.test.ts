import { computeFlow } from "../../../helpers/aggregations";
import type { ExchangeRates } from "../../../helpers/fx";
import {
  STORY_ACCOUNTS,
  STORY_CATEGORIES,
  STORY_PAYMENT_METHODS,
  STORY_RECURRENT,
  STORY_TAGS,
  STORY_TRANSACTIONS,
  STORY_VALUATIONS,
  ts,
} from "../../../stories/fixtures";
import type {
  Account,
  Category,
  InvestmentValuation,
  RecurrentTransaction,
  Transaction,
} from "../../../types";
import type { WalletoData } from "../types";
import { listActivity, monthActivity } from "./activity";
import { isCurrency, money, reportContext, scenarioName } from "./context";
import { nameResolvers } from "./lookups";
import { isMonthKey, monthOf, previousMonth } from "./month";
import { planItems } from "./planItems";
import { planSummary } from "./planSummary";
import { runwaySummary } from "./runway";
import { worthSummary } from "./worth";

const RATES: ExchangeRates = {
  base: "USD",
  rates: { USD: 1, EUR: 0.5, MXN: 20, GBP: 0.8, SEK: 10, CHF: 1, JPY: 150, COP: 4000 },
  fetchedAt: "2026-12-01T00:00:00.000Z",
};
const live = { fx: RATES, stale: false };
const USD = reportContext({ mainCurrency: "USD" }, live).ctx;

const day = (iso: string) => ts(new Date(`${iso}T12:00:00.000Z`));
const NOW = new Date("2026-12-15T12:00:00.000Z");

const categories = [
  { id: "c-salary", userId: "u", domain: "INCOME", name: "Salary" },
  { id: "c-home", userId: "u", domain: "EXPENSE", name: "Housing" },
  { id: "c-rent", userId: "u", domain: "EXPENSE", name: "Rent", parentId: "c-home" },
  { id: "c-subs", userId: "u", domain: "EXPENSE", name: "Subscriptions" },
  { id: "c-food", userId: "u", domain: "EXPENSE", name: "Food" },
  { id: "c-fund", userId: "u", domain: "INVESTMENT", name: "Funds" },
  { id: "c-pocket", userId: "u", domain: "SAVING", name: "Pockets" },
  { id: "c-loan", userId: "u", domain: "DEBT", name: "Loans" },
] as Category[];

const item = (over: Partial<RecurrentTransaction>): RecurrentTransaction =>
  ({
    userId: "u",
    currency: "USD",
    frequency: "MONTHLY",
    active: true,
    startDate: day("2026-01-01"),
    ...over,
  }) as RecurrentTransaction;

const plan = [
  item({ id: "salary", domain: "INCOME", categoryId: "c-salary", name: "Salary", amount: 5000 }),
  item({ id: "rent", domain: "EXPENSE", categoryId: "c-rent", name: "Rent", amount: 1000 }),
  item({
    id: "food",
    domain: "EXPENSE",
    categoryId: "c-food",
    name: "Groceries",
    amount: 300,
    amountFloor: 200,
    currency: "EUR",
    tags: ["t1"],
    paymentMethodId: "m1",
    nextOccurrence: day("2026-12-20"),
  }),
  item({
    id: "tv",
    domain: "EXPENSE",
    categoryId: "c-subs",
    name: "TV",
    amount: 120,
    frequency: "YEARLY",
  }),
  item({
    id: "gym",
    domain: "EXPENSE",
    categoryId: "c-subs",
    name: "Gym",
    amount: 50,
    hiddenFromDashboard: true,
  }),
  item({
    id: "etf",
    domain: "INVESTMENT",
    categoryId: "c-fund",
    name: "ETF",
    amount: 400,
    accountId: "a-broker",
  }),
  item({ id: "pocket", domain: "SAVING", categoryId: "c-pocket", name: "Cushion", amount: 300 }),
  item({
    id: "loan",
    domain: "DEBT",
    categoryId: "c-loan",
    name: "Car loan",
    amount: 200,
    accountId: "a-car",
  }),
];

const paid = (over: Partial<Transaction>): Transaction =>
  ({ userId: "u", currency: "USD", status: "PAID", ...over }) as Transaction;

const transactions = [
  paid({
    id: "x1",
    domain: "INCOME",
    categoryId: "c-salary",
    name: "Salary",
    amount: 5000,
    occurredAt: day("2026-12-01"),
  }),
  paid({
    id: "x2",
    domain: "EXPENSE",
    categoryId: "c-rent",
    name: "Rent",
    amount: 1000,
    occurredAt: day("2026-12-02"),
    recurrentTransactionId: "rent",
    note: "December",
  }),
  paid({
    id: "x3",
    domain: "EXPENSE",
    categoryId: "c-food",
    name: "Groceries",
    amount: 300,
    amountFloor: 200,
    currency: "EUR",
    occurredAt: day("2026-12-05"),
    tags: ["t1"],
    paymentMethodId: "m1",
  }),
  paid({
    id: "x4",
    domain: "EXPENSE",
    categoryId: "c-rent",
    name: "Rent",
    amount: 900,
    occurredAt: day("2026-11-02"),
  }),
  paid({
    id: "x5",
    domain: "SAVING",
    categoryId: "c-pocket",
    name: "Cushion",
    amount: 3000,
    occurredAt: day("2026-10-01"),
    accountId: "a-pocket",
  }),
  paid({
    id: "x6",
    domain: "SAVING",
    categoryId: "c-pocket",
    name: "Took some out",
    amount: 500,
    direction: "OUT",
    occurredAt: day("2026-12-03"),
    accountId: "a-pocket",
  }),
  paid({
    id: "x7",
    domain: "INVESTMENT",
    categoryId: "c-fund",
    name: "ETF",
    amount: 2000,
    occurredAt: day("2026-09-01"),
    accountId: "a-broker",
  }),
  paid({
    id: "x8",
    domain: "INVESTMENT",
    categoryId: "c-fund",
    name: "Pension",
    amount: 4000,
    occurredAt: day("2026-09-01"),
    accountId: "a-pension",
  }),
  paid({
    id: "x9",
    domain: "DEBT",
    categoryId: "c-loan",
    name: "Car loan",
    amount: 10000,
    direction: "OUT",
    occurredAt: day("2026-12-04"),
    accountId: "a-car",
  }),
  paid({
    id: "x10",
    domain: "DEBT",
    categoryId: "c-loan",
    name: "Car loan",
    amount: 200,
    occurredAt: day("2026-12-10"),
    accountId: "a-car",
  }),
];

const accounts = [
  {
    id: "a-broker",
    userId: "u",
    domain: "INVESTMENT",
    name: "ISK",
    provider: "Avanza",
    currency: "USD",
  },
  {
    id: "a-pension",
    userId: "u",
    domain: "INVESTMENT",
    name: "Pension",
    currency: "USD",
    emergencyAvailable: false,
  },
  { id: "a-pocket", userId: "u", domain: "SAVING", name: "Cushion", currency: "USD" },
  { id: "a-car", userId: "u", domain: "DEBT", name: "Car", currency: "USD" },
  { id: "a-old", userId: "u", domain: "SAVING", name: "Closed", currency: "USD", archived: true },
] as Account[];

const valuations = [
  {
    id: "v1",
    userId: "u",
    domain: "INVESTMENT",
    accountId: "a-broker",
    asOf: day("2026-12-01"),
    value: 2500,
    gainPct: 25,
    costBasis: 2000,
    currency: "USD",
  },
] as InvestmentValuation[];

const data: WalletoData = {
  user: { mainCurrency: "USD" },
  plan,
  transactions,
  categories,
  tags: [{ id: "t1", userId: "u", name: "Home", key: "home" }],
  methods: [
    {
      id: "m1",
      userId: "u",
      name: "Visa",
      type: "CREDIT_CARD",
      currencies: ["EUR"],
      last4: "4242",
    },
  ] as WalletoData["methods"],
  accounts,
  valuations,
};

describe("reportContext", () => {
  it("reads the owner's display currency and saved scenario, like the app", () => {
    const { ctx, meta } = reportContext(
      { mainCurrency: "USD", displayCurrency: "EUR", scenario: "floor" },
      live
    );
    expect(ctx).toEqual({ rates: RATES, target: "EUR", scenario: "floor" });
    expect(meta).toEqual({ currency: "EUR", scenario: "best", exchangeRates: "live" });
  });

  it("defaults to USD and the worst case, and lets a call override both", () => {
    expect(reportContext({}, live).meta).toMatchObject({ currency: "USD", scenario: "worst" });
    const { ctx, meta } = reportContext({ mainCurrency: "USD" }, live, {
      currency: "SEK",
      scenario: "average",
    });
    expect(ctx).toMatchObject({ target: "SEK", scenario: "average" });
    expect(meta.scenario).toBe("average");
  });

  it("says when rates are stale or missing instead of passing a 1:1 sum off as converted", () => {
    expect(reportContext({}, { fx: RATES, stale: true }).meta.exchangeRates).toBe("stale");
    const missing = reportContext({}, null);
    expect(missing.meta.exchangeRates).toBe("unavailable");
    expect(missing.ctx.rates.rates.EUR).toBe(1);
  });

  it("names scenarios, checks currencies and rounds money", () => {
    expect(scenarioName("top")).toBe("worst");
    expect(isCurrency("COP")).toBe(true);
    expect(isCurrency("XXX")).toBe(false);
    expect(money(10.005 + 0.2)).toBe(10.21);
    expect(Object.is(money(-0.001), 0)).toBe(true);
  });
});

describe("month", () => {
  it("validates keys and steps back across a year", () => {
    expect(isMonthKey("2026-12")).toBe(true);
    expect(isMonthKey("2026-13")).toBe(false);
    expect(previousMonth("2026-01")).toBe("2025-12");
    expect(previousMonth("2026-12")).toBe("2026-11");
  });

  it("files a payment under the owner's month, not the server's", () => {
    const lateInBogota = new Date("2026-12-01T03:00:00.000Z");
    expect(monthOf(lateInBogota)).toBe("2026-12");
    expect(monthOf(lateInBogota, "America/Bogota")).toBe("2026-11");
  });
});

describe("nameResolvers", () => {
  const names = nameResolvers(data);
  it("turns ids into the names the app shows", () => {
    expect(names.category("c-rent")).toBe("Housing › Rent");
    expect(names.category("c-food")).toBe("Food");
    expect(names.category("nope")).toBeUndefined();
    expect(names.category(undefined)).toBeUndefined();
    expect(names.method("m1")).toContain("Visa");
    expect(names.method(undefined)).toBeUndefined();
    expect(names.account("a-broker")).toBe("Avanza - ISK");
    expect(names.account("nope")).toBeUndefined();
    expect(names.tags(["t1"])).toEqual(["Home"]);
    expect(names.tags([])).toBeUndefined();
  });
});

describe("planSummary", () => {
  it("adds the plan up per month, worst case, leaving hidden items out", () => {
    const summary = planSummary(data, USD);
    // Rent 1000 + groceries €300 (= $600) + TV 120/12; the hidden gym is out.
    expect(summary.monthly).toEqual({
      income: 5000,
      expenses: 1610,
      savings: 300,
      investments: 400,
      debtPayments: 200,
      leftOver: 2490,
    });
    expect(summary.verdict).toBe("on plan");
    expect(summary.hiddenItemsLeftOut).toBe(1);
    expect(summary.itemCounts).toMatchObject({ income: 1, expense: 3, debt: 1 });
    expect(summary.topExpenseCategories[0]).toEqual({
      category: "Housing › Rent",
      monthly: 1000,
      percent: 62.1,
    });
  });

  it("follows the scenario and flags an over-committed plan", () => {
    const best = reportContext({ mainCurrency: "USD" }, live, { scenario: "best" }).ctx;
    expect(planSummary(data, best).monthly.expenses).toBe(1410);
    const broke = planSummary({ ...data, plan: plan.filter((i) => i.domain !== "INCOME") }, USD);
    expect(broke.verdict).toBe("over-committed");
    expect(planSummary({ ...data, plan: [] }, USD).topExpenseCategories).toEqual([]);
  });

  it("matches the dashboard's own flow on the demo profile", () => {
    const demo = {
      plan: STORY_RECURRENT,
      categories: STORY_CATEGORIES,
      tags: STORY_TAGS,
      methods: STORY_PAYMENT_METHODS,
      accounts: STORY_ACCOUNTS,
    };
    const visible = STORY_RECURRENT.filter((i) => !i.hiddenFromDashboard);
    const flow = computeFlow(
      {
        INCOME: visible.filter((i) => i.domain === "INCOME"),
        EXPENSE: visible.filter((i) => i.domain === "EXPENSE"),
        SAVING: visible.filter((i) => i.domain === "SAVING"),
        INVESTMENT: visible.filter((i) => i.domain === "INVESTMENT"),
        DEBT: visible.filter((i) => i.domain === "DEBT"),
      },
      USD
    );
    expect(planSummary(demo, USD).monthly.leftOver).toBe(money(flow.net));
  });
});

describe("planItems", () => {
  it("lists every item, priciest per month first, with its band and names", () => {
    const items = planItems(data, USD);
    expect(items.map((i) => i.id)).toEqual([
      "salary",
      "rent",
      "food",
      "etf",
      "pocket",
      "loan",
      "gym",
      "tv",
    ]);
    const food = items.find((i) => i.id === "food")!;
    expect(food).toMatchObject({
      category: "Food",
      amount: 300,
      currency: "EUR",
      monthly: 600,
      variable: { lowest: 200, highest: 300, monthlyLowest: 400, monthlyHighest: 600 },
      nextPayment: "2026-12-20",
      tags: ["Home"],
      essential: true,
      essentialIsGuessed: true,
    });
    expect(items.find((i) => i.id === "gym")).toMatchObject({
      hiddenFromDashboard: true,
      essential: false,
    });
    expect(items.find((i) => i.id === "tv")!.monthly).toBe(10);
    expect(items.find((i) => i.id === "salary")).not.toHaveProperty("essential");
  });

  it("filters by domain", () => {
    expect(planItems(data, USD, { domain: "DEBT" }).map((i) => i.name)).toEqual(["Car loan"]);
  });
});

describe("activity", () => {
  it("lists one month's rows newest first, converted and named", () => {
    const result = listActivity(data, USD, { month: "2026-12" });
    expect(result.total).toBe(6);
    expect(result.truncated).toBe(false);
    expect(result.rows[0]).toMatchObject({ id: "x10", date: "2026-12-10", converted: 200 });
    const groceries = result.rows.find((r) => r.id === "x3")!;
    expect(groceries).toMatchObject({
      converted: 600,
      estimate: { lowest: 200, highest: 300 },
      fromPlan: false,
      tags: ["Home"],
    });
    expect(result.rows.find((r) => r.id === "x6")).toMatchObject({
      direction: "OUT",
      converted: -500,
    });
    expect(result.rows.find((r) => r.id === "x2")!.fromPlan).toBe(true);
  });

  it("filters by domain and text, and caps the page", () => {
    expect(listActivity(data, USD, { month: "2026-12", domain: "EXPENSE" }).total).toBe(2);
    expect(
      listActivity(data, USD, { month: "2026-12", search: " december " }).rows.map((r) => r.id)
    ).toEqual(["x2"]);
    expect(
      listActivity(data, USD, { month: "2026-12", search: "home" }).rows.map((r) => r.id)
    ).toEqual(["x3"]);
    const page = listActivity(data, USD, { month: "2026-12", limit: 2 });
    expect(page.rows).toHaveLength(2);
    expect(page.truncated).toBe(true);
    expect(listActivity(data, USD, { month: "2026-12", limit: 9999 }).rows).toHaveLength(6);
    expect(listActivity(data, USD, { month: "2025-01" }).rows).toEqual([]);
  });

  it("sums a month per domain: withdrawals net out and borrowing isn't a payment", () => {
    const summary = monthActivity(data, USD, { month: "2026-12", previous: "2026-11" });
    expect(summary.actual).toEqual({
      income: 5000,
      expenses: 1600,
      savings: -500,
      investments: 0,
      debtPayments: 200,
      leftOver: 3700,
    });
    expect(summary.previousMonth).toMatchObject({ month: "2026-11", actual: { expenses: 900 } });
    expect(summary.transactionCount).toBe(6);
    expect(summary.unconfirmedEstimates).toBe(1);
    expect(summary.topExpenseCategories).toEqual([
      { category: "Housing › Rent", amount: 1000, percent: 62.5 },
      { category: "Food", amount: 600, percent: 37.5 },
    ]);
  });

  it("reports an empty month as zeros", () => {
    const summary = monthActivity(data, USD, { month: "2025-01", previous: "2024-12" });
    expect(summary.actual.leftOver).toBe(0);
    expect(summary.topExpenseCategories).toEqual([]);
  });
});

describe("worthSummary", () => {
  it("values accounts and pockets, subtracts debts and lists each position", () => {
    const worth = worthSummary(data, USD, NOW);
    // Broker checked at 2500, pension 4000 contributed, pocket 3000 − 500, car 10000 − 200.
    expect(worth).toMatchObject({
      investments: 6500,
      savings: 2500,
      debts: 9800,
      netWorth: -800,
      debtsUnknown: false,
      empty: false,
      lastChecked: "2026-12-01",
    });
    expect(worth.investmentAccounts[0]).toMatchObject({
      name: "Pension",
      invested: 4000,
      value: 4000,
      gainPercent: 0,
    });
    expect(worth.investmentAccounts[1]).toMatchObject({
      name: "ISK",
      provider: "Avanza",
      value: 2500,
      gainPercent: 25,
      lastValueCheck: "2026-12-01",
    });
    expect(worth.savingsPockets.map((p) => p.name)).toEqual(["Cushion"]);
    expect(worth.debtList[0]).toMatchObject({ name: "Car", owed: 9800, repaid: 200 });
  });

  it("leaves out a debt nobody recorded a balance for, and says so", () => {
    const worth = worthSummary(
      { ...data, transactions: transactions.filter((t) => t.id !== "x9") },
      USD,
      NOW
    );
    expect(worth.debtsUnknown).toBe(true);
    expect(worth.debts).toBe(0);
    expect(worth.debtList[0].owed).toBeUndefined();
  });

  it("is empty with nothing to value, and agrees with itself on the demo profile", () => {
    const empty = worthSummary(
      { accounts: [], transactions: [], valuations: [], categories },
      USD,
      NOW
    );
    expect(empty).toMatchObject({ empty: true, netWorth: 0 });
    const demo = worthSummary(
      {
        accounts: STORY_ACCOUNTS,
        transactions: STORY_TRANSACTIONS,
        valuations: STORY_VALUATIONS,
        categories: STORY_CATEGORIES,
      },
      USD,
      new Date()
    );
    expect(demo.netWorth).toBeCloseTo(demo.investments + demo.savings - demo.debts, 1);
  });
});

describe("runwaySummary", () => {
  it("drains savings with essentials and debt, pausing the rest", () => {
    const runway = runwaySummary(data, USD, NOW);
    // Essentials: rent 1000 + groceries 600; TV is a subscription; debt 200.
    expect(runway.monthly).toMatchObject({
      essentials: 1600,
      debtPayments: 200,
      burn: 1800,
      pausedSpending: 10,
      pausedContributions: 700,
      benefit: 0,
    });
    expect(runway.cushion).toMatchObject({
      total: 2500,
      savings: 2500,
      investmentsCounted: 0,
      investmentsAvailable: 2500,
      investmentsKeptInvested: 4000,
      includeInvestments: false,
    });
    expect(runway.runwayMonths).toBe(1.4);
    expect(runway.runwayMonthsKeepingEverything).toBe(1);
    expect(runway.essentials.map((e) => e.name)).toEqual(["Rent", "Groceries"]);
    expect(runway.nonEssentials).toEqual([{ name: "TV", monthly: 10 }]);
  });

  it("uses the owner's emergency plan: investments as cash, severance and benefit", () => {
    const runway = runwaySummary(
      {
        ...data,
        user: {
          mainCurrency: "USD",
          emergencyPlan: {
            currency: "EUR",
            benefitMonthly: 400,
            benefitMonths: 3,
            severance: 500,
            includeInvestments: true,
          },
        },
      },
      USD,
      NOW
    );
    expect(runway.cushion).toMatchObject({
      total: 6000,
      investmentsCounted: 2500,
      severance: 1000,
    });
    expect(runway.monthly).toMatchObject({ benefit: 800, benefitMonths: 3 });
    // 6000 − 3 × 1000 = 3000, then 1800 a month.
    expect(runway.runwayMonths).toBe(4.7);
  });

  it("reports null when the cushion outlasts ten years", () => {
    const runway = runwaySummary({ ...data, plan: [] }, USD, NOW);
    expect(runway.runwayMonths).toBeNull();
    expect(runway.capMonths).toBe(120);
  });
});
