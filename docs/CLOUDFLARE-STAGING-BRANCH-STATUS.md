# SWENETR — Cloudflare Staging Branch Status

**Branch:** `hosting/cloudflare-staging-prep`  
**Base:** `main`  
**Status:** Preparation and compatibility research — not deployed  
**Production safety:** No production host, database, secrets, or traffic changed.

## Why this branch exists
The deployed Higgsfield site currently returns HTTP 401 to anonymous requests, including static assets. The source repository's latest known CI run passed, so this branch prepares a separate Cloudflare Workers + D1 staging path without disturbing the current deployment.

## Verified source facts
- App framework: TanStack Start with Vite.
- The current custom SSR entry is `src/server.ts`; `vite.config.ts` sets `tanstackStart({ server: { entry: "server" } })`.
- The current build expects `dist/server/server.js` and includes custom SSR bundling, error normalization, and security headers.
- `vite.config.ts` contains Higgsfield-specific build/preview assumptions and design-inspector plugins.
- `wrangler.jsonc` explicitly says it is a local build/development config for Higgsfield and uses placeholder names/IDs.
- `app.manifest.json` declares D1, but the live Higgsfield D1 binding is platform-injected.
- The existing hosting setup has shared preview/production D1 data; no migration or test write may touch it.
- The repo has SQL schema migrations, not a production database export/backup.

## Official Cloudflare compatibility research
The current official Cloudflare TanStack Start guide (checked 2026-10-18) recommends installing `@cloudflare/vite-plugin` and `wrangler`, adding `cloudflare({ viteEnvironment: { name: "ssr" } })` to Vite, and using a Worker config with `nodejs_compat`. Sources:
- https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/
- https://developers.cloudflare.com/workers/vite-plugin/reference/vite-environments/

**Important compatibility issue:** the repository currently has a custom TanStack server entry and platform-specific SSR bundling/security wrappers. Cloudflare's basic example uses the framework default entry. We must preserve or deliberately port the custom entry behavior (especially security headers and error handling) rather than blindly replacing the existing configuration. A separate Cloudflare Vite config may be safer, but needs an actual build to verify.

## Work gates
1. **Dedicated adapter/config:** Implement Cloudflare-specific Vite/Wrangler setup on this branch only. Keep the existing Higgsfield build path intact.
2. **Preserve server behavior:** Confirm custom SSR entry, security headers, error capture, and D1 access work under the Cloudflare plugin before any deployment.
3. **Dependency lock:** Add `@cloudflare/vite-plugin` and `wrangler` only with the repository package manager and update `package.json` and `bun.lock` together; never hand-edit the lockfile.
4. **Isolated D1:** Create a new staging database in the destination account only after account access is verified. Use a distinct database name and ID. Never reuse Higgsfield's binding or production data.
5. **Secrets:** Configure only the minimum staging secrets via the provider's secret store. Never commit credentials or secret values.
6. **CI and preview:** Run UI contract, typecheck, automated tests, and production build; then verify anonymous pages and assets, authentication, product CRUD, order/cancel, and mobile layout against staging.
7. **Data migration:** Not authorized yet. First obtain an explicit production backup/export, review schema compatibility, preserve IDs, compare row counts/checksums, and document rollback.
8. **Launch:** No DNS/domain switch and no production replacement until all acceptance tests and rollback checks pass.

## Current blocker
The TinyFish browser profile was saved, but a browser verification against `https://dash.cloudflare.com/` redirected to Cloudflare's sign-in page. Destination-account access is therefore **not verified**. Do not provision resources or claim deployment is possible until access works.

## Current implementation checkpoint (2026-10-19)
- Re-read the current official Cloudflare TanStack Start guide: it requires `@cloudflare/vite-plugin` and `wrangler`, places the Cloudflare plugin before `tanstackStart()`, and enables `nodejs_compat`.
- Confirmed `@cloudflare/vite-plugin` is not currently present in `package.json` or `bun.lock`; `wrangler` is also not declared as a direct dev dependency. Therefore a safe code change must update both manifests and lockfile together.
- The current project has a custom TanStack Start server entry (`src/server.ts`) that applies security headers and normalizes SSR errors. The basic Cloudflare guide uses the framework's default entry, so blindly swapping config risks losing the custom wrapper.
- No application config, dependency manifest, lockfile, or production resource was changed in this checkpoint. This is intentional: the available GitHub contents API cannot run Bun to generate a valid lockfile or execute a build. Hand-editing the lockfile would be unsafe.

## Next implementation task
Use a build-capable branch checkout to add `@cloudflare/vite-plugin` and `wrangler`, update `bun.lock` using Bun itself, and implement a Cloudflare-specific build path that preserves `src/server.ts` behavior. Run UI contract, typecheck, tests, build, and a Cloudflare local preview before provisioning staging resources. Do not deploy until these checks pass.

## References
- Official guide: https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/
- Current hosting assessment: [SAFE-HOSTING-NEXT-STEP.md](SAFE-HOSTING-NEXT-STEP.md)
- Comprehensive audit: [COMPREHENSIVE-AUDIT-2026-10-18.md](COMPREHENSIVE-AUDIT-2026-10-18.md)


## Access-session follow-up (2026-10-19)
- A second TinyFish browser check against `https://dash.cloudflare.com/` still redirected to Cloudflare sign-in; the saved profile has no `cloudflare.com` sign-in recorded.
- The user reports the profile-setup/verification UI does not show a usable Verify control or respond, even after reopening the setup link in Chrome. Repeated attempts have been paused to avoid wasting time.
- No Cloudflare Tunnel was intentionally configured for this migration; a dashboard page titled “Create a Tunnel” was encountered, but no tunnel token or local installation command should be used for the current Workers/D1 migration path.
- Decision: continue only non-destructive repository preparation while access is blocked. Do not create Cloudflare resources, configure secrets, migrate data, or deploy until dashboard access can be verified and a separate staging database/rollback plan are ready.
- This checkpoint records an unresolved access blocker; it does not claim the sign-in or deployment issue is fixed.

## CI branch validation enablement (2026-10-19)
- Updated `.github/workflows/verify.yml` on `hosting/cloudflare-staging-prep` so the existing UI contract, typecheck, tests, and production-build workflow also triggers on pushes to this staging branch. The `main` trigger remains intact.
- Commit: `8d54a85a6535bf486bbe6daedcfb5ca7aa1f822b`.
- The commit's combined status endpoint currently reports no status checks yet. Treat CI as **pending/unverified** until a run appears and its result is inspected. This only enables validation; it does not add Cloudflare dependencies, build a Cloudflare bundle, or deploy anything.
