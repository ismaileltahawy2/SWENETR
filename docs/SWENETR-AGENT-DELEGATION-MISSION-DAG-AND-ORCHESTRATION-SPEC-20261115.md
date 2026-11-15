# SWENETR Agent Delegation, Mission DAG and Orchestration Implementation Specification

**Date:** 2026-11-15  
**Status:** Implementation specification; no runtime authority or dispatch enabled.  
**Parent architecture:** SWENETR-MULTI-AGENT-OPERATING-ARCHITECTURE-AND-EXECUTION-BLUEPRINT-20261115.md

## 1. Objective

Turn the existing immutable task envelope, declarative execution-plan validator, task state ledger, result ledger, capability registry and approval evidence into a coherent multi-agent coordination layer. This specification closes the design gap between a persisted plan and a governed parent/child mission. It does not authorize runtime dispatch.

## 2. Source baseline and confirmed boundaries

Source inspected on branch docs/core-architecture-boundary-map-20261114:
- src/lib/ai/task-contract.ts defines strict task and delegation envelope schemas and task state transitions.
- src/lib/ai/task-state-ledger.ts persists immutable task envelopes and optimistic state transitions with append-only events.
- src/lib/ai/execution-plan-contract.ts validates declarative steps, dependencies, capability/resource scope and digest; accepted plans are explicitly dispatchable=false.
- src/lib/ai/execution-plan-ledger.ts reloads the persisted task and stores one validated plan; it returns dispatchable=false.
- src/lib/ai/task-result-ledger.ts validates results against the immutable persisted task and enforces one result per task.
- src/lib/ai/capability-registry.ts is read/prepare-only; every capability has executionEnabled=false.
- src/lib/ai/action-command-registry.ts is intentionally empty; a string action name cannot authorize execution.
- Existing approval evidence is bound to immutable manifests, but positive domain command execution is not available.

These components are evidence of workflow foundations, not a functioning multi-agent scheduler or executable command system.

## 3. Required concepts

### 3.1 Mission

A mission is a user outcome and its bounded graph of tasks. It has a mission ID, root task ID, authenticated requester, tenant, active role snapshot, policy version, correlation ID, creation/expiry timestamps, mission status, and a digest over its immutable definition.

Mission status is derived from task states and dependency outcomes. It must not be independently writable by an agent or UI.

### 3.2 Task node

A task node is one bounded unit of specialist work. It references:
- one registered agent identity/type;
- one or more explicitly granted capabilities;
- a strict resource scope and expected versions;
- operation mode (read, prepare, or future execute);
- dependency step IDs;
- a deterministic input/result contract;
- expiry, idempotency and correlation identifiers.

A child task has exactly one parent task in the initial model. Multi-parent dependency is represented by DAG edges between steps, not by pretending a child has multiple security principals.

### 3.3 Delegation grant

A delegation grant is an immutable, revocable, time-bounded authorization record connecting a parent task to one child task. It must bind:
- grant ID and schema version;
- parent task ID and child task ID;
- delegating agent identity and receiving agent identity;
- tenant and authenticated mission requester;
- exact capability IDs and resource tuples (type, ID, tenant, expected version);
- allowed operation mode and maximum risk;
- policy version and parent task version;
- issued-at and expires-at timestamps;
- one-time nonce/idempotency key and revocation reference;
- canonical digest and append-only grant/revocation evidence.

The child receives only the intersection of the parent's current authority and the grant. A child must never receive additional resource types, resource IDs, capabilities, roles, risk, lifetime or operation modes beyond the parent. Parent cancellation, expiry, revocation or terminal failure must invalidate outstanding child grants unless a separately approved recovery policy explicitly permits a read-only reconciliation task.

### 3.4 Dependency edge

Each dependency edge names a predecessor and successor step and a required predecessor outcome. Initial supported dependency outcomes:
- succeeded_with_valid_result;
- succeeded_with_warning;
- human_approval_recorded (evidence only, not command execution);
- explicitly_skipped_by_policy is a terminal non-success outcome and blocks required dependents unless a future, separately validated edge contract explicitly marks that dependency optional.

Failed, timed-out, cancelled, stale or missing results block dependent steps. No implicit "continue on error" behavior is permitted. Any future optional dependency must be explicitly typed and policy-validated.

## 4. Mission DAG invariants

1. The graph is a directed acyclic graph. Self-dependencies, duplicate step IDs, unknown dependency IDs and cycles are rejected.
2. Every step maps to exactly one registered capability and one resource tuple inside the root task's permitted scope.
3. Every child task has exactly one parent and a valid delegation grant.
4. The child capability/resource/mode/risk set is a strict subset of the grant and parent authority.
5. Every resource belongs to the mission tenant; public resources are represented by explicitly approved public projection types, not by cross-tenant private records.
6. A dependency may be scheduled only after all required predecessor outcomes are durably persisted and revalidated.
7. A step's input references only declared, validated predecessor outputs; no arbitrary object injection or hidden prompt-state dependency.
8. A result is accepted only for its immutable persisted task, exact tenant, declared evidence resources, valid production window and expected side-effect declaration.
9. The scheduler uses optimistic task version checks and stable idempotency keys; it cannot dispatch the same task twice concurrently.
10. An ambiguous execution acknowledgement is an unknown outcome. Reconcile through the owning domain readback before any retry.
11. The plan and delegation digests are immutable. Any scope, policy, resource version, dependency or payload change requires a new plan/grant and, where relevant, new approval.
12. The scheduler itself has no domain writer privileges and cannot bypass the capability registry or call generic server functions.

## 5. Scheduler lifecycle

A future scheduler should implement these stages as explicit, persisted transitions:

1. Load the immutable root task and authenticated server-side principal.
2. Validate role, tenant, policy version, expiry and root resource scope.
3. Load and validate the immutable mission plan and digest.
4. Validate all nodes, edges, registered agent types, capabilities and resource versions.
5. Compute ready nodes from persisted predecessor states; do not trust client-supplied readiness.
6. Issue the minimum delegation grant for each ready child task.
7. Persist child task and grant before any specialist invocation.
8. Invoke only a registered read/prepare adapter in the initial release.
9. Persist specialist output with source evidence and sideEffectsPerformed=false.
10. Reconcile result evidence against the stored child task and resource scope.
11. Transition task state and append immutable event atomically.
12. Release downstream nodes only after required predecessor outcomes are durable.
13. Recompute mission status from authoritative persisted task states.
14. On failure, preserve completed work, block dependent work, and produce a precise partial-completion report.
15. On expiry or cancellation, revoke outstanding grants and prevent new child scheduling.

The first implementation must be synchronous or bounded and deterministic. Queue infrastructure, distributed workers, parallel execution and external agent providers are later decisions, not prerequisites to prove the core contract.

## 6. Persistence model proposal

Do not add tables until a migration review maps these concepts to existing tables and trigger conventions. If new persistence is required, prefer separate append-only evidence tables:
- ai_missions: immutable root mission identity, tenant, policy, digest and timestamps; mutable status only through guarded transition.
- ai_mission_steps: step identity, mission ID, task ID, agent type, dependency declaration and immutable step digest.
- ai_agent_delegations: one immutable grant per parent/child/capability/resource set.
- ai_agent_delegation_events: append-only grant, revoke, expiry and denial evidence.
- ai_mission_events: append-only mission lifecycle and scheduler decisions.

Constraints must enforce unique mission/step IDs, one parent per child in v1, unique delegation nonce, tenant consistency, valid references, immutable digest fields and terminal-state rules. Triggers must independently reject cross-tenant links, capability/resource expansion, invalid state transitions and result writes after expiry. Application checks alone are insufficient.

Before migration, determine whether ai_task_runs.parent_task_id, existing execution-plan step dependencies and task events already cover part of the required model. Avoid duplicate sources of truth.

## 7. Capability and agent registry design

The specialist registry should describe logical agent types, not credentials or executable code:
- stable agentTypeId and version;
- supported domain;
- supported input/output schema versions;
- allowed capability IDs;
- maximum risk and operation modes;
- required evidence types;
- data sensitivity ceiling;
- deterministic adapter identifier;
- lifecycle status (proposed, available_read_prepare, suspended, retired).

Agent type registration does not itself grant capabilities. At runtime, the authenticated task, delegation grant, capability registry, resource ownership and domain adapter must all agree. Unknown, suspended or retired agent types fail closed.

## 8. Human approval boundary

Human approval is not a generic mission-wide permission. Approval must be bound to a specific immutable action manifest and exact resource/version/policy/digest. A parent approval does not automatically authorize child actions. Approval of a mission plan authorizes only planning or read/prepare work unless a separate domain command approval is explicitly captured.

The orchestrator cannot be the approver for its own proposal. AI-admin, owner, merchant and customer identities remain distinct. Session expiry, revocation, tenant mismatch, requester mismatch, policy mismatch and resource-version drift all deny approval/consumption.

## 9. Recovery and concurrency

- Task creation is idempotent by stable task identity and mission/step uniqueness.
- Grant creation is idempotent by grant ID and nonce.
- Only one scheduler lease/version may claim a ready step at a time.
- A stale worker cannot commit a result or transition with an outdated task version.
- Replayed read/prepare work may reuse a persisted valid result rather than invoke the adapter again.
- A child task with an ambiguous side-effect state is quarantined; no automatic retry.
- Revocation races are resolved at the authoritative database boundary, not by an in-memory cache.
- Parent terminal states block new descendants. Existing completed child evidence remains immutable.
- Recovery actions are themselves recorded as task events and must not rewrite historical evidence.

## 10. Required test matrix before first read/prepare scheduler release

| Area | Required positive case | Required denial/fault case |
|---|---|---|
| Graph validation | Valid multi-step DAG | Cycle, self-edge, duplicate/unknown step, excessive fan-out |
| Scope | Child uses exact delegated resource | Cross-tenant resource, expanded resource ID/type |
| Capability | Registered read capability | Unknown capability, unregistered agent, prepare-to-execute escalation |
| Delegation | Parent grants bounded child scope | Child self-delegation, parent mismatch, expired/revoked grant |
| Persistence | Mission/step/grant persisted once | Duplicate IDs, digest mismatch, partial batch failure |
| Scheduling | Ready node starts after durable predecessor | Premature dispatch, failed predecessor, stale predecessor result |
| Concurrency | One worker claims step | Duplicate concurrent claim, stale lease/version |
| Result | Exact task result persisted once | Forged task envelope, evidence outside scope, sideEffectsPerformed=true in read/prepare |
| Recovery | Reuse exact persisted read result | Ambiguous side effect retried without readback |
| Cancellation | Outstanding grant revoked | Child scheduled after parent cancellation |
| Isolation | Same-tenant role-scoped access | Cross-role, cross-tenant, owner/admin privilege inheritance |
| Audit | Complete append-only lineage | Event deletion, forged actor, missing correlation |
| Human gate | Exact manifest approval evidence | Reused approval for changed payload/version or different child |
| Transport | Real Worker/RPC journey | Spoofed identity, expired session, malformed payload, server error misreported as denial |

Every release claim must identify exact commit, CI job, test suite and covered boundary. Local SQLite fixture success does not prove Cloudflare D1 production behavior or external identity integration.

## 11. Delivery sequence

**D0 — Contract audit:** reconcile task parent IDs, execution-plan edges, delegation schema, task state ledger and existing migrations. Identify duplicate or unused schema.

**D1 — Pure mission DAG validator:** implement typed graph validation and deterministic ready-node calculation without persistence or dispatch. Add exhaustive unit/property tests.

**D2 — Delegation validator:** bind child task scope to parent and grant; enforce expiry, revocation, risk and capability subset rules. No scheduler invocation.

**D3 — Persistence and database guards:** add only necessary migrations, immutable evidence tables, atomic task/grant creation and trigger-level tenant/scope guards.

**D4 — Read/prepare scheduler:** dispatch only existing registered adapters; persist outputs; reconcile results; no write commands and no external worker infrastructure.

**D5 — End-to-end role journeys:** customer and merchant read journeys plus supplier preparation; test partial failure, cancellation, expiry and tenant isolation.

**D6 — Independent assurance:** read-only mission lineage and exception reconciliation; no source ledger mutation.

**D7 — Separate command evaluation:** only after D0-D6 pass, evaluate one low-impact domain command through its own owner contract, fresh resource read, explicit approval, idempotency and readback. No implicit approval from the scheduler milestone.

## 12. Exit criteria

The orchestration foundation is accepted only when a root mission can be persisted, validated, decomposed into bounded child tasks, delegated under strict subset rules, scheduled in dependency order, completed through existing read/prepare adapters, reconciled from immutable evidence, safely cancelled/recovered, and reported with accurate partial status. All cross-tenant and privilege-escalation tests must pass on exact-head CI.

## 13. Non-goals and hard prohibitions

This specification does not authorize a non-empty command registry, business command dispatcher, generic SQL or tool executor, direct D1 access for agents, automatic approval, payout, reserve release, live currency movement, commission/Association/TAHAWY mutations, owner-policy changes, canonical product verification, publication, deployment, paid infrastructure or external identity-provider integration.

## 14. Change record

Documentation-only specification based on inspected source files. No runtime source, migration, capability, database binding, financial rule, ledger, deployment or publication changed. No tests were run by this documentation pass.


## Implementation evidence addendum — 2026-11-15

A subsequent source inspection confirmed that a pure delegation validator now exists at src/lib/ai/agent-delegation-contract.ts, with focused tests in tests/ai-agent-delegation-contract.test.ts. It validates parent/child linkage, agent identities, tenant, policy/correlation, expiry and lifetime bounds, resource/capability subset, mode attenuation, resource-version equality, ambiguous resource IDs and parent/child task identity separation. The validator explicitly does not create child tasks, authenticate agents, persist revocation evidence or dispatch work.

This changes the delivery status: the pure delegation-contract portion of D2 has a source implementation and test coverage; persisted grant/revocation, scheduler integration and database enforcement remain open. The test suite was extended in this pass to cover expired parent, invalid current-time input, unknown delegated resource, capability expansion, child creation before parent and duplicate delegated capabilities. Exact-head CI was pending immediately after this test-only commit; no local test execution is claimed.


## D1 implementation addendum — deterministic dependency readiness (2026-11-15)

A pure readiness derivation helper has been added to src/lib/ai/execution-plan-contract.ts as deriveAiExecutionPlanReadiness. It accepts a declarative plan and an explicit map of persisted predecessor outcomes, validates the plan shape and dependency graph, rejects unknown outcome keys/values and duplicate dependency edges, and deterministically partitions pending steps into ready, waiting and blocked sets. A failed, timed-out, cancelled, stale or policy-skipped predecessor blocks all dependent descendants in the current schema. Successful result, warning and recorded human-approval evidence satisfy dependency readiness. Approval evidence is only a workflow prerequisite signal; it does not authorize command execution. Optional dependency semantics require a future explicit edge schema and must not be inferred from a skipped outcome.

The helper does not persist a mission, claim a task, invoke an agent, perform I/O or dispatch a command. Existing execution-plan validation remains the authority check and accepted plans remain dispatchable=false. Tests were added for root readiness, downstream waiting, success progression, warning/approval outcomes, blocked-descendant propagation, independent branches, invalid outcome maps, duplicate edges and cycles. Exact-head CI is required before treating these tests as passing.


## D0 schema audit findings — 2026-11-15

Inspection of migrations/0186_ai_task_state_ledger.sql and migrations/0192_ai_task_execution_plan_ledger.sql confirms:
- `ai_task_runs` stores the full immutable envelope JSON and indexed tenant/state fields, but does not have a relational `parent_task_id` column or a database foreign key for parent-child task linkage. ParentTaskId currently exists inside the validated JSON envelope only.
- `ai_task_state_events` references the task run and is append-only, but does not record delegation grant/revocation lifecycle.
- `ai_task_execution_plans` stores one immutable plan per task, and its database guards independently enforce task/tenant/policy binding, read/prepare-only operations, capability/resource mapping and dependency references/cycle checks.
- No delegation-grant or revocation evidence table was present in the inspected migrations. This statement is limited to the inspected migration set; it is not a claim that every repository path was exhaustively enumerated.

**Design consequence:** do not treat the JSON parentTaskId as a database-enforced parent-child relationship. Before scheduler integration, D3 must decide whether to add a nullable relational parent_task_id with a self-reference and tenant-consistency trigger, or use a dedicated immutable parent-child/delegation relation. A grant record must bind parent and child IDs and be committed atomically with child creation. Revocation/expiry evidence must be independently persisted and checked at the authoritative write boundary. The existing pure validator cannot provide those persistence guarantees.

The readiness helper remains a pure projection over explicit predecessor outcomes. It does not prove those outcomes were persisted or authenticated; the future scheduler must load outcomes from the authoritative ledger and only then call the helper.


## D2 contract hardening addendum — 2026-11-15

The shared task-envelope schema now rejects duplicate capability IDs, in addition to its existing duplicate-resource and tenant-consistency checks. The pure delegation validator now requires its supplied current-time value to be an offset-aware ISO timestamp rather than accepting implementation-dependent Date.parse strings. Regression cases cover duplicate parent/child capability declarations and ambiguous local/natural-language time strings.

These are contract-validation improvements only. They do not add authenticated delegation issuance, persisted grants, revocation checks, child-task creation or scheduler integration.


**Persisted-outcome consistency:** readiness derivation rejects a task outcome if any declared predecessor is absent or is not a successful dependency outcome. This catches impossible histories such as a child result recorded before its prerequisite, including transitive cases. A scheduler must not silently accept or repair such histories; it must quarantine the mission, preserve evidence and require reconciliation.
