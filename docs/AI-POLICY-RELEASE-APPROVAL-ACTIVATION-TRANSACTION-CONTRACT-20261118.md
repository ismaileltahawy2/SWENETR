# AI Policy Release — Approval, Activation and Pointer Transaction Contract

**Date:** 2026-11-18  
**Status:** Proposed transaction contract; no DDL, SQL, adapter or runtime implementation.  
**Scope:** Global policy-release registry only; does not decide revocation effects on already-created tasks.

## 1. Authority separation

Four distinct facts must never be conflated:

1. **Content integrity:** the canonical manifest bytes recompute to the declared digest.
2. **Owner decision:** an authenticated actor with the explicitly configured policy-approval authority approves or rejects the exact `(policyReleaseId, manifestDigest, schemaVersion)` tuple.
3. **Activation:** an authorized activation command makes an approved, non-rejected, non-revoked release the current selection for new task creation.
4. **Task authorization:** a persisted task is authorized against its own immutable release pair, not whichever release is current later.

A valid digest is not approval. A creator identity is not approval. A current pointer is not approval evidence. An approval event does not itself activate a release.

## 2. Proposed release lifecycle

Lifecycle is derived from immutable release content plus append-only approval and lifecycle events; do not maintain a mutable status field on the release row.

| Derived state | Required evidence | Permitted next action |
|---|---|---|
| `candidate` | Immutable release row; no owner decision | Approve or reject |
| `approved` | One valid owner approval for the exact release pair; no rejection/revocation | Activate |
| `rejected` | Owner rejection event for exact release pair | Terminal; create a new release ID for changed or reconsidered content |
| `active` | Approved release plus successful activation event and current-pointer match | Deactivate or revoke |
| `inactive` | Previously activated release with deactivation event; no revocation | Reactivate only through a fresh guarded activation transaction |
| `revoked` | Irreversible revocation event | Terminal for new task selection; historical evidence retained |

Rules:
- One immutable release ID maps to one digest; one digest maps to one release ID under the current uniqueness proposal.
- At most one owner decision (approve or reject) is accepted for a release identity. A rejected release cannot later be approved; use a new release ID.
- Revocation is irreversible for that release identity. A replacement requires a new release ID and a fresh approval.
- Deactivation is not revocation. It removes the release from new task selection but does not invalidate the approval.
- Approval, activation, deactivation and revocation events are append-only and each binds the exact ID+digest pair.
- Do not infer lifecycle state from timestamps alone; use event identity and committed transaction order.

## 3. Approval command contract

Input is server-authenticated and contains the exact release ID, digest, schema version, decision, reason/reference and expected approval authority context. The browser cannot submit an arbitrary approver ID or claim owner authority.

Within one transaction:

1. Read the immutable release row by exact ID and verify its digest and schema version.
2. Verify the caller's authenticated principal against the server-side policy-approval authority.
3. Verify there is no prior approval/rejection decision and no revocation event.
4. Insert one append-only approval evidence row and its corresponding lifecycle event.
5. Enforce a unique decision constraint per release ID; a race between approve and reject must have exactly one winner.
6. Read back the committed evidence by its stable ID and exact release pair before reporting success.

Duplicate command retry must return the already committed decision only when every bound field and evidence digest matches exactly. A conflicting retry fails closed; it must not append a second decision.

## 4. Activation transaction contract

Activation is a separate owner-authorized command. It accepts the target release pair, an expected current-pointer version, and an explicit activation reason.

Within one atomic transaction/batch:

1. Read the target immutable release by exact ID and verify digest/schema.
2. Require exactly one valid owner approval for the exact pair.
3. Reject any rejection or revocation event for that release.
4. Verify the caller's activation authority independently from the release creator and approval evidence.
5. Compare the current pointer version with the caller's expected version. A stale version returns a conflict and does not write an event.
6. Append the activation event and update the singleton current pointer to the exact ID+digest pair while incrementing pointer version.
7. Read back the pointer and event from committed storage; success is reported only if both match.

The pointer update and activation event must commit or roll back together. Two concurrent activations using the same expected version cannot both succeed. A lost acknowledgement is resolved by reading the command's stable idempotency key/event ID and exact pointer state; never blindly repeat an update.

Reactivating an inactive, still-approved release is a new activation event and a new pointer version. It is not an update to the historical activation event.

## 5. Deactivation and revocation

Deactivation appends an event and clears or replaces the current pointer through a compare-and-swap transaction. It does not alter the immutable release or approval row.

Revocation appends an irreversible event and atomically prevents the revoked release from remaining selectable as current. If it is current, the same transaction must clear the pointer or replace it with another already-approved release; it must never silently select an arbitrary fallback.

**Owner decision remains open:** the effect of revocation on tasks already created, pending approvals, approved-but-unconsumed approvals, consumed approvals and in-flight read/prepare tasks. This contract intentionally specifies only that a revoked release cannot be selected for new tasks. No task authorization behavior may be implemented until the owner decides the remaining cases.

## 6. Task-creation race and read consistency

The task factory reads one current-pointer snapshot containing `(releaseId, digest, pointerVersion)`. Because release content is immutable, a subsequent exact-ID resolver read can safely retrieve that same content even if the pointer changes immediately afterward.

The pointer snapshot is the selection authorization for that in-flight creation attempt. A later activation or deactivation that changes the pointer does not rewrite the selected pair or invalidate an already-started creation attempt. This avoids nondeterministic retries caused solely by a concurrent pointer switch. Revocation is different: it is an explicit integrity/safety stop and must block task persistence if committed before the task-ledger transaction.

Consequences:
- Pointer change after snapshot does not rewrite the selected pair; the task pins the exact pair from the snapshot.
- Deactivation or activation affects pointer snapshots taken after its transaction commits; it does not invalidate a prior in-flight snapshot.
- If the pinned release is revoked before task persistence, reject creation atomically.
- If the pinned release is rejected or lacks its required approval evidence, reject creation.
- A later pointer change after task persistence does not change the task's pair.
- Authorization of a persisted task resolves its pinned pair and does not read the current pointer.

The task-ledger transaction must atomically recheck immutable release existence, exact digest, approval evidence and absence of a revocation event. It does not recheck that the release is still the current pointer. This is a proposed new-task creation rule only, not a decision about already-created tasks. It requires atomic enforcement in the task-ledger SQL transaction, not a best-effort application precheck.

## 7. Required idempotency and race tests

1. Approve and reject race for one release: exactly one decision commits.
2. Duplicate approval retry with identical evidence: one logical decision and deterministic readback.
3. Conflicting approval retry: rejected without modifying prior evidence.
4. Activation without approval, with rejection, or with revocation: no pointer/event mutation.
5. Two activation commands with the same pointer version: one succeeds, one conflicts.
6. Activation event insert failure: pointer remains unchanged.
7. Pointer update failure: activation event is rolled back.
8. Lost acknowledgement after commit: exact event/pointer readback resolves outcome without duplicate activation.
9. Deactivation and activation races: pointer version serializes the winner.
10. Revocation of current release: pointer cannot remain on revoked identity.
11. Task factory reads pointer A, pointer switches to B before resolver read: task still pins A from its immutable snapshot, provided A remains approved and is not revoked.
12. Release A is revoked before task-ledger commit: task insert fails atomically.
13. Release B becomes current after task A is persisted: task A authorization still resolves A and never reads pointer.
14. Direct SQL attempts to forge approval, activation or current pointer without required event/authority evidence are rejected by constraints/triggers.

## 8. D1 adapter and schema proof gates

Before migration proposal, validate the exact transaction semantics on isolated SQLite/D1-compatible fixtures:
- transaction/batch atomicity across event insert and pointer CAS;
- affected-row/result metadata semantics for compare-and-swap;
- trigger execution and ordering;
- uniqueness constraints and append-only update/delete guards;
- stable command idempotency keys and exact lost-ack readback;
- bounded duplicate detection in immutable release reads;
- foreign-key behavior and migration replay from the current branch schema.

Do not assume D1 `batch()` semantics, trigger order or affected-row interpretation from API names. Prove them with focused adapter-level tests and a clean/upgrade migration replay before production DDL.

## 9. Explicit non-goals

No production approval, release activation, deactivation, revocation, task factory change, authorization change, task persistence, DDL, migration, D1 access, dispatch, commerce/financial mutation, merge or deployment is included.