> **Authority and status correction — 2026-12-03:** This document is subordinate to [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) and [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md). Historical owner-direction consolidation; the canonical baseline supersedes any older/conflicting statements or open questions. The active commission gate is default OFF: ordinary order creation/acceptance continues, fulfillment is blocked, and authorized gate opening activates the same accepted order in place. The 0316 zero-basis value is a storage sentinel only; all other commission/payer snapshots remain absent. Current destinations are project 50% / Association 10% / horizontal 20% / vertical 20%, with no horizontal↔vertical transfer; each pool resolves absence only within itself, and unverified evidence is held. New orders use V1 root-to-leaf 1:2:4:8…; V2 4:2:1 is historical. Any later 'OPEN', 'owner decision required', old gate-only-posting, or old V2/V3 transfer wording in the cumulative body is a dated historical checkpoint, not an active decision request or implementation instruction. Any older 1% rate, buyer-pays-full rule, integer-minor 13/12 payer rule, 4:2:1 weighting, cross-mechanism transfer, old destination semantics, NULL-only gate wording, or stale CI/branch status is historical evidence only and must not govern current writes. Current source integration is PR #218; source presence and hosted CI do not prove hosted D1, Termux, production, settlement or payout acceptance. No financial activation or deployment is authorized.

# SWENETR — Owner Policy Reconciliation Addendum
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Current owner-direction register; architecture/policy only. No runtime behavior is changed by this record.

## Current owner amendments — 2026-11-18 and 2026-11-24

These later owner clarifications supersede conflicting payer and registration-weighting statements in the dated sections below. Historical orders, allocations, reserve rows, ancestry snapshots and settlement records remain immutable.

### Ordinary-sale payer policy (2026-11-24)

- Total ordinary-sale commission remains 2.50% of gross sale value.
- New v5 orders split payer responsibility equally: buyer 1.25%, seller 1.25%. Neither party bears the other's share.
- Merchant-listed gross remains unchanged. Buyer payable snapshot = gross + buyer share; seller net snapshot = gross − seller share.
- v4 historical buyer-pays-full-2.50% snapshots remain immutable and valid for their original orders.
- The launch gate controls posting/promotion into commission ledgers only; it must not block order creation or fulfillment. Gate-closed fulfilled entitlements are stored in the pending commission vault and promoted exactly once after reopening, subject to a reconciled destination-allocation policy. The vault does not authorize collection, payout or settlement.

### Registration-tree weighting correction (2026-11-18)

- The approved new-order weighting is geometric root-to-leaf 1:2:4:8:... across the exact verified ancestor chain.
- The executor is excluded. Only verified ancestors on the referred account's actual parent chain participate; siblings/cousins and unverified edges do not.
- There is no business-policy depth cap. Any ancestry query budget is an operational safety limit, not a policy limit; exceeding it must fail closed rather than silently truncate eligible ancestors.
- Existing V2 4:2:1 snapshots remain historical and immutable. New orders must snapshot the approved V1 rule (or a future distinct version only after explicit owner approval); do not reinterpret old allocations or settlement rows.

### Destination-allocation decision — RESOLVED by owner on 2026-11-24

The prior conflict is superseded by the explicit 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical allocation. The detailed approved rule and immediate Budget Surplus fallback are recorded below. Historical 50/20/20/10 snapshots remain immutable; new allocations require a new policy version and verified implementation.

## Owner-approved destination allocation — 2026-11-24 (supersedes conflicting drafts)

The owner has explicitly resolved the full destination allocation of the 2.50% gross-sale commission. Percentages below are percentages of the **total commission amount**, not of gross sale value:

| Destination | Share of total commission |
|---|---:|
| SWENETR project | 50% |
| Merchant Association | 10% |
| Horizontal transaction referral — merchants only | 20% |
| Vertical registration/referral trees of the two transaction sides | 20% |
| **Total** | **100%** |

The resulting amounts relative to gross sale value are respectively 1.25%, 0.25%, 0.50%, and 0.50% when the total commission rate is 2.50%.

### Horizontal merchant referral
- The horizontal 20% pool is exclusively for eligible merchants participating as prior/referring merchants in the transaction route.
- The merchant executing the transaction is excluded and receives no share from this pool.
- Preserve the existing eligibility, distinct-merchant deduplication, route evidence, stockout/restock entitlement limits, and equal division among eligible entitled merchants.
- If no eligible horizontal merchant exists, transfer the entire unearned horizontal amount immediately to the SWENETR Budget Surplus ledger.

### Vertical referral — two-sided allocation
- The vertical 20% pool is initially divided equally between the two transaction sides: 10% of the total commission pool per side.
- The executing account on either side is excluded. Distribution starts at the first eligible verified vertical referrer above/after that executor in that side's actual ancestry chain.
- Within each eligible tree, apply the previously approved geometric root-to-leaf weights 1:2:4:8:...; the closer/lower referrer receives twice the immediately higher ancestor's weight. Normalize over the actual eligible ancestry chain and use deterministic integer-minor-unit remainder allocation.
- If one side has no eligible vertical tree, reallocate that side's entire 10% share to the other side's eligible vertical tree, so that tree receives the full 20% vertical pool.
- If neither side has an eligible vertical tree, transfer the entire vertical 20% pool immediately to Budget Surplus.
- Any residual amount for which no eligible beneficiary exists is transferred immediately to Budget Surplus; never pay an executor or unrelated/ineligible account.

### Association and Budget Surplus
- The Association receives 10% of the total commission pool, distributed under the existing exact verified product-identity/specification and merchant-eligibility rules. If no eligible Association beneficiary exists, transfer that amount immediately to Budget Surplus.
- General rule: **any commission amount with no eligible entitled beneficiary is transferred immediately to the separate SWENETR Budget Surplus ledger.** Do not leave it pending for a hypothetical claimant, redirect it to an ineligible recipient, or classify it as an ordinary operating budget.
- Record each transfer atomically and idempotently with source allocation, amount, transaction currency, reason code, evidence/reference and policy version. Keep Budget Surplus separate from TAHAWY and user wallets.

### Preservation and implementation boundary
- This owner decision governs new policy versions only. Existing order, allocation, ancestry, reserve, and settlement snapshots remain immutable; do not rewrite or retrospectively redistribute historical rows without a separate explicit restatement instruction.
- The payer split (new v5 buyer 1.25% / seller 1.25%) is independent of this destination allocation.
- This approval resolves the destination percentages and beneficiary routing rules. It does not claim that code, migrations, UI, tests, or CI already comply. Keep payout/promotion disabled until the versioned implementation, migration compatibility, conservation, idempotency, and recovery tests pass.

## 1. Authority and scope

This addendum records the latest explicit owner clarifications available to the current architecture pass. It supersedes conflicting older draft wording for **new policy design** only. Historical orders, allocations, reserve rows, ancestry snapshots and versioned ledger facts remain immutable and must retain their original policy/version. This document does not authorize a migration, reallocation, reserve settlement, payout or production activation.

## 2. Commission baseline

- Ordinary-sale commission is **2.5% of gross sale value**, not profit.
- For new v5 ordinary-sale orders, payer responsibility is shared: buyer 1.25%, seller 1.25%. Neither party bears the other's share.
- Merchant-listed gross remains unchanged; buyer payable and seller net are separate immutable snapshots.
- Historical v4 buyer-pays-full-2.5% snapshots remain immutable and must retain their original payer rule.
- The previously documented **50% project / 20% registration referral / 20% transaction referral / 10% Association** destination schedule conflicts with the latest owner clarification that the total referral pool is 20% split into two 10% paths. The remaining 20 percentage points in the older schedule have no reconciled destination.
- Therefore preserve historical 50/20/20/10 snapshots, but treat new-order destination allocation as **BLOCKED** until a single canonical 100% schedule is approved and versioned. Do not silently discard, rename or reassign unmatched percentages.
- Auction commission replaces ordinary-sale commission; it is not added to it.

## 3. Referral-pool direction

The current owner clarification describes **one 20% total referral pool**, with two paths:
- 10% customer-side path.
- 10% merchant-side path.
- If one path is genuinely absent for a transaction, the available path receives the full 20%.
- If neither path has a verified eligible beneficiary, the amount follows the existing held/confirmed-unearned disposition rules; do not invent a beneficiary.

Customer role is purchase-only. A customer does not earn commission merely for sharing links, suggesting products, or participating in a horizontal stockout route. **Horizontal transaction referral is merchant-only.** The customer-side 10% path must not be interpreted as permission to pay customers for links or product suggestions. Its qualifying event and beneficiary evidence must be explicitly defined before implementation; until then it is blocked/held rather than guessed.

Horizontal merchant referral is tied to the order's actual merchant route, not registration-code attribution. Eligible participating prior merchants share equally; the final executing merchant is excluded. Preserve the full ordered route and participant-role evidence. Do not transfer between registration and transaction mechanisms unless the explicit 20%-pool availability rule applies to the same defined pool and its eligibility facts are proven.

## 4. Registration-tree weighting

For new orders, the owner-approved direction is geometric root-to-leaf **1:2:4:8:...** across the exact verified ancestor chain. Each closer eligible ancestor receives a higher share than the preceding ancestor. The executing account is excluded; siblings, cousins, unverified edges and non-ancestors do not participate.

There is no business-policy depth cap. Any bounded ancestry-query budget is an operational safety limit only; if the exact chain cannot be verified within the safe budget, hold/fail closed rather than truncating the chain or silently changing shares.

Historical V2 4:2:1 snapshots remain immutable. The active PR #169 source line imports and stores REGISTRATION_TREE_RULE_V1 for new orders, which is the root-to-leaf geometric implementation. Do not change old V2 orders, allocations, rewards or settlement replay.

## 5. Horizontal merchant-route constraints

- No customer horizontal referral beneficiary exists.
- A merchant referrer must satisfy the approved three prior fulfilled-sale threshold for the exact product.
- A receiving merchant must also meet the applicable three-sale eligibility threshold before receiving an entitlement.
- Each merchant/product has at most three horizontal entitlements in the stockout episode until verified restock; restock may begin a new eligibility episode.
- Maximum three reroutes; the original merchant cannot cancel or rewrite the committed route.
- Notify the original merchant on each stockout reroute; after the third reroute remove the listing from the active board and notify the merchant while retaining audit history.
- Exact verified product identity/specifications are required. Similarity is not evidence.

## 6. Required reconciliation before implementation

1. Reconcile the 20% total referral pool against existing 50/20/20/10 source schemas, migrations and immutable historical snapshots. Do not silently shrink or repurpose an existing component.
2. Define the customer-side path's qualifying event and beneficiary evidence without granting customer commission for links or suggestions.
3. Trace current V2 and V3 allocation/settlement writers to establish where current code still assumes two independent 20% referral mechanisms or cross-mechanism transfer.
4. Publish a versioned migration and backfill plan only after schema ownership, historical snapshots and ledger conservation are proven.
5. Add tests for path absence, full-pool fallback, no eligible beneficiary, merchant-only horizontal claims, exact verified ancestry cardinality, root-to-leaf 1:2:4:8 weighting, operational query-budget fail-closed behavior and exact conservation.
6. Keep V3 flags, settlement, reserve release and payouts disabled until the above are accepted and independently verified.

## 7. Status

- **OWNER-DIRECTION RECORDED:** 2.5% ordinary-sale basis; new v5 payer split buyer 1.25% / seller 1.25%; 20% total referral-pool 10%/10% availability rule; customer purchase-only restriction; merchant-only horizontal route; root-to-leaf 1:2:4:8:... registration weighting.
- **POLICY DETAIL OPEN:** customer-side 10% qualifying event/beneficiary definition; exact destination mapping and remaining 20 percentage points against legacy 50/20/20/10 schedule.
- **SOURCE CONFLICT OPEN:** current source and older policy files still encode separate vertical/horizontal 20% components and versioned 4:2:1 logic.
- **NOT IMPLEMENTED BY THIS DOCUMENT:** no code, schema, migration, payout, reserve or production setting changed.
- **NOT TESTED:** no test or CI run was triggered by this addendum.


## 8. Source-level crosswalk — latest 20% pool versus current V3 model (2026-11-18)

Direct source inspection confirms that the unresolved policy conflict is structural, not just a percentage constant:

| Source | Observed current contract | Why it does not yet prove the latest owner policy |
|---|---|---|
| `src/lib/commerce/referral-v3-order-evidence.ts` | Exactly three evidence paths: `vertical_merchant`, `vertical_customer`, and `horizontal_merchant`. Horizontal customer evidence is rejected. | The latest owner direction names two 10% beneficiary paths (customer-side and merchant-side); the source has three attribution subpaths and does not define their final mapping into those two shares. |
| `src/lib/commerce/referral-v3-settlement-plan.ts` | Accepts separate `verticalPoolMinor` and `horizontalPoolMinor`; splits the vertical mechanism between merchant and customer ancestry, while horizontal is merchant-only and equally divided among verified route merchants. | This is a vertical-versus-horizontal pool model. It is not yet an explicit customer-10% / merchant-10% model, and must not be relabelled as one without a policy mapping. |
| `src/lib/commerce/referral-channel-allocation.ts` | V3 pool resolution and vertical subpath resolution determine transfers based on evidence state. | The exact interaction between the latest 10% customer-side / 10% merchant-side paths and legacy mechanism-level fallback remains undefined. |
| `tests/referral-channel-rule-version-migration.test.ts` | Tests the three-path V3 model, including vertical merchant/customer ancestry and merchant-only horizontal routing. | These tests validate the current three-path contract, not the latest owner-directed 10%/10% pool mapping. |
| `migrations/0246_referral_reclassification_requires_existing_held_destination.sql` | Still requires `commission-split-v2-50-20-20-10` and the two legacy component keys `referral_tree` / `transaction_referral`. | A new allocation model requires a new forward-only version and compatible settlement/destination constraints; do not weaken or bypass 0246. |

### P0 architecture decision boundary

Before changing allocation, V3 planner, settlement, reserve, or migration code, the owner-approved model must explicitly answer:

1. Does the customer-side 10% consist only of verified vertical customer registration ancestry?
2. Does the merchant-side 10% combine vertical merchant ancestry and horizontal merchant route participants, and if so, how is that 10% divided or made available between those two evidence sources?
3. Is fallback permitted only between the customer-side and merchant-side 10% paths, or also between vertical and horizontal mechanisms inside the merchant-side path?
4. When a path is unverified rather than authoritatively absent, does its share remain held without fallback? The current fail-closed evidence model says yes; preserve that distinction.

Until those answers are versioned, preserve historical V1/V2 allocations and the current V3 three-path implementation as source facts. Do not change percentages, reclassify existing component columns, enable a new writer, or reinterpret historical orders.


## 9. Historical source-level crosswalk — registration-tree weighting (2026-11-18)

Historical note: this crosswalk predates the 2026-11-18 owner correction to 1:2:4:8. Its V2 source finding is retained as historical evidence. The current PR #169 source line uses V1 for new orders. Do not treat the old V2 writer finding below as current new-order behavior.

Direct inspection found a second P0 policy/source mismatch at that historical checkpoint:

| Source | Observed behavior | Policy implication |
|---|---|---|
| `src/lib/commerce/registration-referral-weighting.ts` | V1 uses weights `1, 2, 4, ...` from root to leaf; V2 uses `4, 2, 1, ...` for three levels (parent-double-child). | The owner's confirmed three-position direction (root 1, next 2, nearest 4) matches V1, not V2. |
| `src/lib/api/commerce.functions.ts` | New order creation explicitly writes `REGISTRATION_TREE_RULE_V2` into `orders.referral_tree_rule_version`. Fulfillment and settlement copy and validate that immutable snapshot. | New orders currently select the reverse direction from the confirmed three-position policy. |
| `migrations/0161_registration_tree_weighting_version_snapshots.sql` | Historical rows default to V1; schema accepts only V1 and V2; migration comment says current order writer explicitly snapshots V2. | Existing V1/V2 rows must remain immutable. A new policy rollout must choose a safe forward-only version and preserve replay compatibility. |
| `src/lib/commerce/referral-v3-settlement-plan.ts` | V3 accepts only V1/V2 and delegates to the versioned weighting helper. | Changing only the helper or the UI would not be sufficient; order creation, snapshots, settlement materialization, replay validation and migration constraints must agree. |

### P0 weighting boundary

- The explicitly confirmed three-position ratio is root-to-leaf **1:2:4**. V2's **4:2:1** is contrary to that direction for new-policy design.
- The user's four-eligible-ancestor example establishes ordering (A lowest, then B, then C, D highest) but does not establish the exact numeric weight for D relative to C. Do not infer `1:2:4:8`, a cap, or any other fourth coefficient.
- Do not rewrite historical V2 snapshots or settlement rows. Before enabling new order writes, decide whether to use a separately versioned rule that exactly represents the approved depth/cardinality behavior, or whether the four-ancestor chain must remain held until its fourth weight is confirmed.
- This is a source-observed blocker, not a claim that a production payout or live balance was affected. No weighting code, migration, order snapshot or settlement was changed in this checkpoint.


## 10. Historical registration-tree snapshot lifecycle and writer/readback impact map (2026-11-18)

Historical source crosswalk as of 2026-11-18. Its statements about the current writer persisting V2 are superseded by the later owner correction and current PR #169 source, which persists V1 for new orders. The order→allocation→settlement snapshot chain remains an important historical immutability constraint; this section does not authorize a policy switch.

| Lifecycle boundary | Source location | Observed read/write contract | Required preservation rule |
|---|---|---|---|
| Order creation | `src/lib/api/commerce.functions.ts`, `placeOrder` (around line 653) | The `INSERT INTO orders` explicitly writes `REGISTRATION_TREE_RULE_V2`. The idempotency pre-read returns the already-created order; it does not rebuild the order snapshot. | Any future new-order rule must be selected only for newly created orders. An idempotent retry must return the existing order's stored version, never recalculate it from current policy. |
| Fulfillment preflight | `src/lib/api/commerce.functions.ts`, fulfillment branch (around lines 1265–1338) | Fulfillment reads `orders.referral_tree_rule_version`. If already fulfilled, replay checks the allocation's version equals the order's version before validating persisted commission facts. | Fulfillment/replay must use the order snapshot, not a current global default. |
| Allocation creation | `src/lib/api/commerce.functions.ts` (around lines 1577–1589) | The atomic fulfillment allocation insert copies `order.referral_tree_rule_version` into `commission_allocations.referral_tree_rule_version`. | Allocation version must remain equal to the order version; no backfill or reinterpretation of accepted orders. |
| V3 enrollment | `src/lib/api/commerce.functions.ts` (around lines 1694–1710) | The V3 fulfillment batch receives the order's tree-weighting version together with the source pools and route snapshot. | V3 may not choose a separate weighting rule independently of the order. |
| Fulfillment replay | `src/lib/api/commerce.functions.ts` (around lines 1305–1410) | Replay reads both order and allocation versions, rejects a mismatch, and validates source pools/evidence before accepting the already-fulfilled result. | Replay is historical verification, not a migration opportunity. It must keep using the stored version even after a future writer changes. |
| Settlement preview | `src/lib/api/commerce.functions.ts` (around lines 1841–1875 and 2084–2115) | Preview reads order and allocation versions, requires equality and a supported version, then places the stored version into the attribution evidence supplied to the settlement plan. | Preview must reject unknown/mismatched snapshots; it must not silently substitute the current rule. |
| Settlement planning | `src/lib/commerce/referral-v3-settlement-plan.ts` | Both cash-minor and TAHAWY planners accept an explicit `treeWeightingRuleVersion`, validate it against V1/V2, and pass it to the geometric distributor for vertical merchant/customer ancestry. Horizontal merchant shares are equal-split and do not use tree weights. | Keep vertical ancestry weighting separate from horizontal route distribution. A future algorithm requires a separately identified version and an explicit planner compatibility path. |
| Settlement materialization and replay | `src/lib/api/commerce.functions.ts` (around lines 2403–2480 and 2499–2514) | The settlement header stores the plan's version. Existing settlement replay/readback requires the stored header version to equal the newly reconstructed plan version before comparing materialized rows. | A new algorithm must not cause an old settlement replay to rebuild amounts using the new algorithm. Preserve the source version in the header and derive expected rows from that same version. |
| Database enforcement | `migrations/0161_registration_tree_weighting_version_snapshots.sql` | Orders, allocations, tree rewards and settlement headers accept only V1/V2; inserts enforce order→allocation, allocation→reward, and order+allocation→settlement version equality. Update triggers make each stored version immutable. | Any new version needs an additive, forward-only schema allowance and writer/planner/readback support. Do not drop immutability or weaken equality triggers. |
| Migration evidence | `tests/registration-tree-weighting-version-migration.test.ts` | The test covers historical default preservation, legacy-worker V1 creation, current new-order V2 creation, matching allocation/reward/settlement versions, and rejected version updates on all four snapshot-bearing tables. | This is migration-level SQLite evidence only; it does not establish hosted D1 rollout or prove that the selected algorithm matches the latest owner policy. |
| Pure algorithm evidence | `tests/registration-referral-weighting.test.ts` | The helper tests exercise V1 and V2 three-position distribution, deterministic remainder handling, TAHAWY arithmetic, invalid inputs, and distinct rule identifiers. | Existing tests prove the implemented formulas, not the unresolved owner decision for a four-ancestor numeric schedule. |

### Consequences for architecture sequencing

1. The version is currently snapshotted at order placement, then copied order → allocation → settlement header → reward rows. The order snapshot is the controlling source for fulfillment, replay and settlement.
2. The current writer selects V2 while the owner's explicit three-position direction is 1:2:4, which is the V1 direction. This is a new-order policy mismatch; it is not evidence that historical V2 rows are corrupt.
3. V1's current geometric implementation generalizes the three-position 1:2:4 sequence to longer ancestry depths. That mathematical behavior is source code, not confirmation that the owner approved the fourth coefficient for the A/B/C/D example. Do not activate that extension by inference.
4. A safe future correction must be forward-only: decide the exact eligible depth/cardinality schedule, assign a distinct rule identifier if the approved behavior is not exactly represented by V1/V2, extend schema CHECK constraints and all writers/readers, and add populated migration + replay tests. Historical orders, allocations, rewards and settlements must retain their original identifiers and amounts.
5. Current source inspection does not show a separate settlement writer choosing a fresh weighting version: the owner-only materializer reconstructs the plan from the order/allocation snapshot and persists that version. Keep that single-source rule when consolidating or refactoring writers.

### Evidence boundary

- **SOURCE-TRACED:** order creation, fulfillment allocation, V3 enrollment, replay checks, settlement preview/materialization/readback and migration constraints above.
- **TESTS-EXIST:** dedicated migration and pure-helper test files were located and inspected.
- **NOT EXECUTED IN THIS CHECKPOINT:** Bun tests, full migration replay, Worker/D1 integration, hosted D1 or CI.
- **NO FINANCIAL OR RUNTIME CHANGE:** no weighting code, order row, allocation, reward, settlement, migration or feature flag was changed.


## 11. Referral ancestry provenance, fulfillment capture and settlement replay boundary (2026-11-18)

### Registration edge provenance

- `migrations/0066_referral_tree_foundation_and_payout_gates.sql` defines one parent per child (`child_user_id UNIQUE`), immutable edge identity/facts (parent, child, referral-code snapshot, verification evidence, rule version, creation time), and a no-delete trigger. The edge `status` is deliberately not included in that immutable-facts trigger; it remains a review/reversal state, not immutable ancestry identity.
- `migrations/0096_referral_tree_cycle_guard.sql` prevents insertion of cycles.
- `migrations/0165_referral_tree_edge_role_at_creation_snapshots.sql` adds parent/child role-at-creation columns, requires them for new non-root edges to match the accounts at insertion, and makes those two role snapshots immutable. Legacy NULL role snapshots are not upgraded by inference.
- The V3 ancestry loader additionally checks current roles against the required path role. Therefore a role change after edge creation does not rewrite the edge's historical role; it makes that path unverified for the role-bound V3 attribution query.

### V3 fulfillment evidence capture

- `loadVerifiedReferralV3RoleAncestry` reads the exact order/principal binding, verifies a complete one-parent chain, requires every edge to be `verified`, checks creation-time and current roles, rejects cycles/ambiguous parentage/depth overflow/read errors, and hashes canonical edge facts plus the terminal-root query result.
- The accepted-order preflight is read-only. `buildReferralV3RoleAncestryBatchGuard` then rechecks captured merchant/customer edge facts, account roles, parent cardinality and terminal-root absence inside the caller-owned atomic fulfillment batch. A changed edge/status/role or newly attached ancestor causes the guard to fail closed.
- `migrations/0166_referral_v3_policy_enrollment_and_evidence_snapshots.sql` defines one evidence snapshot per enrollment/allocation/order. Its insert guard binds the three evidence paths to the fulfilled order and their exact approved sources. Update and delete are prohibited; snapshots are append-only.
- `buildReferralV3AtomicFulfillmentBatch` orders allocation/enrollment before the order's accepted→fulfilled transition, then writes the immutable evidence snapshot, then runs the mandatory ancestry/route/eligibility/terminal guards in the same atomic batch. The dedicated test checks ordering and rollback when the final guard fails.
- The evidence snapshot stores the three evidence payloads and a SHA-256 over the persisted JSON. This is the durable historical evidence boundary; the loader's digest alone is only a computed proof until the snapshot insert commits.

### V3 settlement and retry semantics

- `prepareReferralV3FulfillmentSettlement` currently reloads fulfilled-order evidence from source tables, attempts to persist the deterministic evidence snapshot, and requires the immutable writer's readback to match exactly. It then builds the cash and TAHAWY plans from that verified evidence and the enrollment's stored source pools/tree-rule version.
- On a repeated preparation, the evidence writer accepts only an exact readback of the existing snapshot. If a source edge was reversed, a role changed, an ancestor was attached, or the evidence otherwise differs after the first snapshot, the newly reconstructed snapshot cannot match the append-only row and preparation fails closed. It does not silently overwrite the old snapshot or re-price the historical order.
- The V3 settlement header binds `evidence_snapshot_id`, `evidence_snapshot_sha256`, the enrollment, allocation, order, source pools, policy version and canonical plan JSON. Its writer validates the plan hash and reads back exact header, reserve/hold, transfer and line rows on retry. A same-key but non-identical persisted result is rejected rather than treated as a successful replay.
- The owner-only `prepareOwnerReferralV3Settlement` endpoint is separate from the older V1/V2 `materializeOwnerReferralEntitlements` path. Do not conflate their evidence sources or replay guarantees. The legacy preview/materializer reconstructs attribution from its legacy source readers; the V3 preparation path uses the dedicated immutable V3 evidence snapshot and V3 settlement ledger.
- The V3 preparation boundary explicitly does not release the referral reserve, pay rewards, issue SWENETR or move live currency. It only persists evidence, holds (where applicable), and the held settlement plan.

### Architecture findings and remaining assurance

1. The edge's identity/provenance facts and role-at-creation values are immutable; the verification/reversal status remains mutable by design. V3 settlement is protected against post-capture status/role/path changes by exact snapshot readback, not by freezing every edge status forever.
2. V3 has a strong two-stage consistency control: accepted-order preflight plus in-batch recheck, followed by durable immutable evidence capture. This prevents a time-of-check/time-of-use gap at fulfillment and prevents later source drift from being silently accepted during settlement preparation.
3. The snapshot row's existence check in the older order-fulfillment replay branch is only a presence check. The dedicated V3 settlement preparation/readback path is what validates the exact serialized evidence and digest. Keep these responsibilities distinct; do not claim that the order replay branch alone validates snapshot contents.
4. A remaining verification task is to prove the full end-to-end behavior with a populated SQLite/D1 integration fixture: commit fulfillment and evidence snapshot, mutate/reverse an ancestry edge or change a principal role, retry V3 settlement preparation, and assert it refuses the mismatch while preserving the original evidence row and creating no settlement/payout movement. Existing source and unit/integration test files provide partial coverage, but this exact cross-stage mutation/replay scenario was not established by the files inspected in this checkpoint.
5. Review the authorized edge-status transition writers separately before any proposal to tighten status immutability. The current model intentionally permits reviewed reversal; changing it could conflict with audit/reversal semantics.

### Evidence boundary

- **SOURCE-TRACED:** edge immutability and role provenance, preflight loader, in-batch ancestry guard, atomic evidence snapshot, V3 preparation, evidence readback, and V3 settlement writer.
- **TEST FILES LOCATED:** `tests/referral-v3-ancestry-batch-guard.test.ts`, `tests/referral-v3-atomic-fulfillment-batch.test.ts`, `tests/referral-v3-fulfilled-order-evidence.test.ts`, and `tests/referral-v3-settlement-writer.test.ts`.
- **NOT EXECUTED:** no Bun test, SQLite full-suite run, D1 local/remote replay or CI run was performed in this checkpoint.
- **NO RUNTIME/FINANCIAL CHANGE:** no source code, migration, edge status, order, allocation, snapshot, settlement, reserve or payout was modified.


## 12. Referral-edge review/reversal status lifecycle audit (2026-11-18)

### Database state constraints actually present

- `migrations/0066_referral_tree_foundation_and_payout_gates.sql` restricts `referral_tree_edges.status` to `held | verified | rejected | reversed`. It makes ancestry identity/provenance facts immutable and prohibits edge deletion, but it does not define a complete allowed-transition graph for status.
- `migrations/0087_referral_edge_reversal_immutable.sql` makes `reversed` terminal: any later change away from `reversed` aborts.
- `migrations/0088_rejected_referral_edge_immutable.sql` makes `rejected` terminal: any later change away from `rejected` aborts.
- Neither 0087 nor 0088 defines who may perform the transition, the required review evidence, or the allowed transition into the terminal state. The SQL guards only protect the terminal state after it has been written.
- `migrations/0165_referral_tree_edge_role_at_creation_snapshots.sql` independently freezes the role-at-creation columns. It does not add status-transition authority or a review audit record.

### Runtime writer/read-path findings

- The only `referral_tree_edges` references found in the inspected `src/lib/api/commerce.functions.ts` are two INSERT statements in registration: one inserts a verified edge from a valid active referral code with both role snapshots; the other inserts the invalid-registration sentinel edge with a NULL parent. No UPDATE/DELETE writer appears in that commerce API file.
- The ancestry loaders and V3 role-bound loader are read-only. They require traversed edges to be `verified`; `held`, `rejected`, and `reversed` make the ancestry unverified and fail closed. V3 also verifies role-at-creation and current role, one-parent cardinality, cycles/depth and terminal-root absence.
- The V3 in-batch guard rechecks that the same source edges remain `verified` and that no additional parent edge appeared before fulfillment commits.
- The evidence/settlement snapshot is immutable after capture. A later edge reversal/status change does not rewrite that historical snapshot; a subsequent V3 settlement preparation re-reads source evidence and rejects if it no longer matches the persisted snapshot.

### Architecture gap: status governance is not yet a complete workflow

The current schema prevents reopening rejected/reversed edges and prevents changing their identity or deleting them, but the inspected registration API does not expose a review/reversal command. No authoritative transition writer, reviewer authorization contract, append-only review decision log, reason taxonomy, or compensating-attribution workflow was located in the traced commerce source and migration set. This is a source-inspection finding, not proof that no such mechanism exists anywhere in an external operational system.

Consequences:
1. Do not add a generic status UPDATE endpoint or permit agents to mutate referral edges directly.
2. If human review/reversal is required, define a domain command owned by the referral domain. It must authenticate a reviewer, enforce a narrow transition matrix, require reason/evidence, append a decision event, and update the edge status atomically.
3. The command must reject transitions out of `rejected` or `reversed`; corrections must create a separately reviewed attribution record rather than reopen the terminal edge.
4. A reversal after fulfillment must not erase or rewrite prior evidence, rewards, or settlement. It must trigger a separately governed compensating-attribution/reconciliation process; the existing terminal triggers on reward/reserve records remain in force.
5. Add migration-level tests for the full transition matrix and populated legacy edges, plus command-level authorization/idempotency/audit tests and V3 replay tests proving that post-capture reversal is refused without changing the original snapshot or moving funds.

### Evidence boundary

- **SOURCE-TRACED:** status CHECK, edge fact immutability/no-delete, rejected/reversed terminal guards, role snapshot guard, registration INSERTs, read-only ancestry loaders and V3 fulfillment recheck.
- **NOT FOUND IN TRACED PATH:** an authorized runtime status-transition/review/reversal writer and append-only edge review decision ledger.
- **NOT EXECUTED:** no Bun, SQLite, D1, hosted environment or CI tests were run for this review.
- **NO DATA CHANGE:** no referral edge status, ancestry, reward, reserve, settlement or payout was modified.


## 13. Referral-edge status authority and agent-domain boundary (2026-11-18)

### Source-traced constraints

- `migrations/0066_referral_tree_foundation_and_payout_gates.sql` defines the four-value status CHECK, immutable ancestry/provenance facts and no-delete guard. It does **not** define a transition matrix, reviewer principal, review reason, or status-change event. The no-delete trigger's message recommends reviewed reversal, but that message is not an authorization mechanism.
- `migrations/0087_referral_edge_reversal_immutable.sql` and `0088_rejected_referral_edge_immutable.sql` make `reversed` and `rejected` terminal after entry. They do not authorize entry into either state. No inspected trigger limits `held -> verified/rejected/reversed` or `verified -> rejected/reversed` to a specific principal.
- `migrations/0165_referral_tree_edge_role_at_creation_snapshots.sql` freezes role provenance and validates new edge inserts. It adds no status authority or decision ledger.
- In the inspected branch version of `src/lib/api/commerce.functions.ts`, the only direct `referral_tree_edges` writes are the two registration INSERT statements. A successful referral-code registration creates a `verified` edge atomically with user and session creation; the second INSERT is a fail-closed sentinel if the expected edge was not created. No status UPDATE or review/reversal command appears in that module.
- The commerce writer ownership map assigns registration attribution to `registerAccount` and does not list an edge-review command. The agent capability/domain map explicitly prohibits agents from writing commerce/finance tables and requires any effect to invoke a typed server-only command owned by the target domain. The agent control-plane API inventory lists no referral-edge writer or commerce adapter.
- The legacy and V3 ancestry loaders are read-only and fail closed unless traversed edges are `verified`. V3 also checks role-at-creation against current roles and rechecks ancestry within the fulfillment batch. These readers are validation gates, not review authorities.

### Architectural conclusion

The current source establishes immutable edge identity and terminal-state protection, but it does not establish a governed runtime path for changing an edge from `held` or `verified` into a review outcome. The apparent database ability to perform such an UPDATE must not be mistaken for an approved business command. The existing registration path creates verified edges directly; no separate review workflow is source-evidenced in the inspected commerce or agent API surfaces.

### Required domain boundary before implementation

1. Referral domain owns the status-transition command and the append-only review-decision record; identity/session authentication supplies the actor, but does not itself grant reviewer authority.
2. Define a narrow transition matrix and exact reviewer permission. Terminal `rejected` and `reversed` states remain immutable; correction creates a separately reviewed attribution record rather than reopening history.
3. Require a non-empty reason, evidence reference/hash, actor identity, prior status, resulting status, timestamp and idempotency/correlation key. Persist decision and status transition atomically.
4. Revalidate whether the edge is referenced by an order's immutable evidence snapshot or a prepared/completed settlement. A post-settlement reversal must use a separately designed compensating attribution/accounting command; never rewrite the old snapshot or settled ledger.
5. Agent actions may prepare a review case or present evidence only. An agent cannot decide the referral review outcome or write `referral_tree_edges` directly; any future delegated request must pass through the Referral domain command and its own authorization/approval policy.
6. Before adding a writer, enumerate all runtime and migration SQL references across the full branch and add tests for allowed/denied transitions, concurrent decisions, idempotent replay, append-only audit, snapshot-bound retries and post-settlement compensation.

### Evidence status

- **SOURCE-OBSERVED:** registration-only direct writes in the inspected commerce API module; edge identity/no-delete/terminal triggers; read-only legacy/V3 ancestry loaders; agent no-direct-domain-write policy.
- **NOT ESTABLISHED:** reviewer identity/grant, status transition command, append-only edge review ledger, complete post-settlement reversal/compensation workflow.
- **NOT EXECUTED:** no runtime tests, migration replay, hosted D1 operation or CI success is claimed for this audit.
- **NO SOURCE CHANGE:** no referral edge, order, evidence snapshot, settlement, reserve, reward, or financial record was modified.
## 14. Owner clarification — unbounded geometric vertical weighting (2026-11-18)

This section records the owner's explicit clarification from the 2026-11-18 working session and supersedes the unresolved fourth-position wording in sections 4 and 9 for **new-policy design**.

- The vertical registration-referral weights continue doubling at every descendant position: root-to-nearest **1:2:4:8:16:32:...**. The sequence has no policy-defined maximum depth and does not stop after the third or fourth eligible ancestor.
- Apply the same geometric rule to every existing vertical role path in the consolidated settlement flow. Merchant-side and customer-side vertical ancestry remain separately evidenced and separately identified, but they must use the same weighting algorithm and version semantics. Do not fork or create a new vertical distribution implementation for one role path.
- The executing order principals remain excluded. Only verified ancestors on the exact root-to-leaf ancestry chain participate; siblings, cousins, and horizontal route merchants are not assigned vertical weights.
- Horizontal merchant-route referral remains a separate mechanism: eligible prior route merchants share that mechanism's pool equally, and the executing merchant is excluded. Horizontal distribution must not call or inherit the geometric vertical weighting helper.
- The current source already represents the final geometric formula in REGISTRATION_TREE_RULE_V1: 1n << BigInt(depth). New order creation snapshots V1. V2 (4:2:1 for a three-position chain) remains available only to validate and replay historical snapshots; do not relabel, rewrite, or recalculate existing V2 orders, allocations, rewards, or settlements.
- The ancestry readers currently impose a **1024-edge operational query budget** and fail closed if a longer chain cannot be completely verified. This is a resource-safety boundary, not a policy limit on the geometric sequence: no chain may be silently truncated, and no recipient may be assigned a fabricated or capped weight. Any future change to the operational budget must preserve complete-chain verification, cycle detection, and fail-closed behavior.
- Pure-helper tests already exercise 65 positions and the exact 1025th-position bigint weight. A new V3 regression now exercises the four-position sequence through both merchant and customer vertical paths in minor-currency and TAHAWY planning. These tests are authored; execution status must be checked independently.

### Implementation and evidence status

- **OWNER POLICY RESOLVED:** unbounded geometric sequence 1:2:4:8:...; no policy-defined depth cap.
- **SOURCE-OBSERVED:** V1 implements the geometric sequence; new order creation writes V1; V2 remains a distinct historical rule; both V3 vertical role paths call the same weighting distributor; horizontal merchant rewards use equal division.
- **CODED:** added V3 and legacy-planner regressions proving four-position geometric weighting on both existing vertical paths; V3 coverage includes minor units and TAHAWY. Commits: 66641be (V3), f1e8888 (legacy planner).
- **NOT EXECUTED:** the new regression and existing Bun test files have not been run in this workflow. No test-pass claim is made.
- **NO FINANCIAL OR HISTORICAL MUTATION:** no schema, migration, order snapshot, allocation, reserve, reward, settlement, balance, or payout was changed.
## 15. Correction — current order writer and V2 migration fixture (2026-11-18)

Sections 9 and 10 above preserve the source findings from their original inspection point, but their statements that the current order writer selects V2 are superseded by the later branch source now inspected.

- The current `placeOrder` INSERT binds `REGISTRATION_TREE_RULE_V1` and `REFERRAL_DISTRIBUTION_POLICY_V2`. New orders therefore snapshot the final geometric 1:2:4:8:... vertical rule.
- Fulfillment copies the order's stored weighting version into the allocation; settlement preview, materialization, replay and database guards continue to require exact version linkage. No current-order flow should substitute V2.
- V2 remains supported because existing V2 orders, allocations, rewards and settlements must be replayed with their original 4:2:1 semantics. The migration regression's manually inserted V2 row is now explicitly labelled a V2 compatibility fixture, not evidence that current `placeOrder` creates V2 orders.
- Migration 0161's original comment saying the then-current writer selected V2 is historical migration text. It is intentionally not edited; the current source and this dated correction govern present interpretation.
- Added a source-contract regression requiring the `placeOrder` handler to bind V1 and not V2, while retaining the migration-level V2 compatibility assertions.

### Corrected evidence status

- **SOURCE-OBSERVED:** current `placeOrder` writes V1; order→allocation→settlement version linkage remains snapshot-bound.
- **CODED:** source-contract test commit 38711bf; V2 migration-fixture clarification commits c5c5504 and 6fac255 (comment formatting), plus 3b63417 (explicit V2 fixture identifiers); legacy V1 facade comment corrected in a8d4a41.
- **NOT EXECUTED:** neither test change has been run locally in this workflow.
- **HISTORICAL SAFETY:** no existing V2 snapshot or ledger row was rewritten; no migration was edited or applied.
## 16. Superseding owner confirmation — two independent referral pools (2026-11-18)

This section supersedes the earlier 20%-total-referral-pool wording in sections 2, 3, 6 and 7. The final ordinary-sale commission remains 2.5% of gross sale value and is borne separately by the buyer. Its component split is **50% project / 20% vertical referral / 20% horizontal merchant transaction referral / 10% Association**.

- The **vertical pool is 20% of the commission**. It is divided into 10% for the executing merchant's registration-ancestry tree and 10% for the purchasing customer's registration-ancestry tree. The customer is a purchaser, not a horizontal referrer; the customer-side vertical path rewards only verified ancestors of that customer, never the customer for sharing or suggesting products.
- If one vertical role path is authoritatively absent and the other is verified-present, the absent path's 10% joins the other vertical role path, so that path receives the full vertical 20%. If both vertical paths are authoritatively absent, the vertical pool goes to SWENETR Budget Surplus. If either vertical path is unverified, hold the vertical pool; uncertainty is not absence and must not trigger fallback.
- The **horizontal pool is a separate 20%** and is merchant-only. Eligible prior merchants on the actual stockout/reroute transaction path share it equally; the final executing merchant is excluded. Customer horizontal referrals do not exist.
- **Horizontal residual handling remains a policy detail to confirm.** Current legacy and V3 arithmetic floor equal shares and send indivisible minor-unit/TAHAWY remainders to Budget Surplus; do not treat that implementation fact as a separately approved owner rule or change it without confirmation.
- The horizontal 20% and vertical 20% are independent. No missing/absent horizontal pool may be transferred to vertical, and no missing/absent vertical pool may be transferred to horizontal. Horizontal eligibility and route evidence remain separate from registration ancestry.
- Exclude both transaction principals—the executing merchant and purchasing customer—from every referral beneficiary set, including cross-role candidate sets. The vertical beneficiary set contains only the verified ancestors on the exact role-bound chain; no siblings, cousins, or same-depth peers.
- The three version namespaces must remain distinct: `orders.referral_tree_rule_version` selects geometric weighting; `orders.referral_distribution_policy_version` selects independent versus historical channel allocation; `referral_tree_edges.rule_version` records edge provenance. The current writer selects geometric V1 plus independent-channel distribution V2. Distribution-policy V2 does not mean geometric-weighting V2.
- The V3 pure mechanism resolver has broad horizontal/vertical transfer behavior and must not be activated as the consolidated new-policy path. The existing order/allocation/settlement/replay path uses the independent-pool policy; preserve any historical V3 enrollment/snapshot replay without reinterpretation.

### Current policy/source status

- **OWNER POLICY RESOLVED:** 50/20/20/10 component split; vertical 20% with 10%/10% role subpaths and sole-present-role fallback; horizontal 20% independent and merchant-only; no cross-mechanism transfer.
- **SOURCE-OBSERVED:** current `placeOrder` writes `REGISTRATION_TREE_RULE_V1` plus `REFERRAL_DISTRIBUTION_POLICY_V2`; standard V2 fulfillment captures both role-bound vertical paths in one immutable snapshot and the legacy settlement planner consumes both.
- **REMAINING PRODUCT/POLICY DECISIONS:** (1) held/non-verified ancestry currently blocks standard V2 fulfillment; whether a held edge should block sale completion or be captured as an immutable non-eligible boundary remains unresolved; (2) confirm horizontal indivisible residual disposition; (3) finish cross-version/worker writer inventory before considering a database insert-only V1 guard. Do not change these without the required evidence/approval.
- **NOT EXECUTED:** the focused tests added in this work have not been run. CircleCI for the current code commits remains pending; GitHub Actions has no run.
- **HISTORICAL SAFETY:** preserve all existing V1/V2 weighting snapshots and any V3 enrollments/settlements; no backfill, reclassification, payout or historical rewrite.

## 17. Superseding owner decision — unverified vertical ancestry does not block a valid sale (2026-11-19)

The owner approved the second option: **complete an otherwise valid sale even when a vertical ancestry path cannot be verified, and hold the entire vertical 20% component until evidence review.**

- Unverified is a distinct evidence state. It is never converted into verified absence, and it cannot trigger sole-path fallback or Budget Surplus.
- The complete vertical 20% remains held as a separate immutable V2 ledger component. No vertical beneficiary or vertical surplus destination is created from incomplete evidence.
- The horizontal 20% remains an independent component and may be settled using its own verified merchant-route evidence or its own Budget Surplus disposition. There is no transfer between vertical and horizontal pools.
- Accounting must reconcile vertical rewards + vertical surplus + vertical held to the exact vertical allocation share; horizontal rewards + horizontal surplus to the exact horizontal allocation share; and the combined accounted amount to the original referral reserve.
- The source reserve remains reserved. This approval does not authorize payout, live-currency movement, reserve release, or production migration.
- Later evidence review must use a separate immutable and idempotent resolution ledger. That workflow is not yet implemented; until then the held component cannot be released or distributed.
- Source work: migration 0251 captures unverified V2 fulfillment evidence; migration 0252 and the V2 writer/read-back/audit path account for the vertical hold independently from horizontal settlement. Tests are authored but not executed; CircleCI remains pending and GitHub Actions currently fails before job steps. V3 remains gated.

This section supersedes the unresolved held/non-verified ancestry question in section 16. The separate horizontal minor-unit residual question in section 16 remains unchanged.


## 9. Commission rate activation clarification — 2026-11-21

The owner clarified that the 1%→2.5% change is a **rate-only policy replacement for launch**, not a retroactive financial operation.

- The rate for qualifying ordinary sales after explicit SWENETR launch is 2.5% of gross sale value, not profit.
- No qualifying sales/completed transactions have occurred and no commission has been collected. No historical restatement, correction entry, buyer/project receivable, reserve, backdated entitlement, or price difference is due or authorized.
- Do not add a commission to merchant-listed prices or charge a buyer/project before launch. The buyer-pays-separate-commission choice remains dormant until the approved checkout is activated after launch.
- This clarification does **not** change the order, commission, referral, Association, reserve, TAHAWY, or ledger architecture. It changes only the rate used by the existing approved future commission calculation.
- The referral-pool/component conflict documented in sections 2, 6, 7 and 8 remains a separate unresolved policy issue. This rate-only update does not resolve it, reallocate percentages, or authorize a new allocation model. Preserve existing snapshots and fail-closed gates until that issue is separately reconciled.
- Historical 1% implementation notes remain historical evidence only; they are not current calculation instructions.


## 18. Superseding owner decision — complete destination split and immediate surplus routing (2026-11-24)

This section supersedes the unresolved referral-pool arithmetic and any earlier instruction to transfer an absent vertical pool to the horizontal mechanism. It is the controlling destination-allocation policy for new policy versions.

- Total ordinary-sale commission remains 2.50% of merchant gross sale value; payer responsibility is independent (new v5 buyer 1.25% and seller 1.25%).
- Destination split of the total commission: 50% SWENETR project; 10% Merchant Association; 20% horizontal transaction referral for eligible prior merchants only; 20% vertical registration referral, split 10% for the merchant-side ancestry and 10% for the customer-side ancestry.
- The executing merchant is excluded from horizontal referral rewards. Both transaction principals are excluded from referral rewards; the customer does not earn horizontal commission for sharing links or suggesting products.
- If one vertical ancestry is authoritatively absent and the other is verified-present, the eligible vertical tree receives the full 20% vertical pool. If both vertical trees are authoritatively absent, the full vertical pool goes to Budget Surplus. If either vertical path is unverified, hold the full vertical pool until evidence is resolved.
- Vertical and horizontal pools are independent. An absent or unclaimable vertical pool never transfers to horizontal; an absent or unclaimable horizontal pool never transfers to vertical.
- Within each eligible vertical tree, use root-to-leaf geometric weights 1:2:4:8... . Horizontal merchants share their pool equally. The indivisible minor-unit remainder from the equal 10%/10% vertical split goes to Budget Surplus rather than being awarded asymmetrically.
- Any amount in any commission channel without an eligible beneficiary is transferred immediately to the separate SWENETR Budget Surplus ledger with source component, reason, order/allocation identity, currency, evidence digest and idempotency. Unverified evidence is not confirmed absence and must not be misclassified as surplus.
- Preserve historical 50/20/20/10 allocation snapshots and all V3 cross-mechanism transfer facts unchanged. New orders require a separate destination-policy version and V4 independent-mechanism settlement semantics.
- **Implementation state:** migration 0280 and source code now snapshot the approved destination-policy version on new orders and persist a conserved V2 destination plan plus plan/evidence digests in the pending vault during gate-closed fulfillment. Pre-0280 orders remain not_snapshotted. Pure V4 minor-unit/TAHAWY settlement planners/tests are committed, but V4 enrollment/evidence/settlement persistence, allocation posting, atomic/idempotent Budget Surplus writer and exactly-once promotion remain unimplemented. Keep all v5 entitlements in policy_review; do not promote or pay until the full V4 path is integrated and verified.

