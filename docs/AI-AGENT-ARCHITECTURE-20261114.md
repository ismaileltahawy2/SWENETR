# SWENETR AI Agent Architecture — 2026-11-14

## Architectural decision

Build AI agents as a controlled orchestration layer over the existing capability registry, server-created task envelope, authorization preflight, strict result contract, and task/result ledgers. Do not create a second permission system, task ledger, or generic model tool gateway.

## Implemented components

- The agent registry separates agent identity, lifecycle, trust level, role assignment, and capability assignment from capability policy.
- Four specialist agents are registered: `catalog-guide`, `platform-intelligence`, `merchant-operations`, and `buyer-support`. Their adapters reuse existing commerce queries, SQL ownership filters, and explicit AI projections.
- Public catalog, public merchant directory, aggregate public statistics, merchant-owned inventory/orders/timelines, and customer-owned order history/timelines are routed through their assigned specialists by the authenticated `readAiCommerceResource` server function.
- The deterministic orchestrator accepts exactly one read capability and one resource, resolves exactly one active agent, rechecks the authenticated human principal and tenant/resource authorization, and denies ambiguous or unsupported requests.
- The dispatcher invokes only a server-supplied handler registered under the resolved agent ID. Handler results are validated against the capability-specific output schema and require `sideEffectsPerformed: false`.
- The task/result lifecycle persists successful results and reconciles terminal task state using the existing ledgers. Idempotent retries replay the exact stored task result rather than re-running the adapter.
- Dispatch enforces the immutable task deadline with an abort signal and race boundary. Caller cancellation is forwarded, and failures/timeouts are reconciled to terminal states.
- The bounded conversation request contract accepts only message text, locale, and a correlation UUID. It rejects client-supplied identity, tenant, permissions, handler, tool, and SQL fields.
- Intent proposals are treated as untrusted. The server-side gate intersects candidate capabilities with the registry and authenticated role, accepts only one high-confidence read capability, and requires explicit order IDs for order-timeline reads.
- `prepareAiConversationTask` composes request validation, intent gating, and the existing session-bound task factory. It takes the actor from trusted server context and a separate server-generated idempotency key; it does not trust classifier-selected agent IDs or handler implementations.
- The request correlation UUID is propagated unchanged into the generated task envelope. Correlation and idempotency remain separate fields.
- Invalid task-factory context is reported as task creation failure rather than being mislabeled as a role denial.
- `buildAiConversationAnswer` validates the result against the original task scope and capability-specific output schema before presenting it. Completed output/evidence pass through only after validation; blocked and failed responses use fixed safe messages and suppress internal diagnostics.

## Trust boundaries

- A model or browser cannot choose an agent implementation, handler, tenant, principal, resource owner, task expiry, or capability set.
- Agent registry membership does not grant authority; task authorization remains mandatory.
- The model does not receive database access, generic tool access, or raw server functions.
- Public and tenant-scoped reads retain their existing projections and ownership predicates.
- Human session identity is mandatory. An agent principal or delegation envelope is not an active authorization path.
- Prepare/write, financial operations, approvals, publication, deployment, and production side effects remain unavailable to these specialists.

## Current integration boundary

The request parser, intent gate, task-preparation coordinator, specialist dispatcher, persistence lifecycle, and answer composer exist as server-side building blocks. The coordinator is not yet exposed as a complete conversational server endpoint: there is no configured model-provider/classifier invocation in this slice, and the answer composer is not yet the final response layer of a single message-to-answer endpoint. A server endpoint must obtain classifier proposals on the server, revalidate order ownership before task execution, pass authenticated session context to the task factory, dispatch through the orchestrator, and compose the response only from the persisted, validated result.

## Next implementation sequence

1. Add the authenticated conversation endpoint that wires request intake, server-side classifier adapter, intent gate, task factory, resource ownership check, orchestrator, result persistence, and answer composer into one request lifecycle.
2. Add bounded, tenant-isolated conversation context with explicit retention, deletion, and no cross-user memory reuse.
3. Add owner control-plane views over the existing agent registry and task/event records.
4. Add verified delegation only after principal identity, capability intersection, tenant/resource inheritance, expiry, revocation, and audit evidence are enforced end-to-end.
5. Expand specialist coverage only when a bounded capability and its data projection are ready.

## Explicitly not enabled

No model-provider integration, autonomous tool discovery, agent-created capabilities, agent-to-agent delegation, writes, financial operations, approvals, publication, deployment, or production side effects are enabled by this architecture slice.

## Verification record

- Commit `c5cbde99944c0feaac369df39afad40706e74412`: CircleCI `ci/circleci: verify` passed.
- Current head `0af283b8713e806e694745ba4d302dc5b48b6dc1`: CircleCI `ci/circleci: verify` passed after the conversation task-preparation implementation, correlation propagation, and focused tests.
- No local Bun test run is claimed; the verification statement above refers to the exact-head CircleCI check only.
- Pull request #75 remains Draft and unmerged.
