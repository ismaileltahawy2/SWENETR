# SWENETR Multi-Agent Operating Architecture and Integrated Execution Blueprint

**Date:** 2026-11-15  
**Status:** Target architecture and ordered implementation contract; not a statement of deployed capability.  
**Scope:** Product agents, central orchestration, domain authority, human governance, recovery, and cross-agent coordination.

## 1. Architectural intent

SWENETR is designed as an AI-operated Smart Trade Network. Agents coordinate commerce journeys and business support while existing domain services remain the only authorities allowed to mutate their owned records. The architecture must feel like one coherent operating system to each user category without turning the orchestrator into a privileged database operator.

The system is not a collection of independent chatbots. It is a governed multi-agent operating model with one orchestration and intent-resolution layer; role- and domain-scoped specialist agents; shared, versioned capability and policy contracts; durable task, event, result, approval and audit evidence; domain-owned command adapters for future state changes; and independent assurance and recovery controls.

This document consolidates the existing AI control-plane, journey/recovery, command-readiness, dependency-boundary and core commerce ownership findings. It does not authorize a new command, permission, writer, migration, financial rule, production binding or deployment.

## 2. Agent topology

### 2.1 Central orchestration agent

The orchestrator:
1. Resolves the authenticated actor, active role, tenant and requested outcome.
2. Converts natural-language intent into a typed mission with explicit scope, constraints and success criteria.
3. Decomposes the mission into bounded tasks and selects specialist capabilities.
4. Builds a dependency graph and sequences tasks without violating domain ownership.
5. Requests clarification or human approval only at a genuine policy/decision gate.
6. Aggregates specialist results into one consistent user-facing outcome.
7. Records correlation, provenance, blockers, recovery state and completion evidence.

The orchestrator is a coordinator, not a superuser. It must not receive direct D1 access, generic SQL execution, unrestricted server-function invocation, or implicit inheritance of owner/admin powers. It cannot approve its own proposals or silently widen a specialist's scope.

### 2.2 Specialist agent families

| Agent family | Primary responsibility | Data/authority boundary | Delivery phase |
|---|---|---|---|
| Customer Commerce Agent | Product discovery, comparison, purchase planning, own-order timeline and issue explanation | Public projections and authenticated customer's own resources | MVP read/prepare |
| Merchant Operations Agent | Store operations guidance, listing preparation, order workflow explanation and stockout alternatives | Own merchant/entity scope; no implicit inventory/order writes | MVP read/prepare; later narrow commands |
| Supplier Coordination Agent | Supplier onboarding preparation, offer comparison and product/availability evidence collection | Preparation-only supplier workspace until supplier domain contracts exist | Later phase |
| Product & Catalog Agent | Canonical product matching, product information quality and listing readiness | Read projections; canonical identity review remains privileged human control | MVP read/prepare |
| Inventory & Availability Agent | Availability projections, restock/stockout analysis and route eligibility explanation | Inventory domain owns stock quantity and restock writes | Later phase |
| Order & Fulfillment Agent | Explain order state, route progress, fulfillment blockers and next steps | Order/fulfillment writers retain atomic transaction ownership | Later phase |
| Referral & Network Agent | Explain eligible merchant routes and referral attribution | Route and entitlement rules remain domain/database enforced; no customer horizontal referrals | Later phase |
| Finance & Accounting Agent | Read financial summaries, reconcile held accruals and flag discrepancies | Read-only by default; no reserve release, payout, settlement or currency movement | Restricted later phase |
| Legal & Compliance Agent | Identify jurisdictional, identity, product, contractual and regulatory gates | Advisory and evidence preparation only; no legal certification or autonomous policy override | Future vision |
| Independent Assurance Agent | Reconcile evidence, challenge decisions and produce exception reports | Separate read-only identity; cannot edit the books it audits | Later governance phase |
| Owner Executive Agent | Present project performance, risks, priorities and policy proposals | Owner-only data and policy actions remain separately authenticated and explicitly approved | Restricted owner workspace |

Specialist agents are logical roles. They do not imply separate deployed services, independent credentials, or implemented product modules until implementation evidence establishes them.

### 2.3 Human-facing experience

Each user category sees a direct interface appropriate to its active role. The orchestrator maintains a coherent mission across those interfaces, while the server independently revalidates every request. Switching a UI role does not grant authority; account identity, active role assignment, verification, tenant and resource ownership remain separate checks.

## 3. Shared agent contract

Every agent task must carry a validated, versioned envelope containing task ID, parent task ID and correlation ID; authenticated principal and tenant identity derived server-side; intent, bounded capability IDs and read/prepare/execute mode; explicit resource type, resource ID and tenant scope; expected resource version where relevant; policy version, idempotency key, creation time and expiry; and provenance references for user input and upstream task results.

Unknown fields, caller-supplied actor identity, arbitrary action names, dynamic SQL, unbounded resource selectors and untyped tool arguments are rejected. Child tasks inherit only the minimum necessary scope and never inherit authority by implication.

A result identifies its producing task/capability, source resources, observation time, policy version, confidence/limitations, and whether side effects occurred. Read/prepare results state sideEffectsPerformed=false. A specialist may report a blocker; it may not invent a substitute permission to bypass it.

## 4. Mission and task lifecycle

1. **Intent received:** bind to authenticated actor, active role and requested outcome.
2. **Intent normalized:** produce typed goal, constraints, success criteria and explicit exclusions.
3. **Policy preflight:** classify data sensitivity, risk, domain owner and required human decisions.
4. **Plan composed:** build a dependency DAG of specialist tasks and exact resource scopes.
5. **Task authorized:** capability registry permits only the declared read/prepare/execute mode.
6. **Task executed:** specialist uses approved adapters and cannot cross domain write ownership.
7. **Evidence persisted:** store immutable task events and bounded result with provenance.
8. **Independent checks:** validate invariants and reconcile outputs where risk requires it.
9. **Human gate:** obtain explicit approval bound to the exact manifest, resource/version, policy and expiry.
10. **Domain command:** only if a complete command is registered and enabled, invoke its domain-owned adapter.
11. **Readback and reconciliation:** verify exact persisted outcome and invariants.
12. **Mission closed or recovered:** report completed, partially completed, blocked, failed or awaiting-human-action without overstating success.

Existing task-state migrations and read/prepare workflows provide part of this foundation. The full mission DAG, cross-agent scheduler, executable command path and independent assurance runtime are target capabilities, not claims of current implementation.

## 5. Authority and write ownership

- AI orchestration owns mission decomposition and coordination, not commerce data.
- Capability policy owns permission decisions, not business state.
- Task/manifest/approval ledgers own workflow evidence, not the underlying commercial transaction.
- Product, inventory, order, fulfillment, route, referral, Association, commission, TAHAWY, FX and Budget Surplus domains retain their authoritative writers.
- Authentication/session services derive the actor; no client or model payload may nominate the actor.
- Human approval is evidence for a specific immutable proposal; it is not execution.
- Approval consumption is a one-time workflow transition; it is not a generic dispatcher.
- Independent assurance reads evidence and raises exceptions; it cannot rewrite source ledgers.
- Owner and AI-admin privileges are separate identities and scopes; neither role implies the other.

High-impact actions remain deny-by-default: canonical identity verification, price/stock changes, order placement/cancellation/fulfillment, route creation, commission allocation, reserve reclassification/release, referral settlement, Association awards, TAHAWY claims, FX settlement, owner-policy changes, public publication and production deployment.

## 6. Cross-agent coordination and consistency

Agents communicate through typed task requests and persisted results, not direct calls into one another's private implementation modules. Each dependency edge is classified as source-confirmed, target-proposed or unresolved; conceptual context links are not source imports or transaction ownership.

A mission plan declares dependencies and permitted parallelism; uses one authoritative writer for each aggregate transition; avoids concurrent commands against the same resource/version unless the domain explicitly supports it; carries stable correlation and idempotency keys across retries; treats a timeout after a possible side effect as an unknown outcome, not proof of failure; reconciles exact readback before retrying; preserves immutable commercial, currency and policy snapshots on historical orders; and stops downstream tasks when an upstream invariant or human gate fails.

No cross-domain distributed transaction is assumed. Where a workflow spans multiple domain transactions, use explicit stages, durable evidence, compensating actions only where a domain-owned compensation contract exists, and visible partial-completion status.

## 7. Safety, privacy and independent assurance

- Tenant isolation is enforced at server and query boundaries, not merely in agent prompts.
- Public projections expose only explicitly allow-listed aggregate/display fields.
- Customer and merchant agents receive only their own scoped resources.
- Supplier preparation cannot create offers, stock, orders or commercial commitments.
- AI-admin audit access is distinct from owner financial access.
- Audit records are append-only and tied to authenticated actors and immutable digests.
- The assurance agent uses a separate read-only principal and records findings without mutating source books.
- Critical/financial actions require domain-specific risk policy and explicit human approval; some actions remain unavailable to general agents.
- External legal, identity, regulatory and payment integrations require separate evidence and approval; their existence must not be inferred from an internal placeholder.

## 8. Recovery and exception handling

- Read/prepare tasks may replay exact completed results and may repair a persisted result's interrupted terminal transition without rerunning the adapter.
- An ambiguous command acknowledgement triggers authoritative readback using the original idempotency key.
- An executing command must not be automatically timed out and retried if its side-effect outcome is unknown.
- Stale resource versions require replanning and a new manifest, not mutation of an old approved proposal.
- Expired or revoked sessions fail closed.
- Approval/manifest digest mismatch, tenant mismatch, role mismatch, scope mismatch or policy-version mismatch blocks execution.
- Compensation is allowed only through a persisted, domain-owned reversal workflow with exact source linkage; arithmetic helpers and test fixtures are not operational reversal capability.

## 9. Implementation sequence and release gates

| Sequence | Work package | Required evidence before advancing |
|---|---|---|
| A | Close current read/prepare transport, role, tenant and result/event/audit isolation | Exact-head Worker/RPC CI; adversarial cross-tenant tests; no-write assertions |
| B | Close task/manifest/approval evidence integrity and session boundaries | Exact-head CI; digest binding; append-only evidence; expired/revoked session denial |
| C | Build complete mission envelope, dependency planner and specialist task contract | Schema tests; parent/child scope tests; cycle and stale-result handling; no authority inheritance |
| D | Implement orchestration and specialist coordination over existing read/prepare adapters | End-to-end customer/merchant/supplier journeys; provenance and partial-result tests |
| E | Add independent assurance read model and exception workflow | Separate identity, read-only enforcement, reproducible reconciliation and non-mutation tests |
| F | Evaluate one low-impact domain-owned command as a standalone vertical slice | Owner-approved contract; strict schema; fresh first-primary read; idempotency; atomic writer; audit; recovery; adversarial CI |
| G | Expand commands by domain and risk class, never by broad agent privilege | Separate approval and release gate for each domain command; exact-head CI and human review |
| H | Integrate external identity, legal, compliance, payments or regulated providers only when justified | Provider contract, security/legal review, cost assessment, failure model and explicit owner approval |

The existing notifications.mark-own-read idea remains only a candidate pilot from the command-readiness decision. It is not registered, implemented or approved for execution. Do not treat it as an implicit next command.

## 10. Acceptance criteria for a coherent agent operating system

The system is not end-to-end complete until:
1. every user-facing journey maps to an authenticated principal, active role, capability and bounded resource scope;
2. the orchestrator decomposes and coordinates multi-agent work without gaining domain write authority;
3. every task/result has durable provenance, correlation, policy version and explicit side-effect status;
4. specialist outputs are validated and reconciled before being presented as facts;
5. every state-changing command has a domain owner, strict schema, fresh authorization/version check, idempotency and exact readback;
6. human approval is bound to the exact immutable proposal and cannot be forged, replayed or self-approved;
7. ambiguous outcomes recover without duplicate side effects;
8. independent assurance detects discrepancies without changing source ledgers;
9. financial, identity, owner, publication and deployment operations remain separately governed;
10. all release claims cite exact-head CI/test evidence and distinguish local fixture coverage from production acceptance.

## 11. Current implementation status

**Source-supported foundations:** read/prepare capability registry; AI task ledger and state transitions; result persistence/recovery; action-manifest and approval evidence contracts; execution-plan persistence; admin audit/read surfaces; selected Worker/RPC role and tenant isolation tests.

**Not established as operational:** central mission DAG scheduler; complete specialist agent runtime; non-empty executable command registry; domain command dispatcher; cross-agent execution orchestration; independent assurance runtime; external identity provider; production AI execution configuration.

**Hard exclusions:** no generic SQL executor, no direct AI D1 access, no arbitrary commerce server-function dispatch, no payout/reserve release/live-currency movement, no autonomous owner-policy changes, no public publication or production deployment.

## 12. Change and verification record

- This artifact consolidates and orders target architecture from existing source and documentation evidence.
- Documentation-only change. No runtime source, database schema/migration, capability grant, financial policy, ledger, payout, production binding, deployment or public publication changed.
- The exact-head CI result recorded for Pass 29 is evidence for the current branch commit only; it does not establish production D1 state or executable agent dispatch.


## Integration with the detailed agent catalogue and mission planner — 2026-11-15

The normative specialist contracts and acceptance evidence are further specified in [SWENETR-AGENT-CONTRACTS-COORDINATION-AND-ACCEPTANCE-CATALOGUE-20261115.md](./SWENETR-AGENT-CONTRACTS-COORDINATION-AND-ACCEPTANCE-CATALOGUE-20261115.md). That catalogue expands the logical specialist family count to 13 by adding Marketing and Growth Agent and Administrative and Technical Agent to the 11 families summarized in this blueprint. Their allowed inputs, outputs, dependencies, forbidden actions and acceptance criteria are governed by the catalogue.

The deterministic mission envelope, role/policy preflight, graph limits, topological layers, retry classifications, result synthesis, observability and emergency-stop design are specified in [SWENETR-MISSION-PLANNER-ORCHESTRATION-RUNTIME-SPEC-20261115.md](./SWENETR-MISSION-PLANNER-ORCHESTRATION-RUNTIME-SPEC-20261115.md). The [agent delegation and mission DAG supplement](./SWENETR-AGENT-DELEGATION-MISSION-DAG-AND-ORCHESTRATION-SPEC-20261115.md) narrows its focus to parent-child delegation, grant scope attenuation, persistence gaps and explicit dependency-readiness semantics. These documents are complementary: reuse existing task/plan/result/approval ledgers where sufficient; do not create parallel ledgers or schedulers for the same responsibility.

**Fail-closed dependency rule:** a policy-skipped predecessor is not treated as success by the current plan schema. Its required dependents remain blocked. Optional-edge semantics may be introduced only through an explicit, validated edge contract; they must not be inferred from a skip outcome. A recorded human approval can satisfy a workflow dependency but never substitutes for a command-specific authorization and domain execution gate.
