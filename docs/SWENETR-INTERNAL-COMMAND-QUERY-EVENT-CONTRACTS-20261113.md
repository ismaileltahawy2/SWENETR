# SWENETR — Internal Command, Query and Event Contracts

**Artifact:** CORE-08  
**Date:** 2026-11-13  
**Status:** DRAFT — target contracts; not runtime implementation  
**Depends on:** CORE-01 through CORE-07, especially aggregate ownership, identity, lifecycle, finance, AI authority and integration gateway.

## 1. Purpose

Define how SWENETR modules communicate without sharing write authority or coupling every feature to database tables. Commands request a state transition, queries return authorized views, and events announce facts that have already committed. These are distinct contracts with different consistency and retry semantics.

The initial architecture remains a modular monolith. Internal contracts should be typed and module-owned; introducing a message broker or microservices is not a prerequisite.

## 2. Repository evidence boundary

The current master plan records D1 schema coverage for users, sessions, products, orders and order events, plus a D1 database binding. It also records UUIDs and an event log, while full idempotency and backup review remain pending. Basic role checks and session protections are recorded as shipped, with independent audit still pending.

This is evidence from the project master plan, not a fresh code-level verification of every handler, constraint or transaction. The existence of an order-events table does not establish a transactional outbox, durable event delivery, replay safety or exactly-once processing. Those remain unverified until source and migration inspection.

## 3. Contract categories

### 3.1 Commands

A command requests one business operation and may cause a state transition. It must:
- have a stable command type and version;
- identify the authenticated actor and exact tenant/resource scope;
- carry a unique command ID and idempotency key;
- include expected aggregate version or explicit concurrency precondition where applicable;
- carry correlation/causation references and a policy version;
- be validated by the owning module;
- execute only through the owning module's command handler;
- return a typed result: accepted, completed, rejected, conflict, pending or outcome_unknown.

Commands are not events. A command expresses intent; an event records a committed fact.

### 3.2 Queries

A query returns information and must not mutate domain state. It must:
- identify the caller and tenant/resource scope;
- enforce authorization at read time;
- declare consistency expectations (strong, read-your-writes, eventual);
- expose a purpose-built DTO/read model, not unrestricted ORM rows;
- minimize sensitive fields and apply redaction;
- identify source timestamp/version and stale-data state where useful.

A query cannot reserve stock, create a commission, alter a route or cause a hidden side effect.

### 3.3 Events

An event is an immutable statement that something happened. It must:
- use past-tense fact naming and a versioned schema;
- include event ID, aggregate ID/type/version, occurred/recorded timestamps;
- include tenant scope, correlation ID and causation ID;
- reference policy and source snapshots where relevant;
- avoid unnecessary personal/financial payloads;
- be emitted only after the owning domain transition commits.

Events are not commands and do not authorize consumers to mutate the source aggregate.

## 4. Canonical envelopes

**Command envelope (proposed):** command_id, command_type, schema_version, actor_principal, tenant_id, resource_ref, idempotency_key, expected_version, payload, policy_version, correlation_id, causation_id, requested_at, deadline.

**Query envelope (proposed):** query_id, query_type, schema_version, actor_principal, tenant_id, resource_scope, filters, consistency, projection_version, correlation_id, requested_at.

**Event envelope (proposed):** event_id, event_type, schema_version, aggregate_type, aggregate_id, aggregate_version, tenant_id, occurred_at, recorded_at, correlation_id, causation_id, policy_version, payload_ref/payload.

Identifiers are opaque and stable. Do not encode mutable display names, roles or prices into identifiers.

## 5. Ownership and write model

- Each aggregate has exactly one authoritative write-owning module.
- Other modules may request changes only through that owner's command contract.
- A module may expose read models to other modules but must not expose mutable internal table access as an integration API.
- Database tables are persistence details, not cross-module contracts.
- Cross-module workflows use explicit commands and committed events; they do not directly update another module's tables.
- Shared kernel types are limited to identifiers, money/quantity primitives, envelope metadata and error categories. Business policy remains with the owning context.

Proposed ownership alignment:
- Identity and membership own principals, sessions, memberships and scoped authorization decisions.
- Catalog owns canonical product identity and merchant offer descriptions.
- Inventory owns stock balances and reservation lifecycle.
- Order owns order intent and terminal order state.
- Route coordination owns route attempts and reroute history, while each merchant's inventory module owns its own stock truth.
- Pricing/currency provenance owns immutable price/currency snapshots.
- Commission allocation owns policy-derived allocation proposals; reserve/liability and ledger modules own their respective records.
- Settlement remains a separately authorized module and is not callable by AI agents.
- Read-model projection modules own projections only, never the source facts.

These are target boundaries to reconcile against source; they do not reassign current table ownership by themselves.

## 6. Transaction and consistency rules

- Keep each command's authoritative state transition within one local database transaction where the platform supports it.
- Validate authorization, aggregate state, expected version, idempotency and domain invariants inside the authoritative execution boundary.
- Do not assume a transaction spans D1, external providers, queues or multiple bounded contexts.
- For cross-context work, persist a durable workflow state and progress via idempotent commands/events; define compensation or manual reconciliation for partial completion.
- Never report success until the authoritative write is confirmed.
- If a provider or worker times out after a possible side effect, return outcome_unknown and reconcile before retry.
- Use integer minor units or exact decimal/arbitrary-precision representations for money; never binary floating point.
- Preserve order/product/currency/policy snapshots. Later product or policy edits must not rewrite historical order facts.

## 7. Idempotency and concurrency

- Scope idempotency keys by tenant, actor/operation and command type.
- Persist the key with a canonical request hash and final/indeterminate outcome.
- Same key + same request returns the original result; same key + different request is rejected as conflict.
- Concurrent duplicates must be serialized by a unique database constraint or equivalent atomic primitive, not only application memory.
- Use optimistic aggregate versions or explicit compare-and-set preconditions for conflicting updates.
- Event consumers maintain an inbox/deduplication record keyed by event ID and consumer identity.
- A consumer acknowledges only after its local effect and dedupe marker commit together.
- Retry policy is bounded and error-classified; non-idempotent side effects are never blindly retried.

The current plan notes UUIDs and an event log but marks full idempotency review pending. Therefore these are target requirements, not a claim that all paths currently satisfy them.

## 8. Event delivery and outbox decision

Preferred target: transactional outbox. The domain state change and an outbox event record commit atomically in the same database transaction; a dispatcher later publishes the event and marks delivery attempts. Consumers use an inbox/deduplication boundary.

If the current D1/runtime constraints cannot provide a reliable atomic outbox and delivery guarantee, keep the first release synchronous and local, or use a reconciled durable dispatch table with explicitly documented crash windows. Do not call a best-effort post-commit callback a durable event bus.

Delivery semantics should be described as at-least-once with idempotent consumers unless evidence proves a stronger guarantee. Exactly-once end-to-end processing must not be claimed.

## 9. Error taxonomy

- VALIDATION_FAILED: malformed or invalid business input.
- UNAUTHENTICATED / FORBIDDEN: identity or scope rejected.
- NOT_FOUND: resource not visible or does not exist.
- CONFLICT: stale aggregate version or incompatible current state.
- IDEMPOTENCY_CONFLICT: same key reused for a different request.
- RATE_LIMITED: quota exceeded.
- DEPENDENCY_UNAVAILABLE: required internal/external dependency unavailable.
- DEADLINE_EXCEEDED: operation did not complete within its deadline.
- OUTCOME_UNKNOWN: side effect may have occurred; reconciliation required.
- POLICY_BLOCKED / APPROVAL_REQUIRED: governance gate not satisfied.
- INTERNAL_ERROR: unexpected failure with safe public detail and trace reference.

Errors must not leak secret values, private data or cross-tenant resource existence.

## 10. Read models and projections

Read models are derived, rebuildable views for role-specific UI and reporting. They must carry projection version and freshness metadata. Financial projections are not financial source of truth and must link to ledger/source record references. A stale projection must be labeled or refreshed; it must never silently authorize a financial or inventory operation.

Projection consumers are read-only relative to source aggregates. Rebuilds must be deterministic, scoped and safe to repeat.

## 11. Cross-domain workflow examples

### Order placement
Command: PlaceOrder. Order module validates buyer, offer snapshot, policy snapshot and consent; inventory reservation is requested through Inventory's contract. The order transition and reservation coordination must define failure/compensation explicitly. OrderPlaced is emitted only after the authoritative transition commits.

### Stockout reroute
Command: ProposeRouteReroute. Route module validates reroute count, route history and merchant eligibility; target merchant inventory confirms its own stock reservation through Inventory contract. A route event is emitted after the route transition is persisted. No consumer edits another merchant's inventory.

### Commission allocation
Command: CalculateCommissionAllocation may produce a deterministic allocation proposal from immutable order and policy snapshots. Reserve/liability and ledger creation remain separately owned and guarded. Allocation result does not itself authorize settlement or payout.

### Product update
Command: UpdateOffer changes the current offer. It does not mutate historical order snapshots or rewrite prior currency/policy facts.

## 12. AI and integration gateway constraints

- AI agents submit only typed commands explicitly granted in the task capability envelope.
- The owning command handler revalidates actor, scope, policy and approval; an orchestrator decision is not sufficient.
- Queries are field-filtered and tenant-scoped before model context is assembled.
- External adapters call gateway capabilities and return normalized results; they do not call domain table writes.
- Untrusted event/provider payloads are schema-validated and domain-validated before state transitions.
- Financial commands and sensitive owner/security commands require their independent approval workflows and remain outside agent execution.

## 13. Implementation sequence and acceptance gates

1. Inventory current routes, server actions, D1 migrations, repositories, event writes, idempotency keys and transaction boundaries.
2. Map every current write path to a single aggregate owner; record ambiguous ownership as a blocker.
3. Define TypeScript contract packages for command/query/event envelopes and stable error types.
4. Implement one non-financial vertical slice (for example, catalog offer update) through a typed command and authorized query, with no cross-module table writes.
5. Add duplicate/concurrent command tests, same-key/different-payload tests, stale-version conflicts and tenant-isolation tests.
6. Add event schema compatibility, dedupe, crash/replay and outbox consistency tests before enabling asynchronous consumers.
7. Verify order/inventory saga failure and reconciliation cases before moving order placement to cross-module asynchronous orchestration.
8. Keep financial writes, settlement, payout, production migration and external side effects outside this slice absent separate authorization.

## 14. Unresolved decisions

- Which module owns the existing order_events table and what guarantees does it currently provide?
- Does current D1 transaction support and runtime provide the required atomicity for a transactional outbox?
- Which existing write paths currently bypass aggregate ownership or idempotency?
- What is the canonical TypeScript package boundary in the current repository?
- Which read models require strong versus eventual consistency?
- Which event retention, replay and deletion policies apply?

## 15. Non-authorization statement

This artifact does not authorize runtime refactoring, a message broker, a schema migration, a financial writer, settlement, payout, production data changes, external provider calls, deployment or publication.
