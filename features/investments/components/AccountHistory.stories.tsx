import type { Meta, StoryObj } from "@storybook/nextjs";
import { AccountHistory } from "./AccountHistory";
import { column } from "../../../stories/decorators";
import { NOW, STORY_CTX, STORY_DEBT_TRANSFERS } from "../../../stories/fixtures";

const meta = {
  title: "Organisms/Investments/AccountHistory",
  component: AccountHistory,
  tags: ["autodocs"],
  args: {
    domain: "DEBT",
    selector: { domain: "DEBT" },
    transactions: STORY_DEBT_TRANSFERS,
    categories: [{ id: "cat-debt-friends", name: "Friends & family" }],
    ctx: STORY_CTX,
    currency: "USD",
    now: NOW,
  },
  decorators: [column],
} satisfies Meta<typeof AccountHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every transfer since the start, ten per page, newest first. */
export const NoDebtBucket: Story = {};
