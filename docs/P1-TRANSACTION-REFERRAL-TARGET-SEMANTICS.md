# P1 Transaction Referral Target Semantics — Evidence Gate

**Status:** Original target semantics approved on 2026-11-03; the horizontal beneficiary cohort was corrected by the owner's 2026-11-05 decision. The authenticated settlement writer remains unauthorized pending exact-head verification and production gates.  
**Policy boundary:** The approved commission is 2.5% of eligible gross sale value, split 50/20/20/10. The horizontal 20% is divided equally among distinct source/referring merchants only. The final receiving/executing merchant is excluded from the horizontal reward cohort but remains in the immutable route evidence and merchant-ancestry snapshot.

## 1. Schema facts confirmed

Migration `0064_fixed_commission_components_and_referral_ledgers.sql` defines `transaction_referral_rewards` with:

- one required `beneficiary_merchant_id`;
- one required `referred_to_merchant_id`;
- one `amount_minor`, currency, rule version and eligibility snapshot;
- `UNIQUE(allocation_id, beneficiary_merchant_id)`;
- immutable guards covering both merchant identity columns and the financial/evidence facts;
- beneficiary and allocation indexes.

The row therefore represents one aggregate reward per merchant beneficiary per allocation. The schema requires exactly one target merchant identity for that row, but the approved horizontal cohort may contain multiple distinct route participants. A single scalar target cannot, by itself, preserve all route-participant roles or the sequential edges of a multi-hop chain.

The route-chain work in migrations 0146–0147 and the order-specific attribution resolver records ordered route participants with the current order/allocation, route/hop evidence, original merchant, receiving merchant and sequence. The planner's horizontal allocation is equal across the distinct verified merchant cohort. That cohort is not the same data shape as a single beneficiary-to-one-target pair.

## 2. Cases the existing scalar cannot resolve without a policy decision

For a verified route A → B → C:

- For A → B → C, A and B are the horizontal reward beneficiaries; terminal/executing merchant C is excluded. C remains present as the final receiving merchant in the immutable route evidence.
- The current reward uniqueness rule allows one aggregate reward row per beneficiary for the allocation.
- The current required target column permits only one `referred_to_merchant_id` on each aggregate row.
- The schema alone does not establish whether that target means the next hop, the previous hop, the terminal seller, the route root, or another merchant relationship.
- The terminal participant has no subsequent hop. Choosing itself, the root, or another participant as its target would invent a semantic rule not proven by the current schema.
- A merchant may appear in multiple route roles or across multiple attempts/hops. Deduplicating the reward cohort by merchant ID does not preserve those separate evidence roles.

No target mapping is to be inferred from the column name, route order, current seller, or a convenient NOT NULL value.

## 3. Safe representation direction

Keep `transaction_referral_rewards` as the single aggregate financial destination per (allocation, beneficiary). Do not weaken its uniqueness or immutable identity guards.

Before a writer is implemented, add a forward-only, append-only evidence relation under each aggregate reward that preserves every distinct route participation fact, rather than forcing all route evidence into one scalar field. At minimum, the relation should bind:

- aggregate reward ID, allocation ID, order ID and currency;
- beneficiary merchant ID;
- route-chain ID and immutable order-snapshot ID;
- exact ordered hop/evidence ID and sequence;
- source/original merchant ID and receiving merchant ID for that hop;
- participant role(s) as evidenced by the hop, without collapsing distinct roles;
- rule version and a canonical evidence snapshot/hash;
- a deterministic unique path/participation identity and idempotency key.

Insert guards must prove that every participant row belongs to the exact order's immutable route snapshot, the same allocation, the same chain, and an ordered hop present in that snapshot. Unrelated orders, product-level attempts, later-appended hops, another chain, or caller-supplied merchant identities must not authorize a row.

The aggregate reward amount remains the one financial entitlement. The child relation is evidence only; it must not create additional reward destinations. A commit guard must require that each aggregate transaction reward has the exact expected evidence set and that the sum of aggregate transaction rewards plus transaction-referral Budget Surplus equals the immutable transaction-referral component exactly.

## 4. Legacy scalar compatibility

The existing `referred_to_merchant_id` column is NOT to be repurposed or assigned a guessed value. No synthetic backfill is permitted for historical rows.

Before runtime integration, inspect all readers, reports, payout authorization and export consumers of this column on the active PR stack. If a legacy consumer requires a scalar, define a separately reviewed deterministic compatibility projection only after the business meaning is established. The normalized evidence relation remains authoritative for multi-hop route attribution. If no evidence-backed scalar meaning exists, the writer must remain blocked rather than populate a misleading value.

## 5. Required acceptance tests

- Single-hop A → B, multi-hop A → B → C, and a sale whose immutable snapshot terminates at B before C is appended.
- Original and intermediate source/referring merchant beneficiaries; the terminal executing merchant receives no horizontal reward, while all of its terminal-hop evidence remains persisted.
- A merchant appearing in multiple roles, repeated references to the same hop, and duplicate merchant IDs across hops/attempts.
- No-route order: no transaction-referral reward rows; the component is handled by the existing permitted surplus rule.
- No evidence from another order, another route chain, a later hop, or a product-level attempt may be included.
- Missing, ambiguous, duplicated, reordered or tampered evidence fails closed.
- Same-key retry is idempotent; a different key cannot create a second aggregate reward.
- Aggregate horizontal amounts remain equal, deterministic, and conserved including minor-unit remainder.
- Real Worker/D1 tests verify atomic insertion, rollback, retry, concurrency, and compatibility consumers.

## 6. Current implementation boundary

- PR #64 supplies sequential route-chain and order-specific snapshot foundations; it remains subject to its own stack review and exact-head CI evidence.
- PR #65 adds the independent vertical tree path-contribution ledger. It does not solve horizontal transaction target semantics.
- The current attribution resolver exposes verified route participants, and the pure planner exposes the distinct horizontal beneficiary cohort and equal amounts.
- No transaction-referral settlement writer, target mapping, payout, reserve release, production migration, deployment or public financial activation is implemented by this document.

**Decision:** The existing scalar target field is insufficient as the sole authoritative representation for the approved multi-hop equal-cohort policy. Preserve the field and its guards; add normalized route-participation evidence only after all active consumers are traced and the legacy compatibility meaning is explicitly approved. Keep Issue #63 and the atomic writer Issue #58 open.

## 7. Consumer and constraint trace — 2026-11-03

A targeted trace was performed on the PR #65 head across the commerce API, referral attribution resolver, planner, snapshot builder, budget-surplus access module, developer route, relevant migrations, and referral settlement migration tests.

### Application read/write consumers

- No occurrence of `referred_to_merchant_id`, `beneficiary_merchant_id`, or `transaction_referral_rewards` was found in the inspected application TypeScript files: `src/lib/api/commerce.functions.ts`, `src/lib/commerce/referral-settlement-attribution.ts`, `src/lib/commerce/referral-settlement-plan.ts`, `src/lib/commerce/referral-settlement-snapshot.ts`, `src/lib/commerce/budget-surplus-access.ts`, or `src/routes/developer.tsx`.
- The current commerce API therefore has no demonstrated runtime reader or writer of this scalar reward row. The existing settlement planner/resolver does not consume it.
- This is a scoped trace of the listed active application modules, not a claim that every possible generated query, external analytics consumer, or deployed database client has been audited. Before production use, repeat a repository-wide search on the exact merge candidate and inspect any external reporting/export consumers.

### Database constraints and historical semantics

- Migration 0064 creates the row with both merchant IDs required, a unique key on (allocation_id, beneficiary_merchant_id), and immutable financial/identity fields.
- Migration 0067 adds `trg_transaction_referral_reward_distinct_merchants`: for inserts subject to that trigger, beneficiary and referred-to merchant must differ. Its error text is “transaction referral requires two distinct merchants”. This proves the database intends two distinct merchant identities for new rows; it does **not** identify which route hop or participant the target represents.
- Migration 0067 independently caps the transaction-referral ledger at the allocation's transaction component.
- Migrations 0084, 0095, 0099, 0100, 0103, 0104, 0122, 0130, 0131 and 0132 use the table for safe-integer, positive amount, component-cap, allocation/currency/order consistency, pool conservation, reserve reclassification and immutable attribution controls. These are financial integrity consumers, not business-semantic readers of the target field.
- Migration tests exercise row insertion, cross-allocation mutation rejection, amount caps, beneficiary identity immutability, and append-only behavior. The inspected legacy-v1 fixture deliberately inserts a row with the same merchant ID in both columns, then verifies attribution immutability. That is historical fixture coverage, not permission to use self-target rows for new v2 rewards.

### Decision refinement

The trace confirms that no active TypeScript payout/reporting reader currently forces a scalar compatibility projection in the inspected application path. The field is nevertheless a NOT NULL, immutable schema requirement and the v2 distinct-merchant trigger applies to new reward inserts. The remaining decision is therefore a data-contract decision, not an active UI/API compatibility blocker.

Do not infer “next hop” or “previous hop” solely from the distinct-merchant trigger. It only establishes inequality. Keep the scalar unpopulated by any writer until the owner-approved target meaning is explicitly selected. The normalized route-participation evidence relation remains the safe way to preserve every participant and hop without changing the one-aggregate-reward-per-beneficiary financial cardinality.

No migration, runtime writer, reward insert, reserve reclassification, payout or production data change was made by this trace.

## 8. Existing owner-approval candidate and remaining evidence gap

The earlier settlement design document already records a **recommended interpretation for owner approval**; it is not an approved policy decision:

- Set `referred_to_merchant_id` to the direct receiving merchant on the first ordered hop where the beneficiary is the source merchant.
- For a beneficiary who appears only as a receiver and has no outgoing hop in the order snapshot, store `NULL`; never self-reference or invent a target.
- Preserve every source/receiver role in a separate append-only `transaction_referral_reward_route_participants` child ledger. The aggregate reward remains the only financial destination; only source merchants receive equal horizontal shares.
- Extend each immutable route participant snapshot with the exact `chainId`, `hopId`, and `sequenceNo` so the child ledger can be checked against the order's exact ordered snapshot.

This candidate preserves a nullable scalar target for historical compatibility and handles the terminal receiver without a synthetic target. The later 2026-11-05 owner correction excludes receiver-only terminal merchants from new horizontal rewards, so every new beneficiary is a source merchant with a direct outgoing target. The child evidence table and first-outgoing-hop projection remain required for intermediate merchants that are both receivers and later sources.

### Newly confirmed snapshot gap

The current resolver does query each exact ordered hop from `stockout_route_order_snapshot_hops` and the matching `stockout_route_hops`; it currently serializes the hop ID in the legacy `routeId` field and the sequence in `attemptNo`, but does not expose explicit `chainId`, `hopId`, or `sequenceNo` fields in the typed immutable snapshot. The source database does contain those identities. Before the participant child ledger is implemented, the snapshot contract should carry these explicit values and the database insertion guard should independently verify them against the exact order snapshot. Do not infer hop lineage from `routeId` or `attemptNo` in a future writer without first versioning and testing the contract.

## 9. Critical integration mismatch: v2 resolver evidence vs snapshot INSERT trigger

A further source-level trace found a concrete integration blocker between the v2 stockout route-chain tables and the settlement snapshot guard.

### Resolver source

`src/lib/commerce/referral-settlement-attribution.ts` builds the ordered participant list from:

- `stockout_route_order_fulfillment_evidence`
- `stockout_route_order_snapshots`
- `stockout_route_order_snapshot_hops`
- `stockout_route_hops`

It emits `evidenceId` as the composite `e.id || ':' || h.id`, with `routeId=h.id` (the hop ID), and uses `h.sequence_no` as `attemptNo`.

### Existing database snapshot guard

Migration `0137_referral_settlement_role_evidence_snapshot_v2.sql` validates each `routeParticipants` entry only against the legacy tables:

- `stockout_route_fulfilled_evidence`
- `stockout_route_order_intents`
- `stockout_referral_routes`

It compares `stockout_route_fulfilled_evidence.id` directly to snapshot `evidenceId`, and interprets `routeId`/ `attemptNo` as legacy route ID/attempt number. It does not join or validate against the v2 order snapshot, chain, ordered hop, or v2 fulfillment evidence tables introduced in migration 0146.

### Test coverage gap

The inspected `tests/referral-settlement-attribution-sqlite.test.ts` fixture inserts legacy `stockout_route_order_intents` and `stockout_route_fulfilled_evidence` rows. It does not build the v2 `stockout_route_order_snapshots` + ordered hop rows + `stockout_route_order_fulfillment_evidence` path and then attempt to insert a settlement header using the resolver's composite evidence IDs.

### Required correction before settlement writer

- Add a forward migration after 0148 (0149 only after confirming the complete stack order) that replaces the snapshot INSERT guard to validate the v2 schema against the exact order's immutable v2 snapshot and all contiguous ordered hops.
- Validate the exact composite evidence identity deterministically, or version the snapshot contract to carry separate `fulfillmentEvidenceId`, `chainId`, `hopId`, and `sequenceNo` fields. Do not overload legacy `routeId` and `attemptNo` with incompatible meanings.
- Preserve legacy-v1 acceptance only through an explicit compatibility branch for historical records; do not allow a v2 snapshot to pass by matching unrelated legacy evidence.
- Add SQLite integration tests that build A→B→C v2 chain data, run the actual resolver, insert the resulting settlement snapshot, and prove acceptance; also prove rejection for unrelated order, wrong chain, missing hop, non-contiguous hop, wrong allocation, and forged/composite evidence IDs.

This mismatch is now a hard blocker for route-based settlement snapshot creation. It is not fixed by the path-contribution migration 0148. No runtime writer or payout may be enabled until the forward guard and end-to-end tests pass.

## 10. Forward guard implementation checkpoint — 2026-11-03

A forward migration and an end-to-end SQLite regression test have now been added on the PR #65 stack:

- Migration `0149_referral_settlement_v2_route_snapshot_guard.sql` replaces the active settlement snapshot INSERT guard after 0148. It retains the legacy evidence validation branch and adds a v2 branch that validates the resolver's composite `fulfillmentEvidenceId:hopId` identity against the exact order snapshot, ordered snapshot-hop row, route hop, chain, allocation, fulfilled order, and terminal receiving product/merchant.
- The v2 branch requires the JSON participant count to equal the snapshot hop count and every immutable snapshot hop to have a corresponding participant entry. This prevents omitted, substituted, unrelated-order, wrong-chain, or extra legacy participants from being accepted as a v2 chain snapshot.
- The empty-route case now rejects an order that already has a v2 route snapshot, even if no legacy intent exists.
- `tests/referral-settlement-attribution-sqlite.test.ts` now builds an actual A→B→C chain, fulfills the C order, runs the production attribution resolver, serializes its snapshot, and attempts the actual settlement-header INSERT. It also asserts rejection after forging the composite fulfillment evidence ID.
- The guard intentionally keeps the current schema-v2 JSON field contract: `routeId` carries the hop ID and `attemptNo` carries the hop sequence for v2 participants; the composite evidence ID disambiguates the v2 representation from legacy route evidence. A future schema-versioned explicit-field contract remains a maintainability improvement, but is not required for this validator because it joins and proves those identities against the database source rows.

### Verification state

The code and test commits have been pushed to the PR branch. CircleCI has not yet published a check for the latest head at the time of this note. Until the exact head passes, this is **implemented but unverified**. No local Bun run is claimed. The new migration is not deployed or merged, and no settlement writer, reserve release, or payout is active.

## 11. V2 settlement guard negative-test expansion — 2026-11-02

The v2 route snapshot integration test was extended beyond a forged composite ID:

- A missing ordered hop is rejected.
- A participant whose order ID is unrelated to the settlement order is rejected.
- A participant whose allocation ID differs from the settlement allocation is rejected.
- A participant referencing a **real, valid hop from a separate route chain** is rejected. The fixture uses the same root product/merchant and canonical identity but a different receiver, proving that canonical-product similarity and a valid hop ID are not enough to authorize cross-chain evidence.
- The original forged `fulfillmentEvidenceId:hopId` rejection remains.

CircleCI `ci/circleci: verify` passed on implementation/test head `56a27b70aa2c3b7ab57fa36c331fa274b84c6a27` and on the subsequent execution-register documentation head `f7fd3cf60dc573baa8abe5b259277afe4e05af2f`.

This closes the SQLite migration-level route-snapshot validation gap identified in section 9 for the tested cases. It does **not** close real Worker/D1 batch rollback, retry, concurrency, populated-database migration, or route-handler acceptance requirements. No local Bun run is claimed.

The target-column owner decision was resolved by the owner on 2026-11-03; see section 15 for the approved mapping and implementation checkpoint. No change to `referred_to_merchant_id`, no transaction-referral reward writer, no reserve release, and no payout is authorized by this checkpoint.

## 12. Terminal-at-first-receiver acceptance case — 2026-11-02 22:18 UTC

Added a second independent route fixture to the v2 SQLite integration test:

- Chain A→B has exactly one immutable hop and its fulfilled order terminates at merchant B.
- The production resolver must return only the two evidenced merchants (A and B), one route participant, and the exact composite fulfillment-evidence/hop identity.
- The generated schema-v2 settlement snapshot must be accepted by the actual settlement-header INSERT guard.
- This is intentionally separate from A→B→C: it verifies that the terminal receiver is retained in route evidence but is not a horizontal reward beneficiary. For A→B, only A receives the horizontal share; B executes the sale and receives no horizontal referral reward.

**Verification:** new test committed at `5af9a70c29622357ad3fed8ced25469196486fde`. CircleCI was pending at the time of this documentation update; do not call this new test verified until a completed success is reported for that exact SHA. No local Bun run is claimed.

## 13. Expanded application consumer trace — 2026-11-02 22:21 UTC

A fresh branch-scoped read of the following application files found **no** reference to `referred_to_merchant_id`, `beneficiary_merchant_id`, or `transaction_referral_rewards`:

- `src/lib/api/commerce.functions.ts`
- `src/lib/commerce/budget-surplus-access.ts`
- `src/lib/commerce/commission-allocation.ts`
- `src/lib/commerce/d1-batch-readback.ts`
- `src/lib/commerce/referral-ancestry-loader.ts`
- `src/lib/commerce/referral-ancestry-resolver.ts`
- `src/lib/commerce/referral-ancestry.ts`
- `src/lib/commerce/referral-distribution.ts`
- `src/lib/commerce/referral-settlement-attribution.ts`
- `src/lib/commerce/referral-settlement-plan.ts`
- `src/lib/commerce/referral-settlement-snapshot.ts`
- `src/lib/commerce/referral-tree-path-contributions.ts`
- `src/routes/developer.tsx`

This confirms that the current resolver, planner, snapshot builder, path materializer, commerce API handler, and developer route do not presently consume the legacy scalar target field in the inspected branch. It does **not** establish that no external SQL/reporting consumer or uninspected application file exists. The writer remains absent; the field's historical business meaning cannot be recovered from a nonexistent current reader.

No schema or runtime change follows from this trace. The owner decision remains necessary before changing nullability or writing transaction-referral reward rows.

## 14. Historical candidate target mapping matrix — superseded by owner decision 2026-11-05

The following matrix makes the proposed scalar mapping concrete. It is a **candidate only**, not an approved policy or implemented schema:

| Order-specific route role | Aggregate beneficiary row | Candidate `referred_to_merchant_id` | Required normalized role evidence |
|---|---|---|---|
| A is original/source on A→B | A, once | B (first outgoing hop receiver) | A as source on hop 1 |
| B receives A→B and sources B→C | B, once | C (first outgoing hop receiver for B) | B as receiver on hop 1 and source on hop 2 |
| C receives B→C and is terminal | No reward row; terminal executor excluded | No new target row | C remains receiver evidence on hop 2 |
| One merchant appears in multiple source/receiver roles | One row due existing unique key | First outgoing receiver in sequence, if any; otherwise NULL | One immutable row per exact hop/role |
| No verified route and no route intent/snapshot | No horizontal beneficiary rows | No target row | Empty route-participant set; transaction component follows the approved no-attribution surplus path |
| Route intent/snapshot exists but fulfillment evidence is incomplete | No settlement | No target row | Fail closed; do not convert missing evidence into no-attribution |

The latest approved horizontal pool is one equal share per distinct source/original merchant that referred the sale onward. The final receiving/executing merchant is excluded from the reward cohort. The child role ledger preserves every source/receiver role, including the terminal executor, but is not an additional financial destination.

Open design questions that still require owner confirmation:
1. Is the direct receiving merchant of the beneficiary's first outgoing hop the intended meaning of the legacy scalar field?
2. Preserve NULL compatibility for historical terminal/receiver-only reward rows; new settlements exclude terminal-only merchants from the beneficiary cohort.
3. Is one aggregate row per beneficiary plus append-only per-hop role rows the desired representation for all route roles?

No schema migration, nullability change, target writer, or payout behavior is implemented by this proposal.


## 15. Owner decision and implementation checkpoint — 2026-11-03

**Original owner approval (2026-11-03):** the scalar target means the direct receiving merchant on the beneficiary's first outgoing hop in the exact fulfilled order snapshot. **Latest owner correction (2026-11-05):** only merchants that source/refer a subsequent hop are horizontal beneficiaries; the final executing merchant is excluded from reward entitlement. For A→B→C, A targets B and B targets C; C receives no horizontal reward. The immutable child ledger still records every source/receiver role for every exact hop. Historical terminal reward rows with NULL targets remain unchanged. Migration 0155 enforces that the v2 beneficiary list equals the distinct source merchant set.

### Implementation added on stacked branch `feat/transaction-referral-target-next-hop-20261103`

- Migration `0150_transaction_referral_target_and_route_roles.sql` rebuilds `transaction_referral_rewards` to make the target nullable while copying every historical value unchanged. It does not synthesize or backfill historical targets.
- The migration reinstalls the transaction reward's financial caps, safe-integer, allocation/currency, reserve-reclassification, immutable identity/facts, terminal-state, held-only payout, and beneficiary-snapshot controls.
- New append-only table `transaction_referral_reward_route_participants` records reward, settlement, allocation, order, snapshot, chain, fulfillment evidence, hop, sequence, beneficiary, and source/receiver role. Its insert guard binds each row to the exact immutable v2 order snapshot and matching persisted hop.
- The scalar projection guard enforces the first outgoing receiver or NULL. The settlement commit guard requires the exact per-beneficiary role evidence set and the same scalar projection.
- The read-only attribution resolver and immutable snapshot builder now expose explicit `fulfillmentEvidenceId`, `orderSnapshotId`, `chainId`, `hopId`, and `sequenceNo`; legacy `routeId` and `attemptNo` remain for compatibility and are checked against the explicit values.
- A pure target/role materializer and focused A→B→C tests cover A→B, B→C, C→NULL and B's receiver-plus-source roles.
- A migration test checks target nullability, preservation of the transaction reward guard set, append-only role controls, and foreign-key integrity.

### Verification boundary

**SQLite/CircleCI verified on exact head `61b52463346745fcbdf4a02e33c839d99ac20bca`.** CircleCI completed the full Bun test suite, local D1 migration smoke test, Cloudflare Worker build, server transport check, and HTTP RPC security tests for this branch. No local Bun run is claimed, and no remote/populated D1 deployment migration is claimed. The migration is not merged or deployed. No authenticated settlement writer, reserve release, payout, or public financial activation is enabled. The new route-role table is evidence only and must never become a second financial destination. Exact-head CI has passed for the implementation/test head; a populated remote D1 migration rehearsal and review remain required before merge or deployment.


## Latest owner correction — 2026-11-05: exclude the final executing merchant

This decision supersedes the 2026-11-02 equal-cohort interpretation that included every distinct original and receiving merchant.

- Horizontal entitlement belongs only to distinct source merchants that routed the sale onward.
- The final receiving merchant that executes/fulfills the sale is excluded from the horizontal reward cohort.
- A→B: A receives the horizontal referral share; B executes and receives no horizontal referral share.
- A→B→C: A and B share equally; C executes and receives no horizontal referral share.
- The full ordered route, including the terminal hop and terminal merchant, remains in the immutable evidence snapshot. Vertical merchant registration ancestry remains a separate component and is not narrowed by this horizontal exclusion.
- The scalar target for each new beneficiary is its first direct outgoing receiver. New reward rows therefore belong only to source merchants; historical terminal rows and their nullable target values are not rewritten.
- Migration 0155 enforces that the v2 snapshot beneficiary list equals the distinct `originalMerchantId` source set exactly, preventing a caller from injecting the terminal executor into the horizontal cohort.


## Exact-head verification — 2026-11-06

PR #72 exact head `aa560bd8f43162cf03fe8c0f3819a90aeea777b6` reports CircleCI `ci/circleci: verify = success`. The tested branch snapshot requires horizontal beneficiaries to equal the distinct source/original merchants only. In A→B→C, A targets B, B targets C, and terminal executor C has no horizontal reward row. Migration 0155 rejects a forged snapshot that adds C to the beneficiary set. Full route and terminal-hop evidence remain immutable. Historical terminal rows are not rewritten; no payout, reserve release, production migration, merge, or deployment occurred.
