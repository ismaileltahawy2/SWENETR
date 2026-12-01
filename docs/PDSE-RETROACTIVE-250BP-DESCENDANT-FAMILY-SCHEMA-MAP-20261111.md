# PDSE Retroactive 250bp Descendant Family → Actual Schema Map

Date: 2026-11-11  
Branch: `docs/parallel-development-engine-20261110`  
Status: repository schema review; no production scan, no SQL adapter execution, no financial mutation.

## Evidence rules

- `verified_table` means a checked-in migration declares the physical table. It does **not** prove production has applied that migration or that the table can be scoped to root allocations.
- `verified_projection` means a logical family is a mutually exclusive filtered subset of a shared physical table.
- `verified_view` means the source is a declared view, not a base ledger.
- `not_verified` can mean either no physical table exists in the reviewed migration set or a physical table exists but its allocation lineage has not been established. The reason is explicit in the executable registry.
- The 31 logical families are evidence categories, not 31 physical tables.

## Reviewed physical tables and views

| Physical source | Migration | Logical family IDs | Allocation scope / required condition |
|---|---|---|---|
| `commission_reserves` | `0005_merchant_association_pool.sql` | `commission_reserves`, `association_reserves` | Disjoint bucket projections: referral/rounding versus association |
| `commission_reserve_reclassifications` | `0122_referral_reserve_reclassification_ledger.sql` | `commission_reserve_reclassifications` | Direct `allocation_id` |
| `commission_referral_settlements` | `0122_referral_reserve_reclassification_ledger.sql` | `referral_settlement_headers` | Physical alias; direct allocation identity |
| `commission_referral_settlement_audit_events` | `0143_referral_settlement_actor_audit_ledger.sql` | `referral_settlement_audit_events` | Direct allocation plus settlement parent |
| `commission_referral_reserve_balances` | `0150_transaction_referral_target_and_route_roles.sql` | `commission_referral_reserve_balances` | Derived view; not an independent append-only source ledger |
| `referral_tree_rewards` | `0064_fixed_commission_components_and_referral_ledgers.sql` | `referral_tree_rewards` | Direct `allocation_id` |
| `referral_tree_reward_path_contributions` | `0148_referral_tree_path_contributions.sql` | `referral_tree_path_contributions` | Direct `allocation_id`; preserve path identity |
| `transaction_referral_rewards` | `0064_fixed_commission_components_and_referral_ledgers.sql` | `transaction_referral_rewards` | Direct `allocation_id` |
| `transaction_referral_reward_route_participants` | `0150_transaction_referral_target_and_route_roles.sql` | `transaction_referral_route_participants` | Direct allocation; retain reward, settlement and order-snapshot parents |
| `stockout_route_order_intents` | `0120_stockout_route_order_evidence.sql` | `stockout_route_intents` | Parent join through `stockout_route_fulfilled_evidence.route_intent_id`; that evidence carries allocation_id |
| `stockout_route_fulfilled_evidence` | `0120_stockout_route_order_evidence.sql` | `stockout_legacy_fulfilled_evidence` | Direct `allocation_id`; legacy route intent/order chain |
| `stockout_route_chains` | `0146_stockout_route_chains_and_order_snapshots.sql` | `stockout_route_chains` | Parent join from allocation-bearing order fulfillment evidence via snapshot/chain |
| `stockout_route_hops` | `0146_stockout_route_chains_and_order_snapshots.sql` | `stockout_route_hops` | Parent join through chain and order snapshot hop; preserve sequence and parent-hop identity |
| `stockout_route_legacy_hop_links` | `0146_stockout_route_chains_and_order_snapshots.sql` | `stockout_route_legacy_hop_links` | Parent join through linked hop and legacy route |
| `stockout_route_order_snapshots` | `0146_stockout_route_chains_and_order_snapshots.sql` | `stockout_order_snapshots` | Parent join from allocation-bearing fulfillment evidence |
| `stockout_route_order_snapshot_hops` | `0146_stockout_route_chains_and_order_snapshots.sql` | `stockout_order_snapshot_hops` | Parent join from snapshot; retain order, chain, hop and sequence |
| `stockout_route_order_fulfillment_evidence` | `0146_stockout_route_chains_and_order_snapshots.sql` | `stockout_fulfillment_evidence` | Direct `allocation_id` |
| `association_pool_rewards` | `0005_merchant_association_pool.sql` | `association_pool_rewards` | Direct allocation; exact product/merchant evidence |
| `association_reward_tahawy` | `0069_association_reward_tahawy_ledger.sql` | `association_tahawy_rewards` | Direct `allocation_id` |
| `tahawy_aggregation_book_entries` | `0072_tahawy_aggregation_book.sql` | `tahawy_aggregation_entries` | No allocation_id; join via source entitlement type/id to Association or referral-tree source |
| `commission_component_accruals` | `0068_exact_tahawy_component_accrual_ledger.sql` | `tahawy_component_accruals` | Direct allocation |
| `budget_surplus_tahawy_entries` | `0068_exact_tahawy_component_accrual_ledger.sql` | `tahawy_budget_surplus_entries` | Separate TAHAWY-denominated surplus ledger; direct allocation |
| `budget_surplus_entries` | `0063_budget_surplus_unearned_commission.sql` | `referral_budget_surplus_entries`, `association_surplus_entries`, `other_budget_surplus_entries` | Disjoint exact bucket partitions; preserve distinct reasons after migration 0121 |
| `exchange_rate_snapshots` | `0018_currency_conversion_snapshots.sql` | `fx_rate_snapshots` | Parent join through `currency_conversions.rate_snapshot_id`, then `reference_type='order'` and `reference_id=orders.id` to `commission_allocations.order_id` |
| `currency_conversions` | `0018_currency_conversion_snapshots.sql` | `fx_conversion_records` | Parent join: `reference_type='order'`, `reference_id=orders.id`, then `commission_allocations.order_id=orders.id` |
| `gold_reference_price_snapshots` | `0019_gold_reference_fx_fallback.sql` | `gold_reference_price_snapshots` | Physical legacy table; no current allocation-linked writer identified |
| `gold_reference_conversions` | `0019_gold_reference_fx_fallback.sql` | `gold_reference_conversion_records` | Physical legacy table; no current allocation-linked writer identified |

## Explicitly blocked logical families

| Family ID | Reason | Safe handling |
|---|---|---|
| `gold_reference_price_snapshots` / `gold_reference_conversion_records` | Legacy physical tables exist in migration 0019, but no current production writer/call site persists these records or establishes an allocation reference | Keep both `not_verified`; do not treat the legacy gold bridge as current FX evidence |
| `external_payment_liability_evidence` | No provider capture/refund/dispute/chargeback/withdrawal/payout evidence table or connector-backed source established in reviewed migrations | Keep `not_verified`; financial reconciliation remains blocked |

The older product-level route table `stockout_referral_routes` is a separate legacy route ledger. It is not substituted for the order-scoped `stockout_route_order_intents`; the latter is directly declared in migration 0120 and has a verified fulfillment-evidence parent path.

## Stockout allocation lineage

1. Legacy intent path: root allocation → `stockout_route_fulfilled_evidence` by `allocation_id` → `stockout_route_order_intents` by `route_intent_id`. The intent table itself has no allocation_id.
2. New route-chain path: root allocation → `stockout_route_order_fulfillment_evidence` → `stockout_route_order_snapshots` → `stockout_route_order_snapshot_hops` → `stockout_route_hops` and `stockout_route_chains`; legacy-hop links join through chain/hop identity.
3. Never infer allocation ownership from product, merchant, or timestamps. Preserve all foreign-key identities and ordered hop sequence.

## FX allocation lineage

Migration 0018 establishes immutable `exchange_rate_snapshots` and `currency_conversions`. The authenticated server writer in `src/lib/api/commerce.functions.ts` (`createOrderReportingConversion`) derives the source amount/currency from a fulfilled merchant-owned order and calls `persistCurrencyConversion` with the exact `referenceType: 'order'` and `referenceId: order.id`. The allocation join is therefore `currency_conversions.reference_type='order'` (mandatory query discriminator) → `currency_conversions.reference_id=orders.id` → `commission_allocations.order_id=orders.id`; rate snapshots join through `currency_conversions.rate_snapshot_id`. The writer is reporting-only; this is evidence, not settlement. Migration 0018 plus 0021, 0022, 0073, 0168 and 0170 enforce matching snapshots, identity, immutability and timestamp precision. For the joined rate-snapshot result, the candidate cursor is `(allocation_id, conversion_id, id)`, where `conversion_id` is the joined `currency_conversions.id` projected into the row. Migration 0018 permits different conversion purposes for the same order/rate snapshot, so `(allocation_id, snapshot_id)` alone is not a proven unique joined-row cursor.

## Shared-ledger partition rules

- `commission_reserves`: `bucket_key IN ('referral','rounding')`.
- `association_reserves`: `bucket_key = 'association'`.
- `referral_budget_surplus_entries`: `bucket_key = 'referral'`.
- `association_surplus_entries`: `bucket_key = 'association'`.
- `other_budget_surplus_entries`: `bucket_key = 'other'`.

Never include an unfiltered physical-table scan alongside its logical projections. Projection proof must carry the exact registered discriminator.

## Executable registry and query-plan contract

The canonical inventory contains 31 logical family IDs in `src/lib/commerce/retroactive-descendant-family-ids.ts`. `retroactive-descendant-family-map.ts` maps each family to a physical table/view, migration provenance, allocation scope, candidate cursor tuple, explicit parent lineage path where required, and any required discriminator. The FX conversion family specifically requires `reference_type='order'`; comparison/other reference types are outside this order-to-allocation scan. The registry and query-plan descriptor carry an explicit lineage path for every `parent_join_required` family; a test fails if any such family lacks a path. The coverage validator rejects:
- queried evidence for an unverified family;
- an unverified disposition for a migration-backed family;
- missing or altered projection discriminators;
- missing or altered cursor-column tuples.

`retroactive-descendant-query-plan.ts` produces closed, read-only source descriptors only. It does not execute SQL, prove a consistent database snapshot, validate production migration state, or establish that candidate cursor tuples are unique in the joined rowset.

## Remaining proof before a read adapter

1. Review all writer call sites and reference contracts for FX conversions to prove or reject allocation lineage.
2. Review final DDL/FKs and indexes after the complete migration sequence, including duplicate migration-number files.
3. Verify production D1 migration ceiling and schema hash. The repository has six duplicate numeric migration prefixes (0116, 0117, 0118, 0119, 0122, 0123); use exact filenames and verify every file is applied. See `docs/PDSE-RETROACTIVE-250BP-MIGRATION-PREFIX-COLLISION-REVIEW-20261111.md`.
4. Prove uniqueness and stable ordering of every cursor tuple against the actual allocation-scoped joins and query plan.
5. Prove one consistent read snapshot spans root allocations and all descendant queries.
6. Find an authoritative provider source for capture, refunds, returns, disputes, chargebacks, withdrawals and payouts, or keep that liability family explicitly unverified.
7. Keep the adapter read-only. No historical financial adjustment, reserve release, balance update, payable transition or payout is authorized.

## Source migrations reviewed

- `0005_merchant_association_pool.sql`
- `0018_currency_conversion_snapshots.sql`
- `0019_gold_reference_fx_fallback.sql`
- `0021_currency_snapshot_timestamp_integrity.sql`
- `0022_currency_conversion_idempotency_payload.sql`
- `0063_budget_surplus_unearned_commission.sql`
- `0064_fixed_commission_components_and_referral_ledgers.sql`
- `0068_exact_tahawy_component_accrual_ledger.sql`
- `0069_association_reward_tahawy_ledger.sql`
- `0072_tahawy_aggregation_book.sql`
- `0073_currency_conversion_canonical_identity.sql`
- `0108_stockout_referral_routes.sql`
- `0120_stockout_route_order_evidence.sql`
- `0121_budget_surplus_referral_remainder_reason.sql`
- `0122_referral_reserve_reclassification_ledger.sql`
- `0143_referral_settlement_actor_audit_ledger.sql`
- `0146_stockout_route_chains_and_order_snapshots.sql`
- `0148_referral_tree_path_contributions.sql`
- `0150_transaction_referral_target_and_route_roles.sql`
- `0161_referral_tree_path_contributions_no_replace.sql`
- `0162_transaction_referral_route_participants_no_replace.sql`
- `0163_referral_settlement_ledger_no_replace.sql`
- `0164_financial_ledgers_no_replace.sql`
- `0165_tahawy_component_and_surplus_no_replace.sql`
- `0166_referral_and_stockout_evidence_no_replace.sql`
- `0167_association_eligibility_evidence_no_replace.sql`
- `0168_fx_and_owner_policy_ledgers_no_replace.sql`
- `0169_gold_reference_settlement_fail_closed.sql`
- `0170_fx_timestamp_precision.sql`
