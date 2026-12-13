import { Auth0Client } from "@auth0/nextjs-auth0/server";
import type { NextApiHandler } from "next";
import { NextResponse } from "next/server";
import { guardApi } from "../helpers/apiGuard";
import { AUTH_ROUTES, LOGIN_ERROR_HEADER, loginErrorPath } from "../helpers/authRoutes";

const HOUR = 60 * 60;

/** The tenant: AUTH0_DOMAIN, or the older AUTH0_ISSUER_BASE_URL (the SDK takes a hostname or its URL). */
const tenant = (process.env.AUTH0_DOMAIN || process.env.AUTH0_ISSUER_BASE_URL)?.trim() || undefined;

/**
 * No base URL is configured on purpose (unless APP_BASE_URL is set): the SDK
 * takes it from the host of each request. Vercel serves the same build under
 * several hostnames (deployment hash, branch alias, custom domain); the login
 * state cookie lives on whichever the user opened, so Auth0 has to send them
 * back to that same host or the callback finds no cookie. Auth0's allow-list
 * still decides which hosts are acceptable.
 */
const client = new Auth0Client({
  domain: tenant,
  routes: AUTH_ROUTES,
  // Identity only: the app never calls an API with the user's token.
  authorizationParameters: { scope: "openid profile email" },
  enableAccessTokenEndpoint: false,
  session: { rolling: true, inactivityDuration: 24 * HOUR, absoluteDuration: 7 * 24 * HOUR },
  // Auth0's own logout: its "Allowed Logout URLs" are the ones already registered.
  logoutStrategy: "v2",
  // Signed out, the profile route answers "nobody" instead of an error.
  noContentProfileResponseWhenUnauthenticated: true,
  // A failed sign-in is logged here and marked for middleware.ts, which knows
  // the host and sends the visitor to a readable page.
  async onCallback(error, ctx) {
    if (error) {
      // The detail stays in the server log.
      console.error("[auth0 callback] failed:", error.code, error.message, error.cause ?? "");
      return new NextResponse(null, {
        status: 500,
        headers: { [LOGIN_ERROR_HEADER]: loginErrorPath(error.code) },
      });
    }
    return NextResponse.redirect(new URL(ctx.returnTo || "/", ctx.appBaseUrl));
  },
});

const requireSession = client.withApiAuthRequired.bind(client);

/**
 * Every API route goes through here, so this is where the checks common to
 * all of them live (helpers/apiGuard): a route can't be added without them.
 */
const withApiAuthRequired = (handler: NextApiHandler): NextApiHandler =>
  requireSession(
    guardApi(handler, {
      userId: async (req) => (await client.getSession(req))?.user?.sub,
    })
  ) as NextApiHandler;

type GuardedAuth0 = Omit<Auth0Client, "withApiAuthRequired"> & {
  withApiAuthRequired: typeof withApiAuthRequired;
};

const auth0: GuardedAuth0 = Object.assign(client, { withApiAuthRequired });

export default auth0;
