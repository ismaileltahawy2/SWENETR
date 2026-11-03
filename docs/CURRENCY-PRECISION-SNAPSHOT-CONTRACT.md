# Currency Precision Snapshot Contract (P0-B)

**Status:** design contract / not implemented  
**Reviewed branch:** `feat/immutable-partial-ledger-reversals-20261103`  
**Source checkpoint:** `766c8be08129cd5f97d98d0e7930e732b5b00af3`  
**Date:** 2026-11-03

## 1. Verified current path

1. `createProduct` in `src/lib/api/commerce.functions.ts` accepts a major-unit price, validates it using `majorToMinorUnits(price, 2)`, then inserts `price_minor` with currency hard-coded to `EGP`. The writer therefore currently assumes EGP precision = 2, but does not persist a separate precision snapshot.
2. `placeOrder` reads `price_minor` and `currency` from the selected product, calculates integer minor-unit amounts, and inserts `unit_price_minor`, `total_minor`, `commission_basis_minor`, and `currency` into `orders`. It does not insert a currency precision field.
3. `orders` commercial fields are protected by migration `0062_order_snapshot_immutable.sql`; this guard currently does not include currency precision because no such column exists.
4. Fulfillment reads the accepted order's `commission_basis_minor` and `currency`, then inserts `commission_allocations`; the allocation snapshots the 250bp rate/version and commission component amounts but not currency precision.
5. Minor-unit reserve/reward rows copy currency from the allocation but do not copy precision. The affected families are `commission_reserves`, `referral_tree_rewards`, `transaction_referral_rewards`, and `association_pool_rewards`.
6. TAHAWY source reward rows (`association_reward_tahawy`, `referral_tree_rewards` TAHAWY-related evidence where applicable) store exact TAHAWY integer text and currency but do not independently establish the original sale's minor-unit exponent.
7. `currency_conversions` stores `source_minor_digits` and `target_minor_digits` for a specific FX conversion, but those values are conversion context, not a substitute for the original order's source-currency precision snapshot.

## 2. Contract for new records

- The commercial price's currency and precision must be established at product creation from a versioned, server-controlled currency definition, never from client-supplied precision.
- For the currently implemented product writer, the only accepted currency is hard-coded `EGP`; its current two-digit assumption must become an explicit persisted snapshot rather than an implicit constant.
- The order must copy the product's immutable currency + precision snapshot in the same insert that records the commercial price. The order must not look up a mutable currency registry later to reconstruct historical precision.
- The commission allocation must copy the exact order snapshot. Every minor-unit reserve/reward source row must copy the allocation snapshot and be database-checked against it.
- Currency precision is an integer exponent in the supported range 0–4, but a valid range alone does not establish correctness. The authoritative currency definition/version must also be traceable.
- All new financial writers must fail closed if the source snapshot is absent, malformed, or inconsistent. No fallback to caller input, current exchange-rate metadata, or a mutable lookup is allowed.
- Historical products/orders/allocations without reliable source precision remain legacy/unverifiable for partial-reversal purposes. Do not backfill by assuming 2 digits merely because the present product writer uses EGP.

## 3. Ordered schema and writer rollout

1. Add a versioned server-side currency definition for supported product currencies; initially retain EGP-only behavior unless the owner explicitly approves broader product currency support.
2. Add nullable precision + definition-version snapshots to products and orders. Nullable preserves historical rows; new product/order writer paths must always populate them.
3. Extend the order commercial-snapshot immutability trigger to cover both precision and definition version; add product precision immutability after the product has orders.
4. Extend `commission_allocations` with the order's precision snapshot and guard allocation inserts against the exact accepted order snapshot.
5. Extend all four minor-unit source families (reserve, referral-tree reward, transaction-referral reward, Association reward) with precision snapshots and allocation-match guards. Enumerate every writer before applying NOT NULL semantics to new rows.
6. Update all test fixtures and migration smoke tests. Add negative tests for missing precision, mismatched exponent/version, attempts to mutate product/order/allocation precision, and historical rows remaining nullable/fail-closed.
7. Only after steps 1–6 pass on the exact PR head may partial-reversal evidence/writers resume.

## 4. Non-goals and safety

- This contract does not enable FX, live-currency settlement, payout, reserve release, refund, chargeback, or TAHAWY issuance.
- It does not rewrite historical orders, allocations, reserves, or rewards.
- It does not authorize converting all products to arbitrary currencies.
- Existing 1% / 50-40-10 helper remains deprecated historical compatibility; new orders continue using the separately versioned 250bp / 50-20-20-10 policy.
- No production database or live money path is changed by this design document.


## 5. Expanded downstream writer inventory

A second exact-branch scan identified additional financial amount-bearing rows that must be included in the propagation matrix; the first pass's list was not exhaustive:

- `budget_surplus_entries`: minor-unit amount + currency; inserted from the fulfillment path for Association remainder and by the referral settlement writer through bulk JSON inserts.
- `commission_reserve_reclassifications`: minor-unit amount + currency; inserted in the same atomic settlement batch. It is immutable evidence connecting the held reserve to a reward/surplus destination.
- `referral_tree_reward_path_contributions`: minor-unit path contribution + currency; inserted as child evidence for aggregate tree rewards. It is not a separate payout destination, but its amount must remain tied to the same allocation context.
- `referral_tree_rewards` and `transaction_referral_rewards`: inserted by `src/lib/commerce/referral-settlement-writer.ts` using the shared `addBulk` helper and `json_each(?)`, not by direct SQL statements in the API handler.
- `transaction_referral_reward_route_participants`: no amount column; it is route-role evidence and needs no independent monetary precision field, but its identity must remain tied to the settlement and reward.
- `commission_referral_settlements`: stores currency but no amount; its currency must continue to match the allocation/reserve. It is a settlement header, not a monetary destination.
- `commission_component_accruals` and `association_reward_tahawy`: TAHAWY integer-text facts. Their currency is source context, but the original sale minor-unit exponent must be inherited/traceable through the allocation and order snapshot, not reconstructed from TAHAWY values.

The full propagation matrix therefore includes: `orders` → `commission_allocations` → `commission_reserves`, `association_pool_rewards`, `referral_tree_rewards`, `transaction_referral_rewards`, `budget_surplus_entries`, `commission_reserve_reclassifications`, and `referral_tree_reward_path_contributions`. The two TAHAWY reward/accrual families must reference the same allocation source context. Child evidence rows must be database-checked against the parent snapshot; they are not independent source-of-truth rows.
