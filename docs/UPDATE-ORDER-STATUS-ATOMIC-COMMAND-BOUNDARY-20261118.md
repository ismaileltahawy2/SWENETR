# SWENETR — updateOrderStatus Atomic Command Boundary
**Date:** 2026-11-18  
**Branch:** `fix/commission-reserve-terminal-states`  
**Source:** `src/lib/api/commerce.functions.ts` at blob `70d5eb1147b6116e817c2e0baad6491e8bbabc81`  
**Related:** `SWENETR-COMMERCE-API-WRITER-OWNERSHIP-MAP-20261117.md`, `SWENETR-BOUNDED-CONTEXT-OWNERSHIP-MATRIX-20261117.md`, `SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md`  
**Status:** Source-observed command-boundary design. No code or schema changed; no runtime test executed.

## 1. Finding

`updateOrderStatus` is the highest-coupling commerce command in the inspected API. It currently owns three state-transition branches:

- Cancellation: order status, inventory restoration, order audit event, linked stockout journey cancellation and a fail-closed sentinel.
- Acceptance: conditional pending → accepted transition and event append.
- Fulfillment: accepted-order snapshot validation, attribution/eligibility preflight, commission allocation, component accruals, route fulfillment evidence, Association rewards, reserves/held destinations, optional V3 batch composition, and final transition/audit guards.

The fulfillment path is not a simple status update. It is the transaction coordinator for a cross-domain sale. Extracting modules must not split the atomic business operation into independent best-effort writes.

## 2. Observed fulfillment write-set

The current source constructs a single ordered statement plan. Its logical write-set includes:

| Logical owner | Persisted facts currently coordinated | Required command boundary |
|---|---|---|
| Order | `orders.status`, fulfillment transition, immutable commercial snapshots, order events | Order command owns state transition, snapshot validation, idempotency and event |
| Commission | `commission_allocations`, commission policy/rate/split snapshot | Commission planner computes; commission writer validates conservation and persists once |
| Commission accrual | Four `commission_component_accruals` rows (project, referral_tree, transaction_referral, association) | Component accrual writer consumes the immutable allocation; no component reclassification without versioned policy |
| Stockout journey | `stockout_route_fulfilled_evidence`, journey session terminal state and append-only journey event | Route domain supplies verified immutable journey proof; fulfillment binds that proof to the same order/allocation |
| Horizontal eligibility | `horizontal_referral_eligibility_decisions` and allocation eligibility snapshot | Referral eligibility planner is read/preflight only; final database guards revalidate at write boundary |
| Referral reserve | `commission_reserves` referral bucket, current held-for-review path | Reserve writer preserves component/source identity and destination conservation |
| Association | `association_pool_rewards`, `association_reward_tahawy`, Association remainder and held reserve/surplus entries | Association planner computes eligible exact-product merchants; writer rechecks verified identity, membership, three fulfilled sales and seller exclusion |
| V3 referral (feature-gated) | V3 enrollment/evidence/settlement-plan rows composed by `buildReferralV3FulfillmentBatchPlan` | V3 planner may add only a validated statement plan; it does not authorize changing the source pools or enabling the feature flag |

This list is a logical ownership map, not a claim that each domain already has a separate reusable command implementation.

## 3. Current transaction sequence (source-observed)

1. Resolve the authenticated user and require merchant role.
2. Load the merchant-owned order and its immutable commercial/referral snapshots.
3. For fulfillment, validate the buyer-paid 2.5% order snapshot before any financial writes.
4. If the order is already fulfilled, run a read-only replay audit of allocation, component accruals, reserves/destinations, route evidence and Association/TAHAWY facts; do not recreate rows.
5. For a new fulfillment, calculate the current allocation and load attribution/eligibility evidence.
6. Prepare the unique allocation insert, eligibility-decision inserts, four component-accrual inserts, route fulfillment evidence/session/event statements, Association reward/remainder/reserve statements, and final audit sentinel.
7. If the V3 feature flag is enabled and referral value exists, require a customer principal and compose the V3 statements with the same allocation/fulfillment transaction plan. If V3 preflight fails, abort before batch execution.
8. Execute one D1 `batch` for the composed plan.
9. Verify that the allocation insert and the exact fulfillment transition affected rows. A SQL batch can succeed while a conditional statement affects zero rows; the sentinel and result-index checks are therefore part of the contract.
10. Return success only after the required batch results are observed. A lost response is handled by the read-only replay path.

The source uses `REFERRAL_CHANNEL_RULE_VERSION_V2` and writes the existing 50/20/20/10 component structure. This remains a source fact and is not approval to change it; the owner addendum's newer 20% total referral-pool direction is still unreconciled.

## 4. Safe extraction target — without transaction splitting

The recommended architecture is a thin command coordinator with pure/read-only domain planners and one transaction assembler:

- **Command coordinator:** authentication, merchant scope, state machine, idempotency, error classification and final result contract.
- **Order snapshot validator:** validates price, currency, payer, commission and referral version snapshots. It must not mutate finance.
- **Commission allocation planner:** pure calculation from immutable order snapshot and approved policy version. It returns a typed allocation plan, not database writes.
- **Referral evidence planner:** loads verified registration ancestry and merchant route evidence; distinguishes verified absence from unknown/unverified. It cannot move value between components unless the approved policy explicitly permits it.
- **Inventory/route planner:** supplies route/order binding and immutable fulfillment evidence. Route state does not itself create referral entitlement.
- **Association planner:** computes exact canonical-product eligibility, seller exclusion, prior fulfilled-sales threshold and integer remainder. The writer rechecks current state at commit.
- **TAHAWY planner:** computes TAHAWY units and independent held/remainder facts; never treats TAHAWY as cash or a payout.
- **Finance transaction assembler:** converts typed plans into SQL statements and places every required write in the same D1 batch. It validates allocation/reserve/reward/surplus conservation and exact statement-result indexes.
- **Post-commit verifier:** read-only verification of the committed allocation, accruals, route evidence, rewards, reserve/surplus and idempotency facts. It must not silently repair or duplicate rows.

These boundaries can be extracted incrementally from the existing function. Do not introduce separate network calls, asynchronous side effects, or independent D1 batches for order fulfillment, allocation, reserve, referral or Association writes.

## 5. Required invariants

1. The order must be merchant-owned and in the exact expected state.
2. The order's price/currency/payer/commission snapshots must validate before any financial write.
3. One order has one immutable allocation and one allocation idempotency identity.
4. Commission basis is gross sale value; buyer fee remains separate from merchant-listed price.
5. Component totals, referral reserve/rewards/surplus and Association rewards/reserve/surplus must conserve exactly in minor units.
6. Referral-tree and transaction-referral source identities remain distinct until owner policy reconciliation is complete.
7. Registration weighting version is copied from the order snapshot; no silent rewrite of V1/V2 history.
8. Stockout route evidence must bind exact order, route intent, journey, terminal hop and path hash.
9. Horizontal eligibility must be snapshotted and revalidated at the write boundary.
10. Association eligibility requires exact verified canonical product, active membership, three qualifying fulfilled sales, and seller exclusion.
11. TAHAWY accrual/hold/remainder rows remain distinct from cash reserve, Budget Surplus cash and live-currency wallets.
12. A conditional statement that affects zero rows must fail the overall command through a guard/result assertion.
13. Duplicate fulfillment retries perform read-only reconciliation and never create duplicate allocations or rewards.
14. V3 must remain fail-closed and feature-gated until owner policy, schema, writer, reserve accounting and populated-D1 tests are accepted.

## 6. Known blockers and tests

- **P0 policy:** 2.5% gross commission is recorded, but new allocation component arithmetic is blocked by the single 20% referral-pool clarification versus the legacy 50/20/20/10 structure.
- **P0 policy:** the order writer snapshots tree weighting V2 (4:2:1 for three levels), while the latest confirmed owner direction is 1:2:4; four-ancestor coefficient is unresolved.
- **P1 integration:** the V3 planner/evidence modules are present, but the active path still contains legacy V2 allocation/reserve assumptions; the exact enabled V3 path is separately feature-gated.
- **P1 test:** recent stockout journey-ID guard is source-coded with a contract assertion, but focused Bun and D1 execution is not recorded.
- **P1 test:** 0245 populated notification preservation and 0246 destination reuse coverage have source fixtures; runtime execution is not recorded. Orphan destination-ID regressions for both reward tables remain open.
- **CI:** current CircleCI status contexts have included multiple pending/failed records. Diagnose exact job logs; do not infer the cause or rerun blindly.

## 7. Acceptance gates for future extraction

- A typed command contract exists for each owner boundary, with explicit input/output and authority.
- The command coordinator remains the only state-transition entrypoint for merchant order status.
- A single atomic D1 batch still covers every mandatory financial/order/route write for a fulfillment.
- The exact SQL statement order and result indexes are tested against isolated migrated D1.
- Failure injection proves no partial order, stock, allocation, reward, reserve or route state.
- Duplicate/replayed requests prove exactly one allocation and a read-only success/rejection result.
- Concurrency tests prove only one accepted → fulfilled transition wins.
- Populated migration fixtures preserve existing financial and notification rows.
- Exact-head CI result is unambiguous and logs identify every executed step.
- No production/Trade source sync or deployment is part of this extraction task.

**Conclusion:** keep `updateOrderStatus` as one atomic command boundary while reducing its internal coupling through typed planners and ownership-specific statement builders. The next safe code slice is a behavior-preserving extraction with exact SQL/result-order regression tests, but it must wait until the P0 policy snapshot blockers and current CI diagnosis are resolved.

## 8. Implementation update — 2026-11-20

The first behavior-preserving extraction slice is now present on the active branch:

- The merchant order-status server function and its fulfillment-only evidence/planning helpers were moved from `src/lib/api/commerce.functions.ts` to `src/lib/api/order-fulfillment.functions.ts`.
- `commerce.functions.ts` retains the compatibility re-export for `updateOrderStatus`; `registerAccount` remains local because account, session and registration ancestry are written atomically.
- The extraction preserves the original single `db.batch` assembly, explicit fulfillment-transition result index, conditional-write guards, commission allocation/accrual statements, reserve and Budget Surplus accounting checks, route evidence, and V3 feature-gated batch assembly. No separate D1 transaction or external side effect was introduced.
- Acceptance and cancellation remain delegated to their existing atomic command modules. They do not import the new fulfillment module, so this extraction introduces no reverse dependency through those modules.

### Evidence status

- Source-contract assertions for extraction boundaries, compatibility export, registration preservation, batch/result-index preservation and accounting-guard presence: **8/8 passed**.
- Static named-import occurrence scan for the new module: **no unused named imports detected**.
- Full TypeScript typecheck, ESLint, Bun tests and local D1 integration tests: **not run in this environment**.
- Exact-head CircleCI status for commit `07c75925b74347a4868cfa65f6ee6058ccfd3a59`: **pending** at the time of this update.

This is a module-boundary extraction only. It does not resolve or amend the policy reconciliation items listed above, does not activate payouts, and does not authorize deployment. The next safe slice is to extract the pure commission snapshot/allocation planning from the command while leaving all database writes in the same atomic batch; do not proceed to independent writers or separate batches.

## 9. Pure referral-role ancestry mapping extraction — 2026-11-20

- Extracted `toVerifiedRoleAncestry` into `src/lib/commerce/referral-role-ancestry.ts`.
- The helper is pure: it maps the already-loaded V3 role ancestry evidence into the existing order ancestry result contract; it performs no database reads or writes.
- The `unverified` state remains fail-closed; `verified_absent` remains an explicit verified no-referral result; verified ancestry retains beneficiary order, edge IDs and rule versions.
- Both merchant and customer ancestry call sites in the fulfillment command now use the shared pure mapper. No query order, batch statement, financial allocation or settlement behavior was changed.

Source assertions for this extraction: **7/7 passed**. This is source-level evidence only; typecheck, lint, Bun and D1 runtime tests remain unexecuted here.


## 10. Pure commission fulfillment composition extraction — 2026-11-20

- Extracted the deterministic composition of the fulfillment commission plan into `src/lib/commerce/commission-fulfillment-plan.ts`.
- The planner receives the gross eligible sale basis, the order-bound referral distribution policy version, and already-loaded channel-availability evidence. It composes the existing minor-unit commission calculation, fixed component apportionment, policy-specific referral-pool handling, exact TAHAWY calculation and TAHAWY component split.
- The existing arithmetic and policy helpers remain authoritative; no rates, component weights, rounding, integer precision, policy-version behavior, or component ordering were changed.
- Evidence loading remains in the fulfillment command. All SQL preparation, statement ordering, result-index checks and the single atomic D1 batch remain in `order-fulfillment.functions.ts`. The extraction creates no writer, side effect or independent transaction.

Source-level verification performed after the extraction:
- Planner is deterministic and contains no database/network access or persistence.
- The fulfillment command calls the planner only after referral-channel evidence has been loaded and validated.
- The resulting `commissionMinor`, `allocation` and `tahawyAllocation` continue into the existing allocation INSERT and accounting statement assembly.
- Replay reconciliation remains on its existing independently recomputed expected-value path.
- Full typecheck, lint, Bun tests and populated-D1 integration tests have not been executed in this environment; this source verification is not a substitute for them.


## 11. Commission planner base-component contract completion — 2026-11-20

- Extended the pure fulfillment planner result to expose both the original base component splits and the policy-resolved allocation splits.
- This preserves the existing V3 fulfillment behavior, which intentionally persists the original independent broad-mechanism source pools while later settlement handles evidence-driven transfers.
- The command continues to use the policy-resolved values for legacy/V2 behavior and the base values for the existing V3 source-pool snapshot.
- No arithmetic, policy, persistence ordering, or atomic-batch behavior changed.

Source checks verify both base and resolved minor-unit/TAHAWY components remain wired to their original consumers. Runtime typecheck and integration tests remain pending.


## 12. V2 vertical fulfillment evidence composition extraction — 2026-11-20

- Added `src/lib/commerce/referral-v2-fulfillment-evidence-plan.ts` to compose the existing immutable vertical evidence INSERT plan with its role-ancestry stability guard.
- The helper accepts already-loaded merchant/customer role-bound ancestry results. It performs no database reads or writes; SHA-256 snapshot construction remains delegated to the existing evidence module, and the guard statement is only prepared for the caller's existing batch.
- The fulfillment command still owns evidence loading, fail-closed handling, insertion position, guard execution, post-insert snapshot sentinel, and the single atomic D1 batch.
- No referral eligibility, distribution, role, ancestry, snapshot schema, SQL predicate, or financial policy was changed.
- Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted in this environment.


## 13. Association fulfillment composition extraction — 2026-11-20

- Added `src/lib/commerce/association-fulfillment-plan.ts` to compose the existing association-pool equal distribution with the candidate merchant → exact product-row mapping.
- Candidate discovery remains in the fulfillment coordinator: verified canonical identity, active membership/product, non-seller merchant, and the existing three fulfilled-sales threshold are still enforced by the original SQL query.
- The helper does not infer eligibility, alter exact-product matching, change the three-sale threshold, or persist rewards. It delegates amount splitting to the existing `distributeAssociationPool` implementation.
- The coordinator still owns Association reward/reserve/Surplus statements, evidence, and the single atomic D1 batch.
- No commission percentages, Association policy, or ledger destination rules changed.
- Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted in this environment.


## 14. Commission component accrual statement writer extraction — 2026-11-20

- Added `src/lib/commerce/commission-component-accrual-writer.ts` to prepare the held accrual INSERT statements for the four existing commission components: project, referral tree, transaction referral, and Association.
- Component ordering, amounts, idempotency-key format, status, SQL predicate, and statement placement before the fulfillment transition are unchanged.
- The module only prepares statements; it does not execute writes or a D1 batch. The fulfillment coordinator retains statement ordering and the single atomic transaction.
- No commission allocation percentages, ledger semantics, TAHAWY conversion, or payout behavior changed.
- Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted in this environment.


## 15. Horizontal eligibility decision writer extraction — 2026-11-20

- Added `src/lib/commerce/horizontal-eligibility-decision-writer.ts` to prepare the existing per-participant immutable eligibility-decision INSERT statements.
- The coordinator still loads and validates route/stock evidence and creates each decision row ID; the extracted writer only maps those prepared rows to SQL statements.
- Column order, parameter order, eligibility policy version, eligible boolean encoding, idempotency-key format, and insertion position ahead of component accruals and fulfillment remain unchanged.
- No eligibility threshold, entitlement limit, route membership, stockout/restock behavior, or financial distribution policy changed.
- Statement execution remains inside the existing single D1 batch; no runtime test or typecheck is claimed.


## 16. Association reward statement-plan extraction — 2026-11-20

- Added `src/lib/commerce/association-reward-statement-plan.ts` to prepare the existing Association minor-unit reward, TAHAWY reward, fractional TAHAWY remainder, review-reserve, and Budget Surplus statements.
- The SQL-level write-boundary eligibility checks, exact-product identity joins, three fulfilled-sale threshold, seller exclusion, held statuses, idempotency keys, and floor/remainder arithmetic are preserved.
- The helper returns the same derived floor amount and expected TAHAWY reward count consumed by the existing terminal fulfillment guard.
- The coordinator still owns candidate discovery, identity evidence, statement insertion order, fulfillment guard, and the single atomic D1 batch.
- No payout, eligibility, commission-rate, or ledger policy was changed. Runtime typecheck and D1 integration tests remain unexecuted.


## 17. Referral commission reserve statement-writer extraction — 2026-11-20

- Added `src/lib/commerce/referral-commission-reserve-writer.ts` to prepare the existing held referral-reserve INSERT statement.
- The writer returns no statement for a non-positive referral share; for a positive share it preserves the original SQL, bucket key (`referral`), `held_for_review` reason, allocation-existence predicate, parameter order, and generated-ID timing.
- The command coordinator still determines the resolved referral share and appends the prepared statement at the original position after component accrual preparation. The vertical and horizontal source pools remain distinct in the allocation snapshot; no attribution is inferred by this writer.
- No commission percentages, referral entitlement, reserve release, payout, or ledger policy changed. The writer does not execute SQL or create a transaction; the existing single D1 batch and terminal conservation guard remain authoritative.
- Source-level assertions after the extraction: pending final verification. Typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted in this environment.


## 18. Terminal fulfillment conservation-guard writer extraction — 2026-11-20

- Added `src/lib/commerce/terminal-fulfillment-guard-writer.ts` to prepare the existing terminal `fulfillment_guard` statement.
- The SQL predicate and all ten bound values are preserved, including commission-event uniqueness, fulfilled order/allocation identity, horizontal-decision completeness, referral and Association minor-unit conservation, four component accruals, route evidence, Association TAHAWY reward count/amount/status, and fractional-remainder checks.
- The coordinator still supplies evidence-derived values and appends the guard at the original position in the same D1 batch. The writer only prepares the statement; it does not execute SQL.
- No eligibility, commission, reserve, surplus, payout, or ledger policy changed. Typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 19. Commission allocation insert-plan extraction — 2026-11-20

- Added `src/lib/commerce/commission-allocation-insert-plan.ts` to build the existing `commission_allocations` INSERT SQL/value plan.
- The SQL text, SELECT/EXISTS predicates, column order, literal pending status, idempotency key, NULL referral-user field, and all 33 bound values retain their original order and values.
- The coordinator still constructs the D1 prepared statement and retains it at index zero before the fulfillment transition. The extracted module is pure and performs no database writes.
- No commission percentages, referral allocation, eligibility, TAHAWY, reserve, surplus, or ledger policy changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 20. Guarded order-transition statement extraction — 2026-11-20

- Added `src/lib/commerce/order-fulfillment-transition-writer.ts` to prepare the existing accepted-to-fulfilled order UPDATE.
- The SQL predicate still requires the exact order, merchant, accepted state, and matching commission-allocation row; all three bound values remain in the same order.
- The coordinator retains statement index zero for allocation insertion and index one for this transition, including the existing derived result-index logic for later statements.
- The writer only prepares the statement; it does not execute or commit. No order-state policy, commission, reserve, surplus, or referral behavior changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 21. Route-fulfilled evidence statement extraction — 2026-11-20

- Added `src/lib/commerce/route-fulfilled-evidence-writer.ts` to prepare the existing immutable `stockout_route_fulfilled_evidence` INSERT.
- The SELECT joins, order/merchant/product/canonical-product checks, matching allocation predicate, duplicate-evidence guard, column order, and four bound values are preserved verbatim.
- The coordinator continues to generate the evidence ID and append this statement at its original position after the order transition, inside the same atomic D1 batch.
- No reroute limit, merchant eligibility, route mutation, evidence semantics, commission, or ledger policy changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 22. Route-chain fulfilled-event statement extraction — 2026-11-20

- Added `src/lib/commerce/route-chain-fulfilled-event-writer.ts` to prepare the existing immutable `order_pending → fulfilled` route-chain event.
- The INSERT SELECT joins, fulfilled-session requirement, order identity, fulfilled-evidence/allocation/path-hash predicate, literal transition values, idempotency-key format, and four bound values are preserved.
- The coordinator still generates the event ID and appends the event after the route-session update, within the same atomic D1 batch.
- No route-state policy, reroute limit, merchant eligibility, commission, or ledger behavior changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 23. Route-chain terminal-session update extraction — 2026-11-20

- Added `src/lib/commerce/route-chain-fulfillment-writer.ts` to prepare the existing guarded update of a route-chain session to `fulfilled`.
- The order/status predicate, matching fulfilled-evidence identity, journey ID, terminal-hop ID, path snapshot hash, and three bound values are preserved.
- The coordinator retains the position of this update between fulfilled-evidence insertion and fulfilled-event insertion, in the existing single atomic D1 batch.
- No route lifecycle, reroute, eligibility, commission, or ledger policy changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 24. Commission-allocated audit-event statement extraction — 2026-11-20

- Added `src/lib/commerce/commission-allocated-event-writer.ts` to prepare the existing `order_events` commission-allocation audit INSERT.
- The event type, Arabic audit note, allocation-existence predicate, column order, and four bound values are preserved.
- The coordinator still owns event ID creation and appends the event at the same position before terminal guards and within the existing atomic D1 batch.
- This is a statement-composition extraction only; no accounting status, commission percentage/distribution, reserve handling, or settlement behavior changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 25. Referral V2 fulfillment fail-closed sentinel extraction — 2026-11-20

- Added `src/lib/commerce/referral-v2-fulfillment-sentinel-writer.ts` to prepare the conditional `fulfillment_guard` audit INSERT used when the expected V2 evidence snapshot is absent or mismatched.
- The SQL, `SELECT ?,NULL` shape, `NOT EXISTS` predicate, eight bind values, and their order are preserved.
- The coordinator still generates the sentinel ID and appends the sentinel after the V2 evidence insert and ancestry guard; the terminal fulfillment guard continues to detect a missing sentinel through the existing atomic batch.
- No V2 eligibility, evidence validation, ancestry policy, commission, or settlement behavior changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 26. Association candidate read-boundary extraction — 2026-11-20

- Added `src/lib/commerce/association-fulfillment-candidate-loader.ts` to own the canonical-product identity lookup and eligible association merchant query.
- Preserved both SQL statements and their bind order, including active membership, exact canonical product equality, seller exclusion, active/non-deleted product checks, and the minimum three fulfilled sales predicate.
- Reads remain sequential because candidate discovery depends on verified identity. The coordinator still owns association distribution and reward statement planning.
- This extraction does not change Association eligibility, payout, remainder, or review policy. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 27. Association replay reconciliation validator extraction — 2026-11-20

- Added `src/lib/commerce/association-reward-replay-validator.ts` to isolate the pure validation of Association TAHAWY reward rows, matching minor-unit recipient identities, and fractional remainder surplus.
- Preserved the exact equality checks for order, merchant/product recipient pairing, amount per recipient, currency, rule version, held status, remainder reason, and idempotency key.
- The coordinator still performs the three database reads and decides the replay response; the helper performs no I/O and creates no ledger entries.
- No Association eligibility or payout rule changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 28. Association replay ledger-read boundary extraction — 2026-11-20

- Added `src/lib/commerce/association-reward-replay-reader.ts` to load the three Association replay ledger views: TAHAWY rewards, Association TAHAWY fractional surplus, and minor-unit recipient rewards.
- The exact SQL predicates, order-ID binding, row shapes, and parallel read behavior are preserved.
- The coordinator still invokes the pure replay validator and determines whether the completed order can be safely acknowledged as already fulfilled. The reader performs no writes.
- No Association distribution or financial policy changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 29. Fulfilled-order replay integrity read-boundary extraction — 2026-11-20

- Added `src/lib/commerce/fulfilled-order-replay-integrity-reader.ts` to own the read-only SQL proof that an already-fulfilled order has exactly one matching commission allocation and audit event, four held component accruals, conserved referral and Association minor-unit pools, matching TAHAWY accruals, and required stockout-route evidence.
- Preserved the full SQL predicate tree, selected row, and all 20 bound values in their original order. The coordinator still derives expected values from the stored policy snapshots and chooses the user-facing replay result.
- The helper performs no writes and does not weaken fail-closed behavior. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 30. Referral V3 replay enrollment read-boundary extraction — 2026-11-20

- Added `src/lib/commerce/referral-v3-replay-enrollment-reader.ts` to load the immutable V3 source-pool policy snapshot for an already-fulfilled order.
- Preserved the exact selected columns, allocation/order identity predicate, `LIMIT 1`, bind order, and the coordinator's existing rule that the query runs only when exactly one V3 enrollment row was discovered.
- The coordinator retains source-pool conservation checks, evidence snapshot validation, and fail-closed response behavior. The reader performs no writes.
- No vertical/horizontal commission allocation or weighting policy changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 31. Referral V3 replay evidence-snapshot read extraction — 2026-11-20

- Added `src/lib/commerce/referral-v3-replay-evidence-reader.ts` to load the bounded V3 evidence-snapshot rows used by completed-order replay validation.
- Preserved the exact enrollment ID derivation, allocation/order predicates, `LIMIT 2` duplicate detection, bind order, and row identity check in the coordinator.
- The coordinator continues to require exactly one row with the deterministic evidence ID before acknowledging replay. The reader performs no writes.
- No V3 evidence semantics, ancestry policy, or commission allocation changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 32. Fulfilled-order replay allocation snapshot reader extraction — 2026-11-20

- Added `src/lib/commerce/fulfilled-order-replay-allocation-reader.ts` to load the persisted commission allocation snapshot used by the fulfilled-order retry path.
- Preserved the selected allocation, referral-channel/tree versions, vertical/horizontal minor pools, TAHAWY pools, horizontal rule version, and eligibility snapshot hash columns; the order-ID predicate, bind order, and nullable result are unchanged.
- The coordinator retains fail-closed checks for supported policy versions and matching tree-rule version, and continues to derive expected values from the immutable snapshot. The reader performs no writes.
- No commission/referral policy or ledger behavior changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 33. Referral V3 replay enrollment cardinality reader extraction — 2026-11-20

- Added `src/lib/commerce/referral-v3-replay-enrollment-cardinality-reader.ts` to load at most two V3 enrollment IDs for the allocation/order pair.
- Preserved the exact query, both bind values, and bounded duplicate detection. The coordinator still rejects undefined/non-array results and any result count above one before proceeding.
- This reader does not load or mutate policy data; the detailed enrollment snapshot remains in its separate reader and all fail-closed policy checks remain in the coordinator.
- No V3 enrollment, commission, or settlement policy changed. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 34. Legacy fulfilled-replay share resolution extraction — 2026-11-20

- Added `src/lib/commerce/fulfilled-order-replay-allocation-resolver.ts` to compose the existing policy-versioned minor-unit and TAHAWY referral share resolvers for legacy (non-V3) completed-order replay.
- Preserved the rule that legacy channel evidence is trusted for sole-path fallback only when the persisted referral-channel rule version is V2; V1 remains unverified for that fallback. Both independent V2 vertical pools remain governed by the existing pure allocation functions.
- The coordinator still selects V3 versus legacy handling and passes the immutable stored rule version. No SQL, ledger writes, source-pool values, or commission percentages changed.
- Source-level checks only; runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 35. Referral V3 replay allocation consistency extraction — 2026-11-20

- Extended `src/lib/commerce/referral-v3-replay-allocation.ts` with `resolveAndValidateReferralV3ReplayAllocation`, a pure composition that resolves the immutable V3 source pools and verifies that the persisted commission-allocation row contains the same four minor-unit/TAHAWY source-pool values.
- The coordinator now delegates the complete source-pool consistency predicate to this helper while retaining the same fail-closed Arabic response and the subsequent independent evidence-snapshot check.
- No V3 transfer behavior, pool weighting, currency, rule-version, eligibility-hash, or ledger write changed. Source-level checks only; runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 36. Horizontal referral eligibility evidence boundary extraction — 2026-11-20

- Added `src/lib/commerce/horizontal-referral-eligibility-evidence.ts` and moved the complete 299-line `resolveHorizontalReferralEligibilityEvidence` implementation out of the order API coordinator.
- Preserved the fulfilled-replay branch (immutable allocation snapshot hash, bounded decision-row query, exact row/snapshot/referrer comparisons, legacy no-decision guard) and the pending-fulfillment branch (verified canonical identity, stock/sales/stockout/entitlement reads, eligibility resolution, deterministic snapshot and digest).
- Preserved the original query text, ordering, parameters, fail-closed catch behavior, eligibility rule versions, and returned evidence fields. The coordinator still owns route loading, orchestration, and the atomic financial batch.
- This is a source-level extraction only. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 37. Referral-channel and stockout-route evidence loader extraction — 2026-11-20

- Added `src/lib/commerce/order-referral-channel-availability-loader.ts` and moved the complete order-scoped channel-availability orchestration out of the API coordinator.
- Preserved V2 role-bound ancestry loading, legacy ancestry loading, the no-referral semantics, and the combined ancestry validity/tree-availability results.
- Preserved the paired route-intent/orphan-evidence reads, fulfilled-event and evidence cardinality checks, immutable route-intent/session/evidence linkage checks, ordered hop-chain continuity checks, terminal merchant/product checks, canonical snapshot serialization and SHA-256 verification.
- The loader delegates horizontal eligibility evidence to the dedicated evidence module and retains the same fail-closed outputs. The coordinator still controls when this read boundary is invoked and continues to own fulfillment planning and the single atomic D1 write batch.
- This is a source-level extraction only; runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 38. V2 vertical fulfillment evidence loader extraction — 2026-11-20

- Added `src/lib/commerce/referral-v2-fulfillment-evidence-loader.ts` to own the V2-specific orchestration of the two role-bound ancestry reads and composition of the immutable evidence INSERT plus in-batch ancestry guard.
- Preserved parallel merchant/customer ancestry reads, role bindings, accepted-order expectation, order/allocation/actor identities, tree-rule version, and the exact V2 distribution-policy literal.
- The loader only prepares evidence and a guard statement; execution remains in the coordinator's existing single atomic D1 batch. The coordinator retains the customer-identity gate and fail-closed response.
- Removed the now-unused direct horizontal-evidence function import from the API coordinator.
- Source-level extraction only; runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 39. Referral V3 fulfillment preflight and source-pool preparation extraction — 2026-11-20

- Added `src/lib/commerce/referral-v3-fulfillment-allocation-preparer.ts` to own the V3-only preflight gate and fulfillment-time source-pool preservation.
- Preserved the activation condition (feature enabled and at least one positive minor-unit or TAHAWY referral source pool), customer-identity requirement, preflight loader inputs, fail-closed error messages, and all three authoritative-completeness checks.
- Preserved the original behavior of retaining the base vertical and horizontal source pools in the fulfillment allocation while V3 evidence-driven transfers remain a settlement responsibility.
- The coordinator still owns the feature-flag read, V2 evidence preparation, subsequent fulfillment plan, statement ordering, and the single atomic D1 batch. No database writes moved into the new helper.
- No commission percentages, referral weighting, eligibility thresholds, settlement, reserve, or payout policy changed. This extraction has source-level verification only; runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 40. V3 preflight handoff integrity correction — 2026-11-20

- Updated `referral-v3-fulfillment-allocation-preparer.ts` to return the exact three verified preflight results alongside the prepared allocation snapshots.
- Updated the order coordinator to pass those same preflight objects into `buildReferralV3FulfillmentBatchPlan`, rather than referring to a removed local variable or allowing the batch planner to reload the evidence independently.
- Added an explicit fail-closed guard if the V3 batch path is reached without the preflight result. This prevents an accidental second read path and ensures the batch plan consumes the evidence that passed the coordinator's authoritative-completeness checks.
- This fixes an integration defect in the preceding extraction: the coordinator's old preflight variable had been removed while its downstream reference remained. No commission, eligibility, source-pool, ledger, or settlement policy changed.
- Source assertions verify the handoff and fail-closed behavior. Runtime typecheck, lint, Bun tests, and populated-D1 integration tests remain unexecuted.


## 41. Atomic fulfillment statement-plan extraction — 2026-11-20

- Extracted the legacy/V2 fulfillment statement composition into `src/lib/commerce/order-fulfillment-atomic-statement-plan.ts`.
- The new bounded module prepares the allocation insert, horizontal eligibility decisions, TAHAWY component accruals, order transition, route fulfillment evidence/events, referral reserves, Association rewards, commission allocation event, terminal guard, and optional V2 evidence/ancestry/sentinel statements.
- Preserved the statement sequence: allocation insert first; horizontal eligibility decisions and component accruals before the order transition; referral reserve before Association statements; commission event before terminal guard; optional V2 evidence immediately after the transition, followed by ancestry guard and sentinel.
- Preserved the transition result index formula as `1 + horizontalEligibilityDecisionStatements.length + componentAccrualStatements.length`.
- The API coordinator still owns the V3 batch-plan replacement, the single atomic `db.batch`, and both allocation/transition affected-row checks. Allocation insert SQL/values remain available to the V3 planner.
- The extraction retains the existing ID creation order by passing the same UUID factory and pre-generated route/evidence IDs into the statement planner.
- No commission percentages, referral eligibility, Association eligibility, ledger destinations, reserve states, or settlement policy changed.
- Static source assertions are the only verification performed for this extraction; TypeScript compilation, lint, Bun tests, and D1 runtime/integration tests have not been run in this environment.


## 42. Atomic fulfillment planner regression coverage and stale-input cleanup — 2026-11-20

- Removed the unused `commissionRateRuleVersion` field from the atomic statement-plan input contract. The coordinator had already passed the authoritative allocation rule version, and the stale field was not consumed by the planner.
- Added `tests/order-fulfillment-atomic-statement-plan.test.ts` to the repository's existing Bun test glob.
- The regression tests exercise the statement planner with a deterministic prepared-statement recorder and assert allocation-first ordering, horizontal eligibility evidence before the four component accruals, the unchanged transition result index, referral reserve placement, commission event before terminal guard, and V2 evidence insertion immediately after the transition without shifting its result index.
- The test also checks the V3-compatible transition index derivation from the pre-transition statement slice: the V3 batch builder inserts one enrollment statement after the allocation, so its transition result index is the legacy index plus one.
- Tests are committed but have not been executed in this environment. No claim of runtime test success or TypeScript compilation is made.


## 43. V2 fulfillment evidence preflight boundary — 2026-11-20

- Extracted V2 evidence eligibility, customer-identity validation, authoritative ancestry evidence loading, and fail-closed error handling into `referral-v2-fulfillment-evidence-preparer.ts`.
- The API coordinator now supplies the V3-enabled flag and immutable order policy snapshot, then consumes the preparer's explicit `{ ok, evidence }` result. V2 evidence is still prepared only when V3 is disabled and the order snapshot selects the V2 dual-vertical policy.
- The preparer skips all reads for disabled/non-V2 paths, rejects missing customer identity before reading, rejects absent evidence, and converts evidence-reader exceptions into an explicit no-financial-write failure.
- Added Bun regression tests for the disabled path, non-V2 policy path, and missing-customer fail-closed path.
- The atomic statement planner output contract was narrowed to only the values consumed by the coordinator; the Association statement-plan internals remain private to the planner.
- Static source assertions passed for this change. The newly added Bun tests, full TypeScript check, lint, and D1 integration tests remain unexecuted.

## 44. Fulfilled-order replay integrity regression coverage — 2026-11-20

- Added `tests/fulfilled-order-replay-allocation-resolver.test.ts` to exercise the historical replay allocation resolver across verified sole-path transfer, unverified evidence, legacy V2 channel-rule snapshots, and the dual-vertical V2 order policy.
- The tests assert that V2 dual-vertical orders preserve the independent vertical and horizontal pools even when only one broad channel is available; they also assert that historical V1 replay transfer is allowed only under the evidence/rule-version gate already enforced by the resolver.
- Added `tests/association-reward-replay-validator.test.ts` for empty Association replay footprints, equal held TAHAWY rewards with the exact fractional-remainder ledger entry, mismatched minor-unit/TAHAWY recipient identities, and tampered remainder or reward status.
- These tests cover the pure replay decision/validation layer only. They do not replace the coordinator's persisted SQL integrity query, V3 enrollment/evidence checks, or populated-D1 replay integration tests.
- Static source assertions passed for test presence, required regression cases, and inclusion under the existing `bun test tests/*.test.ts` script. Bun execution, TypeScript compilation, lint, and D1 integration remain unexecuted in this environment.

## 45. Fulfilled-order replay coordinator boundary — 2026-11-20

- Added `tests/fulfilled-order-replay-coordinator-boundary.test.ts` to lock the coordinator's existing completed-order retry branch as read-only.
- The source-contract test asserts that the `fulfilled` branch contains no `db.batch`, statement `.run()`, SQL `INSERT`, order `UPDATE`, or UUID creation; it also requires the persisted allocation/integrity readers and Association replay validator to run before a successful replay response.
- A second assertion fixes the control-flow boundary: new allocation identity generation and atomic batch execution must remain after the completed-order replay branch. This guards against accidentally sending an already-fulfilled retry through the new-fulfillment writer path.
- Static source assertions passed for all ten coordinator-boundary checks, and the existing Bun test glob includes the new file. This is a source-contract regression guard, not an executed coordinator/D1 integration test; Bun runtime, TypeScript, lint, and database integration remain unverified here.

## 46. Persisted replay integrity reader contract — 2026-11-20

- Added `tests/fulfilled-order-replay-integrity-reader.test.ts` with a deterministic reader stub.
- The tests assert the exact 20-value bind sequence for the completed-order allocation snapshot, null behavior when the integrity query finds no valid row, and retention of the SQL's unique allocation, idempotency key, single commission audit event, four component accruals, referral conservation, Association accounting, and stockout-route evidence guards.
- This is a query-contract test only; the stub does not parse or execute SQLite/D1 SQL. Actual schema compatibility and query execution remain part of the unrun D1 integration suite.
- Static source assertions passed for all ten SQL guard fragments and the bind/null test cases. Bun, TypeScript, and lint execution remain unverified.

## 47. V3 completed-order replay enrollment/evidence integrity — 2026-11-20

- Added `tests/referral-v3-replay-readers.test.ts` for the three persisted V3 replay readers: immutable enrollment snapshot binding, bounded enrollment cardinality (`LIMIT 2`) including duplicate IDs and absent-result behavior, and evidence-snapshot scoping to the exact enrollment/allocation/order tuple.
- Added `tests/referral-v3-replay-coordinator-boundary.test.ts` to lock fail-closed coordinator behavior: missing/duplicate enrollment cardinality is rejected before enrollment loading; V3 evidence must contain exactly one row with the allocation-derived evidence ID; and source-pool snapshot mismatch is rejected before the general commission-integrity reader can authorize a successful replay.
- The coordinator's completed-order branch remains read-only: allocation creation and atomic batch execution remain after the branch, and the branch contains no SQL writes, statement execution, batch execution, or UUID creation.
- Static source assertions passed for ten reader/coordinator/package checks. The reader stubs verify query construction and bindings, not SQLite execution; Bun, TypeScript, lint, and D1 integration remain unexecuted.

## 48. V2 vertical replay identity and coordinator guards — 2026-11-20

- Extended `tests/referral-v2-vertical-evidence.test.ts` with re-hashed tampering cases for embedded merchant, customer, order, and allocation identities. These cases ensure a valid SHA-256 digest alone cannot make a snapshot for another principal/order acceptable.
- Added an exact SQL bind assertion for order, allocation, authenticated merchant, customer, tree rule, and distribution policy, including the fulfilled-order predicate and bounded duplicate detection.
- Added `tests/referral-v2-replay-coordinator-boundary.test.ts` to verify V2 evidence is loaded only for V2-policy orders with no V3 enrollment, bound to the authenticated merchant and order customer, and rejected before route/financial replay validation when missing.
- The completed-order branch remains read-only and continues to use the persisted immutable snapshot rather than reconstructing ancestry from live referral edges.
- Static source assertions only; Bun execution, SQLite runtime execution of the new tests, TypeScript, lint, and D1 integration are not claimed as passed.

## 49. V2/V3 referral-policy compatibility boundary — 2026-11-20

- Inspection found that the V3 enrollment/replay path carries dual vertical merchant/customer evidence, while the legacy V1 distribution policy represents the historical single-tree model. The V3 opt-in flag alone was not sufficient to prevent a legacy-policy order from entering that dual-vertical path.
- The fulfillment coordinator now enables V3 enrollment only when the order's immutable `referral_distribution_policy_version` is `referral-distribution-v2-dual-vertical-independent-channels`.
- On completed-order replay, an existing V3 enrollment attached to any other distribution policy is rejected before V2/V3 evidence loading or financial integrity success. The V2 snapshot path remains available when the order is V2 and no V3 enrollment exists.
- Added `tests/referral-v3-policy-compatibility-boundary.test.ts` to lock the fulfillment gate, replay rejection, and V2 fallback boundary.
- Static source assertions are the current evidence; Bun, TypeScript, lint, and D1 runtime execution remain pending.


## 50. Explicit referral policy identity in fulfilled replay integrity — 2026-11-20

- Strengthened the read-only fulfilled-order integrity reader to bind the expected referral tree-rule version and distribution-policy version supplied from the order snapshot, in addition to requiring the persisted allocation versions to match the order row.
- This makes the final SQL integrity gate independently assert the same immutable policy identity already used to select V2/V3 evidence and calculate expected pools; a mismatch cannot be hidden by matching monetary totals alone.
- Updated the coordinator handoff and reader contract test to assert the two additional bind values and SQL predicates.
- No allocation, referral weighting, reserve movement, payout, or ledger-write behavior changed. Verification is source/test-contract inspection only; Bun, TypeScript, lint, SQLite/D1 execution, and CI remain unverified.
