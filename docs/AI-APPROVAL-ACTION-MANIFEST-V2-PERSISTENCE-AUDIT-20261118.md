# AI Approval and Action Manifest V2 — Persistence Compatibility Audit

**Date:** 2026-11-18  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Status:** Static source/SQL audit; V1 compatibility regression tests authored but not executed. No runtime V2 support or DDL.

## Confirmed V1 path

1. `persistAiActionManifest` reloads `ai_task_runs.envelope_json`, parses only `aiTaskEnvelopeSchema` (V1), creates a V1 manifest carrying `policyVersion`, validates it against the current capability registry, then inserts into `ai_action_manifests`.
2. `recordTaskHumanApproval` reloads the task and manifest, parses the V1 task and V1 approval evidence, revalidates the manifest digest, and persists `policy_version` with the approved action digest.
3. `consumeApprovalAndAdvanceAiTask` reloads task, approval record and manifest; validates V1 policyVersion equality and manifest digest; then inserts one-time consumption. SQL triggers advance the task and append the state event from that insert.
4. The legacy caller-supplied approval consumption entry point is retired and returns `manifest_bound_path_required`; it must remain retired.
5. All of these are proposal/authorization-state paths, not business dispatch. Action command registry remains empty in the current tests and manifest success outcomes are explicitly `dispatchable:false`.

## SQL constraints that V2 must preserve

- `0185_ai_human_approval_one_time_consumption.sql`: unique approval ID and task ID; immutable append-only consumption.
- `0188_ai_approval_task_lifecycle_binding.sql`: consumption requires exact waiting execute task, human principal, approval reference, tenant, V1 policyVersion and exact single resource; AFTER INSERT advances task and appends the state event.
- `0191_ai_human_approval_evidence_ledger.sql`: one approval per task; approval evidence bound to waiting task, requester, tenant, policyVersion, exact resource and task time window; immutable append-only records. Consumption must match the persisted approved evidence and validity window.
- `0201_ai_action_manifest_ledger.sql`: one manifest per task; exact task/tenant/requester/capability/resource/expected-version/policyVersion/time-window binding; immutable append-only manifest. Approval and consumption action digests must equal the stored manifest digest.
- The database currently stores `policy_version` in approval, consumption and manifest records. No release ID or manifest digest column binds those records to the immutable policy-release candidate.

## V2 compatibility boundary

- `aiTaskEnvelopeV2Schema` and `deriveAiTaskActionDigestV2` exist, but the task ledger, manifest ledger, approval evidence ledger, approval evaluator and task-advance path continue to parse V1 only.
- `aiActionManifestSchema`/`deriveAiActionManifestDigest` and `humanApprovalEvidenceSchema` currently bind `policyVersion`, not `(policyReleaseId, policyManifestDigest)`.
- SQL triggers in 0188, 0191 and 0201 inspect `$.policyVersion` and compare `policy_version`. They do not verify a release row or a release digest.
- A V2-only task inserted through a future task ledger would currently fail in manifest/approval consumers. That is a safe rejection, not V2 compatibility.
- Do not retrofit V2 values into the existing `policy_version` column, infer release digests for historical V1 rows, or change V1 canonical digest bytes.

## Required additive V2 artifact boundary

1. Define separately versioned action manifest V2 and approval evidence V2 schemas/digests. Both must carry exact `policyReleaseId` and `policyManifestDigest`; approval must also bind the exact V2 action-manifest digest.
2. Extend persistence with explicit V2 release-pair columns or a separately versioned ledger representation. Enforce the exact pair against the immutable, approved release registry in SQL, not only in application code.
3. Version the approval consumption tuple and SQL guards. Atomic one-time consumption must bind approval ID, task ID, requester, approver, resource, action digest and exact release pair, then advance the task and append its event in the same statement/transaction.
4. Version the action-manifest task guard and approval/consumption manifest guards while preserving the existing V1 triggers for historical V1 rows.
5. Update `recordTaskHumanApproval`, `consumeApprovalAndAdvanceAiTask`, audit projections and readback paths to resolve exact historical release ID+digest; no current/latest fallback.
6. Add clean-replay and forward-upgrade tests for mixed V1/V2 rows, cross-release mismatch, forged digest, missing release, duplicate release identity, approval replay, race/lost acknowledgement, immutable rows and exact task transition event.

## Regression tests added

- `tests/ai-action-manifest.test.ts`: a V2-shaped task is explicitly rejected by the existing V1 manifest validator with `invalid_task`.
- `tests/ai-approval-contract.test.ts`: V2 release fields without the V1 policyVersion are rejected by the existing strict V1 approval schema.
- These tests codify the current fail-closed compatibility boundary; they do not implement V2.

## Verification

Source and migration contents were inspected via GitHub reads. The two regression tests were authored and committed, not executed. No Bun test, typecheck, lint, build, migration replay, D1 access, DDL, policy activation, business dispatch, merge or deployment was performed.

## Open owner decision

Policy revocation semantics for already-created or in-flight tasks remain unresolved. The V2 approval/manifest design must not silently decide whether revocation invalidates pending approvals, already-approved tasks, or consumed approvals. Keep this as an explicit owner decision before defining resolver lifecycle behavior.