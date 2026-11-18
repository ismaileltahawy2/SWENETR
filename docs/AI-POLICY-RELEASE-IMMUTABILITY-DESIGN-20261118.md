# AI Policy Release Registry — Immutable Authorization Design

**Date:** 2026-11-18  
**Status:** Architecture design only; no source, migration, policy activation or authorization change.  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Depends on:** Mission DAG canonical reconciliation (2026-11-18), AI capability registry, task factory/authorization, execution-plan, delegation V2 and action-manifest contracts.

## 1. Problem statement — source-confirmed

The current capability registry is a process-global TypeScript constant. Each capability carries a local `version: 1`, but the task's `policyVersion` is not resolved to an immutable capability manifest.

The exact source paths reviewed show:

- `createSessionBoundAiTask` pins the literal `commerce-ai-v1`, while selecting capabilities from the current `AGENT_CAPABILITIES` object.
- `authorizeAiTask` checks each task capability/resource pair against `authorizeAgentCapability`, which resolves from the current process-global registry. It does not resolve `task.policyVersion`.
- The active commerce read and supplier-prepare routes call the factory and then `authorizeAiTask`; therefore the missing release resolution affects active read/prepare authorization evidence.
- `validateAiExecutionPlan` checks task/plan policy-version string equality, then resolves capabilities from the current registry.
- `validateAgentDelegationV2` checks parent/grant/child policy-version string equality, then resolves capabilities from the current registry. Repository references inspected show the V2 validator has no application caller; it remains an unconnected pure contract.
- `validateAiActionManifest` checks policy-version string equality, then resolves the capability from the current registry. Its result remains `dispatchable: false`; this is a future alignment requirement, not evidence of active action execution.
- Current task envelope schema stores a policy-version string only. The task-state ledger persists the immutable envelope JSON, but there is no policy-release foreign key or immutable policy-release ledger in the inspected AI migrations.

This is a reproducibility and authorization-evidence gap. It is not evidence that current human-session/tenant/owner checks are bypassed. All inspected capability entries remain read/prepare-only and execution-disabled.

## 2. Canonical architecture decision

Introduce an **immutable Policy Release Registry**. A policy release is a complete, content-addressed snapshot of the authorization-relevant capability manifest. Task and downstream artifacts bind to one exact release; no validator may silently substitute the current registry.

### 2.1 Release identity and manifest

A release has:

- `policy_release_id` — stable immutable identifier, e.g. `commerce-ai-v1`.
- `schema_version` — canonical manifest schema version.
- `manifest_json` — complete canonical manifest.
- `manifest_digest` — SHA-256 over the canonical UTF-8 bytes, domain-separated by schema/version.
- `created_at`, `created_by`, and release provenance/evidence.
- `status` — publication state may be append-only events; the release content itself is never edited.

The manifest includes every field that changes authorization semantics for each capability: capability ID, capability version, domain, mode, risk, scope, resource types, allowed roles, and execution-enabled flag. Descriptions and display text are non-authoritative metadata and must not affect the authorization digest. Arrays are canonicalized with explicit locale-independent ordering. Unknown fields, duplicate capability IDs, duplicate resource types, unsupported schema versions and non-canonical encodings fail closed.

The release digest is an integrity/content identifier, not a cryptographic signature. Release creation and activation require a trusted server-side process and separate owner approval/audit evidence; a hash alone does not establish who approved a release.

### 2.2 Resolver contract

One server-only resolver is the sole policy authority:

- `resolvePolicyRelease(releaseId)` returns the exact immutable manifest and its verified digest, or a typed failure.
- `resolveCapability(releaseId, capabilityId)` resolves only within that release.
- No fallback to `AGENT_CAPABILITIES`, "latest", or a different release is permitted when an ID is missing or digest verification fails.
- The current-release pointer is separate from immutable release content and is consulted only when creating a new task. It must never rewrite existing tasks.
- The browser cannot choose a release ID, digest, capability body, risk, mode, role or resource boundary.
- The resolver must verify tenant/resource/role/owner context independently; a valid release does not authenticate the caller or prove resource ownership.

The TypeScript `AGENT_CAPABILITIES` object may remain a source fixture or authoring input, but it must no longer be a second runtime authorization authority after the resolver is introduced. A build-time parity check may compare the source registry with the approved release manifest; runtime decisions resolve the pinned release.

## 3. Compatibility — no silent reinterpretation

### Existing identifier `commerce-ai-v1`

The task factory currently emits this literal. Preserve it as an explicit immutable release identifier whose manifest is frozen from the exact approved capability set. Do not treat it as a mutable alias to whatever the current registry contains. Before activation, independently derive and review the canonical manifest and digest from the exact branch source, then store the frozen release.

### Existing `policy-v1` fixtures

The inspected task-authorization and execution-plan tests use `policy-v1` as fixture data. No production alias or automatic remapping is authorized. Tests must inject an explicit fixture release resolver or use a separately declared test-only immutable manifest. Never make `policy-v1` resolve to `commerce-ai-v1` by default.

### Historical task envelopes

Existing schema-version-1 envelopes contain `policyVersion` only. Preserve their bytes and interpretation. Historical reads may resolve the exact identifier through a compatibility catalog only if a matching immutable release is present and its digest verifies. If no matching release exists, mark the policy evidence unresolved and fail any new authorization/admission that requires it; do not infer the historical policy from today's registry.

For new envelope schema versions, add an explicit release binding (release ID and manifest digest) rather than overloading an unversioned display string. Keep schema-version-1 parsing and V1 delegation interpretation unchanged. Migration/backfill must not invent historical manifests or retroactively authorize tasks.

## 4. Required resolver integration points

1. **Task factory:** server chooses the active immutable release; factory resolves requested capability within that release and stamps the release identity/digest into the new envelope version. No client-supplied policy identity.
2. **Task authorization:** resolve the exact task-bound release before checking each capability/resource pair; validate role, mode, risk, resource type, tenant, owner and execution-disabled rules from that manifest.
3. **Execution-plan validator:** require plan and task to bind to the same release ID and digest; resolve each step capability from that release. Persist release identity/digest with the plan or prove it is cryptographically/content-addressably bound by the immutable task row.
4. **Delegation V2:** require parent, grant and child to bind to the same immutable release; resolve all delegated capability IDs from that release. Preserve the existing V2 canonical bytes; if adding release digest fields changes the grant payload, define a new grant schema version rather than silently changing V2.
5. **Action-manifest validator:** resolve the manifest/task release and capability from the same immutable release before command binding. Keep action result non-dispatchable; do not use this work to enable commands.
6. **Approval and audit evidence:** record the release ID and digest that governed the decision. An approval snapshot is not a policy release and must not substitute for one.

The first implementation slice must cover the active factory → authorization → read/prepare route. Downstream validators must be aligned before delegation or plans are treated as durable historical authorization evidence.

## 5. Persistence model — logical proposal, not DDL

A future append-only `ai_policy_releases` ledger should own immutable release records, with a unique release ID and unique digest, schema version, canonical manifest bytes, digest and creation evidence. A separate append-only release-event ledger should record approval/activation/retirement events; activation pointer changes must be auditable and must not mutate release content.

Tasks and plans should reference the release identity and digest they used. The database should reject updates/deletes to release content and reject references whose release ID/digest pair does not match. Composite tenant keys are not applicable to globally shared policy definitions; tenant-specific policy overlays, if ever needed, must be separate explicitly scoped release types and may not shadow global releases.

Do not add these tables or columns yet. The exact relation to existing task envelopes, plan rows, approval evidence and mission/grant schema must be reconciled with the migration sequence and D1 trigger matrix first.

## 6. Acceptance and failure tests required before implementation is complete

- Frozen manifest canonical bytes and SHA-256 vectors; independent implementation recomputes identical digest.
- Resource-type, role, mode, risk and execution-enabled changes produce a different release digest.
- Description-only edits do not change the authorization digest.
- Reordered capability/resource/role arrays produce the same canonical digest.
- Duplicate capability IDs, duplicate resource types, unknown schema fields and malformed digest are rejected.
- Unknown release ID, digest mismatch, missing capability, unsupported schema and retired/unavailable release fail closed; no fallback to current registry.
- A task pinned to release A continues to authorize according to A after release B becomes current.
- New tasks use only the explicitly active release; browser input cannot select another release.
- Task factory, task authorization, execution-plan, delegation V2 and action-manifest validators all reject cross-release substitution.
- Historical schema-version-1 rows retain exact interpretation; unresolved legacy IDs are not silently mapped.
- Release content cannot be updated/deleted; activation/retirement event replay is idempotent and auditable.
- Test a release change concurrent with task creation: task receives exactly one release ID/digest snapshot.
- Verify read/prepare-only constraints and that every returned decision remains non-dispatchable.
- Verify release resolver outages and stale caches fail closed or use only a previously verified immutable release with matching digest; never use an unpinned latest registry.

## 7. Implementation order and gates

1. Freeze and independently review the `commerce-ai-v1` manifest candidate; inventory every schema-version-1 `policyVersion` value on the branch and classify production path versus test fixture.
2. Define canonical manifest bytes, digest domain separation, release ID grammar, immutable ledger constraints and activation-event semantics.
3. Define a versioned task-envelope binding that preserves schema-version-1 behavior.
4. Implement the server-only resolver and tests without changing active routes.
5. Integrate the active task factory and authorization path behind fail-closed tests.
6. Align execution-plan, delegation and action-manifest validators; do not change V2 digest bytes.
7. Reconcile policy-release persistence with the Mission DAG schema and migration order; only then propose DDL.
8. Run focused Bun tests, full Bun suite, typecheck/build, isolated D1 clean replay and upgrade tests on the exact candidate head. CI must be checked separately.
9. Keep scheduler, dispatch, execute capabilities, business commands, financial actions and production rollout disabled.

## 8. Confirmed vs unverified

**Confirmed by static inspection:** current process-global registry shape; literal `commerce-ai-v1` in task factory; `authorizeAiTask` ignores policy-version resolution; active read/prepare route call sites; plan/delegation/action-manifest string-equality plus current-registry lookup; schema-version-1 envelope lacks a release digest; no policy-release ledger in inspected AI migrations.

**Unverified:** actual persisted task policy-version distribution; existence/contents of hosted task or policy rows; whether any external deployment pins a different registry; full test execution; runtime resolver behavior; any migration replay or hosted ledger state.

## 9. Explicit exclusions

No source code, migration, task envelope, policy activation, permission, role, dispatch, scheduler, execute path, commerce/financial behavior, production database, deployment, merge or publication is changed or authorized by this document.


## 4.1 Approval and action-integrity propagation — additional source findings

A follow-up inspected `task-action-digest.ts`, `approval-contract.ts`, `task-approval-authorization.ts`, `task-bound-approval.ts`, `action-manifest-ledger.ts` and `approval-evidence-ledger.ts`:

- The task action digest currently includes `policyVersion` as a string, but no immutable manifest digest.
- Human approval evidence schema v1 and `evaluateHumanApproval` compare only `policyVersion` strings.
- Task-bound approval helpers pass the task's policy-version string into the approval evaluator.
- Action-manifest persistence stores `policy_version`; manifest validation checks string equality and resolves the capability from the current registry.
- Approval persistence revalidates the action manifest, then writes `policy_version` into the approval record. It does not resolve a historical immutable policy release.

Therefore the resolver integration must extend beyond the five main validators:

1. A new task-envelope/action-digest version must bind the immutable policy release ID **and** manifest digest. Preserve existing schema-v1 task action digest bytes.
2. A new action-manifest schema/version must bind the same release ID/digest; keep v1 parsing and historical digest interpretation unchanged.
3. A new approval-evidence schema/version and approval ledger projection must bind the release ID/digest and the action digest. Keep v1 evidence read-only and do not silently reinterpret its `policyVersion` string.
4. Task-bound approval preflight must resolve the release pinned by the task and require the approval evidence to match the exact same release/digest.
5. Approval/action-manifest records remain evidence only; this extension does not authorize command execution.

The active read/prepare route is still the first integration slice. The action-manifest and approval paths are downstream design alignment gates; current source explicitly keeps action manifests non-dispatchable.


## 10. Candidate manifest snapshot — review artifact only

A candidate manifest was materialized at `docs/ai-policy/commerce-ai-v1.candidate.json` from the inspected capability registry blob `56127b8c378c244fc23e16a0dd0a276be5948246`. It contains all nine currently registered capabilities and excludes descriptive text from the authorization digest. Under the proposed canonicalization/domain separation, the candidate digest is:

`sha256:a37d4c5ca196392ad43333e535dd746b207542d5a5f85e8d1effb20d5869847d`

This is a draft derived from source, not an approved or activated release. It has not been independently recomputed by a second implementation, compared against a separately generated fixture, or loaded by a runtime resolver. No task or database row is bound to it. Approval and activation remain separate gates.


## 11. Branch-local policy identifier inventory — AI test suite review

A static pass over the branch's `tests/ai-*.test.ts` files and the relevant AI source modules found these identifier classes:

- `commerce-ai-v1`: emitted by the active task factory; also used by factory, action-manifest, task-result recovery/replay and timeout fixtures.
- `policy-v1`: common synthetic fixture value across task authorization, execution-plan, delegation, approval, task/action digest, task/result and ledger tests. It is not a production alias in the inspected AI source.
- `policy-v3`: synthetic approval/task fixture in `ai-task-approval-authorization.test.ts`.
- `policy-v2`: appears in negative mismatch cases, not as a positive runtime release selection in the inspected tests.

This is a branch-local test/source inventory, not an inventory of persisted production task rows. It confirms that test fixtures need explicit fixture resolvers rather than being added as implicit production release aliases. The candidate `commerce-ai-v1` manifest remains unapproved.


## 12. Independent candidate digest verification — 2026-11-18

The candidate manifest was independently reconstructed and hashed with a separate Python standard-library implementation. The recomputation used the nine exact capability entries, locale-independent sorting of capability IDs/resource types/roles, compact UTF-8 JSON, and the declared domain prefix `SWENETR-AI-POLICY-RELEASE\\nv1\\n`.

The independently computed digest exactly matches:

`sha256:a37d4c5ca196392ad43333e535dd746b207542d5a5f85e8d1effb20d5869847d`

This supersedes the earlier sentence in Section 10 saying independent recomputation was pending. The candidate remains unapproved, inactive and not loaded by a runtime resolver. No automated test vector was added or executed. See `docs/AI-POLICY-RELEASE-SCHEMA-BINDING-AUDIT-20261118.md` for the full source-field comparison and versioned artifact-binding matrix.
