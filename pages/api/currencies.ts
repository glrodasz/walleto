import type { NextApiRequest, NextApiResponse } from "next";
import auth0 from "../../lib/auth0";
import { serverExchangeRates } from "../../helpers/exchangeRates";

export { _resetRatesCacheForTests } from "../../helpers/exchangeRates";

export default auth0.withApiAuthRequired(async (req: NextApiRequest, res: NextApiResponse) => {
  const session = await auth0.getSession(req, res);
  if (!session?.user?.sub) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rates = await serverExchangeRates();
  if (!rates) {
    return res.status(503).json({ error: "Exchange rates unavailable" });
  }

  // A stale snapshot isn't cached: the next request should try upstream again.
  if (!rates.stale) res.setHeader("Cache-Control", "private, max-age=3600");
  return res.status(200).json({ ...rates.fx, stale: rates.stale });
});
