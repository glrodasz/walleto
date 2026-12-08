# Walleto MCP server

Walleto exposes a remote [Model Context Protocol](https://modelcontextprotocol.io) server at **`/api/mcp`**, so an assistant (Claude, ChatGPT, Cursor…) can read a signed-in user's finances. It runs inside the same Next.js app on Vercel: no extra hosting.

- **Transport**: Streamable HTTP, stateless ([`mcp-handler`](https://github.com/vercel/mcp-handler) 2.x on the MCP SDK v2).
- **Sign-in**: OAuth 2.1 with Auth0 as the authorization server. The route only verifies the access token; the token's `sub` is the same Auth0 user id the app uses, and every read is filtered by it.
- **Read-only**: no tool writes anything.

## Tools

| Tool                | What it answers                                                                                                | App screen |
| ------------------- | -------------------------------------------------------------------------------------------------------------- | ---------- |
| `get_plan_summary`  | Monthly plan: income, expenses, savings, investments, debt payments, what is left over, top expense categories | Dashboard  |
| `list_plan_items`   | Every recurring item: amount, cadence, monthly equivalent, next payment, essential or not                      | Plan       |
| `get_month_summary` | What actually happened in a month vs the month before and vs the plan                                          | Activity   |
| `list_activity`     | The payments of a month (filter by area, search by text)                                                       | Activity   |
| `get_net_worth`     | Investments + savings − debts, per account / pocket / debt                                                     | Worth      |
| `get_runway`        | Months the cushion lasts in emergency mode                                                                     | Prospect   |

Figures come from the same helpers as the screens (`helpers/aggregations`, `features/investments`, `features/prospect`), in the user's display currency and saved Best / Average / Worst scenario. A call can pass `currency` or `scenario` to read them another way, and `timeZone` so payments land in the right month (the server runs in UTC).

## One-time setup

The server is off until Auth0 knows about it. Nothing needs to change in Vercel if `AUTH0_BASE_URL` is already the production URL.

Below, `https://YOUR-DOMAIN` is the production URL of the app (the value of `AUTH0_BASE_URL`), so the MCP URL is `https://YOUR-DOMAIN/api/mcp`.

### 1. Auth0: create the API

Dashboard › **Applications › APIs › Create API**

- **Name**: `Walleto MCP`
- **Identifier**: `https://YOUR-DOMAIN/api/mcp` (exactly the MCP URL, no trailing slash; it can't be changed later)
- **JSON Web Token (JWT) Profile**: Auth0 (default) · **Signing Algorithm**: RS256

Then, inside the new API:

- **Permissions** tab: add `walleto:read` with the description "Read your Walleto plan, activity and net worth".
- **Settings** tab › **Access Settings**: turn on **Allow Offline Access** (so the assistant stays connected with a refresh token).
- **Settings** tab › **Default Permissions for Third-Party Applications** › **User-Delegated Access**: choose **Authorized** and tick `walleto:read`. Save.

### 2. Auth0: let MCP clients ask for this API

Dashboard › **Settings › Advanced**

- Turn on **Resource Parameter Compatibility Profile** (MCP clients send `resource=…` instead of Auth0's `audience=…`).
- Turn on **Include Issuer in Authorization Responses**.
- Turn on **Client ID Metadata Document Registration** and, right under it, **Dynamic CIMD Registration**. Claude identifies itself with a URL (`https://claude.ai/oauth/mcp-oauth-client-metadata`), and the second toggle is what lets Auth0 read that document on the first sign-in. This flow fails while any legacy Rule is active (Auth Pipeline › Rules); Actions are fine.
- Turn on **Dynamic Client Registration (DCR)** too: ChatGPT and older clients register themselves that way.

### 3. Auth0: let those clients use the Google login

Apps registered by an assistant are "third-party" apps, and they can only use connections promoted to the domain level.

Dashboard › **Authentication › Social › google-oauth2** › turn on **Promote Connection to Domain Level** (do the same for any other connection people sign in with).

Or with the Auth0 CLI:

```bash
auth0 api get connections            # find the id of google-oauth2
auth0 api patch connections/CONNECTION_ID --data '{"is_domain_connection": true}'
```

### 4. Vercel

Nothing new is required. Optional:

- `MCP_RESOURCE_URL`: only if the public MCP URL isn't `AUTH0_BASE_URL` + `/api/mcp`. It must equal the Auth0 API identifier.

Preview deployments answer 401 to everything: their URL isn't the API's identifier, so no token is ever valid there.

### 5. Check it

```bash
curl https://YOUR-DOMAIN/.well-known/oauth-protected-resource
# {"resource":"https://YOUR-DOMAIN/api/mcp","authorization_servers":["https://YOUR-TENANT.auth0.com/"],…}

curl -i -X POST https://YOUR-DOMAIN/api/mcp
# HTTP/2 401 … www-authenticate: Bearer … resource_metadata="https://YOUR-DOMAIN/.well-known/oauth-protected-resource/api/mcp"
```

`authorization_servers` must be the Auth0 domain with a trailing slash, and `resource` must equal the API identifier.

## Connect it

### Claude (custom connector)

1. Claude › **Customize › Connectors › Add custom connector**.
2. Name `Walleto`, URL `https://YOUR-DOMAIN/api/mcp`. If the dialog asks: Authentication **Sign in now**, OAuth client **Register automatically** (or **Use Claude's published identity** when CIMD is on in Auth0).
3. **Add**, then **Connect**: Auth0's login opens, sign in with Google and allow access.
4. In a chat, try "What does my monthly plan look like in Walleto?" or "How long is my runway?".

### ChatGPT (developer mode)

1. ChatGPT › **Settings › Connectors (Apps) › Advanced settings** › turn on **Developer mode** (Plus / Pro and up).
2. **Create**: name `Walleto`, MCP server URL `https://YOUR-DOMAIN/api/mcp`, Authentication **OAuth**, tick the trust box, **Create**.
3. Sign in on the Auth0 page and allow access.
4. In a chat: **+ › More › Developer mode**, pick Walleto and ask.

### Other clients

Cursor, VS Code and Gemini CLI take the same URL. For a stdio-only client: `npx -y mcp-remote https://YOUR-DOMAIN/api/mcp`. To poke at it by hand: `npx @modelcontextprotocol/inspector`.

## If it doesn't connect

| Symptom                                                                                                     | Cause                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Auth0 error "Service not found: https://…/api/mcp"                                                          | The API identifier isn't exactly the MCP URL, or the Resource Parameter Compatibility Profile is off                                       |
| Client says it can't register                                                                               | DCR (and CIMD) are off in Settings › Advanced                                                                                              |
| Auth0 "Oops, something went wrong" with `Unknown client: https://claude.ai/oauth/mcp-oauth-client-metadata` | **Dynamic CIMD Registration** is off (Settings › Advanced). Or re-add the connector in Claude with OAuth client **Register automatically** |
| Auth0 login shows no Google button                                                                          | The connection isn't promoted to domain level                                                                                              |
| Connected, but every call answers 403 `insufficient_scope`                                                  | `walleto:read` isn't defined on the API or isn't in the default permissions for third-party applications                                   |
| Asked to sign in again every day                                                                            | The client didn't get a refresh token: check **Allow Offline Access** on the API, or raise its token lifetime                              |
| 401 after signing in                                                                                        | The token's audience isn't this URL: check `AUTH0_BASE_URL` / `MCP_RESOURCE_URL` against the API identifier                                |

Registrations are logged in Auth0 › Monitoring › Logs (`type:sapi AND description:"Dynamic client registration"`).

## Listing it in the stores later

The same server is what both directories review:

- **Claude Connectors Directory**: needs a public privacy policy (the app has `/privacy`; it should mention the connector), documentation, a test account with sample data, tool annotations (already set: every tool is `readOnlyHint`) and a support contact.
- **ChatGPT Apps**: submitted through the Apps SDK review with similar requirements; a custom UI widget is optional.

## Where the code lives

```
app/api/mcp/route.ts                                    the endpoint: withMcpAuth(createMcpHandler(registerTools))
app/.well-known/oauth-protected-resource/[[...path]]/   RFC 9728 metadata (points clients at Auth0)
features/mcp/server/                                    config (URLs, scope), verifyToken (jose + Auth0 JWKS), loadData (Firestore), registerTools
features/mcp/helpers/                                   pure builders of each tool's result, on top of the app's own helpers
helpers/exchangeRates.ts                                server-side rates, shared with /api/currencies
```

Adding a tool: write its builder in `features/mcp/helpers/` (pure, tested), then register it in `registerTools.ts` with the parts of the data it needs. A tool that writes will need its own scope (`walleto:write`) and `readOnlyHint: false`.
