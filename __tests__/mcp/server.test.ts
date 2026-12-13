/** @jest-environment node */
import type { McpServer } from "@modelcontextprotocol/server";

const jwtVerifyMock = jest.fn();
jest.mock("jose", () => ({
  createRemoteJWKSet: jest.fn(() => "jwks"),
  jwtVerify: (...args: unknown[]) => jwtVerifyMock(...args),
}));

const getMock = jest.fn();
const whereMock = jest.fn();
jest.mock("../../firebase/admin", () => {
  const query = (collection: string, filters: unknown[] = []) => ({
    where: (field: string, _op: string, value: unknown) => {
      whereMock(collection, field, value);
      return query(collection, [...filters, [field, value]]);
    },
    get: () => getMock(collection, filters),
    doc: (id: string) => ({ get: () => getMock(collection, [["id", id]]) }),
  });
  return {
    __esModule: true,
    default: { firestore: () => ({ collection: (name: string) => query(name) }) },
  };
});
jest.mock("../../helpers/exchangeRates", () => ({
  serverExchangeRates: jest.fn(async () => null),
}));

import { mcpIssuer, mcpResourceUrl } from "../../features/mcp/server/config";
import { loadData } from "../../features/mcp/server/loadData";
import { registerTools } from "../../features/mcp/server/registerTools";
import { userIdOf, verifyAccessToken } from "../../features/mcp/server/verifyToken";

const ENV = { ...process.env };
afterEach(() => {
  process.env = { ...ENV };
});

describe("config", () => {
  it("derives the resource from the app URL, or takes it as given", () => {
    expect(mcpResourceUrl({ AUTH0_BASE_URL: "https://walleto.example/" } as never)).toBe(
      "https://walleto.example/api/mcp"
    );
    expect(mcpResourceUrl({ MCP_RESOURCE_URL: "mcp.example/api/mcp/" } as never)).toBe(
      "https://mcp.example/api/mcp"
    );
    expect(mcpResourceUrl({} as never)).toBeNull();
  });

  it("spells the issuer the way Auth0 does: scheme and trailing slash", () => {
    expect(mcpIssuer({ AUTH0_ISSUER_BASE_URL: "tenant.eu.auth0.com" } as never)).toBe(
      "https://tenant.eu.auth0.com/"
    );
    expect(mcpIssuer({ AUTH0_ISSUER_BASE_URL: "https://tenant.auth0.com/" } as never)).toBe(
      "https://tenant.auth0.com/"
    );
    expect(mcpIssuer({} as never)).toBeNull();
  });
});

describe("verifyAccessToken", () => {
  const req = new Request("https://walleto.example/api/mcp");
  beforeEach(() => {
    jwtVerifyMock.mockReset();
    process.env.AUTH0_BASE_URL = "https://walleto.example";
    process.env.AUTH0_ISSUER_BASE_URL = "https://tenant.auth0.com";
  });

  it("accepts a token Auth0 issued for this server and reads the user from it", async () => {
    jwtVerifyMock.mockResolvedValue({
      payload: { sub: "google-oauth2|1", scope: "openid walleto:read", azp: "client", exp: 99 },
    });
    const info = await verifyAccessToken(req, "token");
    expect(jwtVerifyMock).toHaveBeenCalledWith("token", "jwks", {
      issuer: "https://tenant.auth0.com/",
      audience: "https://walleto.example/api/mcp",
      algorithms: ["RS256"],
    });
    expect(info).toMatchObject({
      clientId: "client",
      scopes: ["openid", "walleto:read"],
      expiresAt: 99,
      extra: { userId: "google-oauth2|1" },
    });
    expect(userIdOf(info)).toBe("google-oauth2|1");
  });

  it("refuses a missing, invalid, subject-less or machine token", async () => {
    expect(await verifyAccessToken(req)).toBeUndefined();
    jwtVerifyMock.mockRejectedValueOnce(new Error("bad audience"));
    expect(await verifyAccessToken(req, "t")).toBeUndefined();
    jwtVerifyMock.mockResolvedValueOnce({ payload: {} });
    expect(await verifyAccessToken(req, "t")).toBeUndefined();
    jwtVerifyMock.mockResolvedValueOnce({ payload: { sub: "abc@clients" } });
    expect(await verifyAccessToken(req, "t")).toBeUndefined();
    expect(userIdOf(undefined)).toBeNull();
  });

  it("stays off when Auth0 isn't configured", async () => {
    delete process.env.AUTH0_ISSUER_BASE_URL;
    expect(await verifyAccessToken(req, "t")).toBeUndefined();
    expect(jwtVerifyMock).not.toHaveBeenCalled();
  });
});

const snap = (docs: Record<string, unknown>[]) => ({
  docs: docs.map((d, i) => ({ id: `id${i}`, data: () => d })),
});

describe("loadData", () => {
  it("reads only the caller's documents, and only the parts asked for", async () => {
    whereMock.mockClear();
    getMock.mockImplementation(async (collection: string) =>
      collection === "users"
        ? { data: () => ({ mainCurrency: "EUR" }) }
        : snap([{ name: collection }])
    );
    const data = await loadData("user-1", ["plan", "transactions"]);
    expect(data.user).toEqual({ mainCurrency: "EUR" });
    expect(data.plan).toEqual([{ id: "id0", name: "recurrentTransactions" }]);
    expect(whereMock.mock.calls).toEqual([
      ["recurrentTransactions", "userId", "user-1"],
      ["recurrentTransactions", "active", true],
      ["transactions", "userId", "user-1"],
      ["transactions", "status", "PAID"],
    ]);
  });
});

describe("registerTools", () => {
  type Handler = (
    args: Record<string, unknown>,
    ctx: unknown
  ) => Promise<{
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content: { text: string }[];
  }>;
  const tools = new Map<string, { config: { annotations?: unknown }; handler: Handler }>();
  registerTools({
    registerTool: (name: string, config: never, handler: Handler) =>
      tools.set(name, { config, handler }),
  } as unknown as McpServer);
  const signedIn = { http: { authInfo: { extra: { userId: "user-1" } } } };

  beforeEach(() => {
    getMock.mockImplementation(async (collection: string) =>
      collection === "users" ? { data: () => ({ mainCurrency: "EUR" }) } : snap([])
    );
  });

  it("offers six tools, every one marked read-only", () => {
    expect([...tools.keys()]).toEqual([
      "get_plan_summary",
      "list_plan_items",
      "get_month_summary",
      "list_activity",
      "get_net_worth",
      "get_runway",
    ]);
    for (const { config } of tools.values()) {
      expect(config.annotations).toMatchObject({ readOnlyHint: true });
    }
  });

  it("answers every tool for the signed-in user, in their currency", async () => {
    for (const [name, { handler }] of tools) {
      const result = await handler({}, signedIn);
      expect(result.isError).toBeUndefined();
      expect(result.structuredContent).toMatchObject({
        currency: "EUR",
        exchangeRates: "unavailable",
      });
      expect(JSON.parse(result.content[0].text)).toEqual(
        JSON.parse(JSON.stringify(result.structuredContent))
      );
      expect(name).toBeTruthy();
    }
  });

  it("stops answering a user who calls more than 30 times a minute, and only that user", async () => {
    const { handler } = tools.get("get_net_worth")!;
    const caller = (userId: string) => ({ http: { authInfo: { extra: { userId } } } });
    const results = [];
    for (let i = 0; i < 31; i++) results.push(await handler({}, caller("auth0|flood")));
    expect(results.slice(0, 30).every((r) => !r.isError)).toBe(true);
    expect(results[30]).toMatchObject({ isError: true });
    expect(results[30].content[0].text).toMatch(/too many requests/i);
    expect((await handler({}, caller("auth0|someone-else"))).isError).toBeFalsy();
  });

  it("refuses a call with no user, and reports a failed read without details", async () => {
    const { handler } = tools.get("get_plan_summary")!;
    expect(await handler({}, {})).toMatchObject({ isError: true });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    getMock.mockRejectedValue(new Error("firestore down: secret detail"));
    const failed = await handler({}, signedIn);
    expect(failed.isError).toBe(true);
    expect(failed.content[0].text).not.toContain("secret");
    spy.mockRestore();
  });
});
