# SWENETR — Role Journeys and Synchronized UI Surface Architecture

**Artifact:** CORE-09  
**Date:** 2026-11-13  
**Status:** DRAFT — target journey and UI contract; not a production UX specification  
**Depends on:** CORE-01 through CORE-08.

## 1. Objective

Translate the core domain architecture into coherent actor journeys and UI surfaces. Screens are projections of domain capabilities, not independent sources of business rules. Every consequential UI action must map to an authorized command; every display must map to a scoped query/read model; asynchronous status must be driven by committed events or reconciled task state.

The experience should preserve the user's ability to trade and shop while AI handles bounded assistance behind explicit authority and approval boundaries.

## 2. Evidence and design status

The project master plan records an Arabic-first branded web experience, responsive black/obsidian and muted-gold visual system, product catalogue UI, account registration/login, customer/merchant/supplier roles, and D1-backed users, sessions, products, orders and order events. It also records a shipped first-release surface, not a complete implementation of the future role model.

The target journeys below are architecture proposals. They do not claim that all screens, routes, APIs, roles, approvals, or agents already exist. Each journey must be reconciled against actual routes, handlers, components, migrations and tests before implementation.

## 3. Shared experience principles

- One person identity may participate in multiple business entities through explicit memberships; the UI must never infer membership from a display role.
- Navigation and available actions derive from server-authorized capabilities, not client-stored role flags.
- Customer shopping, merchant operations and supplier participation remain distinct workspaces with shared identity and consistent interaction patterns.
- AI assistance is contextual and optional; users can inspect the source facts and complete core commerce tasks without AI.
- Show price, commission and currency separately according to approved policy; never silently merge commission into merchant display price.
- Preserve historical order snapshots and explain when current product information differs from the purchased snapshot.
- Show transaction route history and stock status without exposing another merchant's confidential information.
- Use explicit loading, empty, denied, approval-pending, stale, partial, retryable, failed and outcome-unknown states.
- Financial and owner-protected surfaces require stronger authentication and clear separation between read-only insight and executable action.
- Arabic and English are first-class layouts; support RTL/LTR, accessible typography, responsive mobile/desktop and reduced motion.
- Visual identity target: black/obsidian and restrained gold; no generic AI gallery/feed as a substitute for product workflows.

## 4. Actor and workspace map

| Actor / context | Primary workspace | Main outcomes | Authority boundary |
|---|---|---|---|
| Visitor | Public discovery | Browse public offers, understand platform | No private account or merchant data |
| Customer | Shopping and orders | Discover, compare, purchase, track, request support | Own account and own transaction scope |
| Merchant owner | Merchant workspace | Manage business, offers, stock, orders and team | Own business membership and assigned capabilities |
| Merchant staff | Delegated operations | Perform assigned catalog, inventory or order tasks | Explicit membership, resource scope and capability |
| Supplier | Supply workspace | Publish supply offers and respond to merchant demand | Supplier-owned offers and authorized relationships |
| Business owner/manager | Business administration | Manage membership, verification and business settings | Business-scoped authority, not platform-owner authority |
| Logistics participant | Fulfillment workspace | Accept and update assigned fulfillment tasks | Assigned shipment/order subset |
| Platform support | Support console | Resolve permitted user cases and disputes | Case-scoped, audited, no implicit financial authority |
| Platform owner | Protected governance | Review system health, policy proposals, risk and financial oversight | Explicit owner authentication and protected approval |
| AI agent | Embedded assistant/task console | Explain, draft, classify and propose bounded actions | Task-scoped capabilities only; no self-granted authority |

The current shipped account-role enum must not be silently expanded to this target actor model. Person, business entity, membership, service principal and agent principal remain distinct concepts.

## 5. Canonical journey map

### J01 — Visitor discovers an offer and becomes a customer
1. Public discovery query returns only publishable offer projections.
2. Offer detail shows merchant price, currency and any buyer commission disclosure separately.
3. Registration/login establishes a person principal and session.
4. Customer workspace loads only after server-side authorization.
5. AI may explain product fields or compare offers but cannot assert unverified product identity.

**UI surfaces:** public home/search, category/search results, offer detail, registration/login, customer home.  
**Contracts:** SearchOffers query, GetOffer query, RegisterPerson command, Authenticate command, CustomerWorkspace query.  
**Events:** PersonRegistered, SessionEstablished (if those events are approved and implemented).  
**Gates:** identity verification rules and buyer commission disclosure must match approved policy.

### J02 — Customer places and tracks an order
1. Customer reviews a stable offer/price/currency snapshot and commission disclosure.
2. PlaceOrder command validates buyer, offer, consent, policy snapshot and availability.
3. Inventory reservation is requested from Inventory's owning contract.
4. Order result is shown only after authoritative outcome; unknown outcome triggers reconciliation, not a blind second purchase.
5. Customer sees order timeline and authorized route summary.
6. Cancellation, return, refund and dispute are separate linked workflows; terminal order states are not silently reopened.

**UI surfaces:** cart/checkout, order confirmation, order detail/timeline, cancellation request, returns/disputes case.  
**Contracts:** GetCheckoutQuote query, PlaceOrder command, GetOrder query, RequestCancellation command, OpenCase command.  
**Events:** OrderPlaced, InventoryReserved, OrderAccepted, OrderFulfilled, OrderCancelled, CaseOpened (target names; source contract verification required).  
**Gates:** exact price/currency/policy snapshots, inventory atomicity, idempotency, consent, terminal-state invariants.

### J03 — Merchant creates and manages an offer
1. Merchant owner selects an authorized business workspace.
2. Create/update offer captures canonical product attributes separately from merchant-specific price, quantity and condition.
3. Catalog validation detects incomplete or conflicting product identity; AI may propose normalization but cannot silently merge identities.
4. Offer publication is authorized by the merchant's scoped capability.
5. Existing orders retain immutable historical snapshots after offer edits.

**UI surfaces:** merchant dashboard, offer editor, product identity review, offer list/detail, publication status.  
**Contracts:** CreateOffer, UpdateOffer, ProposeCanonicalIdentity, PublishOffer commands; GetMerchantOffers and GetCanonicalProduct queries.  
**Events:** OfferCreated, OfferUpdated, OfferPublished (target names).  
**Gates:** tenant/business scope, exact canonical identity, price/currency provenance and historical snapshot protection.

### J04 — Merchant manages inventory and fulfills an order
1. Merchant views only own stock and assigned orders.
2. Stock adjustment uses a guarded inventory command with expected version.
3. Reservation, consumption, release and expiry are distinct states and operations.
4. Merchant accepts and fulfills through order lifecycle commands.
5. Out-of-stock handling initiates a route proposal; it does not rewrite the original merchant's inventory truth.

**UI surfaces:** inventory dashboard, stock adjustment, reservation detail, merchant order queue, fulfillment update.  
**Contracts:** AdjustStock, ReserveInventory, ConsumeReservation, ReleaseReservation, AcceptOrder, FulfillOrder commands; GetStock and GetAssignedOrders queries.  
**Events:** StockAdjusted, InventoryReserved, InventoryConsumed, InventoryReleased, OrderAccepted, OrderFulfilled.  
**Gates:** stock invariants, idempotency, assigned order scope, no negative/duplicate reservation.

### J05 — Merchant-to-merchant route rerouting
1. Stockout is recorded with source evidence.
2. Route coordinator evaluates eligible merchants and the approved reroute limit.
3. A target merchant's inventory owner confirms availability/reservation.
4. Customer receives the appropriate route/fulfillment update; private merchant data remains protected.
5. Route attempt history is append-only; no silent rewrite of prior participants.
6. After the approved reroute cap, the offer is removed from the relevant board and notification behavior follows the owner-approved policy.

**UI surfaces:** merchant stockout prompt, route options, route timeline, merchant eligibility explanation, customer delivery update.  
**Contracts:** ProposeRouteReroute, AcceptRoute, RejectRoute commands; GetEligibleRouteOptions and GetRouteTimeline queries.  
**Events:** RouteRerouteProposed, RouteAccepted, RouteRejected, RouteAttemptRecorded, RestockNotificationRequested (target names).  
**Gates:** merchant eligibility, three-sale rule, per-product entitlement cap/restock semantics, maximum three reroutes, consent and append-only history.

### J06 — Supplier responds to demand
1. Supplier selects its authorized supplier workspace.
2. Supplier publishes availability/offer with product identity, quantity, price and terms.
3. Merchant discovery query returns only eligible supply data.
4. Supplier confirms or declines a request; merchant sees status.
5. Any resulting purchase/order is created through normal order and inventory contracts, not a supplier-specific shadow order.

**UI surfaces:** supplier dashboard, supply offer editor, demand inbox, response detail.  
**Contracts:** PublishSupplyOffer, UpdateSupplyAvailability, RespondToSupplyRequest commands; GetSupplyOffers and GetDemandInbox queries.  
**Events:** SupplyOfferPublished, SupplyAvailabilityChanged, SupplyRequestResponded.  
**Gates:** supplier verification policy, scoped visibility, product identity and normal order snapshots.

### J07 — Business owner delegates staff
1. Business owner opens team settings for a specific business.
2. Owner selects a defined role/capability bundle and resource scope.
3. Membership invitation is sent; invitee accepts and authenticates.
4. Owner can inspect, narrow or revoke the membership.
5. Staff UI reflects server-authorized capabilities; client role flags are not trusted.

**UI surfaces:** business switcher, team list, invite flow, capability editor, membership audit.  
**Contracts:** InviteMember, AcceptInvitation, ChangeMembershipCapabilities, RevokeMembership commands; GetBusinessMembers and GetEffectiveCapabilities queries.  
**Events:** MembershipInvited, MembershipActivated, MembershipCapabilitiesChanged, MembershipRevoked.  
**Gates:** business ownership, least privilege, separation from platform owner, auditable revocation and session invalidation rules.

### J08 — Support resolves a customer case
1. Customer opens a support case with relevant order references.
2. Support sees only case-authorized context.
3. AI may summarize evidence and draft a response.
4. Support applies a permitted case action; sensitive financial/identity action is routed to its independent approval workflow.
5. Customer sees case status and permitted explanation.

**UI surfaces:** customer help/case detail, support queue, case workspace, evidence timeline.  
**Contracts:** OpenCase, AddCaseEvidence, UpdateCaseStatus, SendCaseResponse commands; GetCase and GetCaseEvidence queries.  
**Events:** CaseOpened, CaseEvidenceAdded, CaseStatusChanged, CaseResponseSent.  
**Gates:** case scope, privacy, retention, no implied refund/payout authority.

### J09 — Finance and independent audit review
1. Authorized finance reviewer opens scoped read-only dashboards.
2. Commission, referral, Association, reserve, ledger, TAHAWY and Budget Surplus remain separate views.
3. Every projection links back to its source record and policy/order snapshot.
4. Reconciliation exceptions are raised as cases/proposals, not silently corrected by an agent.
5. Reclassification, reserve release or settlement uses the approved separate request/approval/execution/audit process.

**UI surfaces:** protected finance overview, ledger-family views, reconciliation queue, evidence drilldown, approval queue.  
**Contracts:** GetFinancialReadModel, GetLedgerEntry, OpenReconciliationCase, RequestDisposition, ApproveDisposition, ExecuteDisposition (last operations gated and separately authorized).  
**Events:** ReconciliationCaseOpened, DispositionRequested, DispositionApproved, DispositionExecuted, AuditFindingRecorded.  
**Gates:** read/write separation, initiator/approver/executor/auditor separation, no AI financial writes, exact 2.5% commission policy snapshots and immutable ledger facts.

### J10 — Platform owner governance
1. Owner enters a separately authenticated protected control plane.
2. Owner reviews health, risk, architecture proposals, legal gates and financial oversight.
3. AI may prepare impact analysis and proposed changes.
4. Policy/permission/financial changes require explicit owner confirmation and applicable independent control.
5. Emergency stop can disable a specialist/capability/tenant/global dispatch; restoration is separately authorized and audited.

**UI surfaces:** owner dashboard, policy proposal review, access/audit review, risk queue, emergency-stop control, restore review.  
**Contracts:** GetPlatformHealth, ProposePolicyChange, ApprovePolicyChange, ActivateEmergencyStop, RequestServiceRestore.  
**Events:** PolicyChangeProposed, PolicyChangeApproved, EmergencyStopActivated, ServiceRestoreApproved.  
**Gates:** owner identity proof, no agent impersonation, dual control where required, complete audit and no public release without explicit owner authorization.

## 6. Shared UI state contract

Every command-driven surface must represent:
- idle / ready;
- submitting;
- completed with authoritative reference;
- validation error;
- permission denied;
- conflict / stale version;
- awaiting human approval;
- pending external dependency;
- outcome unknown / reconciliation required;
- retry available only when idempotency semantics allow;
- cancelled;
- stale read model / last updated timestamp.

A spinner disappearing is not proof of success. UI success must be derived from a confirmed command result or subsequent authoritative query.

## 7. Architecture-to-UI traceability

Each UI action must map to:
1. actor and effective capability;
2. bounded context and owning aggregate;
3. command ID/type and schema version;
4. authorization and approval gate;
5. resulting event or authoritative state;
6. read model/query used to display the result;
7. error, retry and reconciliation behavior;
8. audit/correlation reference.

Each displayed fact must identify its source class: authoritative domain fact, derived projection, external provider reference or AI-generated suggestion. AI-generated content must be visibly distinguishable from verified facts.

## 8. Navigation and responsive information architecture

Target workspaces:
- Public discovery.
- Customer: discover, saved items, cart, orders, cases, profile.
- Merchant: overview, offers, catalog identity, inventory, orders, routes, team, reports.
- Supplier: overview, supply offers, demand requests, fulfillment links.
- Business administration: entities, memberships, verification and settings.
- Support: cases, queues, evidence and approved actions.
- Finance/audit: separate ledger-family views, reconciliations and approval evidence.
- Owner: protected governance and operational controls.

Mobile navigation prioritizes the actor's most frequent task and keeps transaction status visible. Desktop may expose broader operational navigation and split-pane review. RTL/LTR direction must be structural, not manually mirrored per screen.

## 9. Implementation priority

1. Reconcile current routes/components/server handlers to J01–J10; mark each surface implemented, partial, missing or unverified.
2. Build an actor-to-capability matrix from CORE-03; do not create new runtime roles by copying this target map.
3. Map every existing consequential UI action to a CORE-08 command or explicitly flag it as a legacy path.
4. Map every screen data source to an authorized query/read model.
5. Identify inconsistent states, duplicated business rules and client-trusted authorization.
6. Select one bounded non-financial vertical slice and implement domain contract + UI together.
7. Add journey-level tests for authorization, success, denial, conflict, duplicate submit, timeout and mobile/RTL behavior.
8. Only after evidence, update implementation status and sequence subsequent slices by dependency.

## 10. Unresolved decisions

- Which existing public/merchant/customer routes are authoritative versus legacy or builder-generated?
- Which role journeys require business verification before access?
- What are the approved support and dispute action matrices?
- Which finance views are available to which human roles?
- What exact verification and consent states are exposed to each actor?
- Which first vertical slice has the highest value and lowest cross-domain risk?

## 11. Non-authorization statement

This artifact does not authorize new roles, route exposure, UI publication, business-policy changes, financial actions, data migrations, production deployment or external integrations.


## 11. Current source reconciliation — implemented surfaces versus target journeys

The following are source-confirmed partial slices on the reviewed branch, not a claim that the full journeys above are complete:

- Customer order history is available at /orders through a server-derived customer session and an ownership-scoped read model. The order activity route /orders/$orderId returns only created, accepted, fulfilled and cancelled event types, and excludes phone, delivery address, free-text notes and commission/referral internals. Both surfaces are read-only; cancellation, returns and disputes remain target workflows.
- Supplier role entry is available at /supplier as an authenticated, role-isolated landing surface. Supplier offer publication, capacity, demand response, order ownership, verification and fulfillment remain disabled pending an owner-approved supplier operating model.
- Role-to-workspace routing is centralized: customer → /orders, merchant → /dashboard, supplier → /supplier. This does not implement multi-business membership or delegated staff capabilities.
- Public stockout route options are a read-only query module at src/lib/commerce/stockout-route-queries.ts; the server-function adapter delegates to it. The query checks the exact linked hop, verified canonical identity, active receiving stock and contiguous parent-linked prefix. Route creation and order placement remain separate authoritative command paths.
- The new architecture contract test validates structural consistency of the architecture models and their source references. It does not turn target-only actors, journeys or contexts into implemented capabilities.

