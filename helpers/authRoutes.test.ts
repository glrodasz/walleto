import { AUTH_ROUTES, loginErrorPath, loginQuery } from "./authRoutes";

const query = (search: string) => loginQuery(new URLSearchParams(search)).toString();

describe("loginQuery", () => {
  it("opens Universal Login in the landing's language", () => {
    expect(query("ui_locales=es")).toBe("ui_locales=es");
    expect(query("ui_locales=en")).toBe("ui_locales=en");
  });

  it("asks Universal Login for Brazilian Portuguese from /pt", () => {
    expect(query("ui_locales=pt")).toBe("ui_locales=pt-BR");
  });

  it("keeps the page to come back to", () => {
    expect(query("returnTo=%2Fsettings%3Ftab%3Daccount")).toBe(
      "returnTo=%2Fsettings%3Ftab%3Daccount"
    );
  });

  it("ignores login hints it doesn't know", () => {
    expect(
      query("screen_hint=signup&ui_locales=fr&prompt=none&redirect_uri=https://x.example")
    ).toBe("");
    expect(query("")).toBe("");
  });
});

describe("loginErrorPath", () => {
  it("tells a sign-in the visitor can retry from one that is ours to fix", () => {
    expect(loginErrorPath("invalid_state")).toBe("/login-error?reason=auth_400");
    expect(loginErrorPath("missing_state")).toBe("/login-error?reason=auth_400");
    expect(loginErrorPath("authorization_error")).toBe("/login-error?reason=auth_400");
    expect(loginErrorPath("discovery_error")).toBe("/login-error?reason=auth_500");
    expect(loginErrorPath(undefined)).toBe("/login-error?reason=auth_500");
  });
});

describe("AUTH_ROUTES", () => {
  it("matches what next.config.js tells the SDK's browser code", () => {
    const { env } = require("../next.config.js");
    expect(env.NEXT_PUBLIC_LOGIN_ROUTE).toBe(AUTH_ROUTES.login);
    expect(env.NEXT_PUBLIC_PROFILE_ROUTE).toBe(AUTH_ROUTES.profile);
  });
});
