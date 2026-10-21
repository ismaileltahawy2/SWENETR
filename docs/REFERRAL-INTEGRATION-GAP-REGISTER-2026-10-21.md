# Referral integration gap register — 2026-10-21

## Verified branch baseline

GitHub Actions run [39526841164 (run 729)](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39526841164) completed successfully on 2026-10-21. All workflow steps passed, including typecheck, automated tests, isolated D1 migrations, Cloudflare Worker build, generated server-function transport inspection, Worker HTTP smoke test against disposable D1, real-HTTP server-function tests, and production bundle build. The real-HTTP script verifies valid, invalid, and absent referral codes through the actual built `placeOrder` transport, persisted attribution and stock/order/event state, cancellation/fulfillment transitions and their race, plus a forced order-insert failure intended to prove stock/order/event rollback. This verifies the snapshot used by run 729 and disposable local D1; it does not prove the live Higgsfield deployment is fixed or that generation-tree/merchant-reroute commission entitlements are fully integrated. Commit `cc93f45e` subsequently added more dual-attribution arithmetic tests; those newest tests are not covered by run 729 and need a new run.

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

- [x] Actual checkout handler test with valid, invalid, and absent referral codes over built Worker HTTP transport and disposable D1.
- [x] Database-resolved owner ID and canonical code persisted for valid referral; invalid code leaves stock/order/event/attribution unchanged; absent code creates no attribution.
- [x] Existing concurrent stock-reservation, cancellation, fulfillment, terminal-race, and forced order-insert failure rollback HTTP checks passed in run 729.
- [ ] Independent immutable evidence for each qualifying referral mechanism.
- [x] Dual-attribution helper tests exhaustively verify conservation and odd-unit remainder; covered by successful CI run 732: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39527215460.
- [x] Cancellation, fulfillment, and cancellation-vs-fulfillment race HTTP tests passed in run 723.
- [ ] New HTTP checks for duplicate fulfillment retry and cancellation-after-fulfillment were added in commits `279f8d95` and `db267b90`; they are not covered by run 732 and need a CI run on the latest branch head.
- [x] Full CI passed on the tested branch snapshot in run 729.
- [x] CI run 732 passed, including dual-attribution arithmetic conservation tests.
- [ ] Run CI against latest branch head after the additional terminal-state HTTP tests.
- [ ] No merge, deployment, or payout performed without explicit authorization.

## Current status

- **CI:** run 729 passed, including forced insert-failure HTTP test and production bundle build: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39526841164. Run 732 also passed, covering the dual-attribution arithmetic tests: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39527215460. The two newer HTTP terminal-state tests are not covered by either run yet.
- **Referral helper:** unit-tested for normalization, unknown-code rejection, and omitted/blank-code no-lookup behavior.
- **Checkout referral end-to-end:** valid, invalid, and absent code cases now pass through the actual built `placeOrder` HTTP transport against disposable local D1, with persisted-state assertions.
- **Stock/order state:** concurrent stock reservation, cancellation/fulfillment and terminal-race HTTP checks passed; the forced insert-failure case also passed in run 729.
- **Commission mechanism integration:** still open. No claim is made that generation-tree and merchant-reroute evidence, final split, or payouts are complete.

This document records an implementation/verification plan based on code review and the exact CI result above. It does not claim the unchecked items are implemented or tested.
