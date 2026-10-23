# SWENETR — Real Worker/D1 Integration Test Plan

**Status:** SPECIFIED / NOT IMPLEMENTED  
**Branch:** `fix/commission-order-ledger-consistency`  
**Scope:** Test-only. No production migration, deployment, payout, or shared/preview database access is authorized by this document.

## Purpose

The current Bun tests use `bun:sqlite` and reproduce selected SQL statements. They are useful unit/regression tests, but they do not execute the real TanStack Start server-function transport, Cloudflare Worker runtime, or D1 batch implementation. This plan defines the evidence required before the commerce ledger change can be called integration-tested.

## Isolation and fail-closed requirements

1. Use Cloudflare's Workers Vitest integration and a test-only config pointing to `wrangler.d1-test.jsonc`.
2. Keep the D1 database ID as the local-only all-zero placeholder. Never configure a real remote or preview ID in test files.
3. Test startup must assert the expected test config/database name and reject remote/preview flags. CI must run without credentials capable of mutating production D1.
4. Apply migrations only to the isolated local Miniflare D1 binding. Seed disposable, clearly named test users/products/orders; never use real customer data.
5. Do not add the test D1 binding to `app.manifest.json` or platform preview/production configuration.
6. If isolation cannot be proven, abort the test rather than falling back to a shared database.

## Required integration cases

### A. Actual request/transport path
- Start the Worker using `src/server.ts` and call its `fetch` entry point with HTTP requests using the TanStack Start server-function RPC protocol.
- Verify that requests reach the exported server functions rather than testing a copied SQL implementation.
- Verify the expected `cf-connecting-ip` header behavior; missing IP must fail closed for rate-limited public/auth/order actions.
- Verify session cookies are set and forwarded correctly; unauthenticated and non-merchant requests cannot change an order.
- Verify a merchant cannot mutate another merchant's product/order.

### B. Order placement and stock
- Seed one active product with stock 1 and one authorized merchant.
- Submit two competing order requests for the final unit through the real request path.
- Assert at most one order is created, stock never becomes negative, and a rejected request leaves no orphan order/event.
- Verify inactive, deleted, ownerless, or invalid-price products cannot be ordered.

### C. Cancellation
- Place an order through the real handler, then cancel as its owning merchant.
- Assert order status is cancelled, stock is restored exactly once, and one cancellation event is written.
- Retry cancellation and assert no additional stock restoration or event.
- Race cancellation against fulfillment; only one valid terminal transition may commit.

### D. Fulfillment and commission ledger
- Place and accept an order through the real handlers, then fulfill it.
- Assert the order transitions once and exactly one allocation/idempotency key exists.
- Assert gross amount, 1% commission, 50/40/10 shares, currency, reserves, and event rows reconcile in integer minor units.
- Retry fulfillment and race two fulfillment requests; no duplicate allocation, event, reward, or reserve may be created.
- Inject a deterministic SQL/batch failure after an earlier write and prove that order state, allocation, reserves, rewards, and events all roll back together.
- Assert zero-row conditional writes trigger the sentinel rollback and cannot leave an orphan allocation.

### E. Association eligibility and pool conservation
- Test seller exclusion, deduplicated merchants, verified canonical product identity, active membership, active/non-deleted matching listing, and positive reward amounts.
- Change membership/listing/identity eligibility between candidate discovery and the reward write. The ineligible reward must not be inserted.
- Assert the reserve equals the Association pool minus the sum of actually inserted rewards, including races and fractional-minor-unit remainder.
- Assert no reward can be paid or released by this integration suite; payout is out of scope.

## CI and evidence gate

- Pin compatible `vitest` and `@cloudflare/vitest-plugin` versions and regenerate `bun.lock` with Bun; do not hand-edit lockfile entries.
- Add the integration suite as a separate CircleCI step after the existing unit tests and local migration smoke test.
- CI evidence must show dependency installation with frozen lockfile, integration tests passing, typecheck/build passing, and the exact commit SHA tested.
- Record the CI run URL and any known limitation in `docs/EXECUTION-REGISTER.md`.
- Keep PR #21 draft until this suite actually runs and its assertions pass. A green existing `verify` job is not proof that these integration cases ran.

## Implementation notes

- The server functions are declared with `createServerFn` in `src/lib/api/commerce.functions.ts`; `src/server.ts` delegates to TanStack Start's server entry, and `src/lib/bindings.server.ts` reads Cloudflare's `env` binding.
- The test must exercise the real server-function RPC protocol. Calling an exported server-function object as if it were a plain HTTP handler is not sufficient.
- Cloudflare references:
  - https://developers.cloudflare.com/workers/testing/vitest-integration/write-your-first-test/
  - https://developers.cloudflare.com/workers/testing/vitest-integration/test-apis/
