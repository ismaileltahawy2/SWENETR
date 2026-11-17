# SWENETR Mission DAG D3 Cross-Task Persistence Schema Design

**Date:** 2026-11-16  
**Status:** Design proposal only — not an executable migration  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Prerequisites:** D0 source audit, D1 readiness evidence, D2 delegation contract V2  
**Execution boundary:** read/prepare only; no scheduler, dispatch, business command or payout authority

## 1. Decision summary

D3 should add a narrow cross-task persistence layer around the existing AI task authorities. It must not create a second task state machine or copy the existing per-task execution-plan DAG.

The proposed layer consists of five tables:

1. `ai_missions` — immutable mission identity and root-task context; no mutable status.
2. `ai_mission_task_memberships` — the set of tasks belonging to one mission, with one root and delegated children.
3. `ai_agent_delegations` — immutable V2 parent-to-child grant facts, including nonce, exact scope, policy/version and digest.
4. `ai_agent_delegation_events` — append-only grant/revocation evidence; lifecycle state is derived from grant facts, expiry and events.
5. `ai_mission_dependency_edges` — immutable task-to-task dependencies across mission members; no per-task plan-step duplication.

The existing authorities remain unchanged:

- `ai_task_runs` + `ai_task_state_events`: authoritative task state and transition history.
- `ai_task_results`: immutable task result evidence.
- `ai_task_execution_plans`: the one bounded step DAG for each task.
- Existing approval and action-manifest ledgers: approval and prepared-action evidence only; neither is a delegation grant.

No `ai_mission_steps` table is proposed. Mission membership references whole task IDs. Per-task step dependencies stay in `ai_task_execution_plans.plan_json`.

## 2. Source facts this design must preserve

- Migration 0186 stores the immutable task envelope in `ai_task_runs`; its `parentTaskId` is JSON only, not a relational parent FK.
- Migration 0187 enforces optimistic version increments, legal task transitions, matching state events and no task deletion.
- Migration 0189 stores one immutable result per task. Result statuses are exactly `completed`, `needs_input`, `blocked`, and `failed`.
- Migration 0192 stores one immutable plan per task, with 1–30 steps and internal `dependsOn` references.
- Migrations 0195–0197 add plan mode, resource-version, unique-step, capability/resource-type, timestamp and SQL-shape guards.
- Migration 0205 requires new task rows to begin at `queued`, version zero; migration 0206 restricts post-result task transitions.
- Delegation V2 is a pure validator. Its digest is a deterministic SHA-256 integrity checksum, not a signature or proof of issuer identity. It does not authenticate agents, persist nonce uniqueness, check persisted revocation, create tasks or dispatch work.
- V1 remains unchanged and must not be reinterpreted as V2.

## 3. Proposed table contracts

The following is a logical schema contract, not SQL to apply. Exact column types, indexes, trigger syntax and migration implementation remain subject to D3b review.

### 3.1 `ai_missions`

Immutable mission root/context record:

- `mission_id` — primary key; UUID.
- `tenant_id` — required tenant boundary.
- `root_task_id` — required FK to `ai_task_runs.task_id`; unique across missions.
- `requester_kind`, `requester_id` — immutable requester snapshot.
- `policy_version`, `correlation_id` — exact mission context.
- `created_at`, `expires_at` — offset-aware timestamps; expiry cannot exceed root task expiry.

Required guards:
- Root task exists, has `parentTaskId = null`, is read/prepare-only, and matches tenant, policy version and correlation ID.
- Requester snapshot is the same identity bound into the root mission admission.
- Mission expiry is later than creation and no later than root task expiry.
- Mission identity and context cannot be updated or deleted.
- No `status`, `state`, `completed_at` or mutable progress field. Mission status/progress is a read projection derived from member task states, result evidence, dependencies and delegation events.

### 3.2 `ai_mission_task_memberships`

One row per task admitted to a mission:

- `task_id` — primary key and FK to `ai_task_runs.task_id`; enforces one mission per task in the first schema version.
- `mission_id` — FK to `ai_missions.mission_id`.
- `tenant_id` — duplicated only to support indexed tenant-scoped reads and database guards.
- `member_kind` — `root` or `delegated_child`.
- `admitted_at` — immutable timestamp.

Required guards:
- The `root` membership must match `ai_missions.root_task_id`; exactly one root membership per mission.
- A `delegated_child` membership must match one persisted delegation row for the same mission, tenant and child task.
- Task tenant, mission tenant, task policy version and mission policy version must agree.
- Membership is append-only; no moving a task between missions.
- A task cannot be admitted to a second mission.

No plan-step records are stored here. The immutable plan remains discoverable through its existing one-to-one task relation.

### 3.3 `ai_agent_delegations`

One immutable V2 grant per parent-child admission:

- `grant_id` — primary key; UUID.
- `schema_version` — fixed at 2.
- `mission_id`, `tenant_id`.
- `parent_task_id`, `child_task_id` — FKs to existing task rows; child task ID unique so a child has at most one parent.
- `delegated_by_agent_id`, `delegate_agent_id`.
- `requester_kind`, `requester_id` — immutable requester snapshot.
- `resources_json`, `capability_ids_json` — canonical bounded V2 grant scope; exact resource tuple includes type, ID, tenant and nullable expected version.
- `mode_ceiling` — `read` or `prepare`; never `execute`.
- `risk_ceiling` — `low` or `material`; critical is rejected by V2.
- `policy_version`, `parent_task_version`, `correlation_id`.
- `nonce` — unique with tenant (or globally unique if D3b selects the stricter form).
- `issued_at`, `expires_at`, `revocation_ref`.
- `grant_digest` — canonical V2 digest.

Required guards:
- Parent and child are distinct tasks in the same tenant. At grant-insert time the parent must already be a mission member; the child task row must exist but its membership is inserted only after the grant. This intentional order avoids a circular FK/trigger dependency between child membership and its grant.
- Parent task is an agent task; child principal is the named delegate agent.
- Child envelope `parentTaskId` equals the relational parent task ID.
- Parent and child policy/correlation values equal the mission context.
- Parent version equals the persisted current version at admission.
- Parent is in an admissible active read/prepare state (`policy_checked` or `dispatched`), is not terminal/expired, and has no persisted result at the instant of admission. A delegated parent must itself have an unexpired, unrevoked grant.
- Grant window is inside both parent and child task windows; child lifetime is inside grant lifetime.
- Grant resource tuples are an exact subset of parent resource tuples, including resource type, tenant and expected version; child resources are a subset of the grant.
- Grant capabilities are a subset of parent capabilities; child capabilities are a subset of grant capabilities.
- The mode ceiling cannot exceed the parent task mode; child mode cannot exceed the grant ceiling. Risk ceiling must cover each registered capability's risk, and `critical` is rejected. The task envelope has no independent risk field, so do not invent a parent-risk comparison. TypeScript V2 validation remains required; SQL independently enforces all facts representable from persisted task/grant rows.
- `UNIQUE(tenant_id, nonce)`; `UNIQUE(child_task_id)`; no update/delete.
- SQL cannot recompute SHA-256 using the current D1 schema contract. Trusted server code must verify the digest before admission; SQL preserves the immutable digest and source fields. The digest is not a cryptographic issuer signature.

### 3.4 `ai_agent_delegation_events`

Append-only evidence for the grant lifecycle:

- `event_id` — primary key.
- `grant_id` — FK to `ai_agent_delegations`.
- `event_type` — first version supports `granted` and `revoked` only.
- `actor_kind`, `actor_id`, `reason_code`, `occurred_at`.
- `idempotency_key` (revocation idempotency only). V1 does not duplicate a second digest: the grant digest binds the immutable grant, while event identity and append-only storage bind lifecycle evidence.

Required guards:
- Exactly one `granted` event for each persisted grant. A database `AFTER INSERT` trigger on `ai_agent_delegations` creates this event in the same SQLite statement/transaction using a deterministic event ID derived from `grant_id`; the same trigger also creates the matching delegated-child membership. Callers cannot create a grant without either derived row.
- At most one `revoked` event for each grant; its event ID must match the immutable `revocation_ref`, with a unique partial index on `(grant_id)` for `event_type='revoked'`.
- Revocation timestamp cannot precede grant issue time.
- Event rows cannot be updated or deleted.
- No mutable `revoked` flag or grant status column. Effective grant state is derived: grant exists, current time is before expiry, and no revocation event exists.
- An expired event is not required to make expiry effective; expiry is a timestamp predicate. If a future audit requirement needs explicit expiry observations, add a separately versioned event contract rather than treating a mutable status as authority.
- Denied admission attempts are not inserted as grants. Security-denial telemetry is a separate concern and must not weaken the successful-admission ledger.

### 3.5 `ai_mission_dependency_edges`

Immutable cross-task DAG edges:

- `edge_id` — primary key.
- `mission_id`, `tenant_id`.
- `predecessor_task_id`, `successor_task_id`.
- `required_outcome` — first version supports only `succeeded`.
- `created_at`.
- Unique edge identity on mission + predecessor + successor.

Required guards:
- Both endpoints are members of the same mission and tenant.
- Predecessor and successor differ.
- Duplicate edges are rejected.
- A recursive reachability guard rejects any edge that would create a cycle.
- Edges are append-only and cannot be updated/deleted.
- A dependent task is ready only when every required predecessor has `ai_task_runs.state='succeeded'` and its mode-matching immutable result: `read` requires result status `completed`; `prepare` requires `needs_input`. Existing migration 0204 enforces this state/result coupling. A result row alone, a plan-step status, a human approval record, or a model claim is not sufficient.
- A failed, rejected, timed-out, cancelled, blocked or policy-skipped prerequisite blocks required descendants. The existing readiness semantics remain authoritative for per-task plans; mission-level readiness applies the same fail-closed principle to cross-task edges.
- No optional-edge semantics are introduced in this version. Optional dependencies require an explicit future contract.

## 4. Atomic admission boundaries

### 4.1 Root mission admission

One D1 batch must create:
1. Root `ai_task_runs` row in `queued`, version 0.
2. Its initial `ai_task_state_events` row (version 0, from_state NULL, to_state queued).
3. `ai_missions` root/context row.
4. The `ai_missions` AFTER INSERT trigger creates the deterministic root `ai_mission_task_memberships` row in the same statement transaction.

The writer MUST NOT separately insert the root membership. The batch must fail as a whole if task identity, mission identity, tenant, authenticated requester, policy, correlation, timestamp or trigger-generated membership guards fail.

### 4.2 Delegated child admission

One D1 batch must create:
1. Child `ai_task_runs` row in `queued`, version 0.
2. Its initial queued state event.
3. Immutable `ai_agent_delegations` row. At this point the parent membership exists and the child task row exists.
4. The grant's `AFTER INSERT` trigger automatically appends its deterministic `granted` event AND creates the deterministic `delegated_child` mission membership. The membership guard verifies the matching persisted grant and exact tenant/mission/task tuple.
5. All declared cross-task dependency edges for the child, after both endpoint memberships exist.

The writer MUST NOT separately insert the child membership or granted event. Order statements so each trigger prerequisite already exists. A failure at any point must roll back the complete admission. D1 `batch()` is the intended transaction boundary; do not emulate a transaction with separate awaited writes.

A duplicate task ID, nonce, grant ID, event ID, membership or edge must reject the complete batch. Lost-ack recovery must read back exact persisted rows by stable idempotency identity; it must not blindly mint a new grant or child.

### 4.3 Revocation

Revocation appends one event; it never mutates the grant or task envelope. The authoritative database check must prevent new descendants from being admitted under a revoked grant or a parent that is terminal/expired. The future scheduler must re-check grant validity before starting a not-yet-started child and before admitting any grandchild.

Safe initial policy:
- Revocation closes future admission and further delegation.
- A not-yet-started child must not begin work after revocation.
- In-flight read/prepare work must not schedule additional steps after observing revocation.
- Already persisted immutable results remain evidence and are not erased.
- Any task cancellation/state transition must use the existing task-state transition writer and ledger; revocation does not silently rewrite task state.

The exact race policy for an already-running read/prepare operation remains a D4 scheduler decision, not a D3 persistence assumption.


## 4.4 D3b trigger-order and authority review — 2026-11-16

The full checked-in AI migration family 0185–0206 was re-read before finalizing the table contract. The following interactions are mandatory:

| Existing boundary | D3 consequence |
|---|---|
| 0186 task identity/envelope immutable; task events append-only | Do not add or mutate task-envelope parent links. Relational parentage belongs in the new grant table. |
| 0187 state/version transition guard and event/state matching | Child admission must insert the queued task first, then its version-0 queued event, before mission/grant records. |
| 0188 approval consumption advances execute task | Mission delegation must not reuse approval consumption or cause an execute transition. |
| 0189–0190 result ledger and immutable validity-window guards | A parent with any persisted result cannot delegate further work. |
| 0191 approval evidence immutable and bound to waiting execute task | Approval evidence remains separate from agent delegation. |
| 0192–0197 immutable read/prepare plan and SQL shape/resource/capability guards | Keep per-task step DAG and its resource/capability validation in the existing plan ledger; do not mirror it in mission tables. |
| 0198–0200 expiry/result-vs-timeout serialization | Parent expiry and result checks must occur in the same D1 write transaction as grant admission. |
| 0201 action manifest and approval binding | Do not treat an action manifest, approval or action digest as a delegation grant. |
| 0201–0204 completed-read output/evidence and success/result coupling | Cross-task readiness requires authoritative task success plus its valid persisted result; no model-supplied status can satisfy an edge. |
| 0205 queued/version-zero insertion | Every child task starts queued at version 0 and receives its initial event before grant admission. |
| 0206 completion-only transitions after successful result | A result-persisted parent cannot gain new children; existing task completion semantics remain untouched. |

### Required insert order and non-circular guards

The admission sequence is trigger-owned for derived records. Do not combine manual membership/event inserts with the triggers, because doing so creates duplicate writes and can invalidate the atomic admission.

**Root admission order**
1. Insert root `ai_task_runs` row (queued/version 0).
2. Insert root `ai_task_state_events` row (version 0, NULL → queued).
3. Insert `ai_missions` row after verifying root task tenant, policy, authenticated requester snapshot, correlation, envelope/column parity and validity window.
4. The mission `AFTER INSERT` trigger creates the deterministic root `ai_mission_task_memberships` row in the same statement transaction. The writer MUST NOT insert this membership separately.

**Delegated child admission order**
1. Insert child `ai_task_runs` row (queued/version 0).
2. Insert its initial queued state event.
3. Insert `ai_agent_delegations` row. The grant guard verifies: mission exists; parent is already a member; child task exists and is not already a member; both tasks and grant share tenant/policy/correlation/requester context; parent and child envelope columns/JSON have exact parity; parent is an agent in an active read/prepare state; parent version matches; parent has no result; parent is unexpired and, if delegated, its own grant chain is active; child envelope `parentTaskId` equals the proposed parent; child principal equals delegate; resource/capability/mode/risk/time scopes do not expand.
4. The grant `AFTER INSERT` trigger automatically inserts the sole `granted` event with deterministic ID `grant:<grant_id>`, actor = delegating agent, reason = `delegation_granted`, occurred_at = issued_at; the same trigger creates the deterministic `delegated_child` membership. The writer MUST NOT insert either derived row separately.
5. Insert cross-task edges only after both endpoint memberships exist. The recursive cycle guard evaluates all previously committed edges plus each earlier edge in the ordered D1 batch.

All explicit statements run in one D1 `batch()`; trigger-generated rows execute within their owning statement transaction. Any trigger or uniqueness failure must roll back the complete batch. No deferred FK behavior is assumed.

### Revocation event enforcement

- Grant creation event is database-generated; callers may not create a second grant event.
- Revocation is a caller-inserted event with `event_id = revocation_ref`; a `BEFORE INSERT` trigger checks the grant exists, event type is `revoked`, event ID matches the immutable reference, occurred_at is not earlier than issued_at, and no revocation already exists.
- A unique partial index on `grant_id WHERE event_type='revoked'` is the concurrency boundary.
- Event table update/delete triggers reject mutation.
- The grant table is immutable; no `revoked_at`, `is_revoked` or mutable grant status is introduced.
- Revocation actor authentication is not supplied by SQL. The trusted server boundary must derive actor identity from authenticated context and enforce who may revoke. SQL checks event shape, grant binding, timestamp and uniqueness.
- Child/grandchild admission checks the parent's grant chain for expiry/revocation in the same D1 batch. Scheduler-side rechecks remain mandatory before starting work.

### D3b explicit acceptance criteria

1. No circular trigger prerequisite exists in root or child admission.
2. A grant insert necessarily creates exactly one grant event.
3. A child cannot become a mission member without its matching grant.
4. A grant cannot be created unless its parent is already a member and the child task's immutable envelope binds to that parent.
5. No child/grandchild can be admitted under a revoked/expired ancestor grant.
6. No dependency edge can reference a task outside its mission.
7. A dependency edge that closes a multi-hop cycle is rejected.
8. All parent state/result/expiry checks are made at the database write boundary, not only in a stale TypeScript object.
9. Existing 0185–0206 triggers and state semantics are not replaced or weakened.
10. Mission status remains a derived projection, never a second task-state authority.


## 4.5 V2 contract-to-storage parity

The checked-in `agent-delegation-contract-v2.ts` and `task-contract.ts` were compared with the proposed storage fields. D3c must preserve these exact constraints:

- UUID fields: `grantId`, `missionId`, `parentTaskId`, `childTaskId`, and `correlationId`.
- `schemaVersion` is exactly 2.
- `delegatedByAgentId`, `delegateAgentId`, `tenantId`, `policyVersion`, and `revocationRef` are trimmed bounded IDs (1–128 characters).
- `requester` is the strict `taskPrincipalSchema` tuple (`kind`: human/system/agent, `id` bounded).
- `resources` has 1–50 strict task-resource tuples; each includes `type`, `id`, `tenantId`, and optional `expectedVersion` (1–128 characters). Canonical digest serialization writes absent expectedVersion as null.
- `capabilityIds` has 1–30 unique bounded IDs.
- `modeCeiling` is read/prepare only. Parent and child task envelopes themselves still allow execute at schema level, but V2 validation rejects execute-mode parent/child.
- `riskCeiling` schema accepts low/material/critical, but V2 validation rejects critical and checks each registered capability's risk against the ceiling. There is no risk field on `AiTaskEnvelope`; SQL must not pretend there is a persisted parent risk value.
- `parentTaskVersion` is a nonnegative safe integer and must equal the persisted current parent version at the write boundary.
- `nonce` is 16–160 characters and unique within tenant.
- `issuedAt` and `expiresAt` are offset-aware ISO timestamps; expiry must follow issue time.
- Grant resources must be a strict subset of parent resources and child resources a subset of the grant, comparing resource type, ID, tenant and nullable expected version. Grant capabilities are a subset of parent capabilities; child capabilities are a subset of the grant.
- `grantDigest` is `sha256:` plus 64 lowercase hexadecimal characters. Server code must derive and compare it before insert; it is an integrity digest, not an issuer signature.

The task envelope's `parentTaskId` is nullable and immutable in `envelope_json`; root mission admission requires NULL, and delegated child admission requires an exact match to the relational grant's `parent_task_id`. The task resource schema already requires every resource tenant to equal its task tenant. D3 SQL must preserve these constraints and keep V1's bare `resourceIds` semantics separate.


### Digest scope decision

The D3b review removes proposed `mission_digest` and `edge_digest` columns from the first schema version. Their canonical byte representation and validation contracts do not exist in the current source, and immutable primary keys, tenant-bound foreign keys, unique edge identity and append-only triggers already provide the required database integrity. Do not add unverified digest columns merely for symmetry. The V2 `grant_digest` remains mandatory because its canonicalization algorithm and schema are already defined and validated in source. A future mission/edge digest requires a separately specified canonical contract and test vectors before schema inclusion.

## 5. Integrity and concurrency invariants

The schema and server admission writer must prove all of the following:

1. One mission has exactly one root task.
2. One task belongs to at most one mission.
3. One child has at most one parent grant.
4. One tenant-scoped nonce can be consumed only once.
5. Grant, child, parent and mission tenant identities agree.
6. Parent version is current at the database write boundary.
7. No grant is admitted after parent terminal state, parent expiry, persisted result or revocation.
8. Resource, capability, mode and risk scope never expand down the delegation chain.
9. Grant expiry never exceeds parent expiry; child expiry never exceeds grant expiry.
10. Every persisted grant has exactly one creation event.
11. Revocation is append-only and unique per grant.
12. Cross-task dependency endpoints belong to the same mission.
13. The cross-task graph remains acyclic.
14. Task state is never copied into mission state.
15. Per-task plan steps/dependencies are never copied into mission membership or cross-task edges.
16. No execute-mode grant, scheduler, dispatch or business command is enabled by D3.

## 6. Required test matrix before a migration is accepted

Focused SQLite/D1-adapter tests must cover:

- Valid root mission and valid child admission.
- Atomic rollback when each statement position in root/child admission fails.
- Duplicate task, mission, grant, nonce, event, membership and edge identities.
- Cross-tenant parent, child, resource, mission and requester substitutions.
- Parent/child policy or correlation mismatch.
- Stale parent task version and concurrent competing child admission.
- Parent terminal, expired or result-persisted admission rejection.
- Child envelope parentTaskId mismatch.
- Resource type/ID/tenant/version escalation.
- Capability expansion, unknown capability, unsupported risk and mode escalation.
- Execute-mode parent/child rejection.
- Not-yet-issued, expired and overlong grant/child windows.
- Altered digest rejection before persistence.
- Automatic grant-created event insertion, deterministic event ID, duplicate event rejection, and rollback if the event trigger fails.
- Revocation event identity, timestamp, authorization boundary, uniqueness and append-only guards.
- Revoked grant rejection for future child/grandchild admission.
- Membership cannot be moved or duplicated across missions.
- Cross-mission, cross-tenant, self-loop and duplicate dependency rejection.
- Multi-edge cycle rejection, including a cycle that would close through several existing edges.
- Required predecessor success gating; failure, rejection, timeout, cancellation, blocked result and policy skip all block dependents.
- Existing V1 records and validators remain byte/behavior compatible.
- Mission read model derives status and cannot write authoritative status.
- No test can dispatch an agent or execute a business/financial command.

The local harness must run twice against its isolated test database and prove every exact migration filename appears in `d1_migrations`. Then run focused AI contract/ledger tests and the configured CI workflow on the exact commit. Passing these checks proves only the tested local/CI surface, not preview or production migration state.

## 7. Migration sequencing and current runner evidence

- `package.json` pins Wrangler `4.151.1`; `bun.lock` resolves Wrangler `4.151.1`.
- Upstream workers-sdk issue #13568 documented filesystem-order migration application in an older Wrangler line and a maintainer comment states the ordering fix was included from 4.80.0. This makes the current pinned version newer than the cited fix, but the project's local harness has not yet been executed; empirical local order and exact migration-ledger behavior remain an acceptance gate.
- The local harness is explicitly test-only, uses the all-zero placeholder database ID and `--local` on every D1 command. It applies migrations twice and verifies exact filenames against `d1_migrations`.
- The standard `verify.yml` CI workflow does not invoke `test:d1:local`.
- Candidate filename after all gates: `0207_ai_mission_delegation_graph.sql`. This is a reserved proposal, not a created file or approved migration. Do not rename, reorder or rewrite historical migration files.
- No preview/production migration, remote D1 query or migration-history assumption is authorized.

References:
- Cloudflare D1 migrations: https://developers.cloudflare.com/d1/reference/migrations/
- Cloudflare D1 batch transaction semantics: https://developers.cloudflare.com/d1/worker-api/d1-database/
- Wrangler migration ordering issue and resolution discussion: https://github.com/cloudflare/workers-sdk/issues/13568

## 8. Explicit non-goals and release gates

D3 does not:
- Implement a scheduler or agent runtime.
- Enable execute mode, dispatch, external tool use or business commands.
- Add commerce, order, inventory, referral, commission, TAHAWY, FX, payout or owner-policy writes.
- Change V1 delegation semantics or existing task-state transitions.
- Apply a migration to any database.
- Claim that CI or local D1 tests passed when they have not run.

Ordered gates:
- **D3a — migration runner:** run the exact-head local-only D1 harness; record Wrangler version, ordered application output, second-run no-op, and exact ledger equality.
- **D3b — schema review:** approve the five-table logical model, constraints, trigger ordering, event semantics, indexes and cycle guard.
- **D3c — implementation:** only after D3a/D3b, author the uniquely numbered migration and focused tests on this branch.
- **D3d — verification:** run local D1 harness, focused AI tests and exact-head CI; document all failures and all untested surfaces.
- **D4 — scheduler:** separate architecture and authorization review; remains disabled until persistence, concurrency, revocation and recovery are proven.

**Current disposition:** D3 logical design is documented. Migration implementation, local D1 execution, scheduler, dispatch and production changes remain not performed.


## 5. D3c consolidated admission and SQL-integrity contract — 2026-11-16

This section supersedes the earlier manual membership insert steps in Sections 4.1, 4.2 and the D3b insertion-order description wherever they conflict. The five-table design remains unchanged.

### 5.1 Trigger-owned membership completion

- `AFTER INSERT ON ai_missions` creates the deterministic `root` membership. The mission insert guard validates the existing root task and authenticated requester/policy/correlation context; the membership guard validates the exact root task, mission and tenant tuple. The root writer does not separately insert membership.
- `AFTER INSERT ON ai_agent_delegations` creates the deterministic `granted` event and the deterministic `delegated_child` membership in the same statement transaction. The grant guard validates an existing parent membership and child task row. The membership guard validates the just-inserted grant tuple. The child writer does not separately insert either derived row.
- Trigger-generated IDs must be deterministic, stable on replay, and within the destination column bounds. Caller-supplied duplicate event or membership rows must fail through primary/unique constraints.
- Append-only triggers prevent update/deletion of memberships and delegation events. Revocation remains a separately authenticated append-only event.

### 5.2 Consolidated atomic admission order

**Root mission:** insert task queued/version 0 → insert initial queued event → insert mission. The mission trigger inserts root membership.

**Delegated child:** insert child task queued/version 0 → insert initial queued event → insert grant. The grant trigger inserts the granted event and child membership. Insert cross-task dependency edges only after both endpoints are members.

All statements are submitted in one D1 `batch()`. A trigger failure, uniqueness conflict, FK violation or cycle rejection must roll back every earlier statement in that batch. A retry after a lost acknowledgement reads back by the original stable mission/task/grant IDs and verifies exact payload identity; it does not generate replacement IDs or widen scope.

### 5.3 Relational integrity

Use composite tenant-aware foreign keys for task, mission, grant and edge references, backed by the corresponding parent unique indexes. Membership `task_id` remains the primary key; grant `child_task_id` and `(tenant_id,nonce)` remain unique. Verify foreign-key enforcement on every D1 connection path.

Grant JSON columns must be valid bounded arrays with strict element shapes, bounded counts and unique resource/capability identities. Scope comparisons operate on typed fields via `json_each`, including exact nullable `expectedVersion`; raw JSON string or array-order equality is prohibited.

### 5.4 Requester and policy authority

V2 authenticated `requester` is distinct from the task envelope `principal`. The root mission requester comes from authenticated server context and is not inferred from the root task principal. Every grant requester snapshot must equal the mission requester; parent/child task principals are separately bound to delegator/delegate agent identities.

The task/grant `policyVersion` must resolve to an immutable policy release that pins the capability-registry interpretation. The current registry's local `version: 1` field alone does not establish that arbitrary `policyVersion` strings change when capability attributes change. Resolve this release-binding contract before writing a persistence migration.

### 5.5 Cross-task cycle enforcement

For a candidate edge `predecessor → successor`, reject when the existing graph already has a path from successor to predecessor. The SQL trigger should use a recursive CTE over reached task IDs with `UNION` deduplication, not delimiter-concatenated paths. It must also reject self-edges and endpoints outside the same mission/tenant. Verify the exact CTE on the pinned D1/SQLite engine; a D1 batch inserting multiple edges must reject and roll back if any later edge closes a cycle.

### 5.6 V2 digest compatibility gate — source remediation recorded

The D3C-01 source-level remediation is now present in `agent-delegation-contract-v2.ts` and its tests:

- Resource tuple keys use explicit JavaScript string relational comparison (`<` / `>`) rather than locale-sensitive `localeCompare`.
- Capability IDs use JavaScript's default code-unit array sort.
- Four fixed SHA-256 vectors cover the default single-resource grant, reordered multi-resource/capability input, case-distinct resource IDs, and punctuation-distinct IDs with absent versus present `expectedVersion`.
- The multi-resource vectors verify that reversing input order does not change the digest.

This closes the identified locale-sensitive comparator at source level; it does **not** establish cross-runtime compatibility. The four vectors still require execution in the repository's Bun test environment and deployed Worker runtime against the exact accepted HEAD. The V2 digest remains an integrity checksum, not an issuer signature. Do not persist grants until exact-head tests and Worker verification pass. Any future change to canonical bytes remains a V2 compatibility decision.

### 5.7 Explicit non-claims and pre-migration gates

- SQL can enforce persisted tuple, tenant, time, subset, uniqueness, append-only and graph invariants. It cannot authenticate the requester/revocation actor or independently resolve capability registry semantics; the trusted writer must do so at the final admission boundary.
- No mission status column, duplicate per-task step DAG, execution mode, scheduler, dispatch or business command is introduced.
- Before migration 0207: close policy-release binding; freeze V2 digest vectors; test trigger-generated memberships/events, composite FKs, JSON guards, revocation races, lost-ack recovery, cycle rejection and full-batch rollback with the pinned local D1 harness.
- No migration, runtime writer, test execution, database mutation or production behavior is authorized by this design addendum.


### 5.8 Task-row / envelope parity at the D3 write boundary

Migration 0186 guarantees valid JSON and immutable task identity fields, but D3 must not assume that every relational task column is fully reconciled with every envelope field by the existing migration family. The mission/grant triggers must verify the exact parity for each participating task:

- `task_id`, `tenant_id`, `principal_kind`, `principal_id`, and `mode` equal `taskId`, `tenantId`, `principal.kind`, `principal.id`, and `mode` in `envelope_json`.
- The mode is only `read` or `prepare`; policy version and correlation ID are present, bounded and match the mission/grant.
- `createdAt` and `expiresAt` parse as valid timestamps; expiry is strictly later than creation; the row creation timestamp matches the envelope instant.
- Root task `parentTaskId` must be explicitly JSON `null` (`json_type(...)= 'null'`), not a missing key.
- Delegated child `parentTaskId` must be JSON text exactly equal to the grant's parent task ID.
- Optional idempotency/approval fields must be reconciled with their relational columns whenever present/used.

The strict server-side Zod validator remains required. SQL parity guards are defense-in-depth against direct SQL rows whose JSON is syntactically valid but whose envelope and indexed relational identity disagree.


### 5.9 Composite grant linkage and deterministic trigger identities

The membership row must carry nullable `grant_id`: it is NULL for the root member and required for `delegated_child`. For delegated members, enforce a composite foreign key `(grant_id, mission_id, tenant_id)` to the matching unique parent key on `ai_agent_delegations`; the membership trigger additionally checks `child_task_id = task_id`. This prevents a grant identifier from being rebound to a different mission or tenant even if application code supplies a valid-looking ID. Root membership must have `grant_id IS NULL`; delegated membership must have a non-NULL grant ID.

No synthetic membership primary key is needed: `task_id` is already the membership primary key and each task can belong to at most one mission. The generated grant event ID is `grant:` concatenated with the canonical UUID grant ID; a UUID is 36 characters, so this identifier is 42 characters and remains below the existing 160-character event-ID bound. These formats are fixed for schema version 1 and covered by exact-string tests.

### 5.10 Immutable policy-release binding — contract defined; implementation gate remains open

For D3 version 1, `policy_version` is intended to be an immutable policy-release identifier, not a mutable label. The release artifact it names must pin the exact capability registry content (including capability IDs, mode, risk, resource types, allowed roles, scope and execution-enabled state). The admission writer must load that exact release and reject unavailable or mismatched releases; it must not validate against whichever registry happens to be current in process memory. Any change to capability semantics requires a new release ID. The release artifact and its content digest must be retained for audit for at least as long as grants referencing it are retained.

**This is not implemented or closed by the current source.** The current V2 validator compares the three `policyVersion` strings for equality, but resolves capability IDs against the process-global `AGENT_CAPABILITIES` object. The registry entries expose a local `version: 1`; there is no immutable release manifest, canonical registry digest, release lookup/resolver, or historical-release test in the reviewed source. Therefore a grant's policy string does not yet prove which exact capability semantics were used when it was admitted.

Before D3 migration 0207 or any trusted persistence writer:
1. Define a versioned policy-release manifest with a deterministic canonical representation covering every security-relevant capability field; exclude presentation-only descriptions unless explicitly treated as policy.
2. Derive and pin a content digest for each immutable release; reject duplicate release IDs with different content.
3. Make V2 admission resolve `policyVersion` to that exact manifest and evaluate capabilities from the resolved release, never from the mutable current registry.
4. Preserve historical releases and prove that a grant referencing release A is evaluated against A after release B becomes current.
5. Add tests for unknown release, digest mismatch, changed capability mode/risk/resource types/roles/scope/execution flag, and stable historical resolution.

Do not add release contents to the grant digest or alter V2 canonical bytes as an incidental fix. If the existing `policyVersion` field cannot unambiguously identify an immutable manifest, treat any schema change as an explicit V3 compatibility decision. This is a blocking admission/persistence gate, not a claim of completed implementation.

### 5.11 Stable lost-ack readback contract

Root admission retries retain the original `mission_id` and `root_task_id`; child admission retries retain the original `grant_id`, `child_task_id`, `parent_task_id`, and tenant-scoped nonce. After an ambiguous acknowledgement, the writer reads back by those stable identities and compares the complete immutable tuple: tenant, mission, requester, task envelope identity, parent/child linkage, policy release, resource/capability scope, validity window, revocation reference and grant digest. An exact match is an idempotent success; a missing row or any conflicting field is a hard conflict requiring investigation. Never generate replacement IDs, rotate the nonce, or widen scope automatically on retry.


### 5.12 Existing SQL capability/resource allowlist parity — blocking verification finding

A source-to-migration comparison found that the TypeScript capability registry currently exposes nine capability IDs, while migration `0196_ai_execution_plan_capability_resource_guards.sql` contains explicit SQL mappings for only five. The following four registered capabilities have no corresponding SQL `WHEN` mapping:

- `merchants.public.directory.read` → `public_merchant_summary`
- `platform.public.stats.read` → `public_platform_stats`
- `orders.customer.timeline.read-own` → `customer_order`
- `orders.merchant.timeline.read-own` → `merchant_order`

The trigger's `ELSE NULL` branch makes an unmapped capability fail the comparison for any non-NULL resource type. Consequently, a plan accepted by the TypeScript registry for one of these four valid capability/resource pairs will be rejected at the SQL insert boundary. This is a TypeScript/SQLite policy-parity defect, not an authorization bypass.

The repository already contains a regression test in `tests/ai-execution-plan.test.ts` named `SQL capability/resource map stays aligned with the TypeScript registry`; it iterates every registered capability/resource pair and asserts that the migration contains the exact mapping. That test should fail against the reviewed source/migration pair. Its result is **not yet observed**, because exact-head Bun/CircleCI verification remains pending.

Required remediation before treating the planning/persistence boundary as verified:
1. Preserve migration 0196 as historical migration evidence; do not silently rewrite an already-applied migration.
2. Add a forward-only migration that replaces the trigger with the complete, reviewed registry/resource allowlist, or move to a generated/shared source of truth only if the migration reproducibility and deployment model support it.
3. Keep the parity test and add SQL insert acceptance cases for each currently missing pair, plus rejection cases for unknown IDs and mismatched resource types.
4. Run the full Bun suite and exact D1 harness against the exact head; verify migration replay from a clean database and upgrade from a database where 0196 is already applied.

Do not number or implement the corrective migration until the migration ledger/order and deployment compatibility are reviewed. No migration or database mutation is authorized by this finding.


### 5.13 Historical execution-plan content trigger has the same stale allowlist

A second inspection of migration 0192 found that `trg_ai_execution_plan_content_guard` independently hard-codes a five-capability allowlist. Its capability-to-operation `CASE` accepts only the original catalog, customer-order, merchant-order, merchant-inventory, and supplier-workspace capabilities. Its resource-scope check is generic, but the operation `CASE` returns NULL for the four later registry capabilities.

This means the 4 missing registry capabilities are blocked twice at the database boundary:
- Migration 0192 rejects them through its capability-to-operation allowlist.
- Migration 0196 rejects them through its capability-to-resource-type allowlist.

Migration 0196 is therefore not the sole repair point. A future forward-only migration must replace **both** triggers, retaining their existing independent protections:
- 0192: task-bound capability membership, allowed operation, resource-in-task-scope, dependency existence and cycle rejection, plus plan identity/digest checks.
- 0196: capability-to-resource-type equality and timestamp row/JSON consistency.

The existing parity test in `tests/ai-execution-plan.test.ts` checks only that migration 0196 text contains every registry capability/resource pair. It does not currently assert that migration 0192's capability-to-operation mapping covers every registry entry. Add a parallel operation-map parity assertion and SQL-level acceptance tests for all nine current capabilities. Preserve explicit rejection for unknown IDs, wrong operation, wrong resource type, out-of-task scope, and executable operations.

The local execution-plan test setup currently applies migrations 0186, 0187, 0192, 0195, 0196 and 0197 directly. Any forward migration must be added to this isolated in-memory setup; separately, the D1 harness must verify clean replay and upgrade from a ledger with 0192/0196 already applied. The repository currently has migrations through 0206, so the next available sequence number appears to be 0207, but sequence allocation remains **unapproved pending full migration-order and duplicate-number review**.

No source or SQL was changed in this review. The precise repair remains a forward-only migration replacing both triggers, accompanied by source/migration parity and SQL behavior tests. Do not treat either TypeScript acceptance or migration text assertions alone as proof of database acceptance.


### 5.14 Policy-version string is not resolved by the current task authorization path

The source review expanded beyond the V2 delegation validator:

- `createSessionBoundAiTask` in `src/lib/ai/server-task-factory.ts` reads the current process-global `AGENT_CAPABILITIES` map and writes the literal `policyVersion: "commerce-ai-v1"`.
- `authorizeAiTask` in `src/lib/ai/task-authorization.ts` checks identity, tenant, time window, capability role/resource/scope and mode through the current registry, but does not resolve or validate the task's `policyVersion`.
- `validateAiExecutionPlan` compares plan and task policy-version strings for equality, then resolves each capability from the current global registry.
- `validateAgentDelegationV2` compares parent/grant/child policy-version strings, then resolves capability IDs from the current global registry. Repository source references found in this review show no application caller of this V2 validator; the observed references are its definition and contract tests. This should be treated as an unconnected contract, not as an active trusted delegation path.
- Approval/action-manifest persistence carries the policy-version string as a snapshot/equality field, but the inspected code does not resolve it to an immutable capability manifest.

Therefore changing only V2 admission would leave task creation, task authorization, execution-plan admission and action/approval evidence bound to the mutable current registry. A complete immutable policy-release design must identify one trusted resolver boundary and use it consistently across those paths, or explicitly keep unversioned/current-registry paths outside any claim of historical policy reproducibility.

Before implementation, inventory every capability consumer and classify it as (a) current-registry preflight, (b) persisted policy-bound artifact, or (c) trusted admission. Define the compatibility rule for existing `commerce-ai-v1` rows and `policy-v1` fixtures; do not silently reinterpret old identifiers. Preserve the V2 grant digest's current canonical bytes: its policy-version string remains part of the digest, while the immutable release manifest is resolved independently and must not be inserted into the grant's canonical payload without an explicit schema-version decision.

No source or runtime behavior changed. This finding extends the open policy-release gate in Section 5.10; it does not authorize dispatch or migration 0207.


#### 5.14.1 Action-manifest admission also resolves the current registry

A targeted follow-up of `src/lib/ai/action-manifest-contract.ts` confirmed that `validateAiActionManifest` first checks manifest/task policy-version string equality, then looks up the capability with `Object.values(AGENT_CAPABILITIES).find(...)`. It does not resolve the manifest's policy version to a historical capability snapshot. The action-command registry is currently empty and the returned manifest decision is explicitly `dispatchable: false`; this finding does not imply an active action execution path. It does mean that any future command registration must be gated on the same immutable release-resolution contract, not only on the action manifest digest or task string equality.


### 5.15 Migration filename sequence audit — 2026-11-17

A complete filename inventory of the 213 checked-in SQL migrations on this branch found the highest numeric prefix is 0206 and the following duplicated prefixes already exist:

- 0116: 2 files
- 0117: 2 files
- 0118: 3 files
- 0119: 2 files
- 0122: 2 files
- 0123: 2 files
- 0180: 2 files
- 0201: 2 files
- 0202: 2 files

Missing numeric prefixes in the range 0001–0206 are 0054, 0133 and 0142. The next unused prefix is 0207, but uniqueness alone does not prove migration safety. Wrangler's actual lexical application order and the local D1 migration ledger must be checked; do not infer that the numeric prefix is a global ordering guarantee. A new migration must be tested both from a clean local D1 database and as an upgrade after the existing 0192/0196 triggers have already been applied. The checked-in local D1 harness is fail-closed to its placeholder local database, but no migration run was performed in this review.


#### 5.14.2 Current server read/prepare routes use the unversioned authorization path

The route-level call graph was checked in `src/lib/api/commerce.functions.ts`:
- `readAiCommerceResource` creates a task through `createSessionBoundAiTask`, then calls `authorizeAiTask` before persisting the task and reading the commerce projection.
- `prepareAiSupplierWorkspace` follows the same factory → `authorizeAiTask` → task persistence path.
- The factory pins `commerce-ai-v1`, but the authorization helper does not resolve that identifier; it checks the process-global current registry.

This makes the missing policy-release resolution relevant to the active read/prepare server path, not only to unused V2 delegation and future action-manifest paths. The current routes remain human-session-bound, role/owner-scoped, read/prepare-only and have no AI dispatch path. The finding is about reproducibility of the policy decision attached to a persisted task, not a claim that current authorization is bypassed.

The next design step must choose a release resolver for the active factory/authorization path first, then align execution-plan, delegation and action-manifest validators before any of them are treated as durable historical authorization evidence.
