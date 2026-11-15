# Persistent Agent Task Runtime — Architecture and Implementation Contract

Date: 2026-11-15
Status: design checkpoint; not implemented and not tested

## Purpose

Define the next persistence boundary after the pure mission/task state machines and the P0 identity, credential, authorization and grant primitives. This document is a schema and transaction design, not an execution permission.

## Non-negotiable trust boundaries

- A mission/task request is data, never authority. Only the authenticated owner or a separately authorized internal principal may create privileged missions.
- Workload identity is established by the server-side credential verifier. The browser must never submit a trusted workload identity, lease token, policy decision, approval result, or execution outcome.
- Every claim revalidates workload status, agent lifecycle, capability grant, tenant/resource/operation/policy scope and validity interval against current database state.
- A lease is a concurrency fence, not an authorization grant. Expired or superseded lease holders cannot renew, finish, or record effects.
- An unknown external outcome is not a failure and must not trigger blind replay. It enters reconciliation/human review.
- Effect execution remains disabled until an independently reviewed Effect Gateway exists. The task runtime may persist effect intents and evidence but cannot perform financial or external mutations.
- No migration is applied to Trade or Network production from this design.

## Proposed entities

### agent_missions

Immutable mission intent and plan snapshot:
- mission_id (primary key), mission_type, tenant_id, requester_principal_type/id
- input_schema_version, input_json, input_sha256
- plan_version, plan_json, plan_sha256
- policy_version, status, priority
- created_at_epoch_seconds, updated_at_epoch_seconds, deadline_epoch_seconds
- idempotency_key (unique)

Input and plan snapshots are append-only. Replanning creates a new plan revision row; it never overwrites the original mission request.

### agent_mission_revisions

Append-only plan revisions:
- revision_id, mission_id, revision_number, plan_json, plan_sha256
- author_principal_type/id, reason_code, created_at_epoch_seconds
- unique(mission_id, revision_number)

### agent_tasks

One row per bounded unit of work:
- task_id, mission_id, optional parent_task_id, task_key
- assigned_agent_id, required_capability_id, tenant_id
- resource_type, resource_id, operation, policy_version
- input_json/input_sha256, output_schema_version
- status, attempt_number, max_attempts
- not_before_epoch_seconds, deadline_epoch_seconds
- current_dispatch_id, current_lease_id
- created_at_epoch_seconds, updated_at_epoch_seconds
- idempotency_key (unique)

A task's authority scope is immutable. Changing scope requires a new task, fresh authorization and a new audit trail.

### agent_task_dispatches

Append-only dispatch attempts:
- dispatch_id, task_id, workload_id, grant_id, policy_decision_id
- dispatch_sequence, status (issued/claimed/expired/revoked)
- issued_at_epoch_seconds, expires_at_epoch_seconds
- idempotency_key (unique)

A dispatch is bound to one workload identity and one exact authorization decision. A retry creates a new dispatch row; it does not mutate the old dispatch identity.

### agent_task_leases

Lease history and fencing:
- lease_id, task_id, dispatch_id, workload_id
- lease_generation (monotonically increasing per task)
- lease_token_sha256 (never store raw token)
- acquired_at_epoch_seconds, heartbeat_at_epoch_seconds, expires_at_epoch_seconds
- released_at_epoch_seconds, terminal_reason
- unique(task_id, lease_generation)

Only the hash is persisted. The raw random lease token is returned once to the authenticated workload and never written to audit or application logs. Every heartbeat and completion must match lease_id, generation, token hash, dispatch_id and workload_id.

### agent_task_events

Append-only transition history:
- event_id, task_id, from_status, to_status, reason_code
- actor_principal_type/id, evidence_sha256, details_json
- idempotency_key (unique), created_at_epoch_seconds

Task state and event insert must commit in one D1 batch. Audit records must not contain bearer tokens, lease tokens, raw secrets or sensitive task payloads.

### agent_effect_intents (future, disabled)

An immutable record of a proposed external effect:
- effect_id, task_id, effect_type, target_reference
- payload_sha256, policy_version, approval_id
- idempotency_key (unique), status (proposed/approved/executing/committed/unknown/reconciled/rejected)
- created_at_epoch_seconds, updated_at_epoch_seconds

No effect adapter is introduced in this phase. Financial, wallet, commission, referral, association and production database writes remain explicitly excluded.

## Transactional operation contracts

### Dispatch creation

1. Load task and immutable scope.
2. Re-evaluate current authorization and approval against current identity/grant/capability state.
3. Insert one dispatch bound to the exact workload, grant and policy decision.
4. Move task to dispatched and append task event in the same D1 batch.
5. If any conditional update changes zero rows, the batch must not create a success event.

### Atomic claim

The claim operation must be one serialized D1 transaction/batch with conditional SQL:
- dispatch is still issued and unexpired;
- task is still dispatched and references this dispatch;
- authenticated workload matches dispatch workload;
- current agent/workload/grant/capability remain active and in scope;
- no live lease exists;
- lease generation increments exactly once;
- task moves to claimed and claim event is appended.

Concurrent claims must result in exactly one winner. A losing claim returns conflict without receiving a lease token.

### Heartbeat

A heartbeat may extend a lease only when the presented token hash, lease generation, dispatch and workload all match, the lease has not expired, and the task remains claimed/running. Extension is capped by task deadline and dispatch deadline. A stale lease holder cannot revive an expired lease.

### Start and completion

- Transition to running requires a successful persisted execution-start event and a current lease.
- Success requires output schema validation, output hash persistence and current lease fencing.
- Failure requires bounded sanitized error evidence and current lease fencing.
- A stale lease cannot write success/failure after a newer lease generation exists.
- An unknown result moves to needs_human_review and blocks automatic retry.

### Expiry and recovery

- An unclaimed expired dispatch may be marked expired and a new dispatch considered only after policy revalidation.
- An expired claimed lease must not automatically replay the task if an effect may have occurred.
- If effect state is absent or uncertain, transition to human review/reconciliation.
- Retry budgets are finite and immutable per task attempt policy; no infinite retry loop.

### Idempotency

Each externally callable operation requires a caller-supplied idempotency key scoped to principal and operation. Store a canonical request hash with the key. Reuse with the same hash returns the original result; reuse with a different hash is rejected. A unique key alone is insufficient if the system cannot detect payload mismatch.

## Required tests before runtime activation

- concurrent claim race: exactly one lease winner;
- wrong workload, dispatch, token hash or lease generation rejected;
- expired lease cannot heartbeat or complete;
- stale lease cannot overwrite a newer attempt;
- task and event writes are atomic;
- idempotency replay returns the same outcome; key reuse with different payload is rejected;
- authorization is re-evaluated at dispatch and claim;
- capability/agent/workload revocation invalidates pending dispatches and leases;
- unknown outcome cannot transition to automatic retry;
- mission terminal status requires exact child-task aggregation;
- sensitive token and payload fields never appear in audit output;
- no effect adapter can be called from task runtime.

## Implementation order

1. Add migration 0186 for missions, revisions, tasks, dispatches, leases and append-only events only.
2. Add SQLite-backed schema/trigger tests with synthetic users and workloads.
3. Add server-only task repository with conditional transitions and atomic event writes.
4. Add dispatch issuance after authorization recheck.
5. Add workload claim/heartbeat with token-hash fencing.
6. Add output validation, terminal aggregation and recovery review.
7. Perform independent security review before considering any Effect Gateway.

## Explicit exclusions

No production migration, production D1 access, live queue, scheduled worker, public endpoint, external side effect, credential delivery, wallet/commission/referral operation, or deployment is authorized by this document.
