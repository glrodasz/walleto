import { createRateLimiter } from "./rateLimit";

describe("createRateLimiter", () => {
  it("lets the limit through, then refuses until the window ends", () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 60_000 });
    const t0 = 1_000_000;

    expect([1, 2, 3].map(() => limiter.check("ana", t0).ok)).toEqual([true, true, true]);
    expect(limiter.check("ana", t0 + 15_000)).toEqual({ ok: false, retryAfterSeconds: 45 });
    expect(limiter.check("ana", t0 + 60_000).ok).toBe(true);
  });

  it("counts each key on its own", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limiter.check("ana", 0).ok).toBe(true);
    expect(limiter.check("ben", 0).ok).toBe(true);
    expect(limiter.check("ana", 1).ok).toBe(false);
  });

  it("never asks to retry in zero seconds", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });
    limiter.check("ana", 0);
    expect(limiter.check("ana", 999).retryAfterSeconds).toBe(1);
  });

  it("drops expired windows when full, and starts over rather than grow without bound", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });
    limiter.check("a", 0);
    limiter.check("b", 0);
    // Both expired: a third key evicts them, so "a" starts fresh.
    limiter.check("c", 2000);
    expect(limiter.check("a", 2000).ok).toBe(true);
    // Full of live windows: cleared, so even a spent key is let through again.
    expect(limiter.check("a", 2001).ok).toBe(false);
    limiter.check("d", 2002);
    expect(limiter.check("a", 2003).ok).toBe(true);
  });

  it("uses the clock when no time is given", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limiter.check("ana").ok).toBe(true);
    expect(limiter.check("ana").ok).toBe(false);
  });
});
