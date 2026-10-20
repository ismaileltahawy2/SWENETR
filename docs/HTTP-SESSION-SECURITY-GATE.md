# HTTP/session security integration gate

Status: **OPEN — required before release**  
Scope: SWENETR commerce server functions, authenticated sessions, and merchant order ownership.  
Branch reviewed: `fix/fulfillment-allocation-atomicity`  
Reviewed commit: `72a87744d36bb25544fb23abb60c8574ed981c43`

## Evidence currently available

- GitHub Actions run [39473406165](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39473406165) completed successfully. Its `verify` job passed.
- Existing `tests/commerce-security.test.ts` includes static source-contract assertions for authentication checks, ownership predicates, state transitions, conditional stock reservation, cancellation restoration, and commission allocation.
- Existing `tests/d1/atomicity-worker.ts` exercises D1 batch rollback and commerce invariants using Wrangler's local Worker/D1 runtime.
- These checks are useful but do **not** establish that the real TanStack Start server-function HTTP boundary correctly rejects missing/expired sessions or unauthorized callers.

## Required isolated tests

All tests must run against disposable local D1 only. Do not use production bindings, real customer data, live payouts, or production deployment.

| ID | Scenario | Required assertion |
|---|---|---|
| HTTP-AUTH-01 | Call merchant order-status mutation without a session cookie | Rejected; order, stock, events, and allocations unchanged |
| HTTP-AUTH-02 | Call with expired or unknown session token | Rejected; no state changes |
| HTTP-AUTH-03 | Authenticated customer attempts merchant mutation | Rejected; no state changes |
| HTTP-AUTH-04 | Merchant A attempts to update Merchant B's order | Rejected; B's order and accounting remain unchanged |
| HTTP-AUTH-05 | Merchant A updates their own eligible pending order | Accepted once; exactly one valid state transition/event |
| HTTP-AUTH-06 | Replay the same accepted/fulfilled/cancelled request | Idempotent rejection or safe no-op; no duplicate stock restoration, allocation, commission, or event |
| HTTP-SESSION-07 | Login, use returned session cookie, then logout and replay cookie | Login authenticates; logout invalidates the session; replay is rejected |
| HTTP-CHECKOUT-08 | Concurrent checkout requests exceed available stock | At most available stock is reserved; no order is created for failed reservation |
| HTTP-RACE-09 | Cancellation races fulfillment | Exactly one terminal outcome wins; stock and allocation ledgers reconcile |

## Acceptance criteria

1. Invoke the actual server-function HTTP request path, not only imported service helpers or SQL copied into a test Worker.
2. Seed separate customer and merchant identities and at least two merchants' orders in disposable D1.
3. Assert HTTP response/result **and** persisted database state after every denied, successful, replayed, or concurrent request.
4. Check event, stock, commission-allocation, Association reward, and reserve ledgers for duplicate or missing writes.
5. Ensure fixtures are reset between tests and that the harness cannot point at a remote database.
6. Run the full CI workflow on the exact resulting commit; record the run URL and commit SHA here or in the execution register.
7. Keep PR #15 in draft and do not deploy or merge until this gate and the remaining D1 acceptance criteria pass.

## Current disposition

**Not yet proven.** The successful workflow is evidence for the checks it ran, not a substitute for the HTTP/session boundary tests above. No production test has been performed by this document.
