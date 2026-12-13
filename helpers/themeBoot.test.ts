import { createHash } from "crypto";
import { THEME_BOOT } from "./themeBoot";

const nextConfig = require("../next.config.js");

it("is the script the Content-Security-Policy allows by hash", async () => {
  const hash = createHash("sha256").update(THEME_BOOT).digest("base64");
  const rules: { headers: { key: string; value: string }[] }[] = await nextConfig.headers();
  const policy = rules
    .flatMap((rule) => rule.headers)
    .find((header) => header.key === "Content-Security-Policy-Report-Only");
  expect(policy?.value).toContain(`'sha256-${hash}'`);
});
