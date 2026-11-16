# SWENETR Agent Human-Review Reconciliation Design
**Date:** 2026-11-16  
**Status:** Additive design proposal. No runtime implementation or production authority is granted by this document.

## 1. Purpose and scope

Define the safe completion path for tasks quarantined in `needs_human_review`. The existing reviewer inbox is a bounded, metadata-only read model. This design does not convert that inbox into an execution surface and does not authorize reviewers to resume, retry, cancel, fail, or execute a task directly.

The missing capability is a trusted reconciliation service that establishes what happened at the external-effect boundary before any terminal task decision or controlled resumption is permitted.

## 2. Non-negotiable invariants

1. A human decision is an authorization input, not evidence that an external effect did or did not occur.
2. No reviewer UI or API may update task, dispatch, lease, effect, order, commission, wallet, payout, or settlement state directly.
3. The reconciliation service is server-only and derives the acting reviewer from the authenticated session; caller-supplied reviewer IDs, principal types, timestamps, lease tokens, or evidence classifications are never trusted.
4. A task remains quarantined while any effect outcome is unknown, evidence is stale/contradictory, an execution lease may still be live, or an external adapter cannot provide authoritative readback.
5. Reconciliation is read-before-retry. An ambiguous acknowledgement must never trigger blind replay.
6. Every review decision, evidence lookup, reconciliation attempt, state transition, and refusal is attributable and append-only.
7. The reviewer must be distinct from the mission requester and must hold a live grant for the exact tenant, capability, resource, operation and policy version.
8. A reviewer grant cannot broaden the original task, mission, workload, or effect authority.
9. A completed or committed external effect is not rolled back by changing a task status. Compensation is a separate domain-specific operation with its own authority and evidence.
10. This design does not enable production routes, cron triggers, external adapters, financial writes, or public release.

## 3. Separate the review surfaces

### 3.1 Task quarantine inbox

The current task-review inbox remains read-only and metadata-only. It may show task key, agent, capability, resource scope, operation, policy version, age and last update. It must not return task input, result-vault content, effect payloads, lease tokens, credential references or provider data.

### 3.2 External-effect approval queue

The existing effect approval queue remains a separate surface. Approving an effect proposal authorizes a specific prepared effect subject to live execution checks; it does not resolve a quarantined task and does not prove that a previous attempt had no effect.

### 3.3 Reconciliation case

A reconciliation case is a separate, versioned record that links the quarantined task to its effect attempts and evidence references. It is not itself an approval and cannot change source-domain facts.

## 4. Canonical reconciliation case

Required design fields:

- `case_id`, `task_id`, `mission_id`, `tenant_id`
- `task_version`, `effect_id` (nullable only when no effect was ever prepared), `execution_id` and `attempt` (where applicable)
- `resource_type`, `resource_id`, `operation`, `policy_version`
- `case_status`: `open`, `evidence_pending`, `ready_for_review`, `resolved`, `blocked`
- `evidence_snapshot_hash`, `evidence_version`, `opened_at`, `updated_at`
- `opened_reason`, `resolution_code`, `resolution_event_id`
- `idempotency_key` and immutable actor/audit references

Sensitive provider payloads and personal data remain in separately scoped evidence storage. The case record should retain references, hashes, source identity, observation time and verification result rather than duplicating sensitive payloads.

## 5. Evidence acquisition and trust levels

The reconciliation service classifies evidence; the reviewer does not choose the classification.

| Evidence class | Required proof | Permitted interpretation |
|---|---|---|
| `no_effect_proven` | Authoritative domain/provider readback proves the exact idempotency key or external reference has no committed effect, and no in-flight attempt can still commit | May be considered for controlled retry/resume after fresh policy and approval checks |
| `effect_committed` | Authoritative readback identifies the committed effect and matches target, payload hash and expected postcondition | Reconcile task/read model to the actual committed result; never replay |
| `effect_rejected` | Authoritative source confirms rejection and proves no partial/secondary effect | May close as failed/rejected under the task's terminal-state policy |
| `effect_invalidated_before_execution` | Persisted execution evidence proves no execution attempt crossed the commit boundary and all relevant leases/attempts are fenced | May be considered for cancellation or a newly authorized attempt |
| `outcome_unknown` | Missing, unavailable, contradictory, stale or non-authoritative readback; uncertain acknowledgement; or possible partial effect | Remain quarantined; no retry, resume, cancellation-as-success, or terminal success |
| `evidence_integrity_error` | Hash mismatch, broken provenance, malformed record, or version mismatch | Block resolution and escalate for independent investigation |

Evidence must bind to the exact task/effect/attempt identity, tenant, resource, operation, policy version and payload digest. A generic HTTP success response, model-generated summary, agent assertion, screenshot without authoritative source, or reviewer statement is insufficient proof.

## 6. Resolution state machine

`needs_human_review` is a quarantine state, not a generic pending state.

Permitted outcomes after trusted reconciliation:

- `succeeded`: only when authoritative readback proves the expected domain postcondition and the committed effect is linked to the exact task/effect attempt.
- `failed`: only when the authoritative domain outcome is terminally rejected/failed and evidence proves no unresolved partial effect remains.
- `cancelled`: only when no external effect committed, no attempt remains capable of committing, and cancellation is permitted by the parent mission and domain policy.
- `ready` (or the existing explicitly supported resumable predecessor): only when no effect occurred, all attempts are fenced, the task input/version remains valid, parent authority is live, and a separately authorized resume decision exists. A new execution attempt must receive a new lease and preserve prior attempts.
- `needs_human_review`: remains unchanged for `outcome_unknown`, integrity errors, conflicting evidence, missing authority, expired reviewer grant, or unavailable source readback.

Do not introduce new terminal statuses or transitions until the current migration state machine and all callers have been inventoried. Any new transition must be a guarded compare-and-set with an append-only event and explicit allowed predecessor.

## 7. Required server-side workflow

1. Authenticate reviewer from the current server session.
2. Load the exact task and mission from the database; reject tenant/resource mismatches.
3. Verify reviewer grant is active now and matches the exact reviewer, tenant, capability, resource type, resource ID, operation and policy version.
4. Reject self-review and any case where the reviewer is the mission requester or the initiating actor where policy requires separation.
5. Load all dispatches, leases, execution attempts, effect intents, approvals, invalidations and prior reconciliation cases for the task.
6. Fence stale workers and prove that no active lease/attempt can still commit. If this cannot be proven, stop.
7. Query the authoritative domain adapter using the stable idempotency key and/or external reference. The adapter must be read-only during reconciliation.
8. Verify exact target, payload hash, tenant/resource scope, operation and expected postcondition; classify evidence server-side.
9. Persist an immutable reconciliation snapshot and its source references/hashes before presenting a decision.
10. Present only the minimum evidence required for the reviewer decision; keep secrets and unnecessary personal data hidden.
11. Require a separate, explicit reviewer decision against the exact evidence version/hash. Any evidence change invalidates the pending decision.
12. Revalidate reviewer grant, task/mission version, policy version, lease/attempt fencing and evidence hash at commit time.
13. Apply only the permitted task/mission transition through the existing domain-owned transition service; append review and reconciliation events atomically where supported.
14. Return the actual persisted outcome. If aggregate mission synchronization is pending, report that separately and do not misstate task outcome.
15. On any race, changed evidence, stale authority or uncertain transaction result, perform authoritative readback and return conflict/unknown rather than retrying the mutation blindly.

## 8. Reviewer decision contract

A resolution decision must include:

- exact `case_id`, `task_id`, `evidence_version` and `evidence_snapshot_hash`
- decision: `confirm_success`, `confirm_failure`, `cancel_no_effect`, `request_authorized_resume`, or `keep_quarantined`
- reason code and bounded reviewer rationale
- server-derived reviewer identity and live grant reference
- idempotency key and server timestamp

The decision is rejected if the evidence snapshot changed, the case is not `ready_for_review`, the reviewer grant expired/revoked, the reviewer is not independent, or any execution/effect state changed since evidence acquisition.

A `request_authorized_resume` is not a direct redispatch. It is a request for a new, bounded task attempt after the no-effect proof and all current policy/parent-authority checks pass.

## 9. Adapter contract

A reconciliation adapter must be read-only and declare:

- provider/domain and adapter version
- supported effect types and authoritative lookup keys
- exact idempotency/external-reference lookup semantics
- consistency guarantees and maximum readback staleness
- partial-effect detection behavior
- tenant/resource/operation binding
- output schema and evidence provenance
- timeout, rate-limit and unavailable-source behavior

If the provider cannot authoritatively establish whether an effect occurred, the adapter must return `outcome_unknown`; it must not infer no effect from a missing record unless the provider's documented consistency model makes that conclusion safe.

## 10. Test and acceptance matrix

Before any resolution endpoint is exposed, add disposable-database tests for:

- reviewer authentication, exact grant scope, expiry and revocation
- self-review and cross-tenant denial
- task/effect/attempt/payload hash mismatch
- live lease, stale worker and concurrent commit fencing
- no-effect proof, committed effect, rejected effect and partial effect
- missing provider, stale readback, contradictory readback and provider timeout
- evidence mutation between display and decision
- duplicate decision and altered payload under the same idempotency key
- task terminal-state immutability and mission aggregate reconciliation
- cancellation and resume parent-authority checks
- no direct commerce/commission/wallet/payout/settlement mutation
- audit event atomicity and append-only enforcement

CI must run against the exact commit containing implementation and tests. Local Bun results, production D1 migration, deployment and live-provider behavior must each be reported separately.

## 11. Explicitly out of scope

- Automatic retry or redispatch of quarantined tasks.
- Generic rollback of committed external effects.
- Reviewer-selected evidence classifications or caller-supplied clocks.
- Direct reviewer edits to task/effect/ledger rows.
- Agent self-approval, requester self-review or owner authority inferred from UI.
- Production provider credentials, live adapter execution, cron activation or public release.
- Any autonomous change to SWENETR's commission, referral, Association, TAHAWY, reserve, wallet or settlement policy.

## 12. Ordered next work

**HR0 — Source inventory:** map current task terminal-state transitions, lease release/fencing semantics, effect-attempt history, invalidation events and mission aggregate sync at the exact working-branch head.

**HR1 — Evidence adapter contract:** define one read-only adapter for a non-financial, disposable test domain first. Prove authoritative lookup semantics before integrating commerce or provider systems.

**HR2 — Reconciliation persistence:** add versioned case/evidence snapshot records with append-only events and database guards. No resolution route yet.

**HR3 — Resolution service:** implement server-derived reviewer authority, evidence-version compare-and-set, lease fencing and allowed terminal transitions.

**HR4 — UI decision flow:** retain the existing read-only inbox; add a separate detail/decision surface only after HR0–HR3 pass. The UI cannot bypass the server service.

**HR5 — Verification:** run targeted SQLite/D1 tests and exact-head CI; document local Bun, production D1 and deployment status independently.

**Current status:** design proposal only. No reconciliation case schema, adapter, resolution endpoint, route control, production migration or external effect has been implemented by this document.
