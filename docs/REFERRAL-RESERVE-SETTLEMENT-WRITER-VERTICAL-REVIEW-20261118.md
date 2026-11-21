# Referral reserve settlement writer — vertical-path review (2026-11-18)

## Scope and refs

Read-only source review of the architecture branch `docs/core-architecture-boundary-map-20261114`. No runtime source, test, migration, financial rule, database, or branch topology was changed by this review.

- Writer: `src/lib/commerce/referral-settlement-writer.ts`, blob `6e44d764b20c11b3fa6ba58dcdfed209bbb009e3`, 710 lines.
- Attribution resolver: `src/lib/commerce/referral-settlement-attribution.ts`, blob `81a0220395795d176a98e46633052c8f40c15ce3`.
- Snapshot builder: `src/lib/commerce/referral-settlement-snapshot.ts`, blob `5f6fa3a78e404bf2801f2b51bddc1422bf2b5838`.
- Planner: `src/lib/commerce/referral-settlement-plan.ts`; bulk SQL contract: `src/lib/commerce/referral-settlement-sql.ts`, blob `2218138062f7a2c362ae0c703c089f2bd7fbb331`.
- D1 acknowledgement helper: `src/lib/commerce/d1-batch-readback.ts`, blob `931d60d6ba0c476320bf547e6f2af3467cd0a3e4`.
- SQLite writer tests: `tests/referral-settlement-writer-sqlite.test.ts`, blob `763fe1370ace3d3b0ea0c214e2dd1e16f208ad9e`, 514 lines and 10 named tests.
- Main comparison HEAD: `bd7f6a834b3f740dc40969461a0b5c6925824135`. Compare result: `diverged`, main is 7,724 commits behind the architecture branch and the architecture branch is 60 commits behind main; merge base `b1e08979cee61f11e893c2d81a5cc980ea30956b`. Counts are a point-in-time topology observation only.

## Writer contract and authorization boundary

The exported writer accepts only a database handle, actor identity/role and allocation ID. It rejects missing identity, non-merchant role, and malformed allocation IDs. It then re-derives the allocation/order/route/ancestry facts from the database; callers cannot submit amounts, currency, beneficiaries, snapshots, route evidence, or destination IDs.

The writer's order gate requires: order status `fulfilled`; order merchant equals `actor.id`; source currency equals verified attribution currency; currency minor digits is an integer from 0 through 4; and order referral-share minor units equal the verified allocation referral share and are a non-negative safe integer.

The public server-function boundary `settleMyFulfilledReferralReserve` obtains the actor using `currentUser` from a `first-primary` D1 session and rejects non-merchants before calling the writer. The fulfillment flow calls the writer with its authenticated `user` after verifying the fulfilled order/allocation. This means the writer is not itself an authentication provider: any future caller must preserve the authenticated server-side actor boundary. The writer's seller/order ownership check is a second authorization guard.

## Verified attribution and policy invariants

1. Attribution is read-only and fail-closed. It verifies the allocation source facts and full held referral reserve, currency, component arithmetic, seller and route evidence. Invalid, ambiguous or incomplete evidence returns a typed failure; the resolver does not write.
2. Customer ancestry is deliberately not loaded. Vertical ancestry is independently resolved for each relevant merchant; each referrer must itself have role `merchant`. Empty merchant ancestry is retained as evidence but is not an active path.
3. Horizontal beneficiaries are distinct source/referring merchants from the persisted fulfilled stockout route. The terminal receiving/executing merchant is retained in route evidence but excluded from the beneficiary cohort unless it also sourced an earlier hop.
4. Route evidence is checked against the order snapshot, chain, hop order, products, canonical identity, fulfillment evidence, exact legacy route identity, restock epoch and sales evidence. The current route must be present; the chain must be complete and sequential; the hop ceiling is three.
5. The snapshot builder enforces schema version 2, stable property order, exact identity arrays, merchant ancestry coverage, no customer registration ancestry, distinct route evidence IDs, and the 53-beneficiary ancestry ceiling.
6. The planner conserves the allocation referral share as vertical + horizontal. Merchant vertical paths are independent, split across active merchant ancestries, and weighted root-to-leaf 1:2:4:…; customer compatibility projections remain zero/empty. Unallocated path or minor-unit remainder goes to the specified referral Budget Surplus reason.
7. Transaction rewards carry a deterministic first-outgoing-hop target or NULL for a terminal-only merchant. Route-role rows preserve the full evidence chain without creating extra monetary destinations.

## Atomic write sequence and durable ledgers

The writer creates deterministic IDs from allocation/path identities and prepares one D1 batch in this order:

1. Insert the settlement header in `preparing`.
2. Insert reserve reclassification rows for each held reward/surplus destination.
3. Insert referral Budget Surplus entries.
4. Insert held vertical tree rewards and held horizontal transaction rewards.
5. Insert path-level vertical contribution rows and horizontal route-role evidence rows.
6. Insert the actor audit event.
7. Transition the settlement header from `preparing` to `committed`, using the audit timestamp as the canonical commit timestamp.

The SQL builder is a closed table/column allowlist and rejects unknown tables or any column/order mismatch. JSON bulk payloads are bounded at 1.8 MB. The batch is designed around database guards: reclassification rows precede destination rows; reward insert guards require matching reclassification evidence; the horizontal reward AFTER INSERT trigger materializes its durable entitlement row; and the final settlement transition is blocked unless all conservation, destination, audit, path, route-role and entitlement checks pass.

Relevant migration contracts inspected:

- `0122_referral_reserve_reclassification_ledger.sql`: requires a fulfilled v2 allocation and its full held referral reserve; bounds each component and total reclassification; makes reclassification/header facts append-only; and blocks commit unless both components, all destinations and total held amounts reconcile exactly.
- `0123_referral_reserve_net_pool_conservation.sql`: derives gross/consumed/pending reserve balances from immutable reclassifications and requires held rewards/surplus to have exact reserve reclassification.
- `0137_referral_settlement_role_evidence_snapshot_v2.sql`, `0144_referral_settlement_seller_ancestry_snapshot_guard.sql`, and `0145_referral_settlement_multi_merchant_ancestry_guard.sql`: enforce versioned attribution and merchant ancestry snapshots.
- `0143_referral_settlement_actor_audit_ledger.sql`: requires a matching preparing-to-committed audit event; audit rows are immutable and append-only.
- `0148_referral_tree_path_contributions.sql`: validates beneficiary/path evidence and requires exact aggregate-to-path contribution equality at commit.
- `0149_referral_settlement_v2_route_snapshot_guard.sql` and `0150_transaction_referral_target_and_route_roles.sql`: enforce route snapshot, target semantics and complete role evidence.
- `0174_stockout_horizontal_entitlement_epoch_cap.sql` and `0176_horizontal_entitlement_exact_sales_guard.sql`: enforce the three-per-restock-epoch cap and exact route/restock/sales evidence. 0176 replaces the earlier guards with stronger exact identity and fulfilled-sales checks.
- `0178_horizontal_entitlement_required_for_settlement_commit.sql`: second-line commit guard requires the exact durable entitlement for every horizontal reward.
- `0180_referral_tree_reward_payout_disabled.sql`: payout remains disabled; settlement creates held destinations, not a payout.

The reserve itself remains in `reserved` state. Reclassification makes its balance view report the full referral amount as consumed and zero pending; this is not a payout or reserve release. The writer's exact readback explicitly checks reserve status remains `reserved`, gross equals the allocation referral share, consumed equals gross, pending is zero, and held rewards plus referral Budget Surplus exactly account for the pool.

## Retry, concurrency and rollback behavior

- Stable allocation-derived settlement and destination identities make retries deterministic.
- Existing settlement headers are accepted only when the idempotency key and complete exact readback match.
- A batch rejection is treated as ambiguous, not proof of rollback. `executeD1BatchWithReadback` attempts a primary-session readback; a fully matching persisted settlement is accepted as a repeated success.
- If exact readback fails, the writer performs a primary read for the settlement header. It rebuilds attribution at most once, and only when a successful read confirms no header exists. It never rebuilds after an ambiguous commit/header presence.
- Expected change counts are checked, but exact persisted readback is authoritative before returning success.
- Any missing/extra/mismatched destination, route-role, entitlement, path, audit or reserve fact fails closed.
- The SQLite suite has 10 named cases: atomic no-attribution-to-surplus settlement and retry; confirmed pre-commit race rebuild; concurrent same-allocation attempts; audit-insert rollback; lost acknowledgement recovery; non-merchant/non-owner rejection; reward-insert rollback; merchant-only vertical ancestry/customer exclusion; full 53-position path; and rejection at 54 positions.

## Two-stage fulfillment boundary

The commerce fulfillment path first commits order fulfillment and commission allocation. Referral reserve settlement is a second atomic batch. If the second stage cannot be proven, the API reports the sale/commission as completed but `settlementPending`; it does not report referral settlement success. The merchant can retry through `settleMyFulfilledReferralReserve`. This is a deliberate held-reserve recovery boundary, not one distributed transaction spanning fulfillment and referral settlement.

## Main-ref resolution

The exact main HEAD from the compare response is `bd7f6a834b3f740dc40969461a0b5c6925824135`. At that exact SHA:

- `tests/referral-settlement-writer-sqlite.test.ts` exists (blob `7462952983aaef8028e3a3d7a2e145a4b485e2ce`, 166 lines, four named tests) and imports `../src/lib/commerce/referral-settlement-writer`.
- `src/lib/commerce/referral-settlement-writer.ts` returns NOT_FOUND at the same exact SHA.
- The architecture branch has the imported source file and the expanded 10-test suite.

This resolves the earlier uncertainty: the main test/source pairing is inconsistent at the inspected main HEAD. It is a confirmed missing-path/import mismatch in that ref; do not infer CI status without running the relevant suite. Do not copy the architecture file into main as a standalone fix: its imports, migrations and trigger contracts form a coupled financial vertical slice.

## Acceptance gaps and next actions

1. **P0 — migration lineage:** reconcile the complete migration filename sequence and trigger replacement dependencies across both refs. The migration catalog records duplicate numeric prefixes (including 0122 and 0123); the SQLite test harness applies all SQL files in lexicographic filename order. Confirm that the actual Wrangler/D1 migration runner and the deployed ledger produce the same intended ordering. No migration execution has been performed here.
2. **P0 — exact-head execution:** run the named SQLite writer suite, complete Bun test suite, typecheck/build, Wrangler local D1 clean/replay/upgrade tests, and CI on the exact reviewed branch HEAD. None was executed in this review.
3. **P0 — route/trigger adversarial cases:** source review confirms existing tests in `tests/referral-settlement-attribution-sqlite.test.ts` cover a competing allocation consuming the remaining third entitlement slots followed by writer re-attribution/replanning, three-per-epoch exhaustion across independent allocations, rejection of a fourth entitlement, and refusal to commit if the AFTER INSERT entitlement materializer is absent. The tests are read, not run. Remaining gap: no dedicated test was identified that runs two independent writer calls truly concurrently for different allocations sharing the same merchant/product/restock epoch against a D1-compatible concurrency boundary. Decide whether D1's serialization guarantee plus existing interleaving test is sufficient; otherwise add a deterministic concurrency test.
4. **P0 — caller closure:** inventory every writer call site and verify each passes a first-primary database and a server-authenticated merchant actor. The current inspected API has the dedicated retry endpoint and fulfillment/recovery calls.
5. **P0 — branch integration:** keep this writer, its attribution/snapshot/planner helpers, SQL contract, migration chain, and test suite as one coupled financial integration unit. No cherry-pick, file transfer, merge or branch rewrite is approved by this review.

## Verification status

Source and migration text were inspected through GitHub. The SQLite suite was read, not executed. No Bun, Wrangler, D1, CI, production, merge or deployment operation was run. All runtime and migration acceptance remains **untested in this review**.


## Caller inventory follow-up — 2026-11-18

The writer symbol is imported once in `src/lib/api/commerce.functions.ts`. Four direct invocation sites occur inside two authenticated merchant server-function flows:

1. `updateOrderStatus` idempotent replay path: after a primary-session read proves the order is already fulfilled and its commission/route ledger is complete, it retries the held referral settlement. A failed or thrown settlement remains `settlementPending`; the fulfilled order is not rolled back or falsely reported as settled.
2. `updateOrderStatus` fulfillment batch ambiguous-ack recovery callback: `executeFulfillmentBatchWithRecovery` calls the settlement callback only after the fulfillment batch rejects and a first-primary readback proves the complete order/commission/route evidence. If readback is absent, incomplete or unavailable, it does not call the writer.
3. `updateOrderStatus` normal successful batch path: after the batch succeeds and the expected allocation/fulfillment transition result counts are checked, it calls the writer once. Failure is returned as pending while preserving the completed order/commission.
4. `settleMyFulfilledReferralReserve` dedicated retry endpoint: validates allocation ID only, opens `first-primary`, resolves `currentUser`, rejects unauthenticated and non-merchant actors, then calls the writer. Amounts, route facts and destinations are not accepted from the browser.

Both server-function flows establish `requireDb().withSession("first-primary")` and derive the actor with `currentUser(db)`; the fulfillment handler rejects non-merchants before the call sites. The writer still does not enforce the session type itself, so any new caller must preserve this server-side boundary. Candidate helper/server files `fulfillment-batch-recovery.ts`, `referral-settlement-atomic-batch.ts`, and `src/server.ts` contain no direct writer symbol references in the inspected branch.

**Disposition:** no caller-authentication gap was identified in the inspected direct call sites. The future-caller rule remains an explicit invariant; this source review is not a substitute for runtime authorization tests. No source code was changed and no tests were executed.


## Existing adversarial test coverage correction — 2026-11-18

The source suite already includes stronger coverage than the initial checklist recognized:

- `tests/referral-settlement-attribution-sqlite.test.ts` test `replans a real losing settlement after competing rewards consume both third entitlement slots` injects a competing allocation between attribution load and settlement batch, confirms the writer re-reads attribution, routes the now-ineligible cohort share to referral Budget Surplus, conserves the reserve and remains idempotent on retry.
- The same test file verifies three durable entitlements across independent allocations for one beneficiary/canonical product/restock epoch, rejects a fourth reward before persistence, and confirms the resolver removes the capped merchant from the eligible cohort.
- Test `refuses to commit a horizontal reward when its entitlement materialization trigger is absent` drops the AFTER INSERT materializer and proves settlement, reward, entitlement and reclassification rows all roll back.

These cases are source-inspected but not executed. The remaining test-design question is whether a true parallel writer race across two different allocations sharing the same epoch needs a separate deterministic D1 concurrency test beyond the injected competing-commit interleaving and database cap trigger. Do not add a duplicate test until the D1 concurrency semantics are confirmed.


## Owner-policy grain gate — vertical registration tree vs horizontal route (2026-11-21)

**RESOLVED by explicit owner approval on 2026-11-21.** The owner approved model 3: first divide the vertical registration-tree pool equally among the distinct source/referring merchants in the verified horizontal transaction route; then distribute each merchant's own slice only within that merchant's independently verified registration ancestry, using root-to-leaf geometric weights 1:2:4:8…. The vertical cohort is independent of the horizontal three-entitlement reward cap. For an ordinary fulfilled sale with no stockout route, the fulfilled seller is the sole vertical subject, preserving the existing seller-ancestry path.

Policy boundaries:
- Verified horizontal route evidence determines the distinct source/referring merchant cohort for the first split, regardless of whether a source merchant has exhausted its separate horizontal reward entitlement cap. It does not determine or rewrite the registration ancestry inside any merchant's tree. With no stockout route, the fulfilled seller is the sole vertical subject.
- The terminal receiving/executing merchant is excluded from the vertical split when it is only the executor. It is included only if it independently appears as an eligible source/referring merchant in the verified route evidence.
- Each distinct source/referring route merchant receives an equal first-stage share. Its second-stage share is distributed only among that merchant's verified merchant-role upstream referrers using 1:2:4:8… weights. Horizontal entitlement exhaustion affects only the horizontal transaction-referral reward, not membership in this vertical cohort.
- A participating merchant with no verified active merchant ancestry does not donate its first-stage share to another merchant's tree; that share goes to referral Budget Surplus with reason `no_referral_attribution`.
- Any indivisible remainder from the equal first-stage split or a merchant's geometric distribution goes to referral Budget Surplus with reason `referral_minor_unit_remainder`.
- If a route merchant has no verified active ancestry, its own first-stage share goes to referral Budget Surplus and is not redistributed to another merchant's tree. If no stockout route exists, the fulfilled seller's own verified ancestry is evaluated as the sole vertical path. Customer ancestry remains excluded and customer rewards remain zero.
- The 20% vertical and 20% horizontal referral components remain separate and conserved. This decision changes only the vertical allocation grain; it does not alter the overall commission rate, pool percentages, horizontal equal-share rule, eligibility caps, reserve state, payout status, or ledger immutability.

The earlier proposal to use only the final executing merchant's registration ancestry is rejected. The earlier implementation that divided the vertical pool across every active route-merchant ancestry regardless of horizontal eligibility is superseded. Implementation and regression coverage must be updated to this approved two-stage split before the referral settlement writer is treated as policy-aligned.

## Implementation acceptance checklist

1. Planner input must use the verified eligible horizontal source/referring merchant IDs as the first-stage split cohort.
2. Each eligible merchant's ancestry remains a distinct path. Shared referrer identities across different merchant trees retain separate path contributions and are aggregated only in the existing beneficiary projection.
3. A route merchant without active ancestry keeps its equal first-stage slice unallocated; do not redistribute that slice to other trees.
4. The terminal executor is excluded unless it independently qualifies as a source/referring merchant in the verified route evidence.
5. Add deterministic tests for two-stage equal split, independent 1:2:4 weighting, no-ancestry share to surplus, first-stage remainder, terminal-executor exclusion, and no eligible cohort.
6. Run focused plan/writer tests and the full exact-head CI suite before marking runtime verification complete.



## Implementation and CI acceptance follow-up — 2026-11-21

The approved two-stage vertical allocation is implemented in the pure planner and connected to the settlement writer. The writer derives the vertical cohort from distinct original/source merchants in the verified route, independent of the horizontal entitlement cap; when no stockout route exists, the fulfilled seller is the sole vertical subject. The terminal executor is not included unless it also appears as a source merchant in an earlier hop. Each cohort member's first-stage share remains isolated to that merchant's ancestry; missing ancestry and indivisible remainders are routed to the corresponding referral Budget Surplus reason.

Regression coverage includes equal first-stage split and remainder, independent per-merchant geometric allocation, a merchant with no ancestry retaining its share in surplus, vertical eligibility remaining independent of the horizontal three-entitlement cap, ordinary seller-only ancestry, and terminal-executor exclusion. Exact implementation checkpoint `573130614c4a8afbeb72fd0fe86a06e67907a683` reports `ci/circleci: verify = success`. The checked-in CircleCI workflow runs the complete Bun test suite without selective skipping, local D1 migration smoke tests, lint, typecheck, UI contract checks and production build.

This closes the owner-policy grain gate and verifies the configured CI suite at that exact implementation checkpoint. It does not establish hosted/production D1 acceptance, legal/payment approval, payout, reserve release, deployment or merge. No local Bun run is claimed. PR #77 remains draft/open/unmerged.
