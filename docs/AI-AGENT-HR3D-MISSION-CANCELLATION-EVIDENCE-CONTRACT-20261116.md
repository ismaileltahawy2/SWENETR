# HR3d — Durable Mission Cancellation Request and Evidence Contract
Date: 2026-11-16
Branch: `fix/commission-reserve-terminal-states`
Status: Initial SQLite persistence schema implemented and CI-tested; request/decision APIs, live quiescence verification, and finalization are not implemented or exposed.

## 1. Problem and scope

The mission state machine in `src/lib/agents/mission-state-machine.ts` requires
`cancellationRequested === true` before a transition to `cancelled`. For a
running mission it additionally requires a valid task summary with no active
tasks. That Boolean is a validation input, not durable evidence.

The current persisted mission/task schema has lifecycle events and immutable
mission intent, but no dedicated cancellation-request record that the task
review resolver can verify. Migration 0210 therefore deliberately rejects
`cancelled` review resolutions. This restriction must remain in force until
the contract below is implemented and tested.

This contract concerns a request to cancel a mission. It does not equate a
mission cancellation request with permission to cancel individual tasks,
terminate a worker lease, undo an external effect, or reverse a completed
transaction.

## 2. Required domain distinctions

1. **Request** — an authenticated principal asks to cancel one exact mission.
   A request is not approval and does not change mission/task state.
2. **Decision** — an independently authorized reviewer approves or rejects
   that exact request. Requester self-approval is prohibited.
3. **Quiescence** — execution is demonstrably stopped: no active task, live
   lease, or dispatch capable of starting new work remains. Unknown provider
   outcomes remain blocked and require reconciliation.
4. **Finalization** — only after approval and quiescence may the mission
   aggregate transition to `cancelled`, with an immutable event linking the
   request, decision, and final task snapshot.

A task-level cancellation, where needed, requires its own state transition and
execution fencing. It must not be inferred from a mission-level request.

## 3. Proposed persisted records

### 3.1 `agent_mission_cancellation_requests`

One immutable request identity per request, with at least:

- `request_id` primary key;
- `mission_id` and `tenant_id`, both exact and immutable;
- requester principal type and authenticated principal ID;
- mission plan/revision identity and plan SHA-256 at request time;
- canonical task-state snapshot SHA-256 at request time;
- non-empty reason code and bounded reason text or structured reason payload;
- created-at epoch seconds, idempotency key, and request schema version.

Do not store bearer credentials, session tokens, lease tokens, or provider
secrets in request payloads. The canonical snapshot contains identifiers and
state facts only; it must not leak private task input or provider payloads.

### 3.2 `agent_mission_cancellation_decisions`

Append-only decision record bound to one request, including:

- decision ID, request ID, mission ID, tenant ID;
- authenticated reviewer principal ID;
- exact reviewer grant/capability reference and policy version;
- decision (`approved` or `rejected`), reason code, decision timestamp;
- request digest and the evidence version/hash reviewed;
- unique idempotency key.

The requestor cannot approve their own request. Reviewer authorization must be
active at persistence time and match tenant, mission resource, operation,
capability, and policy version exactly. Revocation/expiry between page load and
decision persistence must fail closed.

### 3.3 Append-only lifecycle events

Record request-created, approved/rejected, withdrawn (only if policy permits),
quiescence-verified, and finalization events. Events must bind the prior event
or request/decision digest, actor, timestamp, and idempotency key. Updates and
deletes are rejected.

The request and decision records are not mutable status rows. Current status is
derived from append-only records/events or maintained as a guarded projection.

## 4. Invariants and transition gates

- A request is scoped to exactly one mission and tenant; cross-tenant joins fail.
- A request does not itself change mission status or task status.
- At most one effective approved cancellation decision may finalize a mission.
- A decision must reference the exact request digest and current mission
  revision. A changed plan or task graph requires fresh evidence/review.
- Approval is not execution permission while any task can still start or run.
- Finalization requires a fresh, atomic task/lease/dispatch snapshot proving
  quiescence; a previously displayed snapshot is insufficient.
- Any live lease, unexpired issued dispatch, active task, or unknown external
  effect blocks finalization. Do not force-release leases to make the guard pass.
- Completed effects are not rolled back by cancellation. Partial effects remain
  recorded and are surfaced as partial completion/reconciliation, not erased.
- The mission transition to `cancelled` and its lifecycle event must be
  persisted atomically and cite the approved request, decision, and final
  quiescence snapshot.
- Replays with the same idempotency key and identical content are idempotent;
  altered content under the same key conflicts.
- No cancellation path may mutate commerce orders, commissions, Association,
  TAHAWY, wallets, reserves, payouts, settlement, or external providers.

## 5. Failure behavior

Fail closed on missing request, missing decision, self-approval, revoked or
expired grant, tenant/scope mismatch, stale plan revision, stale task snapshot,
active dispatch/lease, active task, unknown effect outcome, digest mismatch,
or duplicate/conflicting finalization.

The mission remains in its current non-terminal state (or
`needs_human_review` where existing policy requires it). Preserve all
evidence and expose the precise blocked reason to authorized reviewers.

## 6. Implementation sequence — not yet authorized

1. Confirm the business/policy meaning of who may request cancellation and who
   may approve it; identify whether any legally required cooling-off or notice
   period exists.
2. Define canonical request/task-snapshot serialization and versioning.
3. Add additive SQLite-tested schema for request, decision, and append-only
   events, including exact tenant/mission binding and immutable-record guards.
4. Add server-side request creation with authenticated principal derivation,
   idempotency, and no state mutation.
5. Add independent decision authorization with active-grant recheck at write.
6. Add an atomic quiescence verifier across tasks, dispatches, leases, and
   reconciliation evidence.
7. Add compare-and-set finalization binding the approved decision and fresh
   quiescence digest to the mission transition/event.
8. Test concurrency, stale snapshots, grant revocation, cross-tenant access,
   dispatch/lease races, unknown effects, and partial completion.
9. Keep cancellation disabled in the HR3 resolver until every preceding gate
   passes and migration 0210 is updated with equivalent database-level guards.

## 7. Implemented persistence slice (repository only)

Migration `0211_agent_mission_cancellation_requests.sql` adds immutable request,
decision, and event records. Request creation is constrained to the exact
persisted mission requester, tenant, and current plan digest. A decision is
constrained to a separate human reviewer grant bound to the exact mission,
tenant, `approve_cancellation` operation, and mission policy version; the
requester cannot approve their own request. Request/decision/event records
reject update and delete. The decision trigger also rejects a request when
task, dispatch, lease, task-event, or execution-attempt evidence shows activity
at or after request creation.

The integration test proves request persistence does not change mission state,
self-approval is rejected, an independent exact-scope reviewer can record a
decision, records remain immutable, and post-request task activity blocks a
decision. This is an initial stale-evidence fence, not a substitute for a
canonical atomic quiescence snapshot across all provider/effect state.

The schema deliberately does not finalize cancellation, cancel tasks, revoke
leases, stop workers, or reverse external effects. The current HR3 resolver
continues to reject `cancelled`.

## 8. Current operational boundary

Migration 0210 continues to reject `cancelled` review records. The current
snapshot resolver remains failure-only. This document does not authorize
production D1 migration, deployment, public API exposure, worker activation,
provider termination, or financial/commerce mutations.
