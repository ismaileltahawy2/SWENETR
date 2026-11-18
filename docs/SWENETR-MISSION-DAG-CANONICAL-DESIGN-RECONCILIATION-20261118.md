# Mission DAG / Delegation — Canonical Design Reconciliation and Conflict Register

**Date:** 2026-11-18  
**Status:** Architecture decision record for design reconciliation only; no schema or runtime authorization.  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Inputs:** D0 migration audit, Mission/Delegation Data Model Design (2026-11-16), D3 Cross-Task Persistence Schema Design, D3c Admission Writer and Digest Hardening Review, Delegation Grant V2 implementation record, and current AI migrations 0185–0208.

## 1. Decision

Use the later **D3 five-table cross-task model** as the canonical logical model for the next design stage, with applicable D3c hardening findings incorporated as mandatory constraints. The earlier Mission/Delegation Data Model proposal is superseded where it conflicts with D3.

Canonical logical tables:

1. `ai_missions` — immutable mission/root context.
2. `ai_mission_task_memberships` — root and delegated-child membership keyed by task.
3. `ai_agent_delegations` — immutable parent-to-child grant facts.
4. `ai_agent_delegation_events` — append-only grant/revocation evidence.
5. `ai_mission_dependency_edges` — cross-task dependencies.

Keep existing authorities unchanged: `ai_task_runs` and `ai_task_state_events` own task lifecycle; `ai_task_results` owns result evidence; `ai_task_execution_plans` owns each task's internal step DAG; approval/action-manifest ledgers remain distinct. Mission status is derived, not a second mutable state machine.

This is a logical design selection, not authorization to implement DDL, migration, writer, scheduler, dispatch, or production behavior.

## 2. Conflict register and resolutions

| ID | Conflicting artifacts / issue | Resolution | Status |
|---|---|---|---|
| C-01 | Earlier Mission Data Model proposes `ai_mission_steps`; D3 explicitly rejects it and uses `ai_mission_task_memberships` plus task-level dependency edges | D3 wins. Do not create `ai_mission_steps`; do not duplicate per-task plan steps or `dependsOn` DAGs | Resolved at logical-model level |
| C-02 | Earlier design places parent linkage on mission steps; D3 models membership by whole task and grant as the authority bridge | D3 wins. Parent-child authority is represented by one immutable grant; membership records mission inclusion only | Resolved at logical-model level |
| C-03 | D3 describes a tenant-unique raw `nonce`; current V2 contract includes raw nonce in canonical grant content/digest; later security requirement asks digest-only at rest | Not resolved by silently renaming the column. Persistence must store only a nonce digest, never raw nonce in grant rows, JSON, logs, events or audit payloads. A separate explicit contract decision is required for how the persisted grant digest is reproducible without retaining raw nonce. Preserve V2 canonical bytes for existing V2 compatibility; decide whether a versioned V3 canonical contract or a separately defined persistence-projection digest is required before implementation | Blocking |
| C-04 | D3 grant insertion followed by child membership could leave a grant without membership when called by another SQL writer | Apply D3c trigger-owned child membership: grant AFTER INSERT creates its deterministic granted event and delegated-child membership in the same statement. Grant insertion fails atomically if either derived row fails | Resolved in design; SQL not implemented |
| C-05 | D3 mission insertion followed by root membership could leave an orphan mission | Apply D3c trigger-owned root membership: mission AFTER INSERT creates deterministic root membership in the same statement | Resolved in design; SQL not implemented |
| C-06 | Root/child task, queued event, mission/grant, membership and dependency writes have ordering/atomicity requirements | One trusted D1 `batch()` transaction; triggers own derived membership and grant-created event; writer must not insert trigger-owned rows twice. Validate rollback semantics with actual D1 adapter before relying on it | Design requirement; unverified |
| C-07 | D3 initially uses a tenant-unique nonce and grant digest; D3c adds deterministic cross-runtime digest vectors and canonical resource ordering | Keep V2 canonical serializer bytes unchanged. D3c locale-independent ordering and fixed vectors are the baseline for V2 digest verification. Nonce-at-rest design remains C-03 blocker | Partially resolved |
| C-08 | D3 says SQL cannot recompute SHA-256; server code must verify digest; capability registry is server-authoritative | Retain trusted server-side capability registry resolution at final admission. SQL enforces all representable relational/JSON invariants; never claim SQL independently validates registry semantics | Resolved |
| C-09 | Earlier D3 root/child membership sequencing versus D3c trigger-generated memberships | D3c is a later hardening addendum and supersedes manual membership insertion sequences | Resolved |
| C-10 | Mission identity in V2 contract versus absence of current mission DDL | Mission UUID in a contract is not a persisted mission authority. D3 `ai_missions` becomes the proposed authority only after schema implementation; no current mission FK exists | Current gap confirmed |

## 3. Canonical root and child admission sequence

### Root admission
1. Insert root task at queued/version zero.
2. Insert its initial queued state event.
3. Insert immutable `ai_missions` row.
4. Mission AFTER INSERT trigger inserts exactly one deterministic root membership.

### Delegated child admission
1. Insert child task at queued/version zero.
2. Insert its initial queued state event.
3. Insert immutable delegation grant.
4. Grant AFTER INSERT trigger inserts exactly one deterministic `granted` event and exactly one delegated-child membership.
5. Insert cross-task dependency edges only after endpoint memberships exist.

All steps occur in one D1 `batch()`. A trigger failure must roll back the entire batch. The root and grant triggers must validate tenant, mission, task identity, role, policy and correlation bindings. Trigger-owned rows must be protected against manual forgery/duplication and append-only violations.

## 4. Nonce and digest decision gate — unresolved and mandatory

Current V2 grant schema includes raw `nonce` in canonical content. The current grant digest is deterministic integrity evidence, not an issuer signature. Merely storing `SHA256(nonce)` in an additional column while also storing the raw nonce elsewhere does not satisfy digest-only-at-rest.

Before DDL, choose and version one of these approaches:

- **Versioned canonical contract:** introduce a new explicit schema version whose canonical payload includes `nonceDigest` rather than raw nonce; define fixed canonical serialization and test vectors; retain V2 validation semantics for historical V2 envelopes.
- **Separate persistence projection:** keep V2 input validation and its existing digest unchanged in memory, but persist a separately versioned canonical persistence projection whose nonce field is the digest. Specify which digest is authoritative for replay/readback and how a later verifier can validate the stored row without the raw nonce.

Do not silently change V2 canonical bytes, reinterpret old V2 records, or persist raw nonce in a grant JSON column, logs, events or readback artifacts. Enforce tenant-scoped uniqueness on the nonce digest. The selected approach must be explicit in the grant schema version, digest domain-separation string, acceptance tests and lost-ack readback contract.

## 5. D3c requirements retained

- Root mission insert creates root membership via trigger.
- Grant insert creates the granted event and child membership via trigger.
- Same-tenant composite foreign-key shape across tasks, mission, grants, memberships and dependency edges.
- Parent version re-read/compare inside the trusted admission transaction.
- Server-authoritative capability registry and exact capability/resource/mode/risk checks.
- Exact child `parentTaskId` ↔ relational parent match.
- Immutable mission/grant facts and append-only events.
- Stable IDs and exact readback for ambiguous acknowledgements; no blind ID/nonce regeneration.
- Dependency endpoints must belong to the same mission; reject self-edge, duplicate edge and cycles.
- No mission mutable status; derive progress from authoritative task states, results, dependencies and grant events.
- D1 batch atomicity must be empirically verified on the actual local adapter before treating trigger-created rows as all-or-nothing.

## 6. Policy release is a separate blocking architecture dependency

D3/D3c source review found active read/prepare routes pin `commerce-ai-v1`, while authorization resolves the current process-global capability registry and does not resolve that policy version to an immutable historical manifest. V2 delegation and execution-plan validators also compare policy-version strings while resolving capabilities from the current registry.

Do not claim historical policy reproducibility based on string equality. Before durable delegation admission, define one trusted immutable policy-release resolver and align task creation, task authorization, execution-plan validation, delegation validation and action-manifest validation. Preserve old identifiers and V2 canonical bytes; define compatibility for existing rows explicitly. This is a distinct gate and must not be hidden inside the nonce change.

## 7. Migration and implementation gates

1. Keep this five-table logical model as the single candidate; mark the earlier `ai_mission_steps` proposal superseded.
2. Resolve C-03 nonce/digest versioning.
3. Complete policy-release resolver design for active read/prepare paths.
4. Freeze exact trigger matrix, FK shape, JSON validation, event semantics and D1 batch ordering.
5. Re-check migration numbering and exact migration-runner behavior immediately before authoring DDL. Existing duplicate numeric prefixes are historical and must not be renamed speculatively.
6. Only after design review, create a forward-only migration and isolated SQL/D1 acceptance tests.
7. Prove clean replay, second-apply no-op, upgrade from already-applied legacy guards, rollback at every admission statement, trigger ownership, concurrency/replay and exact migration ledger coverage.
8. Keep scheduler/dispatch and all execute/business/financial actions disabled until a separate authorization decision and evidence-backed readiness review.

## 8. Confirmed vs unverified

**Confirmed by source/document review:** the earlier and later designs conflict on mission-step duplication; D3 is the later five-table model; D3c specifies trigger-generated root/child memberships; current AI migrations 0185–0208 have no mission/delegation persistence; current V2 validator is pure and non-dispatchable; nonce is part of V2 canonical grant content; policy-version strings are not immutable policy-release resolution.

**Not verified:** D1 batch atomicity on the configured Wrangler adapter; local migration replay; migration ledger state in any hosted environment; full Bun suite; Worker runtime digest vectors; any schema deployment. No tests were run as part of this reconciliation.

## 9. Explicit exclusions

No migration, SQL, source code, runtime authorization, dispatcher, scheduler, external agent invocation, production D1 access, commerce/financial logic, wallet/TAHAWY, payout, merge, deployment or public release is changed or authorized by this document.


## 10. Cross-cutting dependency: immutable AI policy releases

The separately documented `docs/AI-POLICY-RELEASE-IMMUTABILITY-DESIGN-20261118.md` adds a cross-cutting authorization authority. It does **not** add a sixth Mission DAG table and does not change the five-table mission model.

Before D3 persistence is implemented:
- `ai_missions`, root/child task envelopes, `ai_agent_delegations` and execution plans must bind to the same immutable policy release ID and manifest digest.
- Grant admission must reject a parent, child, mission or grant whose release ID/digest pair differs.
- The policy release ledger is a separate global immutable authority; mission membership and delegation events must not duplicate its manifest content.
- Existing schema-version-1 `policyVersion` strings remain historical identifiers; new versioned envelopes/grants must bind the release digest explicitly.
- This dependency is independent of the unresolved raw-nonce/digest-only gate (C-03). Both must be resolved before D3 DDL.

The Mission DAG remains five tables; the policy release ledger is a separate shared authorization subsystem.
