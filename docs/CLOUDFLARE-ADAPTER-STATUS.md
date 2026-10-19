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

- **D1 schema blocker:** `app.manifest.json` opts into D1, but `migrations/0001_init.sql` is currently comments only. The commerce server functions query/write `users`, `sessions`, `rate_limits`, `products`, `orders`, `order_events`, and `public_messages`. A clean test D1 would not support these flows until a reviewed migration creates the required schema.
- **Stale adaptation-check concern:** `check:adapted` points to `scripts/check-adaptation.mjs`, but CI does not run it. Its checks expect a `LandingPage` in `src/routes/index.tsx`, while the current route exports the commerce home page directly. Reconcile or retire this script before adding it to CI.
- The successful CI run validates builds and current automated checks only. It does not prove D1-backed authentication, product/order flows, inventory restoration, or actual public Cloudflare staging behavior.
- These findings were recorded without changing the application code, provisioning infrastructure, or touching production data. Deployment remains blocked until the issue's gates are addressed and tested.


- **Follow-up fix and verification:** `migrations/0001_init.sql` now defines the seven tables used by the commerce server functions, plus indexes and basic constraints. Added `tests/schema.test.ts` to exercise schema creation, core registration/session/product queries, order creation, inventory restoration-once behavior, and basic account constraints against an isolated in-memory SQLite database.
- CI run **39179450859 completed successfully** on the migration/test commit: frozen install, UI contract, typecheck, automated tests (including the new schema tests), Cloudflare Worker build, and existing production build all passed. Run: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39179450859
- This is local/in-memory schema verification, **not** a migration applied to Cloudflare D1 and **not** an end-to-end test of the actual server functions. An isolated D1 smoke test remains required before staging approval.


- **Template-remnant audit finding:** `src/routes/app.tsx` still serves `CustomTemplate` at `/app`; `src/layouts/custom.tsx` includes generic workspace activity/copy, and `src/landing-content.ts` is explicitly marked template demo content. Determine whether `/app` is platform-preview-only or obsolete before launch; preserve any platform-required preview behavior while preventing generic demo content from being exposed as SWENETR's actual product. See audit issue https://github.com/ismaileltahawy2/SWENETR/issues/3.


- **Source-parity gate:** `README.md` explicitly states that the full application source migration from the current Higgsfield project is not yet complete. Therefore the GitHub repo must not be treated as a complete deployable replacement until source, approved feature requirements, configuration, and platform bindings are compared and reconciled.
- **Abuse-control gate:** login/registration use rate limiting, but the inspected `placeOrder` and `submitPublicMessage` handlers do not visibly rate-limit public requests; review and test abuse controls before opening public traffic.
