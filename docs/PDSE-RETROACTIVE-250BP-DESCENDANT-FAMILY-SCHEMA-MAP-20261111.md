# PDSE Retroactive 250bp Descendant Family → Actual Schema Map

Date: 2026-11-11  
Branch: `docs/parallel-development-engine-20261110`  
Purpose: replace assumed family/table names with repository-verified SQLite/D1 schema evidence before any read adapter is written.

## Evidence rule

A family is marked **verified table** only when a checked-in migration on this branch contains its `CREATE TABLE` declaration. A family marked **verified projection** is not a distinct table: it must be queried from the named physical table with the stated discriminator. A family marked **not found / not integrated** must not be queried under an invented table name. Migration declarations prove repository schema intent, not that a production D1 database has applied every migration.

## Physical table inventory

| Physical table | Migration evidence | Logical family IDs mapped here | Required discriminator / scope |
|---|---|---|---|
| `commission_reserves` | `0005_merchant_association_pool.sql` | `commission_reserves` | Non-overlapping projection: `bucket_key IN ('referral','rounding')`; Association bucket is separately mapped |
| `commission_reserve_reclassifications` | `0122_referral_reserve_reclassification_ledger.sql` | `commission_reserve_reclassifications` | allocation_id, reserve_id, settlement_id |
| `commission_referral_settlements` | `0122_referral_reserve_reclassification_ledger.sql` | `referral_settlement_headers` | Alias only; physical name is not `referral_settlement_headers` |
| `commission_referral_settlement_audit_events` | `0143_referral_settlement_actor_audit_ledger.sql` | `referral_settlement_audit_events` | Alias only; join by settlement_id and allocation_id |
| `referral_tree_rewards` | `0064_fixed_commission_components_and_referral_ledgers.sql` | `referral_tree_rewards` | allocation_id, order_id, immutable reward identity |
| `referral_tree_reward_path_contributions` | `0148_referral_tree_path_contributions.sql` | `referral_tree_path_contributions` | allocation_id, aggregate_reward_id, path_identity |
| `transaction_referral_rewards` | `0064_fixed_commission_components_and_referral_ledgers.sql`; target nullability evolved in `0150_transaction_referral_target_and_route_roles.sql` | `transaction_referral_rewards` | allocation_id, order_id, beneficiary_merchant_id |
| `transaction_referral_reward_route_participants` | `0150_transaction_referral_target_and_route_roles.sql` | `transaction_referral_route_participants` | allocation_id, reward_id, settlement_id, order_snapshot_id |
| `stockout_referral_routes` | `0108_stockout_referral_routes.sql` | Legacy route-intent family only where its row semantics match | Must inspect columns and later chain migrations before adapter |
| `stockout_route_chains` | `0146_stockout_route_chains_and_order_snapshots.sql` | `stockout_route_chains` | allocation/order linkage must be proven from exact columns |
| `stockout_route_hops` | `0146_stockout_route_chains_and_order_snapshots.sql` | `stockout_route_hops` | chain_id, sequence_no, source/receiving merchant IDs |
| `stockout_route_legacy_hop_links` | `0146_stockout_route_chains_and_order_snapshots.sql` | `stockout_route_legacy_hop_links` | legacy route/hop linkage |
| `stockout_route_order_snapshots` | `0146_stockout_route_chains_and_order_snapshots.sql` | `stockout_order_snapshots` | Contract alias; physical table uses `stockout_route_` prefix |
| `stockout_route_order_snapshot_hops` | `0146_stockout_route_chains_and_order_snapshots.sql` | `stockout_order_snapshot_hops` | snapshot_id, chain_id, hop_id, sequence_no |
| `stockout_route_order_fulfillment_evidence` | `0146_stockout_route_chains_and_order_snapshots.sql` | `stockout_fulfillment_evidence` | order_id, allocation_id, snapshot_id |
| `association_pool_rewards` | `0005_merchant_association_pool.sql` | `association_pool_rewards` | allocation_id, merchant_id, matched_product_id |
| `association_reward_tahawy` | `0069_association_reward_tahawy_ledger.sql` | `association_tahawy_rewards` | Contract alias; physical name is singular `association_reward_tahawy` |
| `tahawy_aggregation_book_entries` | `0072_tahawy_aggregation_book.sql` | `tahawy_aggregation_entries` | Contract alias; source_type/source_id and beneficiary ownership |
| `commission_component_accruals` | `0068_exact_tahawy_component_accrual_ledger.sql` | `tahawy_component_accruals` | Contract alias; allocation_id, component_key |
| `budget_surplus_entries` | `0063_budget_surplus_unearned_commission.sql` | `referral_budget_surplus_entries`, `association_surplus_entries` | Referral projection: bucket_key='referral'; Association projection: bucket_key='association'; preserve reason-specific rows after migration 0121 |

## Families not backed by a distinct physical table in the checked migration declarations

| Family ID | Current disposition | Safe handling |
|---|---|---|
| `stockout_route_intents` | Not established as a physical table; legacy route model is `stockout_referral_routes` | Do not query this name. Confirm whether legacy routes are semantically equivalent before mapping |
| `association_reserves` | Projection of `commission_reserves`, not separate table | Query shared reserve table with `bucket_key='association'`; do not count in `commission_reserves` projection |
| `association_surplus_entries` | Projection of `budget_surplus_entries`, not separate table | Query shared surplus table with `bucket_key='association'`; do not count in referral/other projections |
| `fx_conversion_evidence` | No matching dedicated table established in the reviewed migration declarations | Explicitly unverified; no synthetic evidence |
| `external_payment_liability_evidence` | No provider capture/refund/chargeback/payout evidence table established in the reviewed migration declarations | Explicitly unverified; payment liability reconciliation remains a blocker |


## Allocation lineage for stockout families without a direct allocation key

The migration declarations establish that several stockout tables do not carry `allocation_id`. They cannot be queried as if they were direct allocation children.

- `stockout_route_order_fulfillment_evidence` is the allocation-bearing anchor: it contains `allocation_id`, `order_id`, `snapshot_id`, and `chain_id`.
- `stockout_route_order_snapshots` joins from the evidence row through `snapshot_id`; it also carries `order_id` and `chain_id`.
- `stockout_route_order_snapshot_hops` joins through `snapshot_id`, `order_id`, and `chain_id`; it identifies the exact `hop_id` and `sequence_no`.
- `stockout_route_chains` joins through the snapshot's `chain_id`.
- `stockout_route_hops` joins through `chain_id`; preserve `sequence_no`, parent hop, source merchant and receiving merchant.
- `stockout_route_legacy_hop_links` joins the legacy route identity to `chain_id` and `hop_id`; retain both legacy route and canonical hop identities.
- The legacy `stockout_referral_routes` table has route-attempt fields but is not yet approved as semantically identical to the logical `stockout_route_intents` family.

The read adapter must begin with fulfillment evidence scoped to the root allocation set, then traverse outward using the exact foreign-key tuple. It must not use a broad unscoped scan of all chains/hops and later infer allocation ownership from product or merchant identity. A deterministic composite cursor for each joined family still requires a separate review against the complete DDL and uniqueness constraints; this map intentionally does not invent cursor columns.


The shared physical ledgers are partitioned into mutually exclusive logical families to prevent double counting: `commission_reserves` covers only `referral` and `rounding` buckets, while `association_reserves` covers `association`; `budget_surplus_entries` is split into `referral`, `association`, and `other` families. Every projection must use its exact discriminator and must not be added again through an unfiltered table scan.

## Required adapter contract before implementation

1. Bind the adapter to this branch's migration set and record the exact migration ceiling/hash used for the scan.
2. Query physical tables only; map logical family aliases in one reviewed registry. Never interpolate caller-provided table names.
3. For projected families, apply exact discriminators and prevent duplicate counting across projections.
4. Include immutable row identity, allocation FK, and a deterministic keyset cursor in each query result. Where a table lacks allocation_id, prove the parent join path and retain the parent identity in the row evidence.
5. Use one database snapshot for root allocations and all descendants. A caller-supplied snapshot label alone is not proof of D1 snapshot isolation.
6. Keep missing FX provenance and payment/refund/payout evidence explicitly unverified. A complete family-name inventory is not equivalent to reconciliable financial evidence.
7. Keep all output read-only. No historical row update, reserve release, balance adjustment, payable transition, payout, or compensating entry is authorized by this map.

## Executable registry and tests

The same mapping is represented in `src/lib/commerce/retroactive-descendant-family-map.ts` as a closed TypeScript registry keyed by all 26 logical family IDs. The coverage validator imports that registry and now rejects both directions of status drift: a `not_verified` family cannot be submitted as a queried zero-row table, and a migration-backed table cannot be silently downgraded to an unverified disposition. It also requires every shared-table projection proof to carry the exact registered discriminator (including the non-overlapping reserve and surplus bucket partitions), rejecting missing or altered filters. The canonical family ID tuple is shared through `retroactive-descendant-family-ids.ts` to avoid circular module dependencies. `tests/retroactive-descendant-family-map.test.ts` checks complete family coverage, exact physical-table aliases, discriminator filters, migration provenance, and the three remaining unverified families. The registry is a schema map only; it does not execute queries or prove production migration state.

## Current conclusion

The 26 logical family IDs are a coverage contract, **not 25 physical tables**. This map resolves several aliases to actual migration-backed tables and identifies shared-table projections. The FX and external payment liability families remain unverified. Before a production adapter can be considered, the remaining table-column/foreign-key contracts and production migration state must be checked independently.

## Source files reviewed

- `migrations/0005_merchant_association_pool.sql`
- `migrations/0063_budget_surplus_unearned_commission.sql`
- `migrations/0064_fixed_commission_components_and_referral_ledgers.sql`
- `migrations/0066_referral_tree_foundation_and_payout_gates.sql`
- `migrations/0068_exact_tahawy_component_accrual_ledger.sql`
- `migrations/0069_association_reward_tahawy_ledger.sql`
- `migrations/0072_tahawy_aggregation_book.sql`
- `migrations/0108_stockout_referral_routes.sql`
- `migrations/0122_referral_reserve_reclassification_ledger.sql`
- `migrations/0143_referral_settlement_actor_audit_ledger.sql`
- `migrations/0146_stockout_route_chains_and_order_snapshots.sql`
- `migrations/0148_referral_tree_path_contributions.sql`
- `migrations/0150_transaction_referral_target_and_route_roles.sql`
