> **DATED HORIZONTAL INTEGRATION AUDIT — POLICY AUTHORITY MOVED (2026-11-27).** This document records implementation gaps at its audit date. The current 20% horizontal merchant-only pool, independence from vertical, Budget Surplus fallback on verified absence, and evidence-hold behavior are defined in [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md).

# P1 Horizontal referral current integration audit

**Date:** 2026-11-07  
**Branch:** `fix/commission-reserve-terminal-states`  
**Audited head:** `a9c8e3c71ae3ce86663e736379a2cc6127be520d`  
**CI:** CircleCI `ci/circleci: verify` = success on the exact audited head.

## Owner policy

- A merchant needs at least three prior fulfilled sales of the exact verified canonical product to qualify as a horizontal prior referrer.
- The final executing merchant is excluded.
- While the merchant has sellable stock, the three-sale-qualified merchant remains eligible.
- Once aggregate merchant stock for that canonical product is depleted, the merchant can receive only three further qualifying horizontal entitlements in that stockout episode.
- The fourth is rejected. Eligibility resumes only after explicit merchant replenishment closes the episode; a later depletion creates a new episode and a fresh allowance.
- Cancellation restoration is not replenishment and does not close/reset an episode.
- This is ordinary horizontal referral eligibility, not a compensation ledger. It is separate from the maximum-three route-attempt limit, Association eligibility, and vertical registration referrals.

## Implemented source and schema

1. `migrations/0162_merchant_product_stockout_episodes_and_restock_events.sql`
   - Creates merchant + canonical-product stockout episodes and immutable restock events.
   - Opens an episode only when aggregate non-deleted stock transitions from positive to zero and the canonical identity is verified.
   - Uses aggregate inventory across all the merchant's active/non-deleted listings for that canonical identity.
   - Backfills only already-zero-stock, verified merchant/product pairs with at least three fulfilled sales. It does not fabricate historical entitlement rows.
   - Explicit merchant restock and a positive-stock new listing close the open episode. Cancellation stock restoration does not.
   - Route creation requires an open merchant-level episode and zero aggregate stock.

2. `src/lib/api/commerce.functions.ts`
   - Product creation records initial positive stock as a `new_listing_stock` event.
   - `restockMerchantProduct` authenticates the merchant, checks product ownership and stock bounds, uses an idempotency key, and batches the stock increment with the immutable restock event.
   - Fulfillment-time evidence loading queries each prior route merchant's fulfilled sales, aggregate canonical-product stock, open episode, and prior entitlement count.
   - Fulfillment writes one decision per prior merchant, including ineligible decisions, with the immutable allocation snapshot and the order fulfillment transition in the same batch.
   - The decision row binds the order, allocation, route hop, merchant, canonical identity, stock/sales evidence, episode, count-before, sequence, eligibility and reason.
   - Settlement preview re-reads the allocation snapshot and decision rows, verifies their digest and exact hop-order mapping, then passes only eligible prior merchants to the verified attribution planner.

3. `migrations/0163_horizontal_referral_eligibility_decisions.sql`
   - Adds the versioned allocation snapshot fields.
   - Adds the append-only per-order/per-merchant decision ledger.
   - Enforces at most one decision per order/merchant and one entitlement sequence 1–3 per merchant/product stockout episode.

4. `migrations/0164_horizontal_referral_eligibility_decision_guards.sql`
   - Requires a valid versioned snapshot for new-policy allocations.
   - Makes allocation snapshots and decision rows immutable.
   - Rechecks current order, allocation, verified identity, route hop, prior sales, aggregate stock, active episode, entitlement count and sequence at the database write boundary.

## Settlement behavior currently connected

- `buildVersionedVerifiedReferralAttributionPlan` accepts the persisted `eligibleHorizontalMerchantIds` filter and validates it as a unique subset of the verified journey's prior merchants.
- Only eligible prior merchants enter horizontal equal-share allocation; the final executing merchant remains excluded.
- If no prior merchant qualifies, the horizontal component remains separately accounted as transaction-referral surplus by the existing planner. It is not silently assigned to an ineligible merchant.
- New tests in `tests/verified-referral-attribution-plan.test.ts` cover a single eligible merchant, no eligible merchants, and duplicate/out-of-route eligibility identities.
- The migration tests cover aggregate stock depletion, cancellation restoration, explicit restock, new episode numbering, restock event immutability, legacy backfill, and schema guards.

## Remaining gaps — do not treat this as V3 financial activation

1. The active API's current settlement preview still calls the legacy two-component `buildVersionedVerifiedReferralAttributionPlan`; it does not call `buildReferralV3SettlementPlan`.
2. The active API currently loads one verified registration ancestry from the order's customer account. It does not load and settle a separate merchant registration ancestry path.
3. Current referral settlement schema and reserve reclassification still use the legacy `referral_tree` + `transaction_referral` components. They are not the dedicated V3 line ledger for `vertical_merchant`, `vertical_customer`, and `horizontal_merchant`.
4. The active settlement preview explicitly accepts the old referral channel versions V1/V2. V3 independent mechanism/subpath evidence and reserve conservation remain a separate integration gate.
5. No payout, reserve release, production migration, merge, or deployment is authorized by this audit.

## Required next acceptance

- Add a populated disposable D1 test that creates a real persisted journey and exercises three distinct eligible fulfilled orders for one prior merchant, then proves the fourth fails without creating a reward/decision sequence.
- Prove idempotent fulfillment replay does not consume a second sequence.
- Prove two simultaneous orders cannot claim the same episode sequence; the losing transaction must roll back completely and be safely retryable.
- Prove explicit restock closes the old episode and the next stockout opens a new episode with sequence 1; cancellation restoration must not reset it.
- Verify multi-hop decisions are independent per merchant and only the eligible subset is sent to equal-share settlement.
- Complete the separate V3 merchant/customer/horizontal mechanism ledger and reserve-balance/reclassification design before activating V3 settlement or any payout.

## Evidence

- Exact audited branch head: `a9c8e3c71ae3ce86663e736379a2cc6127be520d`.
- CircleCI exact-head status: success. The first status poll reported failure; a later exact-SHA refresh reported success. The failing step log was not available, so no cause is inferred.


## Database guard acceptance update — 2026-11-07

- Added `tests/horizontal-referral-eligibility-ledger-guards.test.ts`, an isolated SQLite harness that applies migrations 0163/0164 and exercises the actual decision-table insert trigger.
- It proves three sequential eligible episode entitlements are accepted; the fourth is persisted as ineligible with no entitlement sequence; a stale competing count cannot claim an already-consumed sequence and its order transition rolls back; replay cannot create a second decision; and a new episode restarts at sequence 1.
- The harness is a focused migration-trigger test, not a full populated D1 integration test or proof of production concurrency behavior.
- The new test exposed a stale `intent.session_id` reference in migration 0164; the route-intent schema uses `journey_id`. The guard now joins `session.id=intent.journey_id`.
- Exact branch head `5eb1f6456632d0d5a2ab936c18c67a6211286fc6` passed CircleCI `ci/circleci: verify`.


## Full stockout/restock migration-trigger harness update — 2026-11-07

- Expanded `tests/horizontal-referral-eligibility-ledger-guards.test.ts` to apply migrations 0162, 0163, and 0164 in sequence rather than manually pre-creating the stockout episode table.
- The fixture now proves the real migration-0162 legacy backfill opens an episode only for a verified canonical product with three fulfilled sales and zero aggregate stock.
- The replenishment test now performs a positive stock update, inserts a valid immutable merchant restock event, lets the migration trigger close the prior episode, then depletes stock and verifies the database creates episode number 2. The next eligibility decision uses the generated database episode identity and starts at entitlement sequence 1.
- Test assertions no longer assume fixed episode IDs; they read generated identities from the database.
- Exact branch head `13ee808cc7e16a3e45fac93f960edf0342bead65` passed CircleCI `ci/circleci: verify`.
- This remains an in-memory SQLite migration-trigger harness, not a populated D1 Worker integration or proof of production concurrency behavior.
