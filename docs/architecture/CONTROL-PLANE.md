# SWENETR Architecture Control Plane

**Status:** Owner-governed architecture baseline; documentation proposal on an isolated branch  
**Project origin:** 2026-10-01 — ولادة الفكرة واختيار الاسم  
**Last reconciled:** 2026-11-29

## 1. Vision

SWENETR is an AI-operated smart trade network connecting customers, merchants and suppliers. It discovers and coordinates alternative commercial routes so a sale can be completed when the first merchant cannot fulfill it. It is a commerce operating system, not merely a storefront or conventional marketplace.

The intended platform automates routine coordination through bounded AI agents while preserving owner authority, user choice, commercial transparency and deterministic control over money and legally sensitive actions.

Working identity: “Trade, intelligently connected / Every sale has a route.”

## 2. Non-negotiable principles

1. **Legal Route First — Execution Second.** Technical feasibility is not authorization. Map legal classification, licensing, contracts, consumer obligations, privacy, tax and payment boundaries before enabling a capability.
2. **No custody by default.** Do not hold, pool, transfer or control customer/merchant funds unless a separately approved and legally supported structure explicitly permits it. Prefer licensed payment partners with explicit responsibilities.
3. **Regulatory Firewall.** Unapproved stored-value, lending, investment, remittance, crypto/mining and other regulated paths remain unavailable.
4. **Deterministic money.** AI may explain, classify, reconcile and propose. It must not invent financial facts or directly alter balances. Financial effects require deterministic services, immutable evidence, idempotency and audit.
5. **Financial isolation.** Direct sale, vertical referral, horizontal transaction referral, Association, agency and future schemes have separate eligibility, allocation, ledger dimensions, reserves, reversals and settlement rules. No implicit stacking or cross-subsidy.
6. **Append-only accountability.** Corrections are new linked records; historical order, price, currency, commission and approval snapshots are not rewritten.
7. **Fail closed.** Missing, conflicting, stale or unverified evidence blocks the affected action or enters an explicit hold state.
8. **Owner authority.** Material changes to vision, architecture, financial policy, legal exposure, IP disposition, production activation or public release require explicit owner approval.
9. **Bounded AI autonomy.** Agents may suggest, prepare, analyze and test within scoped permissions. Production execution and irreversible/sensitive actions require explicit authorization and independently verifiable controls.
10. **Free-tools-first.** Prefer free/open-source and existing infrastructure; document necessity, alternatives and owner approval before recurring costs.
11. **No premature publication.** No public launch, production deployment or financial activation before build, design, legal and verification gates and an explicit owner command.
12. **Evidence-based status.** Proposed, documented, implemented, tested, hosted-verified and production-accepted are distinct states.

## 3. System actors

Human/business actors: Person/customer, merchant, supplier, business entity and authorized members, SWENETR owner/developer, licensed providers and professional reviewers.

Platform actors:
- Central AI orchestrator routes work and enforces policy; it is not the financial source of truth.
- Specialist agents handle bounded commerce, inventory, routing, support, accounting analysis, audit, compliance research, security and operations tasks.
- Deterministic domain services own identity/authorization, catalog, inventory, orders, fulfillment, referrals, commissions, ledgers, currency snapshots and audit.
- External adapters isolate payment, messaging, identity, reference-data and other provider contracts.

Read permission does not imply write permission. Agent approvals must bind the exact action, scope, version and evidence digest; revocation and replay behavior must be explicit.

## 4. Domain architecture and dependency order

1. Identity and access: authentication, contact channels, role assignments, scoped permissions, verification and consent.
2. Business entities: merchant/supplier profiles, evidence, branches, teams and delegated authority.
3. Product identity and catalog: exact specifications, canonical identity, currency definition and immutable listing snapshots.
4. Inventory: stock ownership, reservations, adjustments, availability and idempotent transitions.
5. Sales channels: store, POS, online, QR/barcode and approved external channels over one product/inventory identity.
6. Orders: immutable order facts, parties, price/currency/specification snapshots, lifecycle and cancellation evidence.
7. Fulfillment and alternative routing: sequential merchant route, next-hop referral, stockout evidence, bounded reroutes and route history.
8. Commercial policy: commission payer snapshots, launch gate, versioned allocation, eligibility and Association rules.
9. Financial records: canonical append-only journal, isolated entitlements, pending holds, Budget Surplus, reversals, reconciliation and settlement projections.
10. Experience layer: customer storefront, merchant workspace, owner control plane, responsive UI, localization and journeys.
11. AI orchestration: specialist agents, task runtime, capability registry, approvals, observability and recovery.
12. Evolution and expansion: controlled experimentation, new schemes, country-specific legal layers and future capabilities.

Downstream layers must not redefine authoritative facts or bypass upstream invariants.

## 5. Current approved commercial-policy baseline

### Ordinary sale
- Total commission: **2.50% of gross sale value**.
- Payer responsibility: **1.25% buyer + 1.25% seller**, calculated exactly in TAHAWY precision. Do not round the combined commission to a whole minor unit and allocate an odd remainder to either payer or Budget Surplus.
- Destination shares of total commission: **50% SWENETR project, 10% Merchant Association, 20% vertical registration referrals, 20% horizontal merchant transaction referrals**.
- Payer split is independent of destination allocation.
- Auction commission replaces ordinary-sale commission; it does not stack on top.

### Referral isolation
- Vertical referral is registration/referral-tree attribution and applies to customer and merchant registration paths under approved eligibility rules.
- Horizontal referral is merchant-to-merchant transaction routing only. Customer product suggestions do not create horizontal entitlements.
- The two pools are independent. Absence/ineligibility in one never transfers its share to the other.
- Verified absence, unverified evidence and eligible participation are distinct. Unverified evidence is held, not treated as confirmed absence.
- The executing merchant is excluded from horizontal referral reward. Route participants and roles must be persisted explicitly.

### Vertical referral allocation
- The vertical referral pool is 20% of the total commission and is independent of the horizontal pool.
- Customer and merchant registration/referral paths are distinct sides. When both are verified present, allocate 10% to each side. If one side is verified absent, the verified-present side may receive the full 20%. If both are verified absent, route the full vertical pool to vertical Budget Surplus. If either side is unverified, hold the full vertical pool pending evidence; do not infer absence.
- Within an eligible vertical tree, distribution proceeds root-to-leaf with weights 1:2:4:8...; a nearer eligible ancestor to the executing account receives a higher share. The executing principal is excluded. The exact eligible chain and immutable attribution evidence must be stored with the order policy snapshot.

### Horizontal merchant transaction referral
- The horizontal referral pool is 20% of total commission and applies only to merchant-to-merchant transaction routing. It is not a registration-code reward and customer suggestions do not qualify.
- A referring merchant must have at least three prior completed sales of the exact product before becoming eligible. The referred merchant must meet the same threshold to earn when later acting as a referring participant.
- A merchant may earn at most three horizontal entitlements for a product until restock restores eligibility. The executing merchant is excluded from referral rewards.
- Preserve the sequential route and participant roles. The original merchant cannot cancel or rewrite the route. Allow at most three reroutes; each reroute produces a restock notification. After the third reroute, remove the item from the merchant board and notify the relevant merchant.
- If no eligible horizontal claimant exists, the horizontal pool follows its own Budget Surplus rule; it never transfers to the vertical pool. Unverified evidence is held rather than treated as confirmed ineligibility.

### Commission launch gate
- Gate OFF: ordinary order placement and merchant acceptance may proceed, but no commission/payer/TAHAWY snapshot is created and fulfillment is blocked.
- Gate ON: the accepted order is activated in place under the applicable versioned policy. Do not create a replacement order.
- Historical snapshots remain immutable. Gate changes do not rewrite historical facts.

### TAHAWY and currency
- 100,000,000 TAHAWY units represent one smallest live-currency minor unit. TAHAWY is precision representation, not a separately spendable currency.
- Currency definitions and order snapshots are immutable and versioned. Product repricing affects future orders only.
- Currency conversion is a display aid for foreign-product prices, not a commission-reporting requirement or a way to change commission denomination.

## 6. Financial truth and ledger topology

The canonical append-only journal is the financial source of truth. Pending-vault rows, V4 referral rows, dashboard groupings and other read models are projections/evidence views unless an approved decision explicitly changes that status.

One economic event must not be posted twice through parallel “canonical” writers. Read-only reconciliation compares evidence one-to-one without inserting duplicate journal rows, funding entitlements, releasing reserves or settling balances.

Keep separate dimensions for project, Association, vertical referral, horizontal referral, agency/future schemes, Budget Surplus, and TAHAWY/source-currency evidence.

Every writer must define atomicity, idempotency, concurrency, immutable evidence, reversal semantics, reconciliation and audit identity before implementation.

## 7. Cross-document change propagation

An owner-approved architecture or financial-policy change must be recorded as a versioned decision and propagated to all affected artifacts in the same work package:
1. Knowledge Base/source-of-truth index;
2. Architecture baseline and domain specifications;
3. Master Plan and dependency graph;
4. Roadmap, priorities and release gates;
5. Business Model and economic flows;
6. IP Registry and ownership/licensing impact;
7. Changelog and supersession history;
8. UI design system, role-specific screens and user journeys;
9. API, event, data and migration contracts;
10. test matrix, acceptance criteria and operational runbooks.

This is a governance requirement, not a claim that automated synchronization exists. Until automation is implemented and verified, every work package must include an impact checklist and trace links. Superseded records remain visible as history.

## 8. Change lifecycle and approval boundaries

Idea → impact analysis → proposed decision → owner approval → versioned decision record → cross-artifact propagation → prioritized work packages → implementation → tests → exact-head CI/device/hosted verification → release authorization.

AI may prepare analysis, alternatives, diagrams, tests and implementation proposals. Only the owner approves material architecture, business-model, financial-policy, IP or release changes. Design approval is not implementation; passing tests is not legal approval; merging is not deployment or public launch.

## 9. Status vocabulary

| Status | Meaning |
|---|---|
| Proposed | Described, not approved |
| Owner-approved | Explicit approval exists |
| Documented | Written in canonical records |
| Implemented | Source/schema/UI change exists on a named commit |
| Tested | Relevant test executed with recorded result |
| CI-verified | Exact commit has a successful named CI check |
| Environment-accepted | Required device/hosted behavior verified |
| Production-authorized | Separate legal, operational and owner release gates passed |

Never infer a later status from an earlier one.

## 10. Current exclusions and open boundaries

- README states full application source migration from the current Higgsfield project is incomplete. Do not describe this repository as deployable until source, configuration and platform bindings are migrated and tested.
- This document authorizes no production migration, real-money collection, custody, payout, reserve release, settlement, deployment or public launch.
- AI Evolution Engine, customer commerce platform, customer AI agent, Buy Anywhere, C2C marketplace, digital-currency/mining ideas and country expansion remain dependency-gated future capabilities.
- Legal research is a design gate, not legal advice or regulatory approval.

## 11. Official chronology

The official first event remains **2026-10-01 — Birth of the idea and choosing the name (ولادة الفكرة واختيار الاسم)**. Later milestones must not overwrite this origin.

## 12. Immediate architecture queue

1. Establish canonical source-of-truth index and document ownership.
2. Reconcile domain boundaries and dependencies against the actual source tree after source migration evidence exists.
3. Convert approved capabilities into traceable work packages with acceptance criteria and blocked dependencies.
4. Map design/UI/journey impact across customer, merchant, supplier, business and owner experiences.
5. Define agent capability/approval matrix and control-plane audit model.
6. Reconcile business-model, IP and country/legal artifacts with the current approved policy.
7. Prioritize implementation only after the architecture contracts are stable.
