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
- [x] Added repository migration `migrations/0210_agent_task_review_requires_persisted_reconciliation.sql` to bind resolution records to the current case, evidence version/hash and exact active human reviewer grant; it also prevents a case from entering `resolved` without the matching immutable resolution record.
- [x] Added `src/lib/agents/resolve-agent-task-review-from-snapshot.server.ts`. It obtains reviewer identity from the server-supplied authenticated context, rejects the mission requester, checks exact live grant scope, verifies the persisted snapshot through HR3b, and batches the resolution record, task terminal transition, task event, case resolution pointer/status and case event.
- [x] Positive-path SQLite test passed in CircleCI `verify` at commit `9da6817c258d8a7679b2495abe2e2063588c0120`; migration guard tests passed at `be54e3cd2e330908dbce767140d689c02c5e5929`.
- [x] Idempotent replay of the same exact resolution returns `already_resolved` without creating a second review record; CircleCI passed at `72cf5c1b887d701c17d07edf6ae788b1230502e3`.
- [x] Mission-requester self-review and revoked reviewer-grant attempts are rejected without changing the quarantined task; CircleCI passed at `62f722c46030ac8e3293a3ace19a4cb73e29e60c`.
- [x] Reusing the same idempotency key with altered decision details returns `conflict`; only one immutable resolution remains. CircleCI passed at `56a546dd7d10c4c7940e64d7486874e31ff894e8`.
- [x] Competing resolution requests produce exactly one terminal review record and a single failed task/case outcome; CircleCI passed at `f025f4cb9de98c52342af0c9862bab14ff812555`.
- [ ] The legacy callback-based `resolve-agent-task-review.server.ts` remains in the repository for compatibility and is not to be exposed by a route after migration 0210. Route/call-site cutover and removal of the arbitrary Boolean verifier remain pending.
- [x] Tests now cover revoked grants and requester self-review; HR3b covers stale source invalidation and wrong snapshot hash. Migration guards reject a resolution while a live lease exists.
- [x] Inspected the application server, all agent API functions and both agent routes: none imports or calls either terminal resolver. The task-review UI remains read-only, and no production resolution route exists to cut over.
- [x] Marked the legacy Boolean-callback resolver deprecated; it remains referenced only by historical tests. The new persisted-snapshot resolver is not exposed by a route. HR3c service/database implementation and required regression coverage are complete; production route exposure remains a separate approval gate, not an implicit part of HR3.
- [x] Keeps mission aggregate synchronization status distinct from task resolution.

- [x] Added a database-level guard rejecting future-dated human review records, so a caller cannot satisfy a grant's not-before/expiry window by supplying a fabricated future creation timestamp; migration guard passed CircleCI at `f38c998ce1dd22e8f5e3ac88a3f6d12dc92ecf22`.
- [x] Added integration coverage proving a direct resolution INSERT is rejected both when its creation timestamp is in the future and after the exact reviewer grant has been revoked; the test passed CircleCI at `6545d1757d345f54497264fd204db06a2221b525`.
- [x] Added a service-level stale-snapshot regression: task input mutation blocks the reconciliation case and the old snapshot cannot create a terminal review record; CircleCI passed at `aa7d9e3b44d93d45e64714e1147374ffb22f016c`.

- [x] Added a direct database-boundary test proving a case cannot be moved to `resolved` without its matching immutable review record; CircleCI passed at `e9d4ec1148fc0d415b28c6d0f18ee1827befe290`.
- [x] Added update/delete rejection assertions for persisted-snapshot resolution records; CircleCI passed at `78a9c36c9002523cedfb8db762488dba0e3a89fe`.

- [x] Found that the mission transition contract requires explicit cancellation-request evidence, while no persisted request record is currently available to the task resolver. Until that evidence model exists, the snapshot resolver accepts only `failed`; both service validation and migration 0210 reject `cancelled`. CircleCI passed for service, migration and regression coverage at `53f2bcd9e035ece888bd9cc7d75c05bb12963af6`, `4a86a4503039bc21c22134c23f6baf7a5f24c9c5`, `e8667f0aed7c0438be28fd084bfd7c9cb8b01d82` and `d05178685a6ca5dfca3cbc5e7c9bd60b5e9637e1`.

### HR3e — Durable mission cancellation request

- [x] Added repository migration `0211_agent_mission_cancellation_requests.sql` with immutable request, independent decision, and append-only event tables.
- [x] Database guards bind requests to the exact mission requester, tenant, and plan digest; decisions require an independent active human reviewer grant scoped to the exact mission, tenant, operation, and policy version.
- [x] Added stale-evidence fencing: task state events, task timestamps, dispatch issuance, lease acquisition/heartbeat/release, and effect-attempt start/finish at or after request time prevent a later decision from using the old request snapshot.
- [x] Added integration coverage for no state mutation on request/decision, requester self-approval rejection, exact-scope reviewer approval, append-only records, and post-request task activity rejection.
- [ ] Still not implemented: authenticated request/decision services, canonical atomic task/effect quiescence snapshot, finalization CAS and mission lifecycle event, concurrency/revocation race coverage, API/UI. Keep `cancelled` disabled in the HR3 resolver.



- [x] Inspected the pure mission state machine, persisted mission/task schema, lifecycle-event migration, and existing cancellation tests.
- [x] Recorded the missing durable cancellation-request/decision evidence contract in [`docs/AI-AGENT-HR3D-MISSION-CANCELLATION-EVIDENCE-CONTRACT-20261116.md`](./AI-AGENT-HR3D-MISSION-CANCELLATION-EVIDENCE-CONTRACT-20261116.md).
- [ ] Implementation is not started: requester/approver policy, canonical task snapshot, durable request/decision schema, quiescence verification, and finalization gates must be implemented and tested before cancellation can be enabled.
- Current guard remains active: the snapshot task-review resolver and migration 0210 reject `cancelled`. A cancellation request must not directly stop tasks, terminate leases, or reverse external effects.

### HR3d — Restricted decision set
Initially support only decisions already permitted by the current task state machine and schema. The current snapshot resolver supports failure only; cancellation remains blocked until a durable, independently verifiable cancellation-request record is designed and enforced:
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
3. Cut route/call sites over to the new HR3c persisted-snapshot resolver; keep the legacy callback resolver unavailable.
4. Complete HR3c CAS, concurrency, idempotency, reviewer-revocation and terminal-transition tests.
5. Run targeted tests and exact-head CircleCI `verify`; separately report local Bun status, production D1 migration status and deployment status.
6. Only after all gates pass, prepare HR4 read-only detail/decision UI design. Production route exposure remains a separate explicit approval.

## 6. Explicit non-goals

No production D1 migration, deployment, public route, scheduled worker activation, live provider adapter, automatic retry, redispatch, financial mutation, or policy change is authorized by this plan.


## HR3f — durable cancellation-request service (2026-11-16)

Implemented:
- `src/lib/agents/request-agent-mission-cancellation.server.ts` accepts only a verified server principal and validates the exact mission requester/tenant against persisted mission ownership.
- A single D1 batch reads the mission, tasks, dispatches, leases, effect intents, execution attempts, and independent verification evidence. The service hashes a canonical, deterministically ordered snapshot and binds it into the immutable request digest.
- The request insert rechecks mission ownership, tenant, plan digest, mission status, and task count. Migration 0211's insert trigger independently enforces mission owner, tenant, plan identity, and non-terminal mission state.
- Request creation writes intent and its append-only event only. It does not mutate mission/task state, revoke dispatches, release leases, invoke providers, or reverse effects.
- Idempotent replay is scoped to the same mission, tenant, and requester; conflicting reuse is rejected.

Verification:
- Added integration coverage in `tests/agent-persistent-task-runtime-schema.test.ts` for request persistence, unchanged mission status, append-only request event, and idempotent replay.
- CircleCI `ci/circleci: verify` succeeded on service commit `49956117d5f6fbdc2755063a44670483ee755568` and test commit `055c19de657e21a5d6ed750f6fc8dededbee8009`.

Not implemented:
- Independent reviewer decision service.
- Fresh full-snapshot comparison at decision time and a database-level serialization guard covering all effect-intent/verifier changes.
- Quiescence proof, cancellation finalization, mission/task terminal transitions, UI/API wiring.
- No production migration or deployment.


## HR3g — cancellation request evidence invalidation (2026-11-16)

Implemented migration `0212_agent_mission_cancellation_evidence_invalidation.sql`:
- Adds append-only invalidation records bound to the exact cancellation request and mission.
- Invalidates outstanding requests when mission status/progress changes, tasks are inserted/updated, dispatches or leases change, task events are appended, effect intents change, execution attempts change, or independent verification evidence is inserted.
- Adds a database guard that rejects any reviewer decision bound to an invalidated request.
- Invalidation records cannot be updated or deleted; a changed execution path requires a new cancellation request and a newly derived snapshot.

Verification:
- Integration coverage is now complete for the migration's invalidation sources. The all-sources regression in `tests/agent-persistent-task-runtime-schema.test.ts` creates a live task/dispatch/lease/effect fixture, persists a cancellation request, then independently mutates the mission, task, dispatch, lease, effect intent, execution attempt and verifier evidence. It asserts all 11 expected source/operation records: mission UPDATE; task UPDATE; dispatch INSERT/UPDATE; lease INSERT/UPDATE; effect-intent INSERT/UPDATE; execution-attempt INSERT/UPDATE; verification-evidence INSERT. Separate tests cover post-request task-event INSERT, task INSERT and invalidation-record delete rejection. The complete current branch head `97c6f7fccbc6e1b8c219b584774c6a872552eb3a` passed CircleCI `ci/circleci: verify`. Earlier failed mission-update probe `c69cf8fa90d0862d638bc025b4e7c7fffb2a3da4` was isolated/reverted and is superseded by the passing all-sources regression at the current head.
- CircleCI `ci/circleci: verify` succeeded for migration commit `551ef40ed57fb5250c1f13d3bebabf342d9d7492` and integration-test commit `726d245c4ec6eff7d0ede718476f8c53e00f8dd8`.

Remaining:
- HR3g invalidation-trigger coverage is verified at the current branch head; this does not by itself prove cancellation finalization or external-effect preservation.
- API/UI wiring remains intentionally absent. Production D1 migration and deployment remain unperformed and require separate authorization.


## HR3h — independent mission-cancellation reviewer decision service (2026-11-16)

Implemented:
- Added `src/lib/agents/decide-agent-mission-cancellation.server.ts`.
- Accepts only an authenticated reviewer principal, request id/hash, approve/reject decision, reason code and idempotency key; it never accepts a caller-supplied grant id or snapshot.
- Reads the persisted request, current mission and all task/dispatch/lease/effect/attempt/verifier evidence in one D1 batch. Reconstructs the request service's canonical snapshot projection and compares its SHA-256 to the immutable request snapshot.
- Requires the exact tenant, unchanged mission owner/plan identity, non-terminal mission, no durable invalidation record, and a live active human reviewer grant for the exact mission and `approve_cancellation` operation.
- Rejects requester self-review, expired/revoked/mismatched grants, changed snapshots and idempotency-key conflicts.
- Persists exactly one immutable approval/rejection decision. Migration 0211 rechecks the live grant and exact request hashes at insertion; migration 0212 rejects a request with any post-request invalidation. The database event trigger appends the reviewer decision event.
- Approval remains an intent record only: no task cancellation, lease release, dispatch revocation, provider call, external-effect rollback, mission transition or finalization is performed.

Verification:
- Service commit `0f585101c462a32c641bd1e3096ffa66e9b629fe`: CircleCI `ci/circleci: verify` succeeded.
- Integration test commit `7498a79ef9d1e013a7dde3f9e461d2c9c78e5770`: CircleCI `ci/circleci: verify` succeeded. The test covers independent exact-scope approval, append-only decision event, no mission-state mutation, idempotent replay, and rejection after task evidence changes.
- The earlier combined negative-test attempt at `1dc568ed2ace39c5f0c7b9a2c11f0b26e363b938` failed and was reverted at `2ae7ed20212c044a5cdab669e24e8c4a4f2828bc`; its cause remains unknown. This gap was subsequently closed by distinct service-level regressions listed in the HR3 current-state reconciliation below.

Remaining:
- HR3g all-source invalidation assertions now pass on exact branch head `97c6f7fccbc6e1b8c219b584774c6a872552eb3a`.
- [x] Service-level negative coverage for requester self-review, revoked/expired grant and altered request hash is verified at commit `b7fd7b4fdefa5bee66e7f25600f8009126b71f89`; CircleCI `verify` succeeded.
- HR3i-b/c/d quiescence assessment, persisted freshness evidence, guarded finalization, task/mission events and competing-finalizer protection have since been implemented and individually CI-verified in the later sections below.
- Dedicated end-to-end cancellation coverage preserving an already committed and independently verified external effect remains outstanding.
- Keep cancellation inactive: no route/UI exposure, no production migration, and no deployment.


## HR3i-a — approved-decision execution fence (2026-11-16)

- [x] Added migration `0213_agent_mission_cancellation_execution_fence.sql`; CircleCI `verify` passed at `1281d9b112bfa9a593f0a06662d2ecd2dfc5d355`.
- [x] An approved decision atomically creates one immutable fence bound to its exact request, decision, mission, tenant and digests.
- [x] Database guards block new task insertion, dispatch insertion/claim, lease insertion, and task transitions into claimed/running after approval.
- [x] Existing leases may heartbeat/release; existing work is not forcibly stopped. Fence remains active pending safe finalization; no automatic un-fence/resume path exists.
- [x] Integration test proves fence creation, allowed existing-lease heartbeat and rejection of new dispatch, new lease and task start. CircleCI passed at `4d51690cae76dc7df7d0cb8855cc9e7cf939ea9b`.
- [x] HR3i-b/c/d later completed: read-only post-fence quiescence, persisted source-revision freshness, guarded atomic finalization and task/mission events are recorded in the sections below.

The HR3i contract is recorded in `docs/AI-AGENT-HR3I-MISSION-CANCELLATION-QUIESCENCE-AND-FINALIZATION-CONTRACT-20261116.md`. No production migration or deployment.


## HR3i-b — read-only cancellation quiescence assessment (2026-11-16)

- [x] Added `src/lib/agents/read-agent-mission-cancellation-quiescence.server.ts` with one-batch source reads, deterministic snapshot hash, fence/decision binding, task eligibility, active lease and effect outcome checks.
- [x] CircleCI passed for implementation commits `76f3e79f9263f362011613c6ff97ab1de753172e`, `7508916bf4a5c51f02b72f62cdd4542d9c13f9cd`, and `21d2d8b74b148ae54ae0388a971a1cc61dcbe86c`.
- [x] Tests prove active lease blocks quiescence and queued work is eligible without mutating state; CircleCI passed at `27175cbfb1981519e5b686622995d2afb3afa822`.
- [x] HR3i-c completed: source-revision CAS, immutable snapshots and invalidation are verified in the section below.
- [x] HR3i-d: atomic finalization, task events and mission lifecycle event (verified in the later closeout sections below).

See `docs/AI-AGENT-HR3I-MISSION-CANCELLATION-QUIESCENCE-AND-FINALIZATION-CONTRACT-20261116.md`. No production migration or deployment.


## HR3i-c — persisted quiescence snapshot and source freshness (2026-11-16)

- [x] Added migration `0214_agent_mission_cancellation_quiescence_evidence.sql`: monotonic source revision, immutable versioned snapshots, readiness case and append-only invalidation events.
- [x] Added source-revision CAS: a snapshot can persist only at the current source revision and next evidence version; subsequent mission/task/dispatch/lease/event/effect/attempt/verifier changes block readiness.
- [x] Added `src/lib/agents/persist-agent-mission-cancellation-quiescence.server.ts`; it persists only a quiescent server-derived snapshot and supports exact idempotent replay.
- [x] CircleCI passed for migration hardening commits `cc96114bdc73db4b0064e6ee83ac186aba1a38ed`, `b8737f059f0e83e235f909f543a5a35716403283`, `de4807cd023134c4fad194229b1eefebc60465cc`; aggregator binding `5c008e5e63266e129aa682436ed0df6232ccdba9`; service `f1446eff30d9aec43955de88fc65a80233477963`; and integration test `f7437d4d611c1796890be5ab530bfa830014a603`.
- [x] HR3i-d completed: guarded atomic finalization, lifecycle events and concurrent-finalizer protection are verified in the sections below.

See `docs/AI-AGENT-HR3I-MISSION-CANCELLATION-QUIESCENCE-AND-FINALIZATION-CONTRACT-20261116.md`. No production D1 migration or deployment.


## HR3i-d — guarded atomic cancellation finalization (2026-11-16)

- [x] Added immutable finalization record and database guard in `0215_agent_mission_cancellation_finalization.sql`.
- [x] Database trigger atomically cancels eligible never-started tasks, preserves existing terminal task states, transitions mission to cancelled, finalizes the quiescence case and appends task/mission lifecycle events.
- [x] Added `src/lib/agents/finalize-agent-mission-cancellation.server.ts`; it re-derives the live quiescence snapshot and requires exact case/version/hash before inserting the finalization record.
- [x] Migration CircleCI passed at `028f60486101f0ca2548821cfc08217ca790d2c6` and `cfe48d4246722d5a07de0cddb635e7df5fc8d141`; service passed at `42e00b6c056dbc029a111ec0890a46378d9ea707` and `7fcbf7ad2bc9f2a62ba4fa95ddbfa8ebf79751ea`.
- [x] Positive finalization integration test passed CircleCI at `26762181da262863629c07f4e6c21d19c8b0eafc`.
- [x] Stale-snapshot finalization regression passed at `9e88c6220ceaa3cae89abe70163694f2d40dc45b`.
- [x] Terminal-task preservation and concurrent-finalizer tests passed at `7746dd7cbdec83a8228acdeffb75e95eea0226a7` and `f517ac08ed55d6c55f7d93e38719f3d7a852da6a`; exact latest-head CI is tracked separately. [ ] Dedicated committed-effect end-to-end preservation remains outstanding.

See `docs/AI-AGENT-HR3I-MISSION-CANCELLATION-QUIESCENCE-AND-FINALIZATION-CONTRACT-20261116.md`. No API/UI, production migration or deployment.


## HR3i-d verification closeout update (2026-11-16)

- [x] Stale-source finalization regression passed CircleCI at `9e88c6220ceaa3cae89abe70163694f2d40dc45b`; later source changes block finalization and preserve mission/task state.
- [x] Terminal-task preservation test passed CircleCI at `7746dd7cbdec83a8228acdeffb75e95eea0226a7`; an already-succeeded task remains succeeded and receives no cancellation event.
- [x] Added explicit server capability gates to quiescence read, snapshot persistence and finalization services. CircleCI passed at `668ecf8fc11b18c227d9baf425a947d2cf668451`, `8ecb089c6485cb9bf376714dc9f8516824e042c9`, `89da016f3a6d6c8ef1fd46ace4e9ad6800358c42`, and test update `21e0b0fe9cc384b1eb5ecc0de345e60aaee3d3cf`.

At this stage of the historical sequence, the committed-effect preservation test and finalizer race test were still pending; the later HR3i-d follow-up below closes the finalizer race test. The committed-effect preservation test remains open. No production migration or deployment.


## HR3i-d follow-up (2026-11-16)

- [x] Corrected malformed escaped newline sequences in quiescence-reader calls in persistence/finalization services; both commits passed CircleCI.
- [x] Updated fixtures for explicit server capability flags; CircleCI passed at `68e4dab29ea473bb2bde66bcf1799a4d1e6abbeb`.
- [x] Added competing-finalizer regression with distinct idempotency keys; exactly one finalization is accepted and the competitor conflicts. CircleCI passed at `f517ac08ed55d6c55f7d93e38719f3d7a852da6a`.
- [ ] Dedicated end-to-end cancellation test preserving an already committed and independently verified external effect remains outstanding. This is the sole remaining HR3 backend verification gap before any decision to expose cancellation through an API/UI.

No production D1 migration, API/UI wiring or deployment.


## HR3 current-state reconciliation (2026-11-16)

This closeout supersedes older pending checkboxes above where later implementation notes prove completion:
- [x] HR3g invalidation-source trigger coverage: all 11 expected invalidation records asserted by the all-sources integration regression, plus task-event/task-insert coverage and append-only deletion rejection. Exact branch head `97c6f7fccbc6e1b8c219b584774c6a872552eb3a` passed CircleCI `ci/circleci: verify`.
- [x] HR3h independent reviewer decision persistence and exact-scope grant enforcement implemented. Service-level regressions now prove requester self-review is `not_authorized`, an altered request hash is `conflict`, and expired or revoked reviewer grants are `not_authorized`; these tests passed CircleCI `verify` at `b7fd7b4fdefa5bee66e7f25600f8009126b71f89`.
- [x] HR3i-a execution fence, HR3i-b read-only quiescence, HR3i-c persisted freshness/CAS and HR3i-d guarded atomic finalization implemented. Concurrent finalizer test passed at `f517ac08ed55d6c55f7d93e38719f3d7a852da6a`.
- [ ] Dedicated end-to-end cancellation test where an external effect is already committed and independently verified, proving cancellation preserves that effect and its ledger/evidence unchanged.
- [ ] API/UI wiring is not present; cancellation is not exposed.
- [ ] Production D1 migrations and deployment have not been performed.
- [ ] A new service-level negative regression for an invalidated request was attempted at `ad56a1e690ce84ee5a48537308ec5862b96afa76`; CircleCI failed, the cause could not be determined from available status access, and the test-only change was reverted at `587d12da52aa37ffc9733432e686d8f552e8f71b`. The reverted test is not counted as coverage. The reverted branch head passed CircleCI `verify`; database invalidation-trigger coverage remains separately verified.

The feature must not be described as fully complete until the committed-effect preservation test and any required authorization/integration gates are closed.

## HR4 read-only reviewer UI boundary

The separate HR4 implementation is documented in `docs/AI-AGENT-HR4-READ-ONLY-REVIEW-EXPERIENCE-20261116.md`. Its `/agent-approvals` task detail is strictly read-only: it may display allowlisted reconciliation metadata and bounded case history, but it does not invoke the HR3 task resolver, approve/reject/cancel a task or mission, refresh evidence, retry execution, or finalize cancellation. External-effect approvals remain a separate workflow. This UI does not expose the HR3 mission-cancellation services.


## HR3i-d committed-effect cancellation preservation closeout (2026-11-16)

- [x] Added dedicated end-to-end regression: `mission cancellation preserves a committed independently verified effect on a succeeded task`.
- [x] The test creates an exact-scope human-approved effect, begins execution under a live lease, persists a separate authoritative read-back observation, commits through `commitVerifiedAgentEffect`, then completes the task through `completeAgentTask`.
- [x] A second queued task keeps the parent mission nonterminal. The test requests cancellation, obtains an independent exact-scope reviewer decision, persists quiescence evidence, and finalizes through the real cancellation services.
- [x] After finalization, the already-succeeded task remains succeeded; the queued task becomes cancelled; mission becomes cancelled; effect intent, execution attempt, independent verification evidence and commit audit record remain unchanged; no duplicate execution attempt is created.
- [x] CircleCI `ci/circleci: verify` passed at `398e6c02caf076f176a8cb5d19bc9092037d2f20`.
- [ ] This is backend integration coverage only. It does not authorize API/UI exposure, production D1 migration or deployment.
- [ ] A separate runtime limitation remains: no-approval effects are prepared but the current authorized-read gate rejects `approval_class='none'`; do not bypass this gate. See contract §16.3.

This supersedes the earlier pending committed-effect preservation checkbox. HR3 cancellation backend's dedicated effect-preservation verification gap is closed; API/UI and production rollout remain intentionally out of scope.


## HR3j — cancellation-request snapshot race (2026-11-16)

**Status:** Superseded by the implementation and regression closeout below.

- [x] The pre-insert race was identified and documented.
- [x] Source-revision ledger, service compare-and-set, database insert guard, and legacy-request quarantine are implemented below.
- [x] Focused race, source-revision lifecycle, and legacy-v1 migration regressions pass CircleCI.
- [x] HR3g post-insert invalidation and HR3i post-approval quiescence mechanisms remain in force.
- [ ] Production D1 migration, public API/UI exposure, and deployment remain unperformed and unauthorized.

## HR3j — cancellation-request snapshot race implementation closeout (2026-11-16)

- [x] Added migration `0216_agent_mission_cancellation_request_source_revision.sql`, creating a mission-scoped monotonic revision ledger for existing and newly created missions.
- [x] Added source-revision advancement triggers for mission UPDATE; task INSERT/UPDATE; dispatch INSERT/UPDATE; lease INSERT/UPDATE; task-event INSERT; effect-intent INSERT/UPDATE; execution-attempt INSERT/UPDATE; and verification-evidence INSERT.
- [x] Updated `requestAgentMissionCancellation` to read the source revision in the same D1 evidence batch, include it in the canonical snapshot/request hashes, persist schema version `v2`, and conditionally INSERT only while the exact revision remains current.
- [x] Added a database insert guard for exact current revision binding. Historical immutable `v1` requests are preserved and receive an append-only invalidation record during migration so they cannot be approved as if they had revision-bound evidence.
- [x] Strengthened the pre-INSERT race regression with a task `updated_at_epoch_seconds` mutation after the canonical read batch; mission `updated_at` and task count remain unchanged, so the source-revision compare-and-set detects the race.
- [x] Added a dedicated legacy-v1 migration regression proving old requests are preserved and invalidated by migration 0216.
- [x] Expanded the committed-effect cancellation lifecycle test to assert revision advancement after dispatch, claim, start, effect preparation, approval transition, attempt start, verifier-evidence insertion, verified commit and task completion; the initial two task INSERTs are asserted in the revision baseline.
- [x] Retained focused mission/task/task-event revision advancement coverage.
- [x] CircleCI `ci/circleci: verify` passed on implementation/test commit `7d099da549d173a2b34cab03e28d4faf8d83e115`, final migration hardening commit `a4cd1fb4693ea42952bd3102ec01f861b9e3c1d6`, race regression `01367e88f452f0c5247c52791a078accb6ffbfff`, legacy-v1 regression `01a1f1519310db7cdd31e0a622422219811d657b`, and lifecycle coverage `31062d96829f91de31f3bfdabe59834b93e28bd8`.
- [x] Lifecycle-level revision assertions cover the tracked source families; separate standalone SQL tests for every individual trigger are not claimed.
- [ ] Production D1 migration, public API/UI exposure and deployment remain unperformed and unauthorized.

The HR3f pre-INSERT snapshot race is closed at repository level by a revision compare-and-set and an independent database guard. HR3g post-INSERT invalidation remains active.
### HR3j follow-up hardening — unreachable trigger cleanup

- [x] Source audit confirmed task, dispatch, lease, effect-intent, execution-attempt and verification-evidence schemas already reject re-parenting and/or deletion; the additional 0217 triggers could not commit those forbidden mutations.
- [x] Added migration `0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql` to drop all 11 unreachable re-parent/delete triggers introduced by 0217. Allowed source INSERT/UPDATE revision tracking remains in 0216; owning immutable/retention guards continue to reject re-parenting/deletion.
- [x] Applied 0222 after 0217 in all 12 cancellation test setup paths.
- [x] Added regression asserting all 11 unreachable triggers are absent after cleanup while task re-parenting and deletion remain blocked.
- [x] CircleCI `ci/circleci: verify` passed for `82698f74d0d3b1013fe0fd9ca9fa03d77985b267`.
- [x] Follow-up lifecycle-level source-revision assertions and dedicated legacy-v1 migration regression are complete and passing CI.
- [ ] Production D1 migration, public API/UI exposure and deployment remain unperformed and unauthorized.

### HR3j correction — verifier evidence is append-only

- Verifier evidence UPDATE/DELETE are rejected by migration 0201; INSERT remains covered by 0216/HR3g.
- Migration 0222 also removes the unreachable 0217 verifier-delete trigger. Do not claim verifier evidence deletion can occur or that it is handled through cancellation invalidation.
## HR3k — no-approval effect authorization gap (2026-11-16)

- [x] Source inspection confirms `prepareAgentEffect` stores `approval_class='none'` as `prepared` and returns `approvalRequired=false`, while `readAuthorizedAgentEffect` rejects `approval_class='none'` and requires `authorized`; `beginAgentEffectExecution` depends on that read gate.
- [x] Added design contract: `docs/AI-AGENT-HR3K-NO-APPROVAL-EFFECT-AUTHORIZATION-20261116.md`.
- [x] Authorization service, read-gate extension, database guards and regression tests are implemented in the closeout section below.
- [ ] No API/UI exposure, provider adapter execution, production D1 migration or deployment. These rollout gates remain closed.

Do not route no-approval capabilities through owner/human approval as a workaround. Implement only an exact live-authority CAS with an immutable authorization/audit record and database-level guard.
### HR3k — no-approval effect authorization implementation

- [x] Migration 0218 adds an immutable authorization record, exact live-authority insert guard, guarded prepared-to-authorized transition, and an attempt-insert path requiring the no-approval record.
- [x] Migration 0219 binds the audit event to the authorization record and requires both records before the transition; service executes authorization, audit and transition in one atomic batch.
- [x] Migration 0220 rejects empty authorization identifiers at the database boundary.
- [x] Migration 0221 persists and enforces exact grant and policy-decision IDs across authorization, audit, read-gate and execution-attempt boundaries.
- [x] Added `authorize-no-approval-agent-effect.server.ts`; extended the read gate for approval class `none` without weakening human/owner approval validation.
- [x] Added no-approval lifecycle integration test: bypass rejection, correct authorization, replay, immutable evidence, read gate, and exactly one execution attempt.
- [x] Human-review effects are rejected by the no-approval authorization service.
- [x] CircleCI `ci/circleci: verify` passed for final regression commit `7ffbef33f39e73ff9f899f347a2d0530a140a47e`.
- [x] Concurrent same-key authorization returns one `authorized` and one `already_authorized` result; audit insertion failure rolls back both authorization evidence and effect status.
- [x] Wrong workload, wrong lease token, deprecated capability, revoked grant, released lease, empty authorization identifier, forged audit actor, and a valid-but-mismatched grant/policy-decision pair fail closed.
- [ ] Remaining stale/revoked-authority dimensions beyond the capability/grant/lease cases remain.
- [ ] Production D1 migration, public API/UI, provider execution and deployment remain unperformed and unauthorized.

### HR3k stale-authority matrix follow-up — 2026-11-17

- [x] Added CI-tested negative coverage for wrong agent, wrong lease generation, workload/agent suspension, task leaving `running`, dispatch revocation, expired grant/lease/dispatch/effect/policy decision, grant tenant/resource/operation drift, and policy-decision version drift.
- [x] Exact CircleCI `verify` passed on test commit `a9458d9004a013dcf0c5cbac0406a95edb5903e2`.
- [x] Tests that exercise expiry or impossible legacy scope mutation drop the relevant immutable-row trigger only in the disposable SQLite fixture; the actual production schema guards remain unchanged.
- [ ] This closes the listed repository-level stale-authority test expansion, not production D1 or external-provider verification. API/UI exposure, provider execution and deployment remain disabled and require separate approval.
