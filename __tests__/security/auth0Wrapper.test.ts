/** @jest-environment node */
import type { NextApiRequest, NextApiResponse } from "next";

const getSession = jest.fn();
jest.mock("@auth0/nextjs-auth0", () => ({
  initAuth0: () => ({
    getSession: (...args: unknown[]) => getSession(...args),
    // The SDK's own check: no session, no route.
    withApiAuthRequired:
      (handler: (req: NextApiRequest, res: NextApiResponse) => unknown) =>
      async (req: NextApiRequest, res: NextApiResponse) => {
        if (!(await getSession(req, res)))
          return res.status(401).json({ error: "not_authenticated" });
        return handler(req, res);
      },
    handleAuth: jest.fn(),
  }),
}));

import auth0 from "../../lib/auth0";

const mockRes = () => {
  const res = {} as NextApiResponse;
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.setHeader = jest.fn().mockReturnValue(res);
  return res;
};

const req = (over: Record<string, unknown> = {}) =>
  ({
    method: "GET",
    url: "/api/tags",
    query: {},
    headers: { host: "walleto.example" },
    ...over,
  }) as unknown as NextApiRequest;

describe("lib/auth0: what every API route is wrapped in", () => {
  beforeEach(() => getSession.mockReset());

  it("answers 401 with no session, before the route or its checks run", async () => {
    getSession.mockResolvedValue(null);
    const route = jest.fn();
    const res = mockRes();
    await auth0.withApiAuthRequired(route)(req(), res);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(route).not.toHaveBeenCalled();
  });

  it("applies the shared guard to a signed-in call", async () => {
    getSession.mockResolvedValue({ user: { sub: "auth0|ana" } });
    const route = jest.fn();

    const ok = mockRes();
    await auth0.withApiAuthRequired(route)(req(), ok);
    expect(route).toHaveBeenCalledTimes(1);
    expect(ok.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");

    const crossSite = mockRes();
    await auth0.withApiAuthRequired(route)(
      req({ method: "POST", headers: { host: "walleto.example", origin: "https://evil.example" } }),
      crossSite
    );
    expect(crossSite.status).toHaveBeenCalledWith(403);

    const badId = mockRes();
    await auth0.withApiAuthRequired(route)(req({ query: { id: "a/b" } }), badId);
    expect(badId.status).toHaveBeenCalledWith(400);
    expect(route).toHaveBeenCalledTimes(1);
  });

  it("limits each user, counted by the session's user id", async () => {
    getSession.mockResolvedValue({ user: { sub: "auth0|flood" } });
    const route = jest.fn();
    const wrapped = auth0.withApiAuthRequired(route);
    let last = mockRes();
    for (let i = 0; i < 11; i++) {
      last = mockRes();
      await wrapped(req({ url: "/api/export?months=3&format=csv" }), last);
    }
    expect(route).toHaveBeenCalledTimes(10);
    expect(last.status).toHaveBeenCalledWith(429);
  });

  it("keeps the rest of the SDK available", () => {
    expect(typeof auth0.getSession).toBe("function");
    expect(typeof auth0.handleAuth).toBe("function");
  });
});
