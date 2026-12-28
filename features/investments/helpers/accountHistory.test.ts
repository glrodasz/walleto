import { accountHistory } from "./accountHistory";
import type { Timestamp, Transaction } from "../../../types";

const ts = (date: Date): Timestamp => ({
  seconds: Math.floor(date.getTime() / 1000),
  nanoseconds: 0,
  toDate: () => date,
});

const NOW = new Date(2026, 11, 1);

const tx = (id: string, date: Date, overrides: Partial<Transaction> = {}): Transaction => ({
  id,
  userId: "u1",
  domain: "DEBT",
  categoryId: "loans",
  name: id,
  amount: 100,
  currency: "USD",
  occurredAt: ts(date),
  status: "PAID",
  ...overrides,
});

describe("accountHistory", () => {
  it("keeps every past movement of the account, from any month, newest first", () => {
    const rows = [
      tx("old", new Date(2025, 2, 4), { accountId: "a1" }),
      tx("new", new Date(2026, 10, 20), { accountId: "a1", direction: "OUT" }),
      tx("mid", new Date(2026, 5, 1), { accountId: "a1" }),
    ];
    expect(accountHistory(rows, { accountId: "a1" }, NOW).map((t) => t.id)).toEqual([
      "new",
      "mid",
      "old",
    ]);
  });

  it("lists a movement dated today even before its stored noon", () => {
    const morning = new Date(2026, 11, 28, 10, 51);
    const rows = [
      tx("today", new Date(2026, 11, 28, 12), { accountId: "a1" }),
      tx("tomorrow", new Date(2026, 11, 29, 12), { accountId: "a1" }),
    ];
    expect(accountHistory(rows, { accountId: "a1" }, morning).map((t) => t.id)).toEqual(["today"]);
  });

  it("leaves out other accounts, skipped rows and rows still in the future", () => {
    const rows = [
      tx("mine", new Date(2026, 9, 1), { accountId: "a1" }),
      tx("other", new Date(2026, 9, 1), { accountId: "a2" }),
      tx("skipped", new Date(2026, 9, 1), { accountId: "a1", status: "SKIPPED" }),
      tx("future", new Date(2026, 11, 15), { accountId: "a1", status: "PENDING" }),
    ];
    expect(accountHistory(rows, { accountId: "a1" }, NOW).map((t) => t.id)).toEqual(["mine"]);
  });

  it("reads the No account bucket as the domain's rows filed under none", () => {
    const rows = [
      tx("loose", new Date(2026, 9, 1)),
      tx("filed", new Date(2026, 9, 2), { accountId: "a1" }),
      tx("saving", new Date(2026, 9, 3), { domain: "SAVING" }),
    ];
    expect(accountHistory(rows, { domain: "DEBT" }, NOW).map((t) => t.id)).toEqual(["loose"]);
  });
});
