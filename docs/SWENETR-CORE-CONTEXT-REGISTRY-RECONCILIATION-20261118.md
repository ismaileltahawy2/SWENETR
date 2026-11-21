# SWENETR — Core Bounded-Context Registry Reconciliation

**Date:** 2026-11-18  
**Status:** Reconciliation proposal; owner review required before freezing IDs or contracts  
**Parent:** `SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md`  
**Evidence matrix:** `SWENETR-CORE-ARCHITECTURE-EVIDENCE-MATRIX-20261118.md`

## 1. Why this reconciliation is necessary

The core architecture baseline describes 15 logical bounded contexts. The aggregate catalogs and related documents use a slightly different grouping: Governance & Trust appears as an owner of approval evidence and as a logical plane, while supplier workspace and independent assurance are split or grouped differently across documents. The aggregate reconciliation explicitly warns against treating a numeric context count as an invariant before a canonical registry exists.

This document resolves terminology and records the remaining decisions. The source JSON `schemas/swenetr-core-bounded-context-registry-v1.json` contains **16** candidate context records; the core architecture baseline's table contains **15** contexts. Their union produces the **17 provisional rows** below because the baseline includes Read Models & Experience while the JSON registry includes Governance & Trust as a context. This is a reconciliation count only, not an approved architecture invariant. It does **not** authorize code/schema changes or turn target contexts into implemented modules.

## 2. Normalized candidate registry

The following is a normalized working registry using stable provisional IDs. IDs are documentation keys only and must not be copied into database names, public APIs or runtime constants before owner approval.

| Provisional ID | Canonical context name | Primary aggregate families | Evidence / current state | Registry disposition |
|---|---|---|---|---|
| CTX-01 | Identity & Access | Person Account, Session, Business Membership, scoped grants | Partial: users/sessions and current role/session guards; membership model target | Candidate |
| CTX-02 | Merchant & Business Workspace | Business Account, Merchant Workspace, locations and operating profile | Partial: merchant profile/role paths; legal business and staff lifecycle target | Candidate |
| CTX-03 | Supplier Workspace | Supplier Workspace, supplier verification and supply capabilities | Partial: supplier landing and AI preparation only; commercial lifecycle absent | Separate-context proposal; owner review |
| CTX-04 | Product & Catalog | Canonical Product Identity, Product Listing, channel listing references | Partial: products handlers and canonical identity helper; product row still combines listing/price/stock facts | Candidate |
| CTX-05 | Inventory & Availability | Inventory Position, Stock Reservation, replenishment/restock | Partial: stock on products, conditional decrement and restore, restock evidence | Candidate |
| CTX-06 | Demand & Customer | Customer profile/consent, Demand Request | Partial: customer/order data; full demand aggregate target | Candidate |
| CTX-07 | Order Management | Order, Order Line Snapshot, Order Event | Partial: orders, state guards, snapshots and event history | Candidate |
| CTX-08 | Route & Fulfillment | Route Chain, Route Hop/Attempt, Fulfillment Evidence | Partial: stockout route chains/hops/snapshots; broad fulfillment lifecycle target | Candidate |
| CTX-09 | Pricing & Currency | Currency Definition Release, Price Snapshot, FX Quote Snapshot | Partial: numeric precision snapshots and conversion helpers; immutable definition-release lineage incomplete | Candidate |
| CTX-10 | Attribution & Commission | Registration Attribution, Transaction Attribution, Commission Policy/Allocation | Partial: ancestry, route participation, commission allocations and policy guards | Candidate |
| CTX-11 | Financial Ledger & Settlement | Ledger Posting, Reserve Case, Settlement Instruction | Partial: multiple ledgers and held reserves; payout/settlement remains future and gated | Candidate |
| CTX-12 | TAHAWY & Association | TAHAWY Entry/Claim, Association Cohort/Pairing | Partial: source entries, claims and conservation helpers | Candidate |
| CTX-13 | Governance & Trust | Owner Policy, Human Approval, consent, emergency stop, revocation evidence | Cross-cutting plane in baseline; approval evidence exists in AI control plane; broader governance registry target | Open grouping decision |
| CTX-14 | Intelligence & Agent Orchestration | Agent Task/Run, Proposal, Execution Plan, Delegation | Partial: read/prepare task governance; dispatch disabled | Candidate |
| CTX-15 | Integration Gateway | Connector Capability, External Event receipt | Target only; no broad live provider capability established | Candidate |
| CTX-16 | Read Models & Experience | Role-scoped projections, search, dashboard and notification projections | Partial: selected customer/merchant queries and UI routes | Candidate |
| CTX-17 | Independent Assurance | Audit Record, reconciliation case, anomaly/second-level review | Partial: domain audit evidence exists; independent assurance aggregate target | Separate-context proposal; owner review |

**Important:** This table deliberately does not force the count to 15. It exposes the grouping differences. CTX-13 is a candidate governance context or a cross-cutting capability owned by explicit contexts; CTX-03 and CTX-17 may be separate contexts or bounded subdomains within broader contexts. Until these choices are approved, all IDs remain provisional and no numeric context count is an invariant.

## 3. Cross-document reconciliation

The JSON registry is version 0.1.0 with 16 context records and 50 untyped dependency declarations. The separate dependency-cycle audit reports 12 reciprocal pairs and two non-trivial strongly connected components (a 10-node commerce/identity/financial cluster and a Governance & Trust ↔ Independent Assurance pair). Those cycles belong to the untyped conceptual dependency arrays; they do not prove source import cycles and must not be used as an extraction/topological order. A future registry revision must classify each edge as query_contract, command_request, event_evidence, workflow_coordination, policy_authorization, shared_kernel or conceptual_relation, with source evidence and transaction semantics.

| Source document | Existing grouping | Reconciliation |
|---|---|---|
| Core Architecture Baseline v0.1 | 15 contexts; Governance & Trust appears as a plane, not a row in the bounded-context table | Preserve its 15-row target as a historical proposal; do not silently rewrite the count |
| Core Aggregate Catalog | Human Approval owned by Governance & Trust; Supplier Workspace separate; Independent Assurance separate | Treat approval authority and assurance as distinct ownership questions, not automatically part of AI |
| Canonical Entity & Aggregate Catalog | Mixes Governance & Trust ownership with identity, financial and agent aggregates | Preserve aggregate-level owner distinctions; avoid implying a deployable service per aggregate |
| Core Aggregate Catalog Reconciliation | Explicitly says context count is unresolved and depends on Supplier Workspace / Independent Assurance grouping | This reconciliation is the current candidate map, not a frozen decision |
| Core Command Write Ownership Matrix | Uses cross-context command coordinators for placeOrder/updateOrderStatus | A transaction coordinator may span owners; it does not collapse their write authority |

## 4. Proposed ownership rules

1. Identity & Access owns authentication, account/session and membership authorization. It does not own legal business profile facts.
2. Merchant & Business Workspace owns merchant/business operating profile. Supplier commercial capabilities remain unimplemented until supplier ownership is approved.
3. Product & Catalog owns canonical product identity and seller listing facts. It does not own available stock quantity.
4. Inventory & Availability owns stock position, reservations, replenishment and restock epochs. Existing `products.stock` remains the current implementation fact until an approved migration changes it.
5. Order Management owns order identity, immutable commercial snapshot and order lifecycle. It coordinates, but does not absorb, route or financial facts.
6. Route & Fulfillment owns route chain/hop and fulfillment evidence. It cannot rewrite order commercial snapshots or financial attribution.
7. Pricing & Currency owns source definitions, precision and price/FX snapshots. It does not own commission allocation or ledger balances.
8. Attribution & Commission owns eligibility evidence and commission calculation/allocation. It does not execute settlement.
9. Financial Ledger & Settlement owns source-family postings, held liabilities, reversals, compensation and future settlement instruction lifecycle. A held amount is not payout.
10. TAHAWY & Association owns separate non-cash TAHAWY and exact-product Association source families. It does not operate a live-currency wallet.
11. Intelligence & Agent Orchestration owns task/proposal/plan records, never authoritative commerce or financial facts.
12. Integration Gateway owns connector capability and external-event evidence, never internal business policy.
13. Read Models & Experience owns projections and journeys, never protected state transitions.
14. Governance & Trust must own explicit approval/policy evidence if it is modeled as a context; otherwise each protected context must own its approval enforcement and reference a central policy/approval service contract. This is unresolved.
15. Independent Assurance must not self-approve a financial or privileged action. Whether it is a separate context or a cross-cutting function remains unresolved.

## 5. Owner decisions required before registry freeze

These are genuine domain-boundary decisions, not implementation details. They are intentionally left open:

- **D-CTX-01:** Is Supplier Workspace a separate bounded context at launch, or a subdomain of Merchant & Business Workspace until supplier procurement/fulfillment exists?
- **D-CTX-02:** Is Governance & Trust a bounded context with its own approval/policy aggregates, or a cross-cutting plane whose records are owned by the relevant domain contexts?
- **D-CTX-03:** Is Independent Assurance a separate bounded context, or a cross-cutting assurance capability with independently controlled records?
- **D-CTX-04:** Is Read Models & Experience one context, or should notifications/messaging have a separate owner once delivery channels become operational?
- **D-CTX-05:** Does Attribution & Commission remain one context with two separate attribution families, or should registration ancestry and transaction-route attribution become separate contexts? The source families must remain separate either way.
- **D-CTX-06:** Is TAHAWY & Association one context because of current shared source conservation, or should Association be separately owned while TAHAWY remains its own non-cash ledger?
- **D-CTX-07:** What is the initial launch boundary for Business Account and mandatory business membership versus an individual merchant workspace?

No implementation should guess these decisions. Existing source behavior remains the current behavior until a separately approved contract and migration plan exists.

## 6. What can proceed without those owner decisions

The following source-evidence work is safe and useful without choosing the open boundaries:

- Complete the endpoint-to-actor/resource authorization matrix using existing server entrypoint and direct-caller inventories.
- Finish the command/write/read owner map for the five already selected core commands.
- Map every existing migration/table to current writer and reader evidence.
- Mark UI capabilities as present, partial, placeholder or absent using direct route imports only.
- Consolidate duplicates and stale status pointers in documentation while preserving dated history.

## 7. Exit criteria for Phase A

The registry may be marked **FROZEN** only when:
1. Every context has a stable approved ID, canonical name and explicit ownership statement.
2. Every aggregate root has exactly one owner.
3. Every current authoritative table has one writer owner, with cross-context coordinators explicitly distinguished from owners.
4. Every command/query/event has a context owner and versioning/idempotency semantics.
5. Cross-context dependencies are acyclic or have an explicitly approved orchestration boundary.
6. Open owner decisions above are resolved or formally deferred with an agreed launch scope.
7. The UI/role-journey map is updated to reflect the approved context ownership.

Until then, this registry is **PROPOSED / NOT FROZEN**.

## 2026-11-21 — typed dependency worklist structural reconciliation

A deterministic structural audit compared the provisional registry `schemas/swenetr-core-bounded-context-registry-v1.json` with the companion typed draft `schemas/swenetr-core-context-dependency-edges-v1-draft.json` and its edge schema.

Observed results:
- Registry: 16 candidate context IDs; canonical context count remains unfrozen.
- Typed worklist: exactly 50 edges, matching its declared count; all 50 `from` and `to` IDs resolve to registry candidates; all 50 endpoint pairs are unique.
- Evidence status counts match the worklist header: 34 `source_confirmed`, 10 `target_proposed`, and 6 `unresolved`.
- Edge-kind counts: 15 `conceptual_relation`, 10 `query_contract`, 6 `policy_authorization`, 6 `workflow_coordination`, 4 `event_evidence`, 3 `command_request`, and 6 `unclassified`.
- Transaction-scope counts: 19 `none`, 15 `same_database_atomic`, and 16 `unresolved`.
- All six unresolved edges retain an explicit owner action and unresolved transaction scope. All source-confirmed edges have at least one evidence reference and explanatory notes; all target-proposed edges retain owner actions.
- No structural validation issue was found in these checks.

**Interpretation and limits:** the typed draft is the classified companion to the registry's legacy untyped `dependencies` arrays; it does not rewrite or supersede those arrays. Its 34 source-confirmed labels remain claims tied to the historical evidence references in the draft and do not establish current-HEAD source revalidation, runtime behavior, a source-code import DAG, or permission to extract modules. The six unresolved edges remain owner-decision gates. The two previously reported conceptual strongly connected components are not to be removed by deleting contexts or guessing dependency direction. Do not derive an execution/topological order from the untyped arrays or the conceptual graph.

**Disposition:** G-02 remains PROPOSED / NOT FROZEN. This was a read-only structural audit; no context ID, dependency edge, source, schema, migration, test, owner decision or runtime behavior was changed.
