# HR3j — cancellation-request snapshot race closure

**Status:** Architecture specification only. No migration, service change, API/UI exposure, production D1 migration, or deployment is authorized by this document.

## 1. Finding

The HR3f request service reads the mission, tasks, dispatches, leases, effect intents, execution attempts, and verifier observations in one D1 batch, hashes that projection, then inserts the immutable request in a separate database operation.

The insert currently rechecks mission ownership, tenant, plan digest, non-terminal mission status, mission update timestamp, and task count. Migration 0212 invalidates a request when covered sources change after the request row exists. These protections do not provide a complete compare-and-set over every source between the evidence-read batch and the request INSERT: in particular, effect-intent and verification-evidence mutations in that interval are not represented by the task-count/mission-update checks, and the 0212 request invalidation triggers cannot invalidate a request row that has not yet been inserted.

This is a narrow but material race. Do not describe HR3f as fully atomic across source read and request persistence until it is closed.

## 2. Required invariant

A cancellation request may be persisted only if the complete execution-evidence source set is unchanged between the canonical snapshot read and the request INSERT.

A source mutation after the request INSERT must continue to create the existing append-only HR3g invalidation record and prevent a reviewer decision.

The two windows have distinct controls:
- **Before INSERT:** source-revision compare-and-set rejects a stale snapshot.
- **After INSERT:** migration 0212 invalidation triggers must continue to invalidate the request.

No request operation may mutate mission/task state, release leases, revoke dispatches, call providers, retry work, reverse effects, or settle financial records.

## 3. Proposed repository-level design

### HR3j-a — durable mission source revision

Implemented in migration `0216_agent_mission_cancellation_request_source_revision.sql`: a dedicated monotonic revision ledger exists for every mission before a cancellation request is attempted, independently of the later approved cancellation execution fence.

The ledger must:
- bind exactly one row to each mission and tenant;
- initialize existing missions during migration and initialize newly inserted missions through a database trigger;
- start from a deterministic nonnegative revision;
- permit only an exact old_revision + 1 advance;
- reject tenant/mission identity changes and deletion;
- update in the same SQLite/D1 transaction as the source mutation that advances it.

Do not reuse agent_mission_cancellation_source_revisions from migration 0214 as-is: its insert guard and initialization intentionally require an approved execution fence, which is later than request creation.

### HR3j-b — source mutation coverage

Advance the request-source revision for every source that contributes to HR3f's canonical snapshot:
- mission UPDATE;
- task INSERT and UPDATE;
- dispatch INSERT and UPDATE;
- lease INSERT and UPDATE;
- task-event INSERT;
- effect-intent INSERT and UPDATE;
- execution-attempt INSERT and UPDATE;
- verification-evidence INSERT.

Each trigger must resolve the exact mission through the source row's task/effect/attempt relationships. Missing or ambiguous parent linkage must fail closed rather than silently skip revision advancement.

Keep HR3g invalidation triggers in place. The new revision ledger closes the pre-request race; HR3g remains responsible for post-request invalidation.

### HR3j-c — snapshot binding and conditional persistence

Implemented: the immutable cancellation-request record and canonical request digest include the observed source revision; new requests use schema version `v2`, while historical `v1` requests remain immutable and are invalidated during migration.

Implemented: the HR3f read batch reads the source revision alongside the mission and child evidence. The request INSERT requires the same mission, tenant, plan identity, non-terminal status, task count, and exact observed source revision. The database insert guard independently enforces the revision binding.

The INSERT and its generated request event must remain atomic. If the revision has advanced, return a conflict and require a fresh request/snapshot. Do not retry the INSERT with the stale snapshot.

The request's schema version must distinguish the revision-bound contract from the earlier v1 request format. Existing immutable requests must remain readable and auditable; do not rewrite historical request hashes.

### HR3j-d — regression tests

SQLite integration tests currently cover the pre-INSERT stale-source race, mission/task/task-event revision advancement, and the full committed-effect cancellation lifecycle on the revision-aware request path. Remaining source-operation-specific and legacy-v1 migration assertions are listed as follow-up hardening.

Remaining recommended coverage:
1. Every listed source mutation increments the correct mission revision exactly once.
2. A mutation to another mission does not increment the target mission's revision.
3. A stale revision captured by the snapshot read is rejected by the request INSERT.
4. A source mutation after request insertion creates the existing HR3g invalidation and prevents decision insertion.
5. A fresh request after a pre-insert conflict binds the new revision and can proceed through the existing reviewer decision path.
6. Revision ledger identity changes, skipped increments, direct decrement, and deletion are rejected.
7. Existing v1 request rows remain immutable and auditable after migration.
8. No mission/task state, lease, dispatch, effect, attempt, verification, or financial record is mutated by request creation.

Run the exact targeted tests and CircleCI verify on the branch head. Report any failed or reverted test separately; do not infer success from a later unrelated green build.

## 4. Migration and rollout boundary

The implementation should use a new ordered migration after 0215. Repository tests must apply the complete migration sequence. Production D1 migration remains a separate explicit gate and is not authorized here.

No public route, cancellation UI control, provider integration, automatic retry, mission cancellation, wallet, commission, Association, TAHAWY, reserve, payout, or settlement behavior is part of HR3j.

## 5. Acceptance gate

HR3j is complete only when:
- all source mutations are covered by the request-source revision ledger;
- the request INSERT binds the revision captured with the canonical snapshot;
- pre-insert stale evidence is rejected;
- post-insert changes still invalidate the request;
- all regression tests and exact-head CircleCI verify pass;
- documentation distinguishes repository implementation, tests, production migration, and deployment.

The pre-INSERT source-revision race is closed in repository code and passing CI. Mission cancellation remains unexposed; production D1 migration and deployment remain separate explicit gates.
## 6. Follow-up hardening — unreachable re-parent/delete triggers

A second source audit checked the actual SQLite guards rather than assuming source rows were mutable. The task schema rejects mission/task-scope changes and task deletion; dispatch and lease schemas reject identity changes and deletion; effect intents and execution attempts are immutable in their binding columns and retained; verifier evidence rejects UPDATE and DELETE. Therefore the re-parenting and pre-delete revision triggers initially added by migration 0217 could not commit a source mutation and were unreachable.

Migration `0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql` drops those 11 unreachable re-parent/delete triggers. The effective revision contract is now explicit: migration 0216 advances revisions for allowed source INSERT/UPDATE operations; existing immutable/retention guards reject re-parenting and deletion before commit. No deletion is converted into an invalidation event because deletion itself is not an allowed source operation.

The cancellation test suite applies migration 0222 after 0217 in all 12 relevant setup paths. A dedicated regression confirms the 11 triggers are absent after cleanup and that task re-parenting and deletion remain rejected by the owning schema. CircleCI `ci/circleci: verify` passed for test commit `82698f74d0d3b1013fe0fd9ca9fa03d77985b267`.

### 2026-11-16 regression-coverage closeout

- The pre-INSERT race test now commits a task `updated_at_epoch_seconds` mutation after the canonical read batch. It does not change mission `updated_at` or task count, so the revision compare-and-set is the only request-insert guard that detects this specific race. The regression passed in CircleCI commit `01367e88f452f0c5247c52791a078accb6ffbfff`.
- A dedicated migration regression inserts a historical immutable `v1` request before migration 0216, then proves migration 0216 preserves it and appends the required invalidation record. CircleCI passed for `01a1f1519310db7cdd31e0a622422219811d657b`.
- The committed-effect cancellation lifecycle now asserts source revision advancement after dispatch, claim, task start, effect preparation, human approval transition, execution-attempt start, verifier-evidence insertion, verified commit, and task completion. It also asserts the initial two task INSERTs are reflected in the ledger. The focused mission/task/task-event revision test remains in place. CircleCI passed for `31062d96829f91de31f3bfdabe59834b93e28bd8`.
- These tests provide lifecycle-level coverage for every source family tracked by migration 0216; they do not claim a separate SQL mutation test for every individual trigger.

Production D1 migration, public API/UI exposure and deployment remain unperformed and unauthorized.

Production D1 migration, public API/UI exposure and deployment remain unperformed and unauthorized.