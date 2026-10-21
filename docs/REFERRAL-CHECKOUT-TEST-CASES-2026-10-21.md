# Referral checkout integration acceptance cases — 2026-10-21

Status: test specification created; these cases are not claimed as executed.

## Scope

The current `placeOrder` server function normalizes an optional referral code, resolves the owner from `users.referral_code`, and conditionally inserts the order after stock decrement. Existing isolated D1 tests cover concurrency/fulfillment/cancellation paths, but this file defines the missing tests against the real checkout handler or an extracted service shared by that handler.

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
