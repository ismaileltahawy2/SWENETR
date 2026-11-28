> **DATED AUDIT — HISTORICAL EVIDENCE ONLY (2026-11-27).** Any 4:2:1 weighting or cross-mechanism transfer statements in this audit are superseded. New registration trees use root-to-leaf 1:2:4:8... and V4 keeps vertical/horizontal pools independent. Current policy: [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md).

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

## Versioned tree-weighting implementation completed — 2026-11-07

The implementation now keeps both algorithms as distinct immutable versions:
- Historical v1: root-to-leaf 1:2:4 (child-double-parent), retained for all pre-existing and implicit legacy-worker orders.
- Approved v2: root-to-leaf 4:2:1 (parent-double-child), explicitly stamped by the current order-placement writer.

The pure allocator handles minor currency and TAHAWY with integer arithmetic and deterministic largest-remainder apportionment. The V3 planner and the active verified-attribution settlement planner require an explicit version; compatibility entry points remain pinned to v1.

Migration 0161 adds separate version columns to orders, commission_allocations, referral_tree_rewards, and commission_referral_settlements. The order snapshot is copied unchanged at fulfillment, settlement preview selects by the stored version, and materialization/read-back persist and verify the same value. Database guards reject version mismatches and make snapshots immutable. All implicit defaults remain v1 to preserve old workers and avoid relabeling legacy arithmetic; current application-created orders explicitly use v2.

The current V3 horizontal merchant allocator is also now strictly equal-share: each prior merchant receives the same floor amount, and any indivisible minor-unit/TAHAWY remainder stays in the horizontal component as Budget Surplus. Vertical weighting is independent and unchanged.

## Historical compatibility and verification

The in-place arithmetic flip was avoided. Migration 0161 adds the immutable version chain without updating existing financial rows; all version columns default to v1, and the current order writer explicitly stamps v2. This lets an old worker continue v1 processing for v1 orders, while equality guards block it from processing a v2 order without the new snapshot.

Regression coverage includes historical orders/allocations/tree rewards/settlement headers, explicit v2 propagation, stale-worker rejection, version immutability, mismatch rejection, 2-level/3-level weights, deterministic remainder handling, and TAHAWY parity. Exact-head CircleCI verify passed for the implementation sequence through commit 9cfd6262629387eb652f049843743e09c6253b72; the branch documentation head is tracked in docs/EXECUTION-REGISTER.md.

No production/shared D1 migration, payout, reserve release, merge, or deployment was performed.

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


## Stockout compensation remains an owner-decision gate — 2026-11-07

The tree-weighting rollout is complete as a versioned implementation. The separate stockout-compensation requirement is not implemented and must not be inferred from adjacent rules.

**Known owner policy:** a merchant retains the relevant product eligibility while the product remains in stock; after stockout, three qualifying same-product entitlements are intended to compensate for losing that eligibility.

**Confirmed separate rules (not compensation):**
- The maximum of three stockout route attempts controls rerouting/hiding behavior.
- Three confirmed fulfilled sales of the exact canonical product are an eligibility gate for stockout referral routing.
- Three confirmed fulfilled sales of the exact canonical product are also an Association eligibility gate.

**Still undefined in the retrieved owner decisions:** the exact event that counts as one compensation entitlement; which merchant is the compensation beneficiary; whether the three entitlements are counted per exact canonical product, per merchant, or per stockout episode; the entitlement amount/source pool; and the interaction with ordinary horizontal referral and Association rewards. No synthetic fulfilled sale, duplicated referral reward, or route-attempt counter may stand in for a compensation entitlement.

Implementation remains blocked until the owner defines what one qualifying compensation entitlement is. The first necessary clarification is whether one entitlement means one subsequent completed sale of the same exact product by another merchant, or a different event.


## Owner clarification — horizontal merchant eligibility and stockout allowance — 2026-11-07

The owner clarified and approved the actual rule. The previous "three-entitlement compensation" wording and the question about what event counts as compensation are superseded and must not be used.

This is an **ordinary horizontal-referral eligibility rule**, not compensation and not an extra reward:

1. A merchant is eligible to earn horizontal referral commission for the exact canonical product only after completing at least three prior fulfilled sales of that product.
2. While the merchant has stock, this eligibility remains available under the ordinary horizontal route rules.
3. When that merchant's stock reaches zero, the merchant may continue to receive horizontal referral commission for only the next **three qualifying horizontal referral entitlements** for that same product.
4. After the third such entitlement, the merchant becomes ineligible for further horizontal referral commission for that product until stock is replenished.
5. Replenishment reactivates eligibility. A later stockout starts a new three-entitlement allowance for that merchant/product stock episode.
6. This rule applies to any merchant whose stock is exhausted, whether that merchant initiated a route or was itself a prior merchant in a route.

The two counters are independent and must never be conflated:
- **Sales qualification counter:** at least three completed sales of the exact canonical product, establishing initial eligibility.
- **Post-stockout entitlement counter:** at most three qualifying horizontal referral commission entitlements after the merchant's stockout, until replenishment.

Implementation must derive sales and stock transitions from authoritative persisted records, scope entitlement accounting to merchant + exact canonical product + stock episode, and make each entitlement idempotent against the fulfilled order/allocation and route evidence. A merchant who is the final executing merchant remains excluded from horizontal referral reward for that transaction under the existing rule; the new allowance does not override that exclusion. It also does not change the separate three-route-attempt limit, Association eligibility, the referral pool percentage, or vertical registration referrals.

Before schema/runtime work, inspect how inventory replenishment is authoritatively recorded and how horizontal beneficiary eligibility is currently resolved. Do not infer replenishment from a product edit or price update. Add boundary tests for 0/1/2/3/4 post-stockout entitlements, stock restoration, a second stockout episode, multiple listings sharing one canonical identity, and idempotent fulfillment replay.


## Implementation checkpoint — pure horizontal eligibility evaluator — 2026-11-07

A separate pure evaluator now expresses the owner-approved rule: at least three prior fulfilled sales of the exact canonical product; eligible while stock is positive; when stock is zero, eligible only while the current stockout episode has fewer than three already-committed horizontal referral entitlements. The fourth is ineligible. The evaluator receives the episode counter as an input and does not create or reset it.

The existing route-attempt counter remains separate and must not be reused. Existing horizontal route attribution still emits prior merchants without applying this new eligibility gate. The live referral settlement resolver does not yet load per-beneficiary exact-product sales, stock, stock-episode identity, or post-stockout entitlement count.

A source inspection of the active commerce API found:
- product creation writes the initial stock value;
- order placement decrements stock;
- cancellation restores reserved stock;
- no dedicated merchant restock/update operation or append-only restock event was found.

Therefore the evaluator is intentionally not wired into financial settlement yet. The next implementation step is to define an immutable inventory stock-episode/restock event source, distinguish genuine replenishment from cancellation restoration, and add an idempotent merchant + canonical-product + stock-episode entitlement ledger. Only then can the settlement resolver apply this gate to each prior merchant without using current stock to reinterpret historical orders.


### Cancellation restoration boundary — 2026-11-07

The pure evaluator was tightened so a stockout episode whose three-entitlement allowance is exhausted remains ineligible even if a cancelled order restores positive stock. Positive stock inside an open, non-exhausted episode allows ordinary eligibility, but does not reset the episode counter. Only explicit verified merchant restock closes the episode and resets the next episode's allowance.

Exact CircleCI status for source commit 573200122686a0323aff69983fc151f9dbc8a5f6 and test commit b28cec4ad3218adf863ae11453ea1eb11abbeb9c is success. The test commit initially returned failure before a later exact-SHA refresh returned success; the failing job log was not available, so no root cause is claimed.


### Pure beneficiary filter — 2026-11-07

A separate horizontal beneficiary resolver now filters each verified prior route merchant against the versioned eligibility policy, preserves route order, and rejects missing/duplicate/out-of-route evidence or the final executing merchant. Its isolated regression suite is tests/horizontal-referral-eligibility.test.ts. Exact branch head e21a11c404563cf766438c0cbc0c5d15b3f49424 passed CircleCI verify. The resolver remains unwired until persisted episode and entitlement evidence exists.


## Implementation reconciliation — 2026-11-08

This checkpoint supersedes the earlier statement that the stockout eligibility evaluator and beneficiary filter were waiting for a persisted episode/restock source. The branch now contains the following connected implementation:

- Migration 0162 adds merchant + verified canonical-product stockout episodes and append-only merchant restock events. Aggregate stock depletion opens an episode; only an explicit restock event closes it. Cancellation stock restoration alone does not close or reset an episode. A later depletion opens the next episode.
- `restockMerchantProduct` in `src/lib/api/commerce.functions.ts` performs an owner-scoped conditional stock increase, appends the restock event in the same D1 batch, uses an idempotency key, resolves concurrent exact retries, rejects altered retries, and denies another merchant's listing.
- Migrations 0163–0164 add the immutable per-order/per-merchant horizontal eligibility snapshot and decision ledger. The database guard checks exact order/allocation/route hop, canonical product, prior fulfilled-sale count, stock snapshot, open episode, entitlement count/sequence, eligibility and reason. A unique episode/sequence constraint prevents two orders consuming the same entitlement slot.
- The active fulfillment path calls `resolveHorizontalReferralEligibilityEvidence` before fulfillment. It loads exact canonical-product sales, aggregate merchant stock, the open episode and prior committed entitlement count; it records the decision snapshot and sequence. The V3 fulfillment batch includes the eligibility decisions and a final SQL guard in the same atomic batch. Fulfilled-order replay reloads and verifies the immutable snapshot/decision rows.
- The local Worker RPC harness `scripts/test-http-rpc-security.mjs` covers the real merchant restock server function: two concurrent identical calls, exact replay, changed-payload replay rejection, cross-owner denial, and persisted stock/episode/event read-back. The same harness verifies the first post-stockout entitlement for merchant A and independent entitlement sequences for A and B in a multi-hop route. The SQLite migration tests cover aggregate-zero episode opening, cancellation restoration not resetting an episode, explicit restock closure, second stockout episode, new-listing stock, immutable restock evidence, legacy backfill without fabricated historical entitlements, and unique episode entitlement slots.

**Verification boundary:** current branch head `bca66af620a124b440d81e6acf14d1a52165e291` had CircleCI `ci/circleci: verify = success`. This establishes the repository's test suite, including disposable local Worker/D1 RPC and SQLite migration fixtures, on that SHA. It does not establish hosted Cloudflare D1 transaction isolation or production deployment state. V3 remains opt-in/default-off and no payout or reserve release is enabled.

**Remaining review item:** the local Worker RPC currently demonstrates restock idempotency and a first entitlement, while the migration/evaluator tests cover the allowance boundary and unique episode sequence. Do not claim hosted concurrency or real multi-merchant production acceptance. The next focused review should inspect the complete 0/1/2/3/4 entitlement lifecycle across multiple committed fulfilled orders and a second episode in the same local Worker/D1 harness before calling this subdomain locally accepted.
