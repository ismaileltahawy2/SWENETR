# SWENETR — Safe Hosting Next-Step Assessment
**Date:** 2026-10-18  
**Purpose:** Prepare a safe alternative deployment path after repeated public 401s on the current Higgsfield standalone website. This is a migration assessment, not authorization to replace the live host or alter production data.

## Finding
The current standalone Higgsfield website reports deployed status, but anonymous HTTP requests to HTML routes, robots.txt and a static SVG return HTTP 401 with {"error":"unauthenticated"}. The app source build, UI contract, TypeScript checks and automated tests pass. A follow-up was added to upstream issue https://github.com/higgsfield-ai/cli/issues/63 (comment 6254918568). The available management tools expose no public-access/visibility toggle. Do not repeatedly redeploy or add product authentication to work around a response that occurs before app routes/assets.

## Best-fit candidate to assess: Cloudflare Workers + D1
Why it fits technically:
- The application is TanStack Start with SSR/server functions and already targets a Cloudflare Worker runtime through cloudflare:workers bindings.
- Cloudflare publishes an official TanStack Start deployment guide: https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/
- Cloudflare's D1 FAQ says the Workers Free plan includes D1 for prototyping and experimentation: https://developers.cloudflare.com/d1/reference/faq/
- Published Workers Free limits include 100,000 requests/day; D1 Free limits include 10 databases and 500 MB per database, plus daily row read/write limits and 7-day Time Travel. These limits may affect reliability at scale; recheck the official limits before launch: https://developers.cloudflare.com/workers/platform/limits/ and https://developers.cloudflare.com/d1/platform/limits/

## Why we must not deploy directly from the current config
- The current wrangler.jsonc comments describe it as a Higgsfield build/development config with placeholder resource identifiers; Higgsfield generates its own authoritative deploy config.
- app.manifest.json declares a D1 database, but the production D1 binding/identifier is injected by the platform. A standalone Cloudflare account will need its own D1 database and binding.
- Current wrangler notes explicitly say Higgsfield preview and production share one D1 database. Never run migrations or test writes against that database.
- Production data was not exported or migrated to GitHub. SQL files in the repository are schema migrations, not a database backup.
- The app currently uses a custom Vite/Nitro/Worker build arrangement and cloudflare:workers bindings. Cloudflare's current official guide uses @cloudflare/vite-plugin; this needs a dedicated branch and build verification rather than a blind edit to main.

## Safe execution gates
1. **Preserve current production:** keep the existing Higgsfield URL and database unchanged while the upstream access issue is open.
2. **Create a separate preview database:** only in the destination account, apply migrations to an empty test D1 database, and seed non-production test records.
3. **Prepare a migration branch:** adjust the Worker/Vite adapter and Wrangler configuration for the target host without changing main or the existing deployment.
4. **Run CI and local/remote preview tests:** UI contract, TypeScript, all automated tests, production build, public HTTP routes/assets, register/login/logout, product CRUD and order/cancel flow.
5. **Data migration:** only after an explicit backup/export and schema compatibility review. Preserve user/order IDs where needed, verify row counts/checksums, and keep rollback copy. Never use live data for test transactions.
6. **Launch decision:** switch traffic only after anonymous access returns successful responses, auth/session and database operations pass, and rollback is proven. Custom domain remains a later step.

## Current state
- Current Higgsfield site: deployed according to control-plane status, but anonymous access is blocked by the 401.
- GitHub source: private repository; latest successful CI run 39164325783 passed install, UI contract, typecheck, 11 automated tests / 52 expectations, and production build.
- Alternative hosting: technically plausible, not yet provisioned or deployed; no Cloudflare credentials or destination database have been configured through this workflow.
- No production data has been changed; no community gallery publishing has occurred.

## Fresh production access verification — 2026-10-19

- A live anonymous browser check of https://swenetr-trade.higgsfield.app/ completed on 2026-10-19.
- The browser was redirected to Higgsfield's sign-in page at https://higgsfield.ai/auth/sign-in?redirect_url=... rather than rendering SWENETR's public storefront.
- This independently confirms that the public-access blocker remains open. It does not identify the precise control-plane setting causing the redirect, and it does not prove whether authenticated owner access works.
- No credentials were entered and no settings or production data were changed.

## Decision
Prepare a Cloudflare Workers/D1 migration branch only after destination-account access and isolated database are available. Until then, keep the current production host and the GitHub source as separate, non-destructive states. No claim that the 401 is fixed.
