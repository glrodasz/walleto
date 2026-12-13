export interface RateLimitResult {
  ok: boolean;
  /** Seconds until the window resets; 0 when the call was let through. */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string, now?: number): RateLimitResult;
}

/**
 * At most `limit` calls per `windowMs` for each key, counted in this process.
 * On serverless every instance counts on its own, so this bounds what one
 * caller can do through one warm instance; it is a brake on a runaway script,
 * not an exact quota.
 */
export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
  /** Past this many tracked keys, expired windows are dropped. */
  maxKeys?: number;
}): RateLimiter {
  const { limit, windowMs, maxKeys = 5000 } = options;
  const windows = new Map<string, { count: number; resetAt: number }>();

  return {
    check(key, now = Date.now()) {
      let current = windows.get(key);
      if (!current || current.resetAt <= now) {
        if (windows.size >= maxKeys) {
          for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
          // Still full of live windows: start over rather than grow without bound.
          if (windows.size >= maxKeys) windows.clear();
        }
        current = { count: 0, resetAt: now + windowMs };
        windows.set(key, current);
      }
      current.count += 1;
      if (current.count <= limit) return { ok: true, retryAfterSeconds: 0 };
      return {
        ok: false,
        retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      };
    },
  };
}
