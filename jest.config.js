// jest.config.js
// Run in UTC like the servers (Vercel) and CI: the date helpers work in local
// time on purpose, so expectations would otherwise depend on the machine's
// time zone and DST. Set here so the workers inherit it.
process.env.TZ = "UTC";

const nextJest = require("next/jest");

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: "./",
});

// Add any custom config to be passed to Jest
const customJestConfig = {
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  moduleDirectories: ["node_modules", "<rootDir>/"],
  testEnvironment: "jest-environment-jsdom",
  // Firestore rules run against the emulator, with their own config (pnpm test:rules).
  testPathIgnorePatterns: ["/node_modules/", "/.next/", "<rootDir>/__tests__/rules/"],
  collectCoverageFrom: [
    // Pure logic layers. Components, hooks and API routes are covered by their
    // own tests but excluded here, since JSX and Firestore wiring skew the ratio.
    "utils/**/*.ts",
    "helpers/**/*.ts",
    "features/**/helpers/**/*.ts",
    "!**/*.test.ts",
  ],
  coverageThreshold: {
    global: {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80,
    },
  },
};

// jose and the Auth0 SDK ship ES modules only. The token tests verify real
// signatures with jose and the hooks import the SDK's `useUser`, so they are
// the dependencies Jest has to transform (next/jest's own allow-list names
// only "geist").
module.exports = async () => {
  const config = await createJestConfig(customJestConfig)();
  config.transformIgnorePatterns = config.transformIgnorePatterns.map((pattern) =>
    pattern.replace("(geist)", "(geist|jose|@auth0\\+nextjs-auth0|@auth0/nextjs-auth0)")
  );
  return config;
};
