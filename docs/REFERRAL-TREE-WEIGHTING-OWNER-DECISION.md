> **Authority and status correction — 2026-12-03:** This document is subordinate to [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) and [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md). Preserve as decision provenance; current new-order weighting and its versioned implementation are governed by the canonical baseline. The active new-order rule is V1 root-to-leaf 1:2:4:8… across one verified direct-ancestor chain, with the executing principal excluded. The root-heavy V2 4:2:1 examples, approvals and code references in the dated body below are historical compatibility/replay only and must not be selected for new orders. Current order placement and same-order gate activation must snapshot V1; do not interpret the V2 decision title or its historical 'approved rule' heading as current authority. Any older 1% rate, buyer-pays-full rule, integer-minor 13/12 payer rule, 4:2:1 weighting, cross-mechanism transfer, old destination semantics, NULL-only gate wording, or stale CI/branch status is historical evidence only and must not govern current writes. Current source integration is PR #218; source presence and hosted CI do not prove hosted D1, Termux, production, settlement or payout acceptance. No financial activation or deployment is authorized.

# Registration-referral tree weighting — owner decision and change-impact note

**Decision date:** 2026-11-07  
**Repository:** ismaileltahawy2/SWENETR  
**Target branch:** fix/commission-reserve-terminal-states  
**Status:** OWNER-APPROVED POLICY; VERSIONED IMPLEMENTATION PRESENT (see 2026-11-08 reconciliation)  
**Authority:** Explicit owner confirmation: “الطريقة الاولى طبعا” — normalize the complete vertical referral pool across eligible levels using relative geometric weights.

## 1. Approved rule

The entire amount assigned to the registration-referral vertical tree is distributed among all eligible beneficiaries in the verified root-to-leaf ancestry snapshot. The immediate lower level receives half the relative weight of its immediate parent. Therefore, weights descend from root to leaf:

| Eligible levels | Root-to-leaf relative weights |
|---|---:|
| 1 | 1 |
| 2 | 2 : 1 |
| 3 | 4 : 2 : 1 |
| 4 | 8 : 4 : 2 : 1 |
| n | 2^(n-1) : ... : 4 : 2 : 1 |

For n eligible levels, the root-to-leaf weight at index i (zero-based) is 2^(n-1-i). Each beneficiary's exact rational entitlement is:

vertical_pool × beneficiary_weight / sum(all eligible weights)

This is a normalized distribution: the complete vertical pool is allocated. It is not a recursive payment in which a parent receives an amount and passes half of that amount to a child. No eligible ancestry means no beneficiary is invented; the full pool remains undistributed and follows the existing explicit surplus/review handling.

The sale customer is excluded from their own registration-referral ancestry. The horizontal transaction-referral channel remains separate and merchant-only; it must never be mixed into this vertical weighting function.

### Pool boundary

Apply this weighting independently to each eligible vertical ancestry subpath after the already-approved channel/subpath allocator has determined that subpath's pool. Do not combine merchant-vertical and customer-vertical subpath pools, and do not transfer value between them as part of the weighting algorithm. The horizontal stockout/reroute pool is a separate merchant-only mechanism and is not subject to geometric tree weights. This decision does not alter the current channel split, eligibility, or evidence rules.



## Owner clarification — one beneficiary per verified ancestry level — 2026-11-07

The owner clarified that registration-referral rewards are paid to **one account at each level of the specific referred user's verified registration-ancestry chain**. The beneficiary set is the ordered sequence of actual ancestors from root to leaf for that registration event—not every account at the same tree depth, not all siblings/cousins in a level-wide cohort, and not every account registered under a common parent. Each depth contributes at most the single account that is the direct ancestor on that user's chain. Accounts outside that chain receive no share from this event.

The geometric weights (2^(n-1):...:2:1) apply only to those n verified ancestor accounts. If the chain is absent, ambiguous, cyclic, duplicated, or cannot be verified, do not substitute peer accounts or invent beneficiaries; fail closed and preserve the existing undistributed/held handling. This clarification defines beneficiary cardinality only; it does not change the approved pool amount, channel allocation, weights, rounding, customer exclusion, historical-versioning requirements, or payout gates.

## 2. Minor-unit and TAHAWY apportionment

Live-currency allocations must use integer minor units. TAHAWY allocations must use integer TAHAWY units. For each pool:

1. Calculate each exact rational share using integer arithmetic.
2. Assign each beneficiary the floor of that share.
3. Distribute remaining indivisible units by largest fractional remainder.
4. Resolve equal remainders deterministically using root-to-leaf order.
5. Assert that beneficiary shares plus any explicitly undistributed amount equal the input pool exactly.

Example: a 5.00 EGP vertical pool (500 piastres) across three levels has weights 4:2:1. The exact shares are 285.714..., 142.857..., and 71.428... piastres. Largest-remainder apportionment produces 286, 143, and 71 piastres: **2.86 EGP, 1.43 EGP, and 0.71 EGP**, conserving exactly 5.00 EGP. The fractional display values are not payable ledger amounts.

TAHAWY must use the same weights and deterministic largest-remainder rule with bigint arithmetic; do not convert TAHAWY into fiat or use floating-point arithmetic.

## 3. Historical compatibility — mandatory before code change

The target branch currently uses the inverse root-to-leaf weights 1:2:4 in the live-currency and TAHAWY splitters in referral-distribution.ts. The V3 settlement planner independently repeats the same ascending 2^index weighting for both minor-currency and TAHAWY paths. Existing tests encode the inverse behavior. Migration 0066 also gives referral_tree_edges.rule_version the label referral-tree-v1-parent-half-child, but that edge-level field is not an immutable order/allocation/reward weighting snapshot and must not be treated as proof of the algorithm used for a settlement. Migrations 0155–0157 version the referral-channel allocation on commission_allocations; they do not version the tree-weighting algorithm or stamp it on the order at placement. The earlier audit found that settlement preview/materialization/read-back recomputes expected rewards from current code, while no distinct persisted order-level tree-weighting version is present.

Do not flip the shared splitter in place. A versioned rollout is required:

- Add a dedicated immutable tree-weighting version to the order snapshot at order placement.
- Existing orders and allocations must retain a legacy version representing the current 1:2:4 root-to-leaf algorithm. Preserve existing reward and settlement evidence; do not recalculate historical amounts.
- New orders receive the owner-approved normalized parent-half-child version.
- At fulfillment, copy the order's tree-weighting version unchanged into the commission allocation. Enforce exact order/allocation version equality in the database.
- Each registration-tree reward records the exact version used.
- Settlement planning, materialization, and read-back verification select the algorithm strictly from the persisted version.
- Unknown or missing versions fail closed. Never infer a version from deployment date or silently use the newest algorithm.
- Existing accepted orders fulfilled after deployment must retain the version captured when they were placed.
- Do not release held rewards or enable payout as part of this change.

The proposed evidence chain is:
- orders.referral_tree_rule_version — immutable at placement.
- commission_allocations.referral_tree_rule_version — copied from the order at fulfillment and guarded for equality.
- referral_tree_rewards.tree_rule_version — identifies the applied tree splitter.
- Settlement attribution snapshots/read-back — persist and validate the same version.

The exact migration default/backfill must be designed from actual schema and populated-row evidence. Do not assume production row counts or rewrite incomplete legacy snapshots.

## 4. Required acceptance tests

- Two levels: normalized 2:1 distribution.
- Three levels: normalized 4:2:1 distribution.
- Four or more levels: weights continue geometrically, with bounded safe implementation.
- Single beneficiary receives the complete pool.
- Empty ancestry leaves the complete pool undistributed.
- Odd minor units and equal fractional remainders are deterministic and conserved.
- TAHAWY bigint apportionment matches the same weights and conserves exactly.
- Legacy-version rows continue to reproduce the prior 1:2:4 behavior after migration.
- New-version rows use the approved 2:1 / 4:2:1 behavior.
- Pre-deployment accepted orders retain their legacy version when fulfilled after deployment.
- Allocation version mismatch, missing version, unknown version, and reward/settlement version mismatch fail closed.
- Populated migration tests cover existing orders, allocations, held rewards, and committed settlements without rewriting historical entitlements.
- Retry, concurrency, reversal, reserve conservation, and read-back tests prove no double credit or reinterpretation.

## 5. Ordering and non-goals

This is a P1 financial-correctness change, not authorization to bypass the currently ordered P0 Worker/D1 and migration acceptance work or the preceding referral-chain identity dependency. Prepare the versioned design and test plan, then implement only when its dependencies and populated-upgrade evidence are ready.

This decision does not change:
- the 50/20/20/10 commission component policy;
- the amount assigned to the registration-referral pool;
- the separate merchant-only horizontal transaction-referral channel;
- customer eligibility (the sale customer is not a beneficiary of their own tree);
- the three-entitlement same-product stockout compensation requirement;
- payout, reserve release, settlement activation, production data, or deployment authorization.

## 6. Verification boundary

This document records the owner's policy choice and implementation constraints. It does not claim that the splitter, schema, migration, settlement version selection, or tests have been changed or executed. Existing branch behavior remains legacy until the versioned rollout is implemented and verified.


## Implementation reconciliation — 2026-11-08 (supersedes the earlier blocked status)

**Status update:** OWNER-APPROVED POLICY; VERSIONED IMPLEMENTATION PRESENT AND CI-VERIFIED ON THE CURRENT BRANCH. The earlier statements in sections 3–6 that described the rollout as still pending are preserved as the original change-impact assessment, but they are no longer the current implementation status.

Evidence inspected on branch head `bca66af620a124b440d81e6acf14d1a52165e291`:

- `migrations/0161_registration_tree_weighting_version_snapshots.sql` adds distinct immutable versions to `orders`, `commission_allocations`, `referral_tree_rewards`, and `commission_referral_settlements`. Existing rows and implicit legacy writers default to v1; the order writer explicitly stamps v2 for new application-created orders. Database guards require exact order → allocation → reward/settlement version agreement and prohibit version mutation.
- `src/lib/commerce/registration-referral-weighting.ts` implements both historical v1 (1:2:4 root-to-leaf) and approved v2 (4:2:1) using bigint weights and deterministic largest-remainder apportionment. Minor currency and TAHAWY adapters remain integer-only.
- `src/lib/commerce/referral-v3-settlement-plan.ts` requires a known persisted weighting version and passes it to both minor-unit and TAHAWY vertical subpath allocation. Horizontal equal-share allocation remains separate.
- `tests/registration-referral-weighting.test.ts` covers legacy/new weights, deterministic 500-minor-unit apportionment, one/two/three-level cases, TAHAWY conservation, empty ancestry, malformed identities, unknown versions, and bounded depth.
- `tests/registration-tree-weighting-version-migration.test.ts` applies the migration to populated historical order/allocation/reward/settlement rows, proves v1 preservation, v2 propagation, stale-writer rejection, immutability, mismatch rejection, and a clean SQLite foreign-key check.

**Verification:** the current branch head at the time of this reconciliation, `bca66af620a124b440d81e6acf14d1a52165e291`, had `ci/circleci: verify = success`. The migration/test coverage is repository CI evidence in its isolated SQLite environment; it is not a production/shared D1 migration rehearsal or hosted D1 acceptance.

No weighting policy change is introduced here. No historical entitlement is recalculated, no held reserve is released, and no payout or deployment is authorized.
