# Stockout Route Restock-Epoch Renewal — Implementation Design

**Date:** 2026-11-21  
**Repository:** `ismaileltahawy2/SWENETR`  
**Control branch:** `docs/execution-control-index-20261120`  
**Status:** Original design record; implementation status is superseded by the dated addendum below. No production migration or deployment is authorized.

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

## Expanded dependency inventory — 2026-11-21

### Direct foreign-key dependencies on the legacy route table

- `stockout_route_legacy_hop_links.route_id` → `stockout_referral_routes(id)` (migration 0146). The link is the explicit compatibility bridge from legacy route evidence to one immutable chain hop.
- `stockout_route_order_intents.route_id` → `stockout_referral_routes(id)` (migration 0120). The intent also independently snapshots original/receiving product and merchant IDs, canonical identity, order ID, and idempotency key.
- `stockout_route_fulfilled_evidence.route_id` → `stockout_referral_routes(id)` (migration 0120). This is immutable fulfilled-order/allocation evidence.
- `stockout_horizontal_entitlements.route_id` → `stockout_referral_routes(id)` (migration 0174). This is financial eligibility evidence and is validated against reward, allocation, order, chain, hop, snapshot, fulfillment evidence, and the legacy route's exact source epoch.
- The route table also has immutable identity/no-delete guards and status-transition guards. Its table-level `UNIQUE(original_product_id, attempt_no)` cannot be relaxed by adding an index; a true epoch-scoped attempt number requires a table rebuild or a compatibility redesign that keeps every dependent reference valid.

### Chain, hop, and order-snapshot dependency graph

- `stockout_route_hops.chain_id` → `stockout_route_chains(id)`; `parent_hop_id` self-references another hop.
- `stockout_route_legacy_hop_links` references both legacy route IDs and the composite hop key `(chain_id, id)`; each hop is linked at most once.
- `stockout_route_order_snapshots` references orders, chains, terminal hops, root products/merchants, and the composite chain identity `(id, canonical_product_id, manufacturing_year)`.
- `stockout_route_order_snapshot_hops` references the snapshot composite `(snapshot_id, order_id, chain_id)` and hop composite `(chain_id, hop_id)`; it preserves exact sequence.
- `stockout_route_order_fulfillment_evidence` references the snapshot, order, allocation, chain, terminal hop, and snapshot composite.
- The 0174 entitlement trigger additionally joins fulfillment evidence → order snapshot → ordered snapshot hops → immutable hop → legacy hop link → legacy route. The 0176 and 0178 guards repeat and strengthen this exact evidence chain.

### Existing epoch grain and implication

Migration 0172 defines a restock epoch by **merchant + canonical_product_id** (with NULL-safe identity matching), not by an individual product listing. A receiver epoch snapshot must therefore be derived using the receiving merchant and the same canonical identity, and subsequent source-hop epoch must match the receiver epoch previously captured for that hop. Do not derive it from the root merchant, the root product's epoch, or the current listing's stock alone.

### Revised migration design constraints

- Add `root_restock_epoch` to new chain rows and `receiving_restock_epoch` to new hop and legacy route rows; preserve NULL for legacy rows where no durable receiver-epoch proof exists.
- On hop N+1, require its `source_restock_epoch` to equal hop N's `receiving_restock_epoch`. This proves the same merchant/canonical-identity epoch continued across the handoff.
- Chain-level root uniqueness must be scoped to root merchant + canonical identity + root epoch. Cross-chain product participation must compare the exact merchant/canonical-identity epoch snapshot, not just product ID globally.
- The legacy route attempt number is currently globally constrained by both a table-level UNIQUE and global-count trigger. Epoch-scoped attempt numbers cannot ship until that table constraint is safely redesigned. A v2 ledger must preserve legacy route IDs as stable compatibility keys for every FK above; otherwise a controlled rebuild must preserve all FK targets and triggers.
- Keep the current 0174 entitlement cap keyed by beneficiary merchant + canonical identity + the source epoch recorded on the earning hop. Receiver-epoch snapshots are routing lineage evidence; they must not silently change the entitlement grain or rewrite old entitlements.
- Preserve the global three-hop maximum per chain, the exact parent-hop sequence, and append-only evidence. Epoch renewal permits a new chain only where the relevant merchant/canonical identity has a new durable epoch; it does not permit forks or reuse inside an unchanged epoch.

This inventory is source-level evidence only. It does not prove a migration rebuild strategy is safe under the deployed D1 SQLite configuration. No schema or API code was changed.

## Migration strategy assessment after full direct-FK review

### Preferred path to prototype (not yet approved for production)

A controlled in-place rebuild of `stockout_referral_routes` is the smallest conceptual change because all four existing direct dependents can retain the same route primary keys and table name. The rebuilt schema would replace the table-level `UNIQUE(original_product_id, attempt_no)` with an epoch-aware unique key and retain all existing columns, checks, status semantics, and IDs. The migration must recreate every route trigger and index, including the guards introduced by 0109, 0112/0113, 0115, 0117, 0166, 0173, and any later migration that replaces those triggers.

This is only a prototype candidate. It is **not** safe to assume that a sequence such as create-copy-drop-rename works in D1 with foreign keys enabled or under the repository's migration transaction wrapper. Before adopting it, a migration-chain regression must prove that the existing child rows in `stockout_route_order_intents`, `stockout_route_fulfilled_evidence`, `stockout_route_legacy_hop_links`, and `stockout_horizontal_entitlements` still reference the recreated parent table, and that `PRAGMA foreign_key_check` returns no violations. The test must run the actual full migration chain with representative rows inserted before the rebuild, not merely an isolated toy schema.

### Why a v2 sidecar is not the default

A parallel v2 route ledger would avoid rebuilding the legacy parent, but it would also require parallel order-intent, fulfilled-evidence, notification linkage, and entitlement proof paths because current tables and settlement guards hard-reference the legacy route table. A partial sidecar would create two competing route authorities and could bypass the exact evidence chain enforced by 0174/0176/0178. It should be selected only if the D1 rebuild prototype fails and only with a complete v2 migration of every dependent evidence path plus explicit read compatibility for legacy rows.

### Required prototype test matrix

- Apply migrations through 0178 (and the latest repository migration) using the same migration runner used by the existing `tests/stockout-referral-routes-migration.test.ts`.
- Seed legacy routes with attempt numbers 1–3, including NULL source epochs, and seed every direct child relation with valid FK-linked rows.
- Run the candidate rebuild, then assert all original route IDs and child FK values are unchanged.
- Run `PRAGMA foreign_key_check`; assert zero rows.
- Assert all old append-only and no-replace protections still reject UPDATE, DELETE, and conflicting INSERT OR REPLACE.
- Assert legacy rows remain non-renewable and no receiver epoch is fabricated.
- Insert new epoch-aware routes with attempts 1–3 in a later source epoch; reject duplicate attempt within the same epoch.
- Assert route status notifications and intent/fulfilled evidence still resolve by the original route ID.
- Assert entitlement creation and settlement commit still require the exact route/hop/snapshot/fulfillment evidence and preserve the existing three-per-beneficiary-epoch cap.
- Test failed migration atomicity: force a deliberate constraint failure and prove the pre-migration schema/data remain intact.

### Additional issue found in current API

The candidate query excludes any receiver merchant appearing in any historical route for the origin product, without filtering by source epoch. That is an application-level global exclusion independent of the database's global receiver guard. Both must be changed together; otherwise a database migration alone will not make a previously used receiver visible after a legitimate new epoch.

### Implementation decision

Do not implement the rebuild yet. The repository test file confirms an in-memory Bun SQLite migration harness with foreign keys enabled and sequential application of all migration files, but no test has yet proven the D1 migration transaction semantics or a parent-table rebuild with populated dependent FKs. The next concrete engineering action is a disposable migration prototype and full-chain regression, not a production migration or API switch.

## 2026-11-21 — transactional rebuild spike and expanded chain-level blockers

### SQLite behavior verified in a disposable in-memory experiment

A minimal SQLite reproduction was executed with foreign keys enabled and a child row referencing a parent row. The sequence `CREATE replacement parent → copy rows → DROP original parent → RENAME replacement to original name` fails at commit even after `PRAGMA defer_foreign_keys=ON`. The child table SQL still names the original parent table, and `PRAGMA foreign_key_check` inside the transaction can appear clean, but the deferred constraint still prevents commit. Therefore, a migration that simply rebuilds `stockout_referral_routes` in place while retaining its child tables is not a proven-safe approach.

This experiment is SQLite-level evidence, not a D1 migration-runner acceptance test. Do not assume that toggling `PRAGMA foreign_keys=OFF` is available inside the D1 migration transaction. A future prototype must establish the actual D1 behavior before relying on it.

### The renewal boundary is larger than the legacy route table

The complete schema review confirms that rebuilding only `stockout_referral_routes` would still leave chain-level global exclusivity preventing renewal:

- `stockout_route_chains` has a global unique index on `root_product_id` (0147), so the same root listing cannot seed a later restock epoch chain.
- `trg_stockout_route_chain_product_not_already_routed` and `trg_stockout_route_hop_product_chain_exclusive` (0147) reject products already used in any other chain, without epoch scoping.
- `stockout_route_hops` has `source_restock_epoch` but no receiver epoch. A later hop therefore cannot prove that its source epoch equals the exact receiver epoch observed by the previous hop.
- The legacy route ledger still has `attempt_no BETWEEN 1 AND 3`, global `UNIQUE(original_product_id, attempt_no)`, and 0109 counts all historical attempts. The 0113 next-attempt notification guard also searches the preceding attempt globally.
- Candidate discovery still has an all-time receiver-merchant exclusion, so the application would continue to hide a receiver after database constraints were corrected.

### Revised implementation boundary

The next prototype must test the full route graph, not only the legacy table. The target epoch identity must be explicit at each stage:

1. Chain root: root merchant + canonical product identity + root restock epoch.
2. Hop source: source merchant + canonical identity + source restock epoch.
3. Hop receiver: receiving merchant + canonical identity + receiver restock epoch captured at route creation.
4. Following hop: its source epoch must equal the immediately preceding hop's receiver epoch.
5. Chain length: maximum three sequential hops remains invariant, independent of how many historical epochs exist.
6. Entitlement: retain the existing beneficiary + canonical identity + source epoch cap of three, and preserve the exact reward/order/allocation/snapshot/evidence proof.

A new restock epoch may permit a new chain only when the root/source epoch has advanced. Historical NULL epochs remain legacy and non-renewable; no inferred receiver epoch is allowed for old hops. The same receiving merchant may be considered again in a new epoch only if the merchant is not already a participant in the current chain and satisfies the existing three-fulfilled-sales rule.

### Migration strategy status

The simple in-place parent rebuild is rejected as an unproven migration strategy. The preferred next experiment is to determine whether D1 can safely run a migration with foreign-key enforcement disabled outside a transaction; if not, prototype a complete dependency-aware rebuild of the route graph and its direct evidence children in a disposable database. No production migration should be authored until this experiment proves that existing route, order, notification, snapshot, fulfillment, and entitlement evidence survives with zero FK violations and unchanged IDs.

### Repository regression guard added

Added `tests/stockout-route-rebuild-migration-safety.test.ts` at commit `c0bcc617a67d5cfd1ef59bdbbf479aefbfe00578`. It codifies two SQLite constraints in the Bun test suite: (1) replacing a referenced parent table inside a transaction fails at commit even when deferred FK checking is enabled, despite an apparently clean in-transaction `foreign_key_check`; (2) `PRAGMA foreign_keys=OFF` is ignored inside an active transaction. The test also verifies rollback preserves the original parent and child rows. This is a safety regression guard, not proof of the full D1 migration runner and not a production schema change. It remains unexecuted until CI reports against the exact commit.

### Dependency-ordered rebuild prototype added

Extended `tests/stockout-route-rebuild-migration-safety.test.ts` at commit `895e2dc2b1623b11d1ef439b57bd53737987998a` with a positive disposable SQLite prototype. It preserves copies of a route parent, its direct dependents, and a dependent-of-dependent fulfillment evidence row; drops FK leaves before parents; recreates the parent; restores dependents in FK order; and asserts every ID/link survives with zero `foreign_key_check` rows before and after commit.

This establishes a viable SQLite *pattern* when all dependent tables are included and restored in dependency order. It does not yet prove that the full production graph has been exhaustively enumerated, that every existing trigger/index/check/unique constraint has been faithfully recreated, or that Wrangler D1 accepts the same migration. The test remains pending exact-SHA CI.

### Exact-SHA CI result

CircleCI reports `ci/circleci: verify = success` on exact code commit `81d675d3f36105874f67b78014094848f3f828c5` ([run](https://app.circleci.com/workflow/b6b8b735-1951-41eb-b6d2-9c7f464a1eee/job/ec416b16-7821-4e57-b47b-f2f5306ed8de)). The full configured verify job includes the Bun test suite and local-only D1 migration smoke harness. Therefore the new disposable SQLite rebuild-safety tests are execution-verified on that exact SHA. This is not evidence that a production route-graph migration exists or that hosted/remote D1 has been tested.

### Cross-epoch uniqueness blocker reproduced in the real migration chain

Added a regression to `tests/stockout-referral-routes-migration.test.ts` at commit `ac6402a4e66ab533b77ddb24eb34636dc4d55291`. It applies the repository's complete migration chain, inserts a route in source epoch 0, records a legitimate origin restock epoch 1, then attempts the first route in epoch 1 with attempt number 1. The insert is rejected by migration 0108's global `UNIQUE(original_product_id, attempt_no)`, even though the API correctly computes attempt numbering within the current epoch.

This is a direct reproduction against the repository schema and actual migration harness, not a generic toy schema. It confirms that application-level epoch counting cannot deliver renewal until the parent-table uniqueness/check constraints and the dependent route/evidence graph are migrated together. The regression is authored; exact-SHA CI is pending. No production migration or API change was made.

### Additional legacy attempt-number consumers inventoried

The migration scan also found two consumers that must be changed in the same coordinated migration, not merely the table constraint:

- Migration 0113, `trg_stockout_route_next_attempt_requires_notification`, requires the immediately preceding global `attempt_no - 1` route to be notified. After epoch renewal, this must resolve the preceding attempt within the same source epoch while preserving old historical rows as legacy evidence.
- Migration 0115, `trg_stockout_final_route_hides_origin_product`, interprets `attempt_no = 3` as the terminal attempt. Migration 0146 later replaces the primary chain behavior with hop-sequence-based hiding but retains a compatibility path for unlinked legacy rows. Renewal must keep terminal behavior scoped to chain sequence for new routes and preserve the legacy fallback only for pre-chain rows.

Migration 0146 also has immutable chain/hop/order snapshot/fulfillment evidence tables and triggers. Any graph rebuild must preserve their existing identifiers and trigger contracts; do not use `CREATE TABLE AS SELECT` as a schema-copy mechanism because it omits constraints, indexes, and triggers.

### Direct evidence-child DDL and entitlement proof dependencies confirmed

The exact DDL review confirms the four direct legacy-route dependents are not interchangeable generic children:

- `stockout_route_legacy_hop_links`: route primary key plus composite chain/hop identity, with immutable/no-delete guards and a route/hop consistency trigger (0146).
- `stockout_route_order_intents`: route and order FKs, unique order and idempotency key, full route/product/merchant/canonical snapshot, pending-order validation, immutable/no-delete guards (0120).
- `stockout_route_fulfilled_evidence`: route/order/allocation/intent FKs, unique order/allocation/intent, exact fulfilled-order and allocation validation, immutable/no-delete guards (0120).
- `stockout_horizontal_entitlements`: route, chain, hop, order, allocation, reward, snapshot and fulfillment-evidence FKs; immutable/no-delete/no-replace guards; per-beneficiary/canonical/epoch cap and exact proof joins (0174/0176).

The settlement commit guard in 0178 traverses entitlement → fulfillment evidence → snapshot → snapshot hops → hop → legacy link → legacy route and cross-checks the route participant snapshot. A route-table rebuild must therefore preserve both direct FKs and the transitive proof graph, including every trigger and unique index. It is unsafe to temporarily weaken entitlement or settlement triggers to make the migration pass.


## Implementation status superseding the original design-only findings — 2026-11-21

**Status: implemented in the current control-branch source/migration chain; production authorization remains separate.** The original findings above accurately describe the pre-renewal state, but they are superseded by migrations 0221 and 0222 and the current API/query implementation.

### Implemented source and schema changes

1. `0221_stockout_route_chain_membership_restock_epochs.sql` adds nullable `root_restock_epoch` to route chains and nullable `receiving_restock_epoch` to route hops. New chain roots and receiving endpoints must match the current durable epoch derived from merchant + canonical product identity. Legacy NULL epoch records remain unknown/non-renewable. Chain exclusivity and cross-chain participation are scoped to the relevant merchant/product epoch.
2. `0222_stockout_route_attempts_scoped_to_restock_epoch.sql` rebuilds the legacy route table and dependent route evidence while preserving existing IDs and row content. New route attempts are unique/sequential within source product + source restock epoch; legacy NULL epochs retain their separate uniqueness boundary. It restores route status, notification, intent, fulfilled-evidence, compatibility-link and horizontal-entitlement guards.
3. `createStockoutReferral` reads the source merchant's current epoch and the receiving merchant's current epoch independently, verifies at least three fulfilled sales for both merchants against the exact canonical identity, and snapshots both epochs on the hop and legacy route.
4. `listStockoutReferralCandidates` scopes source attempt count and receiver participation to the current durable epoch, blocks unknown legacy epochs from renewal, requires three fulfilled sales for the receiver, and permits continuation of the active incoming chain without permitting a parallel/forked chain.
5. The per-beneficiary horizontal entitlement cap remains a separate invariant: at most three committed entitlements per beneficiary merchant + canonical identity + that merchant's source restock epoch. It is not the same as the per-chain three-hop/reroute limit.

### Regression evidence present

- `tests/stockout-referral-eligibility.test.ts` covers epoch-scoped route count, renewed source epoch, active incoming chain continuation, root/source/receiver epoch snapshots, receiver membership scoped to current epoch, and fail-closed treatment of unknown legacy epochs. Its SQL-focused regression executes the lineage predicate against an in-memory SQLite fixture.
- `tests/stockout-referral-routes-migration.test.ts` is the migration-chain/populated route evidence suite, including the route/hop/order/allocation/fulfillment rebuild checks recorded in the execution-control index.
- Exact control-branch head `94745c1fbbce18f7c734aa86f3fb94422e7b0ce4` reports `ci/circleci: verify = success`. This is CI evidence for the configured suite, not proof of a production D1 migration rehearsal or deployed behavior.

### Remaining release boundary

- No hosted or production D1 migration has been run or authorized here.
- No production route records, entitlement records, reserves or payouts were changed.
- Historical rows with NULL epoch remain unknown; do not backfill them from current stock or timestamps.
- The vertical-referral path-grain policy gate documented in the referral settlement review is independent and remains unresolved; this restock-epoch implementation does not decide it.

This addendum supersedes only the earlier statements that epoch renewal, receiver-epoch capture and epoch-scoped route attempt uniqueness were still unimplemented. It does not authorize merge, deployment or production migration.
