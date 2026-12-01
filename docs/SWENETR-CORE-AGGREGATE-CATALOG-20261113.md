# SWENETR — Core Aggregate and Canonical Identity Catalog

**Document ID:** SWN-ARCH-DATA-001  
**Version:** 0.1.0  
**Date:** 2026-11-13  
**Status:** Architecture proposal for owner review; not an implementation authorization  
**Parent:** `SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md`

## 1. Purpose and boundary

This catalog advances P0-2 of the core architecture: identify the business aggregates, their authoritative owners, identity boundaries, and invariants before splitting the current modular monolith. It is a target contract, not a claim that these aggregates or identifiers already exist in the database.

This document authorizes no schema change, migration, backfill, command handler, financial writer, production integration, deployment, or public release. Existing source behavior remains authoritative until each contract is separately reviewed and implemented.

## 2. Identity rules

1. Every persisted aggregate has one immutable internal identifier. Display names, SKU text, phone, email, referral codes, and provider IDs are not internal primary identities.
2. IDs are opaque and globally unique within their declared namespace. A cross-context reference stores the owning aggregate ID and, where needed, the aggregate version.
3. A canonical product identity is distinct from a merchant listing, inventory position, and order-line snapshot.
4. A business account is distinct from a human user. A person may hold scoped memberships in more than one business; a role label alone is not a tenant boundary.
5. An order ID remains stable across route attempts, fulfillment attempts, financial allocations, reversals, and audit evidence.
6. Historical snapshots preserve the source facts and policy versions used at creation. They are never reconstructed from mutable current records.
7. External provider identifiers are namespaced by provider and jurisdiction and never replace SWENETR IDs.
8. No aggregate may infer another aggregate's authority from a foreign key alone; each command must enforce the owning context's authorization and invariants.

## 3. Aggregate catalog

| Aggregate | Authoritative context | Identity (target) | Owns | Does not own |
|---|---|---|---|---|
| Person Account | Identity & Access | `userId` | Human account, credentials reference, account lifecycle | Business membership, product, order, money |
| Business Account | Merchant & Business Workspace | `businessId` | Legal/business profile, verification state, business lifecycle | Human authentication, product facts, ledger |
| Business Membership | Identity & Access | `membershipId` | User↔business relationship, scoped role, grants, revocation | Business profile or global user role |
| Merchant Workspace | Merchant & Business Workspace | `merchantId` | Merchant operating profile and workspace settings | Canonical product, stock truth, order |
| Supplier Workspace | Supplier Workspace | `supplierId` | Supplier profile, verification evidence, operational capabilities | Merchant inventory or customer order |
| Canonical Product | Product & Catalog | `canonicalProductId` | Exact product identity and canonical specification version | Listing price, merchant stock, order history |
| Product Listing | Product & Catalog | `listingId` | Seller-owned offer presentation, channel references, listing status | Stock quantity, order snapshot |
| Inventory Position | Inventory & Availability | `inventoryPositionId` | Owner/location/product stock position and version | Canonical specification, customer order |
| Stock Reservation | Inventory & Availability | `reservationId` | Quantity hold, expiry, release/consume evidence | Order commercial terms or route selection |
| Customer Demand | Demand & Customer | `demandId` | Customer request, constraints, consent and status | Merchant stock or seller entitlement |
| Order | Order Management | `orderId` | Immutable commercial snapshot, lifecycle, consent and cancellation evidence | Inventory source of truth, route graph, commission entitlement |
| Order Line Snapshot | Order Management | `orderLineId` | Ordered product/specification, quantity, price and currency snapshot | Current catalog or inventory |
| Route | Route & Fulfillment | `routeId` | One order's active route pointer and route version | Order price, attribution allocation, stock |
| Route Attempt | Route & Fulfillment | `routeAttemptId` | Append-only seller/fulfillment attempt, sequence, reason and evidence | Rewriting prior attempts or order snapshot |
| Fulfillment Case | Route & Fulfillment | `fulfillmentId` | Fulfillment milestones, proof, failure/exception evidence | Financial payout or entitlement |
| Currency Definition Release | Pricing & Currency | `currencyReleaseId` | Immutable currency code/precision definition and release evidence | Conversion transaction or ledger |
| FX Quote Snapshot | Pricing & Currency | `fxQuoteId` | Source, target, rate, timestamp and provider evidence | Commission basis or settlement |
| Registration Attribution | Attribution & Commission | `registrationAttributionId` | Verified registration ancestry and path evidence | Transaction route contribution |
| Transaction Attribution | Attribution & Commission | `transactionAttributionId` | Merchant route participation and eligibility evidence | Registration ancestry |
| Commission Allocation | Attribution & Commission | `commissionAllocationId` | Policy/basis snapshot and calculated component allocation | Cash settlement or balance |
| Ledger Posting | Financial Ledger & Settlement | `postingId` | Append-only debit/credit facts, source lineage and idempotency | Product, price, route decisions |
| Reserve Case | Financial Ledger & Settlement | `reserveCaseId` | Held liability, release eligibility and disposition evidence | Beneficiary payout execution |
| Settlement Instruction | Financial Ledger & Settlement | `settlementInstructionId` | Separately approved settlement request and provider lifecycle | Commission calculation or ledger source fact |
| Tahawy Entry | TAHAWY & Association | `tahawyEntryId` | Non-cash source units and source amount/currency lineage | Live-currency wallet or conversion |
| Association Cohort | TAHAWY & Association | `associationCohortId` | Exact canonical product/specification cohort and eligibility evidence | Fuzzy matching or unrelated product identity |
| Agent Task | Intelligence & Agent Orchestration | `taskId` | Task envelope, scope, policy, lifecycle and correlation | Authoritative commerce or financial state |
| Agent Proposal | Intelligence & Agent Orchestration | `proposalId` | Recommendation, evidence, uncertainty and proposed command reference | Approval, entitlement, or committed state |
| Human Approval | Governance & Trust | `approvalId` | Approver, action digest, scope, policy, expiry and decision evidence | Execution result or self-approval |
| Connector Capability | Integration Gateway | `connectorCapabilityId` | Provider/jurisdiction capability and verification evidence | Internal business policy |
| Audit Record | Independent Assurance | `auditRecordId` | Immutable actor/action/policy/evidence record | Mutating the audited aggregate |

## 4. Aggregate ownership and command boundary

- A context is the only writer of its aggregate. Cross-context workflows call a typed command exposed by the owning context; they do not update its tables directly.
- A command carries actor/principal, tenant or business scope, aggregate ID, expected version where concurrency matters, idempotency key where retries are possible, correlation ID, and policy/approval references where applicable.
- A command validates authorization and business invariants before writing. A successful write is not reported until persisted state is read back or an equivalent transactionally authoritative result is returned.
- Queries may compose data from multiple contexts, but must return role-scoped projections and must not create entitlements or state transitions.
- Events describe committed facts. A proposal, notification, webhook receipt, or agent recommendation is not a committed domain event.
- Outbox/inbox machinery is introduced only where a cross-context side effect must be reliably delivered outside the owning transaction. Do not introduce a message broker solely to mirror internal function calls.

## 5. Versioning and concurrency

- Aggregate version increments on every accepted state-changing command.
- Commands with an expected version fail closed on mismatch; callers must re-read and re-evaluate rather than silently overwrite.
- Append-only evidence records are immutable after creation. Corrections are represented by linked compensating/correction records, not destructive edits.
- Idempotency scope is explicit: actor + command type + idempotency key + target aggregate (or a documented broader scope). Reuse with a different canonical request digest is a conflict.
- A route change increments route version and appends a new route attempt. It never deletes or mutates earlier route-attempt evidence.
- Financial records additionally preserve the source-family lineage and approved policy version; aggregate versioning does not replace financial snapshot provenance.

## 6. Approved invariants versus unresolved design

### Already approved project invariants reflected here

- One shared commerce network and Store OS, not disconnected storefront/POS/dropshipping products.
- One active execution route per order; prior route attempts remain preserved.
- Product updates do not rewrite existing order snapshots or descendants.
- Registration ancestry and merchant transaction-route attribution are separate families.
- Financial ledgers, reserves, TAHAWY, Association, and FX display/reporting remain distinct.
- AI cannot independently move money, grant entitlements, change legal rights, or publish publicly.
- Modular monolith first; no premature microservices.
- Free-first, explicit release gates, and no deployment/public exposure without owner authorization.

### Decisions still requiring owner review before contracts are frozen

1. Whether `businessId` is mandatory for every merchant/supplier workspace at initial launch, or whether an individual can operate a personal merchant workspace that may later be linked to a business.
2. Whether a single order can contain multiple canonical products and multiple sellers. The safe initial proposal is one seller and one active route per order, with multi-seller baskets decomposed into linked child orders only after explicit approval.
3. Whether route and fulfillment are separate aggregates as proposed, or one aggregate with separate append-only attempt records.
4. Exact aggregate versioning granularity and which read paths require snapshot isolation.
5. Whether membership roles are fixed platform roles or permission bundles composed from scoped grants.
6. Retention, deletion, anonymization, and legal-hold rules for identity, order, audit, and financial evidence by jurisdiction.

These questions are intentionally not guessed or encoded as production behavior.

## 7. Source alignment and known gaps

The current branch source confirms a concentrated server-function module at `src/lib/api/commerce.functions.ts`, initial account roles `customer | merchant | supplier`, and existing helper modules for catalog queries, merchant dashboards, customer orders, stockout routing, financial allocation, referral distribution, TAHAWY, reserve settlement, fulfillment recovery, and AI task governance.

The current source type aliases `Product` and `Order` remain implementation-era shapes. For example, product price and order amount fields are currently typed as JavaScript numbers in the central API module. This catalog does not silently change those types; exact-money read-model work remains governed by its separate authorization packet.

The AI capability registry currently exposes read and prepare-only capabilities with execution disabled. The aggregate catalog does not authorize an agent dispatcher or expand those capabilities.

The current repository README still states that full source migration is incomplete and the repository is not deployable. This remains the release gate; this architecture work does not override it.

## 8. Next dependency-ordered work

1. Review and resolve the six owner decisions in §6 without changing existing behavior.
2. Produce the order/route/fulfillment lifecycle state machine using only approved invariants and explicitly marked proposals.
3. Produce the identity/business membership and permission matrix.
4. Map each current SQL table and write path to one owner in this catalog; record every cross-context write as a refactoring seam.
5. Only then propose a narrow domain-module extraction with compatibility tests. No broad rewrite.

## 9. Traceability

- Parent architecture: `SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md`
- Financial implementation boundary: `PDSE-MONETARY-READ-MODEL-IMPLEMENTATION-AUTHORIZATION-PACKET-20261112.md`
- AI execution boundary: `src/lib/ai/capability-registry.ts`, `src/lib/ai/task-contract.ts`
- Central current server boundary: `src/lib/api/commerce.functions.ts`

**Status rule:** This catalog is a target architecture proposal. It must not be cited as evidence that these aggregates, IDs, state machines, or command boundaries are already implemented or tested.
