# SWENETR Commerce Server-Function Contract Inventory — Pass 2
Date: 2026-11-14
Branch: `docs/core-architecture-boundary-map-20261114`
Source snapshot: `07bf0e7a29604ea9aede53ea818e654c3f648894`
Primary source: `src/lib/api/commerce.functions.ts` (blob `fc7a8a732323d9f671675d9fe46a7a33a6377661`)

## Scope and evidence rule

This pass deepens eight high-impact server-function contracts: order placement, order status/fulfillment, stockout route creation, held referral settlement, reporting FX conversion, owner project-share exception, TAHAWY aggregation choice, and AI human approval. It records the validator contract, server-derived authority, write/transaction boundary, externally observable result shapes, and remaining proof obligations. It is a static source inspection, not a runtime or hosted-D1 proof.

The handlers are registered in the same 2,957-line composition module. All eight inspected handlers explicitly use `requireDb().withSession("first-primary")` before protected reads/writes (with the AI approval helper receiving that same DB handle). This is a caller-side invariant, not evidence that every helper independently opens or verifies a primary session.

## 1. `placeOrder`

**Transport/input.** POST. Zod object:
- `productId`: string, min 1.
- `stockoutRouteId`: optional trimmed string, 1–120.
- `customerName`: trimmed string, 2–90.
- `phone`: trimmed string, 7–30.
- `address`: trimmed string, 5–400.
- `quantity`: integer, 1–100.
- `referralCode`: trimmed string, max 80, optional, default `""`.
- `idempotencyKey`: UUID.

**Authority and source facts.** Session is optional for placement: a customer session is linked to the order only when the authenticated actor's role is exactly `customer`; otherwise `customer_user_id` is null. Merchant identity, price, currency, precision, stock, canonical identity and route facts are loaded from D1, never accepted as money/ownership claims from the request. A product must be active, not deleted, merchant-owned, have valid minor-unit precision (integer 0–4), safe positive price and sufficient stock. A supplied route must resolve to the receiving product/merchant and verified canonical identity with a route status of `restock_notified` or `listing_hidden`.

**Write/recovery boundary.** Before any rate limit or inventory mutation, the handler checks the stable idempotency key and accepts replay only when immutable request identity matches and the created event, merchant ownership, precision, and route-snapshot completeness all reconcile. New requests require trusted `cf-connecting-ip`; the order IP limiter is 15 minutes / threshold 20. One D1 batch conditionally decrements stock, inserts the pending order with frozen price/currency/precision/commission-basis snapshots, inserts exactly the creation event, and (for routed orders) inserts route intent plus immutable chain/hop snapshots. A conditional guard insert forces rollback if required route evidence is missing. After an ambiguous batch result, the handler reads back by exact generated order/event IDs, then by stable idempotency key; it never treats an order row alone as success.

**Result contract.** Success: `{ ok:true, orderId, totalMinor, currency, message }`. Failure: `{ ok:false, message }`. Messages distinguish exact replay, request/key conflict, incomplete evidence, unavailable readback, and unconfirmed creation. Placement is pending and explicitly does not collect online payment.

**Important boundary.** Placement is not payment, fulfillment, commission allocation, or referral settlement. Currency-definition release identity is still absent from the persisted order snapshot; the existing precision snapshot is not full registry provenance.

## 2. `updateOrderStatus`

**Transport/input.** POST. `orderId`: string min 1. `status`: enum `accepted | fulfilled | cancelled`.

**Authority.** Requires an authenticated merchant. Every order read/write is constrained by `merchant_id = actor.id`; state transitions are server-enforced, not merely UI-controlled.

**Cancelled path.** Only pending/accepted orders can be cancelled. The handler checks a previously cancelled order against exactly one cancellation event authored by the same merchant. A new cancellation, one-time stock restoration and actor event are in one D1 batch; a sentinel guard makes incomplete conditional writes fail atomically. Ambiguous batch acknowledgement is reconciled on the same first-primary session. The readback helper `isCompleteOrderCancellationReadback` is required for replay success. Migration 0012 blocks cancellation after allocation; no customer cancellation/refund endpoint is established by this handler.

**Accepted path.** Conditional pending→accepted update and actor event are batched with a sentinel guard. A zero-row transition is a failure, not a successful no-op.

**Fulfilled path.** The handler requires the merchant-owned order and derives all financial amounts from its stored order/allocation facts. It calculates the active commission allocation using the current 250bp policy and 50/20/20/10 component split; writes allocation, four component accruals, held reserves/rewards/surplus, order state, route fulfillment evidence and audit evidence in a coordinated D1 batch. It checks component and pool conservation and exact readback, including Association TAHAWY pool equality. The recovery helper `executeFulfillmentBatchWithRecovery` distinguishes `batch`, `recovered`, `unverified`, and `unavailable`; after a committed fulfillment with lost acknowledgement, it retries only the separate held referral-reserve settlement if required.

**Result contract.** Success is `{ok:true}` for acceptance/cancellation. Fulfillment success includes `settlementPending:boolean`, optional `settlement`, and message. A fulfilled order can be successful while referral settlement remains pending/held. Failure is `{ok:false,message}`. This is not payout or live-currency movement.

**Migration/source families.** Order state/snapshot: 0008–0017, 0060–0062. Commission component/version/conservation: 0064–0069, 0101–0104, 0151, 0171. Referral/Association/TAHAWY and route evidence controls are distributed across 0072, 0097–0104, 0118–0123, 0130–0168, 0178–0184. These are checked-in migration references; applied production D1 state is not established.

## 3. `createStockoutReferral`

**Transport/input.** POST. `originalProductId` and `receivingProductId`: trimmed strings, 1–120. `routeChainId`: optional trimmed string, 1–120. `idempotencyKey`: UUID.

**Authority and eligibility.** Requires authenticated merchant. The original listing must belong to that merchant. The handler derives canonical identity verification, exact product specifications/year, stock/status, fulfilled-sale counts, current restock epoch, existing route chain/hop state, and receiving merchant/product from D1. It does not trust a client-provided eligibility flag. The route path is capped at three attempts/hops; each hop is guarded by verified identity and real fulfilled-sale evidence. The existing route is replayable only when original merchant/product/receiver/chain match, expected route status is present, both parties' notifications are recorded, and the final attempt has the required origin-listing hidden state.

**Write/recovery boundary.** The handler writes route/chain/hop/notification evidence and, on the final attempt, hides the origin listing under guarded conditions. It reconciles ambiguous outcomes by idempotency key and exact route/notification/chain readback; incomplete records are not success and no blind duplicate route is created. Restock epoch and entitlement limits are enforced by migration guards and separate entitlement evidence, not by this API's caller input.

**Result contract.** Success: `{ok:true,repeated,routeId,routeChainId,chainSequenceNo,attemptNo,listingHidden,message}`. Failure: `{ok:false,message}`.

**Related evidence.** Migrations 0108–0117, 0120, 0123–0129, 0146–0147, 0173–0175 and 0202 encode route chain, notification, verified identity, real-sale, restock-epoch and three-sale/cap controls. The exact source and migration lineage is documented in the existing stockout dossiers; production migration application remains unverified.

## 4. `settleMyFulfilledReferralReserve` and `referral-settlement-writer`

**Transport/input.** POST. `allocationId`: trimmed string, 1–160. The browser supplies no amount, currency, beneficiary, route, destination or reserve ID.

**Authority.** Requires authenticated merchant role. The writer then proves the allocation belongs to the actor's fulfilled order and loads verified attribution, ancestry, eligible merchant set, order currency/precision and the exact referral reserve from D1.

**Write/recovery boundary.** Writer `src/lib/commerce/referral-settlement-writer.ts` materializes a deterministic settlement identity/key from allocation ID, immutable attribution snapshot, Referral Tree rewards/path contributions, Transaction Referral rewards/route roles, horizontal entitlement evidence, surplus entries, reserve reclassifications and actor audit. Ordered atomic batch phases are header → reserve reclassification → held destinations → path/route evidence → audit → commit. Exact readback validates expected row sets, actor/audit, gross/consumed/pending reserve balances, aggregate referral-share conservation and path/reward equality. Ambiguous writes are not blindly rebuilt; only confirmed absence on primary permits bounded retry.

**Result contract.** Writer union:
- `{ok:true,repeated,settlementId,treeRewardCount,transactionRewardCount,surplusEntryCount}`
- `{ok:false,reason: unauthenticated | forbidden | source_not_eligible | invalid_attribution | settlement_conflict | settlement_unverified}`

**Hard boundary.** This converts held reserve into held destination records only. Reserve is not paid/released; no beneficiary payout, live-currency transfer or TAHAWY claim is performed. The order may remain fulfilled while settlement is pending.

## 5. `createOrderReportingConversion`

**Transport/input.** POST. `orderId` and `rateSnapshotId`: trimmed strings, 1–120.

**Authority and arithmetic.** Requires merchant role and an owned fulfilled order. Source amount, currency and source precision come from the stored order; rate and currency pair come from the stored exchange-rate snapshot. Target precision comes from the currency-minor-unit registry helper. Rate scale must equal 100,000,000, rate must be positive, source amount must be a nonnegative safe SQLite integer, and target minor units are calculated with integer arithmetic.

**Write/replay boundary.** Calls `persistCurrencyConversion` with fixed `purpose:"reporting"`, `referenceType:"order"`, `roundingRule:"half_up"`, and `conversionRuleVersion:"fx-minor-units-v1"`. Writer validates immutable payload/idempotency and reads back an existing row after conflict. Its public API is reporting/comparison only and runtime-rejects settlement; migration 0052 independently blocks settlement-purpose inserts.

**Result contract.** Success: `{ok:true,outcome,conversionId,targetAmountMinor,targetCurrency}`. Failure: `{ok:false,message}`. This is valuation/reporting evidence, not money movement, commission settlement or a change to the order's currency.

## 6. `updateOwnerProjectShareException`

**Transport/input.** POST:
- `enabled`: boolean.
- `idempotencyKey`: UUID.
- `reason`: trimmed string, 10–500.
- `confirmationPhrase`: literal `"تأكيد استثناء حصة المشروع"`.

**Authority.** Requires authenticated actor whose ID passes `canReadBudgetSurplus(actor.id, SWENETR_OWNER_USER_ID)`; missing/mismatched owner binding fails closed. This is separate from admin reviewer identity.

**Write/recovery boundary.** Reads idempotency event first; exact same actor/desired state/reason replays, conflicting payload rejects. Rate limit is 10 attempts per actor in the current 15-minute helper window. Reads versioned policy setting, performs compare-and-set update and append-only audit event in one D1 batch, with a sentinel insert forcing rollback if exact state+event do not exist. On exception it attempts exact idempotency readback; final state/version are read back before success.

**Result contract.** Success: `{ok:true,replayed,changed,enabled,version}`. Failure codes observed: `forbidden | idempotency_conflict | rate_limited | unavailable | conflict | verification_failed`, each with a message. This changes owner policy metadata and audit evidence; it does not itself settle or distribute funds.

## 7. `recordMyTahawyAggregationChoice`

**Transport/input.** POST:
- `sourceEntitlementType`: enum `association_reward_tahawy | referral_tree_reward`.
- `sourceEntitlementId`: trimmed string, 1–120.
- `routeChoice`: enum `swenetr_threshold | direct_live_currency`.
- `idempotencyKey`: trimmed string, 8–180, ASCII allowlist `[A-Za-z0-9:_-]+`.

**Authority and source validation.** Requires authenticated account. Source row is loaded by ID and must belong to actor, be held, reference a fulfilled order, contain a positive integer-string TAHAWY amount, nonnegative integer-string minor amount, uppercase three-letter currency and valid source precision 0–4. Association source additionally requires the paired minor-unit Association reward to be held with identical precision. Existing idempotency replay also verifies exact persisted source snapshot and rejects claims that have a compensating reversal.

**Write/result boundary.** `direct_live_currency` is explicitly rejected before any write. Only `swenetr_threshold` is recorded as an immutable `tahawy_aggregation_book_entries` claim/choice snapshot with source amount/currency/precision and policy version. Success includes `{ok:true,repeated,entryId,routeChoice,amountTahawy,sourceCurrency,sourceMinorDigits,issuanceEnabled:false,liveCurrencySettlementEnabled:false}`; failure is `{ok:false,message}`. It does not mint, release, pay, convert or transfer value.

## 8. `approveAiTask`

**Transport/input.** POST:
- `taskId`: UUID.
- `approvalId`, `resourceType`, `resourceId`, `policyVersion`: trimmed strings, each 1–160.
- `expiresAt`: ISO datetime with explicit offset.

**Authority and scope.** Requires authenticated actor ID exactly equal to configured `SWENETR_ADMIN_USER_ID`; missing configuration fails closed. Loads the persisted task envelope and validates it against strict `aiTaskEnvelopeSchema`. The task must reference the same approval ID and policy version, have exactly one resource matching the request, and have a requester principal different from the approver. The persisted action manifest must match tenant, requester, resource type/ID and policy version. Approval expiry must be after server-derived approval time and no later than task expiry.

**Write/result boundary.** Calls `recordTaskHumanApproval` with server-derived approver ID/time and manifest digest. That helper requires persisted task state `awaiting_approval`, validates the exact task/approval evidence and task-bound manifest, then writes immutable human approval evidence with one-time consumption/lifecycle guards. It records human approval evidence only; it does not execute a commerce command or grant a capability by itself.

**Result contract.** Success: `{ok:true,approvalId,taskId}`. Failure reasons observed: `not_authorized | task_not_found | invalid_task | approval_scope_mismatch | action_manifest_missing | invalid_approval_window`, or helper reasons `invalid_task_or_approval | approver_identity_mismatch | approval_preflight_rejected | task_not_awaiting_approval | action_manifest_missing | approval_already_recorded`.

**Related source/schema.** `src/lib/ai/task-contract.ts` uses strict schemas for principal/resource/task; execution tasks require stable idempotency and approval references, resource scope is unique and tenant-bound, and expiry must follow creation. Migrations 0185–0194, 0199, 0203 and 0205 establish approval consumption, task state/result/plan ledgers and lifecycle constraints. Approval evidence is not proof of an executable registered command.

## Cross-contract findings and open proof

1. **Same-session continuity is a critical invariant.** The handlers explicitly acquire first-primary and pass that handle to helpers. Extraction must preserve handle identity; no helper may silently reacquire raw D1 or a different session.
2. **Command boundaries are not service boundaries.** Fulfillment, route creation and owner-policy update coordinate multiple ledgers in one server entrypoint. The existing helper seams are real code seams, but extraction requires transport and caller proof.
3. **Success is evidence-dependent.** The order, route, fulfillment, referral settlement and owner-policy paths require exact readback/sentinel checks. A simple HTTP success or row existence is not equivalent to a committed complete aggregate.
4. **Held is not paid.** Fulfillment and referral settlement create held allocations/destinations; TAHAWY choice records an intent/evidence row; FX conversion is reporting-only; AI approval records evidence. None of these establishes payout or live-currency settlement.
5. **Historical money context remains incomplete.** Currency precision is snapshotted in relevant source rows, but immutable `currency_definition_release_id` is not yet present end-to-end. No current report should infer a release identity from currency code + digits.
6. **No test execution is claimed.** Source tests and migrations were inspected as references only. No local test, build, migration application, hosted D1 validation or deployment was performed in this pass.

### Remaining work before adapter extraction

- Capture full helper closure for each handler, including every imported query/writer, SQL write target, trigger side effect, transaction boundary, replay branch and failure mode.
- Extract complete response DTO schemas and transport serialization/error semantics; the return unions above are source-observed handler shapes, not generated OpenAPI contracts.
- Complete repository-wide caller/test closure, including aliases, wrappers, re-exports and generated references.
- Build request-context and per-command contract tests on the canonical branch head; verify same-session continuity and exact primary readback.
- Resolve TanStack Start server-function ID/build/route regeneration behavior for every export.
- Verify production D1 applied migration state separately; checked-in migration presence is not deployment evidence.

No runtime source, database schema, migration, financial policy, ledger, payout, public deployment or merge was changed or authorized by this document.
