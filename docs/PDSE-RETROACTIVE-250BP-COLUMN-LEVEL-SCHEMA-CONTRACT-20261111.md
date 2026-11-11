# PDSE Retroactive 250bp Column-Level Schema Contract

Date: 2026-11-11  
Status: branch-source DDL review; design evidence only. No production D1 scan, SQL adapter, financial mutation, or execution authorization.

## Purpose and scope

This contract records the physical allocation anchor, parent lineage, candidate keyset cursor, and the source-DDL uniqueness evidence reviewed for the 31 logical descendant families. It distinguishes direct allocation-bearing sources from parent-joined descendants. A checked-in migration is evidence of intended branch schema only; it does not prove that the migration is deployed or that production data satisfies the constraints.

## Direct allocation-bearing families

Every direct table below exposes `allocation_id` referencing `commission_allocations(id)`. The cursor is either the source table's primary key `id`, or a unique `allocation_id` where the source table is a one-row-per-allocation evidence table. Projection rows retain their exact `bucket_key` discriminator.

| Logical family | Physical source | Source migration | Candidate cursor | Allocation/identity evidence |
|---|---|---|---|---|
| `commission_reserves` | `commission_reserves` | `0005_merchant_association_pool.sql` | `id` | `id` primary key; `allocation_id` FK; bucket projection limited to referral/rounding |
| `commission_reserve_reclassifications` | `commission_reserve_reclassifications` | `0122_referral_reserve_reclassification_ledger.sql` | `id` | `id` primary key; `allocation_id` FK |
| `commission_referral_reserve_balances` | view `commission_referral_reserve_balances` | `0150_transaction_referral_target_and_route_roles.sql` | `reserve_id` | View projects `cr.id AS reserve_id` and `cr.allocation_id`; reserve identity comes from `commission_reserves.id` |
| `referral_settlement_headers` | `commission_referral_settlements` | `0122_referral_reserve_reclassification_ledger.sql` | `id` | `id` primary key; `allocation_id` UNIQUE FK |
| `referral_settlement_audit_events` | `commission_referral_settlement_audit_events` | `0143_referral_settlement_actor_audit_ledger.sql` | `id` | `id` primary key; `allocation_id` FK |
| `referral_tree_rewards` | `referral_tree_rewards` | `0064_fixed_commission_components_and_referral_ledgers.sql` | `id` | `id` primary key; `allocation_id` FK; unique allocation/beneficiary |
| `referral_tree_path_contributions` | `referral_tree_reward_path_contributions` | `0148_referral_tree_path_contributions.sql` | `id` | `id` primary key; `allocation_id` FK; unique allocation/beneficiary/path/subject |
| `transaction_referral_rewards` | `transaction_referral_rewards` | `0064_fixed_commission_components_and_referral_ledgers.sql` | `id` | `id` primary key; `allocation_id` FK; unique allocation/beneficiary |
| `transaction_referral_route_participants` | `transaction_referral_reward_route_participants` | `0150_transaction_referral_target_and_route_roles.sql` | `id` | `id` primary key; `allocation_id` FK; reward/snapshot/hop/role uniqueness |
| `stockout_legacy_fulfilled_evidence` | `stockout_route_fulfilled_evidence` | `0120_stockout_route_order_evidence.sql` | `allocation_id` | `allocation_id` UNIQUE FK; one fulfilled legacy evidence row per allocation |
| `stockout_fulfillment_evidence` | `stockout_route_order_fulfillment_evidence` | `0146_stockout_route_chains_and_order_snapshots.sql` | `allocation_id` | `allocation_id` UNIQUE FK; one order-route fulfillment evidence row per allocation |
| `association_pool_rewards` | `association_pool_rewards` | `0005_merchant_association_pool.sql` | `id` | `id` primary key; `allocation_id` FK; unique order/merchant |
| `association_reserves` | projection of `commission_reserves` | `0005_merchant_association_pool.sql` | `id` | `id` primary key; exact `bucket_key='association'` filter |
| `association_surplus_entries` | projection of `budget_surplus_entries` | `0063_budget_surplus_unearned_commission.sql` | `id` | `id` primary key; exact `bucket_key='association'` filter |
| `association_tahawy_rewards` | `association_reward_tahawy` | `0069_association_reward_tahawy_ledger.sql` | `id` | `id` primary key; `allocation_id` FK; unique allocation/merchant |
| `tahawy_component_accruals` | `commission_component_accruals` | `0068_exact_tahawy_component_accrual_ledger.sql` | `id` | `id` primary key; `allocation_id` FK; unique allocation/component |
| `tahawy_budget_surplus_entries` | `budget_surplus_tahawy_entries` | `0068_exact_tahawy_component_accrual_ledger.sql` | `id` | `id` primary key; `allocation_id` FK; unique allocation/component/reason |
| `referral_budget_surplus_entries` | projection of `budget_surplus_entries` | `0063_budget_surplus_unearned_commission.sql` | `id` | `id` primary key; exact `bucket_key='referral'` filter |
| `other_budget_surplus_entries` | projection of `budget_surplus_entries` | `0063_budget_surplus_unearned_commission.sql` | `id` | `id` primary key; exact `bucket_key='other'` filter |

## Parent-joined families

These families do not all carry their own allocation foreign key. Every query must begin from the root allocation set and retain the complete parent path. The cursor tuple is a candidate only when the listed joins and discriminators are preserved.

| Logical family | Physical source | Required allocation lineage | Candidate cursor | Uniqueness evidence |
|---|---|---|---|---|
| `stockout_route_intents` | `stockout_route_order_intents` | allocation → fulfilled evidence by allocation_id → intent by route_intent_id | `allocation_id, route_intent_id` | Fulfilled evidence declares allocation_id UNIQUE and route_intent_id UNIQUE |
| `stockout_route_chains` | `stockout_route_chains` | allocation → order fulfillment evidence → order snapshot → chain | `allocation_id, chain_id` | Fulfillment evidence allocation_id UNIQUE; chain id primary key |
| `stockout_route_hops` | `stockout_route_hops` | allocation → fulfillment evidence → snapshot → snapshot hops → chain/hop | `allocation_id, chain_id, sequence_no` | Route hops declare UNIQUE(chain_id, sequence_no) |
| `stockout_route_legacy_hop_links` | `stockout_route_legacy_hop_links` | allocation → fulfillment evidence → snapshot hops → route hop → legacy link | `allocation_id, route_id` | route_id is primary key; hop_id is UNIQUE |
| `stockout_order_snapshots` | `stockout_route_order_snapshots` | allocation → fulfillment evidence → snapshot by snapshot_id/order_id/chain_id | `allocation_id, snapshot_id` | Fulfillment evidence allocation_id UNIQUE; snapshot id primary key; order_id UNIQUE |
| `stockout_order_snapshot_hops` | `stockout_route_order_snapshot_hops` | allocation → fulfillment evidence → snapshot → ordered snapshot hops | `allocation_id, sequence_no` | Snapshot order_id UNIQUE; child PRIMARY KEY(order_id, sequence_no) |
| `tahawy_aggregation_entries` | `tahawy_aggregation_book_entries` | allocation ← Association TAHAWY reward or referral-tree reward ← source entitlement type/id | `source_entitlement_type, source_entitlement_id, id` | Entry id primary key; `source_entitlement_type` restricted to `association_reward_tahawy` or `referral_tree_reward`; source entitlement join is mandatory and type-discriminated |
| `fx_conversion_records` | `currency_conversions` | allocation → order → conversion with reference_type='order' and reference_id=orders.id | `id` | Conversion id primary key; allocation order_id UNIQUE; order reference discriminator mandatory |
| `fx_rate_snapshots` | `exchange_rate_snapshots` | allocation → order → conversion → rate snapshot | `allocation_id, conversion_id, id` | Conversion id and snapshot id are primary keys; conversion UNIQUE(purpose, reference_type, reference_id, rate_snapshot_id) allows separate purpose rows, so conversion_id must remain in the cursor |

## Referral Budget Surplus reason-contract review — resolved by existing migration

An initial cross-file review identified a mismatch between the original table definition in `0063` and the later referral settlement contract. Reviewing the complete ordered migration set showed that this mismatch is already corrected by `migrations/0121_budget_surplus_referral_remainder_reason.sql`, which runs before `0122`.

Migration `0121` rebuilds `budget_surplus_entries` while preserving existing rows, adds `referral_minor_unit_remainder` to the reason CHECK, changes the uniqueness key to `(allocation_id, bucket_key, reason)`, and recreates the referral bucket reason guard to accept both `no_referral_attribution` and `referral_minor_unit_remainder`. It also drops and recreates dependent triggers around the SQLite table swap. Migration `0122` then validates both referral reasons in its settlement destination guard.

Existing SQLite migration tests verify that the final table CHECK and bucket-consistency trigger include `referral_minor_unit_remainder`. `tests/budget-surplus-ledger.test.ts` also inserts a referral remainder, verifies the persisted reason, and verifies the referral share cap and rejection of an invalid bucket/reason combination.

**Conclusion:** the previously reported reason-contract blocker was a false positive caused by stopping the review at migration `0063`. It is resolved in the checked-in migration sequence; no new schema migration is required for this issue. Production migration history remains uninspected, so this confirms repository migration design and SQLite test coverage, not that a live production database has applied `0121`.

## Explicitly unverified families

The following three logical families remain blocked and must not be assigned guessed physical sources or query plans:

- `gold_reference_price_snapshots`: allocation lineage not proven.
- `gold_reference_conversion_records`: allocation lineage not proven.
- `external_payment_liability_evidence`: provider capture/refund/dispute/chargeback/withdrawal/payout evidence is not integrated or verified.

## Static enforcement

The family-map tests check that every direct mapped table exposes its allocation_id in the exact source migration, and that direct cursors are backed by a primary key or unique allocation_id. The reserve-balance view must project the primary-key reserve identity. Source-DDL assertions cover the critical order, Stockout, FX, and TAHAWY parent joins. Horizontal transaction-referral route participants are additionally anchored by their own `allocation_id`, exact order snapshot, fulfillment evidence, hop identity, and `source`/`receiver` role; their unique `(reward_id, order_snapshot_id, hop_id, participant_role)` key prevents duplicate role attribution for the same reward and route hop. Referral settlement headers and actor-audit events retain their allocation linkage and settlement identity. The Stockout cursor test additionally verifies that allocation-to-snapshot, allocation-to-chain, allocation-to-hop, and allocation-to-ordered-snapshot-hop cursor tuples are supported by the source uniqueness constraints: one fulfillment evidence row per allocation, one snapshot per order, one hop per chain sequence, and one snapshot-hop per order sequence.

These are static branch-file assertions. They do not execute SQL, validate query plans against a database engine, prove production migration state, prove snapshot isolation, or establish completeness of live data.

## Execution boundary

Every generated query descriptor remains `readOnly: true` and `executionAuthorized: false`. No SQL adapter, production scan, adjustment writer, reserve release, payout, or historical financial mutation is authorized by this contract.
