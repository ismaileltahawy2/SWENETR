# HR1 Task-Level Reconciliation Evidence Contract
**Date:** 2026-11-16  
**Status:** Design contract only. No schema migration, provider adapter, resolution route, retry or production authority is created here.

## 1. Decision

Task review must consume one canonical task-level evidence snapshot, not a caller-supplied boolean or a single effect-verification record.

The snapshot is an immutable aggregation over:
- the exact task and parent mission;
- every effect intent belonging to the task;
- every execution attempt belonging to each effect;
- every verification record belonging to each attempt;
- all dispatch and lease history relevant to those attempts;
- the current task, mission, workload, capability, policy and approval state.

The snapshot is a statement about what the persisted system and authoritative provider sources establish at one observation version. It is not a command to mutate task state.

## 2. Identity and binding

The canonical case must bind these exact values:
- task ID, mission ID, tenant ID and immutable task-input hash;
- task status and task update/version evidence;
- task capability ID, resource type/ID, operation and policy version;
- every effect ID, effect digest, payload digest, effect idempotency key and target scope;
- every execution attempt ID, attempt idempotency key, lease ID, lease generation, workload ID and execution start timestamp;
- every verification ID, verifier identity/version, source system, external reference, verdict, observation time and evidence digest;
- dispatch IDs and lease release/expiry evidence;
- the snapshot creation time, canonical serialization version, evidence count and aggregate digest.

No caller-supplied task/tenant/effect identity may override database-resolved identity. Every child record must join to the exact parent task and mission; cross-tenant or orphaned rows invalidate the snapshot.

## 3. Per-effect assessment

Assess each effect independently before computing the task-level result.

| Assessment | Minimum conditions | Task-level consequence |
|---|---|---|
| `not_started_fenced` | Effect never crossed into `executing`; no execution-attempt row exists; effect is terminally rejected or otherwise irreversibly invalidated; no valid dispatch/lease can still start it | Counts as no effect for this effect |
| `confirmed_not_applied` | Exact attempt/effect/payload digests match; independent trusted verifier says not applied; provider readback semantics prove the lookup is authoritative for the idempotency key/external reference; no partial effect; all attempts are fenced | Counts as no effect for this effect |
| `confirmed_applied` | Independent trusted verifier confirms exact committed external reference and exact effect/payload digests; persisted commit record matches; expected postcondition is verified | Counts as applied for this effect |
| `partial_or_conflicting` | Provider reports partial completion, multiple conflicting records, mismatched target/digest, or one of several sub-effects is applied while another is not | Task remains quarantined; domain-specific compensation or repair case required |
| `unknown` | Any missing, stale, inconclusive, contradictory, unavailable, untrusted or unbound evidence; attempt remains started; lease/worker can still commit; verifier grant revoked; provider consistency window not elapsed | Task remains quarantined |

A bare HTTP success, missing search result, model output, agent claim, screenshot, or caller-supplied boolean is not authoritative evidence.

## 4. Task-level aggregate classification

The aggregate is derived, never supplied by the reviewer.

- `no_effect_proven`: every effect is `not_started_fenced` or `confirmed_not_applied`, and the task has no unresolved execution authority or provider consistency window.
- `all_effects_applied`: every required effect is `confirmed_applied` and the exact expected task postconditions are independently verified.
- `partial_effects`: at least one effect is applied and at least one is not applied, unknown or incomplete.
- `outcome_unknown`: no effect is confirmed applied, but one or more effects remain unknown.
- `integrity_error`: provenance, hashes, relationships, immutable history or snapshot serialization fail validation.
- `no_effects_prepared`: no effect intent exists and the task never crossed an external-effect boundary; this still requires task execution/lease fencing before terminal cancellation/failure.

Precedence: `integrity_error` > `partial_effects` > `outcome_unknown` > `all_effects_applied` > `no_effect_proven` / `no_effects_prepared`. A later positive effect record must not erase earlier conflicting evidence; the full event history remains part of the snapshot.

## 5. Provider evidence rules

Each verifier adapter must publish and version:
- supported effect types and exact lookup key;
- idempotency-key uniqueness and retention guarantees;
- consistency model and maximum visibility delay;
- whether lookup covers pending, committed, rejected, reversed and partially applied states;
- external-reference binding and exact target/resource mapping;
- partial-effect and duplicate-detection semantics;
- read-only operation guarantee;
- verifier implementation digest and independent trust domain;
- timeout, rate-limit, unavailable and malformed-response behavior.

A `confirmed_not_applied` verdict is valid only after the provider's documented consistency horizon has elapsed or the provider supplies an authoritative negative lookup. A timeout or eventual-consistency gap is `unknown`, never negative proof.

## 6. Snapshot persistence and invalidation

Proposed immutable records:

**Reconciliation case**
- case ID, task ID, mission ID, tenant ID;
- case status, created/updated timestamps, opener principal, reason code;
- current evidence version and evidence snapshot hash;
- resolution outcome (nullable until independently decided).

**Evidence snapshot**
- snapshot ID, case ID, monotonically increasing version;
- canonical schema version and canonical JSON digest;
- task/mission snapshot digest;
- effect count, attempt count, verification count;
- aggregate classification;
- per-effect assessment references and evidence digests;
- source observation window and maximum provider staleness;
- created timestamp and server actor.

**Case events**
- append-only opened, evidence-refreshed, ready-for-review, blocked and resolved events;
- actor, reason, exact prior/new status, snapshot hash and idempotency key.

Any new attempt, effect, verification, approval revocation, grant revocation, lease/dispatch change, task/mission version change or policy change invalidates the ready-for-review snapshot. The next reviewer decision must bind to the latest snapshot version and hash. Historical snapshots remain immutable.

Database guards must reject update/delete of snapshots and events, reject non-monotonic versions, and require each snapshot to reference a quarantined task within the same tenant. No reviewer can write an aggregate classification.

## 7. Reviewer decision eligibility

The existing independent reviewer requirement remains mandatory. A decision must bind:
- case ID, task ID, tenant ID;
- exact evidence snapshot ID, version and digest;
- permitted decision and reason code;
- authenticated reviewer ID derived from the live session;
- exact active reviewer grant ID and full scope;
- unique idempotency key and server timestamp.

Recheck all identities, snapshot hash/version, grant status/expiry, requester separation, task state, effect/attempt history and lease fencing immediately before commit. A race returns conflict and requires a fresh snapshot. The mission requester must never resolve their own task.

## 8. Current terminal resolution policy

Until HR2–HR5 are implemented and tested:
- `failed` and `cancelled` remain the only task-review resolutions currently represented by the existing service.
- The evidence verifier callback must remain server-only and must never be derived from request JSON.
- A task with `outcome_unknown`, `partial_effects` or `integrity_error` remains in `needs_human_review`.
- `all_effects_applied` must not be converted into generic task success by a human-review resolution endpoint; the existing verified effect and task postcondition workflows must reconcile it.
- `no_effect_proven` is necessary but not sufficient for any future resume. Resume would require a new attempt, fresh capability/policy/approval checks, a new dispatch/lease, and explicit separately authorized workflow.
- No generic rollback, compensation, retry, redispatch or financial ledger mutation is permitted.

## 9. Acceptance tests required before schema/API work is considered complete

1. Zero effects and no execution start, with expired/released lease.
2. Prepared or approval-pending effect invalidated before execution.
3. Authorized effect whose lease/dispatch is still capable of execution.
4. Started attempt with no provider readback.
5. Expired execution attempt with inconclusive readback.
6. Exact confirmed-not-applied evidence after provider consistency horizon.
7. Confirmed-applied evidence with exact external reference and payload digest.
8. Multiple effects all applied.
9. Multiple effects all not applied.
10. One applied and one not applied (partial).
11. Duplicate external records, wrong target, wrong digest and wrong idempotency key.
12. Provider timeout, stale response, eventual-consistency gap and malformed response.
13. Verifier revocation or verifier version change after observation.
14. Evidence snapshot mutation or new attempt between display and reviewer decision.
15. Cross-tenant references, missing child rows, orphaned attempt and corrupted hash.
16. Self-review denial, revoked/expired/mismatched reviewer grant, concurrent reviewers and idempotent replay.
17. Task and mission aggregate state remains accurate when aggregate synchronization is pending.
18. No generic path mutates commerce, commission, reserve, wallet, payout or settlement data.

## 10. Implementation order

- **HR2a:** write disposable SQLite migration tests for the proposed immutable case/snapshot/event schema before creating a migration.
- **HR2b:** add repository query that builds a canonical snapshot from current task/effect/attempt/evidence tables, without writes or external calls.
- **HR2c:** add snapshot integrity and invalidation checks, including all-effect aggregation and lease/dispatch fencing.
- **HR3:** replace the boolean callback boundary with the server-owned snapshot verifier.
- **HR4:** expose no decision UI until the above tests and exact-head CI pass.

**Status:** HR1 contract documented. No schema, runtime, route, adapter or production behavior has changed as a result of this document.
