import { createRemoteJWKSet, jwtVerify } from "jose";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { mcpIssuer, mcpResourceUrl } from "./config";

let keys: { issuer: string; jwks: ReturnType<typeof createRemoteJWKSet> } | null = null;

function signingKeys(issuer: string) {
  if (keys?.issuer !== issuer) {
    keys = { issuer, jwks: createRemoteJWKSet(new URL(".well-known/jwks.json", issuer)) };
  }
  return keys.jwks;
}

/**
 * An Auth0 access token is accepted only when Auth0 signed it, it hasn't
 * expired and it was issued for this MCP server (its audience is the server's
 * URL): a token for any other API of the tenant, or an ID token, is refused.
 * The `sub` is the same Auth0 user id the app's session carries, which is
 * what every Firestore document is filed under.
 */
export async function verifyAccessToken(
  _req: Request,
  bearerToken?: string
): Promise<AuthInfo | undefined> {
  const issuer = mcpIssuer();
  const audience = mcpResourceUrl();
  if (!bearerToken || !issuer || !audience) return undefined;

  try {
    const { payload } = await jwtVerify(bearerToken, signingKeys(issuer), {
      issuer,
      audience,
      algorithms: ["RS256"],
    });
    if (!payload.sub) return undefined;
    // A client-credentials token speaks for an application, not for a person.
    if (payload.gty === "client-credentials" || payload.sub.endsWith("@clients")) return undefined;

    return {
      token: bearerToken,
      clientId: typeof payload.azp === "string" ? payload.azp : "unknown",
      scopes: typeof payload.scope === "string" ? payload.scope.split(" ").filter(Boolean) : [],
      expiresAt: payload.exp,
      resource: new URL(audience),
      extra: { userId: payload.sub },
    };
  } catch {
    return undefined;
  }
}

/** The Auth0 user id of a verified call. */
export function userIdOf(authInfo: AuthInfo | undefined): string | null {
  const userId = authInfo?.extra?.userId;
  return typeof userId === "string" && userId ? userId : null;
}
