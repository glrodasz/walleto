import { initAuth0 } from "@auth0/nextjs-auth0";
import type { NextApiHandler } from "next";
import { guardApi } from "../helpers/apiGuard";

const issuer = process.env.AUTH0_ISSUER_BASE_URL?.trim();
const issuerBaseURL = issuer && !/^https?:\/\//i.test(issuer) ? `https://${issuer}` : issuer;

const auth0 = initAuth0({
  baseURL:
    process.env.AUTH0_BASE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000"),
  ...(issuerBaseURL && { issuerBaseURL }),
});

const guarded = {
  ...auth0,
  /**
   * Every API route goes through here, so this is where the checks common to
   * all of them live (helpers/apiGuard): a route can't be added without them.
   */
  withApiAuthRequired: (handler: NextApiHandler): NextApiHandler =>
    auth0.withApiAuthRequired(
      guardApi(handler, {
        userId: async (req, res) => (await auth0.getSession(req, res))?.user?.sub,
      })
    ) as NextApiHandler,
};

export default guarded;
