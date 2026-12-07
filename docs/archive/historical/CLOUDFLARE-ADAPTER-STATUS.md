> **ARCHIVED — 2026-12-07.** Historical adapter branch/CI evidence; current Worker/D1 acceptance must be rerun on the selected integration SHA.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

# SWENETR — Cloudflare Adapter Verification

**Date:** 2026-10-19  
**Branch:** `hosting/cloudflare-adapter-test`  
**Pull request:** https://github.com/ismaileltahawy2/SWENETR/pull/2

## Purpose
Keep a separate, opt-in Cloudflare Workers build path available for verification without changing the default Higgsfield build or the current live site.

## Changes on this branch
- `vite.config.ts` loads `@cloudflare/vite-plugin` only when `SWENETR_CLOUDFLARE=1` and avoids the SSR `external: ["cloudflare:workers"]` conflict in that mode. The default path keeps its original behavior.
- `wrangler.cloudflare.jsonc` provides a separate Worker name, `nodejs_compat`, asset routing, and a test-safe compatibility date. It is not the production config and does not provision D1.
- `package.json` and `bun.lock` declare and pin the adapter toolchain through Bun-generated lockfile changes: `@cloudflare/vite-plugin@1.64.0` and `wrangler@4.151.1`.
- `build:cloudflare` builds the adapter bundle without changing the normal `build` script.
- GitHub Actions uses a frozen lockfile install, runs UI contract/type checks/automated tests, builds the Cloudflare Worker bundle, and also builds the existing production bundle on the adapter branch.

## Verification evidence
- Isolated local adapter build: passed.
- Isolated workerd preview: `/`, `/login`, `/about`, `/contact`, `/suggestions`, `/policies`, `/robots.txt`, and `/brand/swenetr-wordmark.svg` returned HTTP 200.
- Existing test suite in the local checkout: 11 tests passed, 0 failed, 55 expectations.
- Clean-lockfile adapter CI run passed: run 39178594824.
- Clean-lockfile workflow passed again after a documentation update: run 39178640853.
- Dual-build CI run **39178730527 completed successfully**: frozen dependency installation, UI contract, typecheck, automated tests, Cloudflare Worker bundle build, and existing production bundle build all passed. Run: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39178730527

## Not yet verified / safety gates
- No Cloudflare Worker has been deployed.
- No D1 database has been created, seeded, or migrated.
- No secrets, DNS, domain, or live production records have been changed.
- Public HTTP/auth behavior on an actual Cloudflare staging Worker remains unverified.
- Before staging: run smoke tests against the exact candidate commit; confirm app data/auth requirements and whether a separate empty test D1 is appropriate; test public routes, register/login/logout, product CRUD, and order/cancel flows using synthetic data.
- Do not import Higgsfield production data until an explicit export/backup and schema review is complete.

## Current conclusion
The adapter and existing production build both pass CI, and the local workerd preview served the listed public pages correctly. This is not evidence that the Higgsfield `401 Unauthorized` has been fixed, nor is it proof of complete commerce functionality on Cloudflare. The PR remains draft and unmerged; deployment is not approved yet.


## Pre-deployment audit — additional blockers found (2026-10-19)
Audit tracking issue: https://github.com/ismaileltahawy2/SWENETR/issues/3

- **D1 migration-chain gate:** `0001_init.sql` is intentionally a comment-only baseline. The commerce schema is defined in `0002_commerce_core.sql`, `0003_rate_limits.sql`, and `0004_storefront_taxonomy_feedback.sql`. Keep the history ordered; putting the same tables in 0001 would conflict with 0004 adding `products.deleted_at`.
- **Stale adaptation-check concern:** `check:adapted` points to `scripts/check-adaptation.mjs`, but CI does not run it. Its checks expect a `LandingPage` in `src/routes/index.tsx`, while the current route exports the commerce home page directly. Reconcile or retire this script before adding it to CI.
- The successful CI run validates builds and current automated checks only. It does not prove D1-backed authentication, product/order flows, inventory restoration, or actual public Cloudflare staging behavior.
- These findings were recorded without changing the application code, provisioning infrastructure, or touching production data. Deployment remains blocked until the issue's gates are addressed and tested.


- **Schema test added:** `tests/schema.test.ts` applies the full ordered migration chain in an in-memory SQLite database and exercises table creation, the `deleted_at` column, core registration/session/product queries, order creation, inventory restoration-once behavior, and account constraints.
- The first run of the new test failed because it tried to execute the comment-only 0001 baseline. The test was corrected to skip comment-only migration files. The corrected CI run is tracked here: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39179846047
- Even after CI passes, this remains in-memory verification, **not** a migration applied to Cloudflare D1 and **not** an end-to-end test of the actual server functions. An isolated D1 smoke test remains required before staging approval.


- **Template-remnant audit finding:** `src/routes/app.tsx` still serves `CustomTemplate` at `/app`; `src/layouts/custom.tsx` includes generic workspace activity/copy, and `src/landing-content.ts` is explicitly marked template demo content. Determine whether `/app` is platform-preview-only or obsolete before launch; preserve any platform-required preview behavior while preventing generic demo content from being exposed as SWENETR's actual product. See audit issue https://github.com/ismaileltahawy2/SWENETR/issues/3.


- **Source-parity gate:** `README.md` says the full application source migration is not complete. Read-only hash comparison confirms several key commerce files, routes, server entry, security headers, app manifest, and migration files match the current Higgsfield checkout, but full tracked-file and approved-feature parity is still not complete.
- **Abuse-control gate:** login/registration use rate limiting, but the inspected `placeOrder` and `submitPublicMessage` handlers do not visibly rate-limit public requests; review and test abuse controls before opening public traffic.


## Follow-up audit checkpoint — 2026-10-19 00:19 UTC

- **CI run 39180082011 completed successfully.** UI contract, typecheck, automated tests, Cloudflare Worker bundle build, and existing production bundle build all finished successfully: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39180082011
- **Confirmed template-route exposure:** `src/routes/app.tsx` serves `CustomTemplate` at `/app`. `src/landing-content.ts` links to `/app` and `/app?preview=1`, so the route is not obviously unused; removing it without checking the platform's preview expectations could break the platform's template-preview surface. The template includes generic workspace/demo activity and a non-persistent fake generation interaction. Keep this as a launch gate and decide whether to preserve it only for platform preview or replace it with a SWENETR-specific authenticated workspace before public release.
- **Confirmed adaptation-check mismatch:** `scripts/check-adaptation.mjs` currently expects the public index route to contain `LandingPage`, flags `src/landing-content.ts` as unadapted template demo, and checks generic template markers. The actual `src/routes/index.tsx` is the SWENETR commerce homepage. The check is not currently in CI. Do not add it to CI as-is; rewrite it to assert current commerce requirements or retire it only after confirming the platform does not require the landing-preview contract.
- **Confirmed public abuse-control gap in inspected server functions:** `placeOrder` and `submitPublicMessage` do not call the existing `incrementRateLimit` helper, unlike registration/login. Add endpoint-specific limits and tests before public launch. Also validate the rate-limit behavior under the actual Cloudflare/D1 runtime, not just SQLite.
- No application route was deleted or changed in this checkpoint. No deployment, D1 provisioning/migration, DNS, secret, or production-data change was made.


- **Adaptation check corrected on the test branch:** `scripts/check-adaptation.mjs` now checks the actual SWENETR commerce homepage contract, public product/merchant/counter flows, language catalogue, order flow, and public endpoint rate-limit markers. Generic platform preview content is reported as a review gate rather than falsely treated as the public homepage. The check is still not part of CI until it has been run against the repository checkout and any assumptions are confirmed.
- **Latest CI note:** the full verification run after rate-limit code/test changes (run 39180336093) completed successfully, including both Cloudflare Worker and existing production bundle builds. The adaptation-check edits were committed afterward; their own run status has not yet been independently confirmed, so do not infer that they passed solely from the earlier run.


## Verification checkpoint — 2026-10-19 00:33 UTC

- **Adaptation contract is now in CI:** workflow run `39180833848` completed successfully. UI contract, SWENETR adaptation contract, typecheck, automated tests, Cloudflare Worker build, and existing production build all passed. This validates the current source checks/builds only; it does not validate live Cloudflare access or D1-backed end-to-end behavior.
- **Seed-data launch gate:** `migrations/0002_commerce_core.sql` inserts three explicitly described demo products (`seed-product-phone`, `seed-product-home`, `seed-product-office`) with example prices and stock. Do not apply this migration to any production database without deciding whether these demo rows are wanted; avoid presenting them as real merchant inventory. For staging, synthetic data is acceptable and should be clearly labeled.
- **Source migration remains incomplete by repository declaration:** `README.md` still explicitly says the full application source migration from Higgsfield is incomplete. Keep the branch as a test/adaptation branch; do not merge or deploy as a full replacement until a tracked-file/config/assets/bindings parity audit is completed.
- No Worker/D1 was created, no migration applied to Cloudflare, and no production records, secrets, DNS, or domain settings were changed.


## Ordered verification checkpoint — 2026-10-19 00:40 UTC

- **Automated test expansion:** commit `ac2166bd1410a3858eb57184631bd6e9da75c429` adds an in-memory schema test for insufficient-stock rejection, merchant ownership of order state transitions, and preventing a pending order from skipping directly to fulfilled.
- **CI run in progress at checkpoint:** https://github.com/ismaileltahawy2/SWENETR/actions/runs/39181673058. UI contract, adaptation contract, typecheck, automated tests, and Cloudflare Worker build have completed successfully; the existing production bundle build was still running. Do not mark the full run green until its terminal status is checked.
- **Live Higgsfield access retest (read-only GET, 2026-10-19):** `/`, `/login`, `/about`, `/contact`, `/suggestions`, `/policies`, `/robots.txt`, and `/brand/swenetr-wordmark.svg` all returned HTTP 401 with JSON `{"error":"unauthenticated"}`. This reproduces the access blocker; it is not resolved. No production writes were made.
- **Next tests, in order:** (1) confirm this CI run's terminal status; (2) inspect/resolve any CI failure; (3) establish a separately isolated Cloudflare staging Worker and empty test D1 only when safe access/configuration is available; (4) apply migrations in order and verify seed data is explicitly synthetic; (5) end-to-end test register/login/logout, merchant/customer role separation, product create/delete, stock-safe order creation, accept/fulfill/cancel, one-time inventory restoration, public counters, contact/suggestions, and rate limits with multiple synthetic IPs; (6) test backup/restore; (7) test mobile/desktop UI and public access; (8) only then consider deployment review.
- **Deployment remains blocked:** no Worker or D1 has been provisioned; no migrations were applied to Cloudflare; no secrets, DNS, domain, or live production data were changed. In-memory SQLite and CI builds do not substitute for real D1/HTTP integration tests.


- **Terminal CI result:** runs `39181669909` (push) and `39181673058` (pull request) both completed successfully on the test commit. Both passed dependency installation, UI contract, SWENETR adaptation contract, typecheck, automated tests including the added insufficient-stock/ownership/state-transition test, Cloudflare Worker bundle build, and existing production bundle build. Run links: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39181669909 and https://github.com/ismaileltahawy2/SWENETR/actions/runs/39181673058.


## Next-stage blocker review — 2026-10-19 00:44 UTC

- Rechecked the accessible Higgsfield website sandbox checkout. It is on local branch `fix/landing-contract-copy` at `d071e19`, has **no Git remote configured**, and is not the same revision as GitHub branch `hosting/cloudflare-adapter-test`. Therefore local sandbox results must not be presented as tests of the exact PR revision.
- On that sandbox checkout, `node scripts/check-ui.mjs` passed (14 files), `tsc --noEmit` passed, and `vite build` passed. `node scripts/check-adaptation.mjs` failed, reporting generic template landing/workspace content and a missing package import. Because this is a different, older checkout, that failure is a **checkout parity warning**, not a failure of the latest PR CI; the exact GitHub revision's adaptation check passed in CI.
- Attempting to invoke Bun through `npx` in that sandbox failed before running tests because npm reports an `EOVERRIDE` conflict for `@types/react`; the Bun test suite was therefore not run in this sandbox. Do not count the local attempt as a pass.
- **Staging safety finding:** the platform-provided `wrangler.jsonc` in the Higgsfield sandbox explicitly warns that preview and production can share one D1 database when D1 is enabled. This is unsafe for the proposed staging test unless a separate database is actually provisioned and verified. The test adapter's dedicated config is only in the GitHub test branch; no actual Worker or D1 has been created.
- **Current blocker:** available connected actions do not expose a Cloudflare account/D1 provisioning control, and no confirmed isolated staging credentials/configuration are present in the repository. Do not try to deploy the adapter via Higgsfield's normal deploy path or enable D1 there, because that could touch shared production data. Continue with code/schema review and local synthetic tests; live D1/API E2E tests remain blocked until an isolated environment can be verified.


## Verification checkpoint — 2026-10-20 04:28 UTC

- **Latest security patch CI:** commit `5b28bfc259db541dcca8946df25ff2ec1201f33c` passed workflow run `39369565591` (all checks successful), including the updated adaptation contract and both Cloudflare and existing production bundle builds.
- **Rate-limit fallback hardened:** `requestIp()` now returns `null` when `cf-connecting-ip` is absent/blank. Registration, login, public order creation, and public messages fail closed rather than using a shared `unknown-ip` bucket. The adaptation contract now guards against reintroducing that fallback.
- **Public endpoint throttling confirmed in current source:** order creation uses a 20-attempt/15-minute IP bucket; contact/suggestion submissions use a 5-attempt/15-minute IP bucket. These are source-level findings; their actual behavior still needs verification against Cloudflare request headers and D1.
- **New deployment blocker — D1 binding is not configured in Wrangler:** `src/lib/bindings.server.ts` requires `env.DB` for all commerce persistence, and `app.manifest.json` describes the platform DB binding, but `wrangler.cloudflare.jsonc` currently has no `d1_databases` entry. Therefore a successful Worker bundle build does **not** mean registration, login, products, orders, or counters can work on a deployed Worker. Do not deploy this as a functioning commerce site until an isolated staging D1 is deliberately created, bound by its real database ID, and the ordered migrations are applied and tested.
- **Migration safety:** `0001_init.sql` is comment-only; apply `0002`, `0003`, and `0004` in order only to a dedicated test database first. `0002` inserts sample products; label them as test data and never import real merchant records without a reviewed export/backup.
- **Current gate:** no Worker/D1 was provisioned and no DNS, secrets, production database, or Higgsfield access settings were changed. PR #2 remains draft/unmerged. Next safe step is a dedicated Cloudflare staging account/database with confirmed owner authorization, then authenticated HTTP smoke tests using synthetic data.


## Verification checkpoint — 2026-10-20 04:33 UTC

- **Public-listing privacy changes passed CI:** commit `c7615e0fc5796ed19960720646a45137eee632dc` passed run `39369899155`, including TypeScript, tests, and both bundle builds.
- **Privacy regression guard passed:** commit `484cefb2e24eedecaba0cabea1f1fe8082a6e21b` passed run `39370090696` across all workflow steps: UI contract, SWENETR adaptation contract, typecheck, automated tests, Cloudflare Worker build, and existing production build.
- **Public data minimization:** public merchant listing now returns only merchant display name and product count; public product listing no longer selects `owner_id`. A regression check guards against reintroducing the internal IDs.
- **Not a deployment:** these results are repository CI/build evidence only. No live Worker, D1 database, DNS, secrets, or production settings were changed. The missing isolated D1 binding remains a hard deployment gate; PR #2 remains draft/unmerged.


## Verification checkpoint — 2026-10-20 04:37 UTC

- **Atomic registration change passed CI:** `7e6a71150d84edac7297003503a355bab7948d26`, run `39370316207` succeeded across all workflow steps.
- **Registration regression guard passed CI:** `9638c8b4e29eb0139edb2d070b85cf56d5e64cc4`, run `39370326801` succeeded across all workflow steps.
- **Orphan-order protection passed CI:** `2e2b78f040cd53f641f418f8a3e79ba00c597775`, run `39370377856` succeeded across all workflow steps.
- **Orphan-order regression guard passed CI:** `57ae88b23b7d52982a1b4839a130e296849ff55b`, run `39370388125` succeeded across all workflow steps.
- **Commerce behavior change:** order placement now rejects active demo products whose `owner_id` is null. This prevents creating customer orders without a responsible merchant.
- These are CI/build results, not live database integration or production verification. All commits remain on `hosting/cloudflare-adapter-test`; no merge, Worker deployment, D1 creation, DNS, secrets, or production setting changes were made.


## Verification checkpoint — 2026-10-20 04:40 UTC

- The stock reservation and order cancellation regression guard passed the full CI workflow: run `39370638068`, commit `5e365ac51b9c2961b42b0c43e2405acb751e7987`.
- All workflow steps succeeded, including UI contract, SWENETR adaptation contract, typecheck, automated tests, Cloudflare Worker bundle, and existing production bundle.
- This validates the current source/build checks only. It does **not** prove concurrency correctness against a live D1 database or production behavior.
- Deployment remains blocked pending an isolated, explicitly configured D1 database and verified migration/runtime binding. No database, secrets, DNS, Worker deployment, production site, or main branch was changed.

## Security follow-up — 2026-10-20

- **Login throttling bypass found and patched on the adapter test branch:** the prior key was scoped to both IP and email, so a client could evade the limit by cycling through different email addresses from the same IP.
- `src/lib/api/commerce.functions.ts` now applies both an IP-wide limit (30 attempts per 15-minute window) and a per-IP/per-account limit (10 per 15-minute window). Successful login clears both counters. The account-specific counter remains hashed, as before.
- `scripts/check-adaptation.mjs` now includes a regression guard requiring both limits and the combined threshold condition.
- Commits: `da7a0126dfbf49de4a03df3993e32ec9d5b9e314` (implementation), `f39b219245febeeadaa8509c2524874f08e829a7` (regression guard).
- **Verification status:** no CI run/status was returned for the new head at the time of this note. Do not treat this patch as CI-verified until the workflow is observed completing successfully. This is a source-level security correction, not a live runtime test.
- No merge, deployment, D1 provisioning/migration, secret/DNS change, or production-data operation was performed.


## Verification checkpoint — 2026-10-20 05:16 UTC

- **Minimum stored-price guard and referral-cancellation behavior:** PR #12, branch `fix/minimum-product-price`.
- Product validation rejects values where `Math.round(price * 100) < 1`, preventing a positive input from becoming zero minor currency units.
- Cancellation now changes `commission_status` to `cancelled` when `referral_code` exists; non-referral orders retain their existing `not_applicable` state.
- Added an isolated SQLite schema-flow assertion that creates a referred pending order, cancels it, and verifies its commission status is `cancelled`.
- **CI passed:** run https://github.com/ismaileltahawy2/SWENETR/actions/runs/39373926926 on commit `53912c4927dcde379e006ca1849efa872d3e2ec6`. UI contract, adaptation contract, TypeScript, automated tests, Cloudflare Worker bundle, and existing production bundle all passed.
- This is isolated SQLite and CI/build verification, not a live Cloudflare D1 integration test or production test. The Wrangler D1 binding is still absent; staging remains blocked until an isolated D1 is provisioned, bound using its real ID, migrated in order, and tested with synthetic data.
- PR #12 remains draft and unmerged. No deployment, D1 provisioning/migration, DNS, secrets, or production data changed.


## Verification checkpoint — 2026-10-20 05:21 UTC

- **Login rate-limit correction:** successful authentication now clears only the hashed per-account limiter. The IP-wide counter remains intact, preventing a successful login from resetting the shared attempt budget across accounts.
- Added a regression test asserting the login handler deletes the account key but does not delete the IP-wide key.
- Implementation commit: `979fbd21cea135c4ee5bce7c7cde7538c671056d`; test commit: `bcd7da26047665e0c9aa895fdb08fa426a1d078f`.
- **CI passed:** run https://github.com/ismaileltahawy2/SWENETR/actions/runs/39374255523 on commit `bcd7da26047665e0c9aa895fdb08fa426a1d078f`. UI/adaptation contracts, TypeScript, automated tests, Cloudflare Worker bundle, and production bundle all passed.
- Earlier checkpoint wording saying successful login cleared both counters describes the prior implementation and is superseded by this correction.
- PR #12 remains draft/open/unmerged. This remains source/CI verification only; D1 binding, real D1 migration/runtime checks, and public production access are unresolved. No deployment, DNS, secrets, or production-data changes were made.


## Verification checkpoint — 2026-10-20 05:28 UTC

- **Referral commission lifecycle correction:** when a merchant transitions an order from `accepted` to `fulfilled`, the same conditional update marks commission `eligible` only when a referral code exists. Cancellation continues to mark referred commissions `cancelled`; non-referral orders remain `not_applicable`.
- Added an isolated SQLite schema-flow test for pending → accepted → fulfilled and the resulting `eligible` commission state. The test also keeps the duplicate-cancellation inventory assertion correct with a separate fulfilled order holding one unit.
- Implementation commit: `77ae7c0dc130356599fb5512c3eb7e6e35d1a691`; regression guard: `1b49f3e32cd20271e4dbf62a8e6ba50986200f4f`; schema-flow test and inventory expectation commits: `bca0e20bf6de4ee8cc2a0f3baf6c25d9d4e2d2c6`, `f5dd76dc2796cde3dd610fd3b617e5082ee66473`.
- An initial CI run caught a stale expected-stock assertion in the expanded test; the test was corrected to account for the separate fulfilled order. The corrected run **passed**: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39374923610 on commit `f5dd76dc2796cde3dd610fd3b617e5082ee66473`. UI/adaptation contracts, TypeScript, automated tests, Cloudflare Worker bundle, and production bundle passed.
- PR #12 remains draft/open/unmerged. Verification remains CI/source-level with isolated SQLite tests; no live D1 integration or production access has been confirmed. No deployment, D1 provisioning/migration, DNS, secrets, or production-data changes were made.


## Approved design addendum — Merchant Association Pool (2026-10-20 05:43:58 UTC)

Owner approved a 50% project / 40% referral-user / 10% Association split of the total 1% commission on a qualifying completed sale. A new branch, `feat/merchant-association-pool`, was created from `fix/minimum-product-price` for isolated work. The full approved concept and pre-implementation audit are in [`docs/MERCHANT-ASSOCIATION-POOL.md`](MERCHANT-ASSOCIATION-POOL.md).

Read-only audit result: the pre-change schema/code only tracked a referral-code string and coarse commission status. On the isolated feature branch, an additive `0005_merchant_association_pool.sql` migration, membership auto-enrollment trigger, canonical product identity fields, commission allocation/reward/reserve tables, pure integer 50/40/10 calculator, equal-share distribution helper and initial tests have now been added. **End-to-end eligibility/settlement is not implemented:** order fulfillment is not yet wired to the ledger, referral attribution remains unverified, product identity is not populated/validated by the product-creation flow, and no payout/reversal/reconciliation service exists. CI passed on commit `a42008f402b0ed5d11112ac276bd33da7544b735` (run [39376985334](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39376985334)): UI contract, adaptation contract, TypeScript, automated tests, Cloudflare Worker bundle and production bundle all succeeded. No migration was applied to live D1; no deployment or merge was performed. Legal/policy review and the full integration test gate are required before any real-money payout.


## Product identity / Association distribution checkpoint (2026-10-20)

The isolated feature branch now collects product brand/model/variant/capacity/memory/color/condition/region/barcode, creates/reuses a canonical identity with status `unverified`, and snapshots that identity onto orders. Fulfillment checks for verified identity before matching active, non-deleted listings of active members, groups by distinct merchant, excludes the seller, and records held reward rows or explicit undistributed reserves. There is no trusted identity-moderation flow or reward-release/payout service yet; all rewards remain held. Referral code ownership is still unverified, so the 40% share is reserved. No live D1 migration, production deployment or merge.


## Controlled product identity review (2026-10-20)

Added an append-only identity review event table and server-side moderation function protected by the `SWENETR_ADMIN_USER_ID` binding. The function fails closed unless the current authenticated user matches that protected server-side ID, logs previous/new status and note, and guards concurrent review transitions. The binding must be configured securely before use; this change does not configure secrets, migrate live D1 or deploy the app. CI passed on commit `e6a71341275d8f863e5f571c2f8fc61b3d6ed6cc` ([run 39379213207](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39379213207)): TypeScript, automated tests, Worker build and production build succeeded.


## Latest verified Association checkpoint (2026-10-20 06:19 UTC)

CI passed on commit `d1a1b51e5ae9d50cc278f00531872c5dd3bcbdef` ([run 39379617887](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39379617887)): TypeScript, automated tests, Cloudflare Worker bundle and production bundle passed. The branch captures product specs, creates unverified canonical identities, uses verified identity matching to create held association rewards/reserves, and has an audited fail-closed identity review endpoint. A raw referral code is not treated as verified and its 40% remains reserved. Live D1 semantics, refunds/reversals, payout, secure admin binding configuration and legal gates remain unresolved; no live migration, production deployment or merge.


## Permanent financial isolation principle (2026-10-20)

Owner-approved core constraint: each commerce scheme (direct sale, referral/affiliate, agency, Merchant Association and future approved systems) must have its own ledger, rate version, eligibility, reserves, reversal, reconciliation and settlement lifecycle. No implicit commission stacking, duplicate accrual, cross-scheme balance use or silent rate changes. Scheme combinations require explicit owner-approved rules; rates/configuration changes require personal owner authorization, effective-dated versions and immutable historical snapshots. Accounting, first-level audit, second-level audit and project administration remain distinct roles. Role-based financial transparency, legal/privacy checks, pre-release tests and post-release monitoring are mandatory. Ambiguity fails closed into a named reserve.

This principle is documented as a permanent requirement; it is not yet fully enforced by the application. No production deployment, migration or merge was performed by this documentation update.
