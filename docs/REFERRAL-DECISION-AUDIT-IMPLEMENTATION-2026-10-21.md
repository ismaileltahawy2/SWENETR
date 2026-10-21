# Referral decision audit implementation checkpoint — 2026-10-21

## Purpose
Define the next minimal, fail-closed improvement before any beneficiary earning or payout is enabled.

## Verified current behavior
- `fulfillAcceptedOrder` calculates the 1% commission and 50/40/10 allocation, inserts a unique allocation, fulfills the order in the same D1 batch, and reserves the referral bucket as `held_for_review` while both mechanisms remain unresolved.
- The database has `referral_entitlement_decisions` with immutable rows, sequential revisions per mechanism, nonempty audit metadata, and amount/currency guards.
- The fulfillment handler does not currently insert those decision rows.
- Signup attribution and an order's referral-code owner are attribution facts, not independent proof of sale-level generation-tree or merchant-reroute entitlement.
- Beneficiary ledger entries are immutable and idempotent; adjustments remain disabled; full reversals are allowed only once.

## Safe intermediate change (not yet implemented)
For each allocation with a positive referral bucket, append one revision-1 decision for each mechanism:
- mechanism: `generation_tree` and `merchant_reroute`
- decision: `unresolved`
- beneficiary: null
- amount: zero
- evidence reference: null
- reason: `trusted_evidence_adapter_not_implemented`
- explicit rule version and deterministic idempotency key based on allocation + mechanism + revision

These rows must be inserted in the same D1 batch as the allocation and reserve, and must not change the held amount or create ledger earnings. If a batch fails, none of the rows or state changes should commit.

## Required tests
1. Successful fulfillment creates exactly two unresolved decision rows and one held referral reserve.
2. A repeated fulfillment attempt does not create a second allocation, decision revision, or reserve.
3. A forced failure after the decision inserts rolls back the decision rows, reserve, allocation, and fulfillment transition.
4. Each decision row has nonempty reason, rule version, and idempotency key.
5. Both mechanisms remain unresolved until independent trusted evidence is defined and verified.
6. No beneficiary ledger earning is created by the unresolved decision path.
7. Existing isolated-D1 migration, HTTP security, cancellation/fulfillment, and build gates still pass.

## Release blockers after this intermediate change
- Define and persist trusted server-created evidence for merchant reroute events.
- Define the generation-tree relationship/evidence source and the approved self-referral policy.
- Implement an atomic evidence -> immutable decision -> beneficiary-ledger workflow with idempotency, reversal, and reconciliation tests.
- Keep payouts, deployment, and merge disabled until the full gates pass and explicit authorization is provided.

## Verification boundary
This is a design checkpoint only. It does not claim code implementation, CI success for this document commit, production verification, or payout readiness.
