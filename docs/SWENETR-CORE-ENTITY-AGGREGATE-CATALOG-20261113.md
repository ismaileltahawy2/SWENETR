# SWENETR — Canonical Entity & Aggregate Catalog

**Document ID:** SWN-ARCH-CORE-002  
**Version:** 0.1.0  
**Date:** 2026-11-13  
**Status:** Target domain model / owner review required  
**Parent:** SWN-ARCH-CORE-001  
**Purpose:** Establish canonical business identities, aggregate ownership, invariants, and write boundaries before further schema or service implementation.

## 1. Modeling rules

- An entity has a stable identity independent of its mutable attributes. IDs are opaque, immutable, never reused, and are not derived from names, phone numbers, email addresses, product descriptions, or currency display labels.
- An aggregate is the smallest consistency boundary whose invariants must be enforced atomically. Do not create one giant platform aggregate.
- Each aggregate has one owning bounded context and one authorized write path. Other contexts reference its ID and consume versioned facts; they do not update its tables directly.
- Commands express intent and must validate actor, scope, policy, preconditions, idempotency and expected version. Events record facts that already happened; an event is not a command.
- Historical facts are append-only or immutable where required. Corrections use linked compensating facts, not silent edits.
- Current schema evidence and target architecture are labelled separately. A proposed aggregate does not mean its table or complete lifecycle already exists.
- Cross-context database foreign keys may enforce referential integrity in the initial modular monolith, but they do not transfer write ownership.

## 2. Aggregate catalog

| Aggregate root / entity | Owning context | Canonical identity | Core invariants | Current evidence |
|---|---|---|---|---|
| Account | Identity & Access | user_id | Authentication identity is distinct from business verification and permissions; role is server-derived | Partial: users/sessions and auth handlers |
| Session | Identity & Access | session_id | Expiry and revocation are enforced server-side; session token is never exposed as a public identifier | Partial: sessions table and cookie handlers |
| Business Entity | Merchant & Business Workspace | business_entity_id | Legal entity identity and verification state are separate from account login; one account may have scoped memberships | Target |
| Business Membership | Identity & Access | membership_id | Membership binds an account to a business and explicit scope; revocation is auditable | Target |
| Merchant Profile | Merchant & Business Workspace | merchant_id | Merchant identity is not inferred from display name; ownership and operational status are explicit | Partial: merchant role/user ownership |
| Canonical Product Identity | Product & Catalog | canonical_product_id | Exact trusted specification identity; missing or conflicting required attributes fail closed; price and currency are not identity attributes | Partial: canonical identity helper and stockout guards |
| Product Listing | Product & Catalog | product_id | Listing belongs to one authorized seller; listing content/price updates do not rewrite an order snapshot | Partial: products table and product handlers |
| Inventory Position | Inventory & Availability | inventory_position_id | Stock is seller/location/channel scoped; no negative availability; reservation and release are idempotent | Partial: stock field and conditional order placement; separate position model is target |
| Stock Reservation | Inventory & Availability | reservation_id | One reservation per order line/attempt as defined by contract; reserve/release/consume is bounded and replay-safe | Partial: atomic stock claim/cancel paths; explicit aggregate model target |
| Customer / Demand Profile | Demand & Customer | customer_id | Personal data is access-scoped; customer intent and consent are not inferred from browsing or referral metadata | Partial: customer/order data; full profile/demand model target |
| Demand Request | Demand & Customer | demand_request_id | Demand is not an order or purchase commitment; expiry, quantity, location and consent are explicit | Target |
| Order | Order Management | order_id | One immutable commercial snapshot; one active route; controlled lifecycle; terminal states cannot be reopened | Partial: orders, order events, immutable snapshot and state guards |
| Order Event | Order Management | order_event_id | Append-only; actor, event type, timestamp and order identity are retained; event is not proof of fulfillment unless evidence says so | Partial: order_events table |
| Transaction Route Chain | Route & Fulfillment | route_chain_id | Route is tied to one order/root offer; at most one active execution path; hop count is bounded by approved policy | Partial: stockout route/chain tables and snapshots |
| Route Hop / Attempt | Route & Fulfillment | route_hop_id | Parent/next-hop relationship and sequence are immutable; failed hops remain visible; actor and reason are evidenced | Partial: stockout referral routes, chains and hops |
| Fulfillment Evidence | Route & Fulfillment | fulfillment_evidence_id | Completion requires trusted evidence and authorized transition; a UI click alone does not prove delivery | Partial: fulfilled order state; complete proof model target |
| Currency Definition Release | Pricing & Currency | currency_release_id | Definition/source artifact, effective time, precision tuple and release identity are immutable; never resolve old orders from today's registry | Target / unresolved source governance |
| Price Snapshot | Pricing & Currency | price_snapshot_id | Amount, currency, minor digits and source definition version are pinned; product edits affect future snapshots only | Partial: product/order numeric precision snapshots; full release identity missing |
| Commission Policy Version | Attribution & Commission | commission_policy_version_id | Rate, basis, split, applicability and effective interval are versioned independently; historical allocations retain their original version | Partial: current rate/split helpers and versioned schema |
| Attribution Record | Attribution & Commission | attribution_id | Registration ancestry and transaction route contribution are separate families; actor, role, source, order and evidence are immutable | Partial: referral ancestry and transaction-route evidence |
| Commission Allocation | Attribution & Commission | allocation_id | Allocation is computed once from an eligible order and policy version; exact gross basis and component conservation are retained | Partial: allocation rows/helpers; currency definition tuple gap remains |
| Ledger Entry | Financial Ledger & Settlement | ledger_entry_id | Append-only, source-family-specific, currency/precision-context aware, idempotent and reconcilable | Partial: multiple source ledgers and guards |
| Reserve Component | Financial Ledger & Settlement | reserve_component_id | Held amount is not payout; each component has a source family, lifecycle, conservation and release/reversal conditions | Partial: commission reserve and held destination paths |
| Reward Source Entry | Attribution / Association / TAHAWY by family | reward_source_id | Each family has independent eligibility, currency/precision provenance, lifecycle, and reversal lineage | Partial: referral and Association reward writers; provenance incomplete |
| TAHAWY Source Entry | TAHAWY & Association | tahawy_source_entry_id | Non-cash unit amount is canonical integer units; source amount/currency context is separate; no direct live-currency conversion | Partial: source reward and aggregation structures |
| TAHAWY Aggregation Claim | TAHAWY & Association | aggregation_claim_id | Claim references exact eligible sources, preserves source context, is idempotent and cannot double-consume a source | Partial: aggregation book and source reservation/claim guards |
| Association Cohort | TAHAWY & Association | association_cohort_id | Exact canonical product identity, qualifying completed sales, seller exclusion, cohort snapshot and paired reward semantics | Partial: eligibility and reward structures; complete cohort contract remains gated |
| FX Quote Snapshot | Pricing & Currency | fx_quote_id | Provider/source/target/time/rate/provenance are immutable; reporting conversion cannot mutate commission accounting | Partial: conversion writer exists; authenticated source provenance is incomplete |
| Agent Run | Intelligence & Agent Orchestration | agent_run_id | Model/provider, actor, context, policy version, tool plan, approval, result and verification are auditable | Target |
| Connector Capability | Integration Gateway | connector_capability_id | Provider, jurisdiction, permitted operations, legal status, scopes, limits and fallback are explicit and time-bounded | Target |
| Audit Record | Independent Assurance | audit_record_id | Evidence is append-only and independently reviewable; an actor cannot approve its own sensitive action | Target |

## 3. Aggregate ownership and transaction boundaries

### Product and inventory are not one aggregate
Canonical product identity describes what the item is. A seller listing describes the seller's offer. Inventory position describes where/how much stock is available. A single canonical product may have multiple seller listings and inventory positions. A stockout at one seller does not mean the canonical product is unavailable across the network.

### Order and route are separate but linked aggregates
The Order aggregate owns the commercial snapshot and customer lifecycle. The Route aggregate owns seller/supplier attempts and the active execution path. Route changes reference the order and preserve all prior attempts. A route change cannot rewrite the order's original product, price, currency, or customer promise; any permitted substitution requires a new consented offer/version under the order contract.

### Attribution and allocation are separate from ledger posting
Attribution records who contributed and why. Commission policy calculates the amount and split. Allocation records the computed entitlement basis. Ledger entries record accounting facts. Reserve records hold/release lifecycle. Settlement instructions, if ever authorized, are a later boundary. No one aggregate may silently collapse these stages.

### TAHAWY and Association remain source-linked subledgers
TAHAWY units are not live-currency balances. Association cohort eligibility is exact-product and evidence-based. A TAHAWY aggregation claim references source entries and cannot create a new earning. Association minor-unit rewards and TAHAWY rewards retain separate source identities and liability treatment.

## 4. Canonical identity and version rules

- Account, business, merchant, customer, product, listing, inventory, order, route, allocation, ledger, reward, claim, agent run and audit IDs are stable opaque IDs.
- Product identity is a canonical specification identity. Brand/model/variant/capacity/memory/color/condition/region/barcode and other required fields are normalized under a versioned rule. Price, seller, stock and sale currency are excluded from product identity.
- An order ID is stable across retries. An idempotency key is separate from the order ID and is bound to a canonical request payload. Same key with different payload is a conflict.
- Every mutable aggregate has a version/expected-version contract for concurrent updates. Immutable facts do not receive in-place "version upgrades"; corrections create linked facts.
- Policy versions and currency-definition releases are pinned when the relevant transaction fact is created. Current policy lookup must not rewrite historical decisions.

## 5. Lifecycle ownership baseline

| Lifecycle | Owning aggregate | Current verified state evidence | Target requirement |
|---|---|---|---|
| Account/session | Account / Session | Account registration/login/logout; expiring sessions | Separate business membership, verification and scoped delegated authority |
| Product listing | Product Listing | Active/paused/deleted listing controls in source | Separate listing lifecycle from canonical identity and inventory |
| Order | Order | pending → accepted → fulfilled; pending/accepted → cancelled; fulfilled/cancelled terminal | Explicit customer request, seller acceptance, fulfillment proof, cancellation, return, dispute and refund states without weakening terminal guards |
| Stockout route | Route Chain / Hop | created → restock_notified / listing_hidden; max three recorded attempts in the current route family | One active route, immutable hop evidence, consent gate for material offer changes, clear terminal outcomes |
| Reservation | Stock Reservation | Conditional stock claim and restoration paths exist | Explicit reserved/consumed/released/expired lifecycle and race-safe ownership |
| Commission | Allocation / Ledger / Reserve | Current rate/split helpers and held reserve paths exist | Eligibility, allocation, reserve, earned/blocked/reversed and any future settlement are distinct states |
| TAHAWY claim | Aggregation Claim | Source reservation, fulfilled-order and terminal-state guards exist | Exact source set, one-time consumption, compensation and readback invariants |

The current order state machine is deliberately narrower than the target order journey. Do not add return/refund/dispute states as casual enum additions; model the responsible aggregate, evidence, actor permissions and compensation semantics first.

## 6. Commands and events — initial contract vocabulary

Commands express requested changes:
- RegisterAccount, AuthenticateAccount, RevokeSession.
- VerifyBusinessIdentity, GrantBusinessMembership, RevokeBusinessMembership.
- CreateProductListing, UpdateProductListing, PauseProductListing.
- ReserveInventory, ReleaseReservation, ConsumeReservation, RecordRestock.
- PlaceOrder, AcceptOrder, CancelOrder, RecordFulfillment.
- ProposeAlternativeRoute, AcceptAlternativeOffer, ActivateRouteHop, RecordRouteFailure.
- RecordCustomerConsent, OpenReturnCase, OpenDisputeCase.
- ResolveAttribution, CalculateCommissionAllocation, PostLedgerEntry, HoldReserve, ReleaseReserve, AppendReversal, ReconcileLedger.
- RecordTahawySource, CreateAggregationClaim, RecordAssociationCohort.
- RequestAgentAction, ApproveSensitiveAction, StopAgentRun.
- RegisterConnectorCapability, RecordExternalEvent.

Events record completed facts:
- AccountRegistered, SessionAuthenticated, SessionRevoked.
- BusinessVerified, MembershipGranted, MembershipRevoked.
- ProductListingCreated, ProductListingUpdated, InventoryReserved, InventoryReleased, InventoryConsumed, StockRestocked.
- OrderPlaced, OrderAccepted, OrderCancelled, OrderFulfilled.
- AlternativeRouteProposed, CustomerConsentRecorded, RouteHopActivated, RouteHopFailed, RouteCompleted.
- AttributionResolved, CommissionAllocated, LedgerEntryPosted, ReserveHeld, ReserveReleased, ReversalAppended, LedgerReconciled.
- TahawySourceRecorded, AggregationClaimCreated, AssociationCohortQualified.
- AgentActionProposed, SensitiveActionApproved, AgentRunStopped.
- ConnectorCapabilityChanged, ExternalEventReceived.

This vocabulary is a proposed domain contract, not a claim that every command/event currently exists in code. Exact payloads, schema versions, authorization and transaction boundaries are a later contract deliverable.

## 7. Decisions that remain unresolved

1. Business entity membership cardinality and delegation model.
2. Whether inventory positions are first-class per location/channel at the first implementation stage or are introduced behind a compatibility adapter.
3. Exact order-to-route substitution/consent contract and how a materially different product is represented without mutating the original order snapshot.
4. Return, refund, dispute, chargeback and compensation state machines.
5. Exact canonical product identity versioning and how required fields vary by category.
6. Currency-definition registry authority, source artifact licensing/integrity, effective-time and release identity.
7. Ownership and persistence boundaries for referral ancestry, transaction route attribution, each ledger family, TAHAWY/Association and FX ingestion.
8. The precise agent autonomy matrix and which low-risk writes may ever be delegated.
9. Connector-by-connector jurisdiction, legal and commercial capability.

## 8. Next architecture deliverable

Proceed to the order/route/inventory state-machine contract using this catalog as the entity baseline. Do not implement migrations or writers from this catalog until unresolved decisions and current schema compatibility are reconciled.
