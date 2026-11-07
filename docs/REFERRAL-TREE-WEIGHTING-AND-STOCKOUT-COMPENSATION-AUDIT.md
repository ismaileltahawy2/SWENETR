# Referral weighting and stockout-compensation audit

**Date:** 2026-11-07  
**Repository:** `ismaileltahawy2/SWENETR`  
**Branch:** `fix/commission-reserve-terminal-states`

## Owner-approved rule

The registration-referral tree is vertical. Every lower level receives half the entitlement of the immediately higher level. In root-to-leaf order, the intended relative weights are therefore:

- Two levels: root : nearest = 2 : 1.
- Three levels: root : middle : nearest = 4 : 2 : 1.
- The sale customer is not a beneficiary of their own registration referral.

Horizontal transaction referral is a separate merchant-only channel. The persisted stockout route determines prior participating merchants; the final executing merchant is excluded. Customers do not receive horizontal referral attribution.

## Finding: current tree splitter conflicts with the approved direction

The target-branch implementation in `src/lib/commerce/referral-distribution.ts` currently assigns weights `1:2:4` from root to leaf. Existing tests consequently expect a two-level pool of 20 minor units to be split 7 to the root and 13 to the nearest parent. That is the inverse of the approved parent-half-child rule.

The current code also has a TAHAWY splitter with the same ascending-weight behavior. The mismatch affects both live-currency minor-unit apportionment and TAHAWY unit apportionment.

## Why the arithmetic must not be flipped in place

The owner-only settlement preview/materialization and read-back verification rebuild the expected entitlement plan from current code. Existing reward rows and committed held settlements are checked against that recomputed plan. The persisted commission rule versions currently identify the commission split and referral-channel allocation, but the inspected evidence does not show a distinct persisted referral-tree weighting version.

Changing the shared splitter immediately could therefore make an already materialized historical settlement fail its read-back comparison. Production D1 state has not been queried, so the existence or count of such historical materializations is unknown.

For safety, the attempted direct code/test change was reverted before handoff. The active branch retains the previous splitter behavior until a versioned rollout can preserve legacy snapshots. No production data or payout state was changed.

## Required versioned rollout before changing arithmetic

1. Add a dedicated immutable referral-tree weighting rule version to the order/allocation evidence. Do not overload `commission-split-v2-50-20-20-10` or the referral-channel version.
2. Assign the legacy weighting version to existing orders/allocations and preserve their existing ancestry/reward snapshots. Do not recompute or rewrite historical entitlements.
3. Stamp the new parent-half-child version on the appropriate new order snapshot, so the effective rule is fixed before fulfillment/materialization and cannot depend on deployment timing.
4. Make settlement planning and read-back verification select the splitter strictly from the persisted version. Unknown versions must fail closed.
5. Add populated migration tests covering legacy orders, allocations, held rewards and committed settlements before/after the migration; add new-version tests for 2-level 2:1 and 3-level 4:2:1 distribution, deterministic remainder handling, and TAHAWY parity.
6. Verify that no payout/release path can reinterpret a legacy reward using the new weighting rule. Keep payout disabled until the existing reserve/reclassification gates are satisfied.

## Separate finding: three-entitlement stockout compensation

The current source review confirms the stockout route/journey and merchant attribution evidence, including the three-route-attempt cap and exclusion of the final executing merchant. The inspected commerce server-function file does not establish implementation of the owner's separate compensation rule: a merchant retains eligibility while stock is available, and after stockout receives three qualifying same-product entitlements as compensation for losing that eligibility.

No compensation rule is inferred from the route-attempt cap; these are different concepts. This requirement remains an implementation/test coverage gap pending a dedicated rule definition and ledger evidence model. It must not be implemented by manufacturing fulfilled sales or duplicating ordinary referral rewards.

## Verification boundary

- Source and test files were inspected on the target branch.
- This audit did not execute Bun tests locally.
- No production or shared preview D1 query, migration, seed, or write was run.
- No referral payout, reserve release, settlement release, or deployment was performed.

## Additional timing boundary confirmed in the fulfillment writer

The inspected fulfillment path creates `commission_allocations` when an accepted order is fulfilled and stamps the current commission and referral-channel versions at that point. Therefore, storing the new tree-weighting version only on the allocation would be too late to protect an order placed before the rule change but fulfilled afterward. The immutable order snapshot must carry the tree-weighting version at order placement; fulfillment must copy it unchanged into the allocation and every downstream reward/settlement evidence record.

The existing three-fulfilled-sales check is an eligibility threshold for Association membership/rewards and is also used when validating a stockout route origin. It is not proof that the separate three-entitlement stockout-compensation rule exists. The latter still needs its own source-of-truth definition, exact-product scope, entitlement event semantics, and idempotent ledger representation.

### Concrete schema and writer implications for the versioned rollout

The inspected order snapshot already has a separate immutable `commission_split_rule_version`; the allocation is created later in the fulfillment writer. The tree-weighting version must remain a separate field and must not replace or overload that commission-split version.

Proposed evidence chain for the implementation plan:

- `orders.referral_tree_rule_version`: set when the order is placed; immutable with the other commercial snapshot fields.
- `commission_allocations.referral_tree_rule_version`: copied from the order at fulfillment and guarded by a database trigger requiring exact equality.
- `referral_tree_rewards.tree_rule_version`: records the exact splitter version used for each held beneficiary reward.
- Settlement attribution snapshots and read-back verification: include the persisted version and select the matching live-currency and TAHAWY splitter from that version.

Migration default/backfill must preserve the current legacy ascending-weight rule for every already-created order/allocation, including accepted orders fulfilled after deployment. New orders alone receive the parent-half-child version. Legacy rows without a complete immutable order snapshot remain subject to their existing reconciliation/fulfillment guards. Unknown or missing versions must fail closed; never silently choose the newest algorithm.
