# SWENETR Mission and Delegation Persistence Gap Audit

**Date:** 2026-11-16  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Status:** Source-backed architecture audit; no runtime or schema change.  
**Parent specification:** `SWENETR-AGENT-DELEGATION-MISSION-DAG-AND-ORCHESTRATION-SPEC-20261115.md`

## 1. Purpose

Determine whether the existing AI task, execution-plan, result and approval ledgers already provide durable parent/child mission coordination, and define the smallest safe implementation boundary. This audit is not authorization to enable dispatch, execution capabilities, production migrations or deployment.

## 2. Evidence inspected

| Source | Confirmed responsibility | Boundary |
|---|---|---|
| `src/lib/ai/task-contract.ts` | Strict immutable task envelope; nullable `parentTaskId`; principal, tenant, mode, resource scope, capabilities, policy, correlation and time window | Parent reference is present in JSON contract; no persisted parent-child relation is established by this schema alone |
| `src/lib/ai/agent-delegation-contract.ts` | Validates parent/delegation/child consistency, tenant, agent identities, expiry, mode, resource and capability subset, expected resource version and correlation/policy | Pure validation only; no grant persistence, revocation lookup, child creation or dispatch |
| `src/lib/ai/task-state-ledger.ts` | Persists immutable task envelope and queued event; optimistic versioned transitions with append-only event | Task creation is its own batch; it does not atomically bind a parent task to a durable delegation grant |
| `migrations/0186_ai_task_state_ledger.sql` | `ai_task_runs`, `ai_task_state_events`, unique tenant/idempotency key and immutable envelope identity | No dedicated mission, mission-step, parent-child relation, delegation grant or delegation event table in this migration |
| `migrations/0187_ai_task_state_transition_guards.sql` | Database-enforced task transition graph, retained task rows and state/event consistency | Does not enforce parent cancellation/expiry propagation or grant revocation |
| `src/lib/ai/execution-plan-contract.ts` | Validates a bounded DAG, step identity, dependency existence/cycles, capability/resource scope, expected versions and digest | DAG is within one plan; it is not a durable cross-task mission-step/dependency ledger |
| `migrations/0192_ai_task_execution_plan_ledger.sql` | One immutable plan per task, read/prepare-only operation and SQL validation of scope/dependencies/cycles | Plan persistence explicitly does not dispatch; no child task is created for a step |
| `src/lib/ai/execution-plan-ledger.ts` | Reloads persisted task, validates plan and stores it | Returns `dispatchable: false`; no scheduler or child-task transaction |
| `src/lib/ai/task-result-ledger.ts` | Revalidates the exact stored task and persists one bounded result | Result persistence is task-scoped, not a mission aggregation ledger |
| `migrations/0201_ai_action_manifest_ledger.sql` | Immutable action proposal bound to an awaiting-approval task and exact resource/version/policy digest | Approval evidence is not a delegation grant or permission to dispatch |
| `migrations/0206_ai_persisted_result_completion_only.sql` | Restricts transitions after a successful result is persisted to recovery-safe completion transitions | Does not supply parent/child coordination |

The checked-in AI migration sequence reaches `0206` on the inspected branch. The reviewed task-run schema has no dedicated `parent_task_id` column; the parent reference currently exists in the immutable JSON envelope. The repository code search for `ai_task_runs parent_task_id`, `ai_task_runs parentTaskId`, and `mission_id ai_task` returned no indexed matches. This is a bounded source finding, not a claim that every possible historical or hosted database state was inspected.

## 3. Gap determination

1. **Parent identity is descriptive, not relationally enforced.** The task envelope carries `parentTaskId`, but the reviewed task table does not expose a relational parent key or database guard proving that the parent exists, belongs to the same tenant, remains valid, or is the unique parent.
2. **Delegation is not durable.** The current validator accepts a delegation envelope with resource IDs, capability IDs, expiry and a revocation reference. It does not persist the grant, canonical digest, parent version, resource tuples, operation ceiling, risk ceiling, nonce uniqueness or revocation/expiry evidence.
3. **Child creation and grant acceptance are not one atomic operation.** The current task-ledger creation helper persists a task and initial event in its own batch. Calling it separately from a grant write would permit an orphan child or an unrecorded grant after partial failure.
4. **Plan dependencies do not equal mission dependencies.** The execution plan validates a DAG of step IDs, but the reviewed ledger stores one plan per task and does not materialize each step as a child task or persist cross-task dependency outcomes.
5. **Revocation propagation is absent.** No reviewed grant-event ledger or database guard invalidates outstanding child work when a parent is cancelled, expires, is revoked, or reaches a terminal failure.
6. **Mission status must remain derived.** A separate freely writable mission status would create a second authority alongside task states and persisted dependency outcomes.

## 4. Required minimum architecture

Do not retrofit parent/child semantics into unrelated approval or result tables. Preserve the task and plan ledgers as their current authorities and add only the missing coordination evidence after a reviewed migration design.

### 4.1 Mission and step identity

- A mission has one root task, authenticated requester, tenant, active-role snapshot, policy version, correlation ID, immutable definition digest and bounded expiry.
- Each materialized step maps to exactly one persisted task and one registered agent type/version.
- Each child task has exactly one parent task in v1. Cross-step DAG dependencies are stored as explicit predecessor/successor edges; they do not create multiple security parents.
- Mission status and ready/blocked step sets are derived from authoritative task states, result evidence, dependency outcomes and grant validity. No agent or client writes mission status.

### 4.2 Delegation grant and event evidence

A grant must bind, at minimum:
- grant ID, schema version and canonical digest;
- mission, parent task and child task IDs;
- delegating and receiving agent identities and versions;
- tenant and authenticated requester;
- exact capability IDs and full resource tuples (type, ID, tenant, expected version);
- operation mode and risk ceilings;
- policy version and parent task version at issuance;
- issued-at and expiry timestamps;
- unique nonce/idempotency key;
- immutable grant record plus append-only grant, revoke, expiry and denial events.

Effective authority is the intersection of the parent's current authority, the grant and the registered capability. A child may never widen resource, capability, tenant, mode, risk, policy or time scope. Revocation is effective for future scheduling immediately; already-started work is reconciled according to its operation mode and cannot be blindly retried.

### 4.3 Atomic child admission

The future child-admission service must use one database transaction/batch whose guarded writes establish all of the following together:
1. the persisted parent exists, is in an eligible nonterminal state, is within its expiry window and matches tenant, policy and expected version;
2. the grant is valid, unexpired, digest-consistent, nonce-unique and a strict subset of parent authority;
3. the child envelope is bound to the same mission, parent, tenant, policy and correlation, and does not outlive the grant;
4. the child task row and initial queued event are created;
5. the immutable grant and initial grant event are created;
6. the mission-step/task mapping and dependency edges are persisted without duplicate step/task identity.

Any failed guard rejects the whole batch. The service must reload authoritative rows before retrying an ambiguous acknowledgement; stable IDs must prevent duplicate child creation.

### 4.4 Cancellation and expiry

- Parent cancellation, expiry, revocation or terminal failure prevents admission of new children and invalidates every outstanding grant.
- Child cancellation is a guarded task-state transition with an append-only actor/reason event.
- A parent terminal transition must not silently rewrite child task history. A reconciliation routine records explicit child cancellation/revocation events and reports any already-running child as requiring outcome reconciliation.
- A recovery task, if later approved, must be a new read-only task with a new grant and explicit recovery policy; it cannot inherit the revoked grant.

## 5. Ordered implementation work packages

| Order | Work package | Acceptance evidence | Current state |
|---:|---|---|---|
| 1 | Freeze relational mission/step/grant/event schema against the existing 0186–0206 migration chain | Reviewed DDL, FK/tenant/immutability/transition guards, duplicate migration-prefix audit | Design required |
| 2 | Extend delegation contract to bind full resource tuples, operation/risk ceiling, parent version, requester, mission and canonical digest | Positive and negative contract tests for every scope-escalation dimension | Not implemented |
| 3 | Implement atomic child admission (child task + queued event + grant + grant event + mission-step/edges) | D1 batch tests prove all-or-nothing behavior, idempotency and exact readback | Not implemented |
| 4 | Implement append-only grant lifecycle and revocation/expiry checks | Replay, duplicate nonce, parent expiry, parent cancellation and stale-version tests | Not implemented |
| 5 | Implement bounded deterministic scheduler over persisted plan outcomes | No child starts before all required dependencies are durably satisfied; no duplicate concurrent admission | Not implemented |
| 6 | Implement parent/mission recovery and derived status/read model | Interrupted acknowledgement, partial completion, blocked dependency and restart tests | Not implemented |
| 7 | Run unit, migrated SQLite, local Worker/D1 and CI acceptance; separately verify hosted D1 only when authorized | Exact commit, exact commands, run IDs and database target recorded | Not run for this audit |

## 6. Non-negotiable release boundary

- Initial implementation remains read/prepare only. All registered capabilities continue to have execution disabled.
- No generic SQL, generic server-function dispatcher, external agent provider, queue, distributed worker or direct D1 access is granted to the orchestrator.
- Approval remains bound to a specific immutable action manifest; it does not authorize mission-wide execution.
- Domain writers remain authoritative for commerce, inventory, orders, fulfillment, referrals, finance, TAHAWY and all other business aggregates.
- No production migration, hosted D1 write, deployment, merge, publication, payout, settlement or financial-policy change is included in this audit.

## 7. Verification statement

This artifact records source inspection and architecture analysis only. No runtime source, migration, database, financial record, production configuration or deployment was changed. No tests were run as part of this audit. CircleCI success on the inspected PR head is a separate CI observation and is not evidence that the mission/delegation features described here are implemented.


## V2 child capability/resource binding correction — 2026-11-18

A focused source review found a missing cross-field invariant in `validateAgentDelegationV2`: it verified that each delegated capability was compatible with at least one resource in the grant, but did not verify that every capability retained by the child was compatible with at least one resource in the child's own `resourceScope`, nor that every child-scoped resource was covered by at least one child capability. This admitted internally inconsistent child contracts (orphan capabilities or orphan resources), even though the validator remained `dispatchable: false` and no agent admission/dispatch path was connected.

The validator now enforces both directions for the child's narrowed scope: every child capability must map to a child resource type registered for that capability, and every child resource type must be covered by at least one child capability. Denials use `capability_resource_mismatch`. Source commits: `9d5d7a6be9d572c12675429b0f20d8713fd8046f` and follow-up `9b5ee286ed3b2173231d6422b2b1a4e0bd5ee64a`. Regression tests: `6fbce28e8203e0441c5465650a5168c5a67bd32b` and `feafff9d557294c930f8915f209a347374652d83`; the tests cover a child capability without a compatible resource and a child resource without a covering capability.

Both source and test files were fetched after the changes. Bun tests were not executed. Exact-head CI remains the acceptance gate. This is pure-contract hardening only; grant persistence, nonce uniqueness, revocation, child admission, agent authentication, mission DAG persistence and dispatch remain unimplemented.


### Child capability/resource rule tightened to match active authorization semantics — 2026-11-18

A further cross-check of `src/lib/ai/task-authorization.ts` shows `authorizeAiTask` evaluates every declared capability against every resource in the task's scope (nested capability/resource loops). The V2 child contract was therefore tightened beyond simple one-to-one coverage: each capability retained by the child must permit every resource type in the child's narrowed resource scope. This conservative all-pairs rule avoids accepting a child envelope that V2 considers valid but the existing task authorization path would reject. The reverse “every resource is covered by at least one capability” check is logically implied by the all-pairs rule and non-empty schema arrays, so it was removed to avoid duplicate checks.

Source commit: `63ddfec2a9adea84dc208994c97c0e3bfc647d4c`; test naming/coverage commit: `977e522c1ae92059b4b4c4e47ed1743e5b20a2b5`. The orphan-resource regression case now explicitly describes a resource outside a retained capability's allowed resource-type boundary. Tests remain unexecuted; exact-head CI is pending.
