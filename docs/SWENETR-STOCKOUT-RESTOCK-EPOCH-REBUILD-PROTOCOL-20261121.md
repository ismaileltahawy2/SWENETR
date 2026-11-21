# Stockout Restock-Epoch Rebuild Protocol

Status: IMPLEMENTATION DESIGN / NOT PRODUCTION-AUTHORIZED  
Date: 2026-11-21  
Scope: SQLite/D1 migration design for stockout route renewal across durable restock epochs.

## 1. Verified blockers

The migration harness now proves two independent global constraints:

1. `stockout_referral_routes` has `UNIQUE(original_product_id, attempt_no)` (migration 0108), while the sequential and notification triggers in 0109/0113 count prior attempts across all epochs.
2. `stockout_route_chains` has a global unique index on `root_product_id` (0147). A populated migration-harness test creates an epoch-0 chain and hop, appends a valid durable epoch-1 restock event, and proves that a second chain for the same root is still rejected by this index.

Migration 0173 records `source_restock_epoch` only. It does not record a chain root epoch or the receiving merchant's epoch. Legacy NULL epochs are intentionally unknown and must remain unknown.

## 2. Required epoch contract

- A new chain must snapshot the root merchant + canonical identity's current durable restock epoch.
- Every new hop must snapshot both its source epoch and receiving epoch. The next hop's source epoch must equal the preceding hop's receiving epoch.
- Legacy chain/hop rows without proven epoch data remain legacy. Never infer their epoch from current stock, current events, route status, or timestamps.
- The three-hop maximum, exact sequential parent linkage, no repeated merchant within one chain, verified canonical identity, and three fulfilled-sale eligibility requirements remain unchanged.
- Epoch renewal permits a new route lineage only when the relevant merchant/canonical inventory has entered a new durable epoch. It does not permit parallel chains within the same epoch.
- The per-chain three-hop limit and per-beneficiary entitlement cap of three within a merchant/canonical/epoch remain separate invariants.

## 3. Rebuild dependency order

The current foreign-key graph requires a coordinated rebuild; changing only the legacy route table or only the chain table is insufficient.

### Stage and preserve before dropping anything

Capture exact row values and primary/composite identities for every table below. Preserve IDs, idempotency keys, timestamps, status, nullable legacy epoch values, order/allocation references, and hop sequence. Record row counts and deterministic row fingerprints for before/after comparison.

### Drop child-first in an isolated migration test

1. `stockout_horizontal_entitlements`
2. `stockout_route_order_fulfillment_evidence`
3. `stockout_route_fulfilled_evidence`
4. `stockout_route_order_snapshot_hops`
5. `stockout_route_order_snapshots`
6. `stockout_route_order_intents`
7. `stockout_route_legacy_hop_links`
8. `stockout_route_hops`
9. `stockout_route_chains`
10. `stockout_referral_routes`

This order is a dependency hypothesis derived from the current FK graph. The migration prototype must query `PRAGMA foreign_key_list` and prove that no inbound dependency remains at each drop boundary before a production migration is authored.

### Recreate parent-first

1. `stockout_referral_routes`
2. `stockout_route_chains`
3. `stockout_route_hops`
4. `stockout_route_legacy_hop_links`
5. `stockout_route_order_intents`
6. `stockout_route_fulfilled_evidence`
7. `stockout_route_order_snapshots`
8. `stockout_route_order_snapshot_hops`
9. `stockout_route_order_fulfillment_evidence`
10. `stockout_horizontal_entitlements`

Recreate all original indexes, partial indexes, unique constraints, triggers, immutable/no-delete/no-replace guards, and settlement guards from source migrations. Do not use `CREATE TABLE AS SELECT` as a schema-copy mechanism; it does not preserve constraints, indexes, or triggers.

## 4. Candidate new constraints (must be validated in prototype)

- Keep legacy NULL-epoch route uniqueness under a legacy-only partial unique index so historical attempt identity remains protected.
- Scope new route attempt uniqueness and sequential predecessor lookup to the source restock epoch.
- Add nullable `root_restock_epoch` to chains; preserve NULL for legacy chains and require a current durable epoch for new chains.
- Add nullable `receiving_restock_epoch` to hops; preserve NULL for legacy hops and require a current durable receiver epoch for new hops.
- Replace global root-product exclusivity with an epoch-scoped rule, while preserving no-parallel-lineage behavior for the same merchant/canonical/epoch. The exact key must be tested against multiple listings sharing one canonical identity and products without a canonical identity before selection.
- Scope cross-chain product participation guards using the same inventory epoch grain as migration 0172 and the merchant dashboard. Do not silently treat NULL canonical identities as one merchant-wide product; retain the per-listing identity boundary already used by the dashboard query.

No candidate constraint above is approved for production until the populated-data rebuild prototype and all regression tests pass.

## 5. Required populated-data prototype acceptance

The prototype must include linked rows for:
- legacy route, route chain and at least two sequential hops;
- legacy route/hop compatibility link;
- order intent and fulfilled route evidence;
- order route snapshot and ordered snapshot-hop rows;
- order fulfillment evidence;
- transaction-referral reward and horizontal entitlement;
- the underlying order, allocation and merchant/product identities.

Acceptance assertions:

1. `PRAGMA foreign_key_check` returns zero rows after rebuild.
2. Every source row has exactly one matching destination row with identical IDs and preserved values, including nullable legacy epochs.
3. All route, chain, hop, order, allocation, snapshot, evidence, reward and entitlement references resolve to the same identities as before.
4. Original unique constraints, all required indexes and all append-only/immutable/no-delete/no-replace triggers exist after rebuild.
5. Direct UPDATE, DELETE and INSERT OR REPLACE attempts against evidence remain rejected.
6. The complete entitlement-to-fulfillment-to-snapshot-to-hop-to-route settlement proof remains fail-closed; missing or mismatched evidence cannot commit a settlement.
7. A new route can begin after a durable epoch increment; a second parallel route in the same epoch, a skipped attempt, a fourth hop, a repeated merchant, and a mismatched source/receiver epoch remain rejected.
8. Legacy NULL-epoch rows remain readable and immutable, and are not silently upgraded into a new epoch.

## 6. Explicit non-goals

- No changes to commission rates, distribution, eligibility thresholds, entitlement amounts, or financial ledgers.
- No rewriting or backfilling historical epochs.
- No production migration, hosted D1 operation, deployment, merge, or settlement execution.
- No weakening of migration 0178's settlement commit guard.

## 7. Evidence pointers

- Migration 0108: `migrations/0108_stockout_referral_routes.sql`
- Migration 0109: `migrations/0109_stockout_route_sequence_guard.sql`
- Migration 0113: `migrations/0113_stockout_next_attempt_requires_notification.sql`
- Migration 0146: `migrations/0146_stockout_route_chains_and_order_snapshots.sql`
- Migration 0147: `migrations/0147_stockout_route_product_chain_exclusivity.sql`
- Migration 0172: `migrations/0172_product_inventory_restock_events.sql`
- Migration 0173: `migrations/0173_stockout_route_restock_epoch_snapshot.sql`
- Migration 0174: `migrations/0174_stockout_horizontal_entitlement_epoch_cap.sql`
- Migration 0176: `migrations/0176_horizontal_entitlement_exact_sales_guard.sql`
- Migration 0178: `migrations/0178_horizontal_entitlement_required_for_settlement_commit.sql`
- Migration-harness regressions: `tests/stockout-referral-routes-migration.test.ts`
