# SWENETR — Order, Route and Fulfillment State Machine

**Document ID:** SWN-ARCH-LIFECYCLE-001  
**Version:** 0.1.0  
**Date:** 2026-11-13  
**Status:** Target design proposal; owner review required before implementation  
**Parent:** `SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md`  
**Related:** `SWENETR-CORE-AGGREGATE-CATALOG-20261113.md`

## 1. Purpose and safety boundary

This document defines the lifecycle boundaries for one commerce transaction and its fulfillment route. It separates the customer order, route selection, route attempts, inventory reservation, fulfillment evidence, and downstream attribution/finance.

It is a design artifact only. It does not authorize changing order status behavior, stock reservation or decrement logic, customer consent, reroute limits, commissions, ledgers, or any production data. Current source behavior remains unchanged until a separate implementation plan is approved.

## 2. Non-negotiable invariants

1. An order has one stable `orderId` and immutable commercial snapshot after placement.
2. At most one route is active for an order at any instant.
3. Route history is append-only. A replacement route never erases a prior route or its failure evidence.
4. A route change cannot silently change the product specification, quantity, price, currency, delivery promise, or seller-facing customer commitment. A material change requires the applicable customer consent before activation.
5. Stock availability and reservation are authoritative in Inventory & Availability, not inferred from a listing or a route candidate.
6. An accepted fulfillment proof is a commerce fact; it is not by itself a commission entitlement or payout authorization.
7. Attribution and financial allocation consume immutable order, route, and fulfillment evidence. They cannot mutate the order or route.
8. A notification, retry, AI proposal, webhook, or read-model projection is not a state transition unless the owning context commits the corresponding command.
9. Every externally retried state-changing command uses an idempotency boundary and verifies the persisted result.
10. A terminal order or route cannot be reopened by editing history. A correction uses a new linked case/record and explicit policy.

## 3. Context ownership

| Concern | Authoritative owner | Evidence emitted |
|---|---|---|
| Order placement and commercial snapshot | Order Management | OrderPlaced, OrderAccepted, OrderCancelled |
| Stock position and reservation | Inventory & Availability | StockReserved, ReservationReleased, StockConsumed, ReservationExpired |
| Candidate selection and active route | Route & Fulfillment | RouteActivated, RouteSuperseded, RouteBlocked |
| Individual seller/fulfillment attempt | Route & Fulfillment | RouteAttemptStarted, RouteAttemptFailed, RouteAttemptCompleted |
| Delivery/fulfillment proof | Route & Fulfillment | FulfillmentEvidenceAccepted |
| Customer consent | Order Management | CustomerConsentRecorded |
| Attribution eligibility | Attribution & Commission | AttributionEvidenceAccepted |
| Financial allocation and posting | Financial Ledger & Settlement / Attribution & Commission | AllocationCreated, LedgerPostingCreated |

Event names are proposed contract vocabulary, not claims that these events exist in the current source.

## 4. Order lifecycle

### 4.1 Current source baseline

The master plan records an existing merchant-facing flow with the statuses `pending`, `accepted`, `fulfilled`, and `cancelled`, and a merchant dashboard that can advance a pending order to accepted and then fulfilled or cancelled. This is a source-era implementation description, not a complete target state machine. Exact transition guards and all current write paths must be audited before any refactor.

### 4.2 Target lifecycle proposal

| State | Meaning | Permitted next state (proposal) | Required evidence |
|---|---|---|---|
| `pending` | Order was created and its immutable snapshot persisted; acceptance is outstanding | `accepted`, `cancelled` | Placement idempotency record, stock reservation outcome, customer/order snapshot |
| `accepted` | Responsible seller accepted the current commercial commitment | `fulfillment_in_progress`, `cancellation_pending` | Seller identity, accepted order version, active route reference |
| `fulfillment_in_progress` | Active route is executing fulfillment | `fulfilled`, `exception`, `cancellation_pending` | Route attempt, reservation/consumption evidence, fulfillment milestones |
| `exception` | Fulfillment cannot safely continue under current route/commitment | `fulfillment_in_progress`, `cancellation_pending` | Exception code, failed attempt, next-route proposal or cancellation decision |
| `cancellation_pending` | Cancellation request awaits required checks/consent/release operations | `cancelled`, prior executable state only if cancellation is rejected with evidence | Requester, reason, order version, stock/route/financial impact checks |
| `fulfilled` | Required fulfillment proof accepted and order completion committed | terminal | Fulfillment proof, final route/attempt, accepted order version |
| `cancelled` | Order cancellation committed and required reservation disposition evidenced | terminal | Cancellation actor/reason, released or otherwise dispositioned reservation, linked route closure |

The target adds explicit operational states that are not asserted to exist today. The transition from `exception` back to `fulfillment_in_progress` requires a newly activated route or an explicitly resumed valid attempt; it must not silently resume a failed attempt.

### 4.3 Order transition guards

- Placement creates the order snapshot once and establishes the initial inventory reservation as one atomic or recoverably verified operation. If either side cannot be proven, the API must not report a completed placement.
- Acceptance is permitted only for the seller authorized by the current active route and the current order version.
- Fulfillment completion requires evidence meeting the configured fulfillment policy; a status field alone is insufficient.
- Cancellation checks active route, reservation, fulfillment progress, customer rights, and any downstream financial impact. It records the disposition of each affected resource.
- No state transition is authorized solely because an AI agent, notification consumer, external provider webhook, or client supplied a desired status.

## 5. Route lifecycle

### 5.1 Route states (target proposal)

| State | Meaning | Terminal? |
|---|---|---|
| `proposed` | Candidate route is being evaluated; it has no execution authority | No |
| `active` | The sole route currently authorized to execute for this order | No |
| `blocked` | Preconditions failed; route cannot be activated or continue | Yes for this route version |
| `failed` | An active attempt failed with recorded evidence | Yes for this route version |
| `superseded` | A later route replaced this route after the required checks | Yes |
| `completed` | Route fulfilled the order and its proof was accepted | Yes |
| `cancelled` | Route was explicitly closed due to order cancellation or policy | Yes |

A route proposal is not an active route. The database invariant must prevent two active routes for the same order, including under concurrent requests.

### 5.2 Route activation protocol (proposal)

1. Load the current order and expected version.
2. Confirm the candidate seller/provider is eligible for the order and jurisdiction.
3. Verify the exact canonical product/specification and current inventory availability.
4. Obtain a valid reservation from the inventory owner; do not treat displayed stock as a reservation.
5. Compare the candidate commercial commitment with the immutable order snapshot.
6. If any material term changes, obtain customer consent and persist the consent evidence before activation.
7. In one owning-context transaction or a recoverable idempotent protocol, supersede the previous active route and activate exactly one new route.
8. Persist a new append-only route attempt and correlation evidence.
9. Read back the active route and reservation state before reporting success.
10. Notify affected parties only after the committed state is known.

If any required precondition fails, the candidate remains non-active and the prior route remains historically intact. If the prior route is already irrecoverably failed, the order enters the exception path rather than pretending that a route is active.

## 6. Stockout and merchant-to-merchant rerouting

The current project policy distinguishes horizontal merchant transaction referral from registration-code ancestry. Customer horizontal referrals do not exist. Rerouting is transaction-route evidence, not a referral-code operation.

The currently recorded policy constraints to preserve in a future implementation are:

- A merchant may refer a transaction to another eligible merchant when it cannot fulfill.
- The receiving merchant must satisfy the applicable prior-sales eligibility threshold for the exact product.
- A merchant's horizontal entitlement limit is three per product until restock; restock can restore eligibility under the approved rule.
- A route may be rerouted at most three times. Each reroute requires the corresponding restock/availability notification behavior.
- After the third reroute, the originating listing is removed from the relevant merchant board and the required notification is sent.
- The executing merchant is excluded from the prior-contributor referral split; customer accounts do not receive horizontal merchant-route commission.

These constraints are policy inputs, not instructions to implement a new stock or commission writer in this slice. Their precise source-of-truth records, race conditions, and interaction with the route state machine must be mapped before code changes.

## 7. Route attempt record

Every attempt should be append-only and include:

- `routeAttemptId`, `orderId`, `routeId`, sequence number and expected order/route version;
- candidate seller/provider and source route reference;
- initiating actor and authority (human, system, or approved agent);
- reason code and structured evidence reference;
- exact product/specification identity and reservation reference;
- commercial commitment hash or immutable snapshot reference;
- started/ended timestamps and terminal outcome;
- idempotency key and correlation ID;
- customer consent reference when material terms changed.

Free-text explanation may supplement but cannot replace reason codes or evidence references.

## 8. Cross-context transaction and failure handling

- Order Management owns the order lifecycle; Inventory owns reservations; Route & Fulfillment owns routes and attempts.
- A single D1 batch may provide atomicity only for records governed by a deliberately shared transaction boundary. It must not become a license for arbitrary cross-context writes.
- If a workflow spans independently owned contexts, use an explicit idempotent command protocol with persisted intent, deterministic recovery, and readback. Do not report success while an intermediate state is ambiguous.
- Retries reuse the original idempotency identity. A new attempt/route receives a new identity and links to the prior evidence.
- Timeout is not proof of failure. Recovery first inspects persisted state and must not repeat a non-idempotent external action.
- External webhooks are authenticated, deduplicated, correlated, and validated against current order/route versions before they can trigger a command.

## 9. Downstream boundaries

- Attribution consumes the committed order snapshot, accepted route-attempt history, and fulfillment evidence. It does not determine whether fulfillment occurred.
- Commission allocation consumes the approved policy version and eligible attribution evidence. It does not authorize payout.
- Ledger and reserve contexts record financial consequences as append-only facts. They do not control route selection.
- Customer, merchant, supplier, and owner screens are projections of committed state. UI controls cannot bypass the command owner.
- AI may classify a stockout, rank candidate routes, prepare a proposal, or explain a failure. It cannot activate a route, change an order, reserve stock, grant attribution, or move money unless a separately authorized capability and approval contract explicitly permits that exact command. Current agent registry remains read/prepare-only.

## 10. Unresolved owner decisions

1. Whether initial order placement supports one seller only (recommended initial constraint) or a multi-seller basket decomposed into linked orders.
2. Which party may request cancellation at each lifecycle point and what customer-consent rules apply after acceptance or dispatch.
3. The exact fulfillment proof required for delivery, pickup, digital/service fulfillment, and partial fulfillment.
4. Whether partial fulfillment is allowed; if so, line-level completion and cancellation semantics.
5. The policy for seller rejection, timeout, unreachable seller, reservation expiry, customer unavailability, and delivery failure.
6. Whether the customer may reject a materially changed alternative route, and whether that ends the order or returns it to route selection.
7. Whether returns/disputes are separate aggregates linked to a fulfilled order or additional order lifecycle states.
8. Which route/fulfillment transitions require independent assurance or owner approval by risk tier.

Do not resolve these by silently expanding current statuses or code paths.

## 11. Next implementation sequence (not yet authorized)

1. Audit all current order status writers, stock decrement/reservation logic, stockout route transitions, and route readbacks.
2. Reconcile actual database constraints and migration history with the proposed state model.
3. Resolve §10 decisions and freeze the state transition table.
4. Write pure transition-contract tests with no database writes.
5. Implement one narrow owner-context command at a time, preserving existing behavior until migration compatibility is demonstrated.
6. Add concurrency/idempotency tests and exact readback tests before changing any user-facing journey.

**No order lifecycle, stock reservation, route, fulfillment, commission, ledger, migration, or production behavior is changed or authorized by this document.**
