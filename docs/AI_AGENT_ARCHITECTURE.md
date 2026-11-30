# SWENETR AI Agent Architecture — Foundation v1

**Status:** Proposed implementation specification  
**Project milestone preserved:** “ولادة الفكرة واختيار الاسم” — 1 October 2026  
**Scope:** Design foundation only. This document does not claim that agents are deployed or connected to production.

## 1. Objective

Build a modular, auditable Multi-Agent Commerce & Business OS for SWENETR. Agents coordinate commerce work across merchants, customers, suppliers, and business operators while protecting customer data, merchant data, inventory, orders, and financial records.

The architecture must support a zero-budget starting point: begin with deterministic business services and clearly separated agent roles; use an available model only where it adds value. Do not require one paid model or one independent model per agent.

## 2. Proposed agent registry

| ID | Agent | Primary responsibility | Initial priority |
|---|---|---|---|
| ORCH-01 | Central Orchestrator | Classify intent, create a task plan, route work, enforce role boundaries, collect results | P0 |
| ROUTE-01 | Alternative Sales Route Agent | Propose eligible fallback paths when a product, supplier, merchant, or order path fails | P1 |
| ASSURE-01 | Independent Review & Safety Agent | Challenge high-impact recommendations, check policy compliance, detect conflicts, request human approval | P0 |
| MERCH-01 | Merchant Operations Agent | Assist with product listings, stock exceptions, store operations, and channel workflows | P2 |
| FIN-01 | Accounting & Reconciliation Agent | Explain sales, fees, commissions, costs, and discrepancies using authoritative calculation services | P2 |
| ORDER-01 | Customer & Order Support Agent | Explain order state, collect missing details, draft customer communications, and route exceptions | P2 |
| LEGAL-01 | Trade & Compliance Research Agent | Identify jurisdiction-specific questions, summarize sourced requirements, flag uncertainty, and refer high-risk cases | P3 |
| EXEC-01 | Executive AI Office | Summarize cross-functional status and recommend actions; cannot override controls or directly mutate production data | P3 |

Priorities are implementation order, not promises of availability. The first deliverable is a testable contract and orchestration skeleton, not a claim that every agent already exists.

## 3. Architecture principles

1. **One task envelope:** Every agent receives a structured task with an ID, actor role, goal, allowed tools, data scope, risk level, deadline/limits, and required output schema.
2. **Least privilege:** An agent can access only the data and tools required for its role. Customer and merchant scopes must be enforced by backend services, not by prompt wording alone.
3. **Business logic is authoritative:** Prices, inventory, commission (currently proposed as 1% of gross sale value for eligible SWENETR-system sales), order state transitions, and accounting totals must be calculated/validated by deterministic services. The model may explain them, not invent or override them.
4. **No direct high-impact actions:** No agent may independently transfer funds, change balances, delete important records, confirm a sale, cancel/refund an order, change legal identity, or alter permissions. Use explicit authorization and approved application services.
5. **Review by risk:** Low-risk read-only assistance may complete directly. Actions that change customer-visible state, stock, orders, money, legal/compliance status, or account access require policy checks and the appropriate approval.
6. **Independent assurance:** The review agent should use separate checks and evidence where possible; it must not simply repeat the first agent's answer. For financial values, compare against deterministic calculations and source records.
7. **Traceability:** Record task ID, agent/version, input references (not unnecessary personal data), tool calls, evidence, output, policy decisions, approvals, and errors. Never log secrets or full payment credentials.
8. **Fail safely:** If data is missing, tools fail, evidence conflicts, or confidence is insufficient, stop and ask for clarification or human review instead of guessing.
9. **Provider independence:** Keep the orchestrator and business rules separate from any model vendor so the system can switch to a free or self-hosted option later.
10. **No automatic external publishing:** Agent documentation or code changes must not trigger a production deployment or public gallery publication without a separate explicit decision.

## 4. Shared task contract

Each agent task should carry these conceptual fields:

- `task_id`: unique traceable identifier.
- `requester_id` and `requester_role`: authenticated identity and role.
- `goal`: one bounded task.
- `context_refs`: authorized references to order/product/store records; avoid copying whole records into prompts.
- `allowed_actions`: explicit read/propose/draft/execute capabilities.
- `risk_level`: `low`, `medium`, `high`, or `critical`.
- `evidence`: facts returned by trusted services, with source and timestamp.
- `result`: structured outcome, assumptions, unresolved questions, and recommended next step.
- `approval_required` and `approval_record`: approval state for gated actions.
- `audit_ref`: pointer to the protected audit record.

A model response is untrusted input until validated against the expected schema and backend policy.

## 5. Orchestration lifecycle

1. Authenticate the user and resolve role/tenant scope.
2. Classify intent and risk.
3. Fetch only necessary data through authorized application services.
4. Select a specialist agent or deterministic service.
5. Validate the specialist's output and supporting evidence.
6. Invoke independent review for high-impact or policy-sensitive outcomes.
7. If required, request approval from an authorized person.
8. Execute only an allow-listed operation through a backend service; never give the model unrestricted database credentials.
9. Verify the resulting state from the authoritative service.
10. Store a privacy-minimized audit record and return a clear result.

## 6. First real workflow: Alternative Sales Route

**Trigger:** An eligible order cannot proceed on its confirmed route, or a merchant asks for fallback options.

**Inputs:** Order/product reference, quantity, delivery destination at the minimum necessary granularity, current route status, merchant-configured preferences, eligible supplier/partner offers, stock availability, price/cost, expected delivery, and applicable restrictions.

**Process:**
1. Confirm the current order state and whether fallback search is allowed.
2. Query eligible routes using trusted services.
3. Filter out unavailable, unauthorized, incompatible, or policy-blocked routes.
4. Compare total customer price, merchant economics, availability, delivery estimate, and evidence freshness.
5. Return ranked options with reasons, missing data, and trade-offs.
6. Preserve the rule that only one route is confirmed for an order at a time; keep alternatives as proposals until the permitted confirmation flow completes.
7. Require authorized approval before changing the confirmed route or making a customer-visible commitment.
8. Verify the order state after any approved change and log the outcome.

**Output:** `route_options[]`, `evidence[]`, `exclusions[]`, `recommended_option`, `uncertainties[]`, `approval_required`, and `next_action`.

**Do not:** fabricate supplier offers, stock, prices, delivery dates, or legal permissions; double-book multiple routes; silently alter the order; or disclose another merchant's confidential information.

## 7. Independent review checklist

For each consequential recommendation, verify:
- Are the source records current and within the user's authorized scope?
- Do numeric totals match deterministic services?
- Does the action respect the current order state and single-confirmed-route rule?
- Are commission and fees applied only to the correct eligible basis?
- Are supplier availability and delivery claims evidence-backed?
- Is any approval missing?
- Does the action expose unnecessary personal or merchant data?
- Are uncertainty and rejected options explained?
- Is there a safe rollback or recovery path?

The reviewer must return `pass`, `fail`, or `needs_human_review`, with reason codes and evidence references. It cannot approve its own failed checks.

## 8. Minimum acceptance tests for v1

1. Unauthorized role requests another merchant's stock: denied without leaking data.
2. A route option has no current stock evidence: excluded or explicitly marked unverified; never presented as confirmed.
3. Two candidate routes exist: both may be proposed, but only one can become confirmed.
4. A commission example of EGP 100 at 1% returns EGP 1 from the deterministic calculation service.
5. Missing cost or quantity: no invented profit estimate; request missing inputs.
6. Reviewer finds a total inconsistent with the source calculation: block execution and flag discrepancy.
7. A model proposes cancelling/refunding an order without approval: no mutation occurs.
8. Tool timeout or conflicting order states: fail safely and create a traceable exception.
9. Prompt injection inside product/supplier text cannot grant new permissions or override system policy.
10. Audit records contain references and decisions but no secrets or unnecessary payment/customer data.

## 9. Implementation stages

### Stage A — Specification and contracts
- Approve this registry and task envelope.
- Map existing repository services and data models once the full source migration is available.
- Define risk levels, allowed tool list, and audit event schema.

### Stage B — Deterministic foundation
- Implement role/scope checks, typed task/result schemas, policy checks, and audit events.
- Add unit tests for route state, commission math, and approval gates.
- Keep the existing production environment untouched.

### Stage C — First orchestrated workflow
- Implement read-only alternative-route discovery and ranking against test fixtures or verified service interfaces.
- Add independent review and human approval boundary.
- Do not connect to live order mutations until tests and permissions are verified.

### Stage D — Controlled integration
- Connect to migrated SWENETR services using least-privilege credentials.
- Run staging tests, adversarial tests, and regression tests.
- Require explicit production readiness review before deployment.

### Stage E — Expand specialist roles
- Add merchant operations, accounting explanations, customer/order support, and compliance research in priority order.

## 10. Current implementation caveat

The repository README records that the full application source migration from Higgsfield is incomplete. Therefore this document is a foundation specification only. Before implementing agents against real business data, inspect the migrated source, confirm the actual schema and service boundaries, and test against a safe non-production environment. Do not claim production agent functionality based on this document alone.

## 11. Decision log

- **Proposed:** Central orchestrator with role-based specialist agents and an independent assurance layer.
- **Proposed:** Alternative Sales Route Agent as the first domain workflow.
- **Guardrail:** Deterministic services remain authoritative for money, inventory, and order state.
- **Guardrail:** No production writes or public deployment as a side effect of agent development.
- **Historical milestone retained:** “ولادة الفكرة واختيار الاسم” — 1 October 2026.
