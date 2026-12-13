import type { NextApiRequest, NextApiResponse } from "next";
import { createApiLimits, guardApi } from "./apiGuard";
import { createRateLimiter } from "./rateLimit";

const mockRes = () => {
  const res = {} as NextApiResponse;
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.setHeader = jest.fn().mockReturnValue(res);
  return res;
};

const request = (over: Partial<NextApiRequest> = {}) =>
  ({
    method: "GET",
    url: "/api/tags",
    query: {},
    headers: { host: "walleto.example" },
    ...over,
  }) as unknown as NextApiRequest;

const oneEach = () => ({
  reads: createRateLimiter({ limit: 1, windowMs: 60_000 }),
  writes: createRateLimiter({ limit: 1, windowMs: 60_000 }),
  heavy: createRateLimiter({ limit: 1, windowMs: 60_000 }),
});

function guarded(limits = createApiLimits(), userId: string | null = "ana") {
  const handler = jest.fn();
  return { handler, run: guardApi(handler, { userId: async () => userId, limits }) };
}

describe("guardApi", () => {
  it("runs the route and marks the answer as never cacheable", async () => {
    const { handler, run } = guarded();
    const res = mockRes();
    await run(request(), res);
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
    expect(handler).toHaveBeenCalledTimes(1);
  });

  describe("writes from another site", () => {
    it.each(["POST", "PATCH", "PUT", "DELETE"])(
      "refuses a %s whose Origin isn't the app",
      async (method) => {
        const { handler, run } = guarded();
        const res = mockRes();
        await run(
          request({ method, headers: { host: "walleto.example", origin: "https://evil.example" } }),
          res
        );
        expect(res.status).toHaveBeenCalledWith(403);
        expect(handler).not.toHaveBeenCalled();
      }
    );

    it("refuses what the browser itself labels cross-site, even with no Origin", async () => {
      const { handler, run } = guarded();
      const res = mockRes();
      await run(
        request({
          method: "POST",
          headers: { host: "walleto.example", "sec-fetch-site": "cross-site" },
        }),
        res
      );
      expect(res.status).toHaveBeenCalledWith(403);
      expect(handler).not.toHaveBeenCalled();
    });

    it("refuses a look-alike origin and the wrong scheme", async () => {
      for (const origin of [
        "https://walleto.example.evil.test",
        "http://walleto.example",
        "null",
      ]) {
        const { handler, run } = guarded();
        const res = mockRes();
        await run(request({ method: "POST", headers: { host: "walleto.example", origin } }), res);
        expect(res.status).toHaveBeenCalledWith(403);
        expect(handler).not.toHaveBeenCalled();
      }
    });

    it("lets the app's own writes through, on the host the user is on", async () => {
      const { handler, run } = guarded();
      await run(
        request({
          method: "POST",
          headers: { host: "walleto.example", origin: "https://walleto.example" },
        }),
        mockRes()
      );
      await run(
        request({
          method: "DELETE",
          headers: { host: "localhost:3000", origin: "http://localhost:3000" },
        }),
        mockRes()
      );
      // Non-browser clients send no Origin at all.
      await run(request({ method: "POST" }), mockRes());
      expect(handler).toHaveBeenCalledTimes(3);
    });

    it("doesn't apply to reads", async () => {
      const { handler, run } = guarded();
      await run(
        request({ headers: { host: "walleto.example", origin: "https://evil.example" } }),
        mockRes()
      );
      expect(handler).toHaveBeenCalled();
    });
  });

  describe("ids in the URL", () => {
    it.each([["a/b"], ["../users"], ["a/b/c"], [""], [["a", "b"]], ["x".repeat(200)]])(
      "answers 400 to %p without running the route",
      async (id) => {
        const { handler, run } = guarded();
        const res = mockRes();
        await run(request({ query: { id } as NextApiRequest["query"] }), res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(handler).not.toHaveBeenCalled();
      }
    );

    it("lets a plain id and a dated occurrence id through", async () => {
      const { handler, run } = guarded();
      await run(request({ query: { id: "Zk3pQ9xLm2Vt8Rw1Ny7B" } }), mockRes());
      await run(request({ query: { id: "Zk3pQ9xLm2Vt8Rw1Ny7B_2026-12-01" } }), mockRes());
      expect(handler).toHaveBeenCalledTimes(2);
    });
  });

  describe("rate limits", () => {
    it("answers 429 with Retry-After once a user is over the limit", async () => {
      const { handler, run } = guarded(oneEach());
      await run(request(), mockRes());
      const res = mockRes();
      await run(request(), res);
      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.setHeader).toHaveBeenCalledWith("Retry-After", expect.stringMatching(/^\d+$/));
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it("counts reads, writes and the heavy routes apart", async () => {
      const { handler, run } = guarded(oneEach());
      await run(request(), mockRes());
      await run(request({ method: "POST" }), mockRes());
      await run(request({ url: "/api/export?months=3&format=csv" }), mockRes());
      expect(handler).toHaveBeenCalledTimes(3);

      const res = mockRes();
      await run(request({ url: "/api/export?months=12&format=xlsx" }), res);
      expect(res.status).toHaveBeenCalledWith(429);
    });

    it("counts each user apart", async () => {
      const limits = oneEach();
      const ana = guarded(limits, "ana");
      const ben = guarded(limits, "ben");
      await ana.run(request(), mockRes());
      await ben.run(request(), mockRes());
      expect(ana.handler).toHaveBeenCalledTimes(1);
      expect(ben.handler).toHaveBeenCalledTimes(1);
    });

    it("leaves a request with no session to the route's own 401", async () => {
      const { handler, run } = guarded(oneEach(), null);
      await run(request(), mockRes());
      await run(request(), mockRes());
      expect(handler).toHaveBeenCalledTimes(2);
    });
  });
});
