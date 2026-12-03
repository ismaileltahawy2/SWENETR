> **HISTORICAL ROLLOUT DESIGN — NOT CURRENT POLICY AUTHORITY (2026-11-27).** Preserve this document for schema/versioning provenance only. New orders use root-to-leaf 1:2:4:8... weighting, and the independent V4 vertical/horizontal pool policy. Current policy: [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md).

# Registration-referral weighting — versioned implementation design

**Date:** 2026-11-07  
**Target:** `fix/commission-reserve-terminal-states`  
**Status:** DESIGN ONLY — no schema, runtime, settlement, or payout behavior changed  
**Owner policy:** registration referral is vertical; transaction referral is horizontal. One actual ancestor per level in the referred account's verified ancestry chain. The new normalized root-to-leaf weights are 4:2:1 for three levels (each lower level has half the immediately higher level's weight).

## 1. Version identifiers

Use explicit immutable identifiers in the eventual implementation:

- `registration-tree-v1-child-double-parent`: historical behavior currently present in both live-currency and TAHAWY splitters; root-to-leaf weights are 1:2:4 for three levels.
- `registration-tree-v2-parent-double-child`: owner-approved behavior for newly placed orders after the versioned rollout; root-to-leaf weights are 4:2:1 for three levels.

The existing edge label `referral-tree-v1-parent-half-child` is an ancestry-edge rule label, not proof of the algorithm used to allocate an order's reward pool. Do not copy or reinterpret it as an order's allocation version.

## 2. Required immutable evidence chain

The implementation must bind one weighting version to the economic event, not infer it later from deployment date or current code:

1. At order placement, write `orders.referral_tree_rule_version` as v2 for new orders. A pre-rollout accepted order must retain v1 if it is fulfilled after rollout.
2. At fulfillment, copy the exact order value to `commission_allocations.referral_tree_rule_version`; a database guard must reject missing or unequal values.
3. Each registration-tree reward must persist `tree_rule_version` matching its allocation and order.
4. The settlement planner, materializer, replay path, and read-back validator must dispatch on the persisted version. They must reject NULL, unknown, or mismatched versions.
5. TAHAWY uses the same selected version and geometric weights with bigint arithmetic. Live-currency uses integer minor units. Neither path may use floating point.
6. The horizontal transaction-referral allocator remains equal-share across eligible prior merchants and is not versioned by or passed through the vertical tree weighting function.

## 3. Historical data and migration safeguards

Before authoring a migration, inspect the exact target-branch schema and migration ledger, then run populated-fixture tests against representative existing states. Do not assume row counts or silently backfill from a current deployment date.

Required treatment:

- Existing orders with no explicit weighting snapshot are historical v1 only where source/schema evidence proves they were created under the current 1:2:4 implementation. If that cannot be proven for a row, quarantine/fail closed; do not guess.
- Existing allocations and reward rows must retain their original amounts, identities, ancestry snapshots, settlement links, and statuses. Add version metadata without rewriting economic amounts.
- Existing committed settlements are immutable historical evidence. Never re-materialize them under v2.
- Accepted-but-unfulfilled pre-rollout orders must be explicitly covered: they retain their captured v1 version through later fulfillment.
- New orders receive v2 only after the migration and all write/read paths are deployed together.
- Add immutable-field triggers/guards for order and allocation versions; prevent reward version mismatch.
- Do not enable payout, release held rewards, move funds, or alter production data as part of this work.

## 4. Implementation sequence

1. Inventory every order insert path, allocation insert path, reward writer, settlement planner, materializer, replay, read-back, reversal, and administrative reconciliation path. Confirm no alternate V3 planner or TAHAWY path is missed.
2. Design the populated migration using actual schema and fixture states; establish the migration number from the current ordered migration directory, never by guessing.
3. Add pure version-dispatching live-currency and TAHAWY splitters. Preserve the existing public/default behavior as v1 until every caller supplies a persisted version.
4. Add order snapshot capture and immutability; add fulfillment copy/equality guard.
5. Add reward version persistence and settlement/replay/read-back dispatch. Missing/unknown/mismatch must fail closed.
6. Add populated migration tests and behavioral tests: v1 historical vector, v2 two/three/four-level vectors, one/zero beneficiary, largest remainder, deterministic ties, TAHAWY bigint conservation, accepted pre-rollout order fulfilled post-rollout, retries, concurrency, reversal, and settlement replay.
7. Run the complete configured CI suite on the exact final commit. CI success is not production verification.
8. Keep payout and reserve release disabled until separate acceptance and explicit authorization.

## 5. Exact acceptance vectors

For a three-level pool of 700 minor units:

| Version | Root | Middle | Nearest ancestor |
|---|---:|---:|---:|
| v1 legacy 1:2:4 | 100 | 200 | 400 |
| v2 approved 4:2:1 | 400 | 200 | 100 |

For a 500-minor-unit v2 pool, largest-remainder apportionment is 286 / 143 / 71 (root to leaf), totaling exactly 500. The corresponding TAHAWY test must use bigint and conserve the exact integer pool.

## 6. Explicit non-goals

This design does not change the 50/20/20/10 commission component policy, the pool amount, the vertical-vs-horizontal channel boundary, the customer exclusion from their own ancestry, Association eligibility, stockout reroute limits, the separate three-entitlement stockout compensation requirement, FX display behavior, settlement activation, payout, deployment, or production data.


## 7. Target-branch source audit — 2026-11-07

The active branch was inspected directly, including the complete recursive Git tree (966 tracked blobs; tree response not truncated), relevant TypeScript modules, and migrations.

### Confirmed implementation findings

- `src/lib/commerce/referral-distribution.ts` implements legacy ascending root-to-leaf weights `1:2:4` for both safe-integer minor units and bigint TAHAWY.
- `src/lib/commerce/referral-v3-settlement-plan.ts` independently implements the same ascending `2^depth` weighting in both minor-unit and TAHAWY reward-line builders. Updating only the older splitter would therefore leave V3 settlement using the old behavior.
- V3 recipient validation requires one ordered beneficiary at each contiguous depth and checks exact identity equality against the evidence snapshot. It does not intentionally fan out to same-depth peers.
- `referral-channel-v3-independent-mechanisms` versions the evidence/channel structure, not the geometric tree-weighting algorithm. It cannot substitute for the dedicated weighting version specified above.
- V3 currently models two separate vertical ancestry subjects (merchant registration ancestry and customer registration ancestry) and one horizontal merchant-only stockout route. The geometric weighting must be applied independently to each verified vertical ancestry after the vertical subpath allocator has determined its pool; do not merge the two chains or move value between their pools.
- The V3 plan currently derives weights from recipient array position. Its versioned replacement must use validated `depthFromRoot` with contiguous root-to-leaf ordering and must bind the selected algorithm to the immutable order/allocation/reward version. Horizontal allocation remains equal-share and must not pass through tree weights.
- Migration 0153 snapshots commission terms, 0154 binds allocation to that snapshot, and 0155–0157 version the referral-channel allocation only. None persists a dedicated geometric weighting version on the order, allocation, or tree reward.
- Migration 0066's `referral_tree_edges.rule_version` is an edge-policy label and is not the economic allocation algorithm snapshot.

### Migration namespace constraint

The recursive tree shows active migration files through `0160`, but the namespace is not a clean sequential series: there are duplicate numeric prefixes at 0116–0119 and 0122–0123, and the visible numbered set has no 0137–0152 files. The D1 migration ledger is a separate runtime fact and was not read in this GitHub tree inspection. Do not select a new migration prefix merely by assuming the highest visible number is authoritative; first inspect the exact migration runner ordering, `d1_migrations` contents in a disposable populated test database, and the branch's migration filename checks. Preserve all existing duplicate-prefix files and ordering.

### Scope of this audit

This is source inspection only. No runtime code, migration, test, settlement, payout, or production data was changed by this audit. The dedicated weighting version remains unimplemented. Existing v1 behavior must remain available for all historical orders and replay paths; the new 4:2:1 rule must not be activated until every writer, reader, V3 path, TAHAWY path, and migration guard is version-aware.


## 8. Order/fulfillment/replay writer audit — 2026-11-07

Direct inspection of `src/lib/api/commerce.functions.ts` confirms the following active path on this branch:

1. Order placement currently has one visible `INSERT INTO orders` path in the commerce server function. It writes the buyer-paid commission snapshot, but no registration-tree weighting version.
2. Fulfillment currently has one visible `INSERT INTO commission_allocations` path. It writes `referral_channel_rule_version` but no tree-weighting version copied from the order.
3. Fulfillment replay reads `referral_channel_rule_version`, recomputes the current fixed commission components and referral-channel availability, and validates the allocation against those current calculations. It does not select a separate persisted tree-weighting algorithm.
4. The settlement materializer inserts `referral_tree_rewards` with `rule_version`, ancestry snapshot, and attribution evidence, but the insert does not persist a dedicated tree-weighting version. The horizontal reward writer is a separate insert into `transaction_referral_rewards`.
5. The current V2 materialization/replay path is the one wired into this API module. The V3 settlement planner is a separate pure planning module in the inspected source; no direct call to `buildReferralV3SettlementPlan` appears in this API file. Do not claim V3 persistence/writer is active merely because its planner and schema design exist.

### Consequences for implementation

- The version must be captured at order placement, not first inferred at fulfillment. An accepted pre-rollout order fulfilled after rollout must continue to use its order-bound legacy version.
- The fulfillment insert must select/read the persisted order version and copy it into the allocation in the same atomic batch; SQL guard equality must bind the two.
- The reward materializer must persist and validate the version against both order and allocation. The replay/preflight/read-back path must select the same version and use the matching pure splitter.
- Both the current V2 path and the future V3 path need explicit handling. V3 must not inherit V2's default or infer a weighting algorithm from `referral-channel-v3-independent-mechanisms`.
- Existing `rule_version` values on reward rows are already used for commission split identity and must not be repurposed as the tree-weighting version.
- The existing order snapshot migration pattern demonstrates that legacy rows can retain a default/NULL state while new rows are guarded; however, tree-weighting migration needs its own populated fixture and explicit treatment of legacy accepted orders. Do not reuse commission-payer fields or channel-version columns.

### Migration runner observation

The repository's local D1 harness invokes Wrangler migrations twice with `--local` and checks every checked-in SQL filename against `d1_migrations`. It is explicitly test-only. This source review does not execute that harness or inspect a populated local D1 ledger. New migration naming and ordering must be validated by that harness and the migration-specific populated tests before claiming migration acceptance.


## 9. First isolated implementation slice — 2026-11-07

Added `src/lib/commerce/registration-referral-weighting.ts` and `tests/registration-referral-weighting.test.ts`.

The new pure module introduces two explicit immutable algorithm identifiers:

- `registration-tree-v1-child-double-parent`: historical root-to-leaf `1:2:4`.
- `registration-tree-v2-parent-double-child`: approved root-to-leaf `4:2:1`.

It exposes a version-required exact bigint allocator, a safe-integer minor-currency adapter, and a bigint TAHAWY adapter. Both algorithms use deterministic largest-remainder apportionment with root-to-leaf tie breaking. It rejects unknown versions, malformed/duplicate identities, invalid amounts, and ancestry deeper than the existing verified ancestry loader's 64-edge cap. An empty chain leaves the entire pool undistributed.

Tests cover the historical and approved vectors, the 500-minor-unit v2 result `286/143/71`, one/two/three-recipient chains, exact TAHAWY conservation, empty-chain behavior, and fail-closed inputs.

**This is intentionally an isolated primitive only.** Existing production callers and the V3 planner have not been switched to it. No order snapshot, allocation snapshot, reward writer, settlement reader, migration, payout, or historical row has changed. The old splitter remains the active behavior until the complete immutable version propagation and populated migration checks are ready. The CircleCI result for the implementation commit is pending at the time of this note.


## 10. Legacy splitter compatibility refactor — 2026-11-07

The existing `distributeReferralTreePool` and `distributeReferralTreePoolTahawy` exports now delegate to the new versioned primitive with the explicit historical v1 identifier. This centralizes the arithmetic while preserving the currently active root-to-leaf `1:2:4` result for all existing callers. The horizontal transaction-referral equal-share implementation remains separate and unchanged.

This is a compatibility refactor, not activation of the approved v2 rule. No current production caller selects v2 yet. The V3 planner still contains its own inline weighting logic and remains a separate required integration target; it must receive a persisted version explicitly rather than silently defaulting to v1 or v2. Exact-head CircleCI validation for this refactor is pending at the time of this note.


## 11. V3 planner version binding — 2026-11-07

The V3 pure settlement planner now requires an explicit `treeWeightingRuleVersion` input for both minor-currency and TAHAWY planning. It rejects missing/unknown values at runtime, returns the selected version in its plan, and delegates each vertical merchant/customer ancestry subpath to the shared versioned registration-tree allocator. The two vertical subpath pools remain separate and are weighted independently. The horizontal merchant-only route remains equal-share and does not use geometric weights.

Added `tests/referral-v3-settlement-plan.test.ts` covering:
- v2 4:2:1 across both independent vertical subpaths;
- v1 1:2:4 historical compatibility;
- equal horizontal shares, independent from tree weights;
- exact TAHAWY amounts and pool conservation;
- rejection of an unknown weighting version.

This is still planner-level version binding only. The V3 planner has not been connected to a database writer, and no order/allocation/reward row currently persists this version. It is not evidence that V3 is the active settlement path. Exact-head CI is pending until the latest commit is checked.


## 12. Version dispatch in the existing V2 planning layer — 2026-11-07

The active legacy settlement planning layer is now prepared for an explicit algorithm version without changing its current behavior:

- `buildReferralSettlementPlan` remains a compatibility entry point pinned to historical v1.
- `buildVersionedReferralSettlementPlan` requires an explicit persisted weighting version and returns it with the plan.
- `buildVerifiedReferralAttributionPlan` remains pinned to v1 for existing API callers.
- `buildVersionedVerifiedReferralAttributionPlan` accepts the explicit version, retains the same verified ancestry and horizontal journey evidence rules, and delegates to the versioned settlement planner.

Tests now verify that the same three-account ancestry produces v1 `10/20/40` and v2 `40/20/10` for a 70-minor-unit pool. The active API still calls the compatibility entry point, so it continues to use v1 until the order snapshot is implemented and propagated. No caller silently switches to v2.

Exact CircleCI verification succeeded for the versioned settlement-plan commit `4c8f9828d7e7a2bc60a6e82c48e1f404ee89d1d6`, attribution dispatch commit `3b89c12dbf42746e959de8e0e4b96201e8d7ae12`, and test commit `ec89b8972b1713d0251cfe2c0d094448f7654006`.


## 13. Immutable version snapshot migration and runtime propagation — 2026-11-07

Added migration `0161_registration_tree_weighting_version_snapshots.sql`.

The migration adds a dedicated `referral_tree_rule_version` field to:
- `orders`;
- `commission_allocations`;
- `referral_tree_rewards`;
- `commission_referral_settlements`.

All four columns default to historical v1. Existing rows acquire v1 from the column default, without UPDATE statements against append-only financial ledgers. A legacy worker that omits the new field therefore continues to create v1 orders and v1 allocations/rewards/settlements. The current order writer explicitly snapshots v2, and the current fulfillment/settlement writers explicitly copy it. If an older worker attempts to process a v2 order, its implicit v1 allocation or settlement version fails the equality guards rather than mislabeling v1-computed amounts as v2.

Database guards now:
- reject a newly inserted order that attempts to select historical v1;
- freeze the order's algorithm version;
- require each allocation to copy the exact order version;
- require each registration-tree reward to copy the allocation version;
- require the referral settlement header to match both order and allocation versions;
- freeze each persisted version field.

The application now copies the order snapshot into the fulfillment allocation. Fulfillment replay checks that allocation and order versions still match. The owner-only settlement evidence loader reads both persisted values, rejects missing/unknown/mismatched versions, passes the exact version into the versioned attribution planner, and includes it in the evidence snapshot. The settlement materializer persists the same version in each tree reward and the settlement header; read-back verifies those values. Horizontal transaction-referral reward rows remain unversioned by this tree algorithm and keep equal-share treatment.

Added `tests/registration-tree-weighting-version-migration.test.ts` for historical backfill, new-v2 defaults, exact order/allocation/reward/settlement immutability, and mismatched-version rejection. The local D1 smoke script now checks the new columns and guards.

**Scope boundary:** this does not activate payout, release reserves, change commission percentages, change horizontal referral distribution, or alter old financial amounts. The new v2 weighting applies only to orders created after migration 0161; pre-existing orders remain v1 even if fulfilled or materialized later.


## 14. Superseding owner policy confirmation — 2026-11-18

This section supersedes the former proposed V2 owner policy (4:2:1) and the earlier 1:2:4-only target for future referral policy. The owner has now confirmed two independent commission referral pools: 20% horizontal merchant transaction-route referral and 20% vertical account-tree referral. The total commission split remains 50% project / 20% horizontal / 20% vertical / 10% Association.

The horizontal pool is shared equally among eligible merchant referrers/participants in the transaction route. The vertical pool is split into 10% for the merchant account tree and 10% for the customer account tree. Each vertical 10% uses root-to-nearest-executor weights 1:2:4:8, with weight 8 assigned to the first ancestor above the transaction executor and weight 1 to the root. Neither transaction party may receive horizontal or vertical referral commission for that transaction; there are no horizontal customer referrals.

The old V1 implementation computes (2^{depth}), so it matches 1:2:4:8 only for exactly four ancestors and extends the sequence for longer chains. The owner has not yet specified whether the new rule is capped at four eligible ancestors or continues geometrically beyond four. The current V3 enrollment accepts only V1/V2; no new policy version has been activated. Do not relabel historical V1/V2 rows or rewrite old order, allocation, reward, or settlement snapshots.

The current V3 cross-mechanism fallback (moving one absent mechanism's pool to the other mechanism) also requires explicit confirmation against the owner's independently stated 20% + 20% pools. Current code's own-principal exclusion is insufficient to prove that both transaction parties are excluded from every beneficiary list. Horizontal minor-unit remainder handling and historical compatibility behavior must be reconciled.

Implementation remains blocked pending the chain-depth rule, absent-path pool disposition, both-party exclusion design, deterministic rounding/remainder rule, full snapshot writer/reader inventory, populated migration tests, replay tests, and isolated D1 integration tests. This is a policy/source reconciliation addendum only; no production behavior changed.


## 15. Target-branch snapshot propagation audit — 2026-11-18

The active new-order insert in `src/lib/api/commerce.functions.ts` explicitly writes `REGISTRATION_TREE_RULE_V2` (4:2:1). Migration 0161 defaults omitted version values to V1 for compatibility. Fulfillment copies the order's version into the allocation; the legacy settlement evidence validator and replay path require version equality; the legacy planner has an explicit persisted-version entry point, while its compatibility entry point remains pinned to V1. V3 enrollment/migration 0166 and V3 settlement accept only V1/V2. No active source path accepts a dedicated owner-policy version for 1:2:4:8.

This means the confirmed owner policy is documented but not active for newly placed orders. V1's geometric formula yields 1:2:4:8 only for exactly four eligible ancestors and extends beyond four; V2 remains 4:2:1. Preserve existing V1/V2 snapshots and settled rewards. Do not change the new-order writer to V1 until the owner defines the chain-depth rule; then add a distinct immutable version and propagate it through all order/allocation/enrollment/reward/settlement/replay readers and migrations with populated D1 tests.


## 16. Owner decision: no policy depth cap — 2026-11-18

The owner explicitly confirmed unbounded geometric weighting: for every finite valid ancestor chain, root-to-nearest-executor weights continue as 1, 2, 4, 8, 16, 32, 64, ...; the weight at root-based depth (d) is (2^d). The executor is not a beneficiary. The same rule is applied independently to the merchant-side and customer-side 10% vertical pools.

There is no business-rule maximum depth. The current source's fixed 64-entry checks in the weighting primitive and ancestry loaders are implementation guards and cannot be treated as an owner-approved policy cap or used to silently truncate ancestry. A future implementation must use exact BigInt arithmetic for powers, denominators, products and apportionment; detect cycles and malformed/incomplete edges; fail closed if it cannot establish the complete finite chain; and explicitly document operational resource limits. “No policy cap” does not mean the service can process an infinite chain or ignore runtime/database limits.

Create a distinct immutable weighting rule version and propagate it through new-order snapshots, allocations, V3 enrollment, schema checks, settlement planners, evidence, replay and all tests. Historical V1/V2 order and settlement snapshots remain unchanged. Other activation blockers remain as listed in Sections 14–15: both-party exclusion from every beneficiary set, cross-pool absent-path transfer policy, horizontal minor-unit remainder policy, complete writer/reader inventory and populated D1/replay verification. No production code or financial data changed as part of this decision record.


## 17. Additional ancestry guard audit — 2026-11-18

The V3 ancestry batch guard contains its own explicit >64-edge rejection. Together with the 64-step V3 role loader and weighting primitive, the current path cannot implement the owner's unbounded policy. The guard's principal map enforces role-consistent identities across merchant/customer paths, but the inspected conditions do not establish cross-exclusion of both order principals from every beneficiary set. The new version must make the exclusion explicit and test it at evidence creation, batch guard, settlement planning and persisted replay. No code was changed.


## 18. Owner direction: consolidate the existing vertical-referral path — 2026-11-18

The owner has explicitly rejected creating another standalone referral path followed by a separate round of tests. The implementation direction is now to consolidate the existing legacy settlement path and the already-existing V3 vertical subpath logic behind the current shared referral policy, then apply the final owner rules through the existing order/fulfillment/replay lifecycle. Do not add a parallel settlement route or duplicate ledger.

### Canonical vertical arithmetic

- The final vertical sequence remains root-to-nearest-executor weights 1, 2, 4, 8, 16, 32, ... for every complete finite chain. The executor is excluded.
- The existing V1 geometric formula is mathematically identical to this rule for every finite depth. Keep V1 available for historical snapshots; V2's reverse weighting remains unchanged for historical orders already bound to it.
- The common `registration-referral-weighting.ts` primitive is the sole arithmetic implementation for the legacy compatibility facade, legacy settlement planner, and V3 planner. Horizontal merchant-route allocation remains outside this module.
- The pure weighting primitive no longer imposes a 64-edge policy/implementation cap. BigInt powers, numerators, denominators, and largest-remainder allocation remain exact.

### Complete-chain operational guard

- A shared `MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES = 1024` is now used by the legacy loader, V3 role loader, pure ancestry resolver, and V3 batch guard.
- This is a service resource budget, not a business eligibility limit. Loaders require an additional terminal query to prove completion; a chain that exceeds the budget is unverified and cannot produce a partial payout.
- Cycle detection, duplicate-parent detection, role binding, and fail-closed handling remain mandatory.

### Integration status and non-regression boundary

- Source edits in this sequence updated the common arithmetic primitive, the legacy and V3 ancestry guards, and focused tests. These edits do not activate a new financial policy version.
- The active order writer still snapshots `registration-tree-v2-parent-double-child`; the existing legacy attribution path still carries one registration ancestry chain. It therefore does not yet implement the final two independent vertical subpaths (merchant 10% and customer 10%) in the active writer.
- The V3 planner already models the two vertical subpaths and delegates both to the common arithmetic primitive, but its broad-mechanism pool-transfer behavior is a separate policy concern. The final policy keeps the vertical 20% and horizontal 20% pools independent; no vertical-to-horizontal or horizontal-to-vertical transfer may be introduced into the consolidated path.
- For the vertical pool itself, preserve the confirmed rule: split 10%/10% when both role paths are present; if one role path is authoritatively absent, the full vertical 20% goes to the other present path; if both are absent, route the unassigned vertical pool to SWENETR Budget Surplus; if either path is unverified, hold the vertical pool rather than treating uncertainty as absence.
- Exclude both transaction principals (executing merchant and purchasing customer) from every referral beneficiary set, including cross-role candidate sets. Keep horizontal customer referrals disabled.
- Do not change persisted V1/V2/V3 order, allocation, enrollment, reward, settlement, or replay snapshots. Do not rewrite settled amounts. Do not change financial writers, reserves, or migrations until the consolidated existing writer can persist and replay both vertical subpaths atomically.

### Verification status

- The focused tests were updated to cover a 65-level geometric chain and the shared 1024-edge operational guard. The repository test suite has not been run in this environment.
- GitHub Actions check `verify` for the current source-edit sequence reported failure without step details; CircleCI status was pending at the last status read. Treat all code edits in this section as CODED / NOT TESTED, not accepted.


## 18. Owner instruction to consolidate the existing path — 2026-11-18

The owner explicitly directed that the existing path be corrected and all vertical commission distribution paths be consolidated, rather than creating another independent route and testing it separately. Therefore, this document's earlier proposal for a new standalone weighting/settlement route is superseded as an implementation direction.

The final geometric policy is already represented by the existing V1 arithmetic: root-to-nearest ancestor weights 1,2,4,8,16,... for every finite complete chain, executor excluded. No new weighting algorithm or parallel settlement route is required. Persisted V2 snapshots remain historical and must continue to replay using their original 4:2:1 behavior. The active new-order snapshot remains unchanged until both role-bound vertical paths are integrated end-to-end; do not flip the order writer alone.

The existing V3 planner already accepts merchant and customer vertical ancestry subpaths, while the active legacy attribution/settlement path still loads one ancestry chain. The required work is to consolidate the V3 dual-subpath evidence and allocation semantics into the existing lifecycle and ledger/replay contract, not activate V3 as a second live route. Both order principals must be excluded from every vertical and horizontal beneficiary set. The common BigInt primitive and operational ancestry guards have been updated, and focused tests have been edited but not run. No financial writer, migration, reserve, reward, or historical row was changed in this slice.
## 19. Current consolidated-path source audit — 2026-11-18

This section supersedes the implementation-status claims in sections 14–18 that the active writer still selects geometric V2 or that the active legacy path carries only one vertical ancestry. The current branch source now contains the following integrated behavior:

1. `placeOrder` snapshots `REGISTRATION_TREE_RULE_V1` (the final unbounded geometric sequence) and `REFERRAL_DISTRIBUTION_POLICY_V2` (the independent vertical/horizontal pool policy). These are separate version namespaces. `REGISTRATION_TREE_RULE_V2` remains supported only for already-persisted reverse-weighted historical snapshots.
2. Standard V2 fulfillment preflight loads both role-bound paths: merchant ancestry and customer ancestry. It builds one `commission_referral_v2_vertical_evidence_snapshots` row bound to the exact order, allocation, principals, tree rule and distribution policy, and adds an in-batch guard that rechecks both paths before the atomic fulfillment batch commits.
3. Standard V2 preview and fulfilled-order replay load that immutable two-path snapshot. They do not rebuild standard V2 vertical beneficiaries from the mutable live graph. The separately enrolled V3 path remains separate and is not the active consolidated settlement route.
4. The existing `buildVersionedVerifiedReferralAttributionPlan` and `buildVersionedReferralSettlementPlan` consume the customer and merchant ancestry together. Both use the shared BigInt weighting primitive independently for each role path. Destination construction retains `treePath` and role-bound evidence in each reward's ancestry/attribution snapshot; horizontal merchant rewards remain a separate equal-share destination.
5. The settlement materializer and exact read-back verifier preserve order/allocation/reserve/settlement linkage and compare the expected destination rows. No second ledger or parallel settlement route is required.

### Confirmed pool policy and version semantics

- Ordinary commission remains 2.5% of gross sale value, split 50% project / 20% vertical / 20% horizontal merchant route / 10% Association.
- The vertical 20% is split 10% merchant ancestry + 10% customer ancestry when both are verified-present. An authoritatively absent role path gives its 10% to the other verified-present vertical role path; both absent routes the vertical pool to Budget Surplus; either unverified path holds the vertical pool.
- The horizontal 20% is independent, merchant-only and equally divided among eligible prior route merchants. The executing merchant is excluded. No transfer between horizontal and vertical pools. Current code floors equal shares and sends indivisible residual units to Budget Surplus in both legacy and V3 arithmetic; owner confirmation of this residual disposition remains open.
- Geometric weights are V1 `1:2:4:8:16:...`, with no policy depth cap. The shared 1024-edge loader budget is operational only; overflow is unverified/fail-closed, never truncated.
- Do not activate the V3 broad-mechanism transfer resolver as the consolidated policy path. Preserve historical V3 replay independently.

### Regression and remaining gates

- Added four-ancestor parity regressions for both vertical role paths in the legacy and V3 pure planners; V3 coverage includes minor units and TAHAWY. Added a source-contract test that current order placement writes geometric V1, and clarified the migration test's explicit V2 compatibility fixture.
- These tests are authored but not executed. CircleCI for the current code commits is pending; GitHub Actions has no run.
- The loader/snapshot/plan/materialization/read-back chain is source-traced, but a complete populated D1 end-to-end test from fulfillment through first preview, materialization, retry replay and owner audit remains outstanding. Migration 0161 accepts both V1 and V2 on insert and has no V1-only new-order trigger; the current `placeOrder` source-contract test enforces V1 only for the visible handler. Do not add a DB insert guard until the complete cross-version/worker writer inventory and branch parity are established.
- Horizontal indivisible residual disposition remains an owner policy detail: current code uses floor-equal shares and Budget Surplus for residual units; no alternate rule is inferred.
- Held ancestry remains an explicit owner decision gate: current verified-only behavior blocks fulfillment when either role-bound chain is held/unverified. Do not alter it without owner approval.
- No financial writer, migration, reserve, reward, settlement, balance or payout behavior was changed in this audit slice.