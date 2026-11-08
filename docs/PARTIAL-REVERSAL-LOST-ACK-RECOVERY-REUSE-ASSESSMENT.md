# Partial-reversal lost-acknowledgement recovery reuse assessment

Date: 2026-11-08  
Reviewed branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Reviewed head: `a3f21d1a902bc0ae2dcfcfaf360a0a4324109fed`  
Status: static source/test audit; no reversal implementation

## Finding

The repository contains **two distinct lost-ack test seams**: a local Worker/D1 binding fault used by the HTTP/RPC fulfillment test, and a direct SQLite adapter fault in the referral-settlement writer test. The latter does target the settlement writer's own batch. This is stronger evidence than the HTTP/RPC test alone, but it remains a Bun SQLite adapter test, not a real Worker/D1 or hosted Cloudflare D1 proof. Neither test establishes partial-reversal recovery.

## Evidence traced

1. `src/lib/bindings.worker-fault-test.ts` wraps the Worker D1 binding's `batch()`. It awaits the real local D1 batch first, then throws once when both conditions are true:
   - the local-only Wrangler variable is `SWENETR_TEST_FAULT_INJECTION=commit-then-throw-local-only`;
   - the request carries `x-swenetr-test-d1-batch-fault: commit-then-throw`.

   The fault is one-shot isolate state. The test build alias is not the production binding module. The real batch is committed before the synthetic exception.

2. `scripts/test-http-rpc-security.mjs` sends the fault header with the authenticated fulfillment server function for the dedicated `rpc-order-ack-loss` fixture. It then queries the disposable local D1 database and checks the fulfilled order, one allocation, one commission event, four exact component accruals, referral settlement/reclassification/destination evidence, and held-only reward states. It replays fulfillment and checks that the evidence snapshot does not change.

3. `src/lib/commerce/fulfillment-batch-recovery.ts` catches the ambiguous fulfillment-batch error, reads the fulfillment evidence, rejects incomplete/unavailable readback, and only then invokes the held referral settlement operation when required. The fault has already been consumed by the fulfillment batch before this follow-up settlement call runs.

4. `src/lib/commerce/referral-settlement-writer.ts` builds deterministic allocation-scoped settlement facts and has a substantial `exactReadback`: header/snapshot, reclassification rows, tree rewards and path contributions, transaction rewards and route-role evidence, referral Budget Surplus, audit identity, reserve gross/consumed/pending balances, and aggregate totals. It executes its own `db.batch()` through `executeD1BatchWithReadback`.

5. `tests/referral-settlement-writer-sqlite.test.ts` has a `createD1Adapter(..., { throwAfterCommitOnce: true })` mode. The adapter executes the actual statements in one Bun SQLite transaction, then throws once after the transaction commits. The test calls `settleHeldReferralReserve` and expects the writer to recover through its `exactReadback`, returning `{ ok: true, repeated: true }` with the settlement header committed. This specifically exercises the settlement writer's own batch, not just fulfillment. It is still a local SQLite adapter simulation: it does not run the Cloudflare Worker D1 binding, D1 session consistency, or hosted D1 concurrency.

6. `src/lib/commerce/d1-batch-readback.ts` is a generic catch-and-readback wrapper. It does not itself acquire a `first-primary` session or establish read consistency. The separately defined `executeReferralSettlementAtomicBatch` abstraction does require a first-primary session and complete readback, but the inspected `settleHeldReferralReserve` path uses the generic wrapper directly. Its function comment says the caller must pass a primary-session database; the inspected function signature accepts the broad `Database` type and does not itself prove or enforce that condition. The inspected Worker server-function call sites in `src/lib/api/commerce.functions.ts` pass `requireDb().withSession("first-primary")` into this writer, including the merchant retry endpoint and the fulfillment path. Thus the current call sites satisfy the primary-session precondition by construction; the writer's broad structural type does not enforce it for future callers.

## Actor and direct-SQL boundary observed in the settlement precedent

The existing settlement writer checks the authenticated actor role is `merchant`, then resolves the exact allocation/order and requires `orders.merchant_id === actor.id` before it materializes settlement facts. The two inspected Worker call paths obtain the actor from the authenticated session and pass a `first-primary` D1 session to the writer.

Migration 0143 adds durable audit linkage and requires the audit row to match the exact preparing settlement, allocation, order, actor user ID, action, status transition, idempotency key, and canonical commit timestamp. However, the trigger validates actor identity linkage to an existing user; it does not independently prove that the actor has the merchant role or owns the order. Those authorization checks are application-writer responsibilities in the current settlement path. This is not evidence of a public endpoint bypass, but it is a direct-SQL attribution boundary.

A future partial-reversal writer must not copy the settlement audit table and assume it supplies database-enforced actor authorization. Its contract must explicitly decide how role/ownership is proven and whether direct SQL can create reversal evidence with a fabricated-but-valid user ID. Preserve the distinction between authenticated application authorization and database audit attribution.

## Additional Worker/local-D1 settlement-batch fault test authored — 2026-11-08

A new test-only path has been added and passed exact-head CircleCI verification on `912b2905b3fc5be02060375e0925e3c44072f2c9` (`ci/circleci: verify = success`):

- The fault wrapper now wraps the result of `withSession("first-primary")`, not only the root D1 binding, so it can intercept the session batch used by the settlement writer.
- A request-scoped `commit-then-throw-at:2` mode counts successful batch dispatches for one test request. In the new fixture, fulfillment is batch one and `settleHeldReferralReserve` is batch two; the second batch commits in disposable local D1 and then throws.
- The HTTP/RPC test asserts one fulfilled order, allocation, settlement and audit row; referral reserve gross equals consumed, pending is zero, destination totals conserve the reserve, and same-order replay leaves the complete queried integrity string unchanged.
- The script's pipe-delimited regexes were corrected to use literal pipe escapes and capture the numeric fields. The previous double-escaped expressions did not assert the intended full integrity string.
- CircleCI's branch-specific Worker test step ran `bun run test:http-rpc-security` successfully on the exact head. The script's marker assertion and integrity/replay assertions therefore passed in the disposable local Wrangler D1 + Worker RPC environment.

This establishes **local Wrangler D1 + Worker RPC** commit-then-throw recovery for the referral-settlement writer's own batch, including exact same-order replay and conserved reserve/destination evidence. It does not establish hosted Cloudflare D1 behavior, distributed concurrency, or partial-reversal recovery.

## What is proven, and what is not

**Proven by the existing source and configured test:**
- The test-only binding can commit a real disposable local Wrangler D1 batch and then simulate a lost acknowledgement on the fulfillment batch.
- The fulfillment handler can reconcile its committed fulfillment evidence and complete the follow-up held referral settlement.
- The referral-settlement writer's own `db.batch()` can be made to commit in a Bun SQLite transaction and then throw; the writer's complete `exactReadback` recovers that local adapter scenario.
- A repeated fulfillment request does not duplicate or mutate the checked ledger evidence in that HTTP/RPC test scenario.

**Not proven by that test:**
- Hosted Cloudflare Worker/D1 execution and distributed concurrency. The local Wrangler D1 Worker test passed on exact branch head `912b2905b3fc5be02060375e0925e3c44072f2c9` according to GitHub combined status; this is local-emulator evidence, not hosted Cloudflare D1 proof.
- Exact same-key replay of a partial-reversal request returning the original persisted response.
- Changed-payload conflict behavior at a reversal API boundary.
- A partial-reversal Worker endpoint or writer, source-specific authorization, or a complete reversal readback.
- Hosted Cloudflare D1 consistency/concurrency. The harness is disposable local Wrangler D1.
- Production source currency-definition provenance or an approved bridge to legacy terminal-state contracts.

## Required reuse pattern for a future source-scoped reversal writer

After the source-family contract and production release gates are approved, the local Worker test can be extended to target the reversal operation itself:

1. The request must invoke the real source-scoped reversal writer; inject the one-shot fault on that writer's own D1 batch, not an earlier unrelated batch.
2. The writer must obtain authoritative source facts and prior reversals from a first-primary session, validate actor/ownership and the source's immutable currency/precision release, and materialize the complete append-only reversal/audit batch.
3. On ambiguous acknowledgement, read back from the first-primary session and prove the exact source identity and unchanged source state, every reversal row and idempotency payload, cumulative net amount, audit evidence, and any paired ledger projection.
4. An exact same-key/same-payload retry must return the original persisted result. Reusing the key with changed payload must conflict. A different key must still be rejected if it exceeds the source's remaining net capacity.
5. Add a failure after an intermediate write and verify full batch rollback; add unavailable/incomplete readback cases and require fail-closed behavior.
6. Run the concurrent distinct-key cap case on the supported Worker/D1 test surface. Keep local-emulator evidence separate from hosted Cloudflare D1 evidence.

For referral-reserve-shaped prototypes, migration 0123 semantics remain referral-bucket-only: `consumed_minor` includes all reclassification rows, and `pending_minor` is a subset. The available net amount is `gross_minor - consumed_minor`; pending must not be subtracted again. A fully reclassified reserve cannot be reversed again as if its gross amount were still available. This accounting rule is not generalized to Association or rounding buckets.

## Decision

Reuse the existing fault seam as infrastructure only. Do not add a partial-reversal endpoint, production table, migration, or writer on the strength of the fulfillment test. The current Worker call sites were verified to supply first-primary sessions. The remaining production blockers are immutable source currency-definition provenance, actor/ownership and direct-SQL authorization boundaries, legacy terminal-state bridge, and source-specific database enforcement.

No production schema, source status, reserve amount, settlement, payout, reserve release, deployment, merge, or money movement changed. This document is a static source/test review; no test command was executed during this review. It records existing test source and does not claim a new test execution.


## Exact-head evidence reconciliation — 2026-11-09

The earlier "awaiting exact-head CI" wording above was stale and has been corrected. The Worker/local-Wrangler D1 lost-ack test passed on exact head `912b2905b3fc5be02060375e0925e3c44072f2c9` (`ci/circleci: verify = success`), as recorded in the execution register. A later exact-head recheck of PR #72 confirms current head `e2f34d2e7eb542614a567585961f05918e05ad0a` is also `ci/circleci: verify = success`. The latter confirms the configured CI workflow on the current PR head; it does not imply that the partial-reversal writer exists or that the reversal-specific fault path was tested.

The proven scope remains narrow: commit-then-throw recovery for the referral-settlement writer in disposable local Wrangler D1 + Worker RPC, plus a separate Bun SQLite writer-adapter test. It does not prove hosted Cloudflare D1, distributed concurrency, or partial-reversal recovery. No production writer, endpoint, migration, financial state, payout, deployment, or merge is authorized by this evidence reconciliation.
