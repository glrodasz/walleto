# Architecture

How Walleto is built, one level below the [system context in the README](../README.md#architecture):
what runs where, how an Auth0 sign-in becomes access to the user's own Firestore documents, and
how a plan item becomes the numbers on screen. Code conventions live in [AGENTS.md](../AGENTS.md);
what each screen shows lives in the [product overview](product-overview.md).

**Reading the diagrams:** teal is the browser, purple is Vercel (Next.js pages and API routes),
amber is Google Firebase, gray is people and outside services. Function, route and hook names are
set in monospace.

## Containers: what runs where

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/containers-dark.svg">
  <img src="diagrams/containers-light.svg" alt="What runs where: the owner uses app screens in the browser, which load server pages and write through API routes on Vercel, and read Firestore live through the client SDK with an IndexedDB cache. API routes write Firestore and mint Firebase custom tokens with the Admin SDK, hold Auth0 sessions and fetch exchange rates from APILayer. Storybook is served statically at /storybook." width="880">
</picture>

Reads and writes take different paths on purpose. **Reads** go straight from the browser to
Firestore with `onSnapshot`, guarded by security rules that only match documents whose `userId`
is the signed-in user. **Writes** always go through an API route (`fetch`), which checks the Auth0
session, validates the body with Zod, verifies that every referenced category, method, account or
tag belongs to the user (403 otherwise) and writes with `firebase-admin`. The client never writes
to Firestore directly, even where the rules would allow it.

Because the screen only changes when the listener returns the server's copy, a few boolean toggles
(hide from dashboard, hide from chart, essential) are painted optimistically and dropped once a
matching snapshot arrives.

There are no background jobs. Past occurrences of recurring items are written when the dashboard
mounts (once per browser session) and right after creating something dated in the past.

Every Vercel deployment also serves the static Storybook at `/storybook`: the `vercel-build`
script builds it into `public/storybook/` before `next build`.

## Sign-in: from an Auth0 session to Firestore access

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/sign-in-dark.svg">
  <img src="diagrams/sign-in-light.svg" alt="Sign-in: Auth0 Universal Login, then /api/auth/callback sets the session cookie for the current host, withOnboardingGuard sends the user to the wizard or the dashboard, and useFirebaseAuth reuses a restored Firebase session; on a device's first login /api/firebase mints a custom token whose uid is the Auth0 sub, the browser signs in to Firebase Auth with it, and Firestore rules compare auth.uid with each document's userId." width="880">
</picture>

Auth0 owns identity; Firestore rules authorize by Firebase uid. The bridge is a **Firebase custom
token whose uid is the Auth0 `sub`**, minted by `/api/firebase`. The same call creates the user
document and seeds default categories the first time someone signs in.

- The callback URL is derived from the request host, not fixed at build time, so the same build
  works on the custom domain, a branch alias or a deployment hash (Auth0's allow-list still decides
  which hosts are accepted).
- `withOnboardingGuard` runs on the dashboard and the domain pages, client-side navigations
  included. Once the user document says onboarding
  is complete, it caches that flag in the Auth0 session and stops reading Firestore.
- `useFirebaseAuth` waits for Firebase to restore its session from IndexedDB; a returning user on
  the same device skips `/api/firebase` entirely.
- "Log out" signs out of Firebase and clears the IndexedDB cache before ending the Auth0 session,
  so no financial data stays on a shared device.

## Who can read and write what

- **The browser reads, the server writes.** Firestore rules (`firestore.rules`) let a signed-in
  user read their own documents and nothing else. The only write a browser can make is the daily
  `lastSeenAt` stamp on its own user document. Every other change goes through `pages/api`, which
  validates the body (`schemas/`) and writes with the Admin SDK. `pnpm test:rules` runs the rules
  against the Firestore emulator.
- **Every API route takes the user from the session**, never from the request, and checks that
  each document it touches (and each one it references) belongs to that user. Someone else's
  document is answered exactly like a missing one.
- **Login, callback and logout are the Auth0 SDK's**, answered from `middleware.ts`; a login link
  can only choose the language and the page to return to (`helpers/authRoutes.ts`).
- **Checks common to all routes live in one place.** `lib/auth0.ts` wraps every route in
  `helpers/apiGuard.ts`: answers are never cached, writes must come from the app's own origin, ids
  are plain document ids, and each user has a per-minute budget. Per-collection document caps
  (`helpers/documentCaps.ts`) bound what one account can store.
- **`/api/mcp`** takes an Auth0 access token instead of the cookie: RS256, this tenant, this
  server's URL as audience, the `walleto:read` scope, and a person (not an application) as subject.
- **`__tests__/security/`** holds the tests that keep this true as routes are added: the route
  inventory, the "someone else's document" matrix, injection payloads, token forgeries and headers.

Running your own copy: the callback URL and the same-origin check trust the `Host` and
`X-Forwarded-Host` headers, which Vercel sets itself. Behind another proxy, make sure it overwrites
them rather than passing a client's value through.

Rules and indexes are deployed by hand: `pnpm firebase:deploy --project <alias>` (aliases in
`.firebaserc`).

## From a plan item to the numbers on screen

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/plan-to-numbers-dark.svg">
  <img src="diagrams/plan-to-numbers-light.svg" alt="Plan to numbers: add to plan from the + sheet, an API route saves the recurrentTransactions rule, materialize writes past occurrences as ledger rows with ids {itemId}_{date}; live onSnapshot listeners read the ledger, aggregations convert on read using useMoneyContext (display currency and rates from /api/currencies), and the dashboard and domain pages render the totals." width="880">
</picture>

A **recurring item** is a rule, not money that moved. The materialize route writes each past
occurrence into the ledger as a paid transaction with the deterministic id
`{itemId}_{YYYY-MM-DD}`. That makes it idempotent: running it again never duplicates a row, and
never overwrites one the owner edited or skipped. The backfill window is six months, 12 for
quarterly items and 24 for yearly ones. The seed script uses the same materializer, so seeded
history and app-written history share ids.

Amounts are stored in their own currency and converted only on read. `useMoneyContext()` is the
single place that picks the target currency (`displayCurrency`, else `mainCurrency`) and the rates;
`helpers/aggregations.ts` is the single place that converts, signs and sums rows. Rates come from
`/api/currencies`, which keeps a 12-hour in-memory cache, mirrors each day's rates to Firestore
and serves that mirror, marked stale, when the upstream API fails. The browser keeps rates for 24
hours. When no rates were ever loaded and currencies are mixed, screens show a warning instead of
a sum.

Queries that combine filters with a range or `orderBy` need the composite indexes in
`firestore.indexes.json`, which `pnpm firebase:deploy` deploys. Without them the listener fails,
and the error is shown as an error, never as an empty list.

## See also

- [README](../README.md): why Walleto exists, quick start, deploy and project layout.
- [Product overview](product-overview.md): the data model and what every screen shows.
- [AGENTS.md](../AGENTS.md): where code goes, styles, data rules, API routes and tests.
