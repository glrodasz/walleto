/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/**
 * Two policies. The first is enforced and only holds rules nothing in the app
 * can trip: no plugins, no <base> hijack, no framing by other sites. The
 * second is the full policy in report-only mode: the browser logs what it
 * would block without blocking it, so it can be tightened and then enforced
 * once the console stays clean. The sha256 is the theme boot script in
 * pages/_document.tsx (a test keeps the two in step).
 */
const THEME_BOOT_HASH = "sha256-Y/e7TOiun9Lv6z2QuUfpIb4XByrA4dMl6CB4nUmPn3A=";

const enforcedCsp = ["object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'"].join("; ");

// Vercel adds its comment toolbar (vercel.live) to preview deployments only.
// Allowing it there keeps the preview console quiet, so a report that does
// show up is about the app. Production never lists it.
const preview = process.env.VERCEL_ENV === "preview";
const toolbar = (sources) => (preview ? ` ${sources}` : "");

const reportOnlyCsp = [
  "default-src 'self'",
  `script-src 'self' '${THEME_BOOT_HASH}'${toolbar("https://vercel.live")}`,
  // styled-jsx and inline style props
  `style-src 'self' 'unsafe-inline'${toolbar("https://vercel.live")}`,
  `img-src 'self' data: blob:${toolbar("https://vercel.live https://vercel.com")}`,
  `font-src 'self' data:${toolbar("https://vercel.live https://assets.vercel.com")}`,
  // Firestore listeners and Firebase Auth token exchange
  `connect-src 'self' https://*.googleapis.com${toolbar("https://vercel.live wss://ws-us3.pusher.com")}`,
  ...(preview ? ["frame-src https://vercel.live"] : []),
  "form-action 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

const cspHeaders = [
  { key: "Content-Security-Policy", value: enforcedCsp },
  { key: "Content-Security-Policy-Report-Only", value: reportOnlyCsp },
];

const { version } = require("./package.json");

const nextConfig = {
  reactStrictMode: true,
  env: {
    // Shown in Settings › About; the same number as package.json.
    NEXT_PUBLIC_APP_VERSION: version,
    // Which build this is, read from Vercel's system env vars at build time.
    // Neither exists locally, so `next dev` resolves to the development badge.
    NEXT_PUBLIC_APP_ENV: process.env.VERCEL_ENV ?? "development",
    NEXT_PUBLIC_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? "",
    // Where the Auth0 SDK's browser code finds its routes: the same paths as
    // AUTH_ROUTES in helpers/authRoutes.ts (a test keeps the two in step).
    NEXT_PUBLIC_LOGIN_ROUTE: "/api/auth/login",
    NEXT_PUBLIC_PROFILE_ROUTE: "/api/auth/me",
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // Storybook's own pages need inline scripts and eval, and frame each
      // other; the policy is for the app.
      { source: "/((?!storybook(?:/|$)).*)", headers: cspHeaders },
      // The component workbench isn't app content; keep it out of search results.
      // It also renders every story in a same-origin iframe, which the app's
      // blanket X-Frame-Options: DENY blocks — the sidebar loads and every
      // preview pane comes up empty. SAMEORIGIN here still refuses framing by
      // any other site, and the app itself keeps DENY.
      {
        source: "/storybook/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
  async redirects() {
    // Storybook's index.html points at its own assets relatively
    // (./sb-manager/runtime.js), so the browser has to actually be inside
    // /storybook/ for them to resolve. A rewrite serves that HTML while the
    // URL stays /storybook, where those paths resolve against the site root
    // and 404 — the page loads blank. Redirecting moves the browser, so the
    // base URL carries the folder and the assets resolve.
    return [{ source: "/storybook", destination: "/storybook/index.html", permanent: false }];
  },
};

module.exports = nextConfig;
