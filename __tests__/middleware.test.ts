/** @jest-environment node */
import { NextRequest, NextResponse } from "next/server";

const sdk = jest.fn();
jest.mock("../lib/auth0", () => ({
  __esModule: true,
  default: { middleware: (...args: unknown[]) => sdk(...args) },
}));

import { config, middleware } from "../middleware";

const request = (path: string, headers: Record<string, string> = {}) =>
  new NextRequest(`https://walleto.example${path}`, { headers });

const passedOn = () => sdk.mock.calls[0][0] as NextRequest;

describe("middleware", () => {
  const handled = NextResponse.next();
  beforeEach(() => sdk.mockReset().mockResolvedValue(handled));

  it("hands every request to the Auth0 SDK", async () => {
    const req = request("/settings");
    await expect(middleware(req)).resolves.toBe(handled);
    expect(sdk).toHaveBeenCalledWith(req);
  });

  it("lets a login link choose the language and the way back, nothing else", async () => {
    await middleware(
      request("/api/auth/login?ui_locales=pt&returnTo=%2Fsettings&prompt=none&screen_hint=signup", {
        cookie: "locale=pt",
      })
    );
    const url = passedOn().nextUrl;
    expect(url.pathname).toBe("/api/auth/login");
    expect(url.search).toBe("?ui_locales=pt-BR&returnTo=%2Fsettings");
    expect(passedOn().headers.get("cookie")).toBe("locale=pt");
  });

  it("leaves the callback's query as Auth0 sent it", async () => {
    const req = request("/api/auth/callback?code=abc&state=xyz");
    await middleware(req);
    expect(passedOn()).toBe(req);
  });

  it("sends a failed sign-in to /login-error on the host the visitor is on", async () => {
    const failed = new NextResponse(null, {
      status: 500,
      headers: { "x-walleto-login-error": "/login-error?reason=auth_400" },
    });
    failed.cookies.delete("__txn_xyz");
    sdk.mockResolvedValue(failed);

    const res = await middleware(request("/api/auth/callback?code=abc&state=xyz"));

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://walleto.example/login-error?reason=auth_400");
    expect(res.headers.get("x-walleto-login-error")).toBeNull();
    // The SDK's clean-up of the login state cookie travels with the redirect.
    expect(res.headers.get("set-cookie")).toMatch(/^__txn_xyz=;/);
  });
});

describe("middleware matcher", () => {
  const pattern = new RegExp(`^${config.matcher[0]}$`);
  const runsOn = (path: string) => pattern.test(path);

  it("covers pages and the session's API routes", () => {
    for (const path of ["/", "/settings", "/api/auth/login", "/api/auth/callback", "/api/user"]) {
      expect(runsOn(path)).toBe(true);
    }
  });

  it("stays out of assets, Storybook and the token-based MCP routes", () => {
    for (const path of [
      "/_next/static/chunks/main.js",
      "/_next/image",
      "/favicon.ico",
      "/storybook/index.html",
      "/api/mcp",
      "/.well-known/oauth-protected-resource/api/mcp",
    ]) {
      expect(runsOn(path)).toBe(false);
    }
  });
});
