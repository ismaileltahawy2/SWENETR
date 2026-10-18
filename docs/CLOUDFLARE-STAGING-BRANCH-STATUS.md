# SWENETR — Cloudflare Staging Branch Status

**Branch:** `hosting/cloudflare-staging-prep`  
**Base:** `main`  
**Status:** Preparation only — not deployed  
**Production safety:** No production host, database, secrets, or traffic changed.

## Why this branch exists
The deployed Higgsfield site currently returns HTTP 401 to anonymous requests, including static assets. The source repository's latest known CI run passed, so this branch prepares a separate Cloudflare Workers + D1 staging path without disturbing the current deployment.

## Verified source facts
- App framework: TanStack Start with Vite.
- The current SSR entry is `src/server.ts`; build output is expected at `dist/server/server.js`.
- `vite.config.ts` contains Higgsfield-specific comments and SSR bundling rules for the Worker runtime.
- `wrangler.jsonc` explicitly says it is a local build/development config for Higgsfield and uses placeholder names/IDs.
- `app.manifest.json` declares D1, but the live Higgsfield D1 binding is platform-injected.
- The existing hosting setup has shared preview/production D1 data; no migration or test write may touch it.
- The repo has SQL schema migrations, not a production database export/backup.

## Work gates
1. **Adapter research:** Compare this repository's actual Vite/TanStack Start setup against the current official Cloudflare TanStack Start deployment guide before editing dependencies/configuration.
2. **Dedicated build configuration:** Add Cloudflare-specific Vite/Wrangler setup on this branch only. Keep the existing Higgsfield build path intact unless a verified compatibility reason requires a separate config.
3. **Dependency lock:** Update `package.json` and `bun.lock` together using the repository's package manager; do not hand-edit the lockfile.
4. **Isolated D1:** Create a new staging database in the destination account only after account access is verified. Use a distinct database name and ID. Never reuse Higgsfield's binding or production data.
5. **Secrets:** Configure only the minimum staging secrets via the provider's secret store. Never commit credentials or secret values.
6. **CI and preview:** Run UI contract, typecheck, automated tests, and production build; then verify anonymous pages and assets, authentication, product CRUD, order/cancel, and mobile layout against staging.
7. **Data migration:** Not authorized yet. First obtain an explicit production backup/export, review schema compatibility, preserve IDs, compare row counts/checksums, and document rollback.
8. **Launch:** No DNS/domain switch and no production replacement until all acceptance tests and rollback checks pass.

## Current blocker
The TinyFish browser profile was saved, but a browser verification against `https://dash.cloudflare.com/` redirected to Cloudflare's sign-in page. Destination-account access is therefore **not verified**. Do not provision resources or claim deployment is possible until access works.

## Next implementation task
Research and implement a non-breaking Cloudflare-specific adapter/configuration on this branch, with no production secrets, no destination resource IDs, and no deployment. Validate through CI before requesting destination-account access again.

## References
- Official guide: https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/
- Current hosting assessment: [SAFE-HOSTING-NEXT-STEP.md](SAFE-HOSTING-NEXT-STEP.md)
- Comprehensive audit: [COMPREHENSIVE-AUDIT-2026-10-18.md](COMPREHENSIVE-AUDIT-2026-10-18.md)
