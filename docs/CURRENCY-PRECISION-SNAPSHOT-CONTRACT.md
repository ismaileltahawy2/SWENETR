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


## Additive schema contract decision — 2026-11-03 21:32 UTC

This section fixes the proposed column contract for implementation review; it does not itself change runtime behavior or database schema.

### Canonical source fields

Use two nullable, legacy-compatible columns on each monetary source row:

- `currency_minor_digits INTEGER`: integer exponent, constrained to 0–4.
- `currency_definition_version TEXT`: non-empty, server-issued immutable version identifier.

The field names deliberately distinguish the source's monetary exponent from TAHAWY aggregation's existing `source_minor_digits` claim-context field. For a newly created EGP product, the server resolves the one supported definition `EGP / 2 / egp-v1`; clients cannot submit or override either field. Do not accept arbitrary currency/exponent pairs. No new currency is enabled until its definition and tests are explicitly added.

### Required propagation order

1. `products`: persist the server-resolved currency definition when a product is created. Legacy rows may remain NULL.
2. `orders`: copy both values from the selected product within the same atomic conditional order/stock write. Order immutability trigger must freeze currency, exponent and definition version together.
3. `commission_allocations`: copy the exact order values in the fulfillment batch. Allocation's existing immutable financial-facts trigger must include both new fields.
4. Minor-unit descendants: add both fields to `commission_reserves`, `association_pool_rewards`, `budget_surplus_entries`, `referral_tree_rewards`, `transaction_referral_rewards`, `commission_reserve_reclassifications`, and `referral_tree_reward_path_contributions`. Insert guards compare both fields to the linked allocation; for path contributions also compare to the aggregate reward.
5. TAHAWY descendants: add the same source definition context to `commission_component_accruals`, `budget_surplus_tahawy_entries`, `association_reward_tahawy`, and referral-tree TAHAWY reward rows. `tahawy_aggregation_book_entries` retains its existing `source_minor_digits` column for claim snapshots and adds `source_currency_definition_version`; claim values must be selected from the exact source allocation, not the runtime registry.
6. Settlement header: `commission_referral_settlements` should carry the allocation's precision/version snapshot too, so every reclassification and settlement readback is traceable to one exact source context.

### Guard semantics

- New monetary product/order/allocation writes require both fields to be non-NULL and internally valid; legacy rows remain NULL and are not backfilled.
- For a new order, product and order currency, exponent and version must match exactly.
- For a new allocation, order and allocation currency, exponent and version must match exactly.
- For every child financial row, its allocation and its own currency, exponent and version must match exactly. Do not rely on currency-only guards.
- Existing immutable fact triggers must be replaced additively with equivalent guards extended to the new fields; do not drop existing financial caps, conservation checks, append-only rules or payout gates.
- A legacy source with NULL precision/version is not eligible for a precision-dependent TAHAWY claim or partial reversal. Reject before inserting a claim/reversal; do not reconstruct the missing value from `getCurrencyMinorDigits` or the present-day ISO registry.
- All aggregate queries and display grouping that combine minor-unit rows must group by currency + exponent + definition version. TAHAWY grouping must add the definition version to its existing currency + source_minor_digits context.

### Version identifier and storage policy

The initial server definition is `EGP / 2 / egp-v1`. Version identifiers are immutable and are not reused for a changed exponent or rounding policy. A future definition change creates a new version; it never updates existing product/order/allocation/ledger snapshots. The first migration should only establish the columns and guards; it must not introduce a generic FX engine or enable any new currency.

### Migration/test acceptance gate

The additive migration is acceptable only when the schema harness can apply it in lexical order and tests prove: (a) server-owned EGP snapshot creation; (b) product→order→allocation exact propagation; (c) rejection of NULL or mismatched values for new financial writes; (d) immutability of every snapshot field; (e) equality across every minor-unit and TAHAWY descendant; (f) legacy NULL rows remain readable but fail closed for claims/reversals; (g) fulfillment and referral-settlement batches roll back completely on injected failure; and (h) owner/dashboard formatting and aggregation use stored context. No test may convert TAHAWY arbitrary-precision text through SQLite numeric casts or JavaScript Number.
