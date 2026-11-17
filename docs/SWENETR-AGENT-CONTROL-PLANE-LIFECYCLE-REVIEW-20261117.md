# SWENETR — Agent Control-Plane Lifecycle and Evidence Review
**Date:** 2026-11-17  
**Branch:** fix/commission-reserve-terminal-states  
**Scope:** Read-only migration-source review for agent identity, task runtime, effect authorization, cancellation, verifier credentials and secret quarantine. No migration or runtime test was executed.

## 1. Architecture shape observed

The control plane is represented as a sequence of durable evidence boundaries rather than one mutable agent status row:

1. **Identity and policy (0185):** agent registry, workload identity, capability definitions/grants, policy decisions, approval records/events and append-only audit events.
2. **Mission/task runtime (0186–0188):** mission intent/revisions, tasks, dispatches, leases, task events, result vault and dependency graph.
3. **Effect intent and execution (0191, 0200–0201):** effect intent bound to live task/lease/grant/policy, execution attempts, then independent verification evidence before commit.
4. **Verifier authority (0202–0205):** read-only verifier registry/grants, bounded credentials and credential rotation.
5. **Cancellation protocol (0211–0217, 0222):** immutable request/decision/event evidence, source invalidation/revision, execution fence, quiescence snapshots, and finalization.
6. **No-approval effects (0218–0221):** narrowly scoped immutable authorization plus audit and exact grant/policy-decision binding.
7. **Secret cleanup (0226, 0240–0244):** durable quarantine metadata, monotonic retry history, lease-fenced deletion and audited recovery.

This is a coherent bounded context: an agent can propose work, but authority, dispatch, execution, verification, cancellation and secret cleanup are independently persisted and guarded.

## 2. Critical authority invariants

- Registry, workload, capability and grant identity facts are immutable or constrained to one-way lifecycle transitions; delete guards retain security evidence.
- Mission intent and task scope are immutable. Revisions are appended rather than overwriting mission intent.
- Task, dispatch and lease facts are retained; task events, result records, dependencies and verification evidence are append-only/immutable.
- An effect intent must bind to a live running task, lease, exact grant and allow decision.
- An execution attempt requires current authorization/approval; commit requires independent verification evidence bound to the exact attempt/effect.
- A verifier must be active, independent, read-only and granted exact bounded scope.
- No-approval authorization is not a bypass: it is itself immutable evidence, then migration 0221 requires exact persisted grant and policy-decision binding for authorization, attempt and audit.

## 3. Cancellation lifecycle and the 0222 cleanup

- 0211 creates immutable cancellation requests, reviewer decisions and event history.
- 0212 invalidates a request when mission/task/dispatch/lease/effect/attempt/verification evidence changes.
- 0213 turns an approved decision into an execution fence that blocks new task/dispatch/lease/claim/start operations.
- 0214 adds a monotonic source revision and immutable quiescence snapshots/events.
- 0215 permits finalization only against the exact current quiescent snapshot and no active or unknown work.
- 0216 binds every new request to the current mission execution-source revision, closing the read-then-insert race.
- 0217 adds invalidation triggers for source re-parenting/deletion.
- 0222 removes eleven 0217 triggers after the owning schema has already made those mutations unreachable.

### 0222 test limitation

tests/agent-cancellation-trigger-cleanup-migration.test.ts proves that 0222 drops exactly its eleven-name allowlist, preserves an unrelated similarly prefixed trigger, and is safe to reapply. It uses a minimal in-memory fixture.

It does **not** replay the real 0186→0216→0217→0222 migration chain or prove that the upstream task/dispatch/lease/effect/attempt/verification no-update/no-delete guards remain installed and effective after cleanup. Source inspection finds the relevant upstream guards in 0186, 0191, 0200 and 0201, but a full-chain regression should assert their final sqlite_master.sql definitions and attempt the prohibited mutations after 0222.

**Priority:** P1 test-strengthening; no current source defect established by this review.

## 4. Secret quarantine and cleanup lease invariants

- 0240/0242 retain workload and verifier quarantine identity, first failure, retry count, last failure and recovery status. Secret bytes are not stored.
- 0241/0242 block INSERT OR REPLACE from resetting quarantine history; delete guards retain the records.
- 0243 prevents recovery timestamps earlier than first failure.
- 0244 stores a per-secret-kind/reference lease. Application code stores a SHA-256 digest of a random token, not the bearer token; claim/release requires explicit D1 success and valid affected-row counts.
- Retry code re-reads quarantine state after lease acquisition, deletes only through an idempotent adapter, then conditionally transitions pending→recovered and appends the audit event in the same D1 batch.
- Expired-lease overlap is explicitly tested for both workload and verifier paths; only one transition/audit may win.
- The scheduler bounds each batch to 25, uses service-principal audit attribution, prunes expired leases and isolates individual failures.

### Remaining correctness boundary

The 120-second lease is not an external-operation timeout. A secret-store deletion can outlive the lease; correctness therefore still depends on idempotent deletion, conditional state transition and audit atomicity. Adapter timeout/renewal behavior and hosted D1 transaction semantics remain unverified. Production scheduling remains disabled pending the authoritative deployment/scheduler contract.

## 5. Source-vs-test evidence matrix

| Area | Source-level invariants found | Existing test coverage observed | Remaining evidence |
|---|---|---|---|
| Agent identity/grants | Immutable identity, non-escalating scoped grants, revoke cascade | Covered across agent control-plane test families; not exhaustively enumerated here | Full suite and D1 |
| Task runtime | Immutable mission/task/dispatch/lease evidence | Runtime and lease tests exist | Full lifecycle D1 concurrency |
| Effect execution | Exact live authority and independent verification before commit | Execution/verification tests exist | Hosted D1 batch and real Worker |
| Cancellation | Source revisions, invalidation, fence, quiescence and finalization | 0222 exact-drop test observed | Full migration-chain test of retained upstream guards |
| No-approval effects | Authorization + audit + grant + policy decision | Migration source inspected | Full negative-path integration coverage and CI |
| Secret quarantine | Monotonic history, hashed lease token, fenced delete, audited recovery | Retry, overlap, audit rollback, stale release and failure metadata tests exist | Hosted D1, adapter timeout, deployment contract |

## 6. Exact-head CI reconciliation

A prior quarantine note records CircleCI success for an earlier commit bd7f6a834b3f740dc40969461a0b5c6925824135. That result is not transferable to later commits. At the start of this review, branch HEAD was 32f903792ffb06195ccb0e122dff7a21e988b264 and ci/circleci: verify was **pending**. The final documentation commits in this review require their own exact-SHA status check.

No Bun suite, SQLite migration replay, Wrangler local D1 replay, hosted D1 operation, Worker test or browser E2E was run here.

## 7. Recommended architecture priorities

1. **P0:** Keep the effect gateway as the only path for external side effects; preserve exact grant/policy/approval/verification binding.
2. **P0:** Keep cancellation as a fenced, evidence-backed lifecycle. Do not add direct mission/task deletion or bypass quiescence.
3. **P1:** Add a real-chain 0186→0216→0217→0222 migration test proving all upstream immutability guards survive the cleanup.
4. **P1:** Add final effective-trigger-body assertions for no-approval authorization and cancellation source-revision guards.
5. **P1:** Validate D1 batch/changes() semantics and lease expiry against a non-production D1 binding.
6. **P1:** Establish secret-store adapter maximum operation timeout; only add heartbeat/renewal if the verified timeout can exceed the lease.
7. **P2:** Consider consolidating workload/verifier retry orchestration behind a shared typed internal engine only after behavioral parity tests exist. Avoid abstraction churn before the current evidence gates are green.

## 8. Status

- **SOURCE-REVIEWED:** the migration chains and selected service/test files named above.
- **CONFIRMED:** the cancellation protocol uses layered evidence/fencing; 0222 removes only the named obsolete triggers; secret quarantine retains metadata and uses a lease-fenced audited recovery path.
- **GAP:** 0222 test does not prove upstream guards remain effective in the full migration chain.
- **NOT RUN:** all runtime/CI/D1/Worker/browser verification in this pass.
- **NO MUTATION:** no application source, migration, database, deployment, secret, financial record, Trade or Network source changed.
