# SWENETR — Readiness Audit
**Audit date:** 2026-10-19  
**Scope:** Read-only review of selected files in the GitHub `main` branch. This is not a production/browser test, security certification, or full repository review.

## Executive status
**Not ready to declare production-ready.** The repository contains real application source and commerce server functions, but the README explicitly says the Higgsfield source migration is incomplete and warns against treating the repository as deployable until source, configuration, and platform bindings have been migrated and tested.

## Evidence reviewed
- `README.md`: migration status and first historical milestone.
- `package.json`: build, typecheck, UI/adaptation checks, lint, and test scripts.
- `src/routes/index.tsx`: public home page, product/merchant search state, language chooser, order form, and welcome-audio code.
- `src/routes/login.tsx`: registration/login UI and redirect behavior.
- `src/routes/dashboard.tsx`: merchant product creation/deletion and order status UI.
- `src/lib/api/commerce.functions.ts`: account/session, product, order, public-message, and stats server functions.
- `src/lib/bindings.server.ts` and `app.manifest.json`: Cloudflare binding access and D1 opt-in declaration.
- `scripts/check-ui.mjs` and `scripts/check-adaptation.mjs`: static UI contract/adaptation checks.
- `src/data/languages.json`: language metadata catalog.

## Findings and priorities

### P0 — Deployment/migration readiness is unverified
README says full source migration from Higgsfield is incomplete. D1 is opted in via `app.manifest.json`, but this review did not verify the actual production binding, migrations applied, secrets, or successful deployment.  
**Action:** finish and document the migration; confirm production bindings and schema without exposing secrets; run a clean build and production smoke test.

### P1 — Language selector is not full multilingual localization
The home page contains a broad language catalog and allows selecting language codes, but the visible copy map inspected in `src/routes/index.tsx` defines only Arabic (`ar`) and English (`en`). The page selects `COPY[language] || COPY.en`, and sets the document language to Arabic only for `ar`, otherwise English. Thus selecting most languages does not translate the UI into that language.  
**Action:** keep the selector honest until translations exist; add translation coverage and correct `lang`/direction handling per supported language. Do not imply all listed languages are fully supported yet.

### P1 — Welcome audio is a synthesized prototype, not the approved brand music
The home page creates repeated oscillator tones with the Web Audio API after a user clicks the music control. This is not evidence of a finished, original, AI-produced SWENETR audio identity; it also does not automatically begin on page load. Browser autoplay restrictions must be respected.  
**Action:** label this as a temporary prototype or replace it with approved original audio after production of the brand asset; provide explicit play/pause and accessible controls, and avoid unexpected autoplay.

### P1 — Commerce flows require transaction-level tests
Server functions implement account registration/login, product creation/deletion, order placement, stock decrement, cancellation/restoration, and merchant status transitions. Code inspection alone cannot establish race-safety, schema compatibility, correct event logging, or production behavior.  
**Action:** add/run tests for insufficient stock, concurrent orders, one-time stock restoration on cancellation, invalid state transitions, non-owner product deletion, role checks, duplicate registration, rate limits, and unavailable database bindings. Use a disposable test database; never test destructive operations on live customer data.

### P1 — Public message endpoint: rate limit added; verification pending
`submitPublicMessage` accepts contact/suggestion submissions and writes to the database. A server-side IP-derived limit has now been added, reusing the existing rate-limit table/helper. This is a mitigation, not a full spam-control or abuse-resistance review.  
**Action:** run tests against the endpoint and assess input handling, retention/access policy, operational monitoring, and whether shared IPs require a more nuanced policy before public launch.

### P1 — Production auth/session behavior remains unverified
The code uses PBKDF2 password derivation, server-side sessions, and an HttpOnly/Secure/SameSite cookie. These are useful implementation signals, not a completed security audit. Secure-cookie behavior, expiration/cleanup, session revocation, error handling, and deployment configuration must be tested in the target environment.

### P2 — UI quality and requested design need visual acceptance testing
Static checks exist, but their presence does not mean they have passed. The desired cinematic black/gold visual style, responsive parity, counters, search, merchant-only deletion control, and actual page behavior need screenshots and interactive tests on mobile and desktop.

## Verification status
- Source files read: **yes, selected files only**.
- Production browser smoke test: **not performed**.
- Clean install/build/typecheck/test run: **not performed in this audit**.
- GitHub Actions: **one prior staging-branch run was inspected and failed at the adaptation-contract step; later main-branch commit status has no individual status records, so current CI result remains unverified**.
- Security penetration test: **not performed**.
- Higgsfield passkey/access issue: **still reported by the project owner; not resolved by this code review**.

## Next execution sequence
1. Inventory all repository files, workflows, migrations, and test files.
2. Inspect the latest CI run and job logs; run build/typecheck/tests in an available environment.
3. Resolve migration and database-binding gaps before production claims.
4. Add targeted tests for order/stock invariants and auth/role boundaries.
5. Fix or accurately scope language support and replace/label prototype audio.
6. Re-test production login, home page, merchant dashboard, and order lifecycle when authorized browser access is available.
7. Record each issue with evidence, owner/action, status, and retest result.

## Project history preservation
The first approved historical milestone remains **“ولادة الفكرة واختيار الاسم” — 1 October 2026**. This audit date must not replace the original milestone date.


### P1 — Template landing-page content and adaptation check are inconsistent
Further inspection found that `src/landing-content.ts` still explicitly labels itself template demo content and contains generic workspace copy plus a `/assets/landing/template-preview.svg` placeholder. At the same time, `src/routes/index.tsx` renders `HomePage`, while `scripts/check-adaptation.mjs` expects the root route to render `LandingPage` and checks for owned landing media. The adaptation check is available as `check:adapted` but is not included in the `package.json` `build` command. This indicates a mismatch between the adapted SWENETR storefront and the leftover template adaptation scaffold; the check has not been run here, so this is a source-based predicted failure, not a claimed test result.  
**Action:** decide which landing implementation is authoritative, remove unused template scaffold or adapt it to SWENETR, align the adaptation check with the real route, and include the relevant check in CI/build after it is made accurate. Run the check to confirm the result.


## Remediation log — 2026-10-19

- **Public contact/suggestion rate limiting:** implemented in `src/lib/api/commerce.functions.ts` on commit `daadae703c124a0a7592f98a42c9f013403ea587`. The endpoint now uses the existing server-side IP-derived rate-limit helper and returns a clear limit response after more than 10 submissions within the 15-minute window. This reuses the existing `rate_limits` mechanism and adds no new schema. **Verification pending:** no build, automated test, or production test was run after this change, so it is recorded as a code change, not a verified fix.
- **Other findings remain open:** migration readiness, multilingual localization, original brand audio, commerce transaction tests, auth/session verification, and template/adaptation mismatch have not yet been resolved.


### CI evidence update — 2026-10-19

The GitHub Actions run linked from the project conversation (`39184555594`, job `117844105262`) was inspected after this audit's initial draft. Its `Check UI contract` step **passed** (14 files checked), but `Check adapted app and commerce security contracts` **failed**. The log explicitly reports leftover template landing content, repeated use of `template-preview.svg`, the root route not rendering `LandingPage`, and demo/mock copy in `src/layouts/custom.tsx`. As a result, typecheck, automated tests, and production build were skipped. This run checked branch `hosting/cloudflare-staging-prep` at commit `52c7f6c7a583a3fdf34a1ad9cd06e296baf30bd6`; it is not evidence that the later `main`-branch rate-limit change passed CI. The combined status lookup for commit `daadae703c124a0a7592f98a42c9f013403ea587` returned no individual status records, which is not the same as a passing check.


## Remediation log — follow-up work on 2026-10-19

- **Removed exposure of the generic demo at `/app`:** `src/routes/app.tsx` now redirects to `/dashboard`, rather than rendering the old generic Higgsfield workspace with mock activity and demo controls. Commit: `acc3bde6caaf0c98a4f1d8aaef8e64a8929a667d`.
- **Reworked the adaptation contract:** `scripts/check-adaptation.mjs` now checks active SWENETR routes and commerce functions instead of requiring the unused template landing-content scaffold and incorrectly requiring `LandingPage` on the home route. Commit: `ef2cbfe1ec6620ed0ca24c16611d48d4a820a9d3`, followed by import cleanup `0d40628f9a27379d1a409f91de100cfecde50fe8`.
- **Added the adaptation contract to CI:** `.github/workflows/verify.yml` now runs `bun run check:adapted` before typechecking. Commit: `524b983ca873963cf01abaa0de15bab24a7a4539`.
- **Validation remains pending:** the GitHub connector returned no individual status records and no associated workflow runs for the latest commit at the time of this update. The code changes above are committed, but they are not yet marked as passing build/typecheck/tests. The unused `src/landing-content.ts` and `src/layouts/custom.tsx` files remain in the repository; the generic route no longer exposes the workspace demo, but a later cleanup can remove dead scaffold after dependency and import checks.


- **Role-aware account routing:** the merchant dashboard now redirects authenticated customer/supplier accounts to the public home instead of rendering the merchant workspace, and successful login routes merchants to `/dashboard` while customer/supplier accounts return to `/`. Commits: `d9d474351b4235a82fbe669c733bc1624001256c` and `a00696228479d22babe6c02d46311492b91e2421`. The adaptation contract now checks these guards (commit `991182d398416a1d5f218e7db1a9fd84111f5955`). **Retest pending**; this is not a claim that the role flow has passed browser tests.


## Follow-up findings — 2026-10-19 evening

### P0 candidate: the checked-in initial D1 migration contained no executable schema
A direct read of `migrations/0001_init.sql` on `main` showed only comments and an illustrative SQL snippet. The commerce server functions query or write `users`, `sessions`, `rate_limits`, `products`, `orders`, `order_events`, and `public_messages`. Unless these tables are created by an external platform mechanism not represented in this repository, the database-dependent application paths will fail on a fresh database. This is a source-level finding; the actual deployed D1 schema has not been inspected.

**Proposed mitigation in draft PR #7:** preserve the original `0001_init.sql` file and add a new additive `0002_commerce_schema.sql` migration with `CREATE TABLE IF NOT EXISTS` definitions and indexes for the tables and columns referenced by the current source. A static contract check and an in-memory SQLite schema test were also added. This is not yet merged, applied to any database, or runtime-verified. Because preview and production may share a database, do not apply migrations or redeploy without confirming the platform's migration behavior and preserving a recovery path.

### Role-aware login follow-up
The login page's existing-session effect previously redirected every authenticated role to `/dashboard`, even though the dashboard is merchant-only. Draft PR #7 changes that effect to route merchants to `/dashboard` and customers/suppliers to `/`, and adds a static guard. This is a small UX/routing correction, not a server-side authorization proof.

### Verification update
- Draft PR: https://github.com/ismaileltahawy2/SWENETR/pull/7
- Work branch: `fix/auth-role-redirect-2026-10-19`
- A manual static contract simulation against 8 fetched source files found no missing expected markers; this is not execution of `bun run check:adapted`.
- A separate in-memory SQLite smoke check of the proposed schema and the one-time stock-restoration SQL passed basic table creation, valid inserts, expected constraint rejections, and repeat-cancellation idempotence. This is not execution of the committed Bun test file, not a D1 migration test, and not a production test.
- A Bun SQLite test file was added to exercise schema creation and selected constraints, but it has not yet been executed. No build, typecheck, automated test, migration application, or production smoke test has been run in this session.
- The available commit-status lookup returned no individual statuses; this must not be interpreted as a successful CI run.


## Evidence correction — 2026-10-19, after read-only production inspection

This addendum supersedes the earlier statements above that the actual deployed D1 schema had not been inspected and that migration readiness was based only on source review.

- A read-only inspection of the live Higgsfield database confirmed the expected commerce tables exist and that its recorded migration history includes `0001_init.sql`, `0002_commerce_core.sql`, `0003_rate_limits.sql`, and `0004_storefront_taxonomy_feedback.sql`.
- Read-only consistency queries returned zero invalid order totals, zero products with negative stock, zero orphan order events, and zero orders without an event at the time of inspection.
- The live schema includes differences from the repository migration files, including an extra `public_messages.status` column and some default-value differences. Reconcile these before applying further migrations.
- PR #7 removes the conflicting `migrations/0002_commerce_schema.sql` proposal and instead adds `migrations/0005_commerce_integrity.sql` for order-total/quantity triggers. This new migration has **not** been applied to production.
- GitHub Actions run [#108](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39306178459) passed the UI contract, adaptation contract, TypeScript typecheck, automated tests, and production bundle build on commit `b1559ee560cb1798ff5c1abfe09c7eb99a60f5e4`.
- Anonymous probes of the live site still returned `401 unauthenticated` on the tested routes. The reason and the authenticated browser flow remain unresolved; do not interpret the database checks or CI result as resolving live access.
- No production writes, migration, deployment, secret changes, or merge were performed as part of this inspection.

The earlier sections document the sequence of findings and fixes at the time they were written. For current status, use this addendum together with the PR description and linked CI run.


## Public order endpoint hardening — 2026-10-19

Review of the guest checkout path identified that `placeOrder` is a public write endpoint and did not previously apply the existing IP-derived rate-limit helper. The endpoint now limits order submissions to 10 per 15-minute window per IP-derived key and returns a user-facing retry message after the threshold. Code commit: `62419133e8a9690b1d7480d6c23d01fc7ab40284`.

GitHub Actions run [#110](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39307414433) passed the UI contract, adaptation contract, TypeScript typecheck, automated tests, and production bundle build on that code commit. The rate limit reduces simple automated spam but does not replace CAPTCHA/risk controls, idempotency keys, or real D1 concurrency tests. This change has not been deployed to production; no live order or production database was modified.


## Rate-limit regression coverage — 2026-10-19

Added automated schema-level regression tests for the rate-limit SQL used by the authentication and public-write helpers: per-key counter increments, independent keys, reset after a 15-minute window, and purging counters older than two days. Commit: `cff6d790bbec8d983fd21f72d5d93e48462bf014`.

These tests validate the SQLite SQL behavior but do not substitute for an end-to-end HTTP abuse test or a D1 integration test. Run a fresh CI verification on the updated PR head before relying on this change.


## Regression test correction — 2026-10-19

The first CI run after adding rate-limit tests correctly caught an incorrect test expectation: the independent `ip-b` counter should remain at two after resetting `ip-a`, not return to one. Corrected the assertion to verify isolation between keys. The implementation was not changed for this test failure. Commit: `3554ce862f8e3e840f206f83962bd9dc7c96cddf`. A fresh CI run is required to confirm the corrected test suite.


## Additional authentication rate-limit review — 2026-10-19

A source review found that the login limiter was keyed only by the combination of client IP and submitted email. This limited repeated guesses against one email from one IP, but did not impose a shared per-IP ceiling across attempts against different email addresses.

- **Change committed on the draft PR branch:** add an IP-only login counter with a limit of 40 attempts per 15-minute window, while retaining the 10-attempt per-IP/per-email limit.
- **Commit:** `173c67c48e6cf6b5fac638627c50b508c09ee21d`.
- **CI run:** [#116](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39309041822) is running at the time of this addendum. Typecheck and automated tests have passed in the run; production bundle build is still in progress.
- **Limitations:** this reduces high-volume guessing from a single IP but is not a complete distributed brute-force defense, account-level risk control, or end-to-end abuse test. Shared-IP effects and real deployment behavior still require review.
- No production deployment, database write, migration, secret change, or merge was performed.
