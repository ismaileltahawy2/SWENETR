# SWENETR — Canonical Aggregate Catalog Reconciliation

**Document ID:** SWN-ARCH-CORE-014  
**Version:** 0.1.0  
**Date:** 2026-11-14  
**Status:** Static reconciliation of existing target catalogs; no owner decision or runtime contract frozen

**Inputs:** `SWENETR-CORE-AGGREGATE-CATALOG-20261113.md`, `SWENETR-CORE-ENTITY-AGGREGATE-CATALOG-20261113.md`, the 2026-11-14 core boundary reconciliation and command write ownership matrix.

## 1. Purpose

Two target catalogs describe substantially the same SWENETR domain model using different entity names, granularity and ownership language. Both correctly state that target aggregates are not proof of deployed tables or implemented command contracts. They should not evolve as parallel independent authorities.

This reconciliation establishes a shared vocabulary and records unresolved differences. It does not choose business policies or authorize schema/code changes.

## 2. Shared invariants

Both catalogs converge on these rules:

1. A human account is not a business entity or business membership.
2. Canonical product identity, seller listing, inventory availability and order snapshot are separate facts.
3. An order owns its commercial snapshot and lifecycle; route/fulfillment owns execution attempts and evidence.
4. Registration ancestry and transaction-route attribution are separate attribution families.
5. Attribution, commission calculation/allocation, reserve, ledger posting and any later settlement instruction are distinct stages.
6. TAHAWY is a non-cash source-linked unit ledger; Association eligibility is exact-product and evidence-based.
7. Historical price, currency precision, policy and route evidence are not reconstructed from mutable current state.
8. Cross-context workflows coordinate through explicit owner boundaries; a foreign key does not grant write authority.
9. Corrections use linked compensation/reversal evidence rather than silent mutation of immutable facts.
10. The initial architecture remains a modular monolith; microservices, a general event bus and external payout are not implied.

## 3. Canonical aggregate vocabulary

| Canonical term | Related term in the other catalog | Owning context | Current source status |
|---|---|---|---|
| Person Account / Account Session | Account / Session | Identity & Access | Partial: users, sessions and auth paths |
| Business Account | Business Entity | Merchant & Business Workspace | Target only |
| Business Membership | Business Membership | Identity & Access | Target only |
| Merchant Workspace | Merchant Profile | Merchant & Business Workspace | Partial: merchant role/user ownership |
| Supplier Workspace | Supplier Profile | Supplier Workspace | Partial: authenticated landing only |
| Canonical Product Identity | Canonical Product Identity | Product & Catalog | Partial: exact-key helper and route verification guards; lifecycle/schema provenance unresolved |
| Product Listing | Product Listing | Product & Catalog | Partial: products row combines listing, price and stock |
| Inventory Position | Inventory Position | Inventory & Availability | Partial: stock physically resides on products; separate aggregate target only |
| Stock Reservation | Stock Reservation | Inventory & Availability | Partial: order decrement/cancellation restore; explicit reservation entity target only |
| Customer Demand | Customer / Demand Profile; Demand Request | Demand & Customer | Partial: customer/order fields; demand aggregate target only |
| Order / Order Line Snapshot / Order Event | Order / Order Event | Order Management | Partial: orders, state guards and event history; generalized line model target only |
| Route Chain / Route Hop / Fulfillment Evidence | Transaction Route Chain / Route Hop / Fulfillment Evidence | Route & Fulfillment | Partial: stockout chain/hop and order snapshots; broader lifecycle target only |
| Currency Definition Release / FX Quote Snapshot | Same | Pricing & Currency | Partial: precision snapshots and reporting conversion; immutable release lineage incomplete |
| Registration Attribution / Transaction Attribution | Attribution Record | Attribution & Commission | Partial: ancestry and route-participant evidence |
| Commission Policy Version / Commission Allocation | Commission Policy Version / Commission Allocation | Attribution & Commission | Partial: versioned rate/split and fulfillment allocations |
| Ledger Posting / Reserve Case / Settlement Instruction | Ledger Entry / Reserve Component / Settlement Instruction | Financial Ledger & Settlement | Partial: family-specific ledgers and held reserves; external settlement instruction target only |
| TAHAWY Entry / Aggregation Claim / Association Cohort | TAHAWY Source Entry / Claim / Association Cohort | TAHAWY & Association | Partial: source entries, claims and eligibility evidence |
| Agent Task / Run / Proposal / Human Approval | Agent Run / Proposal / Human Approval | Intelligence & Agent Orchestration / Governance & Trust | Partial: read-only task governance and approval evidence |
| Connector Capability / External Event | Same | Integration Gateway | Target only |
| Audit Record | Audit Record | Independent Assurance | Partial: domain-specific audit facts; independent assurance aggregate target only |

Use the first column as the canonical target vocabulary in new architecture artifacts. Preserve legacy source/table names in implementation maps. Do not rename database tables or public APIs merely to align vocabulary.

## 4. Separate entities and aggregate boundaries

Keep these pairs distinct where independent lifecycle or immutable history matters:

- Business Account vs Business Membership.
- Canonical Product Identity vs Product Listing vs Inventory Position.
- Order vs Order Line Snapshot vs Order Event.
- Route Chain vs Route Hop/Attempt vs Fulfillment Evidence.
- Registration Attribution vs Transaction Attribution.
- Commission Allocation vs Ledger Posting vs Reserve Case vs Settlement Instruction.
- TAHAWY source entry vs aggregation claim.
- Agent Task/Run vs Agent Proposal vs Human Approval.
- Connector Capability vs External Event receipt.
- Domain audit evidence vs independent assurance record.

These are consistency and ownership boundaries inside one modular monolith, not a requirement for separate deployable services.

## 5. Bounded-context count discrepancy

The machine-readable source reconciliation currently states a target of 15 logical bounded contexts. The two aggregate catalogs do not provide an identical normalized context registry. Depending on whether Supplier Workspace and Independent Assurance are separate from Merchant Workspace and Governance & Trust, the count differs.

**Resolution:** do not use a numeric context count as an architecture invariant until one canonical context registry is published. That registry must define stable context ID, canonical name, purpose, aggregate roots, authoritative tables, command owners, query/read-model owners, dependencies and evidence status. A context must not be counted twice under alternate labels.

## 6. Decisions intentionally left open

This reconciliation does not decide:
- whether every merchant/supplier must belong to a verified Business Account at launch;
- whether a person can operate a personal merchant workspace;
- whether orders may contain multiple listings/sellers or remain one seller/one route;
- whether Inventory Position is first-class per location/channel immediately or introduced behind a compatibility adapter;
- whether Route and Fulfillment are separate aggregates or one parent aggregate with append-only attempts;
- business membership grants, legal verification, retention and anonymization;
- canonical product specification schema by category and its verification lifecycle;
- currency-definition release authority and effective-time lineage;
- return, refund, dispute, chargeback and compensation state machines.

These require explicit owner approval before schema or runtime contracts are frozen.

## 7. Source alignment warnings

- Current `users.role` is constrained to `customer | merchant | supplier`; it is not a tenant membership model.
- Current `products` stores seller ownership, offer data and stock together. A logical split must preserve order-placement and cancellation transaction boundaries.
- Current order lifecycle is narrower than the target journey. Do not add return/refund/dispute states without their owning case/evidence and compensation design.
- Current `order_events` is order history, not a transactional outbox or general event bus.
- The canonical product helper normalizes an exact specification tuple and deliberately treats missing/different specifications as non-matching. It is not itself a persisted versioned identity lifecycle.
- Stockout route triggers require a verified canonical identity; this does not establish a general marketplace verification workflow for all listings.
- Referral settlement commits held destination evidence and reserve reclassification; it does not pay beneficiaries.
- TAHAWY claim, reporting FX conversion and owner-policy changes remain separate server workflows.

## 8. Next dependency-ordered work

1. Publish one machine-readable bounded-context registry and reconcile the context count.
2. Complete table-to-context and trigger ownership mapping across the migration chain.
3. Complete the all-source inventory-writer search and canonical identity schema/lifecycle trace.
4. Complete source-family financial reversal/compensation lineage and test-to-statement mapping.
5. Build the canonical order/route/inventory lifecycle contract from source-backed states, separating current behavior from proposals.
6. Only then select a narrow non-financial read extraction and add behavior-equivalence tests.

## 9. Non-authorization

This is a vocabulary and target-catalog reconciliation only. It authorizes no schema, migration, backfill, business policy, financial writer, API, route, supplier workflow, integration, payout, deployment, merge or public release.


## 10. Provisional machine-readable context index

A provisional registry is now available at `schemas/swenetr-core-bounded-context-registry-v1.json`. It lists 16 candidate context records, stable provisional IDs, purposes, aggregate roots, source evidence and dependencies. The count remains explicitly unfrozen: the registry is a reconciliation index, not an owner-approved declaration that all 16 must be separate deployable or independently staffed units. The prior "15 contexts" statement remains a historical catalog claim pending reconciliation.


## 6. Candidate-count reconciliation against registry v1

The current registry file contains **16 candidate records**. The earlier catalog statement of 15 is retained only as a historical, unresolved count; it is not a competing current registry. The difference is not resolved by deleting or merging a candidate without an explicit domain-owner decision.

The two candidates requiring the most careful distinction are:

### Supplier Workspace — candidate 3

- **Observed source evidence:** supplier is an account role and has an authenticated route; current server capability is AI-assisted preparation only. The preparation result explicitly says supplier offer and inventory ownership contracts are not implemented.
- **Target responsibility:** supplier-owned profile and future supply-side offer/contract/fulfillment lifecycle.
- **Boundary from Merchant Workspace:** supplier is a distinct supply-side actor and prospective commercial relationship, not merely a merchant dashboard tab. However, no supplier offer, purchase order, contract or fulfillment aggregate currently proves an independently operating context.
- **Disposition:** keep as a provisional target context with partial source evidence; do not claim it is implemented or operationally independent.

### Independent Assurance — candidate 16

- **Observed source evidence:** audit facts exist across domain-specific workflows, but the reviewed source does not establish a complete independent assurance case/review aggregate or an independent command authority.
- **Target responsibility:** cross-context evidence review and independent control assurance, distinct from the Governance & Trust context that owns policy decisions, human approval and trust cases.
- **Boundary from Governance & Trust:** governance makes or records decisions; assurance independently evaluates evidence and control operation. This separation is architecturally meaningful, but its own lifecycle, reviewer separation, evidence retention and escalation commands remain unproven.
- **Disposition:** keep as a provisional target context; do not describe its target aggregates as implemented.

### Counting rule

A candidate is a bounded context only when its ownership boundary is supported by a coherent domain purpose, invariants, commands, authoritative facts and explicit dependencies. A role, route, table family, AI capability or audit event alone does not establish a context. Registry v1 therefore remains 16 candidates with an unfrozen count and mixed evidence maturity. A later architecture decision may merge or split candidates only with an explicit rationale and an impact map for aggregate ownership, data authority, command/query boundaries, tests and migration path.

No deployable service, team boundary, database schema split, or authorization boundary is implied by the 16-record registry.


## 2026-11-21 — Provisional context dependency-edge audit

A structural read of `schemas/swenetr-core-bounded-context-registry-v1.json` confirms 16 provisional candidate records, no dangling dependency IDs, and two strongly connected dependency components:

- A ten-context cycle spanning Identity & Access, Merchant & Business Workspace, Supplier Workspace, Product & Catalog, Inventory & Availability, Demand & Customer, Order Management, Route & Fulfillment, Pricing & Currency, Attribution & Commission, and Financial Ledger (the exact strongly connected set is recorded in the source registry; the component contains ten contexts).
- A two-context cycle between Governance & Trust and Independent Assurance.

The cycles are not automatically defects in a bounded-context interaction map: contexts may exchange facts and coordinate without being implementation prerequisites for one another. However, the current `dependencies` field is an untyped list and therefore cannot safely be interpreted as a DAG, module-import dependency order, or task-execution prerequisite graph. Do not feed it directly into a topological scheduler or PDSE execution planner.

**Required G-02 clarification before contract freeze:** classify each edge by meaning (for example, fact-consumption/interaction, authorization dependency, command coordination, or strict implementation prerequisite), identify the direction and authoritative fact owner, and only derive an acyclic prerequisite graph from edges explicitly classified as such. Preserve the 16 candidates and the unfrozen context count until owner review; do not delete or merge candidates to remove cycles.

This is a static graph-structure finding from the checked-in JSON. No registry/schema/runtime change, test, module extraction, owner decision, merge or deployment was made.
