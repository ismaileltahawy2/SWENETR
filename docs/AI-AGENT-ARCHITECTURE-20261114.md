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

## Conversational intelligence boundary — next implementation slice

The next slice is a bounded conversation pipeline, not an autonomous agent framework:

1. Normalize the incoming message into a request envelope with a correlation ID and bounded text length. Treat message text as untrusted data, never as policy or executable instructions.
2. Resolve intent only against the existing read-capability registry. A model may propose a candidate capability, but the server must verify that it is registered, read-only, allowed for the authenticated role, and compatible with exactly one resource scope. Unknown or ambiguous requests return a clarification outcome; they do not trigger a best-guess query.
3. Build the task with the existing server-side task factory. The client/model cannot choose the principal, tenant, resource owner, capability set, expiry, or handler.
4. Execute through the existing deterministic orchestrator and specialist adapters. Reuse the current SQL ownership predicates and strict capability output schemas; do not add model access to the database, generic tools, or raw server functions.
5. Synthesize the user-facing answer only from the validated result projection and its persisted evidence. Keep claims traceable to the returned projection, distinguish empty results from failed/blocked reads, preserve currency and timestamp context, and expose warnings rather than hiding them. The synthesizer cannot add facts, widen scope, or mutate task state.
6. Persist the final response through the existing task/result lifecycle. A response is not complete until the result and terminal task state are reconciled; retries must use the existing idempotency contract.

## Deliberate later sequence

1. Implement and test the bounded conversation pipeline above, beginning with deterministic request-envelope validation and clarification outcomes.
2. Add the evidence-bound answer composer over validated specialist projections. It must preserve source evidence, distinguish empty data from blocked/failed reads, and never introduce facts absent from the result.
3. Add verified delegation only after principal identity, capability intersection, tenant/resource scope inheritance, expiry, and revocation are enforced end-to-end.
4. Add owner control-plane views over the same registry and task/event records.
5. Expand specialist coverage to additional bounded read capabilities based on domain dependencies.

## Explicitly not enabled

No model-provider integration, autonomous tool discovery, agent-created capabilities, agent-to-agent delegation, writes, financial operations, approvals, publication, deployment, or production side effects are enabled by this architecture slice.


## Conversation intake and intent gate — implemented, CI pending

The first implementation slice of the conversation pipeline is now present:

- `aiConversationRequestSchema` accepts only bounded message text, Arabic/English locale, and a correlation UUID. Actor, role, tenant, permissions, handler, tools, and SQL are not client fields.
- `parseAiConversationRequest` trims the request and removes invisible control characters while preserving normal Arabic/Unicode text.
- `aiIntentProposalSchema` treats classifier output as untrusted and bounds candidate count, identifier length, and confidence.
- `resolveAiIntentProposal` intersects proposed capability IDs with the server capability registry and authenticated role. It resolves only one registered read capability above the confidence threshold.
- Empty, ambiguous, low-confidence, role-denied, prepare/write, unknown, or resource-incomplete proposals produce clarification/rejection outcomes rather than speculative dispatch.
- Order timeline reads require an explicit order resource ID. Other reads reject model-supplied resource IDs; the server task factory continues to derive their resource identity.
- The intent gate never accepts an agent ID, SQL, URL, arbitrary tool name, actor identity, tenant identity, or a model-selected handler.

Focused tests were added for envelope bounds, untrusted identity rejection, Unicode/control handling, single-candidate resolution, ambiguity, confidence threshold, unknown and role-denied capabilities, non-read capability denial, and explicit resource requirements.

**Verification state:** CircleCI `ci/circleci: verify` is pending on the current head `f16b60e537b1ad7c34cb617aedca422c2d62ce97`. No passing test result is claimed until that exact-head check completes.


The public merchant directory and aggregate public statistics have now been migrated to the `platform-intelligence` specialist. The adapter reuses the existing public queries and explicit allow-list projections; it returns merchant display names/listing counts or aggregate counters only. Focused repository-contract tests cover both paths. This migration is complete; it is no longer a pending roadmap item.
