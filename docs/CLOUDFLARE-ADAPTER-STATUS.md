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
