# SWENETR — Cloudflare Staging Branch Status

**Branch:** `hosting/cloudflare-staging-prep`  
**Base:** `main`  
**Status:** Preparation and compatibility research — not deployed  
**Production safety:** No production host, database, secrets, or traffic changed.

## Why this branch exists
The deployed Higgsfield site currently returns HTTP 401 to anonymous requests, including static assets. The source repository's CI has passed its source checks, so this branch prepares a separate Cloudflare Workers + D1 staging path without disturbing the current deployment.

## Verified source facts
- App framework: TanStack Start with Vite.
- The current custom SSR entry is `src/server.ts`; `vite.config.ts` sets `tanstackStart({ server: { entry: "server" } })`.
- The current build expects `dist/server/server.js` and includes custom SSR bundling, error normalization, and security headers.
- `vite.config.ts` contains Higgsfield-specific build/preview assumptions and design-inspector plugins.
- `wrangler.jsonc` explicitly says it is a local build/development config for Higgsfield and uses placeholder names/IDs.
- `app.manifest.json` declares D1, but the live Higgsfield D1 binding is platform-injected.
- The existing hosting setup has shared preview/production D1 data; no migration or test write may touch it.
- The repo has SQL schema migrations, not a production database export/backup.
- `package.json` and `bun.lock` do not yet include `@cloudflare/vite-plugin` or `wrangler` as a direct dev dependency.

## Official Cloudflare compatibility research
The official Cloudflare TanStack Start guide, updated 2026-10-13, recommends installing `@cloudflare/vite-plugin` and `wrangler`, placing `cloudflare({ viteEnvironment: { name: "ssr" } })` before `tanstackStart()`, and configuring a Worker with `nodejs_compat`. Source: https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/

**Important compatibility issue:** the repository currently has a custom TanStack server entry and platform-specific SSR bundling/security wrappers. Cloudflare's basic example uses the framework default entry, so we must preserve or deliberately port the custom entry behavior (especially security headers and error handling) rather than blindly replacing the existing configuration.

## Work gates
1. **Dedicated adapter/config:** Implement Cloudflare-specific Vite/Wrangler setup on this branch only. Keep the existing Higgsfield build path intact.
2. **Preserve server behavior:** Confirm custom SSR entry, security headers, error capture, and D1 access work under the Cloudflare plugin before any deployment.
3. **Dependency lock:** Add `@cloudflare/vite-plugin` and `wrangler` only with the repository package manager and update `package.json` and `bun.lock` together; never hand-edit the lockfile.
4. **Isolated D1:** Create a new staging database in the destination account only after the adapter build is verified. Use a distinct database name and ID. Never reuse Higgsfield's binding or production data.
5. **Secrets:** Configure only the minimum staging secrets via the provider's secret store. Never commit credentials or secret values.
6. **CI and preview:** Run UI contract, typecheck, automated tests, production build, and a Cloudflare local preview; then verify anonymous pages and assets, authentication, product CRUD, order/cancel, and mobile layout against staging.
7. **Data migration:** Not authorized yet. First obtain an explicit production backup/export, review schema compatibility, preserve IDs, compare row counts/checksums, and document rollback.
8. **Launch:** No DNS/domain switch and no production replacement until all acceptance tests and rollback checks pass.

## Hosting and dashboard status
- Current Higgsfield site: marked deployed by its control panel, but anonymous access was previously observed returning HTTP 401. The access issue is not considered fixed.
- Cloudflare account access: **verified on 2026-10-19**. The user reached the Workers & Pages dashboard and the “Set up your application” form, and selected the GitHub repository `ismaileltahawy2/SWENETR`.
- The generic Cloudflare form displayed `bun run build` as an optional build command and `npx wrangler deploy` as a default deploy command. **No deploy was started.** These defaults do not prove that this repository's Cloudflare adapter is ready.
- No Cloudflare Worker or D1 database has been created for SWENETR through this workflow. No secrets, production data, DNS, or traffic have been changed.
- The repository is private. The last reported successful source CI run was run ID `39173667691` (commit `8d54a85a6535bf486bbe6daedcfb5ca7aa1f822b`); this validates the existing source checks/build only, not Cloudflare deployment compatibility.

## Implementation checkpoint (2026-10-19)
- Confirmed current official guide: https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/
- Confirmed the current repository has a custom server entry (`src/server.ts`) and security/error handling that must be preserved.
- The GitHub file-editing connector can edit repository files but cannot run Bun to generate a trustworthy lockfile or execute a Cloudflare build/preview. Therefore, do not hand-edit `bun.lock` or make an unverified adapter change just to make the dashboard Deploy button usable.
- Next implementation step: use a build-capable checkout to add dependencies with Bun, implement a dedicated Cloudflare Vite path, update the lockfile through Bun, and run checks plus local Cloudflare preview. Only then proceed to an isolated staging Worker/D1.

## Security hardening checkpoint — 2026-10-19

- Updated `src/lib/api/commerce.functions.ts` on this branch only (commit: https://github.com/ismaileltahawy2/SWENETR/commit/51743010742538254416378ae459afdafbe8aa12).
- `placeOrder` now applies a privacy-preserving IP-keyed limit of 20 requests per 15-minute window before product lookup/order creation.
- `submitPublicMessage` now applies a privacy-preserving IP-keyed limit of 5 requests per 15-minute window before storing contact/suggestion messages.
- Both endpoints reuse the existing `rate_limits` table and hashed keys; raw IP addresses are not stored as rate-limit keys.
- **Verification pending:** this source edit has not yet been confirmed by a new CI run or D1-backed runtime test. Do not claim the rate limits are fully validated until CI and isolated staging tests complete.
- No database was provisioned or changed; no Worker was deployed; no production host, secrets, DNS, or customer data were touched.

## Automated security-contract checks — 2026-10-19

- Added source-level regression contracts to `scripts/check-adaptation.mjs` (commit: https://github.com/ismaileltahawy2/SWENETR/commit/9b773166af3bd178facc22c9758c59ca7c7f343b).
- The check now inspects the actual server-function source for: order rate limiting, stock-guarded order creation, public-message rate limiting, merchant ownership on product deletion, permitted order-state transitions, and stock restoration on cancellation.
- These are static source-contract checks, **not** D1-backed integration tests. They cannot prove concurrent transaction behavior, schema compatibility, live edge-IP headers, or deployed endpoint behavior.
- CI status for the latest source change is pending confirmation; do not label the added checks as passed until a run reports success.
- No Worker/D1 was created, no migration was applied to any database, and no production environment was modified.

## References
- Official guide: https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/
- Vite environments: https://developers.cloudflare.com/workers/vite-plugin/reference/vite-environments/
- Hosting assessment: [SAFE-HOSTING-NEXT-STEP.md](SAFE-HOSTING-NEXT-STEP.md)
- Comprehensive audit: [COMPREHENSIVE-AUDIT-2026-10-18.md](COMPREHENSIVE-AUDIT-2026-10-18.md)
