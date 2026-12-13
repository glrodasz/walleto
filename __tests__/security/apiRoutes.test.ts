/**
 * Every API route, checked as a set: a route added later is held to the same
 * rules without anyone remembering to write its test.
 */
import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import type { NextApiRequest, NextApiResponse } from "next";

const root = process.cwd();

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });
}

const relative = (file: string) => path.relative(root, file).split(path.sep).join("/");

const pagesRoutes = filesUnder(path.join(root, "pages/api")).map(relative);
const appRoutes = filesUnder(path.join(root, "app"))
  .map(relative)
  .filter((file) => /\/route\.ts$/.test(file));

/** Routes that are meant to answer without the app's session, and why. */
const NO_SESSION: Record<string, string> = {
  "app/api/mcp/route.ts": "takes an Auth0 access token instead of the cookie (checked below)",
  "app/.well-known/oauth-protected-resource/[[...path]]/route.ts":
    "public OAuth metadata, by specification",
};

describe("route inventory", () => {
  it("finds the routes", () => {
    expect(pagesRoutes.length).toBeGreaterThan(20);
    expect(appRoutes.length).toBeGreaterThan(0);
  });

  it.each(pagesRoutes.filter((file) => !NO_SESSION[file]))(
    "%s requires a session and takes the user from it",
    (file) => {
      const source = readFileSync(path.join(root, file), "utf8");
      expect(source).toMatch(/export default auth0\.withApiAuthRequired\(/);
      expect(source).toMatch(/session\??\.user\??\.sub/);
      // Who the caller is never comes from the request itself.
      expect(source).not.toMatch(/req\.(body|query)\??\.userId|parsed\.data\.userId/);
    }
  );

  it.each(appRoutes)("%s is a known exception", (file) => {
    expect(Object.keys(NO_SESSION)).toContain(file);
  });

  it("has no stale exception", () => {
    for (const file of Object.keys(NO_SESSION)) {
      expect([...pagesRoutes, ...appRoutes]).toContain(file);
    }
  });

  it("leaves login, callback and logout to the Auth0 SDK in the middleware", () => {
    expect(pagesRoutes.filter((file) => file.startsWith("pages/api/auth/"))).toEqual([]);
    expect(readFileSync(path.join(root, "middleware.ts"), "utf8")).toMatch(
      /await auth0\.middleware\(request\)/
    );
  });

  it("guards the MCP endpoint with a required token and the read scope", () => {
    const source = readFileSync(path.join(root, "app/api/mcp/route.ts"), "utf8");
    expect(source).toMatch(/withMcpAuth\(handler, verifyAccessToken, \{\s*required: true,/);
    expect(source).toMatch(/requiredScopes: \[READ_SCOPE\]/);
  });

  it("checks the admin list on the server, on the page and on its data", () => {
    for (const file of ["pages/api/admin/usage.ts", "pages/admin.tsx"]) {
      expect(readFileSync(path.join(root, file), "utf8")).toMatch(
        /isAdmin\(session\??\.user\??\.sub\)/
      );
    }
  });
});

// ── Someone else's document, through every route that takes an id ──────────

const writes = {
  update: jest.fn(),
  set: jest.fn(),
  delete: jest.fn(),
  add: jest.fn(),
  commit: jest.fn(),
};

const foreignDoc = {
  exists: true,
  id: "theirs",
  data: () => ({
    userId: "auth0|victim",
    domain: "EXPENSE",
    active: true,
    frequency: "MONTHLY",
    amount: 10,
    currency: "USD",
    startDate: { toDate: () => new Date("2026-01-01T00:00:00Z") },
  }),
};

function fakeDb() {
  const docRef = {
    get: jest.fn(async () => foreignDoc),
    update: writes.update,
    set: writes.set,
    delete: writes.delete,
  };
  const emptyQuery: Record<string, unknown> = {};
  Object.assign(emptyQuery, {
    where: () => emptyQuery,
    limit: () => emptyQuery,
    get: async () => ({ docs: [], empty: true }),
    count: () => ({ get: async () => ({ data: () => ({ count: 0 }) }) }),
  });
  return {
    collection: () => ({ doc: () => docRef, add: writes.add, ...emptyQuery }),
    getAll: async (...refs: unknown[]) => refs.map(() => foreignDoc),
    batch: () => ({ update: writes.update, set: writes.set, commit: writes.commit }),
    runTransaction: async (fn: (tx: unknown) => unknown) =>
      fn({ get: async () => foreignDoc, update: writes.update, set: writes.set }),
  };
}

jest.mock("../../lib/auth0", () => ({
  __esModule: true,
  default: {
    withApiAuthRequired: (fn: unknown) => fn,
    getSession: async () => ({ user: { sub: "auth0|attacker" } }),
  },
}));
jest.mock("../../firebase/admin", () => ({
  __esModule: true,
  default: {
    firestore: Object.assign(() => fakeDb(), {
      FieldValue: { delete: () => "DELETE", serverTimestamp: () => "NOW" },
      Timestamp: { fromDate: (d: Date) => d },
    }),
  },
}));

const mockRes = () => {
  const res = {} as NextApiResponse & { statusCode: number };
  res.status = jest.fn((code: number) => {
    res.statusCode = code;
    return res;
  }) as unknown as NextApiResponse["status"];
  res.json = jest.fn().mockReturnValue(res);
  res.send = jest.fn().mockReturnValue(res);
  res.setHeader = jest.fn().mockReturnValue(res);
  return res;
};

/** A body each route's schema accepts, so the ownership check is what stops it. */
const BODY: Record<string, unknown> = {
  "accounts/[id].ts": { name: "Mine now" },
  "categories/[id].ts": { name: "Mine now" },
  "payment-methods/[id].ts": { name: "Mine now" },
  "tags/[id].ts": { name: "mine" },
  "investment-valuations/[id].ts": { value: 1 },
  "transactions/[id].ts": { name: "Mine now" },
  "recurrent-transactions/[id].ts": { name: "Mine now" },
  "recurrent-transactions/[id]/convert.ts": { domain: "DEBT", categoryId: "theirs" },
  "recurrent-transactions/[id]/mark-paid.ts": {},
};

const idRoutes = pagesRoutes
  .filter((file) => file.includes("[id]"))
  .map((file) => file.replace("pages/api/", ""));

describe("a document that belongs to someone else", () => {
  beforeEach(() => jest.clearAllMocks());

  it("has a request body ready for every id route", () => {
    // expense-drafts live inside the caller's own user doc: there is no foreign one to reach.
    expect(idRoutes.filter((r) => !r.startsWith("expense-drafts/")).sort()).toEqual(
      Object.keys(BODY).sort()
    );
  });

  describe.each(Object.keys(BODY))("%s", (route) => {
    it.each(["PATCH", "DELETE", "POST", "PUT", "GET"])(
      "%s changes nothing and looks like a missing document",
      async (method) => {
        const handler = require(`../../pages/api/${route}`).default;
        const res = mockRes();
        await handler(
          {
            method,
            query: { id: "theirs" },
            body: BODY[route],
            headers: {},
          } as unknown as NextApiRequest,
          res
        );

        // 404 as if it weren't there, or 405 for a method the route doesn't have.
        // Never 403: that would confirm the id exists.
        expect([404, 405]).toContain(res.statusCode);
        for (const write of Object.values(writes)) expect(write).not.toHaveBeenCalled();
      }
    );
  });
});
