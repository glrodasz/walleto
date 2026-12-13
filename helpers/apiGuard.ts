import type { NextApiHandler, NextApiRequest, NextApiResponse } from "next";
import { requestOrigin } from "../utils/requestOrigin";
import { isDocumentId } from "./documentId";
import { createRateLimiter, type RateLimiter } from "./rateLimit";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const MINUTE = 60 * 1000;

export interface ApiLimits {
  reads: RateLimiter;
  writes: RateLimiter;
  /** Routes that read everything the caller owns in one go. */
  heavy: RateLimiter;
}

/** Per signed-in user, per minute. Far above what the app's own screens send. */
export const createApiLimits = (): ApiLimits => ({
  reads: createRateLimiter({ limit: 300, windowMs: MINUTE }),
  writes: createRateLimiter({ limit: 120, windowMs: MINUTE }),
  heavy: createRateLimiter({ limit: 10, windowMs: MINUTE }),
});

const HEAVY_ROUTES = /^\/api\/(export|admin\/usage)(\?|$)/;

/**
 * A browser on another site can make the user's browser send a request with
 * their cookie. It always says where it came from on anything but a plain
 * navigation, so a write whose Origin isn't this app's is refused.
 */
function crossSiteWrite(req: NextApiRequest): boolean {
  if (req.headers["sec-fetch-site"] === "cross-site") return true;
  const origin = req.headers.origin;
  if (typeof origin !== "string" || !origin) return false;
  return origin !== requestOrigin(req.headers);
}

export interface ApiGuardOptions {
  /** The signed-in user's id, for counting their calls. */
  userId: (req: NextApiRequest, res: NextApiResponse) => Promise<string | null | undefined>;
  limits?: ApiLimits;
}

/**
 * What every signed-in API route gets before its own code runs: answers are
 * never cached, writes must come from the app itself, ids in the URL are plain
 * document ids, and one user can't flood the route.
 */
export function guardApi(handler: NextApiHandler, options: ApiGuardOptions): NextApiHandler {
  const limits = options.limits ?? createApiLimits();

  return async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");

    const write = !SAFE_METHODS.has(req.method ?? "GET");
    if (write && crossSiteWrite(req)) {
      return res.status(403).json({ error: "Cross-site request refused" });
    }

    if (req.query?.id !== undefined && !isDocumentId(req.query.id)) {
      return res.status(400).json({ error: "Invalid id" });
    }

    const userId = await options.userId(req, res);
    if (userId) {
      const limiter = HEAVY_ROUTES.test(req.url ?? "")
        ? limits.heavy
        : write
          ? limits.writes
          : limits.reads;
      const { ok, retryAfterSeconds } = limiter.check(userId);
      if (!ok) {
        res.setHeader("Retry-After", String(retryAfterSeconds));
        return res.status(429).json({ error: "Too many requests. Try again in a moment." });
      }
    }

    return handler(req, res);
  };
}
