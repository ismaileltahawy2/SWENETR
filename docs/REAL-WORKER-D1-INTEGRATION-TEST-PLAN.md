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
- Assert gross amount, the current 2.5% commission calculated separately from the merchant-listed price and borne by the buyer, the 50/20/20/10 component split, currency, reserves, and event rows reconcile in integer minor units. For a 1,000-minor-unit EGP fixture, expect 25 commission minor units apportioned as project 13, referral tree 5, transaction referral 5, and Association 2 under the approved largest-remainder tie order.
- Retry fulfillment and race two fulfillment requests; no duplicate allocation, event, reward, or reserve may be created.
- Inject a deterministic SQL/batch failure after an earlier write and prove that order state, allocation, reserves, rewards, and events all roll back together.
- Assert zero-row conditional writes trigger the sentinel rollback and cannot leave an orphan allocation.

### E. Association eligibility and pool conservation
- Test seller exclusion, deduplicated merchants, verified canonical product identity, active membership, active/non-deleted matching listing, and positive reward amounts.
- Change membership/listing/identity eligibility between candidate discovery and the reward write. The ineligible reward must not be inserted.
- Assert the reserve equals the Association pool minus the sum of actually inserted rewards, including races and fractional-minor-unit remainder.
- Assert no reward can be paid or released by this integration suite; payout is out of scope.

## Next sequential checkpoint — stockout referral lifecycle

**Status:** Partially verified through the built Worker RPC on the working branch. The isolated local Worker/D1 suite exercises eligible route creation and paired notifications, idempotent replay and payload-mismatch rejection, route-aware checkout, reusable route edges across independent customer journeys, A→B→C journey resolution, multi-hop order binding, and terminal C fulfillment with immutable route evidence. The latest exact branch head `f1e92f5daef2f8804a30a10904706d7933094836` passed CircleCI, including the full Bun suite, local D1 migration smoke, Worker build, and HTTP/RPC integration script.

**Four-hop Worker RPC acceptance completed:** the isolated local Worker/D1 suite now starts an independent journey through the real journey-start RPC, appends B→C, C→D and D→E through authenticated merchant RPC calls, verifies four contiguous persisted hops and immutable route snapshots, rejects a fifth append, and proves no hop/idempotency/event/route/notification/order/stock mutation from the rejected request. Exact replay and mismatched-key replay are also covered.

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

## Verified response-loss replay checkpoint — 2026-11-05

**Code commit:** [`2e04ee5`](https://github.com/ismaileltahawy2/SWENETR/commit/2e04ee5ed4ddaad8c13c0c69baf733990e625f37)  
**CircleCI:** [successful verify job](https://app.circleci.com/workflow/08d49cc4-c5dd-4c92-830a-8db0b5614fe3/job/f014c50c-8e3b-4d22-8fc7-60578351a4ed)

The local built-Worker HTTP/RPC suite now deliberately destroys the client connection only after the upstream Worker response has completed for a fulfillment request. It then retries the same fulfillment request and compares the persisted D1 state captured before and after replay. The compared snapshot includes order terminal status, event count, stock, allocation count and financial facts, currency, referral and Association reserves, Association Budget Surplus destination, and component-accrual count. The fixture also asserts the expected 2.5% commission split for its 1,000-minor-unit EGP basis.

**Boundary:** this is a local disposable D1 response-loss/replay test. It does not establish remote D1 concurrency, production behavior, settlement authorization, or payout readiness.


## Buyer-paid order snapshot Worker/D1 assertion — 2026-11-05

Extended `scripts/test-http-rpc-security.mjs` to inspect the persisted row created by the actual `placeOrder` server-function RPC, not just order/event/stock counts. For the disposable 1,000-minor-unit EGP fixture, the test requires:

- `total_minor = commission_basis_minor = 1000` (merchant gross unchanged)
- snapshot required = 1; policy v4 ordinary buyer-pays; payer = buyer; rate = 250bp; split v2 50/20/20/10
- commission total = buyer commission = 25; seller commission = 0
- buyer payable total = 1025; seller net = 1000

The local D1 migration smoke script now also asserts all 0153 order snapshot columns and both insert/immutability triggers exist after migrations are applied twice. The adaptation guard requires the Worker/D1 snapshot assertion to remain in the RPC suite.

**Verification state:** authored on the working branch; latest exact-head CircleCI is pending at this checkpoint. Do not mark this new assertion as executed until that exact SHA reports success. Even after CI, this is local Worker/D1 evidence only, not production D1 concurrency or payment-collection proof.


## Verification result — buyer-paid Worker/D1 snapshot assertion (2026-11-05)

- Exact working-branch head `8788e428aece8fbfc65bda7f4d599cbc61469b74`: CircleCI `ci/circleci: verify = success`.
- The successful CircleCI job runs the full Bun suite, adaptation/UI checks, lint, typecheck, local D1 migration apply-twice smoke test, Cloudflare Worker build, server transport check, and `test-http-rpc-security.mjs` on this branch.
- Therefore the new Worker/D1 checkout snapshot assertion and 0153 D1 schema smoke checks passed in the isolated local test environment at this exact SHA.
- This is not production D1 concurrency proof, a production migration, payment collection, payout, or historical restatement execution.


## Fulfillment snapshot binding — Worker/D1 verification result (2026-11-05)

- Added a pure snapshot validator and required it in the real fulfillment server function. Both new fulfillment and already-fulfilled replay validate the complete persisted payer/rate/split/gross/fee/payable snapshot before proceeding.
- Updated the disposable local Worker/D1 fulfillment fixtures to carry explicit v4 buyer-paid snapshots; this ensures stockout, Association, race, rollback and replay tests exercise the same contract as real new orders.
- Exact branch head `8f9a3182a992ece7c7bc6a904317b7df9a449ac9` passed CircleCI, including the complete Bun suite and actual Worker/D1 RPC harness.
- **Remaining limitation:** API validation is implemented, but a database-level trigger that binds each new commission allocation to the order's payer/rate/split snapshot is still required for defense in depth. Legacy snapshotless orders are blocked from new fulfillment and require separate reconciliation.


## Database allocation snapshot guard — verification result (2026-11-05)

- Migration 0154 now binds every commission allocation for a snapshot-required order to its exact immutable buyer-paid snapshot and requires a matching allocation before fulfillment.
- SQLite regression coverage includes valid fulfillment and a tampered payer snapshot that the allocation trigger rejects. The local D1 migration harness checks both trigger names after applying migrations twice.
- Exact branch head `d31b3353b0446e897e40f3fb0e7668a61ab18226` passed CircleCI, including complete Bun tests, local D1 smoke, Cloudflare Worker build and actual Worker/D1 RPC tests.
- This is isolated CI evidence only. No production D1 migration, production concurrency proof, collection, payout or historical restatement execution.


## Legacy snapshot-gap RPC authorization and no-write result (2026-11-05)

Extended the actual local Worker/D1 RPC harness to call `getOwnerLegacyOrderCommissionSnapshotGapPreview` as a non-owner and the configured owner. The non-owner is denied; the owner can read the paginated inventory. Before/after snapshots compare order count and commission allocation/reserve/reward/surplus ledger counts; the preview must leave all values unchanged.

Exact branch head `8c4379c3823a8874839fee4092890770f02b4b47` passed CircleCI, including this RPC case. This proves the local Worker access boundary and no-write behavior only; it does not inspect or modify production orders.


## Historical restatement preview RPC authorization and no-write verification (2026-11-05)

Extended the built Worker/D1 harness to verify:
- non-owner cannot read the paginated historical 1% → 2.5% batch preview;
- configured owner can read it;
- non-owner cannot create a persisted preview record;
- owner request for a nonexistent source allocation fails closed;
- before/after counts for allocation, preview header/component, reserve, and beneficiary/surplus ledgers remain identical.

Exact branch head `d9933d2e16109693de4d992fd1cf8fe4f724108e` passed CircleCI, including the actual Worker/D1 RPC harness. This test has no legacy v1 source allocation in the fixture, so it verifies authorization, missing-source rejection, and no-write behavior—not a populated historical restatement calculation.


## Populated historical restatement preview — Worker/D1 pass (2026-11-05)

- Seeded a synthetic pre-migration fulfilled v1 allocation (EGP gross 1,000; 1% commission 10) in the disposable local D1 database. The fixture temporarily bypasses two current guards only during setup, then restores them before Worker execution.
- Actual owner batch GET returned the source; non-owner was denied; no rows changed.
- Actual owner POST persisted one header and five component rows; reconciliation view returned `balanced` and exact `1|5|balanced|1000|10|25|15` (1% 10 → 2.5% 25; delta 15).
- Duplicate POST reused the same preview and did not duplicate rows. All financial ledger counts remained unchanged before/after.
- Exact head `dcfb13936833e0537bb86787df33d59a33aec6de`: CircleCI `ci/circleci: verify = success`.
- Evidence is limited to one synthetic EGP fixture. No real historical allocations, cash, beneficiary payables, or payouts were altered.


## Database-level fulfillment snapshot guard — 2026-11-05

The migration suite now checks the additional `trg_orders_fulfillment_requires_buyer_commission_snapshot` trigger from migration 0153. Test cases:

1. Complete buyer-paid 2.5% order snapshot can pass the snapshot guard (allocation matching is separately enforced by migration 0154).
2. Legacy accepted order with snapshot flag 0 cannot be changed directly to fulfilled.
3. A deliberately corrupted buyer payable amount cannot pass fulfillment even if the immutability trigger is dropped inside the isolated test fixture.

The local D1 apply-twice smoke test verifies the trigger exists. This adds database-level fail-closed protection in addition to the API validation; it does not authorize backfilling legacy records or production migration.


## Exact-head verification — database fulfillment guard (2026-11-05)

- Exact implementation/test head: `16e07aaf2eee3870905951775d9e198890d28b86`.
- CircleCI `ci/circleci: verify = success`.
- The successful full workflow includes the Bun migration test that verifies a valid snapshot with a matching allocation can fulfill, a legacy snapshotless order cannot fulfill, and a corrupted buyer-payable snapshot cannot fulfill even when the test deliberately drops the snapshot immutability trigger.
- The local D1 migration smoke script also requires the new 0153 fulfillment guard trigger after apply-twice migration execution.
- Evidence is isolated CI Worker/D1 only; production D1 concurrency and production migration remain unverified.

## Opt-in V3 fulfillment handler and replay through the built local Worker — 2026-11-08

**Status:** Implemented and CircleCI-verified against the built Cloudflare Worker and disposable local D1 emulator. This is local Worker/RPC evidence only; it is not hosted or production D1 evidence.

The existing HTTP/RPC security harness now completes its V2 scenarios, seeds a separate V3 order/role-bound referral fixture in the same disposable local D1 store, then restarts the Worker with the dedicated test-only `wrangler.http-rpc-v3-test.jsonc` configuration. That config sets `SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED="true"` only for the local test Worker and uses the dummy D1 identifier already constrained by the harness. No preview/production config or binding is changed.

The test calls the actual `updateOrderStatus` RPC for an accepted order whose customer registration ancestry is verified-present while merchant ancestry and horizontal stockout route are verified-absent. It verifies that the handler writes one allocation, one V3 enrollment, one immutable evidence snapshot, one held referral reserve, four held component accruals, and one commission-allocation event; preserves the original `5 minor / 5 minor` vertical/horizontal source pools; records the evidence states exactly; and creates no V2 referral settlement, reclassification, reward, or referral Budget Surplus rows. The handler is then called again for the already-fulfilled order. The retry succeeds and the full persisted state remains unchanged, proving the real server-function replay path does not reapply V2's absent-horizontal transfer to the V3 source pools.

**Exact-head evidence:** CircleCI `ci/circleci: verify` passed on `3058d73964f7b33984c94cec9e5f50177634e006`, including the local Worker RPC suite. This proves the opt-in branch against the built local Worker and local D1 emulator. It does not prove hosted D1 transaction isolation/concurrency, production binding configuration, or live activation. V3 remains opt-in and unconfigured outside this test harness.

The V3 local Worker scenario also uses a deterministic pre-read barrier to force two fulfillment RPC requests to observe the same accepted order before either can proceed. Exactly one request succeeds; the other is rejected without duplicate or partial allocation/enrollment/evidence/reserve/component/audit writes. The fixture verifies original 5/5 source pools and the held reserve after the race. CircleCI passed on `81ac31577f4a9d2388e6f55d0186e16c92ab9f0a`. This is local D1-emulator concurrency evidence only; hosted D1 isolation remains a separate gate.


## Atomic append eligibility parity hardening — 2026-11-16

- [x] The atomic D1 INSERT for a journey-hop append now rechecks aggregate stock across every non-deleted listing owned by the intermediate merchant for the exact canonical product; a zero-stock source listing alone is no longer sufficient.
- [x] The same INSERT now requires exactly one open stockout episode for the intermediate merchant/product pair and binds the verified canonical identity's manufacturing-year key to the persisted predecessor hop year.
- [x] These guards are repeated inside the write statement, rather than relying only on the earlier application preflight reads, so a concurrent restock, duplicate open episode, or identity/year mismatch fails closed at the persistence boundary.
- [x] CircleCI `ci/circleci: verify` passed for the implementation at [`a4b9379`](https://github.com/ismaileltahawy2/SWENETR/commit/a4b9379a3d2fe261044915c51ce44640f443a9a8) and [`8d4ddf2`](https://github.com/ismaileltahawy2/SWENETR/commit/8d4ddf2cfd274c2a453b2a20982e0379f6409ce6).
- [x] Superseded by the 2026-11-16 four-hop Worker RPC acceptance checkpoint: four persisted hops, fifth-hop no-mutation rejection, replay/mismatched-key boundaries and persisted-state assertions passed on exact commit `d2e15b26c32a285a760d703cc22df2e836ec2979`; issue [#73](https://github.com/ismaileltahawy2/SWENETR/issues/73) is closed.


## Journey-resolution stockout and identity revalidation — 2026-11-16

- [x] Journey path discovery now rejects an intermediate merchant when aggregate stock across that merchant's non-deleted listings for the canonical product is nonzero, even if the particular predecessor listing has zero stock.
- [x] Journey path discovery and the atomic hop/session writes require exactly one open stockout episode for each applicable origin merchant/product pair.
- [x] Recursive and initial path edges bind the verified canonical identity's manufacturing-year component to the persisted route year; initial receiver listings must also match the route's canonical product identity.
- [x] CircleCI `ci/circleci: verify` passed at [`c69de79`](https://github.com/ismaileltahawy2/SWENETR/commit/c69de79019e3678c53dfb08da4106af4f0efc118) and [`7cf5ea2`](https://github.com/ismaileltahawy2/SWENETR/commit/7cf5ea2da2cad7984a055045775ae903f0d791d8).
- [x] Superseded: the maximum-depth and fifth-hop no-mutation assertions subsequently ran against disposable local Worker/D1 and passed CI on exact commit `d2e15b26c32a285a760d703cc22df2e836ec2979`; issue #73 is closed.


## Four-hop Worker RPC boundary verified — 2026-11-16

- [x] Added isolated local-only merchant D/E accounts, sessions, listings and fulfilled-sale history to exercise a complete A→B→C→D→E route (four persisted route hops).
- [x] Started the independent journey through `startStockoutRouteJourney` while the first receiver had stock, then appended the next three edges through `appendStockoutRouteJourneyHop` using the authenticated owners of B, C and D.
- [x] Read back D1 and asserted indices 1..4, exact predecessor links, product/merchant handoffs, canonical identity/year, exact route IDs, and route-status snapshot equality.
- [x] Called the live append RPC as merchant E with the fourth hop as predecessor; the fifth hop was rejected before route lookup. Before/after snapshots prove no fifth hop or append-idempotency row, no guard event, no route-state change, no notification/order change, and no inventory change.
- [x] Verified exact fourth-hop replay returns the durable original result and reusing its key with a different route is rejected without changing persisted state.
- [x] Full CircleCI `ci/circleci: verify` passed for exact commit [`d2e15b2`](https://github.com/ismaileltahawy2/SWENETR/commit/d2e15b26c32a285a760d703cc22df2e836ec2979): [CircleCI job](https://app.circleci.com/workflow/0cf450f9-cf97-4d79-8844-b1d6dbf62ea8/job/e79a90d2-9d65-4438-873c-17a2b376278c).
- [x] This verifies the maximum four-hop and fifth-hop rejection boundary only in disposable local Worker/D1. No remote D1, deployment, V3 activation, payout, or financial movement was performed.


## Order snapshot isolation under later route creation — 2026-11-16

- [x] Extended the local Worker/D1 route suite to re-read the earlier fulfilled A→B order after the reusable B→C edge is created.
- [x] The assertion requires the original order intent and journey snapshot hashes to remain equal, the snapshot JSON to remain exactly one hop, the journey to retain exactly one persisted hop, and that hop to remain the original A→B route.
- [x] CircleCI `ci/circleci: verify` passed for exact commit [`f4c9694`](https://github.com/ismaileltahawy2/SWENETR/commit/f4c969428af00c6922362ad9b01983ba82e89ef3): [CircleCI job](https://app.circleci.com/workflow/e8442ad4-8a64-4c0f-a93a-0d68510d13e8/job/b3a38aab-e77a-4092-af85-b91f54e31ebd).
- [ ] Separate-chain isolation and the full manual/system-recommended parity matrix remain separate Issue #61 acceptance items; this assertion does not close that issue.


## Independent same-canonical route-chain isolation — 2026-11-16

- [x] Added a second root product owned by an independent merchant, with the same verified canonical identity and manufacturing year as the A→B→C→D→E fixture, plus its own receiver and three fulfilled qualifying sales.
- [x] Created the independent F→G route through the authenticated Worker RPC. Attempting to resolve it to the unrelated B→C terminal route is rejected and leaves no session or hop rows.
- [x] Resolving F→G to its own terminal route succeeds with exactly one hop; persisted evidence confirms no F→G route appears in the original A-rooted journey.
- [x] CircleCI `ci/circleci: verify` passed for exact commit [`f20055d`](https://github.com/ismaileltahawy2/SWENETR/commit/f20055d790425f24e6ba1f09014df3f248a198b3): [CircleCI job](https://app.circleci.com/workflow/9e63c2b9-91d8-41c9-a300-2ff3a9160302/job/83a964d1-3fb6-432a-be9f-585b2bd66708).
- [ ] This closes the same-canonical route graph mixing case for the tested Worker/D1 path. Manual/system-recommended parity and any remaining #61 review gates remain open; do not close #61 on this evidence alone.


## Public route recommendation eligibility parity — 2026-11-16

- [x] Public route discovery now applies the same aggregate canonical-product stock check and exactly-one-open-stockout-episode rule as journey resolution, for both the initial and recursive edges.
- [x] Recommendation and journey resolution bind origin/receiver product ownership and canonical identity, and require the verified identity's manufacturing-year component to match each route edge.
- [x] Worker/D1 regression adds extra positive-stock listings for the same canonical product under the intermediate and independent origin merchants, then verifies public recommendations suppress both stale paths.
- [x] CircleCI `ci/circleci: verify` passed for exact implementation commit [`a0bce8d`](https://github.com/ismaileltahawy2/SWENETR/commit/a0bce8d6e4b4007a03f36f81110c567ad0cefccf): [CircleCI job](https://app.circleci.com/workflow/c3b233cd-f356-4c2e-97e3-41d363c95653/job/7fd366a8-bcdf-4631-9360-9dc50098177b).
- [x] The corresponding Worker/D1 test checkpoint passed at [`4fb713e`](https://github.com/ismaileltahawy2/SWENETR/commit/4fb713ef0f3c03116a28a1c4ad8c79a5d1d7a3df): [CircleCI job](https://app.circleci.com/workflow/bae619a7-78a6-456f-8c7c-a9315f0dd3e4/job/a1c3da04-61cf-49e1-97e9-548e218e0e80).


## Stockout route creation concurrency, notification rollback and terminal attempt — 2026-11-16

- [x] Two concurrent authenticated route-creation RPCs for the same origin and next attempt produce exactly one committed attempt 2, one losing request, and exactly two durable recipient notifications; CircleCI passed at [`ade877a`](https://github.com/ismaileltahawy2/SWENETR/commit/ade877aeb6d1e05828272cffff61b418ccf02b3a).
- [x] A foreign merchant replaying another merchant's completed idempotency key receives a denial without the existing route ID; route and notification evidence remains unchanged. CircleCI passed at [`db493a0`](https://github.com/ismaileltahawy2/SWENETR/commit/db493a036a9f0401ff2f73a342bdb135df9c8b0d).
- [x] An injected failure on the receiving merchant's notification during attempt 3 rolls back the route and the origin notification as one batch; persisted route/notification counts remain at their pre-attempt values. CircleCI passed at [`5c21fc0`](https://github.com/ismaileltahawy2/SWENETR/commit/5c21fc00d131c6fc2c5e1dc9dfff777648c4b832).
- [x] A successful third attempt writes both notifications, hides/pauses the origin listing, and exact replay returns the existing terminal route without duplicate route/notification rows. CircleCI passed at [`9502882`](https://github.com/ismaileltahawy2/SWENETR/commit/9502882c14cc51296c574510ff009c5300987984).
- [ ] Horizontal reward settlement remains separate from route evidence; no reward release, payout, remote D1, or production deployment is authorized by these tests.


## Manual versus public-recommended route selection parity — 2026-11-16

- [x] The Worker suite verifies that the public recommendation resolver exposes the exact A→B and B→C route pair, then starts the recommended journey through the same `startStockoutRouteJourney` server writer used by a manually selected route.
- [x] Persisted first-hop evidence from the manually selected one-edge journey and the public-recommended multi-hop journey is compared across route ID, source/destination product and merchant, canonical identity, manufacturing year and route-status snapshot; the shared facts must match exactly.
- [x] CircleCI `ci/circleci: verify` passed for exact commit [`ae371f5`](https://github.com/ismaileltahawy2/SWENETR/commit/ae371f5f97801163f8507a298f675535b54c2b1c): [CircleCI job](https://app.circleci.com/workflow/88de556c-76a2-4233-b851-381ab024e013/job/fdfff2f1-ea8e-4116-a21d-923ec6667d33).


## V3 settlement final-commit failure through the actual Worker/D1 RPC — 2026-11-16

- [x] Seeded an isolated local order and fulfilled it through the Worker RPC, then verified that the immutable V3 evidence snapshot had been created independently of settlement.
- [x] Injected a D1 trigger that aborts the V3 settlement header's final commit transition and invoked the owner-only settlement preparation RPC.
- [x] RPC fails closed; persisted-state assertion confirms the fulfilled order and reserved referral reserve remain unchanged, no settlement header/transfer/destination line/TAHAWY hold is committed, and the evidence snapshot remains: `fulfilled|1|reserved|0|0|0|0|1`.
- [x] CircleCI verify passed on exact commit `b30785d0c88f4431cc12bbdd6250fb3a1309ddd7`.
- [ ] This local Worker/D1 failure injection is not a substitute for hosted independent-client D1 contention. No reserve release, payout or deployment is authorized.


## Additional V3 settlement retry and mixed-surplus coverage — 2026-11-16

- [x] After a Worker/D1 injected final settlement commit failure, remove the injected fault and retry the same allocation through the owner RPC; it commits one held settlement. A further exact replay returns `repeated=true` and creates no duplicate header, destination lines or TAHAWY hold. CircleCI verify passed on `c37067755886db69ba3caeae7fca9896f4945ec2`.
- [x] Mixed V3 surplus test verifies the vertical component's full pool is diverted only for verified absence while the horizontal component retains its verified reward recipients and diverts only its fractional remainder; exact cash and TAHAWY conservation is asserted and the reserve stays reserved. CircleCI verify passed on `b0a53c5b6fa029b3ae25613feb761dfea69e3dff`.
- [ ] Hosted D1 multi-client contention and independent finance/legal review remain open. No reserve release, payout, merge or deployment is authorized.


## Concurrent V3 settlement preparation through Worker/D1 — 2026-11-16

- [x] Fulfilled a new isolated order through the Worker RPC and concurrently invoked the owner-only V3 settlement-preparation RPC twice for the same allocation.
- [x] Both callers converged successfully; D1 readback proves exactly one settlement header, one TAHAWY hold, persisted destination lines, and an unchanged `reserved` referral source reserve.
- [x] CircleCI verify passed on exact commit `8ec742ddcb7b5e153489eb4b20c2533103c12fc2`.
- [ ] Local Worker concurrency does not establish hosted multi-client D1 contention behavior. No reserve release, payout, merge or deployment is authorized.
