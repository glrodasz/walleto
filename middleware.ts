import { NextRequest, NextResponse } from "next/server";
import auth0 from "./lib/auth0";
import { AUTH_ROUTES, LOGIN_ERROR_HEADER, loginQuery } from "./helpers/authRoutes";

/**
 * The Auth0 SDK lives here: it answers login, callback, logout and the profile
 * route itself, and on every other request keeps the session cookie fresh.
 */
export async function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === AUTH_ROUTES.login) {
    const url = request.nextUrl.clone();
    url.search = loginQuery(url.searchParams).toString();
    return auth0.middleware(new NextRequest(url, request));
  }

  const response = await auth0.middleware(request);

  // A failed sign-in ends on a readable page, on the host the visitor is on.
  // The SDK's default is a bare error body, which iOS Safari (with
  // `X-Content-Type-Options: nosniff` set in next.config.js) presents as a
  // 0 KB file download.
  const loginError = response.headers.get(LOGIN_ERROR_HEADER);
  if (loginError) {
    const redirect = NextResponse.redirect(new URL(loginError, request.url), {
      headers: response.headers,
    });
    redirect.headers.delete(LOGIN_ERROR_HEADER);
    return redirect;
  }
  return response;
}

export const config = {
  matcher: [
    // Pages and the session's own API routes. Left out: build assets, files
    // (anything with an extension), Storybook, and the MCP server with its
    // OAuth metadata, which take an access token and never the cookie.
    "/((?!_next/static|_next/image|storybook|api/mcp|\\.well-known|.*\\.[\\w]+$).*)",
  ],
};
