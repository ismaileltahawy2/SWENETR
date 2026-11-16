# HR3i — Mission cancellation quiescence and finalization contract

**Date:** 2026-11-16  
**Status:** Architecture contract only; implementation is not authorized by this document.  
**Scope:** Repository-level design and tests only. No production migration, deployment, route exposure, worker activation, provider call, or runtime cancellation.

## 1. Purpose and boundary

HR3f persists a cancellation request. HR3g invalidates that request when execution evidence changes. HR3h records an independent human approval or rejection against the exact request snapshot.

An approved decision is authorization to proceed to a separately verified cancellation protocol. It is not proof that work has stopped, that external effects are absent, or that the mission may be marked cancelled.

Cancellation finalization must be a separate server-owned operation with its own immutable quiescence snapshot, compare-and-set, and append-only lifecycle event.

## 2. Non-negotiable invariants

1. Request, reviewer decision, execution fence, quiescence proof, and finalization are distinct durable facts.
2. The mission requester cannot approve their own request. Approval requires an active exact-scope human reviewer grant at persistence time.
3. No task, dispatch, lease, effect intent, execution attempt, verification evidence, or mission state is mutated by request creation or reviewer decision.
4. No provider is called, no external effect is retried, and no completed external effect is rolled back.
5. A live lease, live dispatch, running task, unresolved execution attempt, or unknown/conflicting external outcome blocks finalization.
6. A committed external effect remains committed. A verified applied effect is not undone merely because the mission is cancelled.
7. A prepared effect can be classified as no-effect only when its execution authority is durably fenced and there is no execution attempt. A confirmed_not_applied verdict by itself is not retry or cancellation proof.
8. Every finalization binds the exact mission, tenant, approved decision, plan digest, quiescence evidence version/hash, and finalization idempotency key.
9. All finalization writes are atomic: any task terminal transitions, task events, mission aggregate transition, mission lifecycle event, and finalization record either all persist or none persist.
10. Unknown, partial, stale, conflicting, cross-tenant, or unverifiable evidence fails closed.

## 3. Required execution fence

A reviewer's approval cannot itself be treated as a fence. The next implementation slice must establish a durable, mission-scoped execution fence before any quiescence claim.

The fence must:
- be created only from a current approved decision and exact request binding;
- prevent new dispatch issuance and new task claims/starts for that mission;
- leave already-running workers able to finish safely and release their own leases;
- not forcibly release an active lease, terminate a process, or claim that a worker stopped;
- be immutable and auditable, with a single active fence per mission;
- be checked by every dispatch/claim/start write path and by database guards, not merely by route-level code.

A rejected decision creates no fence. A stale or invalidated request cannot create a fence.

## 4. Quiescence snapshot

After the fence is persisted, a read-only aggregator must capture one atomic D1 batch containing:

- mission identity, tenant, current plan digest, status and source revision;
- every task and its current status, attempt number, current dispatch and lease pointers;
- all dispatches, including issuance, expiry, claim/revoke state and sequence;
- all leases, including generation, heartbeat, expiry and release state;
- every effect intent and immutable payload/effect digest;
- every execution attempt, start/finish state, lease generation, external reference and outcome digest;
- all independent verifier observations and their exact attempt/effect/payload bindings;
- the active execution fence and the approved decision binding.

The snapshot must be deterministically ordered, canonicalized, versioned and SHA-256 hashed. The aggregator must be read-only and must not contact providers.

## 5. Quiescence acceptance matrix

| Evidence | Finalization |
|---|---|
| Any task is running or has an active lease | Block |
| Any issued dispatch remains claimable/live | Block |
| Any attempt is started or outcome_unknown | Block |
| Any effect is executing or outcome_unknown | Block |
| Any evidence is unknown, partial, conflicting or integrity-invalid | Block |
| Effect is committed with matching independent verification | Preserve as completed; never reverse |
| Effect is rejected with no attempt | May be accepted as no new effect, subject to exact digest/authority checks |
| Prepared intent has no attempt and its execution authority is fenced | May be accepted as no effect |
| Task is already succeeded or failed with consistent terminal evidence | Preserve its terminal result |
| Task is queued/ready and has no live dispatch, lease or effect | May be transitioned to cancelled only in the atomic finalization batch, with a task event |
| Any source changes after quiescence snapshot | Reject stale snapshot; recompute from a new snapshot |

The implementation must not infer no effect from absence of a row when the source query failed, the schema version is unknown, or the relevant execution authority was not fenced.

## 6. Finalization transaction

The finalization service must:
1. authenticate a server principal and require the exact approved decision;
2. verify the execution fence is active and bound to that decision;
3. re-read the canonical quiescence evidence at the persistence boundary;
4. reject if any task/dispatch/lease/effect/attempt/verifier source differs from the reviewed quiescence version/hash;
5. ensure every task is already terminal or is an eligible never-started queued/ready task that can be atomically marked cancelled;
6. preserve succeeded/failed tasks and completed external effects without rewriting their historical results;
7. append immutable task events for any task transitioned to cancelled;
8. transition the mission to cancelled only when every task is terminal and the aggregate summary is exact;
9. append the mission lifecycle event and immutable finalization record in the same guarded D1 batch;
10. return idempotent replay only for the exact same finalization payload.

No post-commit aggregate repair is permitted as a substitute for an atomic finalization transaction.

## 7. Freshness and invalidation issue to resolve before implementation

Migration 0212 currently invalidates a cancellation request on every post-request mission/task/dispatch/lease/effect/attempt/verifier source change. This is conservative and safe for HR3h review, but it creates an intentional protocol boundary:

- A request cannot be approved after its evidence changes.
- Once approval is recorded, normal lease heartbeats, worker completion, release events, or verifier observations may still change execution evidence.
- Those changes currently invalidate the original request. Therefore the approved request snapshot cannot be reused as the quiescence snapshot.

The finalization design must not weaken HR3g. Instead, it must define a second, post-fence quiescence evidence version that is explicitly authorized by the approved decision and independently verified. The finalization proof must bind both the immutable approval and the newer quiescence snapshot. Any new dispatch/claim/start after the fence must be rejected at the database boundary.

This distinction must be implemented and tested before cancellation can be enabled.

## 8. Ordered implementation slices

- **HR3i-a:** durable mission execution-fence schema and guards for dispatch/claim/start; tests prove no new work can enter after fence while existing leases may heartbeat/release.
- **HR3i-b:** read-only atomic quiescence aggregator and canonical digest; tests cover live dispatch, active lease, queued task, completed effect, unknown outcome, missing verifier, and cross-tenant evidence.
- **HR3i-c:** persisted quiescence snapshot/version with invalidation on every relevant source mutation.
- **HR3i-d:** finalization compare-and-set service and database guards; atomic task/mission lifecycle events; idempotency and concurrent-finalizer tests.
- **HR3i-e:** full regression suite and exact-head CI. Only then prepare read-only UI/API design for explicit review.

## 9. Current status

Implemented and separately tracked:
- HR3f durable cancellation request service.
- HR3g cancellation-request invalidation migration and all 11 source-operation integration assertions.
- HR3h independent reviewer decision service and passing positive/stale-evidence integration test.

Not implemented:
- atomic cancellation finalization and task/mission lifecycle events;
- cancellation finalization service;
- task cancellation event transition;
- API/UI wiring;
- production D1 migration or deployment.

**Cancellation remains inactive.**


## 10. HR3i-a — execution fence implementation (2026-11-16)

Implemented migration 0213, `migrations/0213_agent_mission_cancellation_execution_fence.sql`:
- An approved cancellation decision creates exactly one immutable mission-scoped execution fence in the same database statement/transaction. If the exact fence cannot be inserted, the approval insert fails.
- The fence binds the approved decision, request, mission, tenant, request digest, plan digest and original task snapshot digest.
- Database guards reject new task rows, dispatch issuance, dispatch claims, lease acquisition, and task transitions into claimed/running after the fence.
- Existing leases remain mutable for heartbeat and owner/worker release; existing running work is not forcibly terminated.
- Fence rows are immutable and cannot be deleted. A fence remains active until the separately reviewed finalization protocol is implemented; no un-fence or automatic resume path exists.

Verification:
- Migration commit `1281d9b112bfa9a593f0a06662d2ecd2dfc5d355`: CircleCI `ci/circleci: verify` succeeded.
- Integration test commit `4d51690cae76dc7df7d0cb8855cc9e7cf939ea9b`: CircleCI `ci/circleci: verify` succeeded. It proves an approved decision creates the exact fence, an existing lease can heartbeat, and new dispatch/lease/task-start writes are rejected.
- Contract commit `fd0ba3b7b1dc8783fc53069ffb227c3489a41930`: CircleCI `ci/circleci: verify` succeeded.

Remaining:
- HR3i-b read-only post-fence quiescence aggregation and canonical snapshot.
- HR3i-c persisted quiescence snapshot/version and freshness guards.
- HR3i-d atomic cancellation finalization and task/mission lifecycle events.
- No route/UI, production D1 migration, or deployment.


## 11. HR3i-b — read-only post-fence quiescence assessment (2026-11-16)

Implemented `src/lib/agents/read-agent-mission-cancellation-quiescence.server.ts`:
- Requires the exact approved decision and its immutable mission-scoped execution fence.
- Reads mission, decision, fence, tasks, dispatches, leases, effect intents, execution attempts and verifier evidence in one D1 batch.
- Produces a deterministic canonical snapshot and SHA-256 digest without writing or calling providers.
- Separates already-terminal tasks from queued/policy-checked/dispatched tasks eligible for atomic cancellation at a later finalization step.
- Blocks running/claimed tasks, every unreleased lease, human-review tasks, unknown task/effect states, unresolved attempts, committed effects without consistent independent applied verification, and inconsistent source bindings.
- Preserves committed verified effects as completed; it does not reverse them.
- Treats issued dispatches as fenced only because the database execution-fence guards reject claims and new lease insertion.

Verification:
- Aggregator commit `76f3e79f9263f362011613c6ff97ab1de753172e`: CircleCI `verify` succeeded.
- Cross-binding hardening commits `7508916bf4a5c51f02b72f62cdd4542d9c13f9cd` and `21d2d8b74b148ae54ae0388a971a1cc61dcbe86c`: CircleCI `verify` succeeded.
- Integration test commit `27175cbfb1981519e5b686622995d2afb3afa822`: CircleCI `verify` succeeded. It proves an active lease blocks quiescence and an untouched queued task is identified as eligible without changing mission/task state.

Remaining:
- Persist quiescence snapshots with source-revision compare-and-set and invalidation triggers.
- Finalization CAS, task cancellation events and mission lifecycle event.
- No API/UI, production D1 migration or deployment.


## 12. HR3i-c — persisted quiescence snapshots and freshness (2026-11-16)

Implemented:
- Migration `0214_agent_mission_cancellation_quiescence_evidence.sql` adds mission-scoped monotonic source revisions, immutable quiescence snapshots, a versioned quiescence case, and append-only case events.
- Every post-fence change to mission, task, dispatch, lease, task event, effect intent, execution attempt, or verifier evidence advances the source revision. A ready quiescence case is atomically blocked and an invalidation event is appended.
- Snapshot insertion is guarded by the expected next evidence version and exact current source revision. A source change between the read-only aggregation and persistence makes the insert fail closed.
- A new snapshot can re-establish readiness only against the latest source revision. Prior snapshots and invalidation events remain immutable.
- The persistence service `src/lib/agents/persist-agent-mission-cancellation-quiescence.server.ts` stores only a server-derived quiescent snapshot; blocked assessments are not persisted as finalization-ready evidence.
- The read-only aggregator includes the source revision in its canonical snapshot digest.

Verification:
- Migration commits `cc96114bdc73db4b0064e6ee83ac186aba1a38ed`, `b8737f059f0e83e235f909f543a5a35716403283`, and `de4807cd023134c4fad194229b1eefebc60465cc`: CircleCI `verify` succeeded.
- Aggregator source-revision binding commit `5c008e5e63266e129aa682436ed0df6232ccdba9`: CircleCI `verify` succeeded.
- Persistence service commit `f1446eff30d9aec43955de88fc65a80233477963`: CircleCI `verify` succeeded.
- Integration test commit `f7437d4d611c1796890be5ab530bfa830014a603`: CircleCI `verify` succeeded. It proves snapshot version 1 readiness, task-source invalidation and revision advancement, retention of the prior snapshot, version 2 revalidation, and idempotent replay.

Remaining:
- Atomic finalization service bound to the current ready quiescence case/snapshot.
- Database guards and immutable finalization record.
- Atomic task cancellation events and mission cancelled lifecycle event.
- Concurrency, stale-snapshot, no-live-lease, effect-preservation and idempotency tests.
- No API/UI, production migration or deployment.


## 13. HR3i-d — atomic cancellation finalization (2026-11-16)

Implemented:
- Migration `0215_agent_mission_cancellation_finalization.sql` adds an immutable, one-per-mission finalization record.
- The database insertion guard requires the exact approved decision, fence, ready quiescence case, current evidence version/hash/source revision, matching immutable snapshot, nonterminal mission, terminal-or-cancelable task states, no unreleased leases, no started/unknown attempts, and independently verified committed effects.
- The finalization trigger atomically marks eligible never-started queued/policy-checked/dispatched tasks cancelled, preserves already-terminal tasks, marks the quiescence case finalized, transitions the mission to cancelled, and appends task and mission lifecycle events.
- The finalization service re-derives the live quiescence snapshot before insertion. Source-revision guards reject any race between the fresh read and finalization persistence.
- No provider is called and no committed external effect is reversed.

Verification:
- Migration commits `028f60486101f0ca2548821cfc08217ca790d2c6` and `cfe48d4246722d5a07de0cddb635e7df5fc8d141`: CircleCI `verify` succeeded.
- Service commits `42e00b6c056dbc029a111ec0890a46378d9ea707` and `7fcbf7ad2bc9f2a62ba4fa95ddbfa8ebf79751ea`: CircleCI `verify` succeeded.
- Positive integration test commit `26762181da262863629c07f4e6c21d19c8b0eafc`: CircleCI `verify` succeeded. It proves task cancellation, mission cancellation, append-only lifecycle events, finalized case state and idempotent replay.
- Stale-finalization regression commit `9e88c6220ceaa3cae89abe70163694f2d40dc45b`: CircleCI `verify` succeeded; a task source change after snapshot persistence blocks finalization and leaves mission/task states unchanged.
- Terminal-task preservation test commit `7746dd7cbdec83a8228acdeffb75e95eea0226a7`: CircleCI `verify` succeeded; an already-succeeded task remains succeeded and receives no cancellation event.

Remaining:
- Verify stale-finalization regression on CI.
- Add coverage preserving pre-existing terminal tasks and committed independently verified effects.
- Add concurrent finalizer/idempotency-key conflict coverage.
- No API/UI, production D1 migration or deployment.


## 14. Server capability hardening

The read-only quiescence reader, quiescence persistence service and finalization service now require explicit server-derived capability flags in addition to authenticated tenant context. The capability flags are not accepted from request JSON and must be attached by the trusted server authorization layer. CircleCI `verify` passed for service commits `668ecf8fc11b18c227d9baf425a947d2cf668451`, `8ecb089c6485cb9bf376714dc9f8516824e042c9`, and `89da016f3a6d6c8ef1fd46ace4e9ad6800358c42`; integration test updates passed at `21e0b0fe9cc384b1eb5ecc0de345e60aaee3d3cf`.


## 15. Finalizer race and service-call correction (2026-11-16)

- Corrected escaped newline characters in the quiescence-reader calls from the persistence and finalization services. The corrected commits passed CircleCI: `780ec2ea8f96c5a600fc5e4a822ec9d9287045d1` and `12c1e2d504fcb27dba412c7aabaef4c7edc787a8`.
- Updated integration fixtures to supply the explicit server capability flags required by the quiescence persistence and finalization service contracts. CircleCI passed at `68e4dab29ea473bb2bde66bcf1799a4d1e6abbeb`.
- Added a competing-finalizer test using two simultaneous calls with different idempotency keys. Exactly one finalization record and one set of lifecycle transitions are accepted; the competing request must conflict. CircleCI `verify` passed at `f517ac08ed55d6c55f7d93e38719f3d7a852da6a`.

Still not claimed complete: a dedicated end-to-end cancellation test with an already committed and independently verified external effect remains outstanding. Existing effect-runtime tests separately verify the committed-effect and independent-verification invariants. No production D1 migration, API/UI wiring or deployment.



## 16. Dedicated committed-effect preservation E2E test — execution plan (2026-11-16)

The remaining test must exercise the production service sequence rather than fabricate committed rows with SQL. The inspected contracts establish the following fixture shape:

1. Create a mission with at least two independent tasks. The first task performs a real effect-runtime lifecycle; the second remains queued. A single-task mission must not be used because successful task completion may make its parent mission terminal, which is not eligible for cancellation.
2. Dispatch, claim and start the first task using the existing workload/capability fixture. Prepare the effect through `prepareAgentEffect`; satisfy its actual approval requirements if any; start it with `beginAgentEffectExecution`.
3. Record an independent `confirmed_applied` observation using the verifier registry/grant path, then call `commitVerifiedAgentEffect`. Capture the exact effect row, attempt row, external reference, outcome hash, verification row and append-only audit/event counts.
4. Complete the first task through `completeAgentTask` with its real lease, dispatch, generation, token and schema-valid result. This is required to release the lease through the supported lifecycle. Confirm the task is terminal while the second task remains queued and the mission remains nonterminal.
5. Run the existing cancellation sequence without bypasses: `requestAgentMissionCancellation`, independent `decideAgentMissionCancellation`, `persistAgentMissionCancellationQuiescence`, then `finalizeAgentMissionCancellation`.
6. Assert the mission becomes cancelled and only the queued task is cancelled. The already-succeeded task remains succeeded and receives no cancellation event. Assert the committed effect, committed attempt, external reference, outcome digest, independent verification evidence, and their immutable audit/event records are byte-for-byte unchanged; no second attempt, provider invocation, reversal, or compensating effect is created.
7. Replay finalization with the same idempotency key and assert `already_finalized`; use a second key in a competing call and assert conflict without duplicate records.

Important constraints found during source inspection:
- `completeAgentTask` validates the live lease, workload, agent, dispatch, capability grant, policy decision, task deadline and output schema, then atomically stores the result, releases the lease and appends the success event. Do not replace it with direct SQL status mutation.
- The quiescence reader accepts committed effects only when the intent and attempt agree on lease generation, effect/payload hashes, external reference and outcome hash, and at least one consistent independent `confirmed_applied` verification exists with no contradictory verification.
- A committed task should be preserved as terminal; a separate queued task gives the mission a cancellable unit while keeping the parent mission nonterminal before the cancellation request.
- The test must use the existing real verifier authentication/authorization fixture and actual effect services. It must not insert a forged `committed` intent or attempt row to simulate a provider outcome.

Status: plan only. The E2E test has not yet been implemented or run. No production migration, API/UI exposure or deployment is authorized by this test plan.



### 16.1 Existing effect-runtime fixture audit

The current effect-runtime regression named `requires an exact tenant reviewer grant for human approval and rechecks it at execution` is not itself reusable as the cancellation-preservation E2E fixture:
- It deliberately releases the lease as `worker_lost`, moves the task to `needs_human_review`, and reconciles the attempt to `outcome_unknown`.
- It then inserts an independent authoritative read-back verification and commits the quarantined attempt. This proves recovery/reconciliation and commit-after-independent-verification, but it does not prove a normally completed task can coexist with a still-nonterminal parent mission during cancellation.
- Its human-review approval path is intentionally more involved than needed for a minimal no-human-approval effect type.

Implementation direction for the dedicated test:
- Reuse the exact verifier registry/grant/evidence construction and `commitVerifiedAgentEffect` contract from that test, but create a fresh live task and keep its lease unreleased until the effect has been committed.
- Prefer an effect type whose registry policy has `approval_class='none'` so the test does not need to create an unrelated human approval workflow. Confirm the actual seeded effect-type policy before selecting it; do not assume the annotation effect has no approval.
- After independent verification and commit, call `completeAgentTask` with the same live lease and a schema-valid result. Confirm its lease release and terminal task status through the service result and persisted rows.
- Keep a second task queued in the same mission. Verify mission aggregation remains nonterminal before requesting cancellation; if aggregation becomes terminal, the fixture is invalid and must be redesigned rather than bypassing the aggregate state machine.
- Snapshot the committed effect, attempt, verification evidence and audit rows before cancellation, then compare exact persisted values afterward.

This audit narrows the outstanding implementation work. It does not mark the E2E test as implemented or tested.



### 16.2 Seeded no-human-approval path and verifier fixture boundary

The shared `beforeEach` fixture already seeds:
- `cap:test` with `approval_class='none'`, scoped to `tenant:test / record:1 / read / policy-v1`.
- `mission:test` and queued `task:test`, assigned to `agent:test`, with output schema `v1`.
- An active workload, capability grant and allow policy decision.

Therefore the dedicated E2E should use `task:test` and `cap:test` rather than reusing the human-review fixture. This selects a no-human-approval effect path without weakening authorization. Add a second queued task under `mission:test` before dispatching `task:test`; verify the mission remains nonterminal after the first task completes.

The verifier evidence boundary is distinct from effect execution:
- The existing effect-runtime test constructs the independent verifier registry and exact-scope capability grant, then inserts the provider read-back observation into `agent_effect_verification_evidence` as a test fixture.
- The effect is not marked committed by fixture SQL. `commitVerifiedAgentEffect` remains the only path used to transition the attempt and effect to committed and append the audit record.
- The cancellation E2E may seed one immutable, hash-bound `confirmed_applied` observation through the same schema-constrained test-fixture pattern, then must invoke `commitVerifiedAgentEffect` and `completeAgentTask` as real services. It must not insert committed status, committed references, outcome hashes, or commit audit events directly.
- The test must capture the exact verifier evidence row, committed effect row, committed attempt row, and effect-commit audit row before cancellation and assert they remain byte-for-byte unchanged after finalization.

This fixture selection avoids the current human-approval/recovery path, while preserving independent-verification and service-enforced commit invariants. The new cancellation E2E remains outstanding until implemented and passing CI.


#### 16.3 Authorization gate correction — no-approval effects cannot currently execute

A direct source inspection found that the apparent `approval_class='none'` route is not currently executable through the existing runtime:
- `prepareAgentEffect` stores a no-approval effect as `prepared`.
- `readAuthorizedAgentEffect` explicitly rejects `approval_class='none'` and requires `status='authorized'`.
- `beginAgentEffectExecution` depends on that read gate and only transitions an `authorized` effect to `executing`.
- No existing transition from `prepared` to `authorized` for the no-approval class was found in the inspected runtime path.

Accordingly, the dedicated cancellation-preservation E2E must not use `cap:test` as originally suggested in §16.2. Use a real, explicitly approved human/owner effect path with the live scoped approval record, while keeping the task's execution lease live through independent verification and commit. Do not work around this gate with direct SQL status changes.

This is a separate runtime design gap to resolve before enabling no-approval effects. It is not necessary to weaken the gate or expand this cancellation test to cover that feature. The E2E can remain on the currently supported approval path.


### 16.4 Dedicated committed-effect cancellation E2E — implemented and CI-verified

Test added to `tests/agent-persistent-task-runtime-schema.test.ts`:
`mission cancellation preserves a committed independently verified effect on a succeeded task`.

The integration sequence uses real runtime services:
1. Creates a task with exact tenant/resource capability and a live dispatch/lease.
2. Prepares a human-approved effect, persists the exact approval fixture, and begins execution under the live lease.
3. Adds an independent authoritative read-back observation bound to the exact attempt/effect/payload hashes and verifier grant.
4. Commits through `commitVerifiedAgentEffect`, then completes the task through `completeAgentTask`.
5. Keeps another task queued so mission aggregation remains `ready` rather than terminal.
6. Requests mission cancellation, obtains a separate reviewer decision, persists fresh quiescence evidence and finalizes through the cancellation services.
7. Asserts the committed task remains `succeeded`, the queued task becomes `cancelled`, the mission becomes `cancelled`, and the committed effect intent, attempt, verification evidence and commit audit record are unchanged. It also asserts exactly one attempt exists for the effect.

<badge>CircleCI verify passed</badge> Commit: `398e6c02caf076f176a8cb5d19bc9092037d2f20`.

The test does not call a real external provider; the provider read-back is a schema-constrained immutable test fixture, while effect commitment and task completion are exercised through their production service implementations. This distinction is deliberate and must remain explicit.

The earlier §16.2 suggestion to use `cap:test` is superseded by §16.3: current `readAuthorizedAgentEffect` rejects `approval_class='none'`, so the E2E correctly uses the currently supported human-approved path. The no-approval execution path remains a separate runtime design gap.

No API/UI wiring, production D1 migration or deployment is included.
