const nextConfig = require("../../next.config.js");

type Rule = { source: string; headers: { key: string; value: string }[] };

/** The headers a path gets: later rules win, as Next applies them. */
async function headersFor(pathname: string): Promise<Record<string, string>> {
  const rules: Rule[] = await nextConfig.headers();
  const result: Record<string, string> = {};
  for (const rule of rules) {
    const pattern = new RegExp(`^${rule.source.replace(/:path\*/g, ".*")}$`);
    if (!pattern.test(pathname)) continue;
    for (const { key, value } of rule.headers) result[key] = value;
  }
  return result;
}

describe("security headers", () => {
  it.each(["/", "/expenses", "/api/user", "/admin", "/en"])(
    "%s carries the full set",
    async (path) => {
      const headers = await headersFor(path);
      expect(headers["X-Content-Type-Options"]).toBe("nosniff");
      expect(headers["X-Frame-Options"]).toBe("DENY");
      expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
      expect(headers["Permissions-Policy"]).toContain("camera=()");
      expect(headers["Content-Security-Policy"]).toBe(
        "object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
      );
    }
  );

  it("drafts the full policy in report-only mode, with no blanket script allowances", async () => {
    const policy = (await headersFor("/"))["Content-Security-Policy-Report-Only"];
    const directives = Object.fromEntries(
      policy.split("; ").map((d) => [d.split(" ")[0], d.split(" ").slice(1)])
    );
    expect(directives["default-src"]).toEqual(["'self'"]);
    expect(directives["script-src"]).toContain("'self'");
    expect(directives["script-src"]).not.toContain("'unsafe-inline'");
    expect(directives["script-src"]).not.toContain("'unsafe-eval'");
    expect(directives["script-src"].join(" ")).not.toMatch(/\*|https?:/);
    expect(directives["object-src"]).toEqual(["'none'"]);
    expect(directives["frame-ancestors"]).toEqual(["'none'"]);
  });

  it("keeps the app's policy off Storybook, which still can't be framed by other sites", async () => {
    const headers = await headersFor("/storybook/index.html");
    expect(headers["Content-Security-Policy"]).toBeUndefined();
    expect(headers["X-Frame-Options"]).toBe("SAMEORIGIN");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
  });
});
