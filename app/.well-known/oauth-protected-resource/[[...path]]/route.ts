import { generateProtectedResourceMetadata, metadataCorsOptionsRequestHandler } from "mcp-handler";
import { READ_SCOPE, mcpIssuer, mcpResourceUrl } from "../../../../features/mcp/server/config";

/**
 * RFC 9728: tells an MCP client which resource this is and where to sign in
 * (Auth0). Served at the bare well-known path and at the one suffixed with
 * the MCP route: clients ask for either.
 */
export function GET(): Response {
  const resourceUrl = mcpResourceUrl();
  const issuer = mcpIssuer();
  if (!resourceUrl || !issuer) return new Response("Not found", { status: 404 });

  const metadata = generateProtectedResourceMetadata({
    authServerUrls: [issuer],
    resourceUrl,
    additionalMetadata: {
      scopes_supported: [READ_SCOPE, "offline_access"],
      bearer_methods_supported: ["header"],
      resource_name: "Walleto",
    },
  });
  return Response.json(metadata, {
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" },
  });
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
