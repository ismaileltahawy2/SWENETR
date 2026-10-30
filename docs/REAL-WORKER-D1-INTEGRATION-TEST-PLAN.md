# SWENETR — Real Worker/D1 Integration Test Plan

**Status:** IMPLEMENTED / CI VERIFIED for the local built-Worker RPC cases listed below; remote/production behavior is not verified.  
**Branch:** `fix/commission-reserve-terminal-states`  
**Scope:** Test-only. No production migration, deployment, payout, or shared/preview database access is authorized by this document.

## Purpose

The Bun tests remain useful unit/regression tests. They are now supplemented by `scripts/test-http-rpc-security.mjs`, which builds and invokes the actual TanStack Start server-function RPC transport through a local Wrangler Worker backed by a disposable local D1 database. The suite verifies persisted state, not just copied SQL or handler calls.

## Isolation and fail-closed requirements

1. Use the built Worker entry `dist/server/index.js` through Wrangler local mode with `wrangler.http-rpc-test.jsonc`; derive server-function IDs from the exact build and verify matching client references.
2. Keep the dedicated HTTP test D1 ID as the dummy value `00000000-0000-0000-0000-000000000001`; every Wrangler D1 command must use `--local` and a temporary persistence directory. Never configure a real remote or preview ID in test files.
3. Test startup must assert the expected test config/database name and reject remote/preview flags. CI must run without credentials capable of mutating production D1.
4. Apply migrations only to the isolated local D1 emulator. Seed disposable, clearly named test users/products/orders; never use real customer data.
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
- For new-policy orders, assert the saved 2.50% total commission, 1.25% buyer and seller contributions, buyer payable total, seller net estimate, and internal 50/20/20/10 allocation reconcile in integer minor units.
- Keep legacy fixtures without a policy snapshot on their historical 1.00% rate path; they must not be silently repriced.
- Auction policy is 10.00% total (5% buyer / 5% seller, 100% project allocation), but no auction lifecycle is claimed until its separate transaction and ledger path is implemented.
- Retry fulfillment and race two fulfillment requests; no duplicate allocation, event, reward, or reserve may be created.
- Inject a deterministic SQL/batch failure after an earlier write and prove that order state, allocation, reserves, rewards, and events all roll back together.
- Assert zero-row conditional writes trigger the sentinel rollback and cannot leave an orphan allocation.

### E. Association eligibility and pool conservation
- Test seller exclusion, deduplicated merchants, verified canonical product identity, active membership, active/non-deleted matching listing, and positive reward amounts.
- Change membership/listing/identity eligibility between candidate discovery and the reward write. The ineligible reward must not be inserted.
- Assert the reserve equals the Association pool minus the sum of actually inserted rewards, including races and fractional-minor-unit remainder.
- Assert no reward can be paid or released by this integration suite; payout is out of scope.

## Next sequential checkpoint — stockout referral lifecycle

**Status:** Database migration tests and source-contract tests exist; the full stockout referral lifecycle through the built Worker RPC is still **not verified**. Do not infer end-to-end coverage from migration-only tests or from the general order/commission RPC suite.

Add this as the next isolated local Worker/D1 integration slice, reusing the existing temporary D1 harness and dynamically derived RPC IDs. Do not use preview/production databases, deploy, release reserves, or pay rewards.

1. **Eligibility setup:** Seed verified canonical identity, an origin merchant with an active origin listing at stock zero, a distinct receiving merchant with an active matching listing and positive stock, and three persisted fulfilled orders belonging to the origin merchant for the exact canonical product. Confirm the setup is local-only.
2. **Fail-closed cases:** Through actual RPC requests, reject fewer than three fulfilled sales, sales by another merchant, a different canonical identity, unverified identity, invalid/out-of-stock receiver, self-routing, and attempt number four. Verify no route or notification rows persist after rejection.
3. **Route creation and idempotency:** Create a valid route and verify the route state plus both durable notifications. Replay the same idempotency key and confirm no duplicate route or notifications; reuse the key with different payload and confirm rejection.
4. **Routed checkout binding:** Place an order using the route. Verify the persisted order ID, creation event, idempotency key, receiving product/merchant, canonical identity, and immutable route-intent row all agree. Replay the same request and ensure stock is not reserved twice; mismatch the route or payload and ensure it fails closed.
5. **Fulfillment evidence:** Accept then fulfill the routed order. Verify exactly one matching commission allocation and append-only fulfillment-evidence row. Retry fulfillment and race duplicate transitions; no duplicate allocation, event, reward, or evidence may appear. A failed evidence insert must roll back the fulfillment transition and all related ledger writes.
6. **Durable outcomes:** Verify the third route hides/pauses the origin listing without erasing earlier valid route options, and confirm notifications remain linked to the intended route recipients. Do not claim this case complete until the test reads persisted local D1 state after the real RPC calls.

**Evidence gate:** Record the exact commit SHA and passing CircleCI job for the new route-lifecycle RPC cases. Until then, describe route creation eligibility as covered by migration/source tests, but the end-to-end route-to-fulfillment lifecycle as pending.

## CI and evidence gate

- Install dependencies with `bun install --frozen-lockfile`; the current HTTP harness does not add a separate Vitest dependency.
- CircleCI runs `check:server-transport` and `test:http-rpc-security` after the Cloudflare Worker bundle build on the configured ledger/Cloudflare branches.
- CI evidence must show dependency installation with frozen lockfile, integration tests passing, typecheck/build passing, and the exact commit SHA tested.
- Record the CI run URL and any known limitation in `docs/EXECUTION-REGISTER.md`.
- Keep PR #21 draft until the same integration code and passing checks are present on that PR's exact head. A green check on this separate branch is not evidence that PR #21 contains the suite.

## Implementation notes

- The server functions are declared with `createServerFn` in `src/lib/api/commerce.functions.ts`; `src/server.ts` delegates to TanStack Start's server entry, and `src/lib/bindings.server.ts` reads Cloudflare's `env` binding.
- The test exercises the real server-function RPC protocol through the built Worker and dynamically derives the RPC IDs for `registerAccount`, `loginAccount`, `logoutAccount`, `placeOrder`, and `updateOrderStatus`. Calling an exported server-function object as if it were a plain HTTP handler is not sufficient.
## Verified implementation checkpoint — 2026-10-26

**Code commit:** [`6130532`](https://github.com/ismaileltahawy2/SWENETR/commit/613053271213445be503d2a1e774705035ca5341)  
**CircleCI:** [successful verify run](https://app.circleci.com/workflow/28cace72-2783-4519-910b-53c4ad4450e3/job/fe005d6d-e4a1-4010-a8bc-9911ecaeaccc)

The passing suite exercises these cases through actual HTTP/RPC requests to the built Worker, using disposable local D1 only:

- Generated IDs for registration, login, logout, checkout, and order-status RPCs are derived from the server bundle and matched against client references.
- Registration/login issue cookies matching persisted sessions; injected initial-session failure rolls account creation back. Logout deletes the session, expires the cookie, and rejects stale-cookie replay.
- Empty `cf-connecting-ip`, missing session, expired session, customer role, cross-merchant access, cross-origin Origin, and absent Origin/Referer fail closed.
- Paused, soft-deleted, ownerless, and zero-price products cannot be ordered.
- Two simultaneous checkout requests for the final unit produce exactly one order/event; retry with the same idempotency key does not reserve stock again.
- An injected order INSERT failure leaves stock/order/event unchanged.
- Merchant acceptance, cancellation/stock restoration, fulfillment, idempotent retries, and cancellation-versus-fulfillment race preserve a single valid terminal outcome.
- An injected commission-component accrual failure rolls back the allocation, order transition, component accruals, reserves, and audit events.
- Eligible Association rewards enforce verified canonical identity, active membership/listing, seller exclusion, and one reward per merchant despite duplicate listings. The fractional minor-unit remainder goes to Budget Surplus while TAHAWY shares remain in their own ledger.
- A membership suspension injected between candidate discovery and reward insertion causes fulfillment to fail closed and roll back without an incomplete Association ledger.

**Boundaries:** This is local Worker/D1 integration evidence, not remote Cloudflare D1 verification, production acceptance, payout authorization, or permission to deploy. No production/preview database is used.

## Commission policy Worker RPC verification — 2026-10-30

**Exact code commit:** `46d7dc4f2d48fd854b16b50f92ff908a2b3985af`  
**CircleCI:** [successful verify run](https://app.circleci.com/workflow/0462a9f4-f51f-40ec-ac16-14ee24153708/job/6b8e5f94-b270-42b6-8cfc-ccc5e34da838)

The branch was added to the CircleCI Worker/RPC verification set. The passing job built the Cloudflare Worker and ran the actual Worker RPC suite against an isolated local D1 emulator. The routed checkout case now verifies:

- The new order stores the 2.50% policy version and 250-basis-point rate.
- On the 1,000-minor-unit fixture, total commission is 25; buyer contribution is 13, seller contribution is 12, buyer payable total is 1,013, and seller net estimate is 988. The one-minor-unit rounding remainder is assigned to the buyer.
- The resulting 25-minor-unit commission is allocated 13 project / 5 referral tree / 5 transaction referral / 2 Association, conserving the total.
- The routed checkout retry preserves one order, one route intent, and one stock reservation; fulfillment writes one allocation and one route evidence row.
- Directly inserted legacy fixtures without a policy snapshot continue to exercise the legacy 1.00% path; they are not silently converted.

This is evidence for the listed cases through the built Worker RPC and disposable **local D1 only**. It is not remote/preview/production D1 verification, payment collection, payout, or settlement acceptance.
