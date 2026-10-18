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
- GitHub Actions checks the adapter branch with a frozen lockfile install and builds the Cloudflare Worker bundle. Other branches continue to use the existing production build.

## Verification evidence
- Isolated local adapter build: passed.
- Isolated workerd preview: `/`, `/login`, `/about`, `/contact`, `/suggestions`, `/policies`, `/robots.txt`, and `/brand/swenetr-wordmark.svg` returned HTTP 200.
- Existing test suite: 11 tests passed, 0 failed, 55 expectations.
- The first adapter CI run passed all steps, including Cloudflare build, before lockfile cleanup: run 39178202792.
- After committing Bun-generated lockfile entries and removing the temporary dependency-install step, frozen install, UI contract, typecheck, tests, and Cloudflare build all passed: run 39178594824.
- The same clean-lockfile workflow passed again on the documentation-updated PR head: run 39178640853.

## Not yet verified / safety gates
- No Cloudflare Worker has been deployed.
- No D1 database has been created, seeded, or migrated.
- No secrets, DNS, domain, or live production records have been changed.
- Public HTTP/auth behavior on an actual Cloudflare staging Worker remains unverified.
- Before staging: confirm the clean frozen-lockfile CI run; test the built Worker in workerd from the exact GitHub commit; provision a separate empty test D1 database only if needed; test public routes, register/login/logout, product CRUD, and order/cancel flows using synthetic data.
- Do not import Higgsfield production data until an explicit export/backup and schema review is complete.

## Current conclusion
The adapter is buildable and the local workerd preview serves the public pages correctly. This is not evidence that the Higgsfield `401 Unauthorized` has been fixed, nor is it a production launch approval. The PR remains draft and unmerged.