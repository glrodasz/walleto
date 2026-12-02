import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RecurrentTransactionModal } from "./RecurrentTransactionModal";
import { anchorStartDate } from "../../../helpers/scheduleAnchor";

const createItem = jest.fn().mockResolvedValue("item1");
let recurringItems: unknown[] = [];
const updateItem = jest.fn().mockResolvedValue(undefined);
const createTransaction = jest.fn().mockResolvedValue("tx1");
const updateTransaction = jest.fn().mockResolvedValue(undefined);
const convertItem = jest.fn().mockResolvedValue(undefined);
const materializeNow = jest.fn().mockResolvedValue(undefined);

jest.mock("../../../hooks/useUserDoc", () => ({
  useUserDoc: () => ({ userDoc: { mainCurrency: "USD" } }),
}));
const CATEGORIES = {
  EXPENSE: [
    { id: "c1", userId: "u", domain: "EXPENSE", name: "Groceries" },
    { id: "c2", userId: "u", domain: "EXPENSE", name: "Mortgage" },
  ],
  INCOME: [{ id: "c1", userId: "u", domain: "INCOME", name: "Freelance" }],
  SAVING: [{ id: "c1", userId: "u", domain: "SAVING", name: "Emergency fund" }],
  DEBT: [
    { id: "d1", userId: "u", domain: "DEBT", name: "Loans" },
    { id: "d2", userId: "u", domain: "DEBT", name: "Mortgage" },
  ],
} as Record<string, unknown[]>;
// While true, asking for debts still hands back the expense list — the
// moment between a domain switch and the new snapshot.
let staleDebts = false;
jest.mock("../../../hooks/useCategories", () => ({
  useCategories: (domain: string) => ({
    categories: CATEGORIES[domain === "DEBT" && staleDebts ? "EXPENSE" : domain] ?? [],
    loading: false,
    error: null,
    create: jest.fn(),
  }),
}));
jest.mock("../../../hooks/usePaymentMethods", () => ({
  usePaymentMethods: () => ({ methods: [], create: jest.fn() }),
}));
jest.mock("../../../hooks/useTags", () => ({
  useTags: () => ({ tags: [], loading: false, error: null, create: jest.fn() }),
}));
jest.mock("../../../hooks/useAccounts", () => ({
  useAccounts: () => ({ accounts: [], loading: false, error: null, create: jest.fn() }),
}));
jest.mock("../../../hooks/useRecurrentTransactions", () => ({
  useRecurrentTransactions: () => ({
    items: recurringItems,
    create: createItem,
    update: updateItem,
  }),
  convertItem: (...args: unknown[]) => convertItem(...args),
}));
jest.mock("../../../hooks/useTransactions", () => ({
  createTransaction: (...args: unknown[]) => createTransaction(...args),
  updateTransaction: (...args: unknown[]) => updateTransaction(...args),
}));
jest.mock("../../../hooks/useMaterialize", () => ({
  materializeNow: () => materializeNow(),
}));
jest.mock("../../../hooks/useInvestmentValuations", () => ({
  createInvestmentValuation: jest.fn(),
}));

beforeEach(() => {
  recurringItems = [];
  staleDebts = false;
  createItem.mockClear();
  updateItem.mockClear();
  createTransaction.mockClear();
  updateTransaction.mockClear();
  convertItem.mockClear();
  materializeNow.mockClear();
});

function fill() {
  fireEvent.change(screen.getByLabelText("Category"), { target: { value: "c1" } });
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Laptop" } });
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "2000" } });
}

describe("RecurrentTransactionModal — one time vs recurring", () => {
  it("records a one-time entry as a plain transaction, not a plan", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open onClose={onClose} />);
    fill();
    fireEvent.change(screen.getByLabelText("Frequency"), { target: { value: "ONE_TIME" } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-09-04" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createItem).not.toHaveBeenCalled();
    expect(materializeNow).not.toHaveBeenCalled();
    expect(createTransaction).toHaveBeenCalledWith({
      domain: "EXPENSE",
      categoryId: "c1",
      name: "Laptop",
      amount: 2000,
      currency: "USD",
      occurredAt: anchorStartDate({ frequency: "ONE_TIME", date: "2026-09-04" }).toISOString(),
      status: "PAID",
    });
  });

  it("still creates a recurrent item for a monthly schedule", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open onClose={onClose} />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Add to plan" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createTransaction).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith(expect.objectContaining({ frequency: "MONTHLY" }));
  });
});

describe("RecurrentTransactionModal — one-off entry point", () => {
  it("opens on One time with the domain's copy and saves a PAID transaction", async () => {
    const onClose = jest.fn();
    render(
      <RecurrentTransactionModal
        domain="EXPENSE"
        open
        initialFrequency="ONE_TIME"
        onClose={onClose}
      />
    );
    expect(screen.getByRole("dialog", { name: "Log a one-off expense" })).toBeInTheDocument();
    expect(screen.getByLabelText("Frequency")).toHaveValue("ONE_TIME");
    expect(screen.getByLabelText("Name")).toHaveAttribute("placeholder", "Groceries");

    fill();
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-09-04" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createItem).not.toHaveBeenCalled();
    expect(createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ domain: "EXPENSE", status: "PAID", amount: 2000 })
    );
  });
});

describe("RecurrentTransactionModal — direction on an account", () => {
  it("offers deposit / withdrawal on a one-off and sends OUT only when chosen", async () => {
    const onClose = jest.fn();
    render(
      <RecurrentTransactionModal
        domain="SAVING"
        open
        initialFrequency="ONE_TIME"
        onClose={onClose}
      />
    );
    fill();
    expect(screen.getByRole("radio", { name: "Deposit" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Withdrawal" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createTransaction).toHaveBeenCalledWith(expect.objectContaining({ direction: "OUT" }));
  });

  it("calls it borrowed on a debt, and hides it on expenses and on a plan", () => {
    const { unmount } = render(
      <RecurrentTransactionModal
        domain="DEBT"
        open
        initialFrequency="ONE_TIME"
        onClose={jest.fn()}
      />
    );
    expect(screen.getByRole("radio", { name: "Borrowed" })).toBeInTheDocument();
    unmount();
    render(
      <RecurrentTransactionModal
        domain="EXPENSE"
        open
        initialFrequency="ONE_TIME"
        onClose={jest.fn()}
      />
    );
    expect(screen.queryByRole("radiogroup", { name: "Direction" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Frequency"), { target: { value: "MONTHLY" } });
    expect(screen.queryByRole("radiogroup", { name: "Direction" })).toBeNull();
  });
});

describe("RecurrentTransactionModal — this pays off a debt", () => {
  it("files a new expense under Debts as a repayment", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open onClose={onClose} />);
    fill();
    fireEvent.click(screen.getByRole("checkbox", { name: /This pays off a debt/ }));
    // The category list is now the debts' one; with no debt "Groceries" the
    // pick falls back to Loans, and a debt can be named.
    expect(screen.getByLabelText("Debt")).toBeInTheDocument();
    expect(screen.getByLabelText("Category")).toHaveValue("d1");
    fireEvent.click(screen.getByRole("button", { name: "Add to plan" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createItem).toHaveBeenCalledWith(
      expect.objectContaining({ domain: "DEBT", type: "LOAN_PAYMENT", categoryId: "d1" })
    );
    expect(convertItem).not.toHaveBeenCalled();
  });

  it("moves the pick to the debt category with the same name", () => {
    render(<RecurrentTransactionModal domain="EXPENSE" open onClose={jest.fn()} />);
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "c2" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /This pays off a debt/ }));
    expect(screen.getByLabelText("Category")).toHaveValue("d2");
  });

  it("never picks an expense category while the debt list is still loading", async () => {
    const onClose = jest.fn();
    const { rerender } = render(
      <RecurrentTransactionModal domain="EXPENSE" open onClose={onClose} />
    );
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "c2" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Apto Mortgage" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "2504" } });
    staleDebts = true;
    fireEvent.click(screen.getByRole("checkbox", { name: /This pays off a debt/ }));
    // The snapshot for debts lands.
    staleDebts = false;
    rerender(<RecurrentTransactionModal domain="EXPENSE" open onClose={onClose} />);
    expect(screen.getByLabelText("Category")).toHaveValue("d2");
    fireEvent.click(screen.getByRole("button", { name: "Add to plan" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createItem).toHaveBeenCalledWith(
      expect.objectContaining({ domain: "DEBT", categoryId: "d2" })
    );
  });

  it("converts an existing expense item first, then patches the rest without the category", async () => {
    const carLoan = {
      id: "car",
      userId: "u",
      domain: "EXPENSE",
      categoryId: "c1",
      name: "Car loan",
      amount: 420,
      currency: "USD",
      frequency: "MONTHLY",
      active: true,
      startDate: { toDate: () => new Date(2026, 0, 5, 12) },
    } as never;
    recurringItems = [carLoan];
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open item={carLoan} onClose={onClose} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /This pays off a debt/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(convertItem).toHaveBeenCalledWith("car", { domain: "DEBT", categoryId: "d1" });
    expect(updateItem).toHaveBeenCalledWith(
      "car",
      expect.not.objectContaining({ categoryId: expect.anything() })
    );
    expect(convertItem.mock.invocationCallOrder[0]).toBeLessThan(
      updateItem.mock.invocationCallOrder[0]
    );
  });

  it("is not offered on a ledger row or on other domains", () => {
    const { unmount } = render(
      <RecurrentTransactionModal domain="INCOME" open onClose={jest.fn()} />
    );
    expect(screen.queryByRole("checkbox", { name: /pays off a debt/ })).toBeNull();
    unmount();
    render(
      <RecurrentTransactionModal
        domain="EXPENSE"
        open
        transaction={
          {
            id: "t1",
            userId: "u",
            domain: "EXPENSE",
            categoryId: "c1",
            name: "Coffee",
            amount: 4,
            currency: "USD",
            status: "PAID",
            occurredAt: { toDate: () => new Date(2026, 8, 1, 12) },
          } as never
        }
        onClose={jest.fn()}
      />
    );
    expect(screen.queryByRole("checkbox", { name: /pays off a debt/ })).toBeNull();
  });
});

describe("RecurrentTransactionModal — editing a transaction", () => {
  const existing = {
    id: "t9",
    userId: "u",
    domain: "EXPENSE" as const,
    categoryId: "c1",
    name: "Bread",
    amount: 12.5,
    currency: "USD" as const,
    occurredAt: { seconds: 0, nanoseconds: 0, toDate: () => new Date(2026, 8, 3, 12) },
    status: "PAID" as const,
  };

  it("prefills the row, pins the frequency, and patches only what changed", async () => {
    const onClose = jest.fn();
    render(
      <RecurrentTransactionModal domain="EXPENSE" open transaction={existing} onClose={onClose} />
    );

    expect(screen.getByRole("dialog", { name: "Edit Bread" })).toBeInTheDocument();
    expect(screen.getByLabelText("Frequency")).toHaveValue("ONE_TIME");
    expect(screen.getByLabelText("Frequency")).toBeDisabled();
    expect(screen.getByLabelText("Name")).toHaveValue("Bread");
    expect(screen.getByLabelText("Amount")).toHaveValue("12.5");
    expect(screen.getByLabelText("Date")).toHaveValue("2026-09-03");

    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "14" } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-09-04" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateTransaction).toHaveBeenCalledWith("t9", {
      amount: 14,
      occurredAt: anchorStartDate({ frequency: "ONE_TIME", date: "2026-09-04" }).toISOString(),
    });
    expect(createTransaction).not.toHaveBeenCalled();
  });

  it("does not call the API when nothing changed", async () => {
    const onClose = jest.fn();
    render(
      <RecurrentTransactionModal domain="EXPENSE" open transaction={existing} onClose={onClose} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateTransaction).not.toHaveBeenCalled();
  });
});

describe("RecurrentTransactionModal — charged pair belongs to one-offs", () => {
  const toggle = () => screen.queryByLabelText(/My card was charged a different amount/);

  it("hides the toggle on a recurring schedule and never sends the pair", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open onClose={onClose} />);
    expect(toggle()).toBeNull();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Add to plan" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createItem.mock.calls[0][0]).not.toHaveProperty("chargedAmount");
  });

  it("offers it on One time and on a ledger row", () => {
    const { unmount } = render(
      <RecurrentTransactionModal
        domain="EXPENSE"
        open
        initialFrequency="ONE_TIME"
        onClose={jest.fn()}
      />
    );
    expect(toggle()).toBeInTheDocument();
    unmount();
    render(
      <RecurrentTransactionModal
        domain="EXPENSE"
        open
        transaction={{
          id: "t1",
          userId: "u",
          domain: "EXPENSE",
          categoryId: "c1",
          name: "Bread",
          amount: 5,
          currency: "USD",
          chargedAmount: 20000,
          chargedCurrency: "COP",
          occurredAt: { seconds: 0, nanoseconds: 0, toDate: () => new Date(2026, 8, 3, 12) },
          status: "PAID",
        }}
        onClose={jest.fn()}
      />
    );
    expect(toggle()).toBeChecked();
    expect(screen.getByLabelText("Charged amount")).toHaveValue("20000");
  });
});

describe("RecurrentTransactionModal — inheritance", () => {
  const existing = {
    id: "rt1",
    userId: "u",
    domain: "EXPENSE" as const,
    categoryId: "c1",
    name: "Netflix",
    amount: 15,
    currency: "USD" as const,
    frequency: "MONTHLY" as const,
    startDate: { seconds: 0, nanoseconds: 0, toDate: () => new Date(2026, 0, 15, 12) },
    active: true,
    note: "Family plan",
    inheritNote: false,
  };

  it("sends the inherit flags on create and hides them on One time", () => {
    const { unmount } = render(
      <RecurrentTransactionModal domain="EXPENSE" open onClose={jest.fn()} />
    );
    expect(screen.getByLabelText("Apply the note to each payment")).toBeInTheDocument();
    unmount();
    render(
      <RecurrentTransactionModal
        domain="EXPENSE"
        open
        initialFrequency="ONE_TIME"
        onClose={jest.fn()}
      />
    );
    expect(screen.queryByLabelText("Apply the note to each payment")).toBeNull();
  });

  it("offers to update existing payments when inheritance is switched on, and sends applyToExisting", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open item={existing} onClose={onClose} />);
    expect(screen.queryByLabelText(/Also update the existing payments/)).toBeNull();

    fireEvent.click(screen.getByLabelText("Apply the note to each payment"));
    const also = screen.getByLabelText(/Also update the existing payments/);
    fireEvent.click(also);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateItem).toHaveBeenCalledWith(
      "rt1",
      expect.objectContaining({ note: "Family plan", inheritNote: true, applyToExisting: true })
    );
  });

  it("does not send applyToExisting when the box is left unticked", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open item={existing} onClose={onClose} />);
    fireEvent.click(screen.getByLabelText("Apply the note to each payment"));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateItem.mock.calls[0][1]).not.toHaveProperty("applyToExisting");
  });

  it("keeps the start date when the schedule is untouched, so the history stays in the plan", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open item={existing} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Netflix Premium" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateItem.mock.calls[0][1]).toMatchObject({ name: "Netflix Premium" });
    expect(updateItem.mock.calls[0][1]).not.toHaveProperty("startDate");
  });

  it("sends a new start date when the payment day changes", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open item={existing} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText("Payment day"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const sent = new Date(updateItem.mock.calls[0][1].startDate);
    expect(sent.getDate()).toBe(20);
  });
});

describe("RecurrentTransactionModal — a row's recurring item", () => {
  const netflix = {
    id: "rt1",
    userId: "u",
    domain: "EXPENSE" as const,
    categoryId: "c1",
    name: "Netflix",
    amount: 15,
    currency: "USD" as const,
    frequency: "MONTHLY" as const,
    startDate: { seconds: 0, nanoseconds: 0, toDate: () => new Date(2026, 0, 15, 12) },
    nextOccurrence: { seconds: 0, nanoseconds: 0, toDate: () => new Date(2026, 9, 15, 12) },
    active: true,
  };
  const row = {
    id: "t9",
    userId: "u",
    domain: "EXPENSE" as const,
    recurrentTransactionId: "rt1",
    categoryId: "c1",
    name: "Netflix",
    amount: 15,
    currency: "USD" as const,
    occurredAt: { seconds: 0, nanoseconds: 0, toDate: () => new Date(2026, 8, 15, 12) },
    status: "PAID" as const,
  };

  it("names the item and hands off to its editor", () => {
    recurringItems = [netflix];
    const onOpenItem = jest.fn();
    render(
      <RecurrentTransactionModal
        domain="EXPENSE"
        open
        transaction={row}
        onOpenItem={onOpenItem}
        onClose={jest.fn()}
      />
    );
    expect(screen.getByText(/Part of the recurring item/)).toHaveTextContent(
      "Netflix · Monthly · next Oct 15"
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit the recurring item" }));
    expect(onOpenItem).toHaveBeenCalledWith(netflix);
  });

  it("says nothing when the item is gone", () => {
    render(
      <RecurrentTransactionModal domain="EXPENSE" open transaction={row} onClose={jest.fn()} />
    );
    expect(screen.queryByText(/Part of the recurring item/)).toBeNull();
  });
});

describe("RecurrentTransactionModal — reflect monthly", () => {
  it("offers the spread only for non-monthly cadences and sends the flag", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open onClose={onClose} />);
    expect(screen.queryByLabelText(/Reflect it as a monthly amount/)).toBeNull();

    fill();
    fireEvent.change(screen.getByLabelText("Frequency"), { target: { value: "YEARLY" } });
    const box = screen.getByLabelText(/Reflect it as a monthly amount/);
    expect(box.closest("label")).toHaveTextContent("$166.67 a month");
    fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: "Add to plan" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createItem).toHaveBeenCalledWith(
      expect.objectContaining({ frequency: "YEARLY", spreadMonthly: true })
    );
  });
});

describe("RecurrentTransactionModal — essential", () => {
  it("shows the guess, and sends the flag only once the owner sets it", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open onClose={onClose} />);
    fill();
    const box = screen.getByRole("checkbox", { name: /Essential/ });
    // "Groceries" isn't a dispensable default, so the guess is essential.
    expect(box).toBeChecked();
    expect(box.closest("label")).toHaveTextContent("Guessed from category");

    fireEvent.click(screen.getByRole("button", { name: "Add to plan" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createItem.mock.calls[0][0]).not.toHaveProperty("essential");
  });

  it("explains the guess from the tag without flipping the box", () => {
    render(<RecurrentTransactionModal domain="EXPENSE" open onClose={jest.fn()} />);
    fill();
    const tag = screen.getByRole("button", { name: "Guessed from category: why?" });
    fireEvent.click(tag);
    expect(tag).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("checkbox", { name: /Essential/ })).toBeChecked();
    expect(screen.getByRole("tooltip")).toHaveTextContent("your choice overrides the guess");
  });

  it("sends an explicit choice on create", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open onClose={onClose} />);
    fill();
    fireEvent.click(screen.getByRole("checkbox", { name: /Essential/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add to plan" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createItem).toHaveBeenCalledWith(expect.objectContaining({ essential: false }));
  });

  it("patches it only when it changed", async () => {
    const gym = {
      id: "gym",
      userId: "u",
      domain: "EXPENSE",
      categoryId: "c1",
      name: "Gym",
      amount: 45,
      currency: "USD",
      frequency: "MONTHLY",
      active: true,
      essential: false,
      startDate: { toDate: () => new Date(2026, 0, 5, 12) },
    } as never;
    recurringItems = [gym];
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open item={gym} onClose={onClose} />);
    expect(screen.getByRole("checkbox", { name: /Essential/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: /Essential/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateItem).toHaveBeenCalledWith("gym", expect.objectContaining({ essential: true }));
  });

  it("is not offered on a one-off or outside expenses", () => {
    render(
      <RecurrentTransactionModal
        domain="EXPENSE"
        open
        initialFrequency="ONE_TIME"
        onClose={jest.fn()}
      />
    );
    expect(screen.queryByRole("checkbox", { name: /Essential/ })).toBeNull();
  });
});

describe("RecurrentTransactionModal — variable amount", () => {
  const tick = () => fireEvent.click(screen.getByRole("checkbox", { name: /Amount varies/ }));

  it("splits the amount into From / Up to and sends the band on a plan item", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="EXPENSE" open onClose={onClose} />);
    fill();
    tick();
    expect(screen.getByLabelText("Up to")).toHaveValue("2000");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to plan" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createItem).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 2000, amountFloor: 1500 })
    );
  });

  it("refuses a floor at or above the top", async () => {
    render(<RecurrentTransactionModal domain="EXPENSE" open onClose={jest.fn()} />);
    fill();
    tick();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2000" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to plan" }));
    expect(await screen.findByText(/lower amount must be above zero/)).toBeInTheDocument();
    expect(createItem).not.toHaveBeenCalled();
  });

  it("sends the band on a one-off and hides the charged pair while it's on", async () => {
    const onClose = jest.fn();
    render(
      <RecurrentTransactionModal
        domain="EXPENSE"
        open
        initialFrequency="ONE_TIME"
        onClose={onClose}
      />
    );
    fill();
    tick();
    expect(screen.queryByLabelText(/My card was charged a different amount/)).toBeNull();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 2000, amountFloor: 1000 })
    );
  });

  it("confirms a variable row when it's unticked: the real amount, the band dropped", async () => {
    const onClose = jest.fn();
    const row = {
      id: "t7",
      userId: "u",
      domain: "EXPENSE" as const,
      categoryId: "c1",
      name: "Groceries",
      amount: 600,
      amountFloor: 400,
      currency: "USD" as const,
      occurredAt: { seconds: 0, nanoseconds: 0, toDate: () => new Date(2026, 8, 1, 12) },
      status: "PAID" as const,
    };
    render(<RecurrentTransactionModal domain="EXPENSE" open transaction={row} onClose={onClose} />);
    expect(screen.getByLabelText("From")).toHaveValue("400");
    tick();
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "452.3" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateTransaction).toHaveBeenCalledWith("t7", { amount: 452.3, amountFloor: null });
  });

  it("sends the band on an income too", async () => {
    const onClose = jest.fn();
    render(<RecurrentTransactionModal domain="INCOME" open onClose={onClose} />);
    fill();
    tick();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to plan" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createItem).toHaveBeenCalledWith(
      expect.objectContaining({ domain: "INCOME", amount: 2000, amountFloor: 1500 })
    );
  });

  it("is not offered outside expenses and incomes", () => {
    render(<RecurrentTransactionModal domain="SAVING" open onClose={jest.fn()} />);
    expect(screen.queryByRole("checkbox", { name: /Amount varies/ })).toBeNull();
  });
});

describe("RecurrentTransactionModal — from a draft", () => {
  const draft = {
    id: "dr1",
    name: "Spotify",
    amount: 11.99,
    currency: "EUR" as const,
    frequency: "MONTHLY" as const,
    dayOfMonth: 14,
    createdAt: "2026-11-05T12:00:00.000Z",
  };

  it("starts filled in, with no backfill, and tells the caller once it is saved", async () => {
    const onSaved = jest.fn();
    const onClose = jest.fn();
    render(
      <RecurrentTransactionModal
        domain="EXPENSE"
        open
        draft={draft}
        onSaved={onSaved}
        onClose={onClose}
      />
    );
    expect(screen.getByLabelText("Name")).toHaveValue("Spotify");
    expect(screen.getByLabelText("Amount")).toHaveValue("11.99");
    expect(screen.getByLabelText("Payment day")).toHaveValue("14");
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "c1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to plan" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(createItem).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Spotify",
        amount: 11.99,
        currency: "EUR",
        frequency: "MONTHLY",
        startDate: anchorStartDate({ frequency: "MONTHLY", dayOfMonth: 14 }).toISOString(),
      })
    );
  });

  it("keeps the draft when the save fails", async () => {
    createItem.mockRejectedValueOnce(new Error("boom"));
    const onSaved = jest.fn();
    render(
      <RecurrentTransactionModal
        domain="EXPENSE"
        open
        draft={draft}
        onSaved={onSaved}
        onClose={jest.fn()}
      />
    );
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "c1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to plan" }));
    await waitFor(() => expect(createItem).toHaveBeenCalled());
    expect(onSaved).not.toHaveBeenCalled();
  });
});
