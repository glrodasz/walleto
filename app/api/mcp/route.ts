import { createMcpHandler, withMcpAuth } from "mcp-handler";
import {
  MCP_PATH,
  READ_SCOPE,
  RESOURCE_METADATA_PATH,
  mcpResourceUrl,
} from "../../../features/mcp/server/config";
import { registerTools } from "../../../features/mcp/server/registerTools";
import { verifyAccessToken } from "../../../features/mcp/server/verifyToken";
import pkg from "../../../package.json";

const origin = mcpResourceUrl()?.slice(0, -MCP_PATH.length);

/**
 * How a client may present the server: a title, a one-line description and
 * the app's own icons. Not every client reads them (some show the domain's
 * favicon instead), but those that do get Walleto's.
 */
const serverInfo = {
  name: "walleto",
  version: pkg.version,
  title: "Walleto",
  description: "Read your Walleto plan, activity, net worth and emergency runway. Read-only.",
  ...(origin && {
    websiteUrl: origin,
    icons: [
      { src: `${origin}/favicon.svg`, mimeType: "image/svg+xml", sizes: ["any"] },
      { src: `${origin}/apple-touch-icon.png`, mimeType: "image/png", sizes: ["180x180"] },
    ],
  }),
};

const handler = createMcpHandler(registerTools, {
  serverInfo,
  instructions:
    "Walleto is a personal finance planner. Plan = the recurring items expected every month; Activity = the payments actually recorded; Worth = accounts and savings minus debts. Every figure is already converted to the currency named in the result. All tools are read-only.",
});

/**
 * The remote MCP endpoint (Streamable HTTP). Every call needs an Auth0 access
 * token issued for this URL; without one the answer is a 401 that points the
 * client at the protected-resource metadata, where it finds Auth0.
 */
async function mcp(req: Request): Promise<Response> {
  const resource = mcpResourceUrl();
  if (!resource) return new Response("Not found", { status: 404 });
  const secured = withMcpAuth(handler, verifyAccessToken, {
    required: true,
    requiredScopes: [READ_SCOPE],
    resourceMetadataPath: RESOURCE_METADATA_PATH,
    resourceUrl: origin ?? resource.slice(0, -MCP_PATH.length),
  });
  return secured(req);
}

export { mcp as GET, mcp as POST, mcp as DELETE };
