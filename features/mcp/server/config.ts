/** The one scope the read-only tools ask for; it is defined on the Auth0 API. */
export const READ_SCOPE = "walleto:read";

export const MCP_PATH = "/api/mcp";
export const RESOURCE_METADATA_PATH = `/.well-known/oauth-protected-resource${MCP_PATH}`;

const trimSlash = (url: string) => url.replace(/\/+$/, "");

function withScheme(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

/**
 * The MCP server's public URL: what clients connect to, what the metadata
 * names as the resource, and the audience every access token must carry (the
 * Auth0 API's identifier). MCP_RESOURCE_URL when set, otherwise the app's own
 * URL plus /api/mcp. Null when neither is configured: the server stays off.
 */
export function mcpResourceUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const explicit = env.MCP_RESOURCE_URL?.trim();
  if (explicit) return trimSlash(withScheme(explicit));
  const base = env.AUTH0_BASE_URL?.trim();
  return base ? `${trimSlash(withScheme(base))}${MCP_PATH}` : null;
}

/** Auth0's issuer, exactly as its tokens and metadata spell it: with the trailing slash. */
export function mcpIssuer(env: NodeJS.ProcessEnv = process.env): string | null {
  const issuer = env.AUTH0_ISSUER_BASE_URL?.trim();
  return issuer ? `${trimSlash(withScheme(issuer))}/` : null;
}
