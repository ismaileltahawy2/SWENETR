# P1 V3 referral ledger and reserve migration inventory

**Date:** 2026-11-07  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Source inventory only; no migration or financial writer added.

## Scope

The active V3 referral policy has three independent attribution paths: vertical merchant ancestry, vertical customer ancestry, and horizontal merchant order journey. V3 must preserve the historic V1/V2 settlement interpretation and introduce a separately versioned persistence and reserve-consumption path. This inventory identifies the existing schema objects that a future additive migration must account for.

## Existing V2 settlement contract

Migration `0122_referral_reserve_reclassification_ledger.sql` creates:

- `commission_referral_settlements`: one settlement header per allocation/order/reserve, idempotency key, attribution snapshot, preparing/committed lifecycle.
- `commission_reserve_reclassifications`: append-only destination links for `referral_tree` and `transaction_referral` components, with destination kinds `referral_tree_reward`, `transaction_referral_reward`, and `budget_surplus`.
- Source guard requires a fulfilled order, V2 commission split, exact full referral reserve, currency equality, and tree + transaction shares equal the aggregate referral share.
- Commit guard requires exact consumption of both existing components, destination rows to match amount/currency/order/allocation, and complete shared-pool conservation.
- Existing header and reclassification rows are immutable/append-only.

Migration `0123_referral_reserve_net_pool_conservation.sql` adds:

- View `commission_referral_reserve_balances` with gross, consumed, and pending values.
- Destination-before/after reclassification guards:
  - `trg_referral_tree_reward_requires_reclassification`
  - `trg_transaction_referral_reward_requires_reclassification`
  - `trg_budget_surplus_referral_requires_reclassification`
- Replaces aggregate share-cap triggers:
  - `trg_referral_tree_reward_aggregate_share_cap_insert`
  - `trg_transaction_referral_reward_aggregate_share_cap_insert`
  - `trg_referral_tree_reward_aggregate_share_cap_update`
  - `trg_transaction_referral_reward_aggregate_share_cap_update`
  - `trg_budget_surplus_referral_cap`

These objects only understand the V2 tree/transaction reward tables and two component keys. They do not understand V3 mechanism/subpath lines or V3 held balances.

## Other affected shared-pool dependencies

Migration `0103_referral_rewards_share_pool_conservation.sql` originally establishes aggregate caps across both reward tables, referral reserves, and referral Budget Surplus. Migration `0121_budget_surplus_referral_remainder_reason.sql` rebuilds `budget_surplus_entries` and drops/recreates every dependent trigger it knows about. That migration demonstrates that SQLite table rebuilds require a complete dependent-trigger inventory, including triggers attached to other ledgers that query the rebuilt table.

Migration `0121` also establishes the existing referral surplus reasons:
- `no_referral_attribution`
- `referral_minor_unit_remainder`

and uniqueness on `(allocation_id, bucket_key, reason)`. A V3 implementation must aggregate mechanism-specific surplus lines into the existing allowed referral destination or separately design a safe schema extension; it must not insert duplicate referral surplus rows under the same reason.

Migration `0161_registration_tree_weighting_version_snapshots.sql` adds the independent tree algorithm version to:
- `orders.referral_tree_rule_version`
- `commission_allocations.referral_tree_rule_version`
- `referral_tree_rewards.referral_tree_rule_version`
- `commission_referral_settlements.referral_tree_rule_version`

Its seven guards protect order immutability, order-to-allocation equality, allocation-to-tree-reward equality, settlement-to-order/allocation equality, and immutable snapshots. This is algorithm versioning, not a V3 channel/persistence version.

## Required new V3 objects — design requirements, not a proposed migration number

Do not overload the V2 header or reclassification table. A separately versioned V3 contract needs:

1. A V3 settlement header with one-to-one allocation/order/source-reserve binding, immutable V3 policy version, immutable registration-tree algorithm version, currency, canonical three-path evidence material and SHA-256 digest, idempotency key, and preparing/committed lifecycle.
2. A V3 append-only line ledger distinguishing mechanism (`vertical` / `horizontal`), subpath (`vertical_merchant`, `vertical_customer`, `horizontal_merchant`), disposition (`reward`, `budget_surplus`, `held`), beneficiary identity and role, amount in minor units and TAHAWY, evidence IDs/digest, and source order/allocation/reserve.
3. A V3-aware reserve-balance view that counts the full source reserve exactly once and subtracts only committed reward/surplus reclassifications. Held value remains pending/reserved and is not consumed.
4. New insert/update/commit guards that reconcile each mechanism independently:
   - vertical mechanism pool = vertical merchant rewards + vertical customer rewards + vertical surplus + vertical held;
   - horizontal mechanism pool = horizontal merchant rewards + horizontal surplus + horizontal held;
   - total V3 reward + surplus reclassification never exceeds the source referral reserve;
   - held value is never represented as a destination reward or surplus.
5. A migration strategy preserving V1/V2 headers, rewards, reclassifications, views, and replay behavior. V1/V2 rows must never be reinterpreted as V3.
6. Fulfillment/replay guard integration so V3 allocations cannot be created without the required immutable policy and evidence snapshot, while V1/V2 replay remains unchanged.

## Critical implementation cautions

- Do not alter the V2-only constraints/guards in migrations 0155–0157 in place. Inventory the complete `commission_allocations` table definition, every index, foreign key, trigger, and all code paths that read/write `referral_channel_rule_version` before a versioned rebuild.
- Do not weaken or drop any 40% aggregate conservation trigger to make V3 inserts pass.
- Do not write V3 reward rows beside the existing full-size referral reserve. That would double-count the pool.
- Do not mark the source reserve released/reversed as a shortcut. The original reserve is immutable evidence; consumption belongs in an append-only reclassification ledger.
- Keep Budget Surplus reason, bucket, uniqueness, currency, and safe-integer constraints truthful.
- Do not implement payout in this phase.

## Evidence boundary and next step

This document is based on inspection of migrations 0103, 0121, 0122, 0123, 0155–0157, and 0161. It does not claim a populated production D1 state was queried. The next safe step is a complete machine-generated schema/trigger inventory from a disposable database after the full ordered migration chain, followed by populated fixture design. Only then should a unique migration number and V3 schema be authored.


## Implementation status update — migration 0162

The stockout episode and explicit restock foundation is implemented. Migration 0162 creates merchant-level episodes keyed by merchant + verified canonical product, and an immutable restock-event ledger. Episodes open only when aggregate non-deleted inventory for that merchant/product transitions from positive to zero. Existing zero-stock merchant/product pairs with at least three fulfilled sales are backfilled as one rollout episode; this establishes a fresh allowance boundary without fabricating prior entitlement events.

Explicit merchant restock and adding a new listing with positive stock record restock evidence and close the current episode. Cancellation stock restoration does not close the episode. Route creation, candidate discovery, and journey route selection now require an open merchant-level episode and zero aggregate inventory across the merchant's non-deleted listings for the exact canonical product.

The restock API is implemented with merchant ownership, positive bounded quantities, safe-integer checks, idempotent replay, and atomic stock/event writes. D1 smoke checks include the new tables and guard triggers. Exact branch head 96354329eed255292e2742fcea3e6ab59bb4efe6 passed CircleCI verify.

Still not implemented: per-order horizontal eligibility snapshots, the append-only three-entitlement counter, and integration into the V3 horizontal reward ledger. The pure eligibility evaluator and beneficiary filter are not yet wired into the fulfillment/settlement path. No reserve release, payout, production migration, merge, or deployment.


## Current source reconciliation — 2026-11-07

The horizontal eligibility mechanism is no longer pure-only. Migrations 0162–0164 and the active commerce API now persist stockout episodes, explicit restock events, fulfillment-time per-merchant eligibility decisions, and immutable allocation snapshots. The settlement preview validates those rows and filters the eligible prior merchants before invoking the existing two-component attribution planner. See `docs/P1-HORIZONTAL-REFERRAL-CURRENT-INTEGRATION-AUDIT.md`.

The separate V3 financial path remains unimplemented. The active API still invokes `buildVersionedVerifiedReferralAttributionPlan`, not `buildReferralV3SettlementPlan`; it loads the customer's verified registration ancestry but not a separate merchant registration ancestry. The existing settlement and reserve schema remains the two-component `referral_tree` / `transaction_referral` model. Do not confuse the now-persisted horizontal eligibility counter with activation of the three-path V3 ledger.

The next acceptance must prove, on a populated disposable D1 database, three distinct eligible fulfilled orders per merchant/episode, fourth rejection, idempotent replay, competing sequence claims with complete rollback and safe retry, explicit-restock reset, and independent multi-hop eligibility. After that, complete the V3 merchant/customer/horizontal evidence orchestration and separate ledger/reserve accounting. No payout or reserve release.
