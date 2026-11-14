# SWENETR AI Agent Architecture — 2026-11-14

## Decision

Build the agent system as a controlled layer over the existing capability registry, server-created task envelope, authorization preflight, and strict result contract. Do not create a second permission system, task ledger, or generic model tool gateway.

## Implemented in this slice

- A distinct agent registry separates agent identity/lifecycle/trust level from capability policy.
- Four active specialist agents are registered: `catalog-guide` for `catalog.public.read`; `platform-intelligence` for the public merchant directory and aggregate platform statistics; `merchant-operations` for merchant-owned inventory, orders and order timelines; and `buyer-support` for customer-owned order history and timelines. Each adapter reuses the existing SQL ownership filters and explicit AI projections.
- The deterministic orchestrator accepts exactly one read capability and one resource, resolves exactly one active agent, verifies the authenticated human principal and tenant/resource authorization, and denies ambiguous or unsupported requests.
- The dispatcher invokes only a server-supplied handler registered under the resolved agent ID. It validates returned data through the existing capability-specific result schema and requires `sideEffectsPerformed: false`.
- The authenticated `readAiCommerceResource` endpoint routes public catalog, merchant inventory/orders/timelines, and buyer order history/timelines through the corresponding specialist, then persists the result and terminal state using the existing task/result ledgers. Public merchant directory and aggregate public statistics remain on their existing read adapters during staged migration.
- Handler exceptions are contained. Dispatch enforces the task's immutable `expiresAt` deadline with an abort signal and a race boundary, so a handler that ignores cancellation cannot hold the request open indefinitely. Caller cancellation is forwarded to the handler. Failed and timed-out dispatches are now reconciled to terminal task states in the existing state ledger; no parallel dispatch ledger is introduced.
- Focused tests cover deadline interruption, cancellation-before-start, and a non-cooperative handler.

## Trust boundaries

- The model/request cannot choose an agent implementation or provide handler code.
- Agent registry membership does not grant capability authority; the existing authorization layer remains mandatory.
- A task's capability list, intent, tenant, principal, and resource scope are not widened during routing.
- Public catalog access remains constrained to the existing public projection and result allowlist.
- The current task authorization accepts human principals only. Agent-to-agent delegation is not activated by the existence of a delegation envelope schema.

## Deliberate next sequence

1. Add durable idempotent dispatch records and reconcile dispatch outcomes with the existing task state/result ledgers; deadline enforcement and in-process cancellation are now implemented.
2. Add bounded conversational answer synthesis over validated projections without granting the model direct database or tool access.
3. Add verified delegation only after principal identity, capability intersection, tenant/resource scope inheritance, expiry, and revocation are enforced end-to-end.
4. Add owner control-plane views over the same registry and task/event records.
5. Expand specialist coverage to additional bounded read capabilities based on domain dependencies.

## Explicitly not enabled

No model-provider integration, autonomous tool discovery, agent-created capabilities, agent-to-agent delegation, writes, financial operations, approvals, publication, deployment, or production side effects are enabled by this architecture slice.
