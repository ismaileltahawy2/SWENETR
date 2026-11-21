# SWENETR — Order Lifecycle Transaction Boundary and Domain Ownership Review
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Source baseline:** `3135d0d1150f445fb86392ab1283bce733cac1ed`  
**Method:** Read-only source inspection. No tests or database operations were run.

## 1. Executive finding

The current order lifecycle is coordinated primarily in `src/lib/api/commerce.functions.ts` (4,545 lines; 319,068 bytes at the inspected source SHA `226c50f671495775b0522baedd7f6f2c93bd870d`). It already uses a strong transactional pattern: conditional writes, append-only audit events, a final sentinel that forces rollback when a required conditional step did not happen, and one D1 `db.batch(...)` for each critical command.

The main architectural issue is not an absence of transaction boundaries. It is that the cross-domain orchestrator, policy evaluation, SQL statement construction, and replay verification are concentrated in one very large API module. The safe direction is to preserve the existing atomic command boundary while separating planning/verification/domain ownership behind explicit interfaces. Do not split financial writes into independent asynchronous jobs before an outbox, idempotency, reconciliation and compensation design exists.

## 2. Observed command boundaries

### 2.1 Restock — `restockMerchantProduct` (lines 370–446)

Observed sequence:
1. Resolve an existing restock event by idempotency key before changing stock.
2. Read and validate merchant-owned product, canonical identity, active/deleted state and safe-integer stock bounds.
3. Submit one batch containing conditional stock increment, append-only restock event insertion and a failure sentinel.
4. If the conditional update or event insert did not happen, the sentinel causes the batch to fail; on a race, re-read the idempotency event before deciding whether the operation already committed.

**Ownership:** Inventory owns product stock and restock episode facts. The command orchestrator coordinates the stock update and its evidence.

### 2.2 Order placement — `placeOrder` (lines 460–726)

Observed sequence:
1. Check the client idempotency key for an already committed order before rate limiting or inventory access. A retry validates the request snapshot and returns the prior order without reserving stock again.
2. Resolve the product, merchant ownership, currency precision, price and canonical product identity.
3. If a stockout route/journey is supplied, validate the route, receiving product/merchant, notification state and ordered journey hops before stock reservation.
4. Calculate buyer-paid price and persist an immutable commission/payer policy snapshot on the order.
5. Build one batch: conditional stock decrement; conditional order insert tied to the successful decrement; created event; optional route journey session/hops/events; route-to-order intent and immutable path snapshot; final sentinel that requires the order/event/snapshot/route evidence to be complete.
6. After the batch, re-read the created order by the exact event/idempotency key. If a concurrent request won, compare the committed request data and return that order only when it is the same logical request.

**Atomicity invariant:** stock decrement, order creation, audit event and optional route binding are one command-level unit. A partial commit is not accepted as success.

### 2.3 Acceptance — `updateOrderStatus` (lines 1236–1756; acceptance branch near the end)

Observed sequence: conditional `pending → accepted` update, append-only accepted event, and a final acceptance sentinel in one batch. The sentinel requires the exact order, merchant, state and event to exist.

### 2.4 Cancellation — `updateOrderStatus` (lines 1242–1261)

Observed sequence:
1. Conditional `pending|accepted → cancelled` transition scoped to the owning merchant.
2. Restore product stock only when the order transition changed one row.
3. Append cancellation event only when the stock update was reached.
4. If the order belongs to a stockout journey, transition the journey to cancelled and append the corresponding journey event.
5. Final sentinel requires the exact cancellation event and, where applicable, cancelled journey evidence.
6. Any SQL error or missing required effect fails the batch and returns a rollback message.

**Atomicity invariant:** cancellation, stock restoration and journey cancellation cannot be accepted independently.

### 2.5 Fulfillment and commission — `updateOrderStatus` (lines 1264–1738)

Observed sequence:
1. Load the merchant-owned accepted order and verify the buyer-paid commission snapshot against price, quantity, currency, payer and policy versions.
2. For an already-fulfilled order, enter a read-only replay verification path. It checks the unique allocation, commission event, rate/split/channel/tree versions, component accruals, referral and Association conservation, TAHAWY amounts, and stockout route/journey fulfilled evidence. A valid replay returns success without creating new ledger rows; an invalid replay stops for review.
3. For a new fulfillment, compute the 2.5% gross-sale commission and current fixed component split; resolve referral channel and horizontal eligibility evidence; verify Association eligibility and exact canonical product matching.
4. Construct the allocation insert, component accruals, referral/Association rewards or held reserves, Budget Surplus entries, commission event, route fulfilled evidence and final order transition.
5. Require the allocation insert and fulfillment transition to report affected rows. Conditional statements that silently affect zero rows are covered by the final sentinel.
6. If the V3 feature flag is enabled, build a V3 fulfillment batch plan from preflight evidence and splice its pre-transition, transition and post-transition statements into the same batch.
7. Submit the whole write set through one `db.batch(...)`; SQL failure rejects the transaction.

**Important limitation:** the feature-flag path explicitly refuses fulfillment when V3 is enabled and the order has no `customer_user_id`. This is a material guest-checkout/V3 compatibility constraint. It is not proof of a defect by itself, but it requires an explicit product/policy decision and acceptance tests before enabling V3 for all orders.

## 3. Financial policy is still a hard deployment gate

The source currently imports `calculateFixedCommissionComponents`, whose constants are:
- Commission rate: 250 basis points (2.5%).
- Split version: `commission-split-v2-50-20-20-10`.
- Component weights: project 50, registration tree 20, transaction referral 20, Association 10.

The fulfillment success message also explicitly announces the 50/20/20/10 split. This does not implement the latest owner direction of one 20% total referral pool split across the two paths. The newer direction and the older allocation schema/trigger/settlement contracts remain inconsistent.

**P0 rule:** do not alter the writer constant, allocation schema, referral channel transfer, V3 source pools or settlement logic in isolation. First settle the full 100% schedule and the customer-side qualifying event; then introduce a new immutable policy version for new orders only, preserve historical order snapshots, update D1 guards and replay verification together, and test conservation across all ledgers.

## 4. Current domain ownership map

| Domain | Primary data ownership (observed) | Command participation |
|---|---|---|
| Commerce / Orders | `orders`, `order_events`, order idempotency and immutable economic snapshot | Owns order state machine and order command boundary. |
| Inventory | `products.stock`, restock events, stockout episodes | Owns stock quantities and restock evidence; participates atomically in place/cancel/restock. |
| Commission | `commission_allocations`, component accruals, commission reserves | Owns commission snapshots, conservation and held financial components. |
| Registration referral | referral codes, tree edges, tree rewards and weighting snapshots | Owns ancestry proof and versioned vertical attribution. |
| Horizontal referral / Route | stockout routes, journey sessions/hops/events, route intents and fulfilled evidence | Owns route proof and route-linked merchant attribution. |
| Association | canonical product identity, merchant membership, Association rewards | Owns exact-product eligibility and reward facts. |
| TAHAWY | TAHAWY component accrual, Association TAHAWY, aggregation/hold/claim/reversal books | Owns exact-unit accounting and independent held-source evidence. |
| Budget Surplus | minor-unit and TAHAWY surplus ledgers | Owns only explicit unearned/remainder destinations; not a catch-all for ambiguous allocation. |

The command handler coordinates these bounded contexts; it should not become the owner of their tables or policy definitions.

## 5. Target architecture without breaking atomicity

1. **Order command orchestrator:** authenticate actor, resolve idempotency, assemble preflight results, invoke a command plan, submit one atomic batch, verify affected-row sentinels and return the result.
2. **Inventory command plan:** conditional stock reservation/restoration and restock evidence.
3. **Order state machine:** allowed transitions, event identity and replay semantics.
4. **Economic snapshot validator:** immutable order-price/payer/rate/split snapshots.
5. **Commission allocation planner:** pure integer arithmetic and version selection; no direct D1 writes.
6. **Referral attribution planners:** ancestry and route proof; produce immutable evidence snapshots, not financial writes.
7. **Association eligibility planner:** canonical product identity, exact-spec eligibility and equal-share plan.
8. **TAHAWY planner:** exact-unit split and independent source/hold plan.
9. **Fulfillment batch composer:** combines prepared domain statements in an explicit dependency order while retaining one atomic D1 batch.
10. **Fulfillment replay verifier:** read-only comparison of order, allocation, ledgers, route evidence and TAHAWY evidence.

**Do not** introduce eventual consistency between order fulfillment and commission allocation. If later work requires asynchronous processing, first design a transactional outbox, stable event identity, idempotent consumers, compensating entries and a reconciliation state machine.

## 6. Priority and exit criteria

| Priority | Work | Exit evidence |
|---|---|---|
| P0 | Resolve the current 2.5% allocation-policy mismatch | Approved 100% schedule, defined customer-side qualifying event, new immutable rule version and historical compatibility plan. |
| P0 | Preserve transaction atomicity while extracting domain plans | Same command-level D1 batch and all existing rollback/replay contracts retained. |
| P0 | Test concurrency/idempotency around placement, cancellation and fulfillment | Same-key replay, concurrent stock depletion, simultaneous cancel/fulfill and lost-response replay tests. |
| P0 | Validate V3 guest/customer identity behavior | Explicit decision on guest fulfillment under V3, negative/positive tests, and no unauthorized customer beneficiary. |
| P1 | Extract replay verifier from API module | Read-only verifier contract with corruption/partial-ledger fixtures. |
| P1 | Extract domain planners incrementally | Each planner pure or statement-producing, independently testable, with no duplicate financial writer. |
| P1 | Validate actual D1 behavior | Local Wrangler D1 replay, FK check, effective trigger-body assertions and batch rollback tests. |

## 7. Evidence status

- **SOURCE-OBSERVED:** function boundaries, SQL write order, batch construction, conditional sentinels, idempotency reads, replay checks and current 50/20/20/10 writer constants.
- **NOT EXECUTED:** Bun tests, D1 batch behavior, concurrency tests, local D1 replay, Worker runtime and browser journeys.
- **NOT APPROVED:** any change to commission allocation percentages, customer referral entitlement or V3 guest-checkout behavior.
- **NO MUTATION:** no production code, migration, database, ledger, deployment, Trade or Network source changed in this review.


## 8. V3 customer-side path — separate from horizontal merchant referral

A follow-up source check confirms that the V3 implementation contains a distinct `vertical_customer` subpath:

- `referral-v3-fulfillment-batch-plan.ts` loads role-bound ancestry twice: once for the executing merchant and once for the order customer, using the explicit role `customer`.
- It records both `verticalMerchant` and `verticalCustomer` evidence in the immutable V3 order evidence snapshot.
- `referral-v3-order-evidence.ts` includes the `vertical_customer` subpath, and `referral-v3-settlement-plan.ts` accepts `verticalCustomerRecipients` and can emit `vertical_customer` reward lines.
- The horizontal V3 path is separately merchant-only and sourced from the stockout route journey.

Therefore, the current code does not conflate customer registration ancestry with horizontal stockout referral; it models them as separate subpaths. However, the existence of this code path does not establish that the owner has approved customer-side commission entitlement or its qualifying event. The 10% customer-side pool remains blocked pending explicit policy definition. Do not delete the vertical_customer branch or activate it merely because the horizontal customer path is prohibited; do not pay it merely because the code supports it.


## 9. Status-command replay gap

Source review also found an asymmetry in request-level idempotency:

- `placeOrder` and `restockMerchantProduct` accept client idempotency keys and verify the persisted result on retry.
- Fulfillment has a dedicated already-fulfilled read-only replay verifier.
- Acceptance and cancellation in `updateOrderStatus` accept only `orderId` and target status; they generate a fresh server UUID for the event and do not accept a client operation key. A retry after a committed cancellation/acceptance will encounter a zero-row state transition and return the generic “not updated” result, even though the prior request may have committed.
- `tests/order-fulfillment-idempotency.test.ts` covers duplicate cancellation's database effects (one stock restoration and one event) using direct SQL; it does not establish endpoint-level retry success semantics.

**P1 recommendation:** add a stable command idempotency key for acceptance/cancellation or make the already-in-target-state path verify the exact prior event and return an idempotent success. Preserve merchant ownership and never treat a matching state alone as proof that the current caller's operation committed. Add API-level lost-response/retry tests for both commands.

### 2026-11-18 — Journey/order lifecycle boundary cross-check

- Reviewed the order-creation writer, merchant cancellation writer, fulfillment coordinator, and migration 0136 state-machine triggers together.
- Confirmed the intended atomic sequence in the fulfillment batch: commission allocation; order fulfillment; route fulfilled-evidence insertion bound to the same allocation; session transition to fulfilled; append-only journey event; final fulfillment sentinel. Cancellation similarly requires the cancelled order event and no commission allocation before the journey is cancelled.
- Added local D1 SQL-body assertions for both terminal branches: cancellation is pre-allocation only; fulfillment requires the fulfilled order, allocation, and matching journey/terminal-hop/path-hash evidence. Added cycle-prevention checks for repeated product/merchant nodes and manufacturing-year continuity.
- Harness change commit: 66a1de556299b77c957a3d99e5390d38f4d67f7a.
- This is a static source/harness review only. No runtime test or database execution is claimed.

## 2026-11-21 — Status-command replay gap implementation

The P1 lost-response gap is now addressed without adding a new idempotency table or changing the order schema:

- Acceptance replay requires the order to remain `accepted` and a persisted `accepted` audit event whose `actor_user_id` matches the authenticated merchant.
- Cancellation replay requires the order to remain `cancelled` and a persisted `cancelled` audit event whose `actor_user_id` matches the authenticated merchant.
- The replay path first performs a read-only actor-bound event check; if absent, it attempts the guarded atomic transition. If a concurrent identical batch wins and this batch rolls back, it performs a second read-only actor-bound check. It never repeats inventory restoration, appends another event, or touches commission/reserve state.
- A matching terminal/current state by itself is never sufficient proof.
- Focused mocked-helper tests cover existing same-actor replay, wrong actor, first-attempt success, and a competing identical request that commits while the current batch fails. These tests are not a substitute for hosted D1 concurrency/isolation acceptance.
- Code/test commits: `5cc26e51c811d276c42084b549c9a37cec149cb6`, `9a71e4a44c7d918fd5e9e896b689aae81a735f2d`, `c7f01da19d3d089ff51a3b69c59a71e4717646bf`, `2f20d49d1e65b7523269b1a9e203d3d4bc5edf5e`.
- **Status:** CODED / RUNTIME NOT VERIFIED. No migration or financial writer changed.
