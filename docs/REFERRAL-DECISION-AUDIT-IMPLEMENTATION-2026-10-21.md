# Referral decision audit implementation checkpoint — 2026-10-21

## Purpose
Record the implemented, fail-closed referral-decision audit path and distinguish it from actual entitlement, earnings, and payout release.

## Verified current behavior in the branch
- `fulfillAcceptedOrder` calculates the 1% commission and 50/40/10 allocation, inserts a unique allocation before transitioning the accepted order to fulfilled, and writes the reserve in the same D1 batch.
- When the referral bucket is positive, fulfillment inserts two revision-1 audit rows in that same batch: `generation_tree` and `merchant_reroute`.
- Both rows are `unresolved`, have no beneficiary, zero decision amount, no evidence reference, a nonempty reason code, a rule version, and deterministic idempotency keys.
- The referral bucket remains held for review. These audit rows do not create beneficiary-ledger earnings and do not authorize payouts.
- Database migrations enforce immutable decision rows, sequential revisions per allocation/mechanism, nonempty audit metadata, and decision amount/currency constraints.
- Signup attribution and an order's referral-code owner remain attribution facts, not independent proof of sale-level generation-tree or merchant-reroute entitlement.
- Beneficiary ledger entries are immutable and idempotent; adjustments remain disabled; full reversals are allowed only once.

## Latest hardening change (awaiting CI verification)
- `decideReferralEntitlementDisposition` now rejects unrecognized runtime eligibility states with `RangeError`. This prevents an unexpected value from falling through to the default “both ineligible” path and incorrectly moving the referral bucket to budget surplus.
- Added regression cases for unknown states in either mechanism.
- Commit `d14691df95ef11ed9c823cfec5754bfbf6d03843` includes the guard and tests on the branch. No CI run or combined status is available for this commit yet; do not treat the new cases as passing until CI confirms them.

## Regression coverage present
1. Successful fulfillment creates exactly two unresolved decision rows for the two mechanisms.
2. Both rows have zero amount, no beneficiary, no evidence reference, required audit metadata, and distinct mechanisms.
3. A failed/stale Association eligibility path rolls back allocation, decision rows, reward/reserve writes, and the fulfillment transition.
4. A repeated fulfillment attempt is rejected and does not duplicate allocation, decision revisions, or reserve.
5. The unresolved path creates no beneficiary-ledger earnings.
6. Isolated local D1 migrations, generated Worker transport inspection, built Worker HTTP smoke tests, unauthenticated mutation over HTTP, and the production bundle are included in CI.

## Latest verified CI
GitHub Actions run [39533482141](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39533482141) completed successfully on branch head `d9cbd7b553372eea7db1dd78691870fe28f02bbb`. All 14 workflow steps passed, including typecheck, automated tests, isolated local D1 migrations, Worker build, transport inspection, disposable-D1 HTTP smoke test, unauthenticated mutation security test, and production bundle build.

This is CI evidence on an isolated test environment only. It is not a production deployment test, and it does not prove production D1 behavior or payout readiness.

## Remaining release blockers
- Define and persist trusted server-created evidence for merchant-reroute events.
- Define the generation-tree relationship/evidence source and approved self-referral policy.
- Implement an atomic evidence -> immutable decision -> beneficiary-ledger workflow with idempotency, reversal, reconciliation, and tests.
- Add direct HTTP integration coverage for concurrent checkout attempts against limited stock and verify order/stock invariants at the server-handler boundary.
- Keep payouts disabled; do not merge or deploy without explicit authorization.

## Status
The audit-only unresolved decision rows are implemented and covered by the current successful CI run. Entitlement determination, beneficiary earnings, full refund/reversal workflow, reconciliation, and payout release are still incomplete.