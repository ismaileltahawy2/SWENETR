# SWENETR — Owner Policy Reconciliation Addendum
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Current owner-direction register; architecture/policy only. No runtime behavior is changed by this record.

## 1. Authority and scope

This addendum records the latest explicit owner clarifications available to the current architecture pass. It supersedes conflicting older draft wording for **new policy design** only. Historical orders, allocations, reserve rows, ancestry snapshots and versioned ledger facts remain immutable and must retain their original policy/version. This document does not authorize a migration, reallocation, reserve settlement, payout or production activation.

## 2. Commission baseline

- Ordinary-sale commission is **2.5% of gross sale value**, not profit.
- The buyer bears the commission separately; it must not silently increase the merchant-listed price.
- The fixed commission component split is **50% project / 20% total referral / 20% transaction referral? / 10% Association** only where the exact current owner policy is explicitly defined. The current referral-pool clarification below controls the referral pool wording; do not preserve older 20% + 20% referral interpretations as current policy.
- The approved overall component model remains 50% project / 20% referral pool / 10% Association only if a separate 20% component is identified by the controlling owner decision. Until that arithmetic is reconciled against the fixed 50/20/20/10 records, no new allocation schema or calculation may be changed based on this sentence alone.
- Auction commission replaces the ordinary-sale commission; it is not added to it.

## 3. Referral-pool direction

The current owner clarification describes **one 20% total referral pool**, with two paths:
- 10% customer-side path.
- 10% merchant-side path.
- If one path is genuinely absent for a transaction, the available path receives the full 20%.
- If neither path has a verified eligible beneficiary, the amount follows the existing held/confirmed-unearned disposition rules; do not invent a beneficiary.

Customer role is purchase-only. A customer does not earn commission merely for sharing links, suggesting products, or participating in a horizontal stockout route. **Horizontal transaction referral is merchant-only.** The customer-side 10% path must not be interpreted as permission to pay customers for links or product suggestions. Its qualifying event and beneficiary evidence must be explicitly defined before implementation; until then it is blocked/held rather than guessed.

Horizontal merchant referral is tied to the order's actual merchant route, not registration-code attribution. Eligible participating prior merchants share equally; the final executing merchant is excluded. Preserve the full ordered route and participant-role evidence. Do not transfer between registration and transaction mechanisms unless the explicit 20%-pool availability rule applies to the same defined pool and its eligibility facts are proven.

## 4. Registration-tree weighting

For new-order design, the owner-corrected root-to-descendant relative weighting is **1 : 2 : 4 : 8 ...**: each next eligible descendant on the verified ancestry path receives twice the preceding ancestor's weight. The executor is excluded from referral beneficiary shares. Use only the single verified ancestor account at each level on the specific registration ancestry chain; do not include siblings, cousins or all accounts at the same depth.

This supersedes older 4:2:1 or reverse-order interpretations for new policy design. Preserve historical allocations with their stored weighting version; never rewrite them. Use integer arithmetic and deterministic largest-remainder allocation.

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
5. Add tests for path absence, full-pool fallback, no eligible beneficiary, merchant-only horizontal claims, exact ancestry cardinality and 1:2:4:8 weighting.
6. Keep V3 flags, settlement, reserve release and payouts disabled until the above are accepted and independently verified.

## 7. Status

- **OWNER-DIRECTION RECORDED:** 2.5% ordinary-sale basis, buyer-paid separate commission, 20% referral-pool 10%/10% availability rule, customer-only-as-buyer restriction, merchant-only horizontal route, and root-to-descendant 1:2:4:8 weighting.
- **POLICY DETAIL OPEN:** customer-side 10% qualifying event/beneficiary definition.
- **SOURCE CONFLICT OPEN:** current source and older policy files still encode separate vertical/horizontal 20% components and versioned 4:2:1 logic.
- **NOT IMPLEMENTED BY THIS DOCUMENT:** no code, schema, migration, payout, reserve or production setting changed.
- **NOT TESTED:** no test or CI run was triggered by this addendum.
