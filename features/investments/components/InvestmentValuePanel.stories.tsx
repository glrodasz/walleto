import type { Meta, StoryObj } from "@storybook/nextjs";
import { InvestmentValuePanel } from "./InvestmentValuePanel";
import { column } from "../../../stories/decorators";
import {
  NOW,
  STORY_CTX,
  STORY_DEBT_TRANSFERS,
  STORY_USER_ID,
  STORY_VALUATIONS,
  transactionsFor,
  ts,
} from "../../../stories/fixtures";
import type { InvestmentValuation, Transaction } from "../../../types";

/** Today's check, stored at noon like the form does: it counts from the morning. */
const todayAtNoon = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate(), 12);
const CHECKED_TODAY: InvestmentValuation = {
  id: "iv-coinbase-today",
  userId: STORY_USER_ID,
  domain: "INVESTMENT",
  accountId: "acc-coinbase",
  categoryId: "cat-investment-crypto",
  asOf: ts(todayAtNoon),
  costBasis: 1200,
  value: 1320,
  gainPct: 10,
  currency: "USD",
  createdAt: ts(todayAtNoon),
};

/** A pocket fed a month ago and again today; today's row is stored later than any hour the story runs at. */
const endOfToday = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate(), 23, 59);
const taxDeposit = (id: string, name: string, amount: number, at: Date): Transaction => ({
  id,
  userId: STORY_USER_ID,
  domain: "SAVING",
  categoryId: "cat-saving-taxes",
  accountId: "acc-taxes",
  name,
  amount,
  currency: "USD",
  direction: "IN",
  occurredAt: ts(at),
  status: "PAID",
});
const TAX_DEPOSITS = [
  taxDeposit(
    "tx-taxes-0",
    "First deposit",
    200,
    new Date(NOW.getFullYear(), NOW.getMonth() - 1, NOW.getDate(), 12)
  ),
  taxDeposit("tx-taxes-1", "Tax deposit", 800, endOfToday),
];

const meta = {
  title: "Organisms/Investments/InvestmentValuePanel",
  component: InvestmentValuePanel,
  tags: ["autodocs"],
  args: {
    domain: "INVESTMENT",
    selector: { accountId: "acc-coinbase" },
    title: "Coinbase",
    transactions: transactionsFor("INVESTMENT"),
    valuations: STORY_VALUATIONS,
    ctx: STORY_CTX,
    currency: "USD",
    accent: "var(--domain-investment)",
  },
  decorators: [column],
} satisfies Meta<typeof InvestmentValuePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Deposits, latest value, gain and the valuation history for one account. */
export const Coinbase: Story = {};
/** A check recorded today: the current value is that check, whatever the hour. */
export const CheckedToday: Story = {
  args: {
    valuations: [...STORY_VALUATIONS.filter((v) => v.id !== "iv-coinbase-0"), CHECKED_TODAY],
  },
};
/** A deposit dated today counts in the figures, the chart and the history all day, not from its stored hour. */
export const DepositedToday: Story = {
  args: {
    domain: "SAVING",
    selector: { accountId: "acc-taxes" },
    title: "Taxes",
    transactions: TAX_DEPOSITS,
    valuations: [],
    categories: [
      {
        id: "cat-saving-taxes",
        userId: STORY_USER_ID,
        domain: "SAVING",
        name: "Taxes",
        createdAt: ts(NOW),
      },
    ],
    accent: "var(--domain-saving)",
  },
};
export const WithInterestRate: Story = {
  args: {
    selector: { accountId: "acc-avanza" },
    title: "Avanza ISK",
    rate: { value: 7, period: "YEARLY" },
  },
};
/** A debt: repaid against owed, and the interest accrued since the first balance. */
export const Debt: Story = {
  args: {
    domain: "DEBT",
    selector: { accountId: "acc-visa" },
    title: "Visa Gold",
    rate: { value: 19.9, period: "YEARLY" },
    transactions: transactionsFor("DEBT"),
    accent: "var(--domain-debt)",
  },
};
/** Borrowed money sent out from the "No debt" bucket: every transfer since the start, ten per page. */
export const NoDebtTransfers: Story = {
  args: {
    domain: "DEBT",
    selector: { domain: "DEBT" },
    title: "No debt",
    transactions: [...transactionsFor("DEBT"), ...STORY_DEBT_TRANSFERS],
    valuations: [],
    accent: "var(--domain-debt)",
  },
};
export const NoValuations: Story = {
  args: { selector: { domain: "INVESTMENT" }, title: "No account", valuations: [] },
};
export const Loading: Story = { args: { loading: true } };
