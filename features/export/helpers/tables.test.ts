import type { RecurrentTransaction, Timestamp, Transaction } from "../../../types";
import { activityTable, planTable, toCsvRows, type ExportLookups } from "./tables";

const ts = (iso: string) => ({ toDate: () => new Date(iso) }) as Timestamp;

const lookups: ExportLookups = {
  categories: [
    { id: "food", name: "Food" },
    { id: "groceries", name: "Groceries", parentId: "food" },
    { id: "salary", name: "Salary" },
    { id: "loans", name: "Loans" },
  ],
  tags: [
    { id: "t1", name: "Trip2026" },
    { id: "t2", name: "Home" },
  ],
  methods: [{ id: "m1", name: "Visa", type: "CREDIT_CARD", last4: "4242" }],
  accounts: [{ id: "a1", name: "Car loan", provider: "Bank" }],
};

const tx = (over: Partial<Transaction>): Transaction => ({
  userId: "u",
  domain: "EXPENSE",
  categoryId: "groceries",
  name: "Market",
  amount: 50,
  currency: "EUR",
  occurredAt: ts("2026-10-05T00:00:00Z"),
  status: "PAID",
  ...over,
});

const range = { from: "2026-09-01", to: "2026-12-02" };

describe("activityTable", () => {
  it("writes a translated header", () => {
    const [header] = activityTable([], lookups, range, { language: "es" });
    expect(header.slice(0, 5)).toEqual(["Fecha", "Mes", "Tipo", "Movimiento", "Nombre"]);
  });

  it("leaves out removed payments, which the app never lists", () => {
    // Bear went from monthly (39) to yearly (399): the monthly rows from the
    // old schedule stay in the ledger as SKIPPED, sometimes more than one a day.
    const bear = { name: "Bear", recurrentTransactionId: "bear", currency: "SEK" as const };
    const rows = activityTable(
      [
        tx({ ...bear, id: "bear_2026-10-08", amount: 39, status: "SKIPPED" }),
        tx({ ...bear, id: "bear_2026-10-09", amount: 39, status: "SKIPPED" }),
        tx({ ...bear, id: "bear_2026-09-27", amount: 399, occurredAt: ts("2026-09-27T10:00:00Z") }),
        tx({ name: "Pending bill", status: "PENDING" }),
      ],
      lookups,
      range,
      { language: "en" }
    ).slice(1);
    expect(rows.map((row) => [row[4], row[7], row[16]])).toEqual([
      ["Bear", 399, "Paid"],
      ["Pending bill", 50, "Pending"],
    ]);
  });

  it("resolves ids into the names the owner sees", () => {
    const [, row] = activityTable(
      [
        tx({
          paymentMethodId: "m1",
          tags: ["t1", "t2"],
          recurrentTransactionId: "r1",
          amountFloor: 30,
          note: "weekly shop",
        }),
      ],
      lookups,
      range,
      { language: "en" }
    );
    expect(row).toEqual([
      { date: "2026-10-05" },
      "2026-10",
      "Expense",
      "",
      "Market",
      "Food",
      "Groceries",
      50,
      30,
      "EUR",
      null,
      "",
      "Visa - 4242",
      "",
      "Trip2026, Home",
      "Yes",
      "Paid",
      "weekly shop",
    ]);
  });

  it("names the movement on account domains", () => {
    const rows = activityTable(
      [
        tx({ domain: "DEBT", categoryId: "loans", accountId: "a1", direction: "OUT" }),
        tx({ domain: "DEBT", categoryId: "loans", accountId: "a1", name: "Pay" }),
      ],
      lookups,
      range,
      { language: "es" }
    );
    expect(rows[1][3]).toBe("Préstamo");
    expect(rows[1][13]).toBe("Bank - Car loan");
    expect(rows[2][3]).toBe("Abono");
  });

  it("keeps only the range, oldest first, reading days in the owner's zone", () => {
    const rows = activityTable(
      [
        tx({ name: "Late", occurredAt: ts("2026-11-30T23:00:00Z") }),
        tx({ name: "Too old", occurredAt: ts("2026-08-31T12:00:00Z") }),
        tx({ name: "Future", occurredAt: ts("2026-12-10T12:00:00Z") }),
        tx({ name: "Early", occurredAt: ts("2026-09-01T00:00:00Z") }),
      ],
      lookups,
      range,
      { language: "en", timeZone: "Europe/Stockholm" }
    );
    expect(rows.slice(1).map((r) => [r[0], r[4]])).toEqual([
      [{ date: "2026-09-01" }, "Early"],
      [{ date: "2026-12-01" }, "Late"],
    ]);
  });

  it("leaves names blank when what they point at is gone", () => {
    const [, row] = activityTable(
      [tx({ categoryId: "gone", paymentMethodId: "gone", accountId: "gone" })],
      lookups,
      range,
      { language: "en" }
    );
    expect([row[5], row[6], row[12], row[13]]).toEqual(["", "", "", ""]);
  });
});

describe("planTable", () => {
  const item = (over: Partial<RecurrentTransaction>): RecurrentTransaction => ({
    userId: "u",
    domain: "EXPENSE",
    categoryId: "groceries",
    name: "Groceries",
    amount: 600,
    currency: "EUR",
    frequency: "MONTHLY",
    startDate: ts("2026-01-01T00:00:00Z"),
    active: true,
    ...over,
  });

  it("lists active items first, then by type and name", () => {
    const rows = planTable(
      [
        item({ name: "Old gym", active: false }),
        item({ name: "Rent" }),
        item({ name: "Salary", domain: "INCOME", categoryId: "salary", frequency: "MONTHLY" }),
      ],
      lookups,
      { language: "en" }
    );
    expect(rows.slice(1).map((r) => [r[0], r[1], r[13]])).toEqual([
      ["Salary", "Income", "Yes"],
      ["Rent", "Expense", "Yes"],
      ["Old gym", "Expense", "No"],
    ]);
  });

  it("writes cadence, dates and band in the owner's language", () => {
    const [, row] = planTable(
      [
        item({
          amountFloor: 400,
          frequency: "YEARLY",
          endDate: ts("2027-01-01T00:00:00Z"),
        }),
      ],
      lookups,
      { language: "pt" }
    );
    expect(row.slice(4, 10)).toEqual([
      600,
      400,
      "EUR",
      "Anual",
      { date: "2026-01-01" },
      { date: "2027-01-01" },
    ]);
  });
});

describe("toCsvRows", () => {
  it("writes dates as ISO text and blanks as null", () => {
    expect(toCsvRows([[{ date: "2026-10-05" }, 5, undefined, "x"]])).toEqual([
      ["2026-10-05", 5, null, "x"],
    ]);
  });
});
