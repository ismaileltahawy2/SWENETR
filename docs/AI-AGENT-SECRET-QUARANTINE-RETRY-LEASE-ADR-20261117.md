# AI Agent Secret Quarantine Retry and Lease ADR — 2026-11-17

## Status

Source implementation is committed. The initial concurrency integration passed CircleCI, but the latest hardening changes have not yet passed the full branch CI check. Runtime scheduling remains opt-in and is not activated by this change.

## Context

Workload and verifier credential cleanup failures are persisted as durable pending quarantine records. Manual retry functions already existed, but two concurrent retry invocations could both observe the same pending row and call the secret-store delete operation. A crash could also leave a pending record without a bounded cross-family retry pass.

## Decision

1. Use one shared D1 lease table, `agent_secret_quarantine_cleanup_leases`, keyed by `secret_kind + credential_reference`.
2. Claims use a conditional SQLite/D1 upsert. A live lease cannot be overwritten; an expired lease can be reclaimed.
3. Each claim receives a cryptographically random token; only its SHA-256 digest is stored in D1. Release hashes the presented token and is fenced by that digest, so a stale worker cannot release a newer worker's lease.
4. Lease duration defaults to 120 seconds. An abandoned lease becomes retryable after expiry.
5. Both workload and verifier retry services claim before calling the secret store and release in `finally`. A competing invocation returns `in_progress`.
6. The scheduled coordinator first prunes expired lease rows, excludes records with live leases from candidate selection, orders remaining pending references by oldest failure, and processes a maximum of 25 per pass across both families. It isolates per-record failures and returns aggregate counts.
7. The Worker scheduled handler invokes this coordinator only when `SWENETR_AGENT_SECRET_QUARANTINE_RETRY_ENABLED=true`, D1 is present. It constructs key-independent D1 envelope deleters; root-key bindings are not required for deletion. It does not expose an HTTP route.
8. Secret-store deletion must be idempotent. A process can crash after an external delete but before D1 recovery/audit commits; the next pass may repeat deletion after lease expiry.

## Safety boundaries

- No secret or bearer bytes are stored in the lease table.
- Lease tokens are never written to audit payloads.
- The cleanup coordinator uses the fixed server-side service principal `swenetr-agent-secret-quarantine-cleanup`; it never accepts actor identity from an HTTP request. Automated cleanup audit events are recorded as `service`, not as the project owner or a human user.
- Manual retry calls retain the default `user` principal classification; scheduled retries explicitly use `service` for both quarantine-failure and recovery audit events.
- The feature flag defaults off. This change does not add a cron trigger, set production secrets, apply hosted D1 migrations, or activate production cleanup.
- The local D1 smoke harness verifies the lease table schema. The key-independent deletion adapters remove only envelope rows and do not load or decrypt root keys. Hosted D1 semantics remain unverified.

## Verification

- Lease tests cover competing claims, expiry, stale-token release fencing, valid release, invalid input, and proof that only a SHA-256 token digest is stored.
- Scheduled coordinator tests prove live leases do not starve other pending records and expired lease rows are pruned.
- Workload and verifier integration tests each hold the first delete call open and prove a second invocation returns `in_progress` without a second delete.
- Scheduled coordinator test covers both quarantine families, bounded ordering, successful recovery, and per-record failure isolation.
- CircleCI passed for the initial concurrency integration at `a2e8a8f092ea5a0d44d2cc0b17bb5572b4b56255`. The latest code additions (active-lease fairness, stale-lease pruning, overflow rejection, and hashed-at-rest tokens) are on `230e09a1046b3dc9b4c450f67c269dec80d3858f`; its CircleCI check remains pending. The current branch head is `83d22f82fd0d45c5f5d2dae96a7080cc99ad4305` and its `ci/circleci: verify` status is also pending. The lease SQL/upsert behavior was separately exercised with SQLite semantics, not as a substitute for the pending full CI run.

## Remaining work

1. Extend or confirm the authoritative deployment contract for scheduled triggers before configuring cron. Repository inspection found that `wrangler.jsonc` is explicitly local/build-only and ignored by deploy; `app.manifest.json` currently declares only `db`, `r2`, `kv`, and `durableObject`; the checked-in GitHub Actions and CircleCI workflows contain verification jobs, not a deployment job or cron-trigger provisioning. Therefore a cron cannot be safely wired through the visible repository configuration alone. Do not add a trigger until the platform-owned deployment generator contract is identified and extended or its supported schedule mechanism is documented.
2. Configure a supported cron trigger only after deployment configuration and owner secret custody are reviewed.
3. Validate the D1 lease upsert and transaction behavior against the actual hosted D1 binding in a non-production environment.
4. Rehearse process termination between secret-store deletion and the recovery/audit transaction.
5. Decide whether the lease duration needs a heartbeat for unusually slow secret-store operations.
6. Validate service-principal audit attribution for both failed and successful scheduled cleanup paths against the full CI suite.
6. Validate service-principal audit attribution for both failed and successful scheduled cleanup paths against the full CI suite.


### Long-running scheduled cleanup lease clock — 2026-11-17

- [x] Refresh the cleanup timestamp immediately before each sequential secret-store attempt so later candidates cannot receive a lease expiry calculated from the beginning of a long batch.
- [x] Extend the coordinator integration test with a controlled clock advance and assert lease expiries track each attempt (`320`, then `520` seconds) rather than reusing a stale timestamp.
- [ ] Full CircleCI verification is pending; this test has not yet been executed locally because Bun is unavailable in the current environment.


### Post-lease quarantine state revalidation — 2026-11-17

- [x] Re-read the quarantine status after acquiring the lease and before deleting the external secret, preventing a stale pre-lease read from triggering a duplicate delete after a previous worker completed and released its lease.
- [x] Added workload and verifier regression coverage for the stale-read/already-recovered case; both assert that the secret deleter is not called.
- [ ] Full CircleCI verification remains pending; no local Bun execution is available in the current environment.


### Key-independent scheduled deletion adapters — 2026-11-17

- [x] Scheduled cleanup uses `D1AgentWorkloadSecretEnvelopeDeleter` and `D1AgentVerifierSecretEnvelopeDeleter`; deleting envelope rows does not require root-key loading or decryption.
- [x] The scheduled gate now requires only the independent feature flag and D1 binding. Cleanup remains possible during root-key configuration outages.
- [x] Both retry deleter interfaces explicitly require idempotent deletion; D1 `DELETE` by credential reference is repeatable.
- [ ] CircleCI verification remains pending; no production schedule, deployment, or hosted D1 migration was activated.


### Confirmed D1 deletion result — 2026-11-17

- [x] Both key-independent deleters now require `success === true` and a valid affected-row count of `0` or `1` before resolving. A failed, malformed, or ambiguous D1 result remains a cleanup failure and cannot mark quarantine as recovered.
- [x] Applied the same confirmation check to the key-backed envelope stores used by interactive provisioning/revocation paths.
- [x] Added regression coverage for unconfirmed D1 results in both workload and verifier deletion adapters.
- [ ] Full CircleCI verification remains pending; no hosted D1 execution or production activation has occurred.


### Fail-closed D1 result handling — 2026-11-17

- [x] Cleanup lease claims/releases now require an explicit successful D1 result and a valid affected-row count; ambiguous writes throw instead of being treated as contention or success.
- [x] Scheduled cleanup now validates expired-lease pruning and candidate selection results, preventing a failed read from being reported as an empty successful batch.
- [x] Added regression tests for failed lease mutations and failed candidate selection, and updated the D1 test adapter to return the full success shape.
- [ ] CircleCI remains pending; no local Bun run or hosted D1 verification has been completed.


### Recovery plus audit atomic-result verification — 2026-11-17

- [x] Workload and verifier retry services now validate both D1 batch results: the quarantine status transition and its audit-event insert must each be explicitly successful with valid affected-row counts.
- [x] A recovered status update without its corresponding confirmed audit event is treated as an unconfirmed operation, not reported as successful recovery.
- [x] Added regression coverage for the missing-audit-result case across both secret families.
- [ ] Full CI and hosted D1 verification remain outstanding.


### Enforce audit presence inside the D1 transaction — 2026-11-17

- [x] The recovery audit insert now deliberately violates its NOT NULL principal-type constraint if the preceding quarantine status update did not affect exactly one row. This makes a missing audit insert abort the D1 batch instead of allowing a recovered status without its audit record.
- [x] Runtime result validation still checks both batch statements and requires one affected row for both the status transition and audit insert.
- [ ] CI and hosted D1 transaction behavior remain unverified until the pending pipeline and staging rehearsal complete.


## Latest CI reconciliation — 2026-11-17

The earlier pending-CI checkpoint above is historical and has been superseded by the exact-head verification recorded in [AI-AGENT-SECRET-QUARANTINE-CI-RECONCILIATION-20261117.md](./AI-AGENT-SECRET-QUARANTINE-CI-RECONCILIATION-20261117.md). The repository's latest commit search returned `bd7f6a834b3f740dc40969461a0b5c6925824135` (`test(agents): verify verifier quarantine retry metadata`), and its exact-head CircleCI status is `ci/circleci: verify = success`. Hosted D1 behavior, current-ref movement after that SHA, and production scheduling remain unverified and blocked.


### Lease-expiry overlap semantics — 2026-11-17

The shared lease defaults to 120 seconds (validated range: 15–900 seconds). It is a concurrency-reduction mechanism, not an exactly-once guarantee and not a proof that an external delete has stopped when its lease expires.

- Secret deletion remains required to be idempotent. If an operation outlives its lease, a later worker may acquire the expired lease and issue a second delete while the first call is still in flight.
- Correctness must therefore remain anchored in the conditional pending-to-recovered D1 transition and its same-batch audit append, not in lease exclusivity alone. Only the worker whose transition and audit are both confirmed may report recovery.
- The current source confirms token-digest fencing on lease release, but no heartbeat/renewal mechanism was found in the shared lease helper. Do not describe the 120-second lease as an operation timeout.
- Before enabling a production schedule, document and verify each deleter's maximum operation timeout against the lease duration. If a supported adapter can exceed the lease, add bounded lease renewal/heartbeat with token fencing, or reduce the adapter timeout. Do not weaken idempotency or conditional recovery guards.

### Required regression before scheduler activation

- [ ] Simulate a first delete remaining in flight beyond lease expiry; let a second worker claim the expired lease and perform the idempotent delete.
- [ ] Complete both workers in both possible orders. Assert exactly one pending-to-recovered transition and exactly one recovery audit event; the losing worker must not report recovered.
- [ ] Assert a stale first worker cannot release or overwrite a lease acquired by the second worker (token-digest fencing).
- [ ] Verify delete timeout/renewal behavior for every configured adapter.
- [ ] Keep production scheduling disabled until these checks and hosted D1 transaction behavior are verified.


### Verifier D1 test-adapter result contract — 2026-11-17

- [x] Follow-up source inspection found the verifier suite's SQLite-backed D1 adapter returned `meta.changes` without the explicit `success: true` field now required by lease claim/release and recovery-batch result validation.
- [x] Corrected the adapter to return the full success shape for each `run()`, including statements executed through the test adapter's `batch()` implementation.
- [ ] The correction commit `0deb4522d8c19f1a4e2cbbe6e8f11882ca6702f2` has CircleCI pending at the last status check. Do not mark the regression suite green until that exact commit reports success.
- [ ] Local Bun execution and hosted D1 verification remain outstanding.


### Expired-lease overlapping delete regression — 2026-11-17

- [x] Added a deterministic SQLite-backed regression in `tests/agent-secret-quarantine-cleanup-lease.test.ts` for both workload and verifier cleanup paths.
- [x] The test holds the first external delete open beyond its 120-second lease, allows a second worker to claim the expired lease and enter a second idempotent delete, then completes the two workers in both possible orders.
- [x] Assertions require exactly one pending-to-recovered transition, exactly one recovery audit event, both callers to distinguish `recovered` from `already_recovered`, and the final lease row to be released. Existing lease tests separately assert stale-token release fencing.
- [ ] New regression commit `8d9d7df40b57e8ea5ecf033017113ab5fe84d6de` is CircleCI-pending at the last status check. This test is authored but not yet executed locally or confirmed by CI.
- [ ] The test simulates overlapping idempotent delete calls; it does not replace adapter-specific timeout/renewal verification or hosted D1 transaction testing.


### Explicit D1 batch success validation for quarantine recording — 2026-11-17

- [x] Added regression coverage for both workload and verifier quarantine-recording batches where the first D1 result reports `success: false` despite nonzero affected-row metadata.
- [x] Hardened both recording services to require exactly three batch results, explicit `success: true` for every statement, and a valid affected-row count of zero or one before accepting the quarantine row and its audit append.
- [ ] The regression and source changes are committed, but the relevant CircleCI result is pending/not yet confirmed. No local Bun run or hosted D1 verification has been performed.


### Conditional recovery-audit insertion under expired-lease overlap — 2026-11-17

- [x] The overlap regression exposed that the recovery audit `INSERT ... SELECT` previously emitted a row even when the preceding conditional quarantine update changed zero rows; it attempted to substitute a NULL actor type. The production audit schema requires a non-NULL actor type, so a stale worker could fail its batch instead of returning `already_recovered`.
- [x] Updated both workload and verifier recovery audit statements to append `WHERE changes()=1`. A recovery event is now inserted only when that same batch's conditional pending-to-recovered update changed exactly one row.
- [x] Strengthened the overlap fixture's audit actor columns to `NOT NULL`, matching the authoritative migration, and retained assertions for one recovery event in both completion orders.
- [x] Hardened both quarantine-recording services to reject any batch containing a result without explicit `success: true` and a valid affected-row count.
- [ ] These latest source/test commits are awaiting CircleCI; no local Bun or hosted D1 execution is claimed.


### Audit-principal input validation — 2026-11-17

- [x] Scheduler, both retry services, and both quarantine-recording services now reject actor IDs that are empty or whitespace-only before database or secret-store operations. This aligns application validation with the audit table's `length(trim(actor_principal_id))>0` constraint.
- [x] Added a regression covering whitespace-only actors across workload/verifier retry and recording paths, plus the scheduled coordinator.
- [ ] These validation changes and regression are committed; CircleCI status remains to be confirmed. No local Bun execution or hosted D1 verification is claimed.


### Audit schema fidelity in cleanup regression fixtures — 2026-11-17

- [x] Both SQLite-backed cleanup fixtures now mirror the production `agent_audit_events` constraints from the control-plane migration: allowed principal types, nonblank actor/event/entity identifiers, valid JSON details, lowercase 64-character SHA-256 payload hashes, unique nonblank idempotency keys, and nonnegative timestamps.
- [ ] The expanded fixture schema is committed but awaits CI execution. Local Bun and hosted D1 remain unverified.

### Revocation must respect quarantine lease contention — 2026-11-17

- [x] Lifecycle review found the workload revocation path fell through to a direct secret-store delete when a pending quarantine retry returned `in_progress`, bypassing the shared cleanup lease.
- [x] The verifier revocation path ignored the retry result and could report `already_inactive` while another worker still held the cleanup lease and the secret remained pending.
- [x] Both revocation paths now fail closed on `in_progress` and on a quarantine row disappearing during the retry handoff. A recovered verifier quarantine no longer triggers an unnecessary second delete.
- [x] Added focused regression coverage in `tests/agent-secret-quarantine-revocation-lease.test.ts`; the fixture models a live lease by returning zero affected rows from the conditional lease claim and asserts no external delete is issued.
- [ ] The regression and source changes are committed, but the latest CircleCI result is pending. No local Bun execution or hosted D1 verification is claimed.

- [x] Follow-up review found the verifier's revoked-credential catch block could record a second quarantine failure after the retry service had already durably recorded the same failed delete. The caller now preserves the retry service's result and does not double-increment attempts or append a duplicate failure audit event.

### Preserve the orphaned verifier reference when quarantine persistence fails — 2026-11-17

- [x] Lifecycle review found verifier provisioning returned a generic error when both external secret deletion and D1 quarantine persistence failed. Unlike workload provisioning, the error omitted the generated credential reference, making manual reconciliation materially harder when no durable quarantine row exists.
- [x] Verifier revocation had the same observability gap in both its initial deletion-failure and already-revoked retry paths. Failure messages now include the exact opaque credential reference; successful quarantine messages also identify it.
- [x] Added regression coverage that forces the quarantine D1 batch to fail after a partial secret-store write and failed delete, then asserts the thrown error contains the reference and that no false durable quarantine row exists. Existing provisioning/revocation assertions now verify reference propagation.
- [ ] These source and test changes are committed; CI has not yet been confirmed successful. No secret material is logged or returned, and no production cleanup was invoked.

### Preserve references when retry-attempt metadata cannot be persisted — 2026-11-17

- [x] Both retry workers previously propagated the raw D1 error if secret deletion failed and the subsequent quarantine-attempt metadata batch also failed. The scheduler/caller could therefore receive no credential reference to reconcile.
- [x] Both workers now distinguish delete failure from metadata-persistence failure, preserve the pending quarantine row, and throw a bounded diagnostic containing the opaque reference in either case. They do not claim the attempt counter/audit was updated when the D1 batch failed.
- [x] Added a regression test for both workload and verifier workers that simulates external deletion failure followed by D1 metadata-batch failure and asserts the reference remains visible in the error.
- [ ] CI is still required; these tests have not been executed locally in Bun.

### Bound the verifier cleanup idempotency key — 2026-11-17

- [x] The verifier revocation retry path appended `:cleanup` to the caller's idempotency key. Since the public input accepts up to 160 characters and the retry helper also caps at 160, a valid maximum-length key became invalid before lease claim or deletion.
- [x] The retry key is now a fixed-length SHA-256-derived value with a verifier-cleanup namespace, preserving deterministic retry identity while remaining within the helper's input bound.
- [x] The active-lease regression test now uses a 160-character key to cover this boundary.
- [ ] CI remains pending; no local Bun run is claimed.

### Lock down monotonic retry-history semantics — 2026-11-17

- [x] Added a SQLite-backed regression test for both workload and verifier quarantine recorders.
- [x] The test retries at a timestamp earlier than the original failure and asserts that `first_failure_epoch_seconds` remains immutable, `last_failure_epoch_seconds` never regresses, `cleanup_attempts` increments once per confirmed failed retry, and one audit event is appended per recorded attempt.
- [ ] This is test coverage only at this point; CI must execute it before the invariant is marked tested.

### Preserve failed references in scheduled cleanup summaries — 2026-11-17

- [x] The scheduled coordinator caught per-candidate retry errors and reduced them to a numeric `failed` count. This discarded the opaque credential reference even though the retry service included it in its diagnostic, leaving operators unable to identify which pending row needs reconciliation from the returned summary.
- [x] The summary now includes a `failedReferences` list containing the secret family and opaque reference for each failed candidate. It does not include secret material or raw provider error text.
- [x] Updated the bounded cross-family scheduler regression to assert that both failed workload and verifier references survive into the summary.
- [ ] Awaiting CI execution; no local Bun run or hosted D1 verification is claimed.

### Preserve the reference after initial verifier revocation quarantine failure — 2026-11-17

- [x] Added a regression covering an active verifier credential whose D1 revocation succeeds, whose secret-store deletion fails, and whose subsequent quarantine persistence batch also fails.
- [x] The initial-revocation error now retains the opaque credential reference so the missing quarantine row can be reconciled manually.
- [ ] CI execution is pending; this regression has not been run locally in Bun.

- [x] The initial verifier revocation's durable-quarantine success diagnostic also includes the opaque reference, keeping both the "persistence failed" and "persistence succeeded" outcomes actionable.

### Require explicit D1 confirmation before deleting revoked credential secrets — 2026-11-17

- [x] Both workload and verifier revocation paths previously trusted the first batch result's affected-row count without checking the D1 `success` flag, the result count, or whether the matching audit insert was confirmed. A malformed/failed result carrying `changes: 1` could therefore allow external secret deletion despite an unconfirmed revocation-and-audit transaction.
- [x] Both paths now require exactly two successful D1 results, safe affected-row counts of 0 or 1, and matching update/audit outcomes before proceeding to secret deletion.
- [x] Added regression tests for both credential families where D1 reports `success: false` alongside `changes: 1`; the tests assert no external delete occurs and the identity remains active.
- [ ] CI execution remains required; local Bun and hosted D1 are unverified.

### Clean pending verifier quarantine after a concurrent revocation wins — 2026-11-17

- [x] Added a regression that lets a competing revoker transition the verifier credential to revoked and create its pending quarantine after this caller's initial active-row read, then makes this caller's conditional revocation batch report zero changes.
- [x] The verifier caller now enters the same quarantine-aware cleanup path as workload revocation when its own conditional update changes zero rows. A pending row is retried under the shared lease; a busy lease fails closed; a recovered row does not trigger another external delete.
- [ ] Regression and source change are committed but not yet executed by Bun or confirmed by CircleCI. Hosted D1 behavior remains unverified.


## 2026-11-17 Addendum — Lease fencing at recovery commit

A lease token now fences the quarantine state transition itself, not only lease release. Both workload and verifier recovery batches condition the `pending → recovered` update on an `EXISTS` check for the exact SHA-256 lease-token digest, matching secret family and credential reference, and an unexpired lease. The recovery audit insert remains conditional on the preceding update changing exactly one row.

If the conditional update changes zero rows, the worker re-reads quarantine state: an already-recovered row returns `already_recovered`; a still-pending row raises an explicit lease-expired/ownership-lost error and does not append a recovery audit event. The worker's `finally` release remains token-fenced, so an expired worker cannot delete a replacement worker's lease.

The overlap regression now verifies that after worker two replaces worker one's expired lease, worker one cannot commit recovery even if its external delete finishes first. Worker two is the only worker allowed to transition the row and append the recovery audit. External deletion may still overlap after expiry; secret-store deletion therefore remains required to be idempotent. No heartbeat/renewal or operation timeout has been introduced, and production scheduling remains disabled pending runtime/D1 verification.

**Verification status:** regression updated; not executed locally in this environment. CircleCI status must be checked against the resulting branch head before treating it as passed.


The expiry predicate uses a recovery timestamp captured after the external delete returns, not the timestamp captured when the lease was claimed. Production revocation and scheduled-cleanup callers no longer pass a stale start timestamp into the retry helper, so a delete that runs beyond the lease duration cannot commit recovery merely because the original claim time was still within the lease. Regression coverage now includes both replacement-token fencing and expiry-before-commit without a replacement claimant, for workload and verifier families.


Lease release is best-effort after the quarantine row and its recovery audit are durably confirmed. If release fails after that point, the retry helper preserves the confirmed `recovered` result and leaves the stale lease for expiry pruning; it does not report a false cleanup failure. If recovery was not confirmed, release errors continue to propagate. Regression coverage exercises this behavior for both secret families.


## 2026-11-17 Addendum — Fence failure metadata writes

Retry workers now pass their raw lease token and a failure-time timestamp into the quarantine metadata recorder. The recorder hashes the token and applies the same lease-family, credential-reference, token-digest, and unexpired-lease predicate to its pending-row UPDATE, conditional INSERT, and quarantine audit INSERT. This keeps the complete retry-metadata batch fenced at commit time. Provisioning/revocation paths that record a first quarantine without holding a retry lease continue to use the unfenced default path.

If an expired worker's secret deletion fails after another worker has replaced its lease, the old worker cannot increment `cleanup_attempts`, move `last_failure_epoch_seconds`, or append a quarantine audit event. The failure remains surfaced with the credential reference so an operator can investigate, while the current lease owner remains responsible for the pending row. Regression coverage exercises both workload and verifier families and confirms that stale failure writes do not mutate retry metadata before the new owner completes recovery.


Lease-expiry comparisons for both recovery and failure-metadata batches now use a timestamp captured immediately before the D1 batch is submitted, after token/payload hashing. This avoids relying on the earlier lease-claim or external-delete completion timestamp after asynchronous hashing work. The persisted recovery/failure timestamps remain deterministic when an explicit test timestamp is supplied; production callers omit that override and use the fresh wall clock.


## 2026-11-17 Addendum — Gate quarantine audit on a confirmed write

The workload and verifier failure-metadata batches now use four ordered statements: update an existing pending row, conditionally insert a missing row, perform a no-op confirmation UPDATE against the exact quarantine identity and (when retrying) the active lease fence, then append the audit event only when `changes()=1` from that confirmation statement. The confirmation UPDATE deliberately matches the same identity/status/lease predicates as the durable write paths. This prevents an audit event from being appended merely because a matching pending row exists when the write itself was not confirmed.

The application also requires exactly one of the update/insert paths, the confirmation UPDATE, and the audit INSERT to report one changed row, with every D1 result explicitly successful. D1 batch transaction semantics remain relied upon for all-or-nothing behavior if any statement fails; this has not yet been verified against the hosted D1 service in this session.


The audit-append rollback invariant is now covered symmetrically: a verifier test and a workload test inject an audit-table trigger failure and assert that neither the quarantine row nor an audit row survives the failed batch. The recorder also rejects blank lease tokens before hashing; production retry callers supply the raw random lease token and the recorder persists only its SHA-256 digest in SQL predicates.


A further regression test covers the expiry-only case where the old worker's delete fails after its lease expires but before any replacement worker claims the row. Both workload and verifier paths must leave the pending row's retry count and last-failure timestamp unchanged and append no quarantine audit event. This complements the replacement-token race test: expiry alone and replacement ownership loss are both rejected.


## External behavior references reviewed

- Cloudflare D1 Database API: `batch()` executes statements sequentially as a SQL transaction and aborts/rolls back the sequence if a statement fails: https://developers.cloudflare.com/d1/worker-api/d1-database/
- SQLite `changes()` semantics: the function reports rows modified by the most recently completed INSERT, UPDATE, or DELETE statement on that database connection: https://www.sqlite.org/c3ref/changes.html

These references support the transaction and statement-order assumptions in the recorder design. They do not replace a hosted-D1 integration test; production D1 behavior remains unverified until such a test runs against the target database.


Lease helper input validation now rejects whitespace-only credential references and release tokens, invalid secret kinds, and oversized release tokens before any D1 access or token hashing. Regression assertions cover the whitespace reference and malformed release inputs.

The claim path applies the same nonblank credential-reference validation as release, preventing whitespace-only keys from reaching D1.

### Evaluate lease expiry against the D1 clock at write execution — 2026-11-17

- [x] Review found a narrow fencing gap: production code captured a wall-clock timestamp immediately before submitting a D1 batch, but network/queue delay could let the lease expire before SQLite evaluated the conditional update. A stale worker could therefore pass the expiry predicate using an earlier timestamp.
- [x] Recovery transitions and all three lease-guarded quarantine-recording statements now use `lease_expires_at_epoch_seconds > COALESCE(?, unixepoch())`. Production callers pass NULL for the clock parameter, so D1 evaluates expiry using the database clock when each statement executes. Deterministic tests may still provide an explicit timestamp override.
- [x] Added a SQLite regression proving the NULL path uses database time while an explicit test override remains deterministic.
- [ ] CircleCI must execute the updated suite; this change has not been run locally with Bun or against hosted D1. Production scheduling remains disabled.

### Anchor lease creation and scheduler eligibility to the D1 clock — 2026-11-17

- [x] Review found that lease expiry was calculated from a timestamp captured before the initial quarantine read. Slow reads or queueing could consume part of the 120-second lease before the secret-store operation began.
- [x] Lease claims now calculate `claimed_at_epoch_seconds` and `lease_expires_at_epoch_seconds` using `unixepoch()` inside the D1 upsert for production calls. The conflict/reclaim predicate also uses D1 time. Explicit timestamps remain available only for deterministic tests.
- [x] Retry services no longer capture a production lease timestamp before their initial database read. They pass through only an explicit test override; normal callers let D1 establish the lease clock.
- [x] Scheduled cleanup pruning and live-lease candidate filtering now use the D1 clock, avoiding dependence on a Worker wall clock that may differ from the database clock.
- [x] Added SQLite coverage for production-clock claims, deterministic timestamp overrides, 120-second lease duration, and scheduled selection with a live lease.
- [ ] Full CircleCI verification and hosted D1 compatibility remain outstanding. Bun has not been run locally; production scheduling remains disabled.
