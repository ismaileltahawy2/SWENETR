# PDSE — Horizontal Referral Eligibility Evidence Gap
Date: 2026-11-11
Branch: `docs/parallel-development-engine-20261110`
Status: **Open — financial settlement must remain gated**

## Finding

The current route-creation API enforces the three-completed-sales threshold for each hop's source merchant: `createStockoutReferral` loads the source product's owner, canonical identity, and fulfilled-order count, rejects counts below three, and inserts the legacy `stockout_referral_routes` evidence row in the same batch as the new chain hop and its compatibility link. Migration `0123_stockout_route_requires_real_sales.sql` independently checks the real fulfilled-order count and rejects a caller-supplied `confirmed_fulfilled_sales` value above that count.

However, the financial attribution resolver in `src/lib/commerce/referral-settlement-attribution.ts` currently builds `eligibleMerchantIds` from every `stockout_route_hops.source_merchant_id` in the order snapshot. Its participant query joins the chain, hop, snapshot, and fulfillment evidence, but does **not** join `stockout_route_legacy_hop_links` and `stockout_referral_routes` to prove that each hop has its corresponding three-sale eligibility evidence. Migration `0146`'s direct hop insert trigger also does not independently enforce that threshold. Consequently, the API path is guarded, but the settlement attribution boundary does not prove the eligibility evidence it relies on if hop/snapshot facts are written through another permitted database path.

This is a settlement evidence gap, not proof that the ordinary API route-creation path currently bypasses the three-sale check.

## Required correction

1. Extend the attribution participant query to join each hop to exactly one `stockout_route_legacy_hop_links` row and its matching `stockout_referral_routes` row.
2. Verify exact correspondence for chain/hop source product, source merchant, receiving product, receiving merchant, canonical product identity, manufacturing year, and the route's linked attempt/hop identity.
3. Require `confirmed_fulfilled_sales >= 3`; independently verify it is no greater than the current persisted count of fulfilled orders for that source merchant and canonical product identity. Do not use client-provided counts.
4. Fail closed if any snapshot hop lacks exactly one matching route eligibility record, if route facts mismatch, or if the persisted eligibility evidence is malformed. Do not silently omit the hop and redistribute its share.
5. Add attribution tests for: valid three-sale evidence on every hop; one hop below threshold; missing legacy link; mismatched source merchant/product; wrong canonical identity/year; inflated count; and a chain where only the first source merchant qualifies.
6. Add a writer-level regression proving no reward/reclassification/audit rows are written when any hop's eligibility evidence is absent or invalid.
7. Keep legacy route rows without an explicit verified chain/hop link non-attributable. Do not synthesize missing links from product-level attempt numbers.

## Separate policy item: per-merchant entitlement cap and restock reset

The current chain schema caps a route chain at three sequential hops and prevents a receiving merchant from recurring within the same chain. That is not, by itself, proof of the owner's separate rule that each merchant may earn at most three horizontal entitlements for the exact product before restock, with eligibility resuming after restock.

Before implementing that counter, the durable definition of a restock epoch must be explicit: a trusted inventory transition from zero to positive stock for the exact source product, with immutable event identity and timestamp. The entitlement ledger/counter must be scoped to merchant + canonical product identity + restock epoch, must count only committed qualifying entitlements, and must be concurrency-safe. It must not be inferred from route attempt number or current stock alone. Existing chain-level three-hop limit remains a separate rule. The existing route status `restock_notified` is a notification-completion state (both merchants have been notified); it is not evidence that inventory was replenished. Do not use that status as a restock reset event.

## Safety boundary

- No commission percentage, split, or beneficiary policy is changed here.
- No historical route or financial records are backfilled or rewritten.
- No reserve release, reward payout, production scan, or production migration is authorized.
- Existing `financialActionAuthorized:false` and settlement gating remain in force.
- This document records a source-level finding and acceptance contract; it does not claim implementation or runtime verification.

## Implementation update — source changes committed, CI pending

On 2026-11-11, the attribution resolver was changed to require each snapshot hop to join through `stockout_route_legacy_hop_links` to its exact `stockout_referral_routes` record. The join now checks source/receiver product and merchant identities, canonical product identity, manufacturing year, verified identity flag, zero source stock at route time, completed route notification state, a minimum of three confirmed fulfilled sales, and that the stored sales count does not exceed the live persisted count of fulfilled orders for that source merchant and canonical product.

The resolver also validates the sequential product/merchant continuity from root source through each receiver to the terminal order product/merchant. Missing links or ineligible rows cannot silently become an empty beneficiary cohort: the participant count must still equal the snapshot hop count, otherwise attribution fails closed. Invalid identities/continuity also fail closed.

Regression coverage was added for below-threshold sales, inflated persisted counts, mismatched product identity, missing link evidence, and broken adjacent-hop continuity. The settlement writer calls this resolver before constructing or writing the settlement batch; an attribution failure therefore prevents expected settlement construction.

Commits: `2d1de39`, `833f7e1`, `d2f57cf`, `f5708c2`, `8a5b5b3`, `a57df09`.

**Verification status:** CircleCI for the latest commit `a57df09` was pending at the time of this update. No local test run is claimed. The implementation remains unverified until CI completes successfully.

The separate per-merchant three-entitlement/restock-epoch policy remains open and unimplemented. It requires a trusted inventory restock event and a concurrency-safe entitlement ledger; chain hop count must not be substituted for that rule.

## Restock source discovery — no trusted restock event found

A branch-level source scan of `src/lib/api/commerce.functions.ts` found these visible stock writes in the reviewed commerce API:

- Initial product creation inserts the merchant-supplied opening stock.
- Order placement decrements stock atomically when reserving inventory.
- Order cancellation restores the cancelled order quantity.

No dedicated merchant restock/inventory-adjustment operation or append-only stock movement/restock event ledger was found in the reviewed source and migration tree. Cancellation restoration must not be counted as a restock: it returns stock reserved by an order and does not represent new inventory. Initial product stock is a creation snapshot, not a subsequent restock event.

Therefore the per-merchant entitlement reset cannot currently be derived safely from the observed product stock field or from existing stock writes. A future implementation needs an explicit authenticated inventory-replenishment operation that writes a durable event with product ID, merchant ID, canonical product identity snapshot, prior/new stock, positive replenishment quantity, idempotency key, actor, and timestamp in the same atomic transaction as the stock increase. Order cancellation/restoration must have a distinct event type and must not advance the restock epoch. This design remains unimplemented pending the restock epoch policy and complete inventory write-path inventory.

## Restock event implementation — committed and CI verified

A first infrastructure slice is now implemented:

- Migration `0172_product_inventory_restock_events.sql` creates an append-only inventory replenishment ledger.
- Each event captures product/merchant/actor, canonical identity snapshot, previous stock, added quantity, resulting stock, idempotency key, event kind, and restock epoch.
- A database trigger validates product ownership, actor identity, exact previous stock, canonical identity snapshot, allowed stock bounds, and the next epoch. A second trigger applies the resulting stock update atomically with event insertion.
- A zero-to-positive transition starts the next epoch. Additional replenishment while stock is already positive remains in the same epoch.
- Update/delete are blocked. Order-cancellation stock restoration does not write to this ledger and therefore cannot reset an entitlement epoch.
- New server operation `replenishMerchantProductStock` is merchant-authenticated, product-owner scoped, idempotent, and returns the epoch plus whether a new epoch began.

Regression tests cover first restock, subsequent positive-stock replenishment, a later zero-to-positive epoch, forged previous stock, skipped epochs, incorrect event classification, and append-only enforcement.

Commits:
- Migration: `e98e85d`
- Tests: `7a48285`
- API: `5fcaad0`

**Verification:** CircleCI `ci/circleci: verify` reported success for each of the migration, test, and API commits. This verifies repository CI, not production deployment or production database state.

**Remaining work:** bind each stockout hop to the epoch observed at route creation, then enforce the maximum of three committed horizontal entitlements per merchant + canonical product + restock epoch at the settlement boundary. The new restock ledger is infrastructure only; it does not yet enforce the three-entitlement cap, and existing historical routes have no inferred epoch.

## Restock epoch binding and horizontal entitlement cap — implementation slice

The follow-on implementation now binds route evidence to the durable merchant/canonical-product restock epoch:

- Migration `0173_stockout_route_restock_epoch_snapshot.sql` adds nullable epoch snapshots to both chain hops and legacy route records. New route inserts must provide the current durable epoch, and the compatibility link requires the exact same epoch on both records.
- Historical routes remain NULL and are not backfilled. Their restock epoch is unknown; they fail closed for new settlement attribution rather than deriving an epoch from current stock or notification status.
- Epoch numbering is scoped to merchant + canonical product, not an individual duplicate listing. Replenishment of another listing with the same canonical identity advances the same merchant/product epoch.
- The attribution resolver reads the committed entitlement count for each source merchant + canonical product + epoch. Merchants already at three are retained in route evidence but excluded from the horizontal beneficiary cohort.
- The snapshot builder now preserves all route participants and the source product/canonical identity/epoch while recording only the resolver-approved beneficiary subset.
- Migration `0174_stockout_horizontal_entitlement_epoch_cap.sql` adds an append-only entitlement ledger. A transaction-referral reward explicitly marked as requiring horizontal entitlement proof must map to exactly one eligible source hop and creates its entitlement row atomically. The database cap rejects a fourth entitlement in the same merchant/canonical-product/epoch.
- Migration `0175_horizontal_referral_beneficiary_cap_subset.sql` updates the settlement snapshot guard to permit a unique beneficiary subset of source merchants. If every source merchant has exhausted its three entitlements, the settlement plan assigns the transaction-referral component to Budget Surplus under the existing no-attribution rule; it does not fail by redistributing to the terminal executor.

Regression coverage was updated for route epoch snapshots, source epoch fields in attribution fixtures, and beneficiary exclusion when one or all source merchants reach the cap. CI reported success for the migration, route/API, attribution, snapshot, and test commits in this slice.

Commits include: `18400a6`, `40168e8`, `ad445c7`, `ce1ce9b`, `f39651a`, `38c8f3d`, `b7d763f`, `df163b3`, `984b016`, `182d061`, `55684ef`, `b464483`.

**Boundary:** no production database was scanned or migrated. The entitlement ledger is created only for new marked settlement rewards; historical rewards are not backfilled. Concurrency is protected by the database trigger, but a settlement racing another settlement into the third slot may fail closed and require a fresh attribution retry; no automatic retry/replanning claim is made. No payout, reserve release, or historical financial rewrite was authorized.

## Adopted policy — reversed horizontal rewards (2026-11-11)

The project owner approved the conservative entitlement policy:

- Every committed horizontal referral reward consumes one of the merchant's maximum three entitlement slots for that merchant + canonical product + restock epoch.
- Cancellation, refund, reversal, chargeback, or later financial correction does **not** restore the consumed entitlement slot. The slot remains consumed until a genuine zero-to-positive inventory restock starts a new epoch.
- Entitlement evidence is append-only. A prior entitlement must never be deleted or rewritten to simulate slot restoration.
- Financial reward cancellation/reversal is a separate accounting concern: it must be represented by its own auditable compensating/reversal entry and must not mutate the entitlement history or restock epoch.
- A reversal must preserve the original reward, route, beneficiary, order snapshot, and allocation lineage. It must not reopen route eligibility or create a new entitlement.
- The existing restock event ledger remains the only mechanism that advances the epoch; order cancellation/restoration is not a restock event.

This policy is a domain rule, not evidence that all refund/reversal accounting paths are already implemented. The repository must still be audited for reward reversal writers, idempotency, partial versus full reversals, and audit linkage. No new financial reversal writer or production financial mutation is authorized by this policy record.

A further migration review found that migration 0141's older beneficiary-cohort trigger still required every original and receiving merchant to be listed as a beneficiary. That historical guard conflicted with the source-only rule and the newly capped beneficiary subset. Migration 0177 now replaces it with a unique-subset-of-source-merchants guard. Migration 0176 also tightens the database entitlement triggers so the route row's product/merchant/canonical/year/epoch identity must match the hop and the stored three-sale snapshot cannot exceed the persisted fulfilled-order count. CircleCI reported success for both migrations.

## Concurrent entitlement-cap settlement handling (2026-11-11)

The settlement writer now performs at most one attribution rebuild after a failed atomic batch, and only when a primary-session read confirms that no settlement header was committed for the allocation. The rebuilt attribution re-reads the append-only entitlement count and recalculates the beneficiary subset. A merchant whose third entitlement was committed by a competing allocation is therefore removed from the new allocation's beneficiary set; the existing plan sends the now-unattributed portion to the referral Budget Surplus destination while preserving the full route-participant evidence.

Safety boundaries:

- A successful exact read-back is treated as an idempotent replay; no second write is attempted.
- If the batch outcome is ambiguous and the settlement header exists, no replan occurs.
- If the primary read cannot establish whether a settlement header exists, the writer fails closed.
- Only one rebuild/retry is allowed; repeated contention or another failed batch returns `settlement_unverified`.
- This does not release entitlement slots on cancellation or reversal. The adopted no-restoration policy remains unchanged.
- The retry is bounded and allocation-scoped; no production database behavior is claimed from repository tests alone.

## Reward cancellation / refund / reversal source audit — 2026-11-11

The source review at commit `ba83562ad3897fadbf9dbc6c2f5a2284c1ec0b67` distinguishes order cancellation from financial reward reversal:

- `updateOrderStatus` permits cancellation only while an order is `pending` or `accepted`. Its atomic batch marks the order cancelled, marks a referral-code commission status cancelled where applicable, restores the reserved product quantity, and writes the cancellation event. This path does not update a referral reward row and cannot be treated as a post-settlement refund/reversal workflow.
- Fulfillment is a separate transition. It creates the commission allocation and holds referral funds; `settleHeldReferralReserve` then writes held reward records and settlement/audit evidence. The settlement writer creates referral reward rows with status `held`; its commit path verifies the settlement header, reward rows, reserve conservation, and audit row. No reward cancellation, refund, chargeback, reversal, or entitlement-restoration operation was found in the reviewed commerce API or settlement writer.
- Migration `0174_stockout_horizontal_entitlement_epoch_cap.sql` makes `stockout_horizontal_entitlements` append-only with UPDATE and DELETE rejection triggers. The reward-insert trigger creates the entitlement in the same database transaction as the qualifying horizontal reward. No trigger in this migration removes or decrements an entitlement when a reward changes state.
- The source reviewed therefore supports the adopted rule that an entitlement is not restored by an ordinary order cancellation (which occurs before fulfillment) and that the entitlement ledger itself cannot be edited through normal UPDATE/DELETE statements. It does **not** prove that a post-fulfillment refund, chargeback, or financial reversal is implemented.

### Required next implementation boundary

1. Treat post-fulfillment refund, chargeback, dispute, and financial correction as distinct workflows; do not overload the pre-fulfillment order cancellation endpoint.
2. If/when such workflows are authorized, append a separately identified compensating financial entry with source reward ID, original allocation/settlement, currency and minor-unit amount, full/partial reversal semantics, actor/provider evidence, idempotency key, and audit timestamp.
3. Do not delete, update, or decrement `stockout_horizontal_entitlements`; a reversed financial reward continues to consume its entitlement slot until a genuine zero-to-positive restock starts a new epoch.
4. Define reserve/payout interactions and provider evidence before implementing any reversal writer. No payout, reserve release, historical rewrite, or production mutation is authorized by this audit.

**Verification status:** static source inspection only, no local test execution. This audit does not establish that every repository module or external payment integration lacks a reversal path; the reviewed API exposes no refund/chargeback endpoint, and the reviewed settlement writer contains no reward-reversal path. Financial reversal remains an explicit implementation gap, not a completed feature.

## True cross-allocation entitlement-cap race — test boundary

The existing tests cover three separate properties, but they must not be conflated:

- `referral-settlement-attribution.test.ts` verifies that a fresh attribution read excludes a merchant already at three entitlements and retains an eligible source merchant where only one route participant is capped.
- `referral-settlement-writer-sqlite.test.ts` verifies same-allocation idempotency, same-allocation concurrent calls, and one retry after an injected pre-commit batch failure.
- The writer retry test does **not** yet create two distinct allocations competing for the same final entitlement slot. Its injected failure is generic; it does not prove that migration 0174/0176 rejects the losing allocation after a real competing reward insert, nor that the retry's rebuilt attribution moves that merchant's share to Budget Surplus.

### Required integration test scenario

1. Prepare two fulfilled orders with separate allocations and separate valid route snapshots. Both snapshots must identify the same source merchant, canonical product, and restock epoch, and both must include the same source merchant as a horizontal beneficiary.
2. Seed exactly two committed entitlement rows for that merchant/identity/epoch, with fully valid reward, route, hop, snapshot, and fulfillment lineage.
3. Pause the losing allocation after its initial attribution read. Commit the competing allocation's third reward and entitlement through the real SQLite triggers.
4. Resume the losing allocation's first atomic batch. The database cap must reject the fourth entitlement and roll back the entire settlement batch, including reserve reclassification, reward projections, surplus entries, header, and audit.
5. Allow the writer's single retry. It must perform a new primary-session attribution read, observe the now-full cap, preserve route participants as evidence while removing the capped merchant from `beneficiaryMerchantIds`, and route the now-unattributed transaction-referral share to Budget Surplus.
6. Assert exactly one committed entitlement for the competing allocation, none for the losing allocation, one committed settlement for each allocation, no duplicated ledger rows, exact reserve conservation for both, and a complete audit trail. Also assert a second retry of either allocation is read-back idempotent.

Until this scenario is implemented and its CI run succeeds, classify cross-allocation cap-race recovery as **bounded retry logic present; real contention behavior unproven**. Do not describe the generic injected-failure test as a concurrency proof.

## SQLite entitlement-trigger evidence — 2026-11-11

The v2 sequential A-to-B-to-C SQLite fixture now marks its horizontal rewards as requiring entitlement evidence and supplies three persisted fulfilled sales for each source merchant, including the intermediate merchant B. The test asserts that the real migration triggers create exactly one append-only entitlement row for each eligible source hop, with the expected source product, canonical identity, and restock epoch. This exercises the database-side reward-to-entitlement linkage and the exact fulfilled-sales guard on both route positions.

Commit: `3f2874cf037f56704b592647105bd1362e52404c`.

**Verification:** CircleCI `ci/circleci: verify` reported success for this commit. No local test run is claimed. This is SQLite migration-trigger coverage for qualifying reward insertion; it is not the required two-allocation contention test. The classification remains: **bounded retry logic present; real cross-allocation contention behavior unproven**.

## Cross-allocation cap-scope regression guard — 2026-11-11

The migration-family test now extracts the entitlement-cap trigger body and asserts that its count predicate is scoped by beneficiary merchant, canonical product, and restock epoch, while explicitly rejecting an allocation-scoped count predicate. This protects the key cross-allocation invariant against a future regression that would incorrectly reset the three-slot cap for each order/allocation.

Commit: 81d017ca7ac9277b51c0fad25b7248da6249be31.

**Verification:** CircleCI ci/circleci: verify reported success. This is a static migration-contract regression guard, not a substitute for the still-required runtime two-allocation race test. The status remains: **bounded retry logic present; real cross-allocation contention behavior unproven**.

## Dual database guard for cross-allocation cap — 2026-11-11

The migration regression test now inspects both enforcement points in migration 0174:

- The entitlement-table BEFORE INSERT trigger counts existing rows by beneficiary merchant + canonical product + restock epoch and does not scope the count to the incoming allocation.
- The transaction-reward BEFORE INSERT admission trigger applies the same cross-allocation count before the AFTER INSERT trigger appends the entitlement ledger row; its count also has no incoming-allocation restriction.

This protects against a future change that accidentally makes either the final ledger cap or the earlier reward-admission guard allocation-local.

Test commit: bfaec4b0b6c6a0b128ea6cf3018c6099d8f428f1.

**Verification:** CircleCI ci/circleci: verify reported success. The guard is static migration-contract coverage; it does not simulate two concurrent writers. The true two-allocation race acceptance test remains open, and the status remains: **bounded retry logic present; real cross-allocation contention behavior unproven**.

## Exhausted horizontal cohort settlement-plan regression — 2026-11-11

Added a settlement-plan test for the specific fallback after all source merchants in a verified stockout route have consumed their three entitlements for the current restock epoch:

- A valid merchant registration ancestry continues to receive its separate vertical referral-tree share.
- The horizontal transaction-referral beneficiary cohort is empty.
- No transaction-referral reward is emitted.
- The entire transaction-referral pool is reclassified to Budget Surplus with reason `no_referral_attribution`.
- The plan conserves the combined referral allocation exactly.

Test commit: 7e5a507e2bb3a502a75d11eae1cea6bc1bea6293.

**Verification:** CircleCI ci/circleci: verify reported success. This proves deterministic settlement-plan fallback behavior only; it does not prove that a competing database writer will trigger the retry path under live contention. The true cross-allocation race test remains open.

## SQLite cross-allocation entitlement-cap readback — 2026-11-11

Extended the full-migration SQLite attribution fixture with two additional fulfilled orders and allocations that share the same verified immutable route chain/hops, canonical product and restock epoch. Each competing allocation has its own order snapshot and fulfillment-evidence identity and inserts a real horizontal reward with `horizontalEntitlementRequired: true`, allowing migration 0174 to create its append-only entitlement record.

The test now proves:

- Three distinct allocations produce three entitlement rows for the same source merchant + canonical product + restock epoch.
- Re-running attribution for the original allocation reads those rows across allocation boundaries.
- The capped source merchant is excluded from `eligibleMerchantIds`.
- The other source merchant remains eligible.
- Both original route participants remain in the evidence snapshot; only the beneficiary cohort changes.

Test commit: d4dd4d7514e1530fee16f64bfc27cc017c92be23.

**Verification:** CircleCI ci/circleci: verify reported success. This is a real SQLite migration-trigger + attribution-query integration test for cross-allocation cap visibility. It is still sequential, not a simultaneous two-writer race; the atomic rollback/retry behavior under actual contention remains unproven.

## Fourth-allocation cap rejection and atomicity — 2026-11-11

Extended the cross-allocation SQLite integration fixture beyond the three successful entitlements. A fourth independent fulfilled order/allocation receives its own snapshot and fulfillment evidence on the same route chain, then attempts a horizontal reward for the capped merchant.

Migration 0174 rejects the reward at its BEFORE INSERT admission guard. The test asserts that neither the fourth reward nor a fourth entitlement row persists, while the three earlier entitlement rows remain intact.

Test commit: 325a0132ee35bdf762af8affae6d04a63398a14e.

**Verification:** CircleCI ci/circleci: verify reported success. This proves sequential cross-allocation cap enforcement and rejection atomicity in SQLite. It still does not simulate two simultaneous settlement writers, a losing writer's full settlement-batch rollback, or the subsequent retry's Budget Surplus reclassification.

## Controlled SQLite cross-allocation cap-race recovery — 2026-11-11

Added a writer-level integration test that reproduces the cap race at the exact boundary between attribution construction and the losing settlement's atomic batch:

1. Four independent fulfilled allocations share the same verified two-hop route chain, canonical product, and restock epoch: two seed allocations, one competing allocation, and one losing allocation.
2. The two seed allocations commit real horizontal rewards for both source merchants through migration 0174 triggers, leaving each merchant with two consumed entitlements.
3. The losing writer reads fresh attribution and sees both merchants eligible.
4. Immediately before its first batch, the test commits the competing allocation's two horizontal rewards in one SQLite transaction. The real BEFORE/AFTER INSERT triggers consume the third entitlement for both source merchants.
5. The losing writer's first atomic batch attempts the now-invalid horizontal rewards. The database admission guard rejects the batch; SQLite rolls back the losing settlement's entire write set.
6. The writer confirms no settlement header exists, rebuilds attribution exactly once, observes both merchants capped, and commits the losing allocation with no horizontal rewards and the full referral reserve reclassified to Budget Surplus as `no_referral_attribution`.

The test asserts the competing allocation has exactly two new entitlement rows, the losing allocation has no reward or entitlement rows, the losing settlement has one committed header and one audit event, exactly two reserve reclassification rows, no tree reward projections, a single 100-minor-unit surplus entry, and a fully consumed reserve balance with zero pending amount. A subsequent retry is read-back idempotent.

Test commits: `ad796a0179b996190733d0d7346027f48939d2d6`, `c0db8cc539ac2b682266f68993d7781d37c0775d`, and `bf59132f1a7504f53b71d63916981f67124e31de`.

**Verification:** CircleCI `ci/circleci: verify` reported success for the final test commit `bf59132`. No local test run is claimed.

**Precise boundary:** this is a deterministic SQLite interleaving test at the real settlement batch boundary. It exercises real database cap triggers, atomic rollback, fresh attribution, one bounded retry, Budget Surplus fallback, reserve conservation, audit, and idempotent replay. It does not create two simultaneously executing D1/production database writers or prove provider-specific lock/busy behavior. Classify the implemented recovery as **SQLite cap-race interleaving verified; simultaneous production D1 contention remains unverified**.

## Local D1 migration smoke coverage for restock and entitlement guards — 2026-11-11

Extended `scripts/test-d1-local.sh` to verify the actual Wrangler local-D1 migration result for the horizontal entitlement lifecycle. The smoke test now checks:

- Restock-event and horizontal-entitlement tables, required lineage/epoch columns, and both supporting indexes.
- Restock event validation/application/immutability/no-delete triggers.
- Route and legacy-route current-epoch admission triggers.
- Entitlement exact-evidence/cap, immutable/no-delete, reward admission, automatic entitlement creation, and no-replacement triggers.
- The final source-only beneficiary subset guard introduced by migration 0177.
- Nullable `source_restock_epoch` columns on both route-hop and legacy-route records, preserving NULL as unknown historical provenance.

CircleCI `ci/circleci: verify` succeeded for script commit `5356cd8ec9e1ebf15923b43a6fa6a819989592e4`. Because this job runs `bun run test:d1:local`, the new assertions ran against Wrangler's local D1 emulator after applying the full migration chain. This is stronger than the in-memory Bun SQLite migration fixture for migration-runner compatibility, but remains a schema/trigger smoke test—not a concurrent D1 writer test.

**Status remains:** SQLite settlement cap-race interleaving and recovery verified; local D1 migration/guard presence verified; simultaneous Cloudflare D1 settlement contention, lock/busy behavior, and production behavior remain unverified. No remote database was configured or accessed.

## Canonical restock epoch API/query alignment correction — 2026-11-11

A cross-layer review found that migration 0172 validates restock epochs across `merchant_id + canonical_product_id`, while the API's insert query calculated the next epoch by `product_id`. That mismatch could reject a valid zero-to-positive restock on a second listing owned by the same merchant for the same canonical product.

Corrected the implementation:

- Added `src/lib/commerce/restock-event-sql.ts` as the shared parameterized insert statement.
- Both zero-stock epoch increments and positive-stock event snapshots now derive the maximum epoch by `p.owner_id + p.canonical_product_id`, using the same NULL-safe identity comparison as the database trigger.
- The merchant restock handler now resolves the authenticated actor through its `first-primary` session before checking ownership or writing.
- The integration test now executes the exact SQL statement imported by the API against the fully migrated SQLite schema. It verifies first listing epoch 1, duplicate canonical listing epoch 2, and a later restock on the first listing epoch 3.

Commits:
- SQL helper: `a04d965fb0db3db0eec8da82386198ac82c838ef` — CircleCI success.
- API alignment and primary-session auth read: `31bed92944c491fd14afe7c0bd01941ffb0a7f12` — CircleCI success.
- API SQL integration regression test: `02ba52579ccfe80f7588fb64369911caf35c4966` — CircleCI success.

This corrects the API/database epoch-scope mismatch without changing historical restock events or entitlement records. No production database was accessed or modified.


## Restock idempotency-key collision guard — 2026-11-11

A database-level regression now verifies that a previously committed restock idempotency key cannot be reused for a second stock mutation, even when the second attempt changes the event ID, previous stock, quantity, and event kind. The unique key constraint rejects the second insert; the product stock remains at the first event's resulting quantity and exactly one ledger row remains for the key.

- Test commit: `49a0e989b1dc2ae5849a401891e0490f50e9813b`.
- This is a SQLite migration/trigger regression, not a live D1 concurrent duplicate-request test.
- CI status was pending when this note was written; do not treat the test as verified until the CircleCI check completes.
- No production database or financial records were changed.


## Order stock restoration is not a restock epoch — 2026-11-11

Added a SQLite regression that starts from a committed zero-to-positive restock event, reserves all five units through the order stock-decrement path, then restores those units through the cancellation stock-increment path. The product returns to five units, but the append-only restock ledger remains exactly one event at epoch 1. This protects the adopted rule that cancellation restoration is not new inventory and cannot reopen horizontal entitlement capacity.

- Test commit: `2f56dfdde4b66342dd54328f94bbf25361e36523`.
- The test models the repository's reservation/cancellation SQL against the migration schema; it is not a concurrent Cloudflare D1 test.
- CI status was pending at documentation time. No production records were changed.


## Stale-stock competing replenishment admission — 2026-11-11

Added a database-trigger regression for two independently prepared replenishment events that both observed the same zero-stock snapshot and both request epoch 1. The first event commits; the second is rejected because the persisted product stock no longer equals its claimed previous stock / next-epoch admission state. Assertions verify stock is applied once, exactly one canonical merchant epoch event remains, and the losing event has no ledger row.

- Test commit: `4e8165cf1bea872612053c0d02027a88a0ddf01c`.
- This is deterministic sequential stale-snapshot admission coverage in SQLite. It validates the database guard that serializes the conflicting state transition, but does not establish simultaneous Cloudflare D1 request scheduling or lock behavior.
- No production database or financial records were changed.


## Duplicate cancellation and last-unit reservation guards — 2026-11-11

Added two additional SQLite regressions around the order stock state machine:

1. Duplicate cancellation: the first pending-to-cancelled transition restores the reserved quantity; a repeated cancellation sees zero eligible state transitions and restores nothing. The stock returns to its original amount and the restock epoch ledger remains unchanged.
2. Last-unit reservation: two sequential reservation attempts contend for one remaining unit. The conditional stock decrement admits one order only; the second attempt creates no order and stock never becomes negative.

- Test commit: `716807f1e412aac2a885a51ae0cdef5545f8c7d8`.
- These tests exercise the conditional SQL/state-transition behavior deterministically in SQLite; they are not a simultaneous D1 worker test. CI was pending at documentation time.
- No production database or financial records were changed.


## Production-shaped cancellation batch replay semantics — 2026-11-12

Refined the cancellation regression to execute the same four-statement transaction shape as `updateOrderStatus`: guarded order transition, stock restoration gated by the preceding `changes()=1`, cancellation event gated by the stock update, and a NOT NULL sentinel when the expected event is absent.

The test now establishes the precise replay contract: the first cancellation commits and restores stock exactly once; a duplicate cancellation is rejected by the sentinel and rolls back without a second stock restoration or duplicate cancellation event. This is not a successful idempotent replay response; the API currently reports the duplicate transition as a failed cancellation attempt. The inventory/restock epoch ledger remains unchanged.

- Test commit: `18c4aaaf098a0aa4715d86e8e3571e1106bb4527`.
- SQLite migration-backed regression; not proof of simultaneous Cloudflare D1 execution.
- No production database or financial records were changed.


## Cancellation stock-restoration failure rollback — 2026-11-12

Added a production-shaped failure injection: a SQLite trigger suppresses the product stock restoration update while the cancellation transaction is in progress. The production sentinel then fails on the required non-null `order_events.order_id`, and the transaction rolls back the preceding order status transition. Assertions retain the pending order, original reserved stock, no cancellation event, and unchanged restock epoch ledger.

- Test commit: `9a792a5f2628db590da6728ec8aca8034ae9133e`.
- CI status was not yet reported at documentation time.
- SQLite failure-injection coverage only; no live D1 concurrency or production data mutation.


## Atomic order-creation batch: stock, order, and event — 2026-11-12

Added migration-backed SQLite tests mirroring the core production order-creation batch:
- Conditional stock decrement requires active/non-deleted product, sufficient quantity, merchant ownership, unchanged price/currency, and canonical identity.
- Order insertion is conditional on the preceding stock update affecting one row.
- The creation event is conditional on the order existing.
- A NOT NULL sentinel rejects the batch if the exact order and creation event cannot both be observed.

The success case commits stock decrement, pending order, and exactly one creation event. The injected failure case aborts creation-event insertion and verifies the entire transaction restores stock, removes the order, and leaves no event or restock-epoch mutation.

- Test commit: `414325d9048f3578f351eed266152b73ecdc7568`.
- CI status had not yet been published at documentation time.
- This is SQLite transaction/trigger coverage, not simultaneous Cloudflare D1 request-scheduling proof. Production reconciliation by stable idempotency key and exact payload remains separately implemented and requires its own failure-window tests.
- No production database or financial records were changed.


## Order-placement lost-ack replay evidence contract — 2026-11-12

Extracted the order replay decision into `assessOrderPlacementReplay` and wired both the early existing-key path and the post-batch concurrent-key reconciliation path to the same contract.

A replay is confirmed only when:
- The immutable request identity matches every persisted request field (product, customer name/phone/address, quantity, referral code, customer account, route ID).
- The order is attached to a merchant.
- The exact creation audit event is present.
- A stockout-routed order has its route snapshot; non-routed orders do not require one.

The test suite now covers the successful lost-ack replay case, absent creation event, absent route snapshot, missing merchant ownership, non-routed replay, and mismatched payload. This reduces drift between initial retry and concurrent-key reconciliation paths.

- Contract commit: `ebd3128dbb8ab40318a548590962558b38773592`.
- API integration commit: `35bd9a730b3c59016612cd9ea9f1d10c7c7a9c7b`.
- Regression test commit: `02138f77a70fa53df849ad155c1857e454f1dd06`.
- This validates replay-decision logic and static API wiring; it does not simulate a real D1 lost-ack network boundary or simultaneous sessions.
- No production database or financial records were changed.


### Lost-ack execution-window regressions — 2026-11-12

Extended order idempotency tests to exercise the generic D1 batch/readback boundary with order-specific durable evidence:
- Batch mutates durable order evidence and decrements stock, then throws to simulate acknowledgement loss after commit. Primary readback returns the stored order; the shared replay contract confirms the exact request and required evidence, while stock remains decremented once.
- A pre-commit rejection with empty readback does not report success and leaves stock unchanged.
- If both the batch and primary readback fail, the outcome is `unavailable` and the caller must fail closed.

- Test commit: `2273760c8ebd0ae01954adb278be9f6ed8ede1df`.
- This composes the existing generic batch/readback helper with order-specific replay evidence; it is still a deterministic fault-injection test, not an actual Cloudflare D1 network interruption or production session test.


### Full route-snapshot replay verification — 2026-11-12

Strengthened the idempotency readback projection for routed orders. A route snapshot is now considered complete only when the persisted evidence confirms:
- Snapshot joins its chain and terminal hop, with hop count in the supported 1–3 range.
- Snapshot root merchant/product, canonical identity, and manufacturing year match the immutable chain.
- The order product, merchant, and canonical identity match the terminal hop receiver.
- The terminal hop is present as the final snapshot child with matching chain, sequence, and hop ID.
- Child-hop count equals the declared hop count, with minimum sequence 1 and maximum sequence equal to hop count. The migration's append-only child rows and insert-time contiguous-parent trigger supply the remaining sequence integrity.

Both the early idempotency lookup and the post-batch concurrent-key reconciliation use the same SQL evidence projection and the same replay decision helper. Non-routed orders remain exempt from route-snapshot requirements.

- Contract tests: `1988f3d46ff877e0a57e8c911dffa07d0313ec3a`.
- API projection: `698e2620e0eaec645bc43dd7d143683e2343fb9a`.
- The query verifies persisted structural evidence; it does not independently re-prove historical route authorization or run against production D1.
- No production or financial data was modified.


The route-snapshot SQL predicate was centralized as `ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL` so the API and migration-backed SQLite test execute the same expression. The route migration regression now confirms a complete one-hop snapshot passes and a snapshot header with no ordered child hop fails.

- Shared predicate commit: `0106f434132d3ce382ab099c2278cd71061f16c4`.
- API reuse commit: `c9f74622da155b12c2b428ff1e26501bdc3651c7`.
- Migration-backed SQL regression commit: `134c1feaa873dc201f1780260597e97967ea9d29`.
- The SQLite regression checks the actual migration schema and shared predicate; it is not a live D1 session/concurrency test.


### Route replay bound to the immutable legacy intent — 2026-11-12

The complete-snapshot predicate now also requires an exact join from the order's immutable route intent to the legacy route-to-hop compatibility link:
- The route intent belongs to the same order and carries the same order idempotency key.
- Its original product/merchant match the snapshot root.
- Its receiving product/merchant match the order terminal.
- Canonical identity and manufacturing year agree across intent, snapshot, chain, and legacy route.
- The legacy route link resolves to the exact snapshot chain and terminal hop.

This closes a lineage gap where a structurally complete snapshot could otherwise be disconnected from the route ID actually selected by the order. The replay evaluator also rejects an orphan snapshot when no route intent exists, rather than treating a NULL route ID as proof that the order was non-routed.

Regression coverage includes a valid one-hop intent/link/snapshot, a valid two-hop chain with a partial child set rejected until the terminal child is inserted, a structurally complete orphan snapshot rejected without intent/link, plus pure replay-evaluator tests for orphan and mismatched route evidence.

- Route-intent/legacy-link fixture commit: `b670d84aa23ef82e5177882baf2493b0cedd3dea`.
- Replay evaluator orphan guard: `6d52524275927e710df14512fb564159ed6800e4`.
- API readback projection: `a4b7ce5a25a581f38521d4181c140b29780c9dac`.
- Pure evaluator regressions: `b67f266504288fc0648ce78d6378d114690d297b`.
- Migration-backed orphan-link regression: `4dc5d3bec91c690008d918627a72c00d25b2a8b5`.
- The test proves the migration-backed SQLite lineage and shared predicate; it does not establish production D1 concurrency or inspect production rows.
- No production or financial data was modified.


A final fail-closed refinement distinguishes a truly non-routed order from an orphaned snapshot:
- Readback now projects both `has_any_route_snapshot` and `has_complete_route_snapshot`.
- If no route intent exists, any snapshot row is rejected as orphan evidence.
- If a route intent exists, its snapshot must pass the full route/chain/hop/legacy-link predicate.
- Both the initial and post-batch concurrent readback result types carry the same evidence fields.

- Evaluator guard: `6d52524275927e710df14512fb564159ed6800e4`.
- API evidence projection: `a4b7ce5a25a581f38521d4181c140b29780c9dac`.
- Evaluator regression tests: `b67f266504288fc0648ce78d6378d114690d297b`.
- Migration-backed orphan snapshot regression: `4dc5d3bec91c690008d918627a72c00d25b2a8b5`.
- Concurrent readback type completion: `0a7eb049345e8e8d7f50c7b45c6697922902402f`.


### Exact creation-event cardinality — 2026-11-12

Order replay readback no longer treats any single matching `created` event as sufficient when duplicate creation events exist. The SQL projection now reports valid creation evidence only when exactly one `order_events` row has `event_type='created'` for the order. The replay evaluator rejects zero, duplicate, or otherwise non-exact event evidence.

- API projection commit: `4e6192ef6cb1516a853afb4a075e85e5e5a97346`.
- Duplicate-event evaluator regression: `56b8fb78b83da8f5cd32b72fe7cd2dcdeae14bc7`.
- This is an evidence-cardinality check; it does not mutate or repair duplicate historical events.


The creation-event cardinality expression is now centralized as `ORDER_PLACEMENT_EXACTLY_ONE_CREATED_EVENT_SQL` and reused by both order replay readback queries. A migration-backed SQLite regression proves one creation event yields valid evidence while a duplicate creation event is rejected.

- Shared SQL predicate: `05309ca0c880bcb29ed0542a5be62fa5f11b6ece`.
- API reuse: `7f730600666b8d5f1972dfa5cffd735e99c4e962`.
- Migration-backed cardinality test: `ddc821673b535fc14f6ad790b2f6ac066309603c`.


### Initial order-creation success uses the replay evidence contract — 2026-11-12

A review of the successful first-attempt path found it was weaker than the idempotent replay paths: after the atomic batch, it previously confirmed only the exact creation-event ID and merchant-owned order row before returning success. That did not independently evaluate the full route snapshot/intent lineage predicate used by retry readback.

The initial post-batch readback now projects the same immutable order identity, route intent ID, complete route snapshot predicate, orphan-snapshot indicator, and exact-one creation-event cardinality. It passes that evidence through `assessOrderPlacementReplay` before returning success. Incomplete or mismatched evidence fails closed and tells the user not to resubmit before reviewing the order.

- Initial success path evidence enforcement: `b04edfff0d0f261ddf488bc6441698ea1124a2c5` (CircleCI success).
- Readback row type narrowing: `7d49369deb82f6e650e18fdf0eb723c177edb2ad` (CircleCI success).
- Regression test that initial success and later replay require the same evidence: `1be1e35d8a3d2c5c2e7c99f2efd694f065883787` (CI pending at documentation time).
- No production database was accessed or changed. This validates application-level readback logic through CI, not real D1 simultaneous request scheduling.


The atomic order-creation batch's route-snapshot sentinel was strengthened as well. It now requires the exact generated snapshot ID to exist for the same order/idempotency key **and** requires the shared full route predicate to pass, including immutable route intent and legacy-hop link lineage. Previously the sentinel checked only snapshot child-hop count, which was weaker than the post-batch readback contract.

- Atomic batch guard: `fc1e4c32258d2cb5a3fe5339b58348f8dfd6ec95` (CircleCI success).
- The same shared SQL predicate is exercised against migration-created SQLite route fixtures, including orphan snapshot rejection.
- No production data or financial records were changed.


### Multi-hop legacy intent source is the terminal hop source, not the chain root — 2026-11-12

A semantic review of the two-hop fixture identified an important distinction: a legacy route row attached to the final hop records the *immediately preceding merchant/product* as its original/source pair. For a multi-hop chain, that pair is not the chain root. The replay predicate was corrected to require the intent's original product and merchant to match the terminal hop's `source_product_id` and `source_merchant_id`, while the snapshot root continues to match the immutable chain root. The legacy route row is independently matched to the intent and exact terminal-hop compatibility link.

This preserves the full lineage:
- snapshot root ↔ immutable chain root;
- terminal order product/merchant ↔ terminal hop receiver;
- route intent source ↔ terminal hop source (previous receiver in multi-hop routes);
- route intent receiver ↔ terminal hop receiver;
- legacy route ↔ exact terminal hop link;
- canonical identity and manufacturing year consistent throughout.

- Corrected terminal-hop source binding: `d410d7856176f08b3c68da45d09ff61b8e449a20` (CircleCI success).
- The migration-backed two-hop test asserts the snapshot is incomplete after only the first child hop and complete only after the exact second/terminal child is added.
- No production database or financial record was modified.


### Route snapshot idempotency key is bound to its order — 2026-11-12

The shared route-snapshot predicate now also requires the snapshot's own idempotency key to equal the deterministic key derived from its order: `order-route-snapshot:` + `orders.idempotency_key`. This prevents a structurally valid snapshot from being attached to the wrong order-attempt identity.

- Predicate update: `1375a51d66079bbdad823d0428306a8164c67112` (CircleCI success).
- Test fixtures now use the production key derivation: `b62f3aee149dcbe236875ec417287b530e6cb84e` (CircleCI success).
- SQL comparison parenthesized explicitly: `fd53b99e2f8e02815c4d8ea9a496602a9676d9cb` (CircleCI success).
- Added a migration-backed case with otherwise valid order intent, legacy hop link, snapshot and child hop but a mismatched snapshot key; it must be rejected: `15e528c82fde0087892dac20ab61e0ca7cca20d5` (CI pending at documentation time).


## Route snapshot child-hop sequence integrity — 2026-11-12

The shared order-placement replay predicate now independently verifies that every persisted snapshot child row points to a hop whose immutable chain sequence equals the child row's declared `sequence_no`. Previously, the predicate checked child-row count and the minimum/maximum sequence range; the migration's insert trigger enforced exact hop-to-sequence identity during ordinary writes, but the replay predicate did not independently re-check that identity if persisted child data were corrupted outside the guarded insert path.

Regression coverage uses a valid two-hop route snapshot, then deliberately removes the normal append-only/insert guards inside the isolated SQLite test fixture and reverses the two child hop IDs while retaining sequence values 1 and 2. The exact shared replay SQL now rejects that corrupted snapshot. The valid two-hop snapshot remains accepted before the corruption fixture is applied.

Commits:
- Shared predicate: `6051660`
- SQLite migration/replay regression: `2ca4bd2`

This is deterministic SQLite evidence against malformed persisted lineage. It does not prove Cloudflare D1 concurrent-session behavior or production data integrity. No production data or financial records were changed.


The same corruption fixture now also advances the affected test order to fulfilled, creates its allocation, and attempts to append fulfillment evidence. Migration 0146's independent `trg_stockout_route_order_fulfillment_evidence_valid` trigger rejects that evidence because the child hop IDs no longer match their declared sequence numbers. This verifies that both replay admission and fulfillment evidence admission independently fail closed on the malformed route snapshot.

Additional regression commit: `173ab45`. CircleCI status is pending until the workflow completes.


## Route snapshot parent-hop continuity — 2026-11-12

The replay predicate now independently verifies parent lineage for every snapshot hop: sequence 1 must have no parent, and every later hop's `parent_hop_id` must equal the immediately preceding snapshot hop ID. This closes the remaining reliance on the original hop-insert trigger when evaluating a persisted snapshot after an out-of-band corruption scenario.

The SQLite regression fixture first proves that the fulfillment-evidence trigger rejects reversed child-hop IDs. It then restores child ordering, deliberately changes the terminal hop's parent pointer to itself after dropping the normal immutable trigger in the isolated fixture, and confirms that the shared replay predicate rejects the resulting cycle.

Commits:
- Replay predicate: `fc0ec1d`
- Parent-cycle regression: `848123e`

The test remains a deterministic SQLite adversarial fixture, not a Cloudflare D1 concurrency or production-corruption test. No production or financial data was modified.


## Settlement attribution parent-hop verification — 2026-11-12

Extended the parent-hop continuity check beyond order replay and fulfillment evidence into the read-only settlement attribution resolver. Each participant row now exposes the persisted `parent_hop_id`; the resolver requires the first hop to have no parent and every later hop to point to the immediately preceding verified participant hop. This prevents a malformed chain from being accepted for horizontal beneficiary attribution merely because product and merchant transitions still appear contiguous.

Regression coverage starts from a valid two-hop A→B→C order and settlement attribution, deliberately bypasses the immutable hop trigger in the isolated SQLite fixture, changes the terminal hop's parent pointer to itself, and confirms the attribution resolver returns `invalid_route_evidence`.

Commits:
- Settlement resolver: `70dfbb2`
- SQLite regression: `5598efa`

CircleCI results are tracked independently per commit. The test does not establish concurrent Cloudflare D1 behavior or authorize financial mutation.


## Horizontal entitlement commit barrier and exact readback — 2026-11-12

A settlement could previously validate the transaction reward and route-role rows without independently verifying that the corresponding append-only `stockout_horizontal_entitlements` row had materialized. That ledger is the durable three-entitlement counter per merchant, canonical product, and restock epoch, so its absence must never be treated as a successful settlement.

Changes:
- `0178_horizontal_entitlement_required_for_settlement_commit.sql` adds a BEFORE COMMIT status-transition guard. Every v2 transaction reward must carry the horizontal-entitlement requirement, identify exactly one matching source participant in its eligibility snapshot, and have one entitlement row matching reward/allocation/order/beneficiary plus source product, canonical identity, restock epoch, chain, hop, order snapshot, and fulfillment evidence.
- `referral-settlement-writer.ts` now derives the exact expected entitlement rows and includes them in primary-session exact readback. A settlement is not reported as successful or repeated unless the entitlement ledger matches the expected rows.
- Regression test removes the entitlement AFTER INSERT materializer in an isolated SQLite database while leaving reward admission in place. The commit barrier rejects the final transition and the atomic batch rolls back the settlement header, rewards, reclassifications, and reserve consumption.

Commits:
- Commit barrier migration: `5e861f8` — CircleCI passed.
- Exact entitlement readback: `d953bda` — CircleCI passed.
- Missing-materializer rollback regression: `79287fb` — CircleCI passed.

This is local SQLite migration/transaction evidence. It does not prove Cloudflare D1 multi-session contention semantics or authorize historical financial writes or payout.


The regression was extended to cover both sides of the barrier in one isolated database: a valid one-hop settlement first commits and its exact entitlement row is confirmed by the writer's readback; a second independent order on the same merchant/product/restock epoch then runs after the entitlement materializer is removed. The second settlement is rejected and all its rows and reserve consumption roll back, while the first entitlement remains intact.

Extended test commit: `2ea1b5d` — CircleCI passed.


The retroactive descendant-family guard test now also reads migration 0178 and asserts that the settlement commit barrier binds each reward to its exact source participant and entitlement lineage. Test commit: `6262032` — CircleCI pending at documentation update.


## Exact legacy route identity in horizontal entitlement — 2026-11-12

A further audit of migration 0174 found that the entitlement table stores `route_id` as the legacy `stockout_referral_routes.id`, while the resolver's compatibility field `routeId` is intentionally the hop identity (`h.id`). The prior exact-readback implementation did not include the entitlement's `route_id`, and the settlement commit barrier did not independently bind that field to the route linked to the same chain/hop.

Correction:
- The verified route participant now carries a separate `legacyRouteId` from the already-joined `legacy_route.id`; the existing hop-compatible `routeId` field remains unchanged.
- Attribution snapshots preserve both identities, preventing a schema-v2 compatibility field from being silently reinterpreted.
- The entitlement writer uses `legacyRouteId` when constructing the expected entitlement row, and exact primary readback now selects and compares `route_id`.
- Migration 0178 now requires the entitlement's `route_id` to match both the snapshot participant's `legacyRouteId` and the persisted `stockout_route_legacy_hop_links` row for the exact chain/hop.

Commits:
- Resolver identity: `544915f` — CircleCI passed.
- Snapshot identity: `5785671` — CircleCI passed.
- Writer readback identity: `dc84b6c` and `b18b0f7` — CircleCI passed.
- Commit barrier route-link check: `be80016` and `042540a` — CircleCI passed.
- Snapshot/resolver regression coverage: `35c00d1` and `de9cba5` — CircleCI passed.
- Static migration guard coverage: `775c3a4` — CircleCI pending at documentation update.

This keeps hop identity and legacy route-record identity distinct. No historical records, balances, or production data were modified.


The commit barrier was tightened once more so the JSON participant that proves the entitlement must also carry the exact reward `order_id` and `allocation_id`; matching merchant/product/epoch/hop facts from a different order or allocation cannot satisfy the guard. Migration commit `b485051` and static regression commit `1e577c5` were pending CircleCI at documentation time.


## Legacy route ↔ hop cardinality and guard cleanup — 2026-11-12

The source migration 0146 defines `stockout_route_legacy_hop_links.route_id` as the primary key and `hop_id` as unique. Therefore the compatibility relation is one-to-one: a legacy route row cannot be rebound, and a hop cannot resolve to multiple legacy route rows. The resolver joins through this table and verifies the legacy route's merchant/product/canonical/year/restock-epoch evidence before emitting `legacyRouteId`.

A source review of migration 0178 also found a duplicated identical `EXISTS` predicate for the same chain/hop/route link. It was redundant rather than a behavior change; it has been removed. A static regression now asserts the guard contains exactly one such route-link predicate and that migration 0146 retains the one-to-one primary/unique constraints.

- Migration cleanup `280a663`: CircleCI passed.
- Duplicate-predicate regression `c3c24ca`: CircleCI passed.
- One-to-one schema assertions `c6ae610`: CircleCI passed.
- Corrected test-path commit `39ad637`: CircleCI pending at documentation time.

No production data or financial rows were changed.


## Independent persisted-lineage verification at settlement commit — 2026-11-12

The prior 0178 barrier checked the entitlement's route link and matched its IDs against the reward's JSON snapshot. I strengthened it so the commit guard independently reconstructs the proof from persisted relational rows rather than trusting the snapshot alone.

For every transaction referral reward, the guard now requires:
- A fulfillment-evidence row matching the exact reward allocation and order, and the exact entitlement snapshot.
- The snapshot's chain and child-hop row to match the entitlement chain/hop.
- The immutable hop's sequence to equal the snapshot child sequence.
- The hop's source merchant, source product, canonical product and restock epoch to equal the entitlement beneficiary and identity.
- The one-to-one legacy route link to resolve the same hop and route record.
- The legacy route's source and receiving merchant/product, canonical product, manufacturing year and restock epoch to match the hop, with verified identity, zero original stock, at least three confirmed fulfilled sales, and an eligible route state.
- The reward's JSON participant to agree on beneficiary, order, allocation, legacy route ID, source product, canonical identity, epoch, chain, hop, snapshot, fulfillment evidence and sequence.

This is an independent commit-time guard; the writer's primary exact readback remains a second check after commit. It does not implement financial reversals or establish production D1 concurrency.

Commits:
- Relational fulfillment/snapshot/hop/route reconstruction: `269b593` — CircleCI passed.
- Static guard coverage: `2c9cf79` — CircleCI passed.
- Snapshot sequence and route endpoint binding: `71e6d82` and `670c713` — CircleCI passed.
- Final static sequence/endpoint assertions: `587af3e` — CircleCI pending at documentation time.

The migration cleanup and one-to-one legacy-link tests from the preceding section also passed. No production database or financial records were modified.


## Referral reward reversal state is fail-closed pending compensating workflow — 2026-11-12

A source audit found that the reward tables define `cancelled` and `reversed` statuses, while the reviewed commerce API and settlement writer contain no referral reward reversal/refund/chargeback writer. The settlement header and actor audit ledger are immutable commit evidence, not a post-settlement compensating ledger. A status-only update could therefore imply a reversal without a corresponding audited compensating event.

Migration `0179_block_unverified_referral_reward_reversals.sql` now blocks transitions of both `referral_tree_rewards` and `transaction_referral_rewards` into `cancelled` or `reversed` until a separately approved compensating workflow exists. It does not change held reward records, move money, alter reserve balances, or modify horizontal entitlement rows.

Regression coverage:
- The successful horizontal settlement fixture attempts both direct `reversed` and `cancelled` status updates; both must abort, reward status remains `held`, and the corresponding horizontal entitlement remains present.
- Static migration coverage asserts both reward-family guards are installed.

Commits:
- Migration `dd9c028` — CircleCI passed.
- Horizontal status/entitlement regression `b9f93e2` — CircleCI pending at documentation time.
- Static guard coverage `9630f8b` — CircleCI pending at documentation time.

Important limitation: this is a fail-closed safety barrier, not a completed reversal feature. A future design still needs the compensating entry semantics, partial/full reversal rules, actor/provider evidence, idempotency, reserve/destination accounting treatment, and legal review. Paid-out reward recovery remains outside this barrier. The horizontal entitlement slot remains consumed until genuine restock, regardless of any future financial reversal.


The vertical referral settlement fixture now also attempts both forbidden status-only transitions (`reversed` and `cancelled`) against a real held tree reward and verifies that it remains held. This complements the horizontal fixture and covers both reward families at runtime. Test commit: `2144bd9` — CircleCI pending at this documentation update.


A second bypass was closed in migration `0179`: the same `cancelled`/`reversed` statuses are now blocked on INSERT as well as UPDATE for both reward families. This prevents a caller from creating a reward already marked reversed without a compensating workflow. Static assertions now require all four insert/update guards. Commits `2f21bd7` and `aa2b753` were pending CircleCI at this update.


Runtime coverage now also attempts to INSERT already-`reversed` reward rows by selecting the exact facts from existing committed held rewards. Both vertical and horizontal reward families must reject these inserts through migration 0179, proving that the guard covers creation as well as later status mutation. Commits `98ff0c4` (vertical) and `509ac5c` (horizontal) were pending CircleCI when recorded.


The reversal guard was extended to freeze any already-`cancelled` or `reversed` reward as a terminal state, preventing a later status-only reset from reopening it. Migration commit `c9fc9b1` and static trigger coverage `09123dd` both passed CircleCI. Runtime insert rejection tests also passed: `98ff0c4` and `509ac5c`.


Terminal-state runtime tests were added for both reward families. Each fixture simulates a legacy row already marked `reversed` (by temporarily removing only the transition guard), then verifies that the terminal-state trigger rejects reopening it to `held`. The horizontal case also confirms its consumed entitlement remains present. Commits `386163b` passed CircleCI; `84d9205` was pending at documentation time.


## Compensation architecture contract recorded — 2026-11-12

The detailed design-only contract is now recorded in `docs/PDSE-REFERRAL-REWARD-COMPENSATION-DESIGN-20261112.md`. It preserves original settlement/reward/audit/route facts, requires append-only compensation evidence and balanced accounting legs, defines idempotent atomic processing and exact readback, and explicitly blocks implementation until payout evidence, refund allocation, held-versus-paid treatment, chargeback outcomes, and legal/finance decisions are resolved. It authorizes no financial mutation.


## Vertical referral payout-state guard gap closed — 2026-11-12

A full-history correction found that migration 0066 already installed insert/update guards for both vertical `referral_tree_rewards` and horizontal `transaction_referral_rewards`, blocking `eligible`, `payable`, and `paid`. The initial assessment overlooked the earlier vertical gate. Migration 0180 reused the existing vertical trigger names and its first draft therefore needed a replay-safety correction. Commit `4019313` now explicitly drops and recreates those triggers; it does not add a new payout policy. Runtime coverage attempts all three vertical payout states on both UPDATE and INSERT. Commits `a41c1b8` and `a2308df` passed CircleCI; full-history replay regression `1327225` is pending.

This is a payout safety guard, not payout implementation. The compensation design and unresolved payout evidence remain documented in `docs/PDSE-REFERRAL-REWARD-COMPENSATION-DESIGN-20261112.md`.


Correction: payout protection for vertical rewards predates migration 0180 and was present in migration 0066. Treat 0180 as a replay-safe trigger refresh after commit 4019313, not as closure of a previously unguarded payout path.