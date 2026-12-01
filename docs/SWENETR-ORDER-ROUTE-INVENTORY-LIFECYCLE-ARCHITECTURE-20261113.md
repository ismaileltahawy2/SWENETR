# SWENETR — Order, Route & Inventory Lifecycle Architecture

**Document ID:** SWN-ARCH-CORE-003  
**Version:** 0.1.0  
**Date:** 2026-11-13  
**Status:** Lifecycle architecture proposal / owner review required before contract freeze  
**Parent:** SWN-ARCH-CORE-001 and SWN-ARCH-CORE-002

## 1. Purpose

The order is the anchor of the SWENETR commerce transaction. Inventory reservation, route selection, customer consent, fulfillment, attribution, commission, ledger entries, cancellation and audit evidence must be linked to the same stable order identity without collapsing their independent lifecycles.

This document separates three state machines:
1. Order lifecycle — customer/seller commitment and fulfillment state.
2. Route lifecycle — which seller/supplier is currently allowed to execute the order and what happened to every attempt.
3. Inventory reservation lifecycle — how stock is held, consumed or restored.

A state transition in one machine does not silently imply a transition in another. For example, an order becoming fulfilled does not itself authorize payout; a route being created does not itself prove a sale; a cancellation does not permit duplicate stock restoration.

## 2. Source-confirmed current behavior

### 2.1 Order state machine

Migration 0010 currently enforces:

| From | To | Current result |
|---|---|---|
| pending | accepted | Allowed |
| pending | cancelled | Allowed |
| accepted | fulfilled | Allowed |
| accepted | cancelled | Allowed |
| fulfilled | any different state | Rejected — terminal |
| cancelled | any different state | Rejected — terminal |

Same-state updates are permitted for unrelated fields. The order snapshot integrity migrations separately protect commercial fields and the arithmetic relation between quantity, unit price and total. The current schema therefore has a deliberately small lifecycle; it does not prove that returns, refunds, disputes or chargebacks have been modeled.

### 2.2 Stockout route evidence

Migration 0108 establishes an immutable stockout referral route record with:
- Original and receiving product/merchant identities.
- A canonical product identity and manufacturing year.
- At least three confirmed fulfilled sales and verified product identity.
- Original product stock exactly zero at route time.
- A maximum of three attempts per original product.
- A unique idempotency key.
- Route status created, restock_notified, or listing_hidden.
- Database guards for active products, correct owners, zero source stock, positive receiving stock and exact canonical product identity.
- Append-only route records and guarded forward status transitions.

This is a durable route-referral record, not by itself a complete order lifecycle or financial entitlement.

### 2.3 Order placement replay evidence

The current idempotency helper requires the original request identity to match and requires a committed order to have:
- A merchant identity.
- Valid stored currency minor digits.
- Exactly one created-order event.
- A complete route snapshot when the order was placed through a stockout route.
- No unexpected route snapshot when no stockout route was requested.

The stored order row alone is not sufficient proof of a complete successful placement. Same idempotency key with a different canonical request is not a replay.

### 2.4 Source evidence

- migrations/0009_order_snapshot_integrity.sql
- migrations/0010_order_state_machine.sql
- migrations/0062_order_snapshot_immutable.sql
- migrations/0108_stockout_referral_routes.sql
- src/lib/commerce/order-placement-idempotency.ts
- src/lib/commerce/canonical-product-identity.ts
- src/lib/commerce/stockout-referral-eligibility.ts
- src/lib/api/commerce.functions.ts

These references establish source-level constraints. They do not establish production D1 behavior or full authenticated end-to-end acceptance.

## 3. Target transaction sequence

1. **Resolve actor and authority.** Derive the authenticated identity and scoped role on the server. Verify the seller/listing ownership and customer action scope.
2. **Resolve the offer.** Load the product listing, canonical specification, seller, current inventory/availability, price and currency provenance from their owning contexts.
3. **Validate the request.** Validate quantity, delivery region, selected offer, required consent and the idempotency key. Bind the key to a canonical request payload.
4. **Reserve and place atomically.** Conditional stock reservation and order creation must succeed together, or neither is considered committed. Persist the immutable commercial snapshot and one created event.
5. **Pin the route.** Record the root offer and, if applicable, the complete route-chain snapshot. One active execution path is allowed at a time.
6. **Accept and fulfill.** The executing seller accepts, then records fulfillment through an authorized command with the required evidence.
7. **Handle failure safely.** A documented failure may permit a route alternative. Preserve the old attempt, check exact product eligibility and receiving stock, and obtain customer consent if price/specification/delivery promise materially changes.
8. **Close inventory effects.** Fulfillment consumes the reservation. Cancellation releases/restores it once. A retry reads back the authoritative outcome and cannot duplicate the effect.
9. **Emit eligible commerce facts.** Commission and attribution contexts consume verified order/route facts under their own eligibility contracts. They do not mutate the order snapshot.
10. **Project and audit.** Customer, merchant and owner read models display only authorized facts. Sensitive state changes produce correlation-linked audit evidence.

## 4. Order lifecycle contract

The current four states remain the source-confirmed baseline. Do not add new order enum values merely to represent returns, disputes or payment states.

| State | Meaning | Allowed next state | Required evidence |
|---|---|---|---|
| pending | Order placed; seller decision pending | accepted, cancelled | Order snapshot, stock reservation/claim, created event, route snapshot if routed |
| accepted | Seller accepted the order | fulfilled, cancelled | Authorized seller acceptance event |
| fulfilled | Seller reports fulfillment under the current lifecycle | None — terminal | Authorized fulfillment event; stronger proof-of-delivery model remains a target gap |
| cancelled | Order cancelled under an allowed transition | None — terminal | Authorized cancellation reason and one-time inventory release/readback |

**Important separation:** Return, refund, dispute, chargeback and delivery failure should be modeled as linked case/compensation aggregates with their own states and evidence. They must not reopen a fulfilled/cancelled order or rewrite its original snapshot. Exact policies remain unresolved.

### Transition command gates

Every transition must validate:
- Authenticated actor and server-derived role.
- Order ownership/scope and current state.
- Expected order version or equivalent concurrency precondition.
- Transition-specific evidence and reason.
- Idempotency/replay behavior.
- Inventory side effect and readback where applicable.
- Audit correlation and immutable event creation.

The exact customer-versus-merchant cancellation rights, fulfillment proof requirements and delegated business staff permissions must be frozen in the authorization matrix before implementation changes.

## 5. Route lifecycle contract

A route is a separate aggregate linked to one order. The order keeps its original commercial snapshot; the route records which eligible seller/supplier is executing it.

### Route invariants

- Exactly one active execution route per order at a time.
- Every route attempt has a stable ID, parent/previous-hop relationship, sequence, actor, source/receiver, reason, timestamp and idempotency evidence.
- Route history is append-only. A failed, declined or exhausted attempt is not erased.
- Route alternatives must match the trusted canonical product identity and required specification set; fuzzy similarity is not sufficient.
- The referring merchant and receiving merchant must satisfy the currently approved eligibility rules.
- Maximum three stockout reroutes per original product under the current rule; the terminal listing-hidden behavior and restock notification remain explicit.
- The final executing merchant is not treated as its own referrer.
- The route does not grant a financial entitlement by itself; attribution and commission eligibility are resolved separately.
- Material change in price, specification or delivery promise requires the applicable customer consent before the alternative offer becomes active.

### Distinct route states

The existing stockout referral row uses created, restock_notified and listing_hidden. Those are notification/listing states, not a complete execution state machine.

The target route execution model should distinguish at least:
- proposed — candidate route found, not yet authorized to execute;
- awaiting_customer_consent — required when the offer materially changes;
- active — this hop is the sole current execution path;
- accepted — receiving seller accepted the routed order;
- failed — seller declined, stock became unavailable, or SLA/failure condition was met;
- fulfilled — this route completed the order;
- cancelled — route ended through an authorized cancellation;
- superseded — a new route became active while preserving this attempt.

This target vocabulary is proposed. Do not map it directly onto the current stockout route status column or migrate existing statuses without a separately reviewed compatibility contract.

## 6. Inventory reservation lifecycle

The current implementation uses stock claims/restoration paths, but the target architecture should model a reservation independently from the listing's stock field.

| Reservation state | Meaning | Allowed next state |
|---|---|---|
| reserved | Units are held for one order/route attempt | consumed, released, expired |
| consumed | Units are committed to completed fulfillment | Terminal |
| released | Held units returned to availability | Terminal |
| expired | Reservation window ended under an approved expiry policy | Terminal |

Required invariants:
- Reservation quantity is positive and cannot exceed available stock.
- Reserve and order placement are atomic under one transaction boundary.
- The same order/attempt cannot reserve twice on retry.
- Release is idempotent and bounded by the exact reservation.
- Fulfillment consumes only a reservation that is still valid and belongs to the executing route.
- Route replacement must release or transfer the previous reservation under one explicit atomic protocol before the next route can reserve.
- No negative stock, duplicate release, duplicate consumption or stock creation on ambiguous acknowledgements.
- Inventory position must eventually be seller/location/channel scoped; exact first-stage granularity remains an owner decision.

## 7. Cross-context events and side effects

| Fact | Producer | Consumers | Must not imply |
|---|---|---|---|
| OrderPlaced | Order Management | Inventory, Route, Read Models, Assurance | Commission eligibility or payout |
| InventoryReserved | Inventory | Order, Route, Assurance | Seller acceptance |
| RouteHopActivated | Route & Fulfillment | Order, Inventory, Attribution, Read Models | New order or customer consent |
| CustomerConsentRecorded | Demand/Consent | Route, Order, Assurance | Consent to unrelated future changes |
| OrderAccepted | Order Management | Inventory, Route, Read Models | Fulfillment |
| OrderFulfilled | Order Management / Fulfillment evidence | Attribution, Commission, Ledger eligibility checks, Read Models | Automatic reward payment |
| OrderCancelled | Order Management | Inventory release, Route closure, Read Models, Assurance | Duplicate stock restoration |
| InventoryReleased | Inventory | Order, Route, Read Models | Order reopening |
| RouteHopFailed | Route & Fulfillment | Matching, Inventory, Attribution, Read Models | Automatic permission to change customer offer |
| CommissionAllocated | Attribution & Commission | Ledger/Reserve, Read Models, Assurance | Settlement or payout |

Event payloads must carry stable aggregate IDs, event ID, schema version, occurred-at time, actor/source, correlation ID and causation ID. Amount-bearing facts also carry the immutable monetary context required by the source family. This is a proposed contract; exact payload schemas are not yet frozen.

## 8. Failure and recovery cases

- **Duplicate placement request:** compare the canonical request payload and read back the order, created event, reservation and route snapshot. Exact replay returns the existing committed result; mismatched payload is a conflict.
- **Stock race:** one conditional reservation wins; all competing attempts fail cleanly without partial order creation.
- **Batch acknowledgement ambiguity:** query authoritative records before reporting success; never blindly repeat a non-idempotent write.
- **Seller decline/stockout:** retain the attempt, evaluate exact eligible alternatives, enforce route limit and consent, then activate only one next route.
- **Customer rejects changed offer:** terminate the proposed alternative without rewriting the original order.
- **Cancellation race with fulfillment:** serialize competing transitions; exactly one terminal path wins and inventory effects follow that committed path.
- **Repeated cancellation:** return the exact prior result; do not restore stock a second time.
- **Route exhaustion:** mark the listing/route according to approved terminal rule, notify relevant parties, and leave the order outcome explicit for customer resolution.
- **Fulfillment reported without required evidence:** fail closed; do not emit downstream financial eligibility facts.

## 9. Open decisions before contract freeze

1. Which actors may cancel pending and accepted orders, and under what timing/consent rules?
2. What constitutes sufficient fulfillment proof by product/service category?
3. What are the precise SLA, timeout and seller-decline rules that permit route replacement?
4. How is a materially changed offer represented as a new consented offer/version while preserving the original order snapshot?
5. How does reservation transfer work across seller/location inventory positions?
6. What are the return/refund/dispute/chargeback and compensation case states?
7. Does route exhaustion cancel the order, leave it awaiting customer choice, or create a support case? This must be owner-decided.
8. Which notification delivery guarantees and retry/dead-letter policies apply?
9. How are supplier/factory direct-fulfillment and non-deliverable categories represented in the same route abstraction?

## 10. Acceptance criteria for future implementation

- State-transition tests prove every allowed and forbidden order transition.
- Route tests prove one active route, immutable hops, exact product identity, max attempts and customer-consent gating.
- Inventory tests prove atomic reservation, final-stock race behavior, one-time release/consume, route-transfer safety and rollback.
- Idempotency tests prove exact replay, mismatched-payload conflict and authoritative readback.
- Security tests prove actor/role/tenant scope on every command.
- Integration tests prove order, route, inventory and event facts reconcile under failure injection.
- Financial tests prove order/route facts do not create entitlement or payout without the separate attribution/allocation/ledger gates.

**No schema migration, runtime behavior change, financial write, payout, production release, deployment, or public publication is authorized by this architecture proposal.**
