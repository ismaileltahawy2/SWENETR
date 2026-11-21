# Stockout Route Restock-Epoch Renewal — Implementation Design

**Date:** 2026-11-21  
**Repository:** `ismaileltahawy2/SWENETR`  
**Control branch:** `docs/execution-control-index-20261120`  
**Status:** Design evidence only; no schema or runtime behavior changed.

## Decision

Do not claim that a merchant/product can renew stockout-route eligibility after restock merely because the application calculates a new source restock epoch. The current write path and database constraints are not consistently epoch-scoped. A safe correction requires a forward-only migration that preserves all historical route, hop, notification, order-snapshot, fulfillment-evidence, and entitlement references.

## Confirmed source findings

1. Migration `0108_stockout_referral_routes.sql` defines `UNIQUE(original_product_id, attempt_no)`. The uniqueness key does not include `source_restock_epoch`, which is added later by migration 0173.
2. Migration `0109_stockout_route_sequence_guard.sql` requires `attempt_no = COUNT(all historical routes for original_product_id) + 1` and rejects any receiving merchant previously used by that original product, without an epoch predicate.
3. Migration `0147_stockout_route_product_chain_exclusivity.sql` creates a unique index on `stockout_route_chains(root_product_id)` and guards product participation across chains without an epoch predicate.
4. Migration `0173_stockout_route_restock_epoch_snapshot.sql` adds only `source_restock_epoch` to route and hop records. Its compatibility-link trigger requires that source epoch to match; no receiving-product epoch is captured.
5. Migration `0174_stockout_horizontal_entitlement_epoch_cap.sql` correctly scopes the three-entitlement cap by beneficiary merchant + canonical product + restock epoch and ties evidence to immutable route/hop/order records. Its proof depends on the legacy route link and source epoch.
6. `createStockoutReferral` reads the source merchant's current epoch and uses it to count attempts, writes that epoch to the hop and legacy route, but does not read or persist the receiving merchant/product epoch.
7. `listStockoutReferralCandidates` excludes a receiving merchant if it appears in any historical route for the original product; that exclusion is not scoped to the current source epoch.
8. The API checks a source-epoch-scoped route count while the database still enforces a global original-product/attempt uniqueness and a global historical sequence/receiver rule. Candidate visibility and write admission can therefore disagree after restock.

## Required target invariants

- Keep the three-reroute ceiling per active chain; a completed chain remains immutable evidence.
- Keep the per-merchant entitlement cap of three within that merchant's own restock epoch for the exact canonical product.
- Capture both source and receiver restock epochs at route creation. The receiver epoch must be derived from the receiving merchant and receiving product's applicable inventory-restock scope; never copy the source epoch into the receiver field.
- Scope new-chain eligibility and per-origin attempt sequencing to the source product's epoch.
- Prevent parallel/forked chains within the same product participation epoch, while allowing a genuinely new eligible epoch without rewriting prior chains.
- Preserve exact chain hop ordering, parent-hop linkage, route-to-hop compatibility links, and all order/fulfillment snapshots.
- Do not infer missing epochs for historical rows. Rows without a provable epoch remain legacy evidence and must not become renewable merely by reading current inventory state.
- Keep all financial entitlement and reward evidence append-only. No reserve release, reward reversal, payout, correction, or settlement behavior is part of this change.

## Migration work required before implementation

1. Inventory every FK, trigger, index, view, and query referencing `stockout_referral_routes`, `stockout_route_chains`, `stockout_route_hops`, and `stockout_route_legacy_hop_links`, including all migrations after 0108 and the order snapshot/fulfillment/entitlement tables.
2. Determine whether the legacy route table can be rebuilt safely despite downstream foreign keys and append-only triggers. Do not assume SQLite table rename/drop preserves the intended FK targets.
3. Evaluate a compatibility-preserving v2 route ledger or table rebuild. Whichever design is selected must preserve legacy IDs and every downstream FK reference, and must not weaken migration 0174's entitlement proof.
4. Add nullable receiver-epoch snapshots for legacy compatibility; enforce non-null/current receiver epoch only for new rows. Backfill only where durable historical evidence proves the exact epoch; otherwise retain NULL.
5. Replace global attempt/receiver/chain exclusivity guards with epoch-aware guards only after the complete dependency inventory and concurrency model are established.
6. Update candidate discovery and create admission to use identical epoch-aware predicates. Keep the database as the final authority.
7. Add migration-chain SQLite regressions with historical rows, active chains, completed chains, receiver reuse after restock, source restock renewal, legacy NULL epochs, cross-epoch isolation, same-epoch fork rejection, idempotent retries, and entitlement-cap preservation.

## Verification boundary

- Source and migration text inspected through GitHub on the control branch.
- No migration, API code, or runtime schema was changed by this design record.
- No local migration-chain suite, D1 replay, typecheck, lint, build, or browser acceptance was run here.
- No merge, deployment, hosted database operation, financial execution, or ledger mutation occurred.

## Implementation gate

Proceed to schema/API changes only after the full downstream dependency inventory is complete and the migration strategy demonstrably preserves existing FK targets and append-only financial evidence. If that cannot be established from repository artifacts, keep the change blocked and document the precise missing evidence rather than shipping a partial migration.
