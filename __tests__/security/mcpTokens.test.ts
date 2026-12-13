/** @jest-environment node */
/**
 * The MCP endpoint's token check against real signed tokens (no mocked
 * verifier): only an RS256 access token from this Auth0 tenant, for this
 * server, for a person, gets through.
 */
import { createHmac, generateKeyPairSync, type KeyObject } from "crypto";

const ISSUER = "https://walleto.test.auth0.com/";
const AUDIENCE = "https://walleto.test/api/mcp";

const tenant = generateKeyPairSync("rsa", { modulusLength: 2048 });
const stranger = generateKeyPairSync("rsa", { modulusLength: 2048 });

jest.mock("jose", () => {
  const actual = jest.requireActual("jose");
  return {
    ...actual,
    // The tenant's published keys, without the network.
    createRemoteJWKSet: () => async () => tenant.publicKey,
  };
});

import { SignJWT } from "jose";
import { verifyAccessToken } from "../../features/mcp/server/verifyToken";

const req = new Request(AUDIENCE);
const HOUR = 60 * 60;
const now = () => Math.floor(Date.now() / 1000);

interface Claims {
  iss?: string;
  aud?: string | string[];
  sub?: string;
  exp?: number;
  nbf?: number;
  gty?: string;
  scope?: string;
}

function token(claims: Claims = {}, key: KeyObject = tenant.privateKey) {
  const payload = {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: "auth0|ana",
    exp: now() + HOUR,
    scope: "walleto:read",
    ...claims,
  };
  return new SignJWT(payload).setProtectedHeader({ alg: "RS256", kid: "k1" }).sign(key);
}

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

beforeEach(() => {
  process.env.AUTH0_ISSUER_BASE_URL = ISSUER;
  process.env.MCP_RESOURCE_URL = AUDIENCE;
});

describe("MCP access tokens", () => {
  it("accepts a token the tenant issued for this server and a person", async () => {
    const info = await verifyAccessToken(req, await token());
    expect(info?.extra).toEqual({ userId: "auth0|ana" });
    expect(info?.scopes).toEqual(["walleto:read"]);
  });

  it("refuses a token signed by anyone else", async () => {
    expect(await verifyAccessToken(req, await token({}, stranger.privateKey))).toBeUndefined();
  });

  it("refuses a token for another API of the tenant", async () => {
    expect(
      await verifyAccessToken(req, await token({ aud: "https://other.test/api" }))
    ).toBeUndefined();
    expect(await verifyAccessToken(req, await token({ aud: `${ISSUER}userinfo` }))).toBeUndefined();
  });

  it("refuses a token from another issuer, even a look-alike", async () => {
    for (const iss of ["https://evil.test/", "https://walleto.test.auth0.com", `${ISSUER}evil/`]) {
      expect(await verifyAccessToken(req, await token({ iss }))).toBeUndefined();
    }
  });

  it("refuses an expired token and one that isn't valid yet", async () => {
    expect(await verifyAccessToken(req, await token({ exp: now() - 60 }))).toBeUndefined();
    expect(await verifyAccessToken(req, await token({ nbf: now() + HOUR }))).toBeUndefined();
  });

  it("refuses an unsigned token (alg none)", async () => {
    const claims = { iss: ISSUER, aud: AUDIENCE, sub: "auth0|ana", exp: now() + HOUR };
    const unsigned = `${b64({ alg: "none", typ: "JWT" })}.${b64(claims)}.`;
    expect(await verifyAccessToken(req, unsigned)).toBeUndefined();
  });

  it("refuses HS256 signed with the tenant's public key as the secret", async () => {
    const claims = { iss: ISSUER, aud: AUDIENCE, sub: "auth0|ana", exp: now() + HOUR };
    const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}`;
    const secret = tenant.publicKey.export({ type: "spki", format: "pem" });
    const signature = createHmac("sha256", secret).update(body).digest("base64url");
    expect(await verifyAccessToken(req, `${body}.${signature}`)).toBeUndefined();
  });

  it("refuses a token whose payload was changed after signing", async () => {
    const [header, , signature] = (await token()).split(".");
    const forged = b64({ iss: ISSUER, aud: AUDIENCE, sub: "auth0|victim", exp: now() + HOUR });
    expect(await verifyAccessToken(req, `${header}.${forged}.${signature}`)).toBeUndefined();
  });

  it("refuses an application's own token: it speaks for no person", async () => {
    expect(
      await verifyAccessToken(
        req,
        await token({ sub: "abc123@clients", gty: "client-credentials" })
      )
    ).toBeUndefined();
    expect(await verifyAccessToken(req, await token({ sub: "abc123@clients" }))).toBeUndefined();
    expect(await verifyAccessToken(req, await token({ sub: undefined }))).toBeUndefined();
  });

  it("refuses garbage", async () => {
    for (const value of ["", "not-a-token", "a.b.c", "Bearer x"]) {
      expect(await verifyAccessToken(req, value)).toBeUndefined();
    }
  });

  it("reports the scopes as issued, so a token without walleto:read is turned away upstream", async () => {
    const info = await verifyAccessToken(req, await token({ scope: "openid profile" }));
    expect(info?.scopes).not.toContain("walleto:read");
  });
});
