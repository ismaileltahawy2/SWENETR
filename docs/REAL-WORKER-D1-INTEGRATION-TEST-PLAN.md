# SWENETR — Real Worker/D1 Integration Test Plan

**Status:** IMPLEMENTED / CI VERIFIED for the local built-Worker RPC cases listed below; remote/production behavior is not verified.  
**Branch:** `fix/referral-settlement-calendar-timestamp-20261029`  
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
- Assert gross amount, **2.5% commission of gross sale value**, and **50/20/20/10** project / referral-tree / transaction-referral / Association components, with currency, reserves, and event rows reconciling in integer minor units.
- Retry fulfillment and race two fulfillment requests; no duplicate allocation, event, reward, or reserve may be created.
- Inject a deterministic SQL/batch failure after an earlier write and prove that order state, allocation, reserves, rewards, and events all roll back together.
- Assert zero-row conditional writes trigger the sentinel rollback and cannot leave an orphan allocation.

### E. Association eligibility and pool conservation
- Test seller exclusion, deduplicated merchants, verified canonical product identity, active membership, active/non-deleted matching listing, and positive reward amounts.
- Change membership/listing/identity eligibility between candidate discovery and the reward write. The ineligible reward must not be inserted.
- Assert the reserve equals the Association pool minus the sum of actually inserted rewards, including races and fractional-minor-unit remainder.
- Assert no reward can be paid or released by this integration suite; payout is out of scope.

## Current commission-policy invariant — 2026-11-21

The only active commission policy for new orders is **2.5% of gross sale value**, effective from the first transaction after public launch, allocated **50% project / 20% registration-referral tree / 20% merchant transaction referral / 10% Association**. The project has had no completed sales before launch; therefore no historical 1% population, delta receivable, buyer charge, project liability, or restatement/correction workflow is applicable. Any historical 1%/50-40-10 wording below is retained solely as a dated record of prior test documentation and must never be used as an expected value, runtime fallback, or new-write rule. Existing migration history is immutable; active writers, replay checks, database admission guards, test fixtures, and user-facing projections must all use the 2.5% / 50-20-20-10 policy. This policy correction must not alter order lifecycle, ledger ownership, reserve architecture, or other existing domain boundaries.

## Stockout referral lifecycle — Worker/RPC coverage checkpoint

**Status:** Core positive lifecycle and key authorization/idempotency paths are now exercised through the actual built Worker RPC suite in `scripts/test-http-rpc-security.mjs`. The suite uses a fresh temporary local D1 database and reads persisted state after requests. This supersedes the earlier statement that the entire route-to-fulfillment path had no Worker/RPC coverage.

Verified by the current test script:
1. Three exact-canonical-product sales for the origin merchant are fulfilled through the Worker before route eligibility is tested; persisted state is checked as `3|3|3`.
2. Unauthenticated route creation is rejected; candidate lookup is checked to fail closed; route and notification ledgers remain unchanged.
3. Authenticated self-routing and a merchant attempting to route another merchant's origin product are rejected without route/notification writes.
4. A valid route is created through RPC. Persisted state checks `restock_notified`, attempt 1, three fulfilled sales, and two recipient notifications.
5. Exact idempotent replay returns the existing route without duplicating route or notifications. Reusing the key with a different origin or receiving product is rejected without changing persisted state.
6. A valid routed checkout is created through RPC. The route intent is bound to the order, product, merchant, and creation event; stock is reserved once. Same-payload retry does not duplicate the order, intent, or stock reservation.
7. The receiving merchant accepts and fulfills the routed order through RPC. The test reads back one fulfilled order, one commission allocation, and one immutable fulfilled-route evidence row. The allocation fixture checks the currently implemented **2.5% gross-sale rate** and **50/20/20/10** component split.
8. Repeated fulfillment is rejected safely and does not duplicate allocation, route evidence, or component accruals.

**New Worker/RPC cases added and CI-verified on commit `6ef3f50feeedeeb4f6860fa8398a667220ae557c`:**
- A verified, zero-stock origin with exactly two fulfilled sales is rejected, and route/notification ledgers remain unchanged.
- The second and third reroutes are created through Worker RPC; both recipient notifications are checked.
- The third reroute is checked for terminal `listing_hidden` state and the origin listing's paused/deleted/zero-stock state.
- A subsequent fourth route request is rejected; the three route rows, six recipient notifications, and hidden origin state must remain unchanged.

**Additional concurrent-idempotency case added and CI-verified on commit `44cbf12f18e31dfe9775e3d43cf1b70ddafe3cbe`:** two simultaneous Worker RPC requests with the same origin, receiving merchant, and idempotency key must both reconcile successfully while durable D1 state remains one route row and exactly two recipient notifications. The exact commit reports `ci/circleci: verify = success`.

**Worker tests verified by CircleCI on exact commits `7e9d3d03268ea4569a030fe64e99203fad273acb` and `93de965da5f6a77ca071a6b8db20f5aa4b7cef13`:**
- Competing requests for one fresh origin use different idempotency keys and different receiver merchants. The durable ledger must contain one or two contiguous attempts, no duplicate attempt number, unique receiving merchants, and exactly two recipient notifications per committed route.
- A client-acknowledgement-loss simulation intentionally discards the response after the route request completes, checks the committed D1 state, then retries with the same key and payload. The retry must reconcile to the same single route and two notifications.
- The acknowledgement-loss case simulates client-side loss after handler completion; it is not a network fault injected between D1 commit and socket delivery. True transport-level response-loss injection remains a separate gap.

**Negative receiver cases verified by CircleCI on exact commit `eeb84ecab7f618a6d662d3f0fe79f38d5dce8b12`:**
- A verified but different canonical product identity is rejected as a receiving product.
- A same-identity receiving product with zero available stock is rejected.
- Both requests must leave route and notification ledgers unchanged.
- An unverified canonical identity on the origin is rejected even when the fixture has three fulfilled sales completed through the Worker workflow; the harness checks the precondition and confirms no route or notification ledger mutation. Verified by CircleCI on exact commit `40eda2b22c130b70e00ae53efd1f5e07a12416ab`.


**Remaining Worker/RPC gaps — not yet implemented in the harness:**
- Server-side ambiguous D1 batch outcome injection (for example, a transport/connection failure after D1 may have committed but before the batch promise resolves), with reconciliation using the same session and a fresh request/session. The Worker-to-client response-loss case is now verified on commit `72a607c6e0826d6fd45b1bc6a1018c78c731801c`.
- A full end-to-end transaction-referral entitlement settlement writer. The resolver and pure plan remain separate read/calculation layers; no runtime settlement writer or payout is enabled.

The same-key, three-attempt, different-key race, discarded-ack retry, different-canonical receiver, and unavailable-stock receiver cases are execution-verified by successful CircleCI runs on their exact commits listed above. The unverified-origin test is execution-verified on exact commit `40eda2b22c130b70e00ae53efd1f5e07a12416ab`. The true Worker-to-client response-loss case is execution-verified on exact commit `72a607c6e0826d6fd45b1bc6a1018c78c731801c`: a local TCP proxy receives and consumes the completed Worker response, deliberately destroys the client connection, and the client retries the exact key/payload; D1 remains one route and two notifications. CircleCI reports success for the exact commit.  Its three prerequisite sales are seeded as accepted and fulfilled through the Worker RPC, and the harness asserts the unverified identity has three fulfilled sales before attempting the route; this isolates the identity-verification rejection rather than relying on another eligibility failure. The remaining gaps listed below remain unimplemented/unverified; migration/source tests are not substitutes for actual Worker/RPC evidence. No preview/production database, reserve release, payout, deployment, or public release is authorized.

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

## Disposable D1 partial-compensation race coverage — 2026-11-08

The HTTP/RPC security script's test-only D1 section now runs two independent Wrangler processes against one disposable local D1 database with the same claim and idempotency key. For identical payloads, exactly one insert must commit and the other must fail the unique/append-only guard; a subsequent durable D1 query must show exactly one persisted row with the original amount/key. Reusing that key with a changed amount is then rejected, and a final readback confirms the single committed row and total are unchanged. The existing different-key race remains separate and must produce one accepted 600-unit row plus one cumulative-cap rejection under a 1,000-unit claim.

This proves the disposable local D1/SQLite emulator's direct-SQL uniqueness and cap behavior under concurrent CLI processes. It does not prove API-level idempotent replay (the losing identical request is rejected rather than reconciled to the winning row), a Worker writer, true post-commit acknowledgement-loss recovery, or Cloudflare-hosted D1 concurrency. The test fixtures remain `rpc_test_*` only; no production schema or writer was added.


The same-key race fixture also now exercises `INSERT OR REPLACE` against the committed idempotency key. The D1 test trigger must reject the statement before the existing immutable fact can be replaced, and a subsequent readback must preserve the exact winning row ID, amount, and key. This closes a direct-SQL test gap in the disposable emulator only; it does not establish hosted D1 semantics.

The disposable D1 REPLACE regression now covers both unique-conflict dimensions independently: same `(claim_id, idempotency_key)` with a different row ID, and the same primary row ID with a different idempotency key. Each attempted replacement must be rejected and followed by readback proving the original row ID, amount, and key are unchanged. This remains local emulator-only evidence.


## Current financial-policy supersession notice — 2026-11-12

This plan contains historical 2026-10-26 test checkpoints and examples that refer to a 1% commission and a 50/40/10 split. Those values are historical and are superseded by the currently owner-approved 2.5% gross-sale commission and 50/20/20/10 component split. In particular, the older Required Integration Case D and the dated checkpoints below must not be used as current expected financial values or as authorization to restore the old policy.

Any new or revised integration fixture must derive expected values from the current versioned commission policy and its exact implementation contract. Existing historical test evidence remains evidence of the code and policy at its named commit only; it does not prove the current 2.5% policy. This notice does not itself change commission calculations, historical allocations, reserves, entitlements, settlement, payout or production data.

**Verification boundary:** documentation-only correction. No tests run and no financial behavior changed.

## 2026-11-21 — direct stockout epoch and TAHAWY status Worker/RPC regressions

**Implementation:** `scripts/test-http-rpc-security.mjs` commit `d86ef124f2d728253c25375a0cdd61cbbe6ea5a9` added two actual built-Worker RPC regressions using the existing isolated local D1 harness (script commit `bafc0cce544ea304a3274db668082caf97614e80`).

1. **Direct stockout order-intent epoch revalidation:** after a valid route/hop and order snapshot exist, the harness temporarily drops only the route-row immutability trigger inside disposable D1, changes the route source epoch while leaving its linked hop unchanged, and submits a new `placeOrder` RPC using that route ID. It then changes only the receiver epoch and repeats. Both requests must be rejected as an invalid route before stock reservation/order/intent creation. The harness restores the exact original epoch values and recreates the exact immutability trigger SQL extracted from migration 0222, then verifies route/stock/order/intent state is byte-for-byte equivalent at the query-output level. This deliberately exercises the direct route-ID path, not merely public route discovery.
2. **TAHAWY aggregation status:** the harness calls `getMyTahawyAggregationLedgerStatus` through actual GET RPC. Unauthenticated access must be denied; an authenticated account with an empty book must receive planning-only output with issuance, live-currency settlement and market trading disabled; a merchant with a non-empty legacy book must fail closed with the currency-definition audit-required message.

**Safety:** the trigger alteration and epoch mutation occur only in the fresh temporary D1 created by this test invocation. The exact route facts and trigger are restored before the test proceeds. A positive-stock receiver precondition is asserted before either mismatch request so unrelated stockout rejection cannot create a false positive. No production migration or schema change is introduced. No remote/preview D1 is accessed.

**Verification:** CircleCI `ci/circleci: verify` was pending for the branch head when this section was written. Do not treat these Worker cases as passed until the exact branch HEAD containing both regressions reports success. The local harness remains the supported acceptance layer; hosted D1/production behavior remains unverified.

### Association evidence reviewer boundary — 2026-11-21

The same isolated Worker/RPC harness now inserts a disposable duplicate-candidate evidence row linking two existing test canonical identities and calls `getCanonicalIdentityAssociationLedgerEvidence` through the real GET transport. It verifies: unauthenticated denial; ordinary merchant denial without active reviewer delegation; configured admin denial when the requested canonical identity is not a member of the candidate pair; and configured admin success for the exact candidate/identity pair with the PII-exclusion, monetary-unit separation and correction-ledger-scope metadata present. The response must include allocation-grain `live_pool_snapshot` evidence.

All candidate and ledger rows belong to the fresh disposable local D1 test database. The test does not merge identities, mutate products/orders, or perform any settlement. Exact-head CI remains the verification gate.
**Exact-head CI result — 2026-11-21:** CircleCI `ci/circleci: verify` reports **success** for commit `7985232898d6278f57712ed546c283bc9da77b71`, including the direct route epoch mismatch RPC cases, empty/non-empty TAHAWY status RPC cases, and Association reviewer evidence RPC cases. Run: `https://app.circleci.com/workflow/a5c60a1a-332b-4991-a105-7210b6bdd96f/job/00215d08-e22e-4999-b2e2-c6d28dd2704a`. This is local Worker + disposable D1 CI evidence only; hosted D1 and production remain unverified.

**Reviewer delegation extension — exact-head CI success:** the Association evidence RPC case now also appends a temporary reviewer grant event for `rpc-merchant-c`, verifies that this currently delegated reviewer can read the evidence, appends a later revoke event, and verifies the same session is denied immediately after revocation. This proves the endpoint follows the latest append-only authorization event rather than a stale grant. CircleCI `ci/circleci: verify` reports **success** for exact commit `1520c3dbe057f6f86255fea03c4cab06f46be45d`: `https://app.circleci.com/workflow/3750c27a-0012-4f9b-8804-3d8ae5648689/job/211176b7-2ce6-4c98-a27e-a4ec517ab6a0`.
