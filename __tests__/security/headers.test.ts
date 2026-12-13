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

  describe("the Vercel preview toolbar", () => {
    const policyIn = async (env: string | undefined) => {
      const before = process.env.VERCEL_ENV;
      if (env) process.env.VERCEL_ENV = env;
      else delete process.env.VERCEL_ENV;
      let rules: Rule[] = [];
      await jest.isolateModulesAsync(async () => {
        rules = await require("../../next.config.js").headers();
      });
      if (before === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = before;
      return rules
        .flatMap((rule) => rule.headers)
        .find((header) => header.key === "Content-Security-Policy-Report-Only")!.value;
    };

    it("is allowed on preview deployments", async () => {
      const policy = await policyIn("preview");
      expect(policy).toContain("frame-src https://vercel.live");
      expect(policy).toMatch(/script-src [^;]*https:\/\/vercel\.live/);
    });

    it("is never listed in production or locally", async () => {
      expect(await policyIn("production")).not.toContain("vercel");
      expect(await policyIn(undefined)).not.toContain("vercel");
    });
  });
});
