# Agent Scheduler — Concurrency and Recovery Review
**Date:** 2026-11-15  
**Scope:** Read-only source review of `dispatch-ready-mission-tasks.server.ts`, `dispatch-agent-task.server.ts`, `claim-agent-task.server.ts`, `lease-fencing.ts`, and migration `0186_persistent_agent_task_runtime.sql` on `fix/commission-reserve-terminal-states`.  
**Status:** REVIEWED; findings are not fixes and are not test results.

## Confirmed design protections

- Mission selection is tenant-scoped before task enumeration.
- The scheduler bounds a single scheduling pass to 1–10 dispatch candidates.
- Workload resolution is injected as a server-side dependency; resolver failures fail closed as unavailable.
- The dispatcher re-reads task, assignment, workload and mission deadlines, verifies dependencies, and invokes exact-scope capability authorization.
- Dispatch idempotency keys are deterministic per mission/task. Database uniqueness on dispatch idempotency and (task, sequence) prevents duplicate persisted dispatch records.
- Claim rechecks the active workload, agent, capability, grant, policy decision, dispatch and deadlines before atomically creating a lease; only a token hash is persisted.
- Lease fencing checks lease, dispatch, workload, generation, token digest, release state and time boundaries.

## P1 finding — conditional no-op can leave an intermediate task state

The dispatch batch uses a sequence of conditional SQL statements. The first statement changes a queued task to `policy_checked`. Subsequent statements are guarded by `changes()=1` and by live policy/grant/workload predicates. A concurrent revocation or expiry between the preflight reads and the batch can make a later guarded `INSERT ... SELECT` insert zero rows without raising a SQL error. The caller then returns `conflict` after observing a zero change count. D1 batch transaction semantics must be tested for this exact conditional-no-op case: a zero-row statement is not itself a SQL exception, so earlier successful statements may remain committed. If so, the task can remain `policy_checked` without a dispatch record and without a terminal/recovery transition.

**Required next work (not yet implemented):**
1. Add a SQLite/D1-compatible regression test that forces each later guarded statement to affect zero rows after the initial transition, including grant revocation and policy expiry races.
2. Verify the actual transaction behavior of D1 batch for zero-row conditional statements.
3. Make the transition all-or-nothing using a database-enforced abort condition/transaction boundary, or add a narrowly scoped, auditable recovery transition for orphaned `policy_checked` tasks. Do not blindly reset the state to `queued`, because authorization may have been revoked and an event may already exist.
4. Add a concurrent-dispatch test proving that two schedulers cannot create two active dispatches or leave a partially transitioned task.

## P2 finding — scheduler's mission read is not a reservation

The scheduler computes eligibility from a read snapshot, then dispatches candidates concurrently. The dispatcher rechecks task readiness and dependencies, which is the essential safety boundary; therefore the scheduler's candidate list is advisory and may contain tasks that later return `not_ready` or `conflict`. Keep the summary semantics explicit and test stale-read races. Do not treat `eligibleTaskKeys` as a committed reservation.

## Retry boundary

The deterministic per-task dispatch idempotency key intentionally makes an expired/revoked prior dispatch non-replayable under that same key. This is safe against blind replay but means a future retry/revision feature needs a separately authorized attempt/revision identity and fresh policy decision; do not change the key version or auto-retry in the scheduler as a shortcut.

## Verification status

- Source inspection only for this review.
- No code changed by this review.
- No new tests executed.
- No production D1 migrations, writes, queue triggers, Worker routes, effect adapters or deployment performed.
- The last previously recorded CircleCI success is for commit `69fda6c502f357742703865fa1931b4ed33fff1d`; this review document is a subsequent docs-only change and requires its own CI result before being called CI-verified.

## Acceptance gate

Close the P1 finding only after the regression test reproduces the interleaving, the transaction/recovery behavior is proven, the fix passes the full CI suite on the exact resulting commit, and no production migration or external effect has been activated.
