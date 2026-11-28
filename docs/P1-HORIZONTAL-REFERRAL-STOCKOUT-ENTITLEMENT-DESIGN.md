> **ACTIVE HORIZONTAL ELIGIBILITY DESIGN — SUBORDINATE TO CANONICAL POLICY (2026-11-27).** This document remains the detailed stockout-episode and three-entitlement eligibility contract. The 20% independent horizontal pool, merchant-only attribution, no cross-transfer and Budget Surplus disposition are governed by [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md).

# P1 Horizontal referral eligibility and stockout entitlement design

**Date:** 2026-11-07  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Owner policy approved; stockout episode/restock persistence and fulfillment-time eligibility decisions are implemented on the active branch. V2 held-reward integration is verified locally; V3 remains opt-in/unactivated, and hosted D1 concurrency plus full V3 financial acceptance remain open.

## Controlling owner policy

This is ordinary horizontal referral eligibility, not compensation and not an additional reward.

1. A merchant must have at least three prior fulfilled sales of the exact canonical product to qualify for horizontal referral commission.
2. While the merchant has stock, the merchant remains eligible under the ordinary horizontal route rules.
3. Once the merchant's stock is exhausted, the merchant remains eligible for only the next three qualifying horizontal referral entitlements for that same product.
4. After the third entitlement, the merchant is ineligible for further horizontal referral commission for that product until stock is replenished.
5. Explicit replenishment restores eligibility. A later stockout starts a new allowance of three entitlements.
6. The rule applies to every merchant who runs out of stock, whether the merchant is the first route origin or a later prior merchant in a multi-hop route.
7. The final executing merchant remains excluded from horizontal referral rewards. This rule does not change the vertical registration-referral path, Association eligibility, or the separate maximum-three route-attempt limit.

## Two independent counters

- **Prior-sales qualification:** count persisted fulfilled orders for the merchant and exact canonical product. The merchant must have at least three before becoming an eligible prior merchant.
- **Post-stockout entitlement allowance:** count distinct qualifying horizontal referral entitlements already committed for that merchant/product in the current stockout episode. Counts 0, 1, and 2 allow the next entitlement; count 3 rejects the next one.

The route-attempt counter is a third, separate mechanism. It governs how many route edges may be created for a source listing. It must never be reused as the commission-entitlement counter.

## Entitlement event definition

One entitlement is one successfully fulfilled order/allocation for which:
- the merchant appears as an eligible prior merchant in that order's immutable, verified horizontal journey;
- the merchant is not the final executing merchant;
- the exact canonical product identity is verified and matches the route;
- the merchant passed the three-prior-sales threshold;
- the merchant passed the current stock/stockout-episode allowance at the entitlement decision point; and
- one held horizontal reward line is committed for that merchant/order/allocation.

A route creation, route attempt, notification, pending order, cancelled order, or mere journey hop is not an entitlement. A multi-hop order can create one entitlement for each eligible prior merchant, but never more than one entitlement for the same merchant in the same order. The event must be idempotent on order + allocation + merchant + canonical product + stockout episode. A replay must return the existing result and must not increment the counter again.

## Stock episode and replenishment source of truth

The active commerce API currently:
- sets initial stock when a product listing is created;
- decrements stock when an order is placed/reserved;
- restores reserved stock when an order is cancelled;
- has no dedicated merchant stock-restock/update operation or append-only restock event.

Therefore the policy cannot yet be integrated safely. The implementation needs:
- an authenticated merchant stock-restock operation with positive quantity and idempotency key;
- an append-only inventory event recording actor, merchant, product, canonical identity, quantity delta, before/after stock, event kind, source order where relevant, and timestamp;
- a durable stockout episode identity for merchant + exact canonical product;
- a restock event that closes the prior episode and starts the next episode sequence; and
- a horizontal entitlement record bound to the exact episode and the fulfilled order/allocation.

Cancellation stock restoration is a reversal of a reservation, not merchant replenishment. It must not close the stockout episode or reset the three-entitlement allowance. If cancellation temporarily restores positive available stock, the merchant may be eligible while stock is positive only if the episode allowance has not already been exhausted. If the count is already three, the merchant remains ineligible even with positive restored stock until explicit verified replenishment closes the episode. If stock reaches zero again without explicit replenishment, the same episode allowance resumes.

## Exact-product inventory scope

Sales and eligibility are scoped to the exact canonical product, not the product title, price, category, or a fuzzy similarity score. The current route model is listing-based while sales qualification is canonical-identity-based. Before implementation, inspect whether a merchant can hold multiple active listings for the same canonical identity. If so, determine the authoritative aggregate sellable stock across those listings; do not mistake one empty listing for merchant-wide stockout while another exact-identity listing still has stock. Unverified/missing canonical identity must fail closed.

## Settlement integration requirements

- Filter the persisted prior route merchants through this eligibility policy before horizontal equal-share allocation.
- Divide the horizontal pool equally among eligible prior merchants only. If none qualify, preserve the horizontal component's existing held/surplus policy; do not move value to the vertical mechanism.
- Each eligible merchant receives at most one horizontal entitlement per fulfilled order.
- The eligibility snapshot must include policy version, order/allocation IDs, canonical product ID, merchant ID, route hop identity, prior fulfilled-sales evidence, stock state, stockout episode ID, entitlement count before the decision, and replenishment/episode evidence.
- Create the held reward and entitlement event atomically with the V3 settlement ledger and reserve reclassification. Do not count an entitlement merely because a pure plan or preview exists.
- Historical V1/V2 rows retain their historical interpretation. New eligibility policy must be versioned and applied only to new eligible events; no historical rewrite or payout reinterpretation.
- The final executing merchant exclusion and existing horizontal equal-share/remainder behavior remain unchanged.

## Required acceptance tests

1. Two prior fulfilled sales reject; exactly three allow.
2. In-stock merchant remains eligible regardless of the exhausted counter from a prior episode.
3. With stock zero, pre-entitlement counts 0, 1, and 2 allow; count 3 rejects.
4. The fourth entitlement is rejected and does not create a reward or counter row.
5. A genuine merchant restock closes the old episode; a later stockout opens a new episode with count zero.
6. Cancellation restoration does not close/reset the episode.
7. Repeated fulfillment/settlement replay creates one entitlement only.
8. Two different customers reusing the same route edge count as separate orders, each subject to the remaining allowance.
9. Multi-hop journey evaluates each prior merchant independently; the final executing merchant receives no horizontal referral reward.
10. One ineligible prior merchant does not block other eligible prior merchants; equal-share allocation is recomputed over the eligible set only.
11. Missing/ambiguous identity, missing episode, unverified restock, inconsistent stock snapshot, or failed entitlement ledger write fails closed and leaves the relevant horizontal pool held.
12. If a merchant has multiple active listings for the same canonical identity, the route/stockout decision uses the verified merchant-level sellable inventory rather than a single empty listing.

## Safe implementation sequence

1. Complete the migration-file/prefix and product inventory schema inventory. Do not guess a migration number; the branch has historical duplicate-prefix conflicts.
2. Define the authoritative inventory event and stockout episode model, including the explicit restock endpoint and cancellation-restoration distinction.
3. Add the idempotent horizontal entitlement ledger and database guards on a populated disposable local D1 database.
4. Extend the trusted horizontal journey loader to return per-hop stockout episode and sales evidence from persisted route rows.
5. Filter eligible prior merchants through the pure policy evaluator and feed only that verified set into the horizontal equal-share planner.
6. Persist entitlement events and held reward lines atomically with V3 settlement/reclassification; add replay/read-back, concurrency, rollback, and conservation tests.
7. Wire preview only after persistence and evidence are complete. Keep payout, reserve release, production migration, merge, and deployment disabled until separate acceptance.

## Current implementation evidence

- Pure policy evaluator and ordered beneficiary resolver: `src/lib/commerce/horizontal-referral-eligibility.ts`; tests: `tests/horizontal-referral-eligibility.test.ts`.
- Migration `0162_merchant_product_stockout_episodes_and_restock_events.sql` creates append-only `merchant_product_restock_events` and merchant/canonical-product `merchant_product_stockout_episodes`. It opens episodes only when aggregate stock reaches zero, closes them only on explicit restock/new-listing stock evidence, and distinguishes cancellation restoration from replenishment.
- Authenticated restock API: `src/lib/api/inventory.functions.ts` (`restockMerchantProduct`), with ownership checks, safe integer bounds, idempotency, atomic stock/event writes, and exact replay reconciliation.
- Migrations 0163/0164 add the per-order/per-merchant horizontal eligibility decision ledger, immutable allocation snapshots, and database guards over order, allocation, route-hop, verified identity, prior sales, aggregate stock, active episode, count-before and entitlement sequence.
- Fulfillment persists one decision for each verified prior merchant in the journey, excluding the final executor. V2 held-reward materialization consumes the persisted eligible set; the V3 path remains opt-in and is not the active default settlement path.
- Migration/Worker RPC tests cover aggregate stock depletion, cancellation restoration, explicit restock, episode reset, immutable evidence, replay, three entitlement slots, fourth-attempt rejection, and multi-hop per-merchant eligibility.
- Exact local Worker/D1 RPC verification passed on code/test head `6f55e9632cf6ba25ae07a0b8867bdb192b02d187`; later exact-head checkpoints are recorded in this document and the execution register.
- **Remaining gates:** hosted D1 concurrent-writer/isolation tests, independent financial/legal review, and complete V3 vertical-merchant / vertical-customer / horizontal mechanism-ledger and reserve acceptance. No payout, reserve release, production migration, or deployment is authorized.


## Clarification — cancellation restoration after allowance exhaustion

The stockout episode remains open until an explicit merchant restock event. If cancellation restores reserved stock during that episode, the counter is preserved. The merchant may be eligible while positive stock is available only if the three-entitlement allowance has not already been exhausted. If the counter is already three, the merchant remains ineligible even when cancellation temporarily makes stock positive; only explicit verified restock closes the exhausted episode and resets the allowance. The pure evaluator and regression tests now enforce this distinction.


## Active source integration findings — 2026-11-07

- The stockout route-creation path already requires at least three persisted fulfilled sales for the exact canonical product for each route origin merchant. In a multi-hop route, each prior merchant is the origin of its own route edge and therefore passes this route-creation gate.
- The route record stores route-time stock and fulfilled-sales snapshots. The journey-hop table stores the ordered product/merchant/canonical identity handoff, but the current fulfillment availability loader reads the hop rows and derives prior merchants without loading a per-beneficiary stockout episode or post-stockout entitlement count.
- The current loader returns only route-valid / transaction-available / evidence-verified booleans. The legacy settlement planner receives the derived merchant IDs as eligible recipients; it does not apply the new three-entitlement allowance.
- Route edges are reusable across different customers. Therefore route-attempt count cannot represent horizontal entitlements: one route edge may produce many separate fulfilled orders, and each order must consume at most one entitlement for each eligible prior merchant.
- The existing route-creation three-sales guard is necessary but not sufficient for the new settlement contract. The new immutable policy snapshot and per-order entitlement ledger must bind the three-sales evidence, episode identity, and remaining allowance to each reward decision.


## Pure beneficiary resolver checkpoint — 2026-11-07

The pure policy layer now also exposes resolveEligibleHorizontalRouteReferrers. It accepts only the already-verified ordered prior merchants and a one-to-one evidence record for each participant, rejects the executing merchant, duplicate or non-route identities, missing evidence, and non-contiguous hop indexes, and returns the eligible merchant IDs in route order with a reason for every decision. The policy version constant is horizontal-referral-eligibility-v1.

The dedicated tests are in tests/horizontal-referral-eligibility.test.ts. Exact active-branch head e21a11c404563cf766438c0cbc0c5d15b3f49424 passed CircleCI verify.

This remains a pure policy/beneficiary filter. It is not connected to the database loader, V3 planner/writer, persisted stockout episodes, or entitlement counter.


### Inventory stockout/restock foundation — 2026-11-07

- [x] Added migration 0162_merchant_product_stockout_episodes_and_restock_events.sql.
- [x] Added aggregate merchant/canonical-product stockout episodes, legacy zero-stock backfill with at least three fulfilled sales, immutable restock events, and close-only-on-explicit-restock guards.
- [x] Added merchant restock API with ownership checks, idempotent replay, safe integer limits, and atomic stock/event write.
- [x] New product listings with positive initial stock are recorded as stock additions and close any open episode for that verified merchant/product.
- [x] Route creation and route discovery now require a live merchant-level stockout episode; one empty listing cannot trigger a route while another non-deleted same-identity listing has stock.
- [x] Added migration tests for aggregate stock, cancellation restoration, explicit restock, next episode numbering, immutable event evidence, and legacy backfill.
- [x] Extended D1 smoke checks for tables and trigger guards.
- [x] Exact CircleCI verify passed for branch head 96354329eed255292e2742fcea3e6ab59bb4efe6.
- [ ] Next: capture each prior merchant's eligibility snapshot at order fulfillment and append one idempotent entitlement event per eligible merchant/order/active episode; then consume only the verified eligible set in the V3 horizontal pool.


## Current implementation reconciliation — 2026-11-07

This section supersedes the earlier "pure evaluator only" and "no restock API/episode ledger" status statements above.

- [x] Migration 0162 and the active `restockMerchantProduct` API provide merchant-level canonical-product stockout episodes and explicit, idempotent restock evidence.
- [x] Migration 0163 adds `horizontal_referral_eligibility_decisions` and immutable allocation-level eligibility snapshot fields.
- [x] Migration 0164 guards the snapshot and each decision against persisted order, allocation, verified identity, route-hop, sales, aggregate stock, open episode, count-before, and sequence evidence.
- [x] The active fulfillment API now computes a decision for every prior merchant in the verified journey and persists the decisions/snapshot atomically with allocation and fulfillment.
- [x] The settlement preview re-loads and verifies the persisted snapshot and decision rows; only the eligible prior merchants are passed to the attribution planner.
- [x] Added tests for eligible-subset filtering, no eligible prior merchants, and duplicate/out-of-route identities in `tests/verified-referral-attribution-plan.test.ts`.
- [x] Exact branch head `a9c8e3c71ae3ce86663e736379a2cc6127be520d` passed CircleCI `ci/circleci: verify`. The first status poll showed failure; a later exact-SHA refresh showed success. The failure log was unavailable, so its cause is not inferred.
- [ ] Remaining gate is the full V3 three-path ledger/reserve integration and populated disposable-D1 concurrency/replay acceptance. The active API still uses the legacy two-component referral settlement planner; it does not yet activate separate vertical merchant, vertical customer, and horizontal V3 subpaths.
- [ ] No payout, reserve release, production migration, merge, or deployment.


## 2026-11-08 implementation update — persisted episodes, restock RPC, and fulfillment entitlement ledger

The earlier status line and safe-sequence steps above are historical planning checkpoints. The following implementation now exists on `fix/commission-reserve-terminal-states`:

1. **Stockout episodes and inventory evidence — migration 0162.** The schema has immutable append-only `merchant_product_restock_events` and merchant/canonical-product `merchant_product_stockout_episodes`. Stock depletion opens an episode only when aggregate stock across all non-deleted listings for that merchant/canonical product reaches zero. Explicit merchant-restock or new-listing-stock evidence closes the open episode. Cancellation stock restoration does not close it. A later depletion starts the next episode number. Backfill creates only a currently verified stockout episode after at least three prior fulfilled sales; it does not fabricate historical entitlement decisions.
2. **Authenticated restock endpoint.** `restockMerchantProduct` accepts an owner-owned active listing, a positive integer quantity, and a UUID idempotency key. The Worker updates stock and appends the matching immutable restock event in one D1 batch; the database trigger closes the exact open merchant/canonical-product episode. Exact replay returns the existing event, changed payload under the same key is rejected, and another merchant cannot restock the listing.
3. **Persisted eligibility and allowance — migrations 0163–0164.** `horizontal_referral_eligibility_decisions` stores the exact prior-sales count, aggregate stock, open episode, count-before, entitlement sequence, eligibility result/reason, route hop, order/allocation and immutable snapshot. Database guards independently re-check the fulfilled-order precondition, canonical identity, route membership, prior fulfilled sales, aggregate inventory, open episode, current count and next sequence. Unique constraints prevent duplicate merchant/order decisions and duplicate sequence numbers within an episode.
4. **Fulfillment integration.** The API evaluates each prior route merchant independently; the final executing merchant is excluded. The three-prior-fulfilled-sales threshold and exact canonical product identity are required. A stockout merchant can reserve at most three qualifying entitlement slots in that episode. The decision row is committed atomically with the allocation, held referral reserve, commission accruals, fulfillment transition and route evidence. This decision row is the durable *entitlement reservation event*; later owner-only materialization creates the held reward destinations, without releasing the source reserve or paying out.
5. **Settlement integration.** The V2 owner materialization reads the persisted eligible merchant set and records held `transaction_referral_rewards`; the V3 path binds the same decision snapshot into the V3 evidence/settlement plan. No entitlement is inferred from a route attempt, notification, pending order, or preview alone.
6. **Independent counters.** The maximum-three route-attempt limit remains separate from the three post-stockout entitlement slots. The prior-sales qualification count is a third independent measure. Restock closes the episode and resets only the next episode's entitlement counter; cancellation restoration does not reset it.

### Verification added

- `tests/merchant-product-stockout-episodes-migration.test.ts`: aggregate inventory depletion, cancellation restoration, explicit restock closure, new episode sequence, new-listing stock closure, immutable restock evidence, and non-fabricating legacy backfill.
- `tests/horizontal-referral-eligibility.test.ts`: three prior sales, in-stock eligibility, three post-stockout slots, exhausted fourth attempt, restock reset, cancellation behavior, exact product identity and fail-closed malformed state.
- `tests/referral-v3-horizontal-merchant-evidence.test.ts`: only verified prior route merchants, three-sale qualification, and missing/mismatched evidence rejection.
- `tests/referral-v3-fulfillment-settlement-sqlite.integration.test.ts`: multi-hop equal distribution across prior merchants only, with the final executor excluded, per-merchant eligibility, persisted sequence evidence, and V3 settlement readback.
- `scripts/test-http-rpc-security.mjs`: now exercises the real local Worker restock RPC, exact replay, altered-payload rejection, cross-merchant denial, and resulting episode closure.
- CircleCI `ci/circleci: verify` passed on exact code/test/RPC head `d8540df935b65752801bb4d5e6b0bb90ad847e85`: https://app.circleci.com/workflow/de17771a-13a9-417e-9137-2ff92e4958a0/job/9b30d3e2-c3bf-4060-bcb4-830e20563cde. This includes the full Bun suite, local Wrangler D1 migrations/smoke checks, Cloudflare Worker build, server transport checks, currency precision runtime check, and local Worker RPC security harness.

### Remaining release gates

Hosted D1 concurrency/isolation for simultaneous entitlement reservations and restock/fulfillment races remains unverified. The current evidence is local SQLite/Wrangler D1 and local Worker RPC, not production D1. No payout, reserve release, live-currency movement, or production deployment is enabled. V3 remains opt-in; V2 remains the default. Historical V1/V2 rows are not rewritten.


### Additional sequence-uniqueness regression — 2026-11-08

Added a direct migration-level regression proving that two different orders cannot reserve the same `entitlement_sequence` for one `stockout_episode_id`. The test isolates the unique database constraint from the evidence trigger, attempts two sequence-1 decisions for the same episode, expects the second insert to fail, and verifies the first reservation remains the only row. CircleCI passed on exact test head `065a79f76d08bb12f11ed6156478685fea4540ee`: https://app.circleci.com/workflow/4d17705f-cb51-497a-b28e-f99570c81fb6/job/32a2f0ce-29e5-48f4-aed1-ebd7ff8870bb. This proves the schema-level uniqueness invariant in SQLite; it is not a hosted D1 concurrency/isolation test.


### Concurrent restock idempotency race fixed — 2026-11-08

The new local Worker RPC race test exposed a real edge case: when two identical restock requests read the same pre-update stock, the losing D1 batch could return zero affected rows without throwing. The handler previously returned a false failure even though the winning request had already committed the exact idempotency event. The zero-change branch now performs the same exact idempotency readback as the exception branch; if merchant, product and quantity match, it returns the existing event as `repeated: true`. Changed payloads and other merchants remain rejected.

The Worker RPC harness now sends two identical restock calls concurrently with `Promise.all`, then replays the same payload, tries an altered quantity under the same key, and tries cross-merchant access. It verifies one stock increase, one immutable event, and closure of the correct episode. CircleCI passed on exact code/test/RPC head `cf167ebf9694f3637a021fe5f218dbbca4f4d1a8`: https://app.circleci.com/workflow/8f8ee02a-e94d-47d8-87d4-52c845ffcc7b/job/b03d33a8-d2db-4114-ab50-fdd62e4fd0d9. This is local Worker/D1-emulator concurrency evidence only; hosted D1 remains open.


### Fulfillment-time horizontal entitlement RPC evidence — 2026-11-08

Extended the local Worker RPC scenario for the actual A→B stockout checkout/fulfillment path. After the routed order is fulfilled, the harness reads the persisted `horizontal_referral_eligibility_decisions` row and verifies: the prior merchant A has exactly three prior fulfilled sales for the canonical product; the open stockout episode is recorded; count-before is zero; sequence one is reserved; the decision is eligible with reason `eligible_within_post_stockout_allowance`; and executing merchant B has no horizontal entitlement row. CircleCI passed on exact code/test/RPC head `d4b725ddd01f966bddb36c08681a78c4d9798e8d`: https://app.circleci.com/workflow/d7c1c17d-b965-4c6e-a841-0efe0185e3af/job/4fcdcece-bf06-4b44-adcf-8fda8ffbb378. This closes the local Worker fulfillment-evidence check for the first stockout entitlement; hosted D1 concurrency and the full three-slot/fourth-rejection sequence remain separate gates.


### Full three-slot / fourth-attempt Worker RPC proof — 2026-11-08

The local Worker RPC harness now drives repeated fulfilled A→B→C orders through the real V2-default path and reads the persisted decision ledger after each order. It proves the two prior stockout merchants have independent counters: A receives sequence 1 on the initial A→B sale, then A/B receive their own sequences 2/1 on the first A→B→C sale; subsequent routed sales advance the counters to 3 independently. On the next sale, A is rejected for a fourth entitlement while B receives its third; on the following sale, both A and B are rejected for a fourth entitlement. The final executing merchant C never appears as a horizontal beneficiary. All routed sales still fulfill; exhausted horizontal rewards are not fabricated. CircleCI passed on exact code/test/RPC head `2c248d10a30ceb07560c93e49c767fb8fe487886`: https://app.circleci.com/workflow/77f08652-bf40-4412-9ba6-90de2bf10289/job/4d39d10b-f7ca-4db1-8c8a-470798dac650. This closes the complete local Worker entitlement sequence regression; hosted D1 concurrent-writer isolation remains open.


### Fourth-attempt proof after V2 reward materialization — 2026-11-08

The full allowance regression was placed after the existing V2 owner materialization tests so that it proves the complete lifecycle: fulfillment-time decision reservations are consumed, then the owner materializes the held reward lines, then subsequent orders cannot create a fourth entitlement. The test verifies A's fourth attempt is rejected while B receives its third, followed by rejection for both A and B on their respective fourth attempts. It also preserves the distinction between an open stockout episode with positive restored stock (`eligible_in_stock`, but still consumes that episode's sequence) and an explicitly closed episode after a recorded restock. CircleCI passed on exact code/test/RPC head `6f55e9632cf6ba25ae07a0b8867bdb192b02d187`: https://app.circleci.com/workflow/8da9e2b3-3a17-490f-a1fb-470b04e35e69/job/0d7f5966-dfbb-46d8-85e9-6959d784de8c.
