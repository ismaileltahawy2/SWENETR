# Referral checkout integration acceptance cases — 2026-10-21

Status: test specification with partial execution evidence. GitHub Actions run [39526841164 (run 729)](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39526841164) completed successfully, including built `placeOrder` real-HTTP tests for valid, invalid, and absent referral codes, cancellation/fulfillment and their race, plus a forced order-insert failure case intended to verify atomic rollback. Run [39527215460 (run 732)](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39527215460) completed successfully for its checked-out snapshot, including the dual-attribution arithmetic tests from commit `cc93f45e`. Two further HTTP terminal-state checks were then added: duplicate fulfillment retry and cancellation after fulfillment. Those additions in commits `279f8d95` and `db267b90` are not covered by run 732 and still require a new completed CI run. Remaining cases below are not claimed as complete unless explicitly noted in the integration gap register.

## Scope

The current `placeOrder` server function normalizes an optional referral code, resolves the owner from `users.referral_code`, and conditionally inserts the order after stock decrement. The built Worker real-HTTP script now exercises the actual `placeOrder` server-function transport against disposable D1 for valid, invalid, and absent referral codes. This file remains the complete acceptance specification; cases beyond those scenarios are still pending unless separately marked verified.

## Required cases

| Case | Input / setup | Expected result |
|---|---|---|
| Valid code | Existing user has a share code; order submits mixed-case code with surrounding spaces | Request succeeds; order stores canonical code and exact owner ID resolved from D1 |
| Invalid code | Unknown non-empty code | Request fails; stock unchanged; no order, order event, allocation, reserve, or surplus |
| No code | Empty/omitted code | Request succeeds if other validations pass; referral fields remain null and commission status is not applicable |
| Role independence | Referral owner is customer, merchant, or supplier | Resolved owner is preserved; submitted account role/order customer identity is not rewritten |
| Self-referral | Buyer submits their own code where policy forbids it | Explicitly decide and test the policy; do not silently infer a reward or allow self-dealing |
| Insufficient stock | Valid code but requested quantity exceeds current stock | Request fails; no order or financial records |
| Insert failure after stock statement | Force the order insert to fail in a disposable D1 test | D1 batch rolls back stock decrement; no partial order/event |
| Concurrent final-unit checkout | Two requests compete for one unit | At most one order is created and stock never becomes negative |
| Duplicate fulfillment retry | Repeat fulfillment request for same order | At most one commission allocation due to the idempotency key |
| Cancel before fulfillment | Referral-attributed pending/accepted order is cancelled | Stock restored once; no allocation, reserve, surplus, or reward for cancelled order |
| Dual attribution | Both independent mechanisms have persisted eligible evidence for same completed sale | Only the existing 40% referral bucket is split between them; no second 1% charge |
| Single / unresolved attribution | One mechanism qualifies or entitlement remains unclear | No assumed full-bucket award; unresolved portion remains held for review |

## Monetary invariants

For each eligible fulfilled order:
- `commissionMinor = round(grossMinor * 1%)` using the existing exact-integer policy.
- `projectShareMinor + referralShareMinor + associationPoolMinor = commissionMinor`.
- The referral mechanism split must sum exactly to `referralShareMinor`; any indivisible minor-unit remainder is explicit and auditable.
- Signup attribution by itself is not per-order earning evidence.
- Unresolved amounts stay held; amounts proven unearned by all parties go to budget surplus.
- Tests must not perform real payouts or mutate production data.

## Implementation boundary

Prefer extracting the order-creation/database work into a small shared service used by `placeOrder` and disposable-D1 integration tests, rather than copying SQL into a test-only imitation. Keep the HTTP handler responsible for request validation, rate limiting, and user-facing messages. Re-run the complete CI workflow on the branch head after implementation.


## Execution record — run 723

- **Passed:** valid referral code with whitespace/mixed case resolves to the canonical database code and owner ID and persists both on the order.
- **Passed:** unknown non-empty code rejects without changing stock or creating an order/event/attribution.
- **Passed:** absent/empty code creates an order without referral attribution.
- **Passed in run 729:** isolated cancellation and fulfillment controls, cancellation-versus-fulfillment race, and forced order-insert failure scenario against disposable D1.
- **Passed in run 732:** exhaustive dual-attribution arithmetic conservation checks for referral bucket values 0–10,000 minor units and the 1,000 EGP example.
- **Added, awaiting CI verification:** HTTP duplicate-fulfillment retry test and cancellation-after-fulfillment test. Both require the second terminal mutation to be rejected and the existing fulfilled state/event/allocation counts to remain unchanged. These do not prove full referral entitlement evidence or payout behavior.
- **Still open:** role matrix for referral owners; explicit self-referral policy; immutable generation-tree/reroute eligibility evidence; persisted ledger conservation; dedicated reversal and duplicate-retry coverage.
