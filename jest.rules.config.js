// Firestore security rules, run against the local emulator: `pnpm test:rules`.
// Separate from the unit tests because it needs the emulator (Java) running.
const nextJest = require("next/jest");

module.exports = nextJest({ dir: "./" })({
  testEnvironment: "node",
  testMatch: ["<rootDir>/__tests__/rules/**/*.rules.test.ts"],
});
