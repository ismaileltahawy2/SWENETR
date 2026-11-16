# HR3 — Human-review resolution service implementation plan

**Status:** Ordered implementation plan. This document authorizes repository-level design and test work only; it does not authorize production routes, D1 deployment, provider calls, task retries, mission redispatch, or financial/domain mutations.

## 1. Entry criteria

HR0 source inventory, HR1 evidence contract, and HR2a–HR2c reconciliation persistence, read aggregation, and freshness invalidation are implemented on `fix/commission-reserve-terminal-states`. The current HR2c test and documentation commits have passed CircleCI `verify`.

The remaining execution model constraint must stay explicit: `agent_effect_execution_attempts.effect_id` is UNIQUE, so the current schema permits one attempt per effect. HR3 must not introduce retries or multiple attempts without a separately reviewed migration and idempotency model.

## 2. Current boundary to replace

`resolve-agent-task-review.server.ts` currently accepts a caller-supplied `TaskReconciliationEvidenceVerifier` callback returning a boolean. Although the service checks reviewer identity, requester separation, exact active reviewer grant scope, task quarantine and unreleased leases, the callback contract does not bind the decision to a persisted `case_id`, `evidence_version`, and current snapshot hash.

HR3 must remove the arbitrary boolean trust boundary. A route or caller must never decide whether evidence is sufficient.

## 3. Ordered implementation slices

### HR3a — Snapshot persistence service
- [x] Implemented in `src/lib/agents/persist-agent-task-reconciliation-evidence.server.ts`; CircleCI `verify` passed for commit `73a3b1b5e0615c65ecc6471f216db6f736306d2c`.
- [x] Accepts only task identifier, idempotency key and server time; mission and tenant are resolved from the database.
- [x] Calls the read-only HR2b aggregator and persists its canonical snapshot in one guarded D1 batch.
- [x] Creates or reuses the exact reconciliation case under its unique task binding.
- [x] Persists snapshot JSON, digest, classification, counts, observation interval and source-version fields.
- [x] Relies on existing database guards for next-version sequencing, unchanged quarantined task binding, and ready/blocked classification.
- [x] Treats duplicate idempotency keys as deterministic replay/conflict and stale/concurrent writes as fail-closed conflicts; source invalidation remains enforced by HR2c triggers.
- [x] Never accepts caller-supplied classification, digest, tenant, mission, effect list, or reviewer identity.

### HR3b — Server-owned snapshot verifier
- [x] Implemented as `src/lib/agents/verify-agent-task-reconciliation-snapshot.server.ts`; CircleCI `verify` passed for commit `d749ee9d07d758af542cb00082936393bf763e1a` (restored known-good source also passed at `f89cf2e755dc576b61bead2b8395b79a4705c5a7`).
- [x] Provides a database-backed verifier independent of caller-supplied Boolean callbacks.
- [x] Requires exact `case_id`, `task_id`, `mission_id`, `tenant_id`, `evidence_version` and `evidence_snapshot_hash`.
- [x] Verifies that the case is currently `ready_for_review`, the task remains `needs_human_review`, and the case pointer still matches the requested version and hash.
- [x] Allows only persisted `no_effect_proven` or `no_effects_prepared`; applied, partial, unknown and integrity-error evidence never authorize terminal resolution.
- [x] Rechecks task source version, policy version, tenant binding, active lease fencing, immutable JSON digest and re-derived evidence at the original observation boundary. A stale or uncertain read fails closed.

### HR3c — Resolution compare-and-set
- Preserve server-session reviewer identity and exact, currently active reviewer-grant scope.
- Reject the mission requester and any initiating actor barred by separation policy.
- Bind each decision to the exact case and evidence version/hash.
- Recheck reviewer grant, task/mission version, case pointer, lease/dispatch fencing and effect/attempt state at commit time.
- Use one atomic database batch for resolution record, guarded task transition, case resolution pointer/status and append-only audit events.
- Use explicit allowed predecessor states only. No direct row edits from UI.
- On race or uncertain commit outcome, perform readback and return conflict/unknown; never blindly retry the mutation.
- Keep mission aggregate synchronization status distinct from task resolution.

### HR3d — Restricted decision set
Initially support only decisions already permitted by the current task state machine and schema:
- confirm failure after no-effect proof;
- cancel only when existing mission/domain policy explicitly permits it;
- keep quarantined / request fresh evidence without terminal transition.

Do not add resume, retry, redispatch, rollback, or new terminal states in HR3. Any resumable flow requires a separate authority and attempt-history design.

## 4. Required tests before resolution is considered complete

- exact case/task/mission/tenant binding and cross-tenant rejection;
- current snapshot version/hash match and stale-version rejection;
- only no-effect classifications can resolve;
- new attempt/effect/verifier/lease/dispatch/task-source facts invalidate readiness;
- expired/revoked/mismatched reviewer grants and requester self-review are denied;
- active lease or live dispatch prevents resolution;
- concurrent reviewers and duplicate idempotency requests produce one persisted result;
- altered payload under the same idempotency key conflicts;
- task terminal-state immutability and mission aggregate synchronization are verified;
- audit records are append-only and atomic with the state transition;
- no commerce, commission, Association, TAHAWY, wallet, reserve, payout, settlement or provider mutation occurs.

## 5. Execution order and gates

1. Implement HR3a snapshot persistence and its SQLite tests; do not expose a route.
2. Implement HR3b snapshot verification against persisted current-version evidence.
3. Refactor HR3c resolver to consume the server-owned verifier and exact case/version identity.
4. Add CAS, concurrency, idempotency and terminal-transition tests.
5. Run targeted tests and exact-head CircleCI `verify`; separately report local Bun status, production D1 migration status and deployment status.
6. Only after all gates pass, prepare HR4 read-only detail/decision UI design. Production route exposure remains a separate explicit approval.

## 6. Explicit non-goals

No production D1 migration, deployment, public route, scheduled worker activation, live provider adapter, automatic retry, redispatch, financial mutation, or policy change is authorized by this plan.
