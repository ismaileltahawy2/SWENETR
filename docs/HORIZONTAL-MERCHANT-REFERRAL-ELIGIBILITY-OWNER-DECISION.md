> **Current policy and source reconciliation — 2026-12-03:** This document remains the detailed eligibility decision, not authority for the overall commission split or historical V3 settlement semantics. The current horizontal pool is an independent 20% of total commission, merchant-only, and cannot transfer to/from the independent vertical pool. Eligibility is tied to the exact verified canonical product and the persisted route/stockout episode: at least three prior fulfilled sales of that exact product, at most three horizontal entitlements in the active post-stockout episode, and a new allowance only after verified restock closes the prior episode. The final executing merchant and customer are excluded. No eligible horizontal claimant routes only the horizontal share to Budget Surplus; incomplete evidence remains held. Current V4 currency-minor and exact-TAHAWY plans are persisted with the fulfillment/vault batch, but remain pending and unfunded. Source presence and authored tests do not establish hosted D1, production, settlement or payout acceptance.

# Horizontal merchant transaction-referral eligibility — owner decision

**Decision date:** 2026-11-07  
**Repository:** ismaileltahawy2/SWENETR  
**Current integration reference:** PR #218, branch `feat/issue-217-v4-pending-promotion-20261128`  
**Status:** OWNER-APPROVED ELIGIBILITY POLICY; current eligibility evaluator, route evidence and V4 pending integration are present in source; hosted D1/funded settlement acceptance remains unverified  
**Authority:** Owner clarification in the 2026-11-07 project discussion, confirmed by “بالظبط كده”.

## 1. Scope and separation

Horizontal referral is a **transaction referral** created when a merchant cannot fulfill a product because its stock is exhausted and the transaction is routed to another merchant. It is merchant-only and separate from the vertical registration-referral tree. The vertical tree's geometric weighting must never be applied to this horizontal pool.

The horizontal channel is the independent 20% of total commission under the current 50% project / 10% Association / 20% horizontal / 20% vertical destination policy. This decision details horizontal eligibility only; the current 20% horizontal pool never transfers to the vertical mechanism. Legacy 50/20/20/10 component-column order is storage compatibility, not a different destination policy.

## 2. Owner-approved eligibility rule

A merchant who refers a product transaction horizontally becomes eligible for the horizontal referral commission for that product only after the merchant has completed **at least three qualifying sales of that same product**.

Eligibility is product-specific. Sales of other products do not count. The qualifying-sales evidence must refer to completed/fulfilled sales under the platform's accepted sale-finality rules; attempts, cancelled orders, duplicate events, or unfulfilled orders must not increment the counter.

When that merchant's stock becomes exhausted and the merchant routes the transaction onward, the merchant retains horizontal-referral eligibility for **three further horizontal referral entitlements only**. After those three entitlements have been consumed, the merchant stops receiving further horizontal referral shares for that product until the merchant replenishes stock.

A verified replenishment closes the exhausted stockout episode and restores eligibility for a subsequent stockout cycle, subject to the same-product three-fulfilled-sales qualification. The new stockout episode receives a fresh three-entitlement allowance; prior episodes and consumed entitlements remain immutable. Replenishment does not itself fabricate sales or entitlement events.

## 3. Allocation and beneficiary rules retained

- Divide the horizontal transaction-referral pool equally among the participating merchants on the recorded horizontal route who are eligible for that product and referral cycle.
- The final merchant that actually executes/fulfills the transaction is excluded from receiving a horizontal referral share for referring the transaction to itself.
- A merchant that is ineligible because it has not yet completed the three qualifying product sales, or has exhausted its three post-stockout entitlements, receives no share for that event.
- The customer is not a beneficiary of the horizontal merchant-referral pool.
- Preserve the complete ordered route and each participant's role; do not infer participants from the final merchant alone.
- If eligibility, route membership, sale finality, or remaining entitlement count is ambiguous, fail closed and hold the affected allocation for review. Do not redistribute by inventing a beneficiary.

The equal split is over the eligible referring merchants on the actual route, not all merchants in a network, not every account at a referral-tree level, and not the final executing merchant.

## 4. Required evidence and state model

The implementation must be auditable and idempotent. At minimum, the design must persist or reproducibly derive:

1. Merchant + canonical product identity for the qualifying-sales counter.
2. Qualifying completed-sale events, with unique order/event identity and reversal handling.
3. The stockout/referral cycle identity and timestamp.
4. The three-entitlement allowance for each eligible merchant/product/cycle, including consumed and remaining counts.
5. Restock evidence and the new qualification cycle; prior cycles remain immutable.
6. The ordered horizontal route, participant roles, referring merchant(s), and final executing merchant.
7. The eligibility decision and rule version captured for the commission allocation.
8. Per-beneficiary amount, equal-split remainder treatment, reserve state, reversal/compensation links, and reconciliation evidence.

Repeated fulfillment, webhook delivery, retries, concurrent order transitions, and duplicate referral events must not consume an entitlement or credit a reward more than once. Reversal/cancellation must restore or reverse entitlement usage only according to an explicit, versioned rule; never silently increment counters.

## 5. Acceptance tests required before implementation can be called complete

- Zero, one, and two completed same-product sales: merchant is ineligible.
- Exactly three and more than three completed same-product sales: merchant qualifies.
- Sales of a different product do not qualify the merchant.
- Cancelled, duplicate, unfulfilled, or reversed sales do not incorrectly satisfy the threshold.
- Eligible merchant stockout: exactly three subsequent horizontal referral entitlements can be consumed; the fourth is ineligible.
- After the three entitlements are consumed, no further share is granted in that episode; verified restock closes the episode and a later stockout starts a fresh allowance, provided the same-product three-sale qualification remains satisfied.
- Verified restock closes the exhausted episode; a later stockout opens a new episode with a fresh three-entitlement allowance, while the same-product three-sale threshold remains independently enforced.
- A route with multiple eligible referring merchants splits the horizontal pool equally.
- The final executing merchant is excluded; the customer is excluded.
- Ineligible participants are excluded without changing the recorded route.
- Odd minor units are conserved deterministically; all beneficiary shares plus held/unallocated remainder equal the source pool.
- Retry, concurrency, duplicate events, partial fulfillment, cancellation, reversal, and read-back tests prove no double consumption or double credit.
- Historical allocations retain their original rule version and entitlement evidence.

## 6. Ordering and non-goals

This is a P1 commission/referral correctness requirement. Record and design it now, but do not bypass the ordered P0 migration, Worker/D1, populated-database, and transaction-acceptance gates. Do not activate settlement, release reserves, pay rewards, merge to `main`, deploy, or alter production data as part of this documentation decision.

Implementation checkpoint from the execution register: pure eligibility evaluator, route beneficiary resolver, stockout/restock episode evidence, per-allocation eligibility decisions, and database guards have been added with exact-head CircleCI checks recorded. Full populated-D1/Worker concurrency acceptance and the V3 financial ledger/reserve integration remain open. No payout, reserve release, production migration, merge, or deployment is authorized.
