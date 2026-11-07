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
