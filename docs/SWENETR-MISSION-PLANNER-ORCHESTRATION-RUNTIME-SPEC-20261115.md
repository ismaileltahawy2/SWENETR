# SWENETR Mission Planner and Orchestration Runtime — Technical Design Specification

**Date:** 2026-11-15  
**Status:** Implementation-ready design proposal; no runtime scheduler or dispatcher is claimed to exist.

## 1. Objective

Specify a deterministic, bounded mission planner that decomposes an authenticated user outcome into typed specialist tasks, validates dependencies and scope, and coordinates read/prepare work without acquiring domain write authority. The planner is not an LLM tool router with unrestricted function access. It is a policy-constrained workflow compiler.

## 2. Separation of responsibilities

- **Intent resolver:** converts the user request into a registered intent and typed constraints. Ambiguous material choices return a clarification requirement.
- **Policy preflight:** derives principal, active role, tenant and allowed capabilities from trusted server context; classifies risk and data.
- **Planner:** builds and validates a directed acyclic graph (DAG) of tasks and dependencies.
- **Scheduler:** dispatches only ready tasks within configured concurrency and resource limits.
- **Specialist adapter:** invokes one explicitly registered read/prepare handler with a validated envelope.
- **Evidence store:** persists task transitions, results, provenance and recovery state.
- **Result synthesizer:** combines completed and partial results without hiding conflicts or limitations.
- **Domain command boundary:** remains separate. Planner/scheduler cannot dynamically invoke domain mutations.

No single component receives blanket access to all other components' credentials or data stores.

## 3. Mission envelope

Conceptual shape:

```ts
type MissionMode = "read" | "prepare";
type MissionStatus =
  | "accepted" | "planning" | "running" | "waiting_for_human"
  | "partially_succeeded" | "succeeded" | "blocked"
  | "failed" | "cancelled" | "expired" | "outcome_unknown";

interface MissionEnvelope {
  schemaVersion: 1;
  missionId: string;
  correlationId: string;
  principalRef: string;       // server-derived identity reference, not caller-selected
  activeRole: "customer" | "merchant" | "supplier" | "owner" | "admin";
  tenantId: string | null;
  intentId: string;           // registered intent identifier
  mode: MissionMode;
  policyVersion: string;
  createdAt: string;
  expiresAt: string;
  constraints: {
    maxTasks: number;
    maxParallelTasks: number;
    maxDepth: number;
    deadlineAt: string;
    allowedDataClasses: string[];
  };
}
```

The public request must not be allowed to set principalRef, tenantId, policyVersion, limits, or privileged mode. These values are derived or constrained by trusted server policy. The schema is a design contract, not a currently exported TypeScript type.

## 4. Task node and dependency edge

Each task node contains a stable task ID, registered specialist ID and version, registered intent, capability IDs, resource scope, input references, output schema version, timeout/deadline, retry classification and correlation ID. A dependency edge names the prerequisite task and the specific result fields allowed to flow downstream.

A dependency must not transfer the upstream task's principal, tenant or permissions. Each child task is independently validated against the same authenticated mission and its narrower resource scope. A dependency can transfer data, never authority.

## 5. Deterministic planning algorithm

1. Resolve one registered intent. Reject unknown or unsupported intents.
2. Derive actor, role, tenant, policy version and data-classification ceiling server-side.
3. Ask the intent planner for a proposed task graph using only registered specialist IDs and dependency templates.
4. Validate every node: schema, registered specialist/version, allowed role, capability, data class, resource scope and mode.
5. Validate every edge: referenced node exists, no self-edge, no cycle, output field is declared, no scope expansion.
6. Enforce mission limits: maximum nodes, depth, fan-out, parallelism, aggregate payload bytes and deadline.
7. Compute deterministic topological execution layers. Stable task IDs and declared ordering resolve otherwise equivalent nodes.
8. Persist the immutable plan and its digest before scheduling.
9. Dispatch only nodes whose dependencies have succeeded and whose input references have been reloaded and validated.
10. Persist each transition and result before allowing dependent tasks to proceed.
11. Synthesize a mission outcome from persisted task evidence; do not infer success from a model response alone.

The LLM may propose a graph, but trusted code validates it. The graph is never executed directly from untrusted model output.

## 6. Scheduler invariants

- A task is dispatched at most once concurrently for a given task ID and attempt identity.
- Duplicate queue delivery resolves through durable state and idempotency, not optimistic in-memory flags.
- Parallelism is bounded globally and per specialist/domain.
- Tasks touching the same aggregate are serialized unless a domain-specific concurrency contract explicitly permits otherwise.
- No dependent task starts until required upstream results are persisted and schema-validated.
- Cancellation prevents not-yet-started tasks; in-flight reads may finish and be recorded. A potentially side-effecting operation is outside this scheduler's initial scope.
- Expiry prevents new dispatch. It does not erase evidence or imply that an in-flight operation did not happen.
- A scheduler restart reconstructs work from persisted state; in-memory queues are not the source of truth.

## 7. Retry and recovery classification

| Outcome | Retry behavior | Required evidence |
|---|---|---|
| Validation rejected | Do not retry unchanged input | Stable validation reason |
| Permission denied | Do not retry until role/policy changes | Authenticated denial record |
| Expired task before dispatch | Mark expired; re-plan with new mission | Expiry timestamp |
| Read adapter transient failure | Bounded retry under same task identity if adapter is idempotent | Attempt record and error classification |
| Prepare adapter transient failure | Retry only if preparation is proven side-effect-free/idempotent | No-write guarantee |
| Upstream result missing/corrupt | Block dependents; recover/read back source | Result integrity evidence |
| Resource version stale | Re-plan with refreshed resource and new manifest | Fresh resource version |
| Timeout with possible side effect | Mark outcome_unknown; require domain readback | Original idempotency key and authoritative readback |
| Human approval expired/revoked | Block; require a new approval cycle | New manifest and approval evidence |

Do not retry an ambiguous financial/order/stock mutation through the mission scheduler. Such a command, if ever authorized, must be reconciled by its owning domain's recovery protocol.

## 8. Result synthesis

The synthesizer receives only persisted, schema-valid results. It must:
- preserve source references and observed timestamps;
- distinguish facts from calculations and recommendations;
- disclose stale, partial, missing or conflicting evidence;
- avoid averaging away conflicting specialist conclusions;
- identify blocked and waiting-human tasks;
- state whether any side effects occurred;
- report mission status from task state, not natural-language self-report.

A mission may be partially_succeeded even when one branch fails, but only if the intent's registered success criteria explicitly permit partial completion. Otherwise it is blocked or failed.

## 9. Storage and event model

Reuse the existing AI task, task-event, execution-plan, result, action-manifest and approval evidence structures where their schemas meet the contract. Do not create duplicate ledgers or parallel task state tables without a schema gap analysis and explicit approval.

Persist append-only events for mission accepted, plan persisted, task queued, task started, task result recorded, task blocked, retry scheduled, mission status changed and mission closed. Every event carries mission/task/correlation IDs, authenticated actor reference, policy version, timestamp and event schema version. Corrections are new linked events, not in-place edits to historical evidence.

## 10. Observability and operational limits

Record counts and durations by registered specialist/intent, queue wait, execution duration, retries, blocked reasons, expiry, partial completion and recovery outcomes. Do not log raw prompts or private payloads by default. Redact personal, financial and security-sensitive fields. Define hard quotas and cost ceilings before connecting a paid model provider; keep the provider adapter swappable and free/local development path possible.

Emergency stop must block new mission/task dispatch and command proposals while preserving read-only diagnostics and durable evidence. It must not bypass or mutate in-flight domain transactions.

## 11. Security threat model

| Threat | Required control |
|---|---|
| Model proposes an unregistered tool | Registry lookup and strict rejection |
| Model widens tenant/resource scope | Server-derived principal and per-node scope validator |
| Prompt injection in catalog/supplier content | Treat retrieved text as untrusted data; no policy/tool authority |
| Dependency result smuggles instructions | Typed output schema and field allow-list |
| Duplicate queue delivery | Durable state transition and idempotency |
| Cycle or fan-out denial of service | DAG validation and hard graph limits |
| Stale approval or resource version | Manifest digest, expiry and fresh version check |
| Scheduler crash after dispatch | Durable attempt state and reconciliation |
| Secret leakage through logs | Structured redaction and negative tests |
| Assurance conflict of interest | Separate read-only principal and independent evidence |

## 12. Required implementation test matrix

- Reject unknown mission intent, specialist ID, capability ID and schema version.
- Reject caller-supplied actor, tenant, policy version and quota overrides.
- Reject graph cycle, self-edge, missing dependency and unknown output reference.
- Reject child scope broader than mission or parent scope.
- Reject a task with a role, data class or resource type outside its registry entry.
- Enforce maximum nodes, depth, fan-out, parallelism, payload size and deadline.
- Verify deterministic topological ordering for equivalent input plans.
- Verify duplicate queue delivery does not create duplicate active attempts.
- Verify restart reconstructs queued/running work from durable evidence.
- Verify dependents cannot run before persisted upstream result validation.
- Verify a failed optional branch yields only the registered partial-success behavior.
- Verify read/prepare adapters produce no domain writes.
- Verify cancellation and expiry behavior.
- Verify outcome_unknown is not auto-retried.
- Verify logs redact personal, financial and security-sensitive fields.
- Verify exact-head CI and isolated Worker/D1 fixtures; no production data.

## 13. Delivery sequence

**M0 — Contract and storage mapping:** map each conceptual field to existing tables/types; record gaps and reuse existing persistence.

**M1 — Pure planner:** implement graph schema validation, cycle detection, scope validation, quotas and deterministic topological layers as pure functions. No network or database writes.

**M2 — Planner tests:** exhaustive unit/property tests for malformed graphs, boundary limits, deterministic ordering and hostile input.

**M3 — Durable plan persistence:** persist immutable validated plans using existing execution-plan evidence; verify append-only and idempotent persistence.

**M4 — Read/prepare scheduler:** dispatch only registered side-effect-free adapters, with durable attempts, bounded concurrency and restart recovery.

**M5 — Result synthesis:** build status from persisted results and expose partial/blocked/expired/unknown outcomes.

**M6 — Assurance and observability:** separate read-only audit, redaction, quotas, emergency stop and reconciliation.

**M7 — Command boundary review:** no business command enters this runtime until a separately approved domain-owned vertical slice meets the architecture's full security, idempotency, approval and recovery gates.

## 14. Status and exclusions

This is a technical design specification only. No planner algorithm, scheduler, queue, runtime type, migration, new task ledger, specialist adapter, command dispatcher or production control is claimed to have been implemented. The existing executable action-command registry remains empty. No production deployment, public publication, payout, reserve release, commission settlement or live-currency movement is authorized.
