# AI Task Readback, Replay and Authorization V2 Compatibility Audit

**Date:** 2026-11-18  
**Status:** Static source review plus fail-closed regression tests authored; tests not executed. No runtime changes.

## Active route and authorization findings

- `src/lib/ai/task-authorization.ts` parses only `aiTaskEnvelopeSchema` V1 and authorizes capabilities through the process-global `authorizeAgentCapability` / `AGENT_CAPABILITIES` registry. It does not call `resolvePolicyRelease` or bind authorization to a release digest.
- `src/lib/ai/server-task-factory.ts` creates V1 envelopes and selects capabilities from the current static registry. It does not resolve a persisted immutable policy release.
- Active commerce read routes call `authorizeAiTask`, then persist V1 task envelopes/results. Idempotency replay and recovery also parse V1 task envelopes.
- `persistAiTaskResult`, `persistAiExecutionPlan`, approval evidence recording, manifest persistence, approval consumption, replay and recovery all parse V1 only. No consumer found in the reviewed active route/source set invokes `resolvePolicyRelease`.

## Owner-facing and admin readback

- Owner result readback loads the task by exact task/tenant/human-principal tuple, parses the stored envelope with V1 schema, validates the result and applies `projectOwnedAiTaskResultReadback`. A V2 envelope is rejected as `stored_result_invalid`.
- Owner state-event history is scoped by task ID, tenant and human principal and returns bounded transition summaries without actor identifiers.
- Admin pending-approval listing parses V1 task envelopes and validates V1 manifests. V2-shaped records are omitted from the queue rather than resolved by exact release identity.
- Admin task audit parses V1 and returns `policyVersion`, V1 approval/manifest fields, plan and result documents. It does not expose a policy release identity/digest pair. V2 envelopes are rejected as `invalid_task_envelope`.
- Admin recent-task index also parses V1 and omits records it cannot parse. This is fail-closed for V2 but not a mixed-version audit experience.
- Admin-only route protection is present in the reviewed functions; this audit does not claim an authorization bypass.

## Consequence

The immutable policy-release resolver is currently an isolated pure component, not an active authorization dependency. V2 task envelopes are intentionally unsupported by the active task ledger, task authorization, result, plan, approval, replay, recovery and route readback consumers. This preserves the legacy V1 path and prevents silent fallback, but means a future V2 task cannot yet complete the full lifecycle or be inspected through existing owner/admin views.

## Regression tests added

- `tests/ai-task-result-replay.test.ts`: exact V2-shaped task envelope is rejected by result replay and idempotency replay.
- `tests/ai-task-result-recovery.test.ts`: a persisted V2-shaped envelope is rejected by recovery as `invalid_persisted_task` before state changes.
- `tests/ai-task-authorization.test.ts`: the active V1 authorization preflight rejects a release-bound V2 envelope as `invalid_task` until exact release resolution is integrated.
- Earlier commits added equivalent V1-only guards for action-manifest validation and approval evidence.
- These are authored tests, not executed evidence.

## Required V2 integration order

1. Introduce one version-aware persisted-task loader that distinguishes V1 from V2 without fallback; V2 must resolve exact `(policyReleaseId, policyManifestDigest)` using the immutable release repository.
2. Make task authorization consume a verified release object and its capability set; do not union or intersect with the mutable current registry silently.
3. Version result, plan, manifest, approval, consumption, replay and recovery contracts/ledgers. Every readback must preserve exact release identity and reject missing/mismatched releases.
4. Extend owner result/history views and admin queue/audit/index to display release ID+digest and version-specific evidence. Preserve V1 projection unchanged.
5. Add mixed-version route integration tests, exact release mismatch tests, unavailable-release behavior, owner isolation, admin authorization, readback redaction and audit completeness tests.
6. Only after migration replay, adapter verification, tests and explicit owner decision on revocation semantics should any V2 runtime integration be considered.

## Verification and non-actions

Inspected `commerce.functions.ts`, AI authorization/task/result/replay/recovery/readback modules and associated tests through GitHub source reads. Two V2 replay/recovery regression tests were authored. No Bun tests, typecheck, lint, build, D1 replay, CI pass, runtime integration, policy activation, execution dispatch, merge or deployment was performed.

## Open design decision

Revocation semantics remain unresolved for tasks created before a release is revoked, pending approvals, approved-but-unconsumed tasks, and already-consumed approvals. No behavior is inferred by this audit.