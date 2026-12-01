# SWENETR — Comprehensive Architecture Inventory & Priority Reset

**Review date:** 2026-11-18  
**Repository:** `ismaileltahawy2/SWENETR`  
**Reviewed branch:** `docs/core-architecture-boundary-map-20261114`  
**Exact pre-review HEAD:** `ef0e5db06cc97a9689d501f91650dc2e526e630b`  
**Comparison base:** `main` at `bd7f6a834b3f740dc40969461a0b5c6925824135`  
**Review type:** Repository history, architecture-document and source-evidence reconciliation  
**Disposition:** Baseline inventory and dependency-priority reset; no product-policy approval, production authorization, migration authorization or release authorization.

## 1. Executive finding

SWENETR has a substantial product vision, a meaningful first commerce implementation, a large body of financial and security safeguards, and extensive architecture/audit documentation. The main issue is not a lack of ideas or tests. It is that the project has accumulated several parallel layers of design, source changes, tests, historical status reports and branch-specific work without one fully reconciled, owner-reviewed architecture baseline and one current evidence map.

The correct next phase is **core architecture reconciliation and closure**, not expansion of test matrices, new AI capabilities, new integrations or UI feature breadth.

The target product architecture is a unified commerce network implemented initially as a modular monolith. The core must be stabilized in this order: governance and identity; canonical product and inventory ownership; order and route lifecycle; currency and financial provenance; attribution and ledger families; persistence, recovery and security; then synchronized read models and journeys. AI orchestration, Mission DAG and immutable policy-release work remain subordinate control-plane architecture. They must not displace unresolved commerce and financial foundations.

### Evidence labels used in this inventory

- **VISION / OWNER-DIRECTED:** established in the project plan or owner decisions; not necessarily implemented.
- **DESIGNED:** a contract or architecture document exists; it may still be draft or proposed.
- **SOURCE-CONFIRMED:** relevant code or schema was inspected and found on the reviewed branch.
- **PARTIAL:** source exists but does not establish the complete invariant or journey.
- **TEST-AUTHORED:** test code exists; this does not establish that it ran.
- **CI-VERIFIED:** a specific exact commit has a reported successful CI result for the commands in that workflow only.
- **UNVERIFIED / BLOCKED:** evidence is missing, stale, incomplete, pending or depends on a separate approval.
- **NOT AUTHORIZED:** no implementation, activation, production write, deployment or public release is permitted by this review.

A document, commit, migration filename or test file is not by itself proof of runtime behavior.

## 2. Historical record: 1 October to 18 November

### 2.1 What can and cannot be verified from Git

The project's official historical milestone is **2026-10-01 — “ولادة الفكرة واختيار الاسم”**. The Master Plan also records the 10 October core identity, the 15 October brand direction and the 17 October unified commerce-ecosystem direction.

The current GitHub repository history begins on **2026-10-18**. The repository initialization and source-import sequence is visible from that date. Therefore:

- 1–17 October is preserved as project history from owner discussions and the Master Plan, not represented as Git commits in this repository.
- The current architecture branch's Git history endpoint returned **8,001 commits from 18 October through 18 November**. This is a commit count, not 8,001 independent features; many commits are narrow documentation, test, correction and evidence-register updates.
- The current `main` history returned 83 commits in the same date window. It is not interchangeable with the architecture branch.

### 2.2 Chronological inventory

| Period | Work recorded | Architectural significance | Current qualification |
|---|---|---|---|
| 1–9 Oct | Birth of the idea and choosing the name; early product/name exploration | Founding identity and historical anchor | Historical owner record; not Git-backed |
| 10–17 Oct | Smart trade network identity; independent black/gold brand direction; unified commerce, dropshipping, referral, supplier and alternative-route ecosystem | Product vision and scope consolidation | Vision recorded; not proof of implementation |
| 18 Oct | Repository initialization, source import, initial CI setup, comprehensive audit and release/access review | Transition from builder/project history into Git-managed source | Source import and CI history visible; initial public access returned unauthenticated responses |
| 19–24 Oct | Role-aware routing, login and public-form rate limiting, order/fulfillment safeguards, SQLite and local D1 harness work, migration checks, FX/timestamp validation | First technical foundation: identity, commerce lifecycle, persistence and CI | Multiple source/test changes; exact current acceptance must be checked by commit |
| 25–31 Oct | Commission policy evolution and split handling; referral reserve/settlement planning; stockout routing and route-chain design; Association and TAHAWY conservation; idempotency, rollback and migration hardening | Financial and alternate-route invariants become first-class architecture concerns | Significant code and test work; payout/production settlement remain separate and gated |
| 1–4 Nov | Merchant route-chain visibility, transaction-referral attribution, settlement retry/recovery and source-family evidence | Stronger transaction attribution and financial recovery design | Source and test evidence exists in historical commits; not a current production acceptance claim |
| 5–9 Nov | Customer-referral exclusion, merchant-only referral logic, stockout/restock eligibility, currency/FX and TAHAWY follow-through, branch/CI and finance audits | Owner rules are translated into more precise domain constraints | Some implementation and extensive evidence documents; full domain acceptance remains open |
| 10–12 Nov | PDSE architecture-to-UI synchronization, monetary provenance and consumer inventories, workstream and contract mapping, owner decision packets, read-model design and architecture priority reset | Cross-domain change-impact and evidence-governance architecture | PDSE remains advisory; many contracts and consumer assignments remain draft/proposed |
| 13 Nov | CORE-01–CORE-09 architecture set: system context, aggregates, bounded contexts, source reconciliation, identity, commands/queries/events, financial ledger, integration gateway, AI operating model and role journeys | First broad product-level architecture baseline | Baseline v0.1 and several related documents are drafts or owner-review proposals |
| 14–15 Nov | Commerce/server-function ownership and route inventories; AI control-plane, approval, transport, role, task and orchestration audits; multi-agent and Mission DAG designs | Detailed security and AI control-plane boundaries | Source audits and tests are mixed; no general AI dispatch or financial execution authorization |
| 16–18 Nov | Mission DAG persistence gap and canonical schema design; immutable AI policy release, V2 task envelope/action digest, resolver, adapter and approval/activation transaction contracts | Detailed AI governance design and versioned policy integrity | Resolver/V2 source and tests are authored in isolation; persistence/activation/dispatch remain gated; tests not established as executed |

This chronology is a synthesis of the dated Master Plan, commit messages and existing audit artifacts. It is not a claim that every commit or every test in the repository has been individually re-reviewed in this document.

## 3. Repository and governance state

### 3.1 Branch divergence is a major integration blocker

At review time:

- Working branch: `docs/core-architecture-boundary-map-20261114`
- Working branch HEAD: `ef0e5db06cc97a9689d501f91650dc2e526e630b`
- `main` HEAD: `bd7f6a834b3f740dc40969469b`
- GitHub compare status: **diverged**
- Architecture branch: **7,978 commits ahead**
- Architecture branch: **60 commits behind**
- Merge base: `b1e08979cee61f11e893c2d81a5cc980ea30956b`

These counts are a repository comparison, not a merge plan or a measure of useful completed work. Same-path changes across commerce functions, financial writers, migrations, routes, CI and tests must be compared semantically. No merge, rebase, cherry-pick, force-push or bulk file transfer is authorized by this inventory.

### 3.2 Current verification checkpoint

The combined status for exact HEAD `ef0e5db06cc97a9689d501f91650dc2e526e630b` reports `ci/circleci: verify = pending`.

Pending is neither pass nor fail. No current local Bun test, typecheck, lint, build, Wrangler D1 replay, hosted D1 concurrency test or production acceptance is claimed here.

### 3.3 Governance/documentation drift

1. `docs/EXECUTION-REGISTER.md` is the current evidence and decision register, but its earlier entries contain dated snapshots and must not be mistaken for current state.
2. `docs/ARCHITECTURE-EXECUTION-ORDER.md` still names an older working branch and older PR chain. Its historical phase details remain useful, but its branch/head/PR metadata is stale for this review.
3. `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` establishes sound change-control and dependency-order rules; it should remain the intake/governance authority.
4. `docs/SWENETR-MASTER-PLAN.md` preserves the full vision and historical implementation ledger. Some shipped/deployed wording is historical and must be reconciled with the current README and release gate.
5. `README.md` and the current release-gate section of `SWENETR-MASTER-PLAN.md` are aligned: full source migration is incomplete, the repository is not deployable, and historical builder deployment claims are explicitly non-current evidence. The historical paths returned unauthenticated responses; this does not establish current public usability.
6. Root `AGENTS.md` begins with an explicit SWENETR scope notice stating that inherited scroll-scrub/Higgsfield instructions are historical scaffold notes and are not authoritative project instructions. This resolves the apparent scope conflict; the inherited template body must not override SWENETR architecture, but it need not be deleted.
7. `docs/ERROR-TRIAGE.md` and older progress reports contain historical branch and CI states. They must remain dated evidence, not current blockers unless re-confirmed.
8. PDSE's proposed contract-consumer and UI synchronization records are engineering-tool architecture, not product-domain authority. The core architecture baseline explicitly places PDSE outside SWENETR's product core.

**Governance gap:** no single short index currently makes it effortless to distinguish current authoritative decisions, superseded decisions, current source evidence, draft designs, test-authored status and exact-head verification across every domain.

## 4. Architecture inventory by domain

### 4.1 Product identity, system context and architecture shape

**Status:** VISION established; system baseline DESIGNED; baseline not yet frozen.

Established direction:
- SWENETR is one smart trade network connecting demand, merchants, suppliers and fulfillment capacity.
- Storefront, POS, agency, dropshipping, referral and alternative routing share the same commerce identities.
- One active execution route exists per order; route history is append-only.
- The order is the transaction anchor for commercial snapshots, fulfillment, consent, attribution and financial descendants.
- Initial deployment shape is a modular monolith, not premature microservices.
- One authoritative owner exists for each business fact; other contexts use explicit contracts and read models.

Main artifacts:
- `docs/SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md`
- `docs/SWENETR-CORE-AGGREGATE-CATALOG-20261113.md`
- `docs/SWENETR-CORE-ENTITY-AGGREGATE-CATALOG-20261113.md`
- `docs/SWENETR-CORE-BOUNDARY-RECONCILIATION-20261114.md`
- `docs/SWENETR-CORE-MODULE-DEPENDENCY-AND-SERVER-COMPOSITION-BOUNDARY-20261114.md`

Gaps:
- The core baseline is version 0.1 and explicitly requires owner review before contracts are frozen.
- Aggregate/catalog artifacts are working proposals; ownership and canonical IDs are not uniformly frozen.
- Command/query/event vocabulary and transaction boundaries are not yet a complete versioned contract set.
- No authoritative architecture decision register is yet demonstrated as the single source for all approved, proposed and superseded decisions.

### 4.2 Identity, access, business membership and trust

**Status:** basic authentication/role gates SOURCE-CONFIRMED; target multi-entity authorization DESIGNED / PARTIAL.

Source evidence in the core reconciliation identifies:
- Session-backed identity resolution.
- Current account roles include customer, merchant and supplier.
- Merchant-specific guards exist on merchant operations.
- A server-side owner identity guard exists for protected owner reads.
- Additional endpoint-level session, ownership and role checks are present in the reviewed commerce source.

Target architecture additionally requires:
- Person identity separated from business entities and memberships.
- Multiple business memberships and scoped staff capabilities.
- Supplier/business verification and lifecycle.
- Explicit owner, support, service-principal and AI-principal boundaries.
- Revocation, session invalidation and least-privilege evidence.

Gaps:
- The current role enum is not the target business membership model.
- Supplier account entry does not equal a supplier operating domain.
- Delegated staff and multi-business membership are not established as complete.
- A full endpoint-to-principal-to-resource authorization matrix remains a P0 evidence task.

Main artifacts:
- `docs/SWENETR-IDENTITY-AUTHORIZATION-SOURCE-MATRIX-20261113.md`
- `docs/SWENETR-IDENTITY-BUSINESS-MEMBERSHIP-AUTHORIZATION-ARCHITECTURE-20261113.md`
- `docs/SWENETR-ACCOUNT-SESSION-ROLE-AND-PRIVILEGED-ACTOR-BOUNDARIES-20261114.md`

### 4.3 Product, catalog, canonical identity and inventory

**Status:** basic merchant product/listing and stock behavior SOURCE-CONFIRMED; full canonical identity and inventory bounded contexts PARTIAL.

Source reconciliation records product creation/listing, stock-aware order placement and several canonical-identity and stockout guards. Migrations and tests cover parts of product identity, stock ownership, reservation and stockout behavior.

Gaps:
- Product identity must be separated from merchant offer/listing identity.
- Inventory availability, reservation, consumption, release, replenishment and restock must have one authoritative owner and explicit lifecycle.
- Exact canonical specification matching must be the only basis for eligibility; no fuzzy match or inferred identity.
- Product, offer, stock and order snapshots must not overwrite each other's source of truth.
- Full table-to-writer-to-reader ownership mapping is still required.

Main artifacts:
- `docs/SWENETR-CANONICAL-PRODUCT-IDENTITY-LIFECYCLE-RECONCILIATION-20261114.md`
- `docs/SWENETR-INVENTORY-QUANTITY-WRITE-OWNERSHIP-20261114.md`
- `docs/SWENETR-INVENTORY-WRITE-OWNERSHIP-AND-PUBLIC-READ-PRIVACY-AUDIT-PASS4-20261114.md`
- `docs/SWENETR-MERCHANT-PRODUCT-LIFECYCLE-AND-SUPPLIER-WORKSPACE-BOUNDARY-20261114.md`

### 4.4 Order, route, fulfillment, cancellation and recovery

**Status:** meaningful source safeguards SOURCE-CONFIRMED; complete state-machine and runtime acceptance PARTIAL / UNVERIFIED.

Inspected source evidence includes:
- Idempotent order placement and request identity checks.
- Conditional stock mutation and batched order/event/route snapshot writes.
- Cancellation stock restoration and audit-event/readback logic.
- Fulfillment and replay/recovery guards.
- Stockout route records, route chains and order-specific route snapshots.
- Customer order history and an allowlisted read-only customer timeline.
- A supplier landing page that explicitly does not enable supplier offers, capacity or supplier-specific orders.

Gaps:
- The full order/route/fulfillment state machine must be frozen across normal, stockout, cancellation, return, refund, dispute and outcome-unknown paths.
- Route transition authorization, customer consent for materially changed offers, maximum reroutes, merchant entitlement and restock epoch behavior must be reconciled across schema, server code, read models and UI.
- Cancellation, return, refund and dispute are separate linked workflows; terminal states must not be silently reopened.
- `order_events` is not a general event bus or transactional outbox.
- Worker/D1 concurrency and ambiguous acknowledgement guarantees must be evidenced in the supported environment.

Main artifacts:
- `docs/SWENETR-ORDER-ROUTE-FULFILLMENT-STATE-MACHINE-20261113.md`
- `docs/SWENETR-ORDER-PLACEMENT-ATOMICITY-IDEMPOTENCY-CONTRACT-20261114.md`
- `docs/SWENETR-ORDER-CANCELLATION-REFUND-REVERSAL-LIFECYCLE-20261114.md`
- `docs/SWENETR-STOCKOUT-RESTOCK-EPOCH-AND-ENTITLEMENT-CONTRACT-20261114.md`
- `docs/SWENETR-ORDER-ROUTE-INVENTORY-LIFECYCLE-ARCHITECTURE-20261113.md`

### 4.5 Pricing, currency definitions, precision and FX

**Status:** product/order precision snapshots PARTIAL source/schema evidence; immutable currency-definition provenance DESIGNED / BLOCKED.

Existing work includes:
- Product/order precision snapshot work and amount-bearing writer inventories.
- Currency precision and migration contracts.
- FX evidence trust-boundary and Central Bank of Egypt quote-ingestion design.
- Read-model presentation and retry/replay/reversal audits.
- A source-artifact and currency-definition release model.

Gaps:
- The complete source-artifact authenticity, byte capture, hash, legal-use rights and immutable release evidence is not closed.
- Currency definition release identity is not yet proven across every product → order → allocation → descendant → read-model/export/UI path.
- Legacy rows with unknown provenance must remain explicitly `legacy_unknown`; no precision or source is inferred from current runtime metadata.
- Every amount-bearing SQL path must preserve exact integer values before JavaScript materialization; aggregation consistency and overflow need separate proofs.
- FX is for approved display/reporting use only; it is not a commission-report input or a settlement authorization.

Main artifacts:
- `docs/CURRENCY-PRECISION-CONTRACT.md`
- `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md`
- `docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md`
- `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`
- `docs/CURRENCY-RELEASE-PROVENANCE-IMPLEMENTATION-GAP.md`
- `docs/FX_EVIDENCE_TRUST_BOUNDARY.md`
- `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md`

### 4.6 Commission, attribution, reserves, ledgers, reversals and settlement

**Status:** major source and schema safeguards exist; end-to-end financial acceptance and live settlement are NOT AUTHORIZED.

Current owner-directed policy:
- 2.5% of eligible gross sale value, calculated separately from the merchant-listed price and borne by the buyer.
- Allocation of the commission: 50% project, 20% registration referral, 20% merchant transaction referral, 10% Merchant Association.
- New-sale rate and split are separate versioned policy dimensions.
- Historical source facts are immutable; retroactive differences require a complete read-only population scan and separately approved append-only adjustments.
- Registration ancestry and transaction-route attribution are distinct evidence paths.
- Customer horizontal referrals are excluded; horizontal route referrals are merchant-only.
- Held reserve, earned entitlement, reversal/compensation and payout are distinct states and processes.

Existing architecture/source work includes commission entitlement, 250bp versioning, reserve conservation, referral settlement planning, source-family persistence, exact readback, Association cohort and TAHAWY claim/reversal contracts.

Gaps:
- Full retroactive 250bp population inventory and funded append-only adjustment proof.
- Complete allocation → reserve → entitlement → claim → reversal/compensation → reconciliation source-family trace.
- Registration referral tree exact eligibility and 1:2:4 distribution semantics must be represented consistently in source, schema, reporting and tests.
- Horizontal merchant route participant/next-hop lineage, reroute limits, eligibility and restock reactivation must be consistent end-to-end.
- Association exact-product cohort, three-sale eligibility, paired liabilities, floor remainders and no-eligible surplus behavior require complete source-family reconciliation.
- TAHAWY source currency/precision partitioning, claims, reversals and compensation require complete conservation proof.
- No payout, external beneficiary transfer, reserve release or production settlement is authorized.

Main artifacts:
- `docs/COMMISSION-ENTITLEMENT-CORE.md`
- `docs/MERCHANT-LISTED-PRICE-COMMISSION-POLICY.md`
- `docs/COMMISSION-RESERVE-PARTIAL-REVERSAL-BOUNDARY-AUDIT.md`
- `docs/OWNER-APPROVED-REVERSAL-AUTHORIZATION-POLICY.md`
- `docs/ASSOCIATION-COHORT-PAIRING-HELD-LIABILITY-DESIGN.md`
- `docs/ASSOCIATION-TAHAWY-FULFILLMENT-CONSERVATION-CONTRACT.md`
- `docs/TAHAWY-SWENETR-WALLET-CORE.md`

### 4.7 AI control plane, agents, Mission DAG and immutable policy releases

**Status:** substantial architecture and isolated source/test work; operational dispatch and delegated execution NOT AUTHORIZED.

Existing design/source work:
- AI task, approval, action-manifest, execution-plan and delegation contracts.
- Read/prepare-only capability boundaries and fail-closed validators.
- Mission DAG design and proposed persistence model.
- Immutable policy-release manifest and resolver design.
- Task Envelope V2 and Action Digest V2 contracts with a golden vector.
- Approval/activation transaction contract and repository adapter contract.
- AI-to-commerce dependency, server transport and user-journey audits.

Critical gaps:
- V2 release ID/digest must be integrated consistently through task creation, authorization, persistence, replay/readback, action manifests, execution plans, approvals and delegation.
- The immutable release registry, owner approval evidence, active pointer, revocation evidence and task snapshot rules are designed but not fully persisted/verified.
- Mission membership, delegation grant, nonce replay protection, revocation and parent-child task relations are not fully represented in the reviewed D1 migration/source path.
- The effect of revocation on existing tasks and approvals remains an owner decision.
- Tests are authored, but no Bun execution is established by this review.
- No agent dispatch, autonomous task execution, financial write, payout or public publication is enabled.

**Scope control:** AI policy release and Mission DAG are one subordinate control-plane workstream. Do not add more agent features, planner layers, test variants or persistence tables until the product's identity, order and financial authority boundaries are reconciled and the owner decisions are closed.

Main artifacts:
- `docs/SWENETR-AI-OPERATING-ARCHITECTURE-20261113.md`
- `docs/SWENETR-MULTI-AGENT-OPERATING-ARCHITECTURE-AND-EXECUTION-BLUEPRINT-20261115.md`
- `docs/SWENETR-MISSION-DAG-CANONICAL-DESIGN-RECONCILIATION-20261118.md`
- `docs/AI-DELEGATION-PERSISTENCE-BOUNDARY-AUDIT-20261118.md`
- `docs/AI-POLICY-RELEASE-IMMUTABILITY-DESIGN-20261118.md`
- `docs/AI-POLICY-RELEASE-APPROVAL-ACTIVATION-TRANSACTION-CONTRACT-20261118.md`
- `docs/AI-TASK-ENVELOPE-V2-AND-ACTION-DIGEST-DESIGN-20261118.md`

### 4.8 User experience, journeys and design synchronization

**Status:** first storefront/login/merchant surfaces SOURCE-CONFIRMED; complete target journeys DESIGNED / DRAFT.

Current source reconciliation identifies:
- Public storefront and login.
- Merchant dashboard and stockout route operations.
- Owner/developer surface with partial protected read functionality and placeholders.
- Customer order history and read-only order timeline.
- Supplier landing/entry only, without supplier business operations.

Target role journey architecture covers visitor, customer, merchant owner/staff, supplier, logistics, support, platform owner and AI agent. These are target journeys, not evidence that all workspaces exist.

Gaps:
- A route → server function → authorization → query/read model → UI state map must be complete.
- Supplier, delegated staff, support and full owner governance journeys remain incomplete.
- UI must represent pending, held, unknown, denied, stale and partial states from real contracts, not invented labels.
- Monetary screens require exact source currency/precision and authorized read models before implementation.
- Architecture-to-UI synchronization is a proposed PDSE capability, not an active autonomous UI propagation system.
- Design system and shared styles must have one serialized owner; RTL/LTR, accessibility, mobile and reduced-motion acceptance remain release requirements.

Main artifacts:
- `docs/SWENETR-ROLE-JOURNEYS-UI-SURFACE-ARCHITECTURE-20261113.md`
- `docs/SWENETR-UI-ROUTE-TO-SERVER-CAPABILITY-MAP-20261114.md`
- `docs/PDSE-ARCHITECTURE-TO-UI-SYNCHRONIZATION-CONTRACT-20261111.md`
- `docs/PDSE-DESIGN-SYSTEM-AND-UI-SYNCHRONIZATION-AUDIT-20261110.md`

### 4.9 Integrations, legal, operations and release

**Status:** target architecture DESIGNED; external integrations and release readiness BLOCKED / NOT ACCEPTED.

- External commerce, social, job, service, logistics, payment and government integrations are not established as live connectors.
- Every connector requires an explicit capability record: official API, approved partner, manual fallback or unavailable; with legal permission, cost, data scope, credentials, retries and audit.
- Payment collection, escrow, beneficiary payout, external refunds and disputes are not accepted as live.
- Country-specific legal, tax, privacy, agency and money-handling reviews remain required.
- Backup/restore readiness is separately documented but must be evidenced in the permitted environment.
- Public deployment and public access remain blocked until source/configuration/platform bindings, build, design, security, legal and authenticated acceptance gates are complete and the owner explicitly authorizes release.
- Free-first / EGP 0 cash budget remains the governing constraint.

## 5. What has actually been established versus what remains a design

| Domain | Source/design state | What must not be claimed |
|---|---|---|
| Brand and unified trade-network identity | Owner-directed vision recorded | Full global platform live |
| Initial storefront/auth/merchant flows | Partial source-confirmed implementation | Complete multi-role commerce OS |
| Order placement and recovery | Source safeguards and targeted tests exist | All D1 races and production failure modes proven |
| Product/inventory/routing | Partial source/schema/test coverage | Complete unified inventory and routing engine |
| Commission/referral/Association/TAHAWY | Significant code, schema and architecture work | Payout-ready or fully reconciled live money system |
| Currency provenance/FX | Detailed design and partial precision snapshots | Complete immutable currency release across every descendant |
| AI task/control plane | Contracts, validators, designs and isolated tests | Autonomous agents or production dispatch |
| Mission DAG | Canonical candidate design and persistence gap audits | Durable delegated mission runtime |
| Immutable AI policy | Candidate, V2 contracts, resolver and transaction designs | Approved/active policy release or V2 end-to-end persistence |
| UI journey architecture | Draft journey and surface contracts | Every role workspace implemented |
| PDSE | Advisory engineering design | Autonomous architecture-to-UI synchronization |
| Integrations/legal/release | Capability and governance designs | External provider or legal readiness |

## 6. Consolidated gap register

The following are the material architecture gaps to close. This list intentionally collapses duplicate audit/test documents into domain-level gaps rather than creating more workstreams.

| Gap ID | Gap | Dependency | Priority | Exit evidence |
|---|---|---|---|---|
| G-01 | One authoritative architecture/decision/evidence index; reconcile stale branch and status pointers | None | P0 | Current branch/HEAD/CI pointer; superseded items linked; no conflicting active queue |
| G-02 | Owner-reviewed core system context, bounded contexts, aggregate ownership and canonical IDs | G-01 | P0 | Frozen architecture baseline and decision register |
| G-03 | Complete identity, session, business membership, tenant/resource and privileged-actor boundary | G-02 | P0 | Endpoint × actor × resource authorization matrix and source evidence |
| G-04 | Canonical product/offer identity and inventory reservation/availability ownership | G-02 | P0 | Aggregate ownership map, lifecycle and writer/reader inventory |
| G-05 | One order/route/fulfillment/cancellation/return/recovery state machine | G-03, G-04 | P0 | Versioned state transitions, commands, invariants and rollback/readback contract |
| G-06 | Complete currency definition provenance and amount lineage | G-04, G-05 | P0 | Source artifact rights/hash, immutable release, full source-to-UI/export descendant map |
| G-07 | Commission, attribution, reserves, ledgers, Association, TAHAWY and reversal contracts | G-05, G-06 | P0 | Source-family matrix and exact conservation/eligibility/compensation proof plan |
| G-08 | Migration order, schema ownership, constraints/triggers and clean isolated replay | G-03 through G-07 | P0 | Reproducible clean replay and exact applied-migration inventory |
| G-09 | Cross-context command/query/event and audit/outbox semantics | G-02, G-05, G-07 | P0 | Versioned contracts, writer ownership and replay/deduplication guarantees |
| G-10 | Read-model, API, UI-surface and role-journey synchronization | G-03 through G-09 | P0 design; implementation later | Source-backed consumer map and accepted journey/state matrix |
| G-11 | Exact Worker/D1 concurrency, recovery, backup/restore and security acceptance | G-03 through G-09 | P0 | Exact environment, commands, commit, observed output and rollback evidence |
| G-12 | Mission DAG and immutable AI policy release integration | G-03, G-09, G-11 | P1 | Owner decisions, persistent grants/nonces/revocation/releases, end-to-end exact readback |
| G-13 | Supplier, staff, support and logistics operating domains | G-03 through G-05 | P1 | Separate approved domain contracts and authorized journeys |
| G-14 | External connectors, POS, barcode/QR, broad Store OS and opportunity modules | G-04, G-05, G-10, G-11 | P2/P3 | Legal/technical capability evidence, cost and release approval |

## 7. Reordered architecture execution plan

This is the proposed controlling order for the next phase. It is intentionally narrower than the full product vision.

### Phase A — Establish one trustworthy baseline

1. Use the current architecture branch as the review workspace only; do not integrate it into `main` until the semantic overlap inventory is complete.
2. Reconcile Master Plan, Architecture Governance, Architecture Execution Order, Execution Register, Error Triage and current branch/CI pointers.
3. Create one current ADR/decision index with statuses: approved, proposed, superseded, blocked.
4. Freeze the product system context, bounded-context ownership and canonical aggregate/identity vocabulary after owner review.

**Exit:** one authoritative baseline and one ordered queue; no conflicting active work pointers.

### Phase B — Close identity and commerce authority

5. Freeze person, account, business entity, membership, role, session, service principal and AI principal distinctions.
6. Complete endpoint-level authorization and tenant/resource ownership mapping.
7. Freeze canonical product identity versus merchant offer/listing identity.
8. Freeze inventory availability, reservation, consumption, release and restock ownership.
9. Freeze order lifecycle and one-active-route semantics, including stockout, consent, cancellation, return, refund, dispute and outcome-unknown recovery.

**Exit:** every core command has one owner, preconditions, idempotency/replay semantics, transaction boundary and readback rule.

### Phase C — Close financial truth before adding financial breadth

10. Close currency source-artifact and immutable currency-definition provenance.
11. Map every amount-bearing writer, ledger, descendant, read model, API, export and UI consumer.
12. Freeze order price/currency/precision/policy snapshots and exact-money transport rules.
13. Reconcile the 2.5% rate and 50/20/20/10 split, with separate registration and merchant transaction attribution.
14. Freeze allocation, reserve, held liability, Association, TAHAWY, reversal, compensation and reconciliation ownership.
15. Complete the read-only historical population scan and separate approval packet for retroactive 2.5% adjustments; never rewrite original financial facts.

**Exit:** complete source-family lineage and conservation contracts; no live payout or settlement is implied.

### Phase D — Prove persistence, recovery and security

16. Reconcile the entire migration chain, foreign keys, triggers, indexes, migration ordering and schema ownership.
17. Prove idempotency, concurrency, atomicity, rollback, ambiguous acknowledgement, exact readback and terminal-state replay in the correct local Worker/D1 environment.
18. Complete session, CSRF/origin, owner/tenant, rate-limit, direct-RPC and secret-boundary review.
19. Complete backup/restore and data-recovery acceptance.

**Exit:** exact commit and environment evidence for each required test layer; hosted/production claims remain separate.

### Phase E — Synchronize read models and user journeys

20. Map each frozen domain contract to server commands/queries, DTOs, routes, roles, screens, UI states, notifications and accessibility checks.
21. Preserve one source of truth and role-scoped projections; no UI may invent status, entitlement or authorization.
22. Implement only the first coherent supported customer and merchant journeys. Supplier/staff/support/owner expansion follows its own approved contracts.

**Exit:** every visible consequential action maps to an authorized command and every displayed fact to a scoped read model.

### Phase F — Resume subordinate AI and integration work

23. Reconcile Mission DAG and immutable policy-release architecture against the frozen identity, approval, task, audit and persistence contracts.
24. Resolve the owner decision on revocation effects before policy activation semantics are finalized.
25. Keep AI at read/prepare only until separate execution authorization and end-to-end evidence exist.
26. Add supplier/logistics/external connectors only after their domain and legal capability records are approved.

**Exit:** no autonomous dispatch, financial action, external publication or money movement without separate owner approval.

### Phase G — Release readiness

27. Complete legal, tax, privacy, consumer, commission, data-retention and provider reviews.
28. Complete responsive/mobile, Arabic/English, RTL/LTR, accessibility and design acceptance.
29. Complete authenticated end-to-end acceptance and production backup/restore readiness.
30. Obtain explicit owner release authorization. Until then, do not publish or expose a public production URL.

## 8. Scope-control rules for the next phase

To prevent unnecessary expansion:

- Do not create another architecture engine, analyzer, planner or generic framework while the current core contracts remain draft or unreconciled.
- Do not add more AI agents, capabilities, Mission DAG tables or policy lifecycle variants during Phase A–E unless a proven core security gap requires them.
- Do not expand a test matrix merely because more edge cases can be imagined. First map each existing test to a named invariant, source path and acceptance layer; remove duplicate test authoring only after proving the tests are redundant.
- Do not implement a domain because a UI placeholder or roadmap item exists.
- Do not add microservices, a message broker or a new paid service without evidence that the modular monolith cannot satisfy a concrete requirement.
- Keep read-only source audits and documentation reconciliation parallel where file ownership is separate. Serialize shared schema, financial writers, shared UI tokens and migration changes.
- Every new artifact must close a listed gap or replace/merge a duplicate artifact. Otherwise it is deferred.
- Update the product architecture and the affected UI/journey mapping together whenever a domain contract is actually frozen, consistent with the owner's architecture-to-UI synchronization direction.

## 9. Immediate next actions

1. Treat this document as the consolidated inventory and proposed priority reset.
2. Reconcile the stale branch/head references in the older execution-order document and make this inventory the linked current architecture checkpoint.
3. Build the single gap-to-source-to-contract-to-test-to-UI evidence matrix from existing artifacts; do not add new tests during this pass.
4. Close Phase A and Phase B architecture definitions before returning to detailed AI policy-release or Mission DAG work.
5. Revisit each test suite only after its owning invariant and execution layer are unambiguous.

## 10. Non-claims and authorization boundary

This review does not claim that the full architecture is complete, all source files or tests have been individually re-reviewed, all tests pass, hosted D1 behavior is proven, the repository is deployable, or any financial or AI execution path is production-ready.

No migration, production database write, financial activation, payout, reserve release, AI dispatch, branch merge/rebase, deployment, public publication or paid dependency is authorized by this document.

The official founding milestone remains **2026-10-01 — “ولادة الفكرة واختيار الاسم”**.


## 11. Follow-up evidence checkpoint — 2026-11-18

The original comparison in Section 3.1 was captured before the inventory and follow-up evidence documents were committed. A refreshed compare after the documentation-only work shows:

- `main`: `bd7f6a834b3f740dc40969461a0b5c6925824135`.
- Architecture branch HEAD at this checkpoint: `6a35e235a5e65c767ed7c02cfbd004e3251aede7`.
- Compare status: `diverged`; architecture branch **7,990 ahead / 60 behind**; merge base unchanged at `b1e08979cee61f11e893c2d81a5cc980ea30956b`.
- Exact-head combined status: `ci/circleci: verify = pending` for `6a35e235a5e65c767ed7c02cfbd004e3251aede7`.
- Additional evidence artifacts now linked from the execution register: core architecture evidence matrix, context registry reconciliation, and all-38 server-export actor/authorization matrix.
- These commits were documentation-only. No tests were run and no source/runtime, schema, migration, financial, AI-dispatch, merge or deployment behavior was changed.


## 12. Second-pass server write ownership evidence — 2026-11-18

The 38-export actor/authorization inventory has been extended by `docs/SWENETR-38-SERVER-EXPORT-DIRECT-SQL-AND-DELEGATED-WRITE-MAP-20261118.md`. This source-level pass distinguishes inline SQL from delegated persistence. It records the main cross-context write coordinators and explicitly identifies helper-owned paths for inventory restock, held referral reserve settlement, FX valuation and AI approval. The next closure step is not more feature work: it is exact helper predicate/transaction/readback inspection, then read-model DTO and migration linkage. No code/test/DDL/runtime changes are implied.


## 13. Current-source currency presentation correction — 2026-11-18

The historical 2026-11-09 currency read-model audit contained one finding that is now superseded on the reviewed architecture branch: merchant dashboard fulfilled sales are currently grouped by currency and precision in `merchant-dashboard-queries.ts`, rather than returned as one mixed-currency scalar. The grouping still lacks immutable currency-definition release ID, and `dashboard.tsx` still formats minor units by dividing by 100 with two fractional digits. The dashboard also returns customer contact and delivery-address fields under merchant scope; their operational purpose, staff-role visibility and retention need an explicit contract. See the current-source reconciliation addendum in `CURRENCY-PRECISION-READ-MODEL-PRESENTATION-AUDIT.md`.


## 14. Financial read-model and DTO closure checkpoint — 2026-11-18

Added `SWENETR-FINANCIAL-READ-MODEL-CURRENCY-AND-DTO-CLOSURE-20261118.md`. Current-source review confirms:
- persisted dashboard/owner monetary displays already use precision-aware formatting;
- merchant and owner aggregates still lack immutable currency-definition release identity;
- owner Budget Surplus access remains server-side owner-only and fail-closed;
- non-empty TAHAWY account summaries deliberately fail closed because the source book lacks trusted release identity;
- merchant dashboard response includes phone/address not rendered by the current dashboard UI, requiring DTO consumer mapping and data minimization.
No runtime or test execution is claimed.
