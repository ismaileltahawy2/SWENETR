# HR0 Source Audit — Quarantined Task Review and Reconciliation
**Date:** 2026-11-16  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Source audit completed for the inspected files. Follow-up implementation is gated on the evidence contract; no production authority or deployment is enabled.

## 1. Scope inspected

The working-branch source was inspected for:
- `src/lib/agents/read-agent-task-review-inbox.server.ts`
- `src/lib/agents/resolve-agent-task-review.server.ts`
- `src/lib/agents/recover-expired-agent-task.server.ts`
- `src/lib/agents/recover-agent-effect-execution.server.ts`
- `src/lib/agents/reconcile-agent-effect.server.ts`
- `src/lib/agents/sync-agent-mission-aggregate.server.ts`
- `src/lib/agents/task-execution-state-machine.ts`
- `src/lib/api/agent-control-plane.functions.ts`
- `migrations/0192_agent_task_review_resolution.sql`
- `migrations/0198_tenant_scoped_human_reviewer_authority.sql`
- `migrations/0200_agent_effect_execution_attempts.sql`
- `migrations/0201_agent_effect_verification_evidence.sql`
- `migrations/0206_agent_mission_lifecycle_events.sql`
- `migrations/0207_agent_mission_deferred_work_transition.sql`
- `tests/agent-persistent-task-runtime-schema.test.ts`

This is a bounded source audit, not a claim that every runtime caller, migration history, production database, or deployed Worker has been exhaustively inspected.

## 2. Existing controls confirmed in source

1. Expired task leases are conservatively classified: a task that expired before execution is marked `expired`; a task whose execution had started is moved to `needs_human_review`. The recovery primitive does not retry or redispatch.
2. Abandoned effect execution attempts are marked `outcome_unknown` only after the applicable authority/lease validity checks; the recovery primitive does not perform external readback or claim that no effect occurred.
3. The effect reconciliation orchestrator uses an injected, server-configured read-only adapter and trusted verifier credentials. It records evidence and only finalizes a `confirmed_applied` outcome. `confirmed_not_applied` and `inconclusive` remain evidence records; they are not converted into a task retry.
4. The task review inbox is metadata-only, bounded, and filtered by an exact active reviewer grant. It excludes the mission requester and tasks with unreleased leases.
5. Task resolution is limited to `failed` or `cancelled`; it does not resume, redispatch, or execute work. It checks that the task remains quarantined and has no unreleased lease, invokes a server-supplied evidence verifier, writes an immutable resolution record, transitions the task, appends a task event, then attempts mission aggregate synchronization.
6. Mission aggregate synchronization is a separate read-model reconciliation. A task-level result is not reported as a mission aggregate success when aggregate synchronization is pending.
7. The task execution state machine still lists `needs_human_review -> dispatched` as a possible transition when review is resolved and dispatch/capability/policy evidence is supplied. The persistence migration explicitly blocks direct SQL transition to `dispatched`; no resume route is exposed in the inspected API. Treat this as a design/API consistency item, not as proof that resumption is currently available.

## 3. Security defect found and correction committed

Before the correction, `resolveAgentTaskReview` skipped the exact reviewer-grant check when the reviewer was also the mission requester. That meant the mission requester could reach the resolution evidence callback and potentially resolve their own quarantined task without an independent reviewer grant.

Correction:
- Mission requester is now rejected before evidence verification.
- Every permitted resolver must pass the live tenant reviewer authorization flag and an exact active grant matching reviewer, tenant, capability, resource type, resource ID, operation and policy version.
- The service returns `not_authorized` before invoking the evidence verifier for a self-review attempt.

Implementation commit: `80acdf03d7467b84f2ef164d529b974eaec2e727`  
Regression-test commit: `a8c30293bce5ba670aacf9911170810e730618fa`

CI evidence:
- The service-only correction commit `80acdf03d7467b84f2ef164d529b974eaec2e727` has CircleCI `ci/circleci: verify = success`.
- The subsequent test commit `a8c30293bce5ba670aacf9911170810e730618fa` currently reports CircleCI `ci/circleci: verify = failure`.
- The CircleCI job page was not accessible through the available repository connection, so the failure cause is not established. Do not claim the new regression test passed. Investigate the exact failed job before treating this checkpoint as green.
- No local Bun test, production D1 migration, or deployment is claimed.

## 4. Remaining correctness gaps before task resolution can be safely exposed

### HR0.1 — Evidence verifier is an injected trust boundary
The task resolver accepts a callback returning a boolean and a caller-supplied evidence ID/hash. The resolver itself does not load a canonical reconciliation record or independently bind that record to every effect attempt, external reference, target, payload digest, provider, and postcondition. The callback must therefore remain server-only and cannot be wired from request data or an untrusted module.

### HR0.2 — Effect evidence is not yet a task-level aggregate
The effect reconciliation service is per effect attempt. The task resolver needs a canonical task-level evidence snapshot that accounts for every effect intent and attempt associated with the task, proves no active/stale worker can still commit, and records any partial or multiple-effect outcome. One confirmed effect does not establish that all task effects are reconciled.

### HR0.3 — `confirmed_not_applied` does not itself authorize retry
The effect verifier's negative/inconclusive observations are recorded but not promoted to task-level no-effect proof. A missing provider record is safe evidence only under the adapter's documented consistency and idempotency semantics. Keep the task quarantined until that proof is authoritative and all attempts are fenced.

### HR0.4 — Terminal task resolution is not an effect compensation mechanism
The resolver supports failure/cancellation only. It must never imply that a committed external effect was undone. Any compensation must be a separate domain-owned command with independent authorization and evidence. No commerce, commission, reserve, wallet, payout or settlement writer may be called by generic task review.

### HR0.5 — State-machine and persistence boundary must be reconciled
The pure state machine describes a possible review-to-dispatch path, while the reviewed persistence migration blocks direct `needs_human_review -> dispatched`. Preserve the stronger persistence guard. Before any future resume feature, define a separate evidence-backed, newly authorized attempt workflow and update pure state machine, database triggers, services, API, UI and tests together.

## 5. Ordered follow-up

- **HR0.6:** diagnose CircleCI failure for `a8c30293bce5ba670aacf9911170810e730618fa`; rerun only after inspecting the failure and fixing its cause.
- **HR1:** define a canonical task-level reconciliation evidence contract over all task effects/attempts and execution fencing.
- **HR2:** add immutable, versioned reconciliation case/evidence snapshot persistence and database guards; do not expose a decision route yet.
- **HR3:** replace the boolean callback boundary with a server-owned verifier that loads and validates persisted evidence by exact case/task/effect/attempt identity and hash.
- **HR4:** retain only failed/cancelled resolution until no-effect/committed/partial outcome semantics are formally defined and tested.
- **HR5:** add negative, stale, conflicting, partial-effect, multiple-effect, self-review, cross-tenant, revoked-grant, evidence-mutation, replay and concurrency tests.
- **HR6:** only after exact-head CI passes, consider a separate review UI. The current task inbox remains read-only.

## 6. Explicit non-actions

No new migration, production D1 change, cron activation, provider credential, external adapter execution, retry, redispatch, resume, task resolution, financial mutation, public route exposure, merge, or deployment was performed by this audit.


## 7. Follow-up to the regression-test CI failure

The first regression-test commit `a8c30293bce5ba670aacf9911170810e730618fa` added an unnecessary reviewer-grant fixture to prove a requester bypass. The test was simplified to isolate the actual historical defect: the mission requester previously bypassed the grant check entirely. The simplified regression still asserts that the resolver returns `not_authorized`, does not invoke the evidence verifier, and leaves the task in `needs_human_review`.

Replacement test commit: `fc2bbca059898f63c003af307feda0080da1e639`.

At the time of this audit update, GitHub returned no status entries yet for the replacement commit. Therefore its CI result is **pending/unreported**, not passed. The failed status on the superseded test commit remains recorded as historical evidence; the cause of that failure has not been established.


## 8. Replacement regression verification

CircleCI `ci/circleci: verify` subsequently passed for replacement regression-test commit `fc2bbca059898f63c003af307feda0080da1e639`. The self-review regression is therefore covered by exact-commit CI evidence on that commit. The earlier failure on the superseded test commit remains historical and its specific cause is not established.
