import { fireEvent, render, screen, within } from "@testing-library/react";
import { AccountHistory } from "./AccountHistory";
import { IDENTITY_RATES } from "../../../helpers/fx";
import { DEFAULT_PREFERENCES, PreferencesContext } from "../../../hooks/usePreferences";
import type { Currency, Timestamp, Transaction } from "../../../types";

const ts = (date: Date): Timestamp => ({
  seconds: Math.floor(date.getTime() / 1000),
  nanoseconds: 0,
  toDate: () => date,
});

const NOW = new Date(2026, 11, 1);
const ctx = { rates: IDENTITY_RATES, target: "USD" as Currency };

/** Twelve transfers into the "No debt" bucket, one a month back from November. */
const TRANSFERS: Transaction[] = Array.from({ length: 12 }, (_, i) => ({
  id: `t${i}`,
  userId: "u1",
  domain: "DEBT",
  categoryId: "loans",
  name: `Transfer ${i + 1}`,
  amount: 100 + i,
  currency: "USD",
  direction: "OUT",
  occurredAt: ts(new Date(2026, i - 1, 10)),
  status: "PAID",
}));

const props = {
  domain: "DEBT" as const,
  selector: { domain: "DEBT" as const },
  transactions: TRANSFERS,
  categories: [{ id: "loans", name: "Loans" }],
  ctx,
  currency: "USD" as Currency,
  now: NOW,
};

const names = () =>
  within(screen.getByRole("list"))
    .getAllByRole("listitem")
    .map((li) => li.querySelector(".tx-name")?.textContent);

describe("AccountHistory", () => {
  it("shows ten movements per page, newest first, across every month", () => {
    render(<AccountHistory {...props} />);
    expect(screen.getByText("12 transactions")).toBeInTheDocument();
    expect(names()).toEqual([
      "Transfer 12",
      "Transfer 11",
      "Transfer 10",
      "Transfer 9",
      "Transfer 8",
      "Transfer 7",
      "Transfer 6",
      "Transfer 5",
      "Transfer 4",
      "Transfer 3",
    ]);
    expect(screen.getAllByText("Borrowed · Loans")).toHaveLength(10);

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(names()).toEqual(["Transfer 2", "Transfer 1"]);
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
  });

  it("renders nothing when the account has no movements", () => {
    const { container } = render(<AccountHistory {...props} transactions={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("speaks Spanish inside a Spanish preference", () => {
    render(
      <PreferencesContext.Provider value={{ ...DEFAULT_PREFERENCES, language: "es" }}>
        <AccountHistory {...props} />
      </PreferencesContext.Provider>
    );
    expect(screen.getByText("12 movimientos")).toBeInTheDocument();
    expect(screen.getAllByText("Préstamo · Loans")).toHaveLength(10);
  });
});
