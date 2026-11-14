# SWENETR AI Agent Architecture — 2026-11-14

## Decision

Build the agent system as a controlled layer over the existing capability registry, server-created task envelope, authorization preflight, and strict result contract. Do not create a second permission system, task ledger, or generic model tool gateway.

## Implemented in this slice

- A distinct agent registry separates agent identity/lifecycle/trust level from capability policy.
- The first active agent is `catalog-guide`, assigned only `catalog.public.read`; its server adapter calls the existing `listPublicCatalogOffers` query and `projectAiPublicCatalogOffer` allow-list.
- The deterministic orchestrator accepts exactly one read capability and one resource, resolves exactly one active agent, verifies the authenticated human principal and tenant/resource authorization, and denies ambiguous or unsupported requests.
- The dispatcher invokes only a server-supplied handler registered under the resolved agent ID. It validates returned data through the existing capability-specific result schema and requires `sideEffectsPerformed: false`.
- The authenticated `readAiCommerceResource` endpoint now routes the public catalog capability through this agent, then persists the result and terminal state using the existing task/result ledgers. Other read capabilities remain on their existing adapters during staged migration.
- Handler exceptions are contained. No automatic retry, durable dispatch, delegation, or state-changing operation is enabled.

## Trust boundaries

- The model/request cannot choose an agent implementation or provide handler code.
- Agent registry membership does not grant capability authority; the existing authorization layer remains mandatory.
- A task's capability list, intent, tenant, principal, and resource scope are not widened during routing.
- Public catalog access remains constrained to the existing public projection and result allowlist.
- The current task authorization accepts human principals only. Agent-to-agent delegation is not activated by the existence of a delegation envelope schema.

## Deliberate next sequence

1. Add bounded timeout/cancellation and idempotent dispatch records while preserving the existing task state/result ledgers.
2. Add merchant inventory/order agent using existing owner-scoped read adapters.
3. Add buyer order/tracking agent using customer-owned read adapters.
4. Migrate the public merchant directory and aggregate public statistics through dedicated agents.
5. Add verified delegation only after principal identity, capability intersection, tenant/resource scope inheritance, expiry, and revocation are enforced end-to-end.
6. Add owner control-plane views over the same registry and task/event records.

## Explicitly not enabled

No model-provider integration, autonomous tool discovery, agent-created capabilities, agent-to-agent delegation, writes, financial operations, approvals, publication, deployment, or production side effects are enabled by this architecture slice.
