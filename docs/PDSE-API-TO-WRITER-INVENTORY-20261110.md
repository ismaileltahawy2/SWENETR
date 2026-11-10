# PDSE API-to-Writer Inventory — 2026-11-10

**Status:** Partial static source inventory; not exhaustive  
**Inspected ref:** `docs/parallel-development-engine-20261110`  
**Inspected source:** `src/lib/api/commerce.functions.ts` and `src/lib/commerce/referral-settlement-writer.ts`  
**Boundary:** Read-only inspection and documentation. No source, schema, migration, ledger, reserve, payout, UI, or production state changed.

## 1. Evidence and limitations

The inspected API module is 1,649 lines and exports the server functions listed below. The file is a confirmed API write surface, but it is not proof that all repository write surfaces have been found. This pass did not exhaustively inspect every route module, imported writer, migration trigger, scheduled task, queue consumer, webhook, CLI, or administrative script. No conclusion that background writers do not exist should be inferred.

The source blob inspected for `commerce.functions.ts` was `8466f381fe78f9db6fa9894e2f6ca11bdffe2b0c`; the referral writer blob was `c0f0619fb769d4cd849be2f91f6f51af2be5a3d7`.

## 2. Confirmed API mutation surface

| API function | Source lines | Mutation / downstream writer | Actor and boundary observed |
|---|---:|---|---|
| `registerAccount` | 84–121 | Inserts user/session and optional referral-tree edge in one D1 batch | Public registration; IP rate limit; referral code is revalidated in batch. This is an identity/relationship write, not a financial payout |
| `loginAccount` | 123–148 | Deletes account limiter row and inserts session | Public login; IP/account throttles and password verification |
| `logoutAccount` | 150–154 | Deletes session | Cookie token is used to revoke the session; explicit current-user check is not required for logout |
| `createProduct` | 206–220 | Inserts canonical product identity when needed and product | Requires authenticated user; inspect role check in handler before any future change |
| `deleteMerchantProduct` | 221–225 | Updates product status/deleted timestamp | Requires authenticated merchant; update is scoped by product ID and owner ID |
| `placeOrder` | 232–404 | Decrements stock; inserts order, route snapshots/hops and event records via D1 batch | Derives actor from current session when present; guest checkout is supported. Product/stock/route state is re-read and guarded |
| `updateOrderStatus` | 421–740 | Accept/fulfill/cancel state changes; fulfillment may create allocation, reserve, accrual and destination rows through batch/recovery helpers | Requires authenticated merchant; order is scoped to merchant. Fulfillment is the high-impact financial source event and has a dedicated recovery/readback path |
| `createOrderReportingConversion` | 741–802 | Persists an order reporting FX conversion | Requires authenticated actor and order access check; rate snapshot is loaded from database |
| `reviewCanonicalProductIdentity` | 803–842 | Updates canonical identity review state and related evidence | Requires authenticated actor; exact privileged-role check and write constraints need separate route-level review |
| `submitPublicMessage` | 843–853 | Inserts public contact/suggestion message | Public write; input validation and abuse controls need to be assessed separately |
| `updateOwnerProjectShareException` | 919–996 | Updates owner project-share exception metadata and audit/idempotency evidence | Owner identity check, explicit confirmation phrase, reason and idempotency key. This is policy metadata, not a ledger transfer or project-share reallocation |
| `recordMyTahawyAggregationChoice` | 1050–1164 | Records beneficiary choice and related TAHAWY aggregation state | Authenticated actor; source entitlement and beneficiary identity are re-read; source must be eligible/held and order fulfilled |
| `createStockoutReferral` | 1165–1459 | Creates stockout reroute chain/route evidence and notifications using D1 batch | Authenticated merchant; original listing ownership and route constraints are checked. This is route/commerce state, not an entitlement payout |
| `markMyNotificationRead` | 1622–1633 | Updates notification read state | Authenticated actor; update is scoped by notification ID and actor ID |
| `settleMyFulfilledReferralReserve` | 1640–1649 | Delegates to `settleHeldReferralReserve` | Uses first-primary D1 session; requires authenticated merchant; writer independently revalidates fulfilled order ownership, allocation, reserve, verified attribution, idempotency and readback |

GET/read functions in the same module include account/product/merchant/dashboard views, public route options, owner Budget Surplus ledger read, TAHAWY aggregation status, stockout referral lists and notifications. Their authorization and tenant scoping must be included in the separate read-model/API inventory; this document does not certify those projections.

## 3. Confirmed financial writer boundary

`settleMyFulfilledReferralReserve` is a narrow API entry point. It calls `settleHeldReferralReserve` from `src/lib/commerce/referral-settlement-writer.ts`. The writer re-derives attribution and allocation facts, verifies the order is fulfilled and owned by the authenticated merchant, builds deterministic settlement IDs/keys and an expected row set, performs a D1 batch, then verifies persisted rows by readback. The source uses a first-primary D1 session at the API boundary.

This establishes a path-specific referral settlement control, not a universal authorization service and not reversal authorization. The settlement actor contract is not transferable to partial/full reversal, Association compensation, project-share disposition, or any other source family.

## 4. Control-plane observations

- Request authentication is session-cookie based in the inspected API module; `currentUser` resolves the session against the database and returns the server-side user ID and role.
- Business authorization is path-specific: merchant ownership, beneficiary/source ownership and owner-only checks are applied in selected handlers. The existence of these checks does not prove every writer is covered.
- The PDSE manifest's `owner_approved` value remains a declarative claim. It is not a cryptographically authenticated approval event.
- Database constraints/triggers provide row/state integrity only within their actual table and trigger coverage; they do not prove who initiated a request or that the owner approved the exact payload.
- The owner project-share exception path is metadata-only. It must not be counted as a financial writer or described as a project-share transfer.
- The referral settlement writer is not a reversal writer. No production partial-reversal writer is established by this inspection.

## 5. Unresolved inventory work

1. Enumerate every server-function module and route/action entry point, then connect each to imported writer functions.
2. Enumerate background execution surfaces: scheduled handlers, queue consumers, webhooks, retry/reconciliation jobs, scripts and administrative tasks. Absence is not established by this partial pass.
3. Search all D1/SQLite write primitives and ORM mutations, including dynamic SQL and helper abstractions, and map each call to its initiating actor or trusted service principal.
4. Map each financial source family independently: project share, referral tree, transaction referral, Association minor units, Association TAHAWY, component accruals, minor-unit Budget Surplus, TAHAWY Budget Surplus, currency conversion and reserve/exception liability.
5. For each writer, record source tables, destination tables, immutable lineage, idempotency key, first-primary requirement, transaction/batch boundary, readback predicate, DB guards, role/ownership checks and exact tests.
6. Reconcile each writer against the approved reversal roles and source-specific reversal readiness. Do not inherit forward-settlement permissions for reversal.
7. Add adversarial tests for unauthenticated callers, wrong owner/beneficiary, role substitution, stale source state, replay, changed payload, ambiguous acknowledgement, rollback and concurrent consumption.
8. Keep SQLite adapter evidence distinct from hosted D1 multi-isolate/concurrency evidence.

## 6. Disposition

**Inventory completeness: partial.**  
**Runtime implementation: none.**  
**Financial writer changes: none.**  
**Execution authority: false.**  
**Write operations: false.**

The next safe step is exhaustive route/background-writer discovery and source-family mapping. No protected-write implementation, migration, payout, reserve release, UI implementation, merge or deployment is authorized by this inventory.


## 7. Fulfillment source-event trace — deeper pass

A focused read of `updateOrderStatus` (lines 421–740 of the inspected API source) confirms the fulfillment path is a composite multi-ledger writer, not a simple order-status update:

1. The handler opens `requireDb().withSession("first-primary")`, resolves the current session actor, and rejects non-merchants (lines 423–427).
2. It loads the order scoped by both order ID and authenticated merchant ID (line 450), and rechecks the eligible accepted state before inserting the allocation and changing the order to fulfilled (lines 547–549).
3. The same batch builds the immutable commission allocation snapshot, four held TAHAWY component accruals, referral reserve, Association minor-unit rewards, Association TAHAWY rewards, fractional TAHAWY remainder and minor-unit Budget Surplus destinations when their predicates apply (lines 547–625).
4. The fulfillment batch adds an order event and a guard row whose predicate checks the referral and Association minor-unit conservation equations, four component accruals, route evidence, and exact TAHAWY component accrual snapshots (lines 625–632).
5. `executeFulfillmentBatchWithRecovery` wraps the D1 batch; the handler then reads committed source/destination rows and may invoke the separate referral reserve settlement writer (lines 633–710).
6. The handler also checks Association minor-unit conservation in its readback predicate. Existing source-family audit evidence separately records that the Association TAHAWY beneficiary awards plus fractional remainder do not yet have a complete exact-equality readback equation; the aggregate database upper cap is not a substitute for exact projection reconciliation.

**Security and accounting implication:** this is a high-impact forward writer that creates source allocations and multiple downstream destination/held rows. Its merchant fulfillment authorization does not authorize reversals or later disposition. Any future change must preserve first-primary source reads, conditional state transitions, batch atomicity, recovery/readback, exact family-specific conservation, immutable currency provenance and independent approval boundaries. The Association TAHAWY readback gap remains open; do not mark the full Association projection reconciled.

This deeper trace is still static source inspection. It does not prove hosted D1 multi-isolate serialization, lost-ack recovery under production load, or full repository writer completeness.


## 8. Financial source-family cross-check — 2026-11-10

This section reconciles the API trace with the existing source-family and writer-authorization audits. It intentionally distinguishes an earning/allocation projection, a held reserve, a beneficiary settlement, a compensation writer and a payout destination; these are not interchangeable states.

| Source family | Confirmed source/forward path | Current boundary / unresolved point |
|---|---|---|
| Project share | Fulfillment creates the immutable `commission_allocations.project_share_minor` snapshot and the `project` TAHAWY component accrual. | This pass did not establish a project-share beneficiary payout/withdrawal writer or a project-share reversal writer. Do not infer payout capability from allocation/accrual existence. The owner-only project-share exception handler is policy metadata only. |
| Referral Tree (minor units) | Dedicated `referral-settlement-writer.ts` materializes beneficiary aggregate rewards and immutable path contributions, with reserve reclassification and readback. | Forward beneficiary settlement exists; production partial-reversal/compensation writer and payout authorization remain separate and blocked. Path contributions are explanation evidence, not independent entitlements. |
| Transaction Referral (minor units) | Dedicated referral settlement writer materializes beneficiary aggregate rewards and route participant/role evidence. | Forward settlement exists; production partial-reversal/compensation writer and payout authorization remain separate and blocked. Route participant rows are evidence, not payable rows. |
| Association (minor units) | Fulfillment materializes `association_pool_rewards`; conservation checks rewards + Association reserve + minor-unit Budget Surplus against `association_pool_minor`. | Association compensation remains blocked by paired reversal controls; beneficiary reward materialization is not evidence of payout. Preserve exact product identity and eligibility snapshots. |
| Association (TAHAWY) | Fulfillment writes `association_reward_tahawy` and may write a fractional remainder to `budget_surplus_tahawy_entries`; triggers enforce row context and an aggregate upper cap. | Exact projection equality/readback is not established. Required equation is beneficiary awards + confirmed remainder destination + explicit held residual = immutable `association_share_tahawy`. Do not invent a held or surplus destination to force equality. |
| Component accruals (TAHAWY) | Fulfillment writes the four source component accruals: project, referral tree, transaction referral, Association. | These are source component facts, not proof that every beneficiary projection or payout is complete. Preserve separation of each source family. |
| Budget Surplus (minor units) | Fulfillment writes Association residuals under explicit no-eligible/fractional-minor-unit reasons; referral settlement writes referral residuals under its source-scoped reasons. | No general-purpose owner withdrawal/transfer writer was established by this focused inspection. Read-only owner ledger access and entry creation do not prove disposition capability. |
| Budget Surplus (TAHAWY) | Association floor remainder can be written to the TAHAWY surplus ledger under an allocation/component/idempotency key. | Exact Association source-to-projection readback is open; do not combine with minor-unit surplus or TAHAWY aggregation conversion. |
| Referral reserve | Fulfillment holds the referral pool; dedicated writer reclassifies/settles held balances into beneficiary projections and source-scoped surplus with immutable path/route evidence. | Reserve settlement is not cash payout. Any reversal must be source aggregate-scoped and separately authorized. |

### Cross-family invariants

- A commission allocation is the immutable source snapshot, not a wallet transfer.
- A held reserve is a liability/hold state, not an earned-and-paid beneficiary balance.
- Referral settlement creates beneficiary reward projections; it does not establish that funds have been withdrawn or paid externally.
- Association minor-unit and Association TAHAWY projections require separate conservation equations and cannot be netted against one another.
- Project-share, referral, Association, component accrual and Budget Surplus records remain distinct by source family, currency/precision provenance, allocation and idempotency scope.
- No path may reuse forward settlement authorization as reversal, compensation, withdrawal or payout authorization.

**Disposition:** documentation cross-check only. The Association TAHAWY exact-projection gap remains open; project-share and Budget Surplus disposition writers were not established by this bounded inspection. These are scoped findings, not repository-wide proof that no such implementation exists. Full source search, migration/table footprint, and test evidence remain required before classifying any family as complete.
