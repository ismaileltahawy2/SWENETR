# SWENETR Mission and Delegation Data Model Design

**Date:** 2026-11-16  
**Status:** Proposed schema design; not a migration and not applied to any database.  
**Target:** Original SWENETR Trade repository only.  
**Prerequisite audit:** `SWENETR-MISSION-DELEGATION-PERSISTENCE-GAP-AUDIT-20261116.md`

## 1. Design decision

Keep `ai_task_runs`, `ai_task_state_events`, `ai_task_execution_plans`, `ai_task_results`, and approval/action-manifest ledgers as their existing authorities. Add a separate coordination layer for missions, mission steps, cross-task dependency edges, delegation grants and grant events. Do not duplicate task state or result payloads into mission rows.

A mission is a durable grouping/read model. A task remains the unit of policy, capability, resource scope, lifecycle and result evidence. A delegation grant is the only durable authority bridge from a parent task to one child task. The orchestration service is not a domain writer.

## 2. Proposed relational model

### 2.1 `ai_missions`

| Column | Constraint / meaning |
|---|---|
| `mission_id` | TEXT primary key; UUID |
| `tenant_id` | NOT NULL; same tenant as root task |
| `root_task_id` | NOT NULL, UNIQUE FK to `ai_task_runs(task_id)` |
| `requester_kind`, `requester_id` | Authenticated requester snapshot |
| `policy_version` | Immutable policy version |
| `correlation_id` | Immutable correlation UUID |
| `definition_digest` | SHA-256 digest of canonical mission definition |
| `definition_json` | Valid JSON; immutable mission definition and schema version |
| `created_at`, `expires_at` | Immutable bounded time window |

Mission status is deliberately omitted from the authoritative write model. A query/read model derives status from the root task, child tasks, dependency edges, result evidence and grant events. If a cached status is later required, it must be explicitly non-authoritative and rebuildable.

### 2.2 `ai_mission_steps`

| Column | Constraint / meaning |
|---|---|
| `mission_id`, `step_id` | Composite primary key |
| `task_id` | NOT NULL, UNIQUE FK to `ai_task_runs(task_id)` |
| `parent_task_id` | NOT NULL FK to `ai_task_runs(task_id)`; root step parent equals root task only if the model explicitly permits a root row; recommended v1: root task is mission root and has no step row |
| `agent_type`, `agent_version` | Registered specialist identity snapshot |
| `step_digest` | SHA-256 digest of immutable step declaration |
| `created_at` | Immutable |

For v1, every non-root mission step maps to exactly one child task. The root task is referenced by `ai_missions.root_task_id` and is not duplicated as a step. Unique `task_id` prevents a task from belonging to multiple steps in one or multiple missions unless a future explicit reuse contract is approved.

### 2.3 `ai_mission_dependency_edges`

| Column | Constraint / meaning |
|---|---|
| `mission_id` | FK to mission |
| `predecessor_step_id`, `successor_step_id` | Composite FKs to mission steps |
| `required_outcome` | CHECK in `succeeded_with_valid_result`, `succeeded_with_warning`, `human_approval_recorded` |
| `dependency_kind` | v1 CHECK `required`; optional edges are deferred |
| `edge_digest` | SHA-256 digest |
| `created_at` | Immutable |

Primary key is `(mission_id, predecessor_step_id, successor_step_id)`. Reject self-edges, duplicate edges, unknown step references and cycles before admission; repeat critical structural checks at the database boundary where practical. A failed, timed-out, cancelled, stale, missing or policy-skipped predecessor does not satisfy a required edge. Human approval is evidence only and never implies command execution.

### 2.4 `ai_agent_delegations`

| Column | Constraint / meaning |
|---|---|
| `grant_id` | TEXT primary key; UUID |
| `mission_id` | NOT NULL FK |
| `parent_task_id`, `child_task_id` | NOT NULL FKs to task runs; child is UNIQUE |
| `tenant_id`, `requester_kind`, `requester_id` | Immutable security context |
| `delegated_by_agent_id`, `delegate_agent_id` | Immutable registered agent identities |
| `parent_version` | Non-negative version snapshot at issuance |
| `policy_version` | Immutable policy version |
| `mode_ceiling` | CHECK read/prepare only in v1 |
| `risk_ceiling` | Bounded registered risk class; no free-form authority |
| `capability_ids_json` | Valid JSON array; unique bounded registered capability IDs |
| `resource_scope_json` | Valid JSON array of full tuples: type, ID, tenant ID, expected version |
| `nonce_key` | NOT NULL; unique per tenant |
| `grant_digest` | SHA-256 over canonical immutable grant content |
| `issued_at`, `expires_at` | Immutable; expires no later than parent and mission |
| `revocation_ref` | Stable reference for revocation reason/evidence |

A unique child grant enforces exactly one parent grant per child. Grant rows are immutable and append-only. Revocation is represented only by events; never update a grant row to toggle an active flag.

### 2.5 `ai_agent_delegation_events`

| Column | Constraint / meaning |
|---|---|
| `event_id` | TEXT primary key; stable event ID |
| `grant_id` | FK to immutable grant |
| `event_type` | CHECK `issued`, `revoked`, `expired`, `denied`, `reconciled` |
| `actor_kind`, `actor_id` | Authenticated system/agent/human actor |
| `reason_code` | Bounded stable code |
| `evidence_digest` | Optional SHA-256 digest of supporting evidence |
| `occurred_at` | Immutable event time |

No update or delete. A grant is effective only if exactly one valid issue event exists, no revocation event exists, current time is before expiry, the parent task is still eligible at the expected version/policy, and the child remains in its declared scope. Expiry is also derived from timestamps; an expiry event is audit evidence, not the authority switch.

## 3. Database constraints and atomicity

1. Add FKs to existing task rows and tenant consistency guards comparing every mission/grant/step row to the referenced task's `tenant_id`.
2. Add immutable-row update/delete triggers to mission definitions, steps, edges, grants and grant events.
3. Ensure grant child task ID is unique and nonce is unique within tenant.
4. Enforce that parent and child differ; parent and child tenant, policy and correlation match; child `parentTaskId` equals grant parent; child principal is the delegated agent; child expiry does not exceed grant expiry.
5. Enforce mode ceiling and registered capability/resource subset in application validation and repeat database-critical checks from persisted task envelopes.
6. Do not trust JSON resource IDs without resource type, tenant and expected-version equality. Do not reduce resource identity to bare ID: different resource types may reuse the same ID.
7. A single D1 batch/transaction must insert child task, child queued event, grant, grant issue event, mission step and all declared dependency edges. All guards must cause the batch to fail as a unit. Validate D1 batch atomicity against the actual local/remote adapter and supported runtime before relying on it.
8. Use stable caller-supplied task, grant, step, event and nonce IDs. On ambiguous acknowledgement, query all expected rows and verify their canonical digests before deciding whether to retry.
9. Before child admission, re-read parent state/version, envelope, expiry, tenant, policy and capability/resource scope. An optimistic version mismatch rejects admission; it is not silently refreshed into a broader grant.
10. The scheduler must re-check grant validity and predecessor outcomes immediately before child admission. It has no generic SQL or domain-writer interface.

## 4. Required contract changes before migration implementation

The existing `agentDelegationEnvelopeSchema` uses `resourceIds` without resource type, tenant, or expected version, and does not bind requester, mission, parent version, operation ceiling, risk ceiling, nonce or digest. The existing validator also compares child resources to parent resources using a typed pair but grants using bare resource IDs; duplicate parent resource IDs across types are rejected as ambiguous rather than represented safely. This is insufficient for durable authorization.

Proposed v2 delegation contract:
- `schemaVersion: 2`;
- `missionId`, `parentTaskId`, `childTaskId`;
- `requester: { kind, id }`;
- `delegatedByAgentId`, `delegateAgentId`;
- `tenantId`, `parentVersion`, `policyVersion`, `correlationId`;
- `resourceScope: [{ type, id, tenantId, expectedVersion? }]`;
- `capabilityIds: string[]`;
- `modeCeiling: "read" | "prepare"`;
- `riskCeiling: registered enum`;
- `nonceKey`, `issuedAt`, `expiresAt`, `revocationRef`;
- `grantDigest`.

Do not silently reinterpret v1 persisted envelopes. Introduce an explicit v2 schema and compatibility policy. Existing v1 records remain readable for audit but cannot be upgraded to durable grants without a newly issued v2 grant.

## 5. Acceptance matrix

| Scenario | Expected result |
|---|---|
| Parent missing, wrong tenant, terminal, expired or stale version | Reject; no rows inserted |
| Child references a different parent, mission, requester, policy or correlation | Reject; no rows inserted |
| Child adds a capability, resource tuple, resource version, mode or risk | Reject; no rows inserted |
| Same nonce, grant ID, child task ID, step ID or event ID replayed | Idempotent exact replay only where explicitly supported; otherwise conflict; never duplicate rows |
| Batch fails after any guarded insert | No partial child/grant/step/edge records |
| Parent revoked/cancelled/expired before admission | Reject admission |
| Parent revoked after child admission but before child starts | Child cannot be scheduled; append revocation evidence |
| Parent revoked while read/prepare child is in flight | Do not erase child history; reconcile result, block downstream edges |
| Dependency missing, failed, skipped or stale | Dependent step remains blocked |
| Dependency cycle or self-edge | Reject entire mission definition |
| Grant expires before child expiry | Reject grant at insertion |
| Two workers race for same child or nonce | One admission only; second sees deterministic conflict/replay |
| CI or database adapter has no transaction guarantee | Do not enable admission; redesign/verify transaction boundary first |

## 6. Implementation sequence

1. Review this model against all existing AI migrations and naming conventions; reserve next migration number only after checking the complete branch tree.
2. Implement v2 delegation Zod contract and canonical digest helper with focused tests; do not modify v1 semantics.
3. Implement migration DDL and triggers with SQLite migration tests, including hostile direct SQL inserts.
4. Implement one atomic child-admission ledger function with stable IDs and exact readback behavior.
5. Implement revocation/expiry event ledger and effective-grant query.
6. Implement mission DAG admission and deterministic dependency read model.
7. Implement bounded scheduler only after all prior layers pass. Keep execution disabled and use read/prepare adapters only.
8. Run targeted tests, full suite, lint/type checks, migration replay and CI; record exact evidence.

## 7. Explicit exclusions

No production D1 writes, no deployed migration, no merge, no deployment, no public release, no execution capability enablement, no external agent provider, no queue/distributed scheduler, no domain writes, and no change to commission, referral, wallet, TAHAWY, settlement or currency rules.

## 8. Verification

This document is a proposed data-model design saved to the development branch. It is not an applied schema, migration, code implementation or test result. No database or runtime state is changed by this artifact.
