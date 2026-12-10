import type { Meta, StoryObj } from "@storybook/nextjs";
import { fn } from "storybook/test";
import { AvatarPicker } from "./AvatarPicker";

const meta = {
  title: "Organisms/Settings/AvatarPicker",
  component: AvatarPicker,
  args: {
    name: "Ada Lovelace",
    current: { face: "bob", hair: "orange" },
    onSave: fn(async () => {}),
    onClose: fn(),
  },
} satisfies Meta<typeof AvatarPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const YellowBun: Story = { args: { current: { face: "bun", hair: "yellow" } } };
