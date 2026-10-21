# Referral integration gap register — 2026-10-21

## Verified branch baseline

GitHub Actions run [39526070566 (run 721)](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39526070566) completed successfully on 2026-10-21. All workflow steps passed, including typecheck, automated tests, isolated D1 migration smoke test, Cloudflare Worker build, real-HTTP server-function security tests against disposable local D1, and the existing production bundle build. This confirms the checks in that run only; re-run CI after any subsequent code change. It does not prove the live Higgsfield deployment is fixed or that referral commissions are fully integrated.

## Approved business rules to preserve

- Account signup attribution is independent of the selected account role. Current roles are customer, merchant, and supplier; company/business role is deferred.
- Signup attribution alone never creates an earning or payout.
- Platform commission remains 1% of eligible gross sale value, allocated 50% project / 40% referral mechanisms / 10% merchant association pool.
- When both generation-tree and merchant-reroute mechanisms qualify for the same completed eligible deal, split the existing 40% referral bucket evenly between them. Never charge the platform commission twice.
- If only one referral mechanism qualifies, do not assume that it receives the entire 40% bucket; hold unresolved allocation for review until a specific policy is approved.
- A cancelled order creates no commission allocation, reserve, or surplus entry. Proven unearned amounts go directly to budget surplus; unresolved eligibility remains held for review.
- No payouts, production migration/deployment, or merge without explicit authorization.

## Integration gaps requiring implementation and tests

1. **Real checkout handler coverage:** Exercise the actual `placeOrder` server function (or an extracted shared service called by it) against disposable D1. Verify valid referral code stores the database-resolved owner ID and normalized code; invalid code rejects without reserving stock or creating an order; absent code creates no attribution; referral owner role does not alter buyer/account role.
2. **Atomic checkout result:** Verify conditional stock decrement, order insert, and event creation are atomic. Failed insert must not consume stock. Concurrent checkouts must never oversell.
3. **Signup-to-sale relationship:** Keep signup introduction records distinct from per-deal attribution. Define and test the approved evidence needed before a signup referrer can qualify for a specific completed sale; do not infer entitlement from signup alone.
4. **Generation-tree and merchant-reroute evidence:** Persist separate, immutable per-order attribution facts with rule version and qualification decision. Test each mechanism alone, both together, neither, repeated fulfillment, cancellation, and reversal. The arithmetic helper alone is not integration.
5. **Ledger conservation and idempotency:** For each eligible fulfilled order, prove allocations equal the 1% commission exactly, the 50/40/10 buckets conserve every minor unit, and retries do not create duplicate allocations/reserves/rewards.
6. **Review and surplus boundaries:** Keep uncertain claims held. Transfer to budget surplus only when the amount is confirmed unearned by every party under the approved rules.
7. **Production separation:** Run CI on the latest branch head before considering the branch verified. Test deployment/login-loop separately; a successful build is not a live-site smoke test.

## Acceptance checklist

- [ ] Actual checkout handler test with valid, invalid, and absent referral codes.
- [ ] Database-resolved owner ID persisted; client-supplied role never trusted for ownership.
- [ ] Atomicity under stock conflict and insert failure.
- [ ] Independent immutable evidence for each qualifying referral mechanism.
- [ ] Both mechanisms split only the existing referral bucket; odd-unit remainder auditable.
- [ ] Cancellation/reversal and duplicate-retry tests pass.
- [ ] Full CI passes on the resulting branch-head commit.
- [ ] No merge, deployment, or payout performed without explicit authorization.

## Current status

- **CI baseline:** green on run 721 / commit snapshot tested by that run.
- **Referral helper:** unit-tested for normalization, unknown-code rejection, and omitted/blank-code no-lookup behavior.
- **Checkout referral end-to-end:** still an open acceptance item. The current real-HTTP checkout test covers concurrent stock reservation without referral attribution; it does not yet prove valid/invalid/absent referral behavior through `placeOrder` with persisted attribution and unchanged state on invalid codes.
- **Commission mechanism integration:** still open. No claim is made that generation-tree and merchant-reroute evidence, final split, or payouts are complete.

This document records an implementation/verification plan based on code review and the exact CI result above. It does not claim the unchecked items are implemented or tested.
