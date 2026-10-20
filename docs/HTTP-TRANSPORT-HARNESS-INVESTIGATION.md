# HTTP server-function harness investigation

**Checkpoint:** 2026-10-20 18:44 UTC  
**Branch:** `fix/fulfillment-allocation-atomicity`  
**PR:** [#15](https://github.com/ismaileltahawy2/SWENETR/pull/15) — draft, unmerged  
**Disposition:** Investigation only; HTTP/session release gate remains OPEN.

## Confirmed from the repository

- `src/server.ts` delegates requests to TanStack Start's generated `@tanstack/react-start/server-entry`; this is the production request entry to exercise.
- `vite.config.ts` configures the Cloudflare build with `SWENETR_CLOUDFLARE=1`, the Cloudflare Vite plugin, and the `wrangler.cloudflare.jsonc` config. The SSR bundle is intended to run as a Worker and leaves `cloudflare:workers` as a runtime-provided module.
- `src/lib/bindings.server.ts` reads the runtime `env` from `cloudflare:workers`; server functions need a correctly bound Worker runtime for D1 access.
- The current local D1 test Worker uses the test-only Wrangler config and directly exercises commerce services/database invariants. It does not mount the generated TanStack Start request entry or invoke the generated server-function transport.
- The project uses TanStack Start `@tanstack/react-start` and Vite 8; the package scripts currently include build, typecheck, and Bun tests, but no browser automation dependency or dedicated server-function HTTP integration script.
- The latest PR head is `8db2dd50ece611f3a1999c1bccc0a97f187c88b7`. The workflow-run lookup and combined commit status returned no runs/checks for this exact head. This is **not evidence of a pass or failure**; verification is missing.

## Why no guessed endpoint was added

A test that guesses TanStack Start's generated server-function URL or payload format could pass while never reaching the intended handler. Likewise, calling exported service helpers would bypass request parsing, session-cookie handling, and authorization transport. The harness must derive its request protocol from the installed TanStack Start version/build output and prove that a real request reaches a known server function.

## Safe implementation plan

1. Build the Worker bundle using the existing Cloudflare Vite configuration in CI/local disposable environment.
2. Inspect the generated server entry and generated server-function manifest/transport from that exact build to identify the supported request shape; do not hardcode a guessed endpoint.
3. Mount that built entry in a test-only Wrangler Worker with only the dummy local D1 binding from `wrangler.test.jsonc`. Add a fail-closed guard to reject remote execution and production config.
4. Seed disposable merchant/customer/session/order fixtures and issue HTTP requests through the discovered real transport. Assert response plus persisted D1 state for missing/expired session, customer role, cross-merchant order, own order, logout/replay, checkout stock race, and cancellation/fulfillment race.
5. Run full CI on the exact code commit and record the run URL/SHA. If the generated transport cannot be safely invoked by the current harness, report that blocker rather than substituting direct service tests.

## Release boundaries

- Keep PR #15 draft and unmerged until the HTTP/session gate and remaining commerce acceptance checks pass.
- Do not use `wrangler.cloudflare.jsonc` or any preview/production binding for tests; use only the test config and explicit local execution.
- No production migration, deployment, payout, reserve release, secrets/DNS changes, or `main` changes are authorized by this investigation.
