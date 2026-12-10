import type { Meta, StoryObj } from "@storybook/nextjs";
import { Avatar } from "./Avatar";

const meta = {
  title: "Atoms/Avatar",
  component: Avatar,
  tags: ["autodocs"],
  args: { name: "Ada Lovelace", size: 32 },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nobody signed in yet: the initial on a coloured disc. */
export const Initials: Story = {};
/** A bundled Lorelei face in the chosen hair color; nothing is fetched. */
export const Face: Story = { args: { choice: { face: "short", hair: "yellow" } } };
export const Large: Story = { args: { size: 64, choice: { face: "bun", hair: "orange" } } };
export const Small: Story = { args: { size: 24, choice: { face: "curly", hair: "brown" } } };
export const UnknownName: Story = { args: { name: "" } };
