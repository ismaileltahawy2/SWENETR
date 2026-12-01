# AI Policy Release Registry — Persistence and Approval Boundary Design

**Date:** 2026-11-18  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Status:** Logical persistence design only; no DDL, migration, D1 access or release activation.  
**Depends on:** immutable policy release resolver contract, V2 task envelope design, V2 task-ledger compatibility design.

## 1. Design objective

Persist immutable policy content, approval evidence and the current release pointer as separate concerns. A content digest proves byte integrity; it does not prove owner approval. A current pointer selects a release for new tasks; it must not rewrite or reinterpret a task that already carries an exact release ID+digest pair.

The registry is global to the SWENETR platform policy domain, not tenant-owned. Tenant scope remains part of each task/resource authorization decision and is not encoded as a mutable policy-release attribute.

## 2. Logical records

### 2.1 `ai_policy_releases` — append-only content registry

One row per immutable release identity.

Required logical fields:
- `policy_release_id` — canonical lower-kebab ID; unique.
- `schema_version` — supported manifest schema integer.
- `manifest_digest` — lowercase `sha256:` plus 64 hex; unique.
- `canonical_manifest_json` — exact canonical UTF-8 JSON text.
- `created_at` — immutable timestamp.
- `created_by` — authenticated owner/system actor reference.
- `source_ref` — optional source commit/blob reference for audit provenance.

Constraints:
- Primary/unique identity must prevent one release ID from ever mapping to two different digests.
- Canonical JSON is immutable after insert.
- Digest is recomputed by trusted application code before insert and independently verified on read.
- Unknown schema versions and duplicate capability IDs are rejected before persistence.
- No `is_current`, `is_active`, mutable approval status or mutable description field belongs in this immutable row.

### 2.2 `ai_policy_release_approvals` — append-only owner approval evidence

Approval is separate from content creation. An approval row must bind the exact pair `(policy_release_id, manifest_digest)` and include:
- stable approval evidence ID;
- decision (approve or reject);
- authenticated approving actor ID and authority context;
- decision timestamp;
- explicit approval scope (the release pair and schema version);
- evidence digest/reference to the approval event or signed owner instruction.

A candidate is not approved merely because it exists in `ai_policy_releases`, its hash is valid, or its creator is the project owner. The approval event must be independently attributable and immutable. Rejection is also append-only; a new release ID is required for changed content.

### 2.3 `ai_policy_release_events` — append-only lifecycle/audit log

Record creation, approval, rejection, activation, deactivation and revocation as immutable events. Each event binds the exact release pair and records actor, time and reason/reference. Events are not updates to the immutable manifest row.

The policy for revocation of already-created tasks remains an explicit owner decision. Conservative default for a future authorization integration: a revoked release must not authorize new work; historical task/audit reads remain available. Whether in-flight read/prepare tasks are immediately denied or allowed to finish requires a separately approved rule.

### 2.4 `ai_policy_release_current` — mutable pointer for new task creation only

A singleton (or explicitly scoped policy-domain) pointer contains:
- policy domain key;
- exact `policy_release_id`;
- exact `manifest_digest`;
- pointer version / compare-and-swap value;
- update actor and timestamp.

The pointer may change only through a guarded transaction that proves:
1. exact release row exists and its digest matches;
2. an approval event exists for that exact pair;
3. no effective rejection/revocation blocks the release;
4. the caller is authorized to activate policy;
5. expected pointer version matches (no lost update).

The pointer is not a policy alias and must not contain `latest` or a mutable version label.

## 3. Resolver and factory interaction

- Existing task authorization supplies the task's exact release pair to `resolvePolicyRelease`; it never reads the current pointer.
- A trusted V2 task factory reads the current pointer once, obtains both ID and digest from the same row/version, resolves that exact pair, and stamps both values into the task envelope.
- The factory must not accept either field from browser input.
- A pointer update racing task creation cannot split the pair: use one atomic read/snapshot and retain its pointer version for audit.
- A cache may key only by the exact release ID+digest pair and may cache only verified immutable content.
- A failed resolver read, missing approval evidence, invalid lifecycle state or digest mismatch fails closed.
- No global capability registry is consulted as fallback.

## 4. Task and plan references

The task envelope V2 stores the exact pair. The task ledger must verify that the pair exists in the immutable registry and is approved for use before inserting a V2 task. A task row must not rely on the current pointer after creation.

The execution plan, action manifest, approval evidence and delegation V2 must repeat the same pair and match the parent task exactly. These artifacts do not select a release independently.

For V1 history:
- keep `policyVersion` bytes unchanged;
- do not backfill a guessed digest;
- do not treat a current pointer or current manifest as proof of historical policy;
- unresolved historical V1 tasks remain explicitly unresolved until an exact, reviewed immutable mapping exists.

## 5. Data integrity and D1 transaction requirements

Before DDL is proposed, prove in isolated D1/SQLite tests:
- immutable manifest update/delete rejection;
- unique release ID and digest behavior;
- approval event references an existing exact release pair;
- activation transaction checks approval and lifecycle evidence;
- pointer compare-and-swap prevents lost updates;
- activation and event append are atomic;
- release revocation prevents future pointer selection;
- V2 task insert checks exact pair and approval state;
- task envelope JSON and release identity remain immutable;
- failed batch/ack replay is idempotent and readback-authoritative.

Use explicit triggers and constraints as defense in depth. Do not assume that application-only checks protect direct SQL writes. Preserve existing task-state, result, evidence, tenant, expiry, idempotency and execution-plan triggers.

## 6. Separation from Mission DAG

The policy-release registry is a global policy authority and remains separate from the five-table Mission DAG candidate:
1. `ai_missions`
2. `ai_mission_task_memberships`
3. `ai_agent_delegations`
4. `ai_agent_delegation_events`
5. `ai_mission_dependency_edges`

Mission rows may reference task IDs; they must not own or mutate policy manifests. Delegated child tasks inherit the exact release pair from their parent, and the delegation grant must prove equality. Mission DAG creation remains blocked until the delegation nonce/revocation persistence and atomicity gates are closed.

## 7. Required tests before migration

1. Insert one immutable candidate; verify exact canonical bytes and digest.
2. Attempt to update/delete manifest content; reject.
3. Attempt duplicate release ID with another digest; reject.
4. Attempt duplicate digest with another ID; reject unless an explicitly reviewed content-addressing model replaces this unique rule.
5. Verify an unapproved candidate cannot become current or authorize a V2 task.
6. Verify an approval for release A cannot approve release B or a different digest under A.
7. Verify rejection/revocation blocks activation and new task creation.
8. Verify pointer compare-and-swap rejects stale versions and concurrent lost updates.
9. Verify task factory reads one pointer snapshot and stamps the exact pair.
10. Verify existing task authorization never reads the pointer.
11. Verify release B activation does not change a task pinned to release A.
12. Verify V2 task insert fails for missing release, missing approval, digest mismatch and revoked release.
13. Verify V1 historical rows remain byte-identical and unresolved where mapping is absent.
14. Verify clean migration replay, upgrade from current schema and direct SQL constraint behavior.

## 8. Open owner decision

The precise revocation effect on already-created/in-flight tasks is intentionally unresolved. It affects whether a release revocation invalidates all subsequent authorization for pinned tasks immediately or only blocks new tasks/current-pointer selection. Do not choose this silently during implementation. Until the owner approves a rule, the implementation must not introduce revocation semantics that could broaden authority.

## 9. Current status and prohibitions

This document is a logical design proposal. It does not establish a release approval, signature, active pointer, historical mapping or database schema. The isolated resolver source/test slice is not connected to a durable repository. No DDL, D1 writes, V2 task persistence, factory/authorization integration, policy activation, task dispatch, commerce execution, merge or deployment is authorized.
