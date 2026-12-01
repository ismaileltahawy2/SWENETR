# SWENETR — Core System Architecture Baseline

**Document ID:** SWN-ARCH-CORE-001  
**Version:** 0.1.0  
**Date:** 2026-11-13  
**Status:** Architecture baseline / owner review required before implementation contracts are frozen  
**Scope:** The SWENETR product and operating system. PDSE is explicitly outside the product's core architecture; it is a supporting engineering tool only.

## 1. Architectural objective

SWENETR is one connected commerce network, not a collection of unrelated storefront, dropshipping, affiliate, supplier, POS, and AI products. Its central job is to connect demand, products, merchants, suppliers, and fulfillment capacity, then coordinate a safe transaction route to completion when the original route cannot fulfill.

The architecture must support customer demand and product discovery; merchants, suppliers, manufacturers, importers, farmers, service providers, and business entities; a unified Store OS across online listings and physical/direct sales; one order with one active execution route at a time; immutable product, stock, price, order, fulfillment, and customer evidence; separate auditable attribution and financial accounting; bounded AI operation with human approvals and independent assurance; and country-specific legal, tax, privacy, and trade rules.

The historical project milestone remains **2026-10-01 — «ولادة الفكرة واختيار الاسم»**.

## 2. Architecture guardrails

1. **One network, shared commerce core.** Storefront, POS, dropshipping, agency, referral, supplier matching, and alternate routing reuse the same product, inventory, merchant, customer, and order identities.
2. **One authoritative owner per fact.** A context owns write authority for its records. Other contexts consume contracts, events, and read models; they do not silently write into its tables.
3. **Order is the transaction anchor.** Every fulfillment attempt, route change, attribution, commission allocation, reversal, customer consent, and audit record traces to an immutable order identity and versioned evidence.
4. **One active route per order.** Route history is append-only. A new route does not erase the prior attempt. Material changes to price, specification, or delivery promise require the relevant customer-consent rule.
5. **Separate commercial truth from financial truth.** Listing price, customer order snapshot, commission basis, held liability, earned entitlement, and paid settlement are distinct concepts and records.
6. **Money is source-derived and immutable.** Amount-bearing records preserve amount, currency, precision, policy/version and source ancestry as required by their source family. Current product/currency metadata never rewrites historical orders or descendants.
7. **No inferred rights.** UI labels, agent recommendations, free-text referral codes, or read models cannot create a financial entitlement, role, permission, or transaction state.
8. **AI proposes and coordinates within policy.** Agents cannot independently move money, change legal rights, publish sensitive claims, or grant commission entitlements. Sensitive actions require explicit authority, bounded autonomy, logs, and an emergency stop.
9. **Legal route first — execution second.** A country/provider capability must be legally and technically verified before enabling the related transaction or connector.
10. **Assurance is independent.** Important permissions, financial transitions, agent actions, and policy decisions are auditable and subject to second-level review.
11. **Build the simplest viable deployment shape.** Start as a modular monolith with strict domain boundaries and internal contracts. Do not split into microservices until scale, isolation, or provider requirements justify the operational cost.
12. **Free-first and release-gated.** No paid dependency, public launch, production money movement, or deployment without applicable explicit approval and evidence.

## 3. System context and actors

External actors are customer/person; merchant; supplier/manufacturer/importer/farmer; business entity/partner; service or logistics provider; owner/platform governance; and regulators, banks, payment providers, and external platforms. Each receives only the scoped capabilities appropriate to its identity, jurisdiction, contract, and role.

A central AI orchestrator coordinates specialist capabilities: customer assistant, merchant copilot, supplier assistant, commerce/routing planner, marketing/content, accounting analytics, legal/compliance review, administration, and technical operations. These are logical roles, not unrestricted autonomous agents. Each action is mediated by the same identity, policy, consent, and audit controls as a human action.

## 4. Logical architecture planes

### A. Governance and trust plane
Owns versioned owner policy, jurisdiction rules, identity proofing, roles, scoped permissions, consent, risk limits, agent autonomy levels, human approval, emergency stop, and independent audit. It is upstream of all protected actions.

### B. Commerce transaction plane
Owns merchant/business workspace, product identity, catalog/listings, inventory/availability, customer demand, order lifecycle, route selection, fulfillment, returns, and dispute evidence. It coordinates the actual trade journey.

### C. Financial integrity plane
Owns price/currency provenance, order monetary snapshots, commission policy versions, attribution, allocation, append-only ledgers, held reserves, reversals/compensation, TAHAWY, Association, and reconciliation. It consumes verified commerce facts and does not infer them.

### D. Intelligence and opportunity plane
Owns recommendations, matching, demand/supply analysis, lost-sale diagnosis, opportunity exchange, price intelligence, simulation, forecasting, and agent planning. It emits proposals and scored candidates; it is not the system of record for commerce or money.

### E. Integration and interoperability plane
Owns provider adapters, connector capabilities, authentication to external systems, rate limits, import/export, webhooks, mapping, retries, and provider evidence. Each connector declares official API / partner approval / manual fallback / unavailable status.

### F. Experience and channel plane
Owns role-specific web/mobile/POS experiences, public storefront, merchant workspace, supplier workspace, owner console, notifications, localization, accessibility, and channel presentation. It consumes domain APIs/read models and cannot bypass authorization.

### G. Observability and assurance plane
Cross-cuts all planes: immutable event history, correlation IDs, audit evidence, reconciliation, health/quality metrics, anomaly detection, incident handling, and independent review. It is not the same as a generic application log.

## 5. Bounded contexts and responsibility boundaries

| Context | Owns | Must not own |
|---|---|---|
| Identity & Access | Accounts, sessions, authentication, role memberships, scoped permissions, business identity verification state | Product ownership, order status, financial entitlement |
| Merchant & Business Workspace | Merchant/business profile, locations, staff scopes, operating preferences | Canonical product facts, platform ledger |
| Product & Catalog | Canonical product identity/specification, category, listing content, channel listing identity | Available stock truth, order history |
| Inventory & Availability | Stock positions, reservations, replenishment, restock events, availability commitments | Customer order commercial snapshot |
| Demand & Customer | Customer profile/consent, demand requests, saved needs, communication preferences | Merchant stock, commission attribution |
| Order Management | Order identity, immutable commercial snapshot, lifecycle, customer consent, cancellation evidence | Provider inventory source of truth, commission entitlement |
| Route & Fulfillment | Route graph, candidate sellers/suppliers, active route, route attempts, fulfillment milestones/proof | Rewriting order price/specification or historical attribution |
| Pricing & Currency | Currency definition provenance, precision, price conversion evidence, immutable amount/currency tuples | Commission allocation or ledger balance |
| Attribution & Commission | Registration ancestry, transaction contribution, policy version, commission basis and allocation | Cash settlement, payment execution |
| Financial Ledger & Settlement | Append-only postings, held reserve, liabilities, reversals, compensation, reconciliation, settlement status | Product pricing or route selection |
| TAHAWY & Association | TAHAWY source units, aggregation, Association cohort/pairing, claim evidence and zero-minor disposition | Live-currency conversion or ordinary wallet balance |
| Intelligence & Agent Orchestration | Recommendations, task plans, tool permissions requested, agent run records, confidence and escalation | Direct authoritative writes outside approved command APIs |
| Integration Gateway | External provider adapters, capabilities, credentials references, webhook/import/export evidence | Internal business policy or provider-agnostic ledger truth |
| Read Models & Experience | Role-scoped projections, search, dashboards, UI journeys, notifications | Authoritative state transitions or financial writes |
| Independent Assurance | Audit, policy checks, reconciliation, anomaly review, second-level verification | Self-approval of the action being audited |

These are logical bounded contexts. Initial deployment may host them in one application and one database, but schemas, service APIs, write permissions, and tests must preserve the boundaries.

## 6. Canonical end-to-end transaction

1. A verified merchant/supplier publishes a listing linked to a canonical product identity and an owned inventory position.
2. A customer discovers the offer or submits demand. The system checks eligibility, availability, price, currency and seller authority.
3. Order placement atomically reserves stock and creates one immutable order snapshot. It records seller, product/specification, quantity, unit/total amount, currency/precision provenance, delivery promise, customer consent, and applicable policy versions.
4. The order orchestrator selects one active route. A route attempt records actor, seller, source, reason, timestamp, sequence, and evidence.
5. The seller accepts and fulfills, or a documented failure condition permits an alternative route. The original route and its attribution evidence remain preserved. A materially changed offer requires customer consent.
6. Confirmed fulfillment emits a versioned commerce fact. It does not itself mean that a reward is payable.
7. Attribution determines eligible contribution roles from immutable registration ancestry and/or transaction-route evidence. These are separate attribution families.
8. Commission policy calculates the applicable basis and allocation from the immutable order snapshot and approved policy version. Auction commission, if applicable, is its own policy path.
9. Financial writers post source-family-specific ledger facts and held liabilities idempotently. Reversal/compensation uses linked, auditable postings; it does not delete or rewrite history.
10. Read models project only authorized, reconciled states to customer, merchant, and owner surfaces. Settlement remains separately gated by legal/provider approval and explicit authorization.

## 7. Financial sub-architecture

The financial plane is split into independent bounded contexts:

- **Pricing/currency provenance:** authoritative currency definition and release, effective interval, precision tuple, source artifact, and FX source/target quote provenance. Old order and descendant snapshots are immutable.
- **Commission policy:** rate, basis, split, applicability, effective period, and policy version. Current owner-approved commercial policy is 2.5% of gross eligible sale value with the current 50/20/20/10 allocation; this does not authorize collection or payout.
- **Registration referral:** ancestry/path contribution and vertical reward distribution.
- **Transaction referral:** merchant route contribution and horizontal reward distribution. Customer horizontal referrals do not exist.
- **Allocation:** one allocation record per eligible order/policy application, linked to the exact order and attribution evidence.
- **Ledger/reserve:** append-only component entries, held reserve, source-family lifecycle, conservation, idempotency, reversal and compensation.
- **TAHAWY:** separate non-cash unit accounting and source-linked aggregation; no live-currency ↔ SWENETR conversion.
- **Association:** exact canonical product cohort and paired reward/liability/claim semantics; no fuzzy product matching.
- **FX/gold reference:** authenticated immutable reference snapshots for reporting/display only unless a separate owner-approved use case exists.

No single generic wallet balance is authoritative for all of these. Separate ledgers and source families remain distinguishable.

## 8. AI operating architecture

The orchestrator follows a controlled cycle:

**Observe → classify intent → resolve identity/role → load policy/context → plan → request permissions → execute permitted tools → verify outcome → write audit evidence → report/escalate.**

Action classes:
- **Read:** may run under the user's scoped read permission.
- **Recommend:** may produce a proposal with evidence and uncertainty.
- **Reversible low-risk write:** only within an explicit autonomy setting and narrow scope.
- **Sensitive write:** requires explicit approval, idempotency key, precondition checks, and post-write readback.
- **Prohibited/blocked:** money movement, payout, legal-right changes, public publication, or production configuration changes without designated approval and external gates.

Every agent run records actor/model/tool identity, input references, policy version, permissions, planned actions, approval evidence, execution result, and verification result. Providers remain replaceable behind a model/provider adapter.

## 9. Integration architecture

Each connector publishes a capability record: provider and jurisdiction; connection mode (official API, approved partner, manual/import/export, unavailable); supported objects and operations; permission scopes, data classification, retention and deletion rules; authentication and secret reference (never secret values); rate limits, retry/idempotency behavior, webhook verification, error taxonomy; commercial/legal status, owner, last verification and evidence source.

No scraping or automated publishing where platform rules or permission do not allow it. Manual fallback is a first-class capability, not a hidden failure.

## 10. Data and application architecture

**Initial shape: modular monolith.** Keep the current TanStack Start/React/TypeScript application and Cloudflare Worker/D1 runtime as the first deployable shape while technically viable and zero-cost. Inside it, enforce domain folders, explicit command/query contracts, schema ownership, and transaction boundaries. A single commerce.functions.ts file is a current implementation concentration, not the target boundary.

Recommended internal structure (target, not yet claimed as implemented):
- src/domains/identity
- src/domains/merchant
- src/domains/catalog
- src/domains/inventory
- src/domains/demand
- src/domains/orders
- src/domains/routing
- src/domains/pricing
- src/domains/attribution
- src/domains/ledger
- src/domains/tahawy-association
- src/domains/agents
- src/domains/integrations
- src/domains/read-models
- src/domains/assurance

Routes remain thin experience adapters. Server commands enforce identity, role, policy, invariants, idempotency and database transactions. Queries use role-scoped projections. Cross-context communication uses explicit typed contracts and domain events/outbox patterns where transactionally justified; do not add a broker or microservice infrastructure before needed.

## 11. Current source baseline versus target architecture

### Source-confirmed in this branch
- TanStack Start routes currently include public storefront, login, merchant dashboard, and owner/developer dashboard surfaces.
- src/lib/api/commerce.functions.ts is a central server-function module and imports dedicated commerce helpers for commission allocation, TAHAWY, referral distribution, order idempotency, currency conversion, D1 batch readback, reserve settlement, fulfillment recovery, restock events and related guards.
- The current D1 schema includes users, sessions, products, orders and order events; later migrations add additional commerce, referral and financial structures.
- The current role enum in the initial commerce schema is customer/merchant/supplier; additional business roles and verification must be modeled without assuming they are already implemented.
- src/lib/bindings.server.ts exposes optional Cloudflare D1/R2/KV/Durable Object bindings; app.manifest.json currently opts into D1 only.
- src/routes/index.tsx currently composes product discovery, public stats, merchant listing and stockout-route options.
- src/routes/dashboard.tsx currently composes merchant products, orders, stockout referrals and notifications.

### Target gaps to close
- Move from one large server-function module toward domain-owned command/query modules without changing behavior in one risky rewrite.
- Freeze canonical domain vocabulary, aggregate ownership, command/event contracts, and database write boundaries.
- Complete identity/business verification and scoped staff/business entity model.
- Separate inventory reservations from product listing fields and define cross-channel stock reconciliation.
- Define order, route, fulfillment, consent, cancellation, returns and dispute state machines as one coherent lifecycle.
- Complete currency-definition release provenance through product → order → allocation → each descendant.
- Separate commission allocation, referral attribution, reserve/ledger, TAHAWY, Association, FX reporting and eventual settlement contracts.
- Define agent permissions/autonomy and independent assurance before enabling operational AI writes.
- Define connector capability and legal/provider gating.
- Build role-specific journeys and read models from frozen domain contracts.

## 12. Ordered architecture work — build the core, not the tooling

### P0 — Establish the system's canonical structure
1. Freeze the system context, bounded-context catalog and domain ownership boundaries.
2. Define the core entity/aggregate model and canonical identifiers. **Working proposal created:** [SWENETR-CORE-AGGREGATE-CATALOG-20261113.md](./SWENETR-CORE-AGGREGATE-CATALOG-20261113.md); owner decisions remain open and no implementation is authorized by that proposal.
3. Define the order lifecycle and one-active-route state machine. **Working proposal created:** [SWENETR-ORDER-ROUTE-FULFILLMENT-STATE-MACHINE-20261113.md](./SWENETR-ORDER-ROUTE-FULFILLMENT-STATE-MACHINE-20261113.md); lifecycle states beyond the current source baseline remain proposals pending owner review.
4. Define identity, business roles, scoped permissions and consent boundaries. **Source-backed entrypoint matrix created:** [SWENETR-IDENTITY-AUTHORIZATION-SOURCE-MATRIX-20261113.md](./SWENETR-IDENTITY-AUTHORIZATION-SOURCE-MATRIX-20261113.md). It confirms current endpoint-level session/role/ownership guards and records the gaps; it does not authorize a universal authorization refactor.
5. Define the cross-context command/event contract and database transaction boundaries.

### P1 — Establish commercial and financial invariants
6. Define canonical product/specification identity and inventory ownership/reservation.
7. Define price, currency definition release, precision and immutable order snapshot.
8. Define attribution families and commission policy/allocation boundaries.
9. Define ledger/reserve/reversal/compensation and reconciliation.
10. Define TAHAWY/Association and FX reporting boundaries.

### P2 — Establish operating model and experience
11. Define AI orchestrator, specialist roles, autonomy tiers, approvals, audit and emergency stop.
12. Define connector capability gateway and manual fallback.
13. Define read-model/API contracts for customer, merchant, supplier, owner and platform operations.
14. Define synchronized UI surface and journey architecture from those contracts.

### P3 — Implement in dependency order
15. Refactor the monolith incrementally into domain-owned modules, one context at a time.
16. Implement missing state machines/contracts with tests and readback evidence.
17. Add integrations and opportunity engines only after core transaction contracts are stable.
18. Consider service extraction only when operational evidence justifies it.

## 13. Architecture decision register — initial

| ID | Decision / proposal | Status | Consequence |
|---|---|---|---|
| ADR-CORE-001 | One unified commerce network and shared Store OS, not disconnected products | Approved vision in master plan | Shared product, inventory, order and merchant identities |
| ADR-CORE-002 | One active execution route per order; preserve route history | Approved transaction safety rule | Route graph and append-only route attempts |
| ADR-CORE-003 | Keep order snapshots immutable; product updates affect new orders only | Approved policy | Historical orders and descendants do not resolve current product metadata |
| ADR-CORE-004 | Separate registration ancestry from transaction-route attribution | Approved distinction | Separate evidence paths and reward ledgers |
| ADR-CORE-005 | Separate ledger, reserve, TAHAWY, Association and FX reporting concerns | Approved financial boundaries | No universal fungible balance |
| ADR-CORE-006 | Independent assurance/meta-audit above protected actions | Approved architecture direction | Second-level checks and audit trail |
| ADR-CORE-007 | Start with modular monolith rather than premature microservices | Proposed implementation shape | Lower operational cost; strict internal boundaries required |
| ADR-CORE-008 | Use domain-owned commands/queries and explicit cross-context contracts | Proposed implementation shape | Prevent direct cross-domain writes and monolithic API growth |
| ADR-CORE-009 | Agent autonomy tiers with human approvals for sensitive actions | Approved control direction; detailed matrix pending | No unrestricted agent authority |
| ADR-CORE-010 | Provider-neutral integration and AI adapters | Approved direction in master plan | Replaceable providers and explicit capability status |

## 14. Completion criteria for the architecture baseline

This baseline is not frozen until the following artifacts are completed and reconciled: context map with write ownership; entity/aggregate catalog with IDs, lifecycle and invariants; order and route state machines; financial source-of-truth and ledger family map; identity/role/permission matrix and endpoint-by-endpoint authorization evidence matrix; agent action-permission matrix; integration capability model; API/command/event contracts; role-specific journeys and UI surface map; and traceability from each architecture decision to code, tests and owner approval.

**No implementation, migration, financial write, payout, production release, deployment, or public publication is authorized by this document.**


## 15. Migration inventory evidence

The branch now has a filename-level catalog of all 206 migration files, including prefix gaps and duplicate-prefix groups: `docs/SWENETR-MIGRATION-FILENAME-CATALOG-20261113.md`.

The inventory also traces the 0118 stockout-notification trigger-name collision to the explicit drop/recreate repair in migration 0119 and the corresponding migration tests. This is source/test evidence only; no local D1 migration run or deployed database ledger inspection is claimed.

The remaining migration SQL semantics and applied database state are still open P0 reconciliation work. No migration renumbering or schema change is authorized by the catalog.


## 16. Core boundary reconciliation checkpoint — 2026-11-14

The current core source map is recorded in [SWENETR-CORE-BOUNDARY-RECONCILIATION-20261114.md](./SWENETR-CORE-BOUNDARY-RECONCILIATION-20261114.md). It was prepared from baseline commit `a2d6d21fb47e77c2b69f2cb691b139d57bcd5b6c` on `docs/parallel-development-engine-20261110`.

The reconciliation now maps the product-facing routes to the 29 non-AI server functions, separates the nine AI-support exports from the product core, and identifies the current cross-context transaction seams:
- order placement coordinates stock decrement, order/event creation and optional route snapshots in one D1 batch;
- order fulfillment/cancellation coordinates order state, inventory disposition, route evidence and downstream financial allocation/reserve facts;
- product listing creation relates canonical identity, merchant offer and stock, while the physical stock field remains on the listing row;
- current order events are not a general transactional outbox.

This checkpoint does **not** freeze implementation contracts or authorize refactoring. It narrows the next core task to the statement-level write ownership matrix for the five consequential commands identified in the boundary reconciliation. The first public-read extraction remains a candidate only and must follow that matrix.

The core product architecture is the active workstream. PDSE and AI-agent orchestration remain supporting engineering capabilities, not the SWENETR product's core architecture.


### 16.1 Core command ownership follow-through — 2026-11-14

The first statement-level trace for the five consequential core commands is recorded in [SWENETR-CORE-COMMAND-WRITE-OWNERSHIP-MATRIX-20261114.md](./SWENETR-CORE-COMMAND-WRITE-OWNERSHIP-MATRIX-20261114.md), linked from the core boundary reconciliation.

This confirms that order placement and fulfillment/cancellation are coordinated multi-context transactions; stock replenishment is event-driven through the Inventory-owned restock ledger and trigger; stockout routing is a Route-owned chain/hop process with a legacy compatibility link; and canonical product identity is distinct from merchant listing and stock. The matrix remains partial and does not authorize runtime extraction. The delegated financial-writer, all-stock-writer, and canonical-identity lifecycle traces remain open.
\n\n### 16.2 Fulfillment financial sub-transaction trace — 2026-11-14\n\nThe core command matrix now traces the fulfillment allocation batch and the separate held referral reserve settlement writer. It documents the boundary between Order Management, Attribution & Commission, Financial Ledger, Route & Fulfillment, and Inventory restock-epoch evidence. The settlement commits held accounting destinations; it is not a payout or external money movement. Source-family reversal/compensation and complete test-to-statement mapping remain open.\n

### 16.3 Core source inventory refresh — 2026-11-14

The machine-readable source reconciliation now reflects the inspected repository snapshot: 213 migration files (0001–0206), 20 route-directory entries and 145 test-directory entries. Duplicate migration prefixes include 0116, 0117, 0118, 0119, 0122, 0123, 0180, 0201 and 0202. AI support routes are separately labelled and excluded from product-core journey counts. This is a file inventory only; it does not establish migration ordering/application or hosted D1 state.


### 16.4 Canonical aggregate vocabulary reconciliation — 2026-11-14

The two pre-existing target aggregate catalogs are reconciled in [SWENETR-CORE-AGGREGATE-CATALOG-RECONCILIATION-20261114.md](./SWENETR-CORE-AGGREGATE-CATALOG-RECONCILIATION-20261114.md). New architecture artifacts should use its canonical target vocabulary while retaining legacy source names in implementation maps. The reconciliation identifies the mismatch in the stated bounded-context count and keeps that count unfrozen until a single context registry exists. It changes no owner decisions or runtime contracts.


### Financial reversal/compensation boundary — 2026-11-14

The core architecture now references `SWENETR-FINANCIAL-REVERSAL-COMPENSATION-TRACE-20261114.md` for source-family guards, immutable ledger evidence and unresolved compensation gaps. This is source reconciliation only; it does not authorize any reversal writer or financial behavior change.

### Inventory quantity ownership closure pass — 2026-11-14

The core write map now has a dedicated source dossier at `SWENETR-INVENTORY-QUANTITY-WRITE-OWNERSHIP-20261114.md`. It separates listing initialization, order decrement, cancellation restore and event-driven merchant restock, and distinguishes listing pause/hide from stock quantity. The current `commerce.functions.ts` has two direct stock UPDATE statements; restock quantity is applied by the 0172 trigger. Repository-wide trigger/writer completeness remains open.


## Inventory and stockout entitlement evidence — 2026-11-14

The current persistence model keeps `products.stock` on the Product Listing row while Inventory & Availability is the logical owner of quantity and replenishment semantics. The source-backed write inventory is recorded in `SWENETR-INVENTORY-QUANTITY-WRITE-OWNERSHIP-20261114.md`. The restock-epoch and horizontal-entitlement trigger chain, including migrations 0172–0174, 0180 and 0202, is reconciled in `SWENETR-STOCKOUT-RESTOCK-EPOCH-AND-ENTITLEMENT-CONTRACT-20261114.md`. These are evidence maps, not authorization to change schema, extract services, or alter eligibility/financial policy. Historical route epochs that are NULL remain unknown; production applied-migration state is unverified.


## Canonical product identity lifecycle reconciliation — 2026-11-14

The identity key, merchant admission path, privileged review command and downstream route/Association gates are traced in `SWENETR-CANONICAL-PRODUCT-IDENTITY-LIFECYCLE-RECONCILIATION-20261114.md`. The originating identity-table DDL and complete trigger history remain unresolved; the listing-admission sequence is not one atomic batch. Do not freeze the schema contract or refactor the command until those evidence gaps are closed.


## Financial aggregate and TAHAWY book reconciliation — 2026-11-14

The financial reversal/compensation dossier now includes the shared referral-pool conservation triggers (0103/0104), exact allocation/order/currency attribution guards (0097/0100), and the append-only TAHAWY aggregation claim/reversal book (0072). The common referral share is consumed across Referral Tree, Transaction Referral, referral reserves and referral Budget Surplus; these are not independent sub-budgets. TAHAWY aggregation is a source-linked choice/compensation book, not minting, payout, live-currency movement or conversion. Order commercial snapshots remain separate immutable facts from commission allocations and downstream reward destinations.

This is a source-level reconciliation. It does not authorize a new financial writer, policy change, ledger mutation, or service extraction. Budget Surplus update-path completeness, full migration trigger coverage, test execution and production D1 applied state remain open.

**Identity DDL correction:** the originating `canonical_product_identities` and `canonical_product_identity_events` DDL is now located in migration 0005. The earlier statement that the original DDL remained unlocated is superseded. The identity table itself has no key immutability/version trigger in that originating migration; event rows are append-only, while order snapshots freeze canonical identity.


## Held referral settlement writer boundary — 2026-11-14

The core command/write matrix and financial reversal trace now include the actual runtime writer in src/lib/commerce/referral-settlement-writer.ts. It commits verified attribution, reserve reclassification, held reward/surplus destinations, route/path evidence and actor audit in one D1 batch with exact primary readback. This is a second transaction after fulfillment; successful completion does not release the reserve or pay beneficiaries. An unverified second stage leaves the order fulfilled and referral allocation pending. Status-only referral reversal is blocked, and no generic persisted referral compensation writer is established. See the command/write matrix and financial reversal/compensation trace for the detailed source contract and caveats.


## Commission, Association and TAHAWY command ownership — 2026-11-14

The core command/write matrix now traces the fulfillment allocation command and the separate TAHAWY claim command. The fulfillment batch records the current 2.5% gross-sale commission split into 50/20/20/10, four held TAHAWY component accruals, referral reserve, Association rewards/reserves/surplus and route/order evidence, with component and pool conservation guards. Association eligibility is rechecked against exact verified canonical identity and live listing/membership/sales evidence at write time. Association TAHAWY rows are paired to their minor-unit reward context. The later TAHAWY claim is append-only, source-linked and exact-readback verified; issuance and live-currency settlement remain disabled. The old 1% / 50-40-10 helper remains deprecated/exported for historical compatibility and still needs exhaustive production-caller reconciliation. See the command/write matrix and financial reversal trace.


## FX and compensation capability boundary — 2026-11-14

The production FX conversion call site currently writes reporting-purpose valuation snapshots only. The writer restricts purposes to reporting/comparison, and migration 0052 independently blocks settlement-purpose inserts. FX conversion records are immutable valuations, not transfers. Partial-reversal SQLite examples and the TAHAWY legacy bridge are test-only prototypes; they do not establish a production partial-compensation ledger or writer. Production reversal remains subject to exact full TAHAWY compensation and Association paired controls. Details are in the command/write matrix and financial reversal/compensation trace.


## Legacy commission admission and TAHAWY read-model constraints — 2026-11-14

The current fulfillment API calls only the 250bp and 50/20/20/10 commission helpers. Migration 0171 blocks new legacy 1%/50-40-10 allocations while preserving historical v1 rows; the legacy arithmetic helper remains for compatibility and is not yet safe to delete until repository-wide production callers are exhausted. TAHAWY direct-live-currency choice is rejected before writing; threshold choice is evidence-only. Populated aggregation-book summary currently fails closed because the persisted claim lacks trusted currency-definition release evidence required by the context-aware reader. See the core command/write matrix and financial reversal trace.


## Integrated multi-agent operating architecture — 2026-11-15

The target multi-agent topology, shared task contract, mission lifecycle, domain-authority boundaries, cross-agent consistency rules, recovery model and ordered release gates are consolidated in [SWENETR-MULTI-AGENT-OPERATING-ARCHITECTURE-AND-EXECUTION-BLUEPRINT-20261115.md](./SWENETR-MULTI-AGENT-OPERATING-ARCHITECTURE-AND-EXECUTION-BLUEPRINT-20261115.md). The central orchestrator coordinates bounded specialist agents but does not own commerce writes, D1 access or privileged authority. Customer, merchant, supplier, product/catalog, inventory, order/fulfillment, referral/network, finance/accounting, legal/compliance, independent assurance and owner-executive roles are defined as logical agent families; this does not imply they are deployed services or fully implemented agents.

The blueprint preserves the current distinction between source-supported read/prepare foundations and target-only mission scheduling, specialist coordination, independent assurance runtime and business command dispatch. The executable command registry remains empty. No new capability, financial authority, schema, migration, ledger behavior, deployment or publication is approved by this architecture record.


## Mission DAG D0 migration-sequence audit — 2026-11-16

- Added `docs/SWENETR-MISSION-DAG-D0-MIGRATION-SEQUENCE-AUDIT-20261116.md` after inspecting the checked-in AI task, result, approval, execution-plan and action-manifest migrations 0185–0206.
- Confirmed `ai_task_runs` + `ai_task_state_events` remain the task-state authority; `ai_task_execution_plans` already stores the bounded per-task step DAG. A mission layer should not duplicate those step nodes/dependencies.
- Confirmed the missing cross-task boundaries: no relational parent-task FK/tenant-consistency guard, no persisted delegation grant/nonce/revocation ledger, and no mission membership/cross-task dependency ledger in the inspected AI migration family.
- Inventory contains 213 checked-in migration files and nine duplicate numeric prefixes: 0116, 0117, 0118, 0119, 0122, 0123, 0180, 0201 and 0202. This is a filename-level collision finding, not proof of migration failure. Runner ordering semantics, environment-applied names and hosted D1 state are unverified. Historical files must not be renamed/renumbered speculatively.
- Recommended D3 boundary: minimal mission membership + immutable delegation grant/event evidence + cross-task dependency edges; atomic child-task/queued-event/grant/event/edge admission; mission status derived from existing task/result/event authorities.
- No migration, runtime source, database, financial logic or dispatch behavior changed. No tests run by this audit.
- Exact previous CI checkpoint before this documentation commit: commit `9a2ba64eae6144b8b8ec46059a3403cea417ad31`, `ci/circleci: verify = success`. New documentation commit requires its own exact-head status check.


### Local D1 migration-harness cross-check — 2026-11-16

- Follow-up source inspection located `wrangler.d1-test.jsonc` and `scripts/test-d1-local.sh`. The harness is isolated to the test-only database name and uses `--local` for every Wrangler D1 command; it applies the migration directory twice and checks every exact filename against `d1_migrations`.
- The standard `.github/workflows/verify.yml` runs unit tests/typecheck/build but does not invoke `test:d1:local`; the local migration harness is a separate script and was not executed in this pass.
- Duplicate numeric prefixes therefore remain a verification item, not a demonstrated defect. The exact-name ledger assertion is intended to detect skipped migrations when the harness is run.
- No local or remote D1 migration was run; production/preview applied state remains unknown.


## Mission DAG D3 cross-task persistence boundary — 2026-11-16

The D3 design is recorded in [SWENETR-MISSION-DAG-D3-CROSS-TASK-PERSISTENCE-SCHEMA-DESIGN-20261116.md](./SWENETR-MISSION-DAG-D3-CROSS-TASK-PERSISTENCE-SCHEMA-DESIGN-20261116.md). It proposes five persistence authorities: mission identity, mission task membership, immutable V2 delegation grants, append-only grant/revocation events, and cross-task task-level dependency edges. It deliberately does not add a second mission-step DAG: `ai_task_execution_plans` remains authoritative for intra-task steps and dependencies; `ai_task_runs`/`ai_task_state_events` remain authoritative for task state; `ai_task_results` remains authoritative for result evidence. Mission status is derived and not persisted as a competing state machine.

The design defines atomic root/child admission, tenant and requester binding, unique child/nonce constraints, parent-version and expiry guards, revocation semantics, and cycle rejection. It remains a design proposal only. No migration, runtime writer, scheduler, dispatch or business/financial authority was added. The local D1 harness is still unexecuted. Wrangler 4.151.1 is pinned in both package manifest and lockfile; exact local migration-ledger verification remains a D3a gate.



## Mission DAG D3b trigger-order review — 2026-11-16

The D3 persistence design now includes a full trigger-order and authority review against checked-in AI migrations 0185–0206. A circular admission prerequisite was removed: grant insertion requires an existing parent membership and child task row; child membership follows the grant and verifies its exact mission/tenant/parent/child tuple. The grant's `AFTER INSERT` trigger creates its unique deterministic grant event transactionally. Root and child admission statement order is specified for D1 batch atomicity, with cross-task edges inserted only after endpoint memberships. Existing task-state/result/plan/approval/action-manifest authorities remain unchanged. See [D3 cross-task persistence schema design](./SWENETR-MISSION-DAG-D3-CROSS-TASK-PERSISTENCE-SCHEMA-DESIGN-20261116.md). This remains a design proposal; no migration or runtime behavior was changed.



## Mission DAG D3 V2 contract parity — 2026-11-16

The D3 schema proposal has been reconciled against the exact V2 Zod contracts. It preserves UUID and bounded-ID constraints, requester principal shape, resource tenant/version tuples, capability bounds, read/prepare mode ceiling, capability-derived risk ceiling, nonce length/uniqueness and canonical SHA-256 digest requirements. The task envelope contains no parent risk field; no such authority is invented. Root mission admission is read/prepare-only with null parentTaskId; child admission binds its immutable envelope parentTaskId to the relational grant. Cross-task predecessor success requires task state `succeeded` and the mode-matching persisted result (`completed` for read, `needs_input` for prepare). See the D3 design document for the complete parity table and acceptance rules.



D3 v1 digest scope is deliberately minimal: only the V2 grant digest is retained because its canonicalization and verification contract already exists. Mission and dependency-edge digest columns were removed from the proposal; their immutable IDs, tenant-bound references, uniqueness and append-only guards provide defined integrity without inventing an untested digest format. Any future digest requires canonical test vectors before schema inclusion.


## Mission DAG D3c SQL integrity and admission gates — 2026-11-16

The D3c source review adds four persistence requirements before executable SQL: (1) locale-independent V2 resource canonical ordering with fixed cross-runtime digest vectors; (2) a trusted admission boundary that resolves capability policy against an immutable policy/registry release; (3) database-generated root membership on mission insertion and delegated-child membership plus the `granted` event on grant insertion, so mission/grant rows cannot be committed without their required relational evidence; and (4) tenant-safe composite foreign keys and JSON shape/set guards.

The authenticated V2 requester is distinct from the task envelope principal and must be captured from authenticated server context; it must not be inferred from the root task's principal. The cross-task cycle guard is specified as a recursive CTE over reached task IDs using `UNION` deduplication, rejecting a proposed predecessor→successor edge when successor can already reach predecessor. The exact trigger/CTE behavior remains subject to the pinned D1/SQLite acceptance suite.

These are architecture and SQL-contract refinements only. No migration 0207, runtime writer, test execution, local/remote D1 operation, scheduler, dispatch, business/financial behavior, merge or deployment is included. See [D3c admission-writer and digest hardening review](./SWENETR-MISSION-DAG-D3C-ADMISSION-WRITER-AND-DIGEST-HARDENING-REVIEW-20261116.md).


### D3c follow-through — trigger sequence and cycle guard evidence (2026-11-16)

The canonical D3 schema's earlier admission steps are reconciled: mission insertion owns root membership creation; grant insertion owns the granted event and delegated-child membership. The proposed cross-task recursive CTE cycle guard passed an isolated SQLite 3.46.1 smoke test for valid chains, cycle rejection, transaction rollback and mission scoping. This is not a D1 compatibility result. The pinned local D1 harness remains a prerequisite before migration 0207; no executable migration or runtime writer has been created.


### D3c task-envelope parity guard

D3 admission triggers must not rely on `json_valid(envelope_json)` alone. They must compare persisted task identity columns to the corresponding JSON fields, validate mode/policy/correlation/timestamp parity, and distinguish an explicit root `parentTaskId: null` from a missing key. Delegated child parentTaskId must equal the grant's relational parent ID. This closes a direct-SQL consistency gap in the D3 write boundary; no existing task migration or runtime behavior was changed.


### D3c trigger-owned admission smoke test

The canonical D3 sequence is reconciled: mission insertion owns root membership creation; grant insertion owns both the granted event and delegated-child membership. A minimal in-memory SQLite 3.46.1 model passed valid admission and demonstrated rollback when either trigger-generated event or membership insertion was forced to fail. This is not a D1 compatibility result; the pinned local D1 harness remains mandatory before migration 0207.


### D3 policy release and idempotent admission contract

D3 `policy_version` is an immutable policy-release identifier pinning the exact capability-registry content/version. Delegated memberships must bind to their grant using `(grant_id, mission_id, tenant_id)` and exact child-task linkage. Grant event IDs are deterministic (`grant:<grant_id>`); membership identity reuses `task_id`. Lost-ack retries preserve all original identities and verify the full immutable tuple before treating readback as success. These are design constraints only; the D1 harness and fixed cross-runtime V2 digest vectors remain outstanding.
