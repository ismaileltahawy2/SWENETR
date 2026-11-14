# Order Cancellation, Refund and Financial Reversal Lifecycle Boundary

Date: 2026-11-14
Classification: static source/migration audit; no operational changes.

## 1. Lifecycle capabilities established by source

### Pre-allocation merchant cancellation
The current `updateOrderStatus` server function accepts only `accepted`, `fulfilled`, or `cancelled`. Cancellation is merchant-only, uses a first-primary D1 session, and is restricted by its update predicate to orders in `pending` or `accepted`.

The cancellation batch atomically:
1. changes the order to cancelled (and cancels commission status when a referral code exists);
2. restores the product quantity only after the order is observed cancelled;
3. inserts the actor-bound cancellation event;
4. inserts a guard event if exact cancellation evidence is not present.

A retry is accepted only after exact primary readback proves the order is cancelled with exactly one cancellation event belonging to the merchant. If readback is unavailable or incomplete, the handler does not restore stock again and returns an unverified outcome.

### Post-allocation cancellation
Migration 0012 blocks changing an order with a commission allocation to cancelled. This is intentional: commission allocation is created as part of fulfillment, so post-allocation cancellation requires a compensating financial workflow rather than rewriting the original sale.

No customer cancellation endpoint, refund endpoint, chargeback/dispute workflow, return-to-stock workflow, or general post-fulfillment reversal writer was established in the inspected commerce API/source tree.

## 2. Financial terminal-state protections

- Migrations 0014/0029 make commission reserve terminal states immutable and block a new `reversed` transition before reviewed reconciliation controls exist.
- Migrations 0051/0053 block commission reserve release and commission allocation/Association payout status transitions until reviewed payout controls exist.
- Migration 0179 blocks status-only `cancelled`/`reversed` transitions and direct insertion into those states for Referral Tree and Transaction Referral reward rows.
- Migration 0180 keeps Referral Tree payout disabled.
- Migration 0157 blocks a new Association TAHAWY reversal unless paired minor-unit and TAHAWY reconciliation controls can be applied together.
- Migration 0079 requires a compensating TAHAWY book reversal before selected source-entitlement status changes. This is a database prerequisite, not proof that a complete application reversal endpoint exists.

These controls deliberately prevent status fields from masquerading as financial movement.

## 3. TAHAWY claim and reversal boundary

The current `recordMyTahawyAggregationChoice` endpoint records a claim only. It accepts source type/ID, route choice and idempotency key; derives beneficiary, amounts, currency and precision from the primary database; requires a fulfilled order and held source; and for Association requires the paired minor-unit reward to be held with matching precision.

The endpoint rejects direct-live-currency choice because the threshold-level decision is not yet modeled. It persists no FX conversion, payout, issuance or cash transfer. It performs exact primary readback and rejects replay if a compensating reversal already exists.

The aggregation status reader recognizes both claim and reversal row kinds, but non-empty books fail closed because trusted currency-definition release lineage is absent. In the inspected API there is no corresponding general application endpoint that creates a compensating reversal row. Therefore do not infer that the schema's reversal representation is an available user workflow.

## 4. Recovery semantics are not refunds

`executeD1BatchWithReadback` and `executeFulfillmentBatchWithRecovery` handle ambiguous database acknowledgements by reading durable evidence on the primary and deciding whether a committed batch can be acknowledged or a separate held-referral settlement is still pending.

They do not reverse a committed sale, restore stock after fulfillment, compensate financial ledgers, or refund a buyer. Recovery of an uncertain write and compensation of a valid committed transaction are separate capabilities.

## 5. Architectural decision and future sequence

Before enabling refunds or post-allocation cancellations, design a single source-scoped compensation contract covering:
- initiating actor, authority, reason, approval and idempotency;
- original order/allocation/commission component and exact source entitlement IDs;
- full currency-definition release identity and precision;
- partial versus full quantities/amounts and cumulative reversal ceiling;
- stock disposition as a separately authorized inventory effect;
- paired minor-unit/TAHAWY projections, Referral Tree/Transaction Referral/Association and Budget Surplus conservation;
- append-only compensation entries, no-replace protection and immutable links to original entries;
- one atomic boundary per aggregate, with explicit orchestration if cross-ledger operations cannot share a D1 transaction;
- exact primary readback and bounded retry/recovery;
- customer/merchant/owner history projections that distinguish cancelled-before-allocation, refunded, reversed, disputed and pending compensation.

Do not add a generic `status='refunded'` or unlock existing reversal triggers as a shortcut. No post-fulfillment reversal should be represented as complete until all source and paired ledger controls reconcile.

## 6. Verification boundary

Inspected `commerce.functions.ts`, `fulfillment-batch-recovery.ts`, `d1-batch-readback.ts`, `tahawy-aggregation-claim-readback.ts`, customer/merchant order query modules and migrations 0012, 0014, 0029, 0051, 0053, 0079, 0117, 0152, 0157, 0179 and 0180.
Static inspection only. No tests run; no runtime/schema/migration/ledger changes; production D1 applied state unknown.
