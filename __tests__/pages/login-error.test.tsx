import { render, screen } from "@testing-library/react";

const query: Record<string, unknown> = {};
jest.mock("next/router", () => ({ useRouter: () => ({ query, locale: "en" }) }));

import LoginError from "../../pages/login-error";

const show = (reason: unknown) => {
  query.reason = reason;
  return render(<LoginError />);
};

describe("/login-error", () => {
  it("shows the short code the callback sends", () => {
    show("auth_400");
    expect(screen.getByText(/auth_400/)).toBeInTheDocument();
  });

  it.each([
    "Your account was suspended. Call +1 555 0100 to restore it",
    "<img src=x onerror=alert(1)>",
    "auth_400 and then some words",
    "AUTH_400",
  ])("shows nothing for text someone put in the link: %s", (reason) => {
    const { container } = show(reason);
    expect(container.textContent).not.toContain(reason);
    expect(container.querySelector(".reason")).toBeNull();
  });

  it("ignores a repeated parameter", () => {
    const { container } = show(["auth_400", "x"]);
    expect(container.querySelector(".reason")).toBeNull();
  });
});
