import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AvatarPicker } from "./AvatarPicker";

const current = { face: "short", hair: "black" } as const;

describe("AvatarPicker", () => {
  it("offers eight faces and sixteen hair colors, starting from the current avatar", () => {
    render(<AvatarPicker name="Ada" current={current} onSave={jest.fn()} onClose={jest.fn()} />);

    const faces = screen.getByRole("radiogroup", { name: "Face" });
    const hairs = screen.getByRole("radiogroup", { name: "Hair color" });
    expect(faces.querySelectorAll('[role="radio"]')).toHaveLength(8);
    expect(hairs.querySelectorAll('[role="radio"]')).toHaveLength(16);
    expect(screen.getByRole("radio", { name: "Short hair" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Black" })).toBeChecked();
  });

  it("saves the picked face and color, then closes", async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();
    render(<AvatarPicker name="Ada" current={current} onSave={onSave} onClose={onClose} />);

    fireEvent.click(screen.getByRole("radio", { name: "Bun and fringe" }));
    fireEvent.click(screen.getByRole("radio", { name: "Orange" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledWith({ face: "bun", hair: "orange" });
  });

  it("saves nothing on Cancel", () => {
    const onSave = jest.fn();
    const onClose = jest.fn();
    render(<AvatarPicker name="Ada" current={current} onSave={onSave} onClose={onClose} />);

    fireEvent.click(screen.getByRole("radio", { name: "Yellow" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("stays open and says so when saving fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    const onClose = jest.fn();
    render(
      <AvatarPicker
        name="Ada"
        current={current}
        onSave={jest.fn().mockRejectedValue(new Error("offline"))}
        onClose={onClose}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save your avatar");
    expect(onClose).not.toHaveBeenCalled();
  });
});
