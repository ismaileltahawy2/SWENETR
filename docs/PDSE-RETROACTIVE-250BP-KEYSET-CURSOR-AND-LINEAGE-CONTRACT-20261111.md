# PDSE Retroactive 250bp Keyset Cursor and Lineage Contract

Date: 2026-11-11  
Status: design evidence only; no SQL adapter or production scan is authorized. Generated query descriptors carry `readOnly: true` and `executionAuthorized: false`; a `ready` descriptor means only that a source mapping exists, not that SQL execution or cursor uniqueness has been approved.

## Rules

1. Every query is rooted in the immutable set of commission allocation IDs produced by the root population scan.
2. Direct children are filtered by `allocation_id IN (...)`; use the table's immutable primary key as a stable cursor unless a documented unique composite key is required.
3. Descendants without `allocation_id` must be joined through a verified parent path. Never infer ownership from product, merchant, or timestamps.
4. Cursor order must be deterministic and unique within the filtered query. The cursor tuple returned in each page must be the exact tuple used by SQL `ORDER BY` and the next-page predicate.
5. Do not use timestamps alone as cursors. They are not unique and may share precision.
6. The same database snapshot must cover root and descendants. A caller-provided snapshot label is not proof of transaction isolation.
7. For large allocation sets, use a temporary/staged allocation-ID relation or bounded chunks within the same consistent snapshot. Do not create an unbounded `IN` list.
8. Query plans and indexes must be checked against the deployed SQLite/D1 engine before the adapter is enabled.

## Direct allocation children

| Logical family | Physical table | Allocation lineage | Candidate keyset cursor | Evidence |
|---|---|---|---|---|
| `commission_reserves` | `commission_reserves` | direct `allocation_id`; restrict bucket to `referral, rounding` | `id` | PK id; UNIQUE allocation/bucket/reason |
| `commission_referral_reserve_balances` | view `commission_referral_reserve_balances` | direct allocation_id from the reserve row; referral bucket only | `reserve_id` | Derived view created in migration 0150; reconcile totals to source reserve/reclassification rows |
| `association_reserves` | `commission_reserves` | direct `allocation_id`; bucket = `association` | `id` | same physical ledger, disjoint bucket |
| `commission_reserve_reclassifications` | same name | direct `allocation_id` | `id` | PK id; destination identity unique |
| `referral_settlement_headers` | `commission_referral_settlements` | direct `allocation_id` | `id` | UNIQUE allocation_id, order_id, reserve_id |
| `referral_settlement_audit_events` | `commission_referral_settlement_audit_events` | direct `allocation_id`; retain settlement_id/order_id | `id` | PK id; UNIQUE settlement_id |
| `referral_tree_rewards` | same name | direct `allocation_id` | `id` | PK id; UNIQUE allocation/beneficiary |
| `referral_tree_path_contributions` | `referral_tree_reward_path_contributions` | direct `allocation_id` | `id` | PK id; unique path_identity/idempotency |
| `transaction_referral_rewards` | same name | direct `allocation_id` | `id` | PK id; UNIQUE allocation/beneficiary |
| `transaction_referral_route_participants` | `transaction_referral_reward_route_participants` | direct `allocation_id`; validate reward, settlement and snapshot joins | `id` | PK id; unique path_identity/idempotency |
| `association_pool_rewards` | same name | direct `allocation_id` | `id` | PK id; UNIQUE order/merchant |
| `association_tahawy_rewards` | `association_reward_tahawy` | direct `allocation_id` | `id` | PK id; UNIQUE allocation/merchant |
| `tahawy_component_accruals` | `commission_component_accruals` | direct `allocation_id` | `id` | PK id; UNIQUE allocation/component |
| `tahawy_budget_surplus_entries` | `budget_surplus_tahawy_entries` | direct `allocation_id` | `id` | Separate TAHAWY-denominated append-only surplus ledger; PK id |
| `referral_budget_surplus_entries` | `budget_surplus_entries` | direct `allocation_id`; bucket = `referral` | `id` | PK id; idempotency unique |
| `association_surplus_entries` | same name | direct `allocation_id`; bucket = `association` | `id` | shared table partition |
| `other_budget_surplus_entries` | same name | direct `allocation_id`; bucket = `other` | `id` | shared table partition |

For each direct family, `id` is a candidate keyset cursor because it is the primary key. The actual SQL predicate and index selection still require query-plan validation. The 0121 Budget Surplus uniqueness change means rows with the same allocation/bucket and different reasons must all be preserved; do not collapse them.

## Stockout descendants: legacy intent path and allocation through fulfillment evidence

The legacy intent path is independently allocation-scoped through migration 0120: `stockout_route_fulfilled_evidence` has a UNIQUE `allocation_id` and a UNIQUE `route_intent_id`; join it to `stockout_route_order_intents` by `route_intent_id`. The intent table has no allocation_id and must never be scanned alone. Candidate cursor for the joined result: `allocation_id, route_intent_id`; for the direct fulfilled-evidence family: `allocation_id`.

The allocation anchor for the newer route-chain path is `stockout_route_order_fulfillment_evidence`, which has a UNIQUE `allocation_id`, `snapshot_id`, and `order_id`. Start from the root allocation set and join outward:

| Logical family | Physical table | Exact parent lineage | Candidate cursor tuple |
|---|---|---|---|
| `stockout_fulfillment_evidence` | `stockout_route_order_fulfillment_evidence` | direct allocation_id | `allocation_id` (unique) |
| `stockout_order_snapshots` | `stockout_route_order_snapshots` | evidence.snapshot_id + order_id + chain_id | `allocation_id, snapshot_id` |
| `stockout_order_snapshot_hops` | `stockout_route_order_snapshot_hops` | snapshot_id + order_id + chain_id; hop_id references chain/hop | `allocation_id, sequence_no` |
| `stockout_route_chains` | `stockout_route_chains` | snapshot.chain_id | `allocation_id, chain_id` |
| `stockout_route_hops` | `stockout_route_hops` | snapshot_hops.chain_id + hop_id; include chain_id and sequence_no | `allocation_id, chain_id, sequence_no` |
| `stockout_route_legacy_hop_links` | `stockout_route_legacy_hop_links` | hop chain_id + hop_id; retain route_id | `allocation_id, route_id` |

These tuples are candidate stable ordering keys after joining the allocation anchor; confirm uniqueness against the actual join result and query plan before implementation. A chain or hop may be referenced by multiple order snapshots, so physical primary key alone is not a sufficient cursor for the allocation-scoped joined result. The legacy product-level `stockout_referral_routes` table remains distinct from order-scoped `stockout_route_order_intents`; do not conflate them.

## Indirect TAHAWY aggregation

`tahawy_aggregation_book_entries` does not contain `allocation_id`. It has `source_entitlement_type` and `source_entitlement_id`, constrained to `association_reward_tahawy` or `referral_tree_reward`. Resolve each entry through the matching source table, then verify that the source row's allocation_id belongs to the root population. Candidate cursor: `source_entitlement_type, source_entitlement_id, id`. Preserve claim and reversal entries separately; never sum them as independent positive entitlements.

## FX descendants: conversion → order → allocation → rate snapshot

The checked-in server writer `createOrderReportingConversion` in `src/lib/api/commerce.functions.ts` authenticates the merchant, reads only a fulfilled order owned by that merchant, derives source amount and currency from the order, and persists the conversion with `purpose='reporting'`, `reference_type='order'`, and `reference_id=order.id`. This establishes the allocation lineage:
- `commission_allocations.order_id = orders.id` anchors the allocation.
- `currency_conversions.reference_type='order' AND currency_conversions.reference_id=orders.id` finds order FX conversions. The `reference_type='order'` predicate is mandatory and is encoded as the family registry discriminator; comparison/other reference types are excluded.
- `exchange_rate_snapshots.id = currency_conversions.rate_snapshot_id` finds the exact immutable rate evidence.

The conversion family uses `id` as its candidate cursor because each conversion row has a global primary key and one order reference. The rate-snapshot family uses `(allocation_id, conversion_id, id)`, where `conversion_id` is the joined `currency_conversions.id` projected into the result. `(allocation_id, id)` is insufficient: migration 0018 permits multiple conversions for the same order and rate snapshot when `purpose` differs, because uniqueness is `(purpose, reference_type, reference_id, rate_snapshot_id)`. Including the conversion-row identity makes each joined conversion-to-snapshot row independently pageable even when one snapshot is reused or linked more than once within the same allocation. Do not include arbitrary FX conversions whose reference type is not `order` in this allocation-scoped family. The writer is reporting-only and does not settle money; FX data is contextual evidence and must not be used to recalculate commission amounts.

## Not currently queryable

- `gold_reference_price_snapshots` and `gold_reference_conversion_records`: migration 0019 declares legacy gold-reference tables, but no current production writer/call site or allocation reference path has been established. They are not current FX evidence and must remain blocked.
- `external_payment_liability_evidence`: provider capture/refund/dispute/chargeback/payout evidence remains unintegrated or unverified.

These must remain explicit unverified dispositions. They cannot be represented as zero-row query results.

## Remaining proof before adapter implementation

- Inspect full migration history for later column/index changes and table rebuilds.
- Confirm all parent and composite foreign keys against final schema after every migration.
- Verify deployed D1 migration ceiling and actual schema version.
- Validate every cursor tuple is unique in the actual joined rowset and that the next-page predicate exactly matches the ORDER BY.
- Verify a consistent read snapshot spanning the root allocation scan and every descendant query.
- Check query plans and add indexes only after measured need and migration review.
- Keep the adapter read-only; this document authorizes no financial adjustment or state transition.

## Executable query-plan descriptors

`src/lib/commerce/retroactive-descendant-query-plan.ts` now exposes a closed plan builder from the reviewed family registry. It returns a read-only source descriptor (table or view), allocation-scope strategy, exact cursor tuple, and any mandatory projection discriminator. Schema-unverified families return a blocked result and cannot receive a query plan. The descriptor is not SQL, does not open a database connection, and does not prove snapshot consistency. Tests in `tests/retroactive-descendant-query-plan.test.ts` assert complete family coverage, blocked unknown families, exact shared-ledger filters, and view handling.

The coverage proof must now include `cursorColumns` exactly matching the registered tuple for the family. A proof using a different cursor—even if its page boundaries are internally monotonic—is rejected before row pagination is accepted. Projection families must also include their exact registered `appliedDiscriminator`.

## Source-DDL uniqueness evidence reviewed on 2026-11-11

The following constraints support the current joined-row cursor candidates. This is a branch-source review only; it does not prove that production has applied these migrations.

- Root allocation → order: migration `0005_merchant_association_pool.sql` declares `commission_allocations.order_id` UNIQUE, so one order contributes at most one allocation row.
- Legacy stockout intent path: migration `0120_stockout_route_order_evidence.sql` declares both `allocation_id` and `route_intent_id` UNIQUE on `stockout_route_fulfilled_evidence`. Thus the allocation-to-intent join is one-to-one for rows represented by this evidence table.
- Stockout chain/hop path: migration `0146_stockout_route_chains_and_order_snapshots.sql` declares `UNIQUE(chain_id, sequence_no)` on route hops, `order_id` UNIQUE on order snapshots, `PRIMARY KEY(order_id, sequence_no)` on snapshot hops, and `allocation_id` UNIQUE on fulfillment evidence. These constraints support the allocation-scoped chain/hop and snapshot-hop candidates, provided the query joins retain the complete order/snapshot/chain predicates documented above.
- FX path: migration `0018_currency_conversion_snapshots.sql` declares conversion `id` as a primary key and `UNIQUE(purpose, reference_type, reference_id, rate_snapshot_id)`. Since different purposes may produce separate conversion rows for one order and rate snapshot, the FX snapshot cursor must retain the joined conversion identity: `(allocation_id, conversion_id, id)`.
- TAHAWY aggregation: migration `0072_tahawy_aggregation_book.sql` declares the aggregation entry `id` as a primary key and stores source entitlement type/id without a direct allocation column. The source-entitlement join remains mandatory; `(source_entitlement_type, source_entitlement_id, id)` is a deterministic composite cursor, not a substitute for proving that the joined entitlement belongs to the root allocation set.

A static test now checks these exact source-DDL constraints. Any future migration that changes these constraints must update the family map, cursor contract, and test together. Query plans remain descriptive and non-executable (`executionAuthorized: false`).
