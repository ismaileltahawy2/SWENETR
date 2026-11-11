# PDSE Retroactive 250bp Source-Family Inventory — 2026-11-11

## Purpose and boundary

This inventory records the repository evidence available for designing a read-only population scanner for retroactive 2.5% commission reconciliation. It is a source-discovery artifact, not a production data scan, financial reconciliation, payment instruction, or authorization to write compensating entries.

Branch reviewed: `docs/parallel-development-engine-20261110`.

## Confirmed allocation and currency anchors

- `commission_allocations` is the allocation root and carries `id`, `order_id`, `currency`, `gross_minor`, `commission_minor`, component shares, rule version, and versioned rate fields. Migration `0151_commission_rate_250bp_versioned.sql` explicitly preserves historical 100bp rows and applies 250bp to new current-policy rows. Rate/version facts are immutable.
- The strict current-policy admission trigger added in migration 0171 rejects new allocations unless they carry 250bp and the current split/rate versions. It does not rewrite existing allocations.
- `orders` is joined to allocations for the immutable order-side gross basis, currency, merchant, and fulfillment state. The existing read-only analyzer contract requires comparing order and allocation gross/currency facts.
- Currency definition provenance is not yet established as a complete immutable source-time record for every historical allocation. The existing P0-A gap therefore remains open. Missing authenticated source-time precision/provenance must classify a candidate as `unverifiable`, not as payable or collectible.

## Confirmed downstream financial families

| Family | Confirmed tables / evidence | What can be established | Remaining limitation |
|---|---|---|---|
| Referral reserve | `commission_reserves`, `commission_referral_reserve_balances`, `commission_reserve_reclassifications` | Settlement writer reads reserve status and balance fields; verifies gross, consumed, pending amounts and exact destination reclassifications. | Base DDL and every later status transition must be traced before declaring the family exhaustive. |
| Vertical referral | `referral_tree_rewards`, `referral_tree_reward_path_contributions` | Writer records held beneficiary rewards and path-level evidence; readback checks exact rows and path/reward conservation. | Need confirm all historical producers, reversals, status transitions, and complete scan predicates. |
| Transaction referral | `transaction_referral_rewards`, `transaction_referral_reward_route_participants` | Writer records held merchant rewards and route-role evidence; readback checks exact participant snapshots and identities. | Need confirm all historical producers, reversals, status transitions, and complete scan predicates. |
| Settlement envelope | `commission_referral_settlements`, `commission_referral_settlement_audit_events` | Writer uses allocation-scoped idempotency, preparing/committed state, audit evidence, and exact readback. | This is settlement evidence, not proof that external payouts occurred. |
| Budget Surplus | `budget_surplus_entries` | Migration 0063 defines immutable append-only entries, unique idempotency keys, allocation/currency matching, and bucket caps. Migration 0104 includes tree rewards, transaction rewards, reserves, and prior surplus in referral-share conservation. | Need include any separate surplus movement/payout families, if present, before claiming total liability closure. |
| Association minor-unit pool | `association_pool_rewards` (referenced by migration 0063) | The allocation pool is consumed by rewards, reserves, and Association surplus under database caps. | Full DDL, all reward status/reversal evidence, and the Association payout/settlement family remain to be traced. |
| Association TAHAWY | `association_reward_tahawy` | Migration 0069 defines held/eligible/payable/paid/reversed statuses, immutable facts, verified-product eligibility, and explicitly blocks eligible/payable/paid transitions pending reconciliation. | Need identify any independent reversal or payout evidence outside this table; do not infer live-currency settlement. |
| TAHAWY aggregation | `tahawy_aggregation_book_entries` | Migration 0072 defines append-only claim/reversal records, source entitlement identity, source amount/currency/precision and optional FX snapshot; unique claim and reversal constraints. | This is an aggregation-choice book, not a payout or minting ledger; migration comments explicitly exclude those actions. |
| TAHAWY component accruals | `commission_component_accruals` | Migration 0068 binds exact TAHAWY amounts to allocation component snapshots and currency/rule version. | Status transitions and external settlement remain separately gated. |
| TAHAWY Budget Surplus | `budget_surplus_tahawy_entries` | Migration 0068 defines a separate append-only TAHAWY-denominated surplus ledger with allocation FK, component, reason and idempotency. | Must not be merged with minor-unit `budget_surplus_entries` or live-currency balances. |
| Legacy stockout intent evidence | `stockout_route_order_intents`, `stockout_route_fulfilled_evidence` | Migration 0120 links a pending order to a stockout route and later fulfilled allocation; `route_intent_id` and `allocation_id` are unique in the fulfilled evidence row. | The intent itself has no allocation_id; scan only through fulfilled evidence. Product-level `stockout_referral_routes` is a separate legacy route ledger. |
| Sequential stockout route evidence | `stockout_route_chains`, `stockout_route_hops`, `stockout_route_legacy_hop_links`, `stockout_route_order_snapshots`, `stockout_route_order_snapshot_hops`, `stockout_route_order_fulfillment_evidence` | Migration 0146 establishes immutable chain/hop identity, exact ordered order snapshots, and an allocation-bearing fulfillment anchor. | Chain/hop tables require parent joins from allocation-bearing fulfillment evidence; do not infer allocation from merchant/product IDs. |
| FX reporting evidence | `currency_conversions`, `exchange_rate_snapshots` | Migration 0018 creates immutable conversions bound to exact rate snapshots. `createOrderReportingConversion` writes only fulfilled merchant-owned order conversions with `reference_type='order'` and `reference_id=order.id`; order joins to allocation through `commission_allocations.order_id`. | Reporting context only; never use FX values to recalculate commission or imply settlement. |
| Legacy gold-reference FX | `gold_reference_price_snapshots`, `gold_reference_conversions` | Migration 0019 declares legacy gold-reference price and conversion tables. | No current production writer/call site or allocation-linked path identified; keep blocked and do not treat as current FX policy. |
| External payment liability | No verified provider capture/refund/dispute/chargeback/withdrawal/payout table or source | Not established in reviewed migration set. | Explicit unresolved liability family; no assumption of zero external payment activity. |

## Strongly confirmed invariants

1. Referral reserve settlement is allocation-scoped and idempotent. The writer derives expected tree rewards, transaction rewards, route roles, Budget Surplus entries, reserve reclassifications, settlement header, and audit event, then compares exact readback.
2. A committed referral settlement is only accepted when the referral share is fully accounted for across tree rewards, transaction rewards, and referral Budget Surplus; reserve balance must show full consumption and zero pending.
3. Tree path contributions must sum to the corresponding tree reward totals.
4. Settlement tests exercise concurrent same-allocation attempts, duplicate retry, lost acknowledgement after commit, injected audit failure rollback, and injected reward insertion failure rollback.
5. TAHAWY Association payouts remain explicitly disabled in the current migration guard. The TAHAWY aggregation book does not authorize payouts, minting, live-currency movement, or Budget Surplus movement.
6. Historical 1% allocations are preserved as original facts. A 2.5% retroactive delta, if ever approved, must be represented by separate reviewed compensating evidence; it must not mutate the original allocation or silently reinterpret historical rate snapshots.

## Read-only scan completeness requirements

A production adapter must not claim a complete population until all of the following are proven:

- A stable allocation keyset scan over the entire selected historical population, with a frozen snapshot boundary and expected/scanned row counts.
- Every descendant family is scanned using a defined completeness rule, not just rows found by an inner join. Orphaned, missing, duplicated, or cross-currency descendants must be surfaced as integrity exceptions.
- The scan includes reserve rows and reserve balances, every reclassification, settlement headers and audit events, tree rewards and path contributions, transaction rewards and route participants, Association minor-unit and TAHAWY rewards, Budget Surplus entries, and TAHAWY aggregation claims/reversals.
- Refund, cancellation, chargeback, payout, withdrawal, reversal, and external payment-provider records are identified and reconciled. Their absence from the current evidence is an explicit blocker, not an assumed zero.
- Every row is compared against immutable order/allocation snapshots and authenticated currency-definition provenance.
- All query ordering, page boundaries, snapshot identity, timestamps, counts, and descendant-family checks are persisted in the scan proof object consumed by the pure analyzer.

## Open blockers — do not bridge by assumption

- P0-A: authenticated historical currency-definition release/precision provenance is incomplete.
- The logical-to-physical mapping and candidate lineage for 31 families are now recorded. Remaining work is final post-migration column/FK/index verification, deployed D1 schema confirmation, and uniqueness/query-plan proof for every joined cursor.
- Refund/chargeback/provider-capture/payout/withdrawal families have not yet been proven exhaustive.
- No production D1 scan, query adapter, or financial mutation is performed by this document.
- No historical balance, commission allocation, reserve, reward, or surplus record is changed.

## Next implementation gate

Before writing the SQL adapter, complete the remaining deployed-schema and query-plan proof: confirm the exact migration file set (including duplicate numeric prefixes), final foreign keys/indexes, cursor uniqueness after joins, and a consistent D1 read snapshot. Then implement only an injected, read-only, snapshot-bounded keyset adapter and test descendant completeness, orphan detection, cursor continuity, and stable snapshot behavior. Keep it disconnected from all write APIs.

## Logical descendant schema registry follow-up

The executable scan contract now uses 31 logical families mapped to migration-backed physical tables or explicit unverified dispositions. Shared ledgers are partitioned without overlap: `commission_reserves` (referral/rounding) versus `association_reserves`, and `budget_surplus_entries` (referral, association, other). The mapping, direct/parent-join lineage, and candidate keyset cursors are recorded in:
- `docs/PDSE-RETROACTIVE-250BP-DESCENDANT-FAMILY-SCHEMA-MAP-20261111.md`
- `docs/PDSE-RETROACTIVE-250BP-KEYSET-CURSOR-AND-LINEAGE-CONTRACT-20261111.md`

Migration 0120 verifies the order-scoped stockout intent and fulfilled-evidence tables, with allocation lineage through the fulfilled-evidence row; this is distinct from the legacy product-level route table. Migration 0018 verifies FX snapshot and conversion tables; `createOrderReportingConversion` establishes `reference_type='order'` and `reference_id=order.id`, which joins through `orders.id` to `commission_allocations.order_id`. FX records are now mapped as allocation-scoped descendants. The writer is reporting-only, not a settlement path. Legacy gold-reference snapshot/conversion tables from migration 0019 are inventoried but have no current production writer/call site and no allocation-scoped evidence path; they remain blocked and are not current FX policy. External payment capture/refund/dispute/chargeback/payout evidence remains unintegrated or unverified. A schema declaration in a migration does not prove that production has applied that migration.

The migration 0150 view `commission_referral_reserve_balances` is now represented as a distinct read-only evidence family, with `reserve_id` as its candidate cursor. Its derived consumed/pending totals must be reconciled against the underlying reserve and reclassification rows; the view is not an independent financial ledger.

## Additional settlement-lineage blocker — horizontal eligibility evidence

Source review on 2026-11-11 found that the stockout route creation path validates three fulfilled sales for the source merchant and exact canonical product, and migration 0123 independently validates the legacy route row's persisted `confirmed_fulfilled_sales` value. However, the financial attribution participant query currently reads the sequential hop/snapshot/fulfillment tables without joining each hop through `stockout_route_legacy_hop_links` to its matching `stockout_referral_routes` eligibility record. The direct `stockout_route_hops` insert guard in migration 0146 does not itself enforce the three-sale threshold.

Therefore, the ordinary API route path has a three-sale guard, but the financial attribution boundary does not yet prove that every hop it counts has corresponding persisted eligibility evidence. See `docs/PDSE-HORIZONTAL-REFERRAL-ELIGIBILITY-EVIDENCE-GAP-20261111.md` for the exact join, fail-closed conditions, and regression acceptance criteria.

A second distinct policy gap remains: the chain's maximum of three sequential hops is not equivalent to a per-merchant/per-product entitlement cap of three until a trusted restock event. A restock-epoch entitlement counter/evidence model is not established by the reviewed chain schema. Do not mark horizontal reward eligibility complete or authorize settlement based only on the existence of an order snapshot and route hops.

## Newly mapped horizontal-referral epoch evidence

The reviewed logical source inventory now includes 33 families (previously 31), adding two explicit stockout-related families:

| Family | Physical table | Allocation lineage | Evidence / limitation |
|---|---|---|---|
| Stockout restock events | `product_inventory_restock_events` | Parent join from allocation → fulfillment evidence → order snapshot hops → route hop source merchant/canonical identity/restock epoch → restock event | Migration 0172 records immutable stock replenishment and merchant/canonical-product epochs. Cancellation stock restoration is not represented as a restock event. |
| Horizontal entitlement ledger | `stockout_horizontal_entitlements` | Direct via `allocation_id` | Migration 0174 records one row per committed horizontal transaction-referral reward and constrains the merchant + canonical product + restock epoch to three entitlements. |

Migration 0173 snapshots the epoch on both the route hop and its legacy route compatibility row. Historical route rows retain NULL epoch and are not backfilled; those rows cannot establish a verified current horizontal entitlement. Migration 0175 allows the settlement snapshot's beneficiary list to be a unique subset of source merchants, because sources at the entitlement cap remain in route evidence but no longer receive the horizontal pool.

The PDSE family registry, physical mapping and read-only query-plan inventory now include both families. Restock-event scans are parent-joined, not allocation-scoped directly; entitlement rows are directly allocation-scoped. Both plans remain `readOnly=true` and `executionAuthorized=false`. This extends repository-level lineage coverage only; no production schema or data was inspected.

Migrations 0176–0177 further harden this path: 0176 verifies exact route/hop identity and bounds the stored fulfilled-sales count against persisted fulfilled orders; 0177 replaces the older all-route-merchants beneficiary cohort guard with the source-only eligible subset. Both changes preserve complete route evidence while keeping exhausted merchants out of the reward cohort.
