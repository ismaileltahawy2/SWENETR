# AI Task Ledger — V2 Persistence Compatibility Design

**Date:** 2026-11-18  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Status:** Persistence design only; no migration, ledger source, D1 data or runtime behavior changed.  
**Depends on:** V2 task envelope/digest design, resolver contract review and current AI task/plan ledger migrations.

## 1. Objective

Specify how schema V2 task envelopes can be persisted without reinterpreting historical V1 rows or weakening existing SQL state/result guards. The current V2 schema and digest are not yet accepted by the task ledger. This document is a prerequisite for a separate implementation proposal, not permission to add DDL.

## 2. Current persistence boundary — source-confirmed

### Task ledger

- `src/lib/ai/task-state-ledger.ts` imports only `aiTaskEnvelopeSchema` and parses V1 in `createAiTaskRun`.
- `ai_task_runs.envelope_json` stores the complete serialized task envelope. The table has no dedicated `policy_version`, `policy_release_id` or `policy_manifest_digest` columns.
- `migrations/0186_ai_task_state_ledger.sql` makes the envelope JSON immutable and stores tenant, principal, mode, idempotency and approval projections.
- `migrations/0187`, `0193`, `0198`, `0200` and `0206` guard state transitions; `0205` requires every new row to begin queued at version zero.
- The SQL task-state/result guards read stable envelope fields such as `createdAt`, `expiresAt`, `resourceScope`, `taskId`, `tenantId` and `mode`. They do not currently select the V1 policy field for task-run insertion.

### Execution-plan ledger

- `src/lib/ai/execution-plan-ledger.ts` reads the persisted envelope and parses only `aiTaskEnvelopeSchema` (V1).
- `migrations/0192_ai_task_execution_plan_ledger.sql` adds a `policy_version` column and checks it against `$.policyVersion` in the task envelope.
- `migrations/0207` and `0208` enforce strict V1 plan JSON shape and continue to require `policyVersion`.
- The execution-plan contract and ledger therefore remain V1-only even though the V2 task schema/digest now exist.

## 3. Compatibility decision

Use an explicit version-discriminated parse path for persisted task envelopes:

- V1 JSON is parsed only by the unchanged `aiTaskEnvelopeSchema`.
- V2 JSON is parsed only by `aiTaskEnvelopeV2Schema`.
- The discriminator is the exact integer `schemaVersion`; malformed, missing, stringified or unsupported values fail closed.
- Do not transform V1 `policyVersion` into V2 release ID/digest.
- Do not reserialize old rows during read or backfill. The original `envelope_json` bytes remain immutable.
- New V2 rows preserve the exact canonical task envelope representation produced by the trusted server factory. The action digest is calculated from its defined canonical projection, not from arbitrary raw JSON object key order.
- All downstream consumers must branch on the validated envelope version. A consumer that has not been upgraded must reject V2 rather than accidentally reading a V1-only field.

A shared parser may return a discriminated union `AiTaskEnvelopeV1 | AiTaskEnvelopeV2`, but the existing V1 parser and V1 ledger contract remain exported and unchanged for historical callers until their consumers are explicitly upgraded.

## 4. Task table shape — logical proposal

The existing `envelope_json` is sufficient to carry the V2 release pair for the task record itself. Two approaches exist for dedicated columns:

**Option A — JSON-only task binding (preferred for the first additive slice):**
- Keep `policyReleaseId` and `policyManifestDigest` inside immutable V2 `envelope_json`.
- Keep current indexed relational columns unchanged.
- Add SQL checks that branch on `schemaVersion`: V1 requires a valid `policyVersion`; V2 requires exact release ID and digest JSON fields.
- Use the durable policy-release ledger FK/composite identity only when that ledger and its uniqueness constraints are implemented.

**Option B — dedicated projection columns:**
- Add nullable `policy_release_id` and `policy_manifest_digest` columns.
- V1 rows retain NULL projections and their original JSON.
- V2 insert requires both columns and exact equality with JSON fields.
- Add a composite FK to the immutable release registry only after its exact primary/unique key is frozen.
- Never infer or backfill V1 projections from today's registry.

Do not mix A and B in one migration without a demonstrated query/index requirement. The release ledger's exact key should be `(policy_release_id, manifest_digest)` or a unique release ID plus a constraint that the digest matches; it must be impossible to bind one ID to a different digest.

## 5. SQL trigger compatibility requirements

Every affected trigger must be inventoried before any migration. At minimum:

- `0186` task schema and immutable envelope constraints.
- `0187`, `0193`, `0198`, `0200`, `0205`, `0206` task state/lifecycle guards.
- `0189`, `0190`, `0194`, `0199`, `0201`, `0202`, `0203` result scope, time-window, output and completion guards.
- `0192`, `0195`, `0196`, `0207`, `0208` execution-plan integrity and V1 policy-version guards.

The V2 task shape does not change the existing state machine, result lifecycle, tenant isolation, result evidence, expiry or append-only semantics. Any replacement trigger must preserve those checks verbatim in behavior and add only the version-specific policy binding requirement.

Do not simply replace every `$.policyVersion` reference with `$.policyReleaseId`: V1 and V2 need separate branches, and execution-plan V2 needs its own schema/digest and SQL shape contract.

## 6. Execution-plan versioning is a separate gate

V2 task support does not automatically make V2 plans safe. A future plan V2 must bind:

- `schemaVersion: 2`
- `taskId`, `tenantId`
- `policyReleaseId`, `policyManifestDigest`
- the ordered plan steps and the versioned plan digest

The V2 plan validator must compare both release fields with the V2 task and resolve each capability through that same immutable release. V1 plan parsing, digest bytes, `policy_version` SQL checks and historical rows remain unchanged. A V2 task must not accept a V1 plan unless a separately reviewed compatibility rule proves exact equivalence; default behavior is reject.

The plan ledger migration must add an explicit version branch and preserve existing dependency-cycle, capability/resource, expected-version, task-window, tenant, immutability and non-dispatchable guards.

## 7. Result evidence and policy provenance

Task results already bind to a task ID and tenant, and SQL guards compare result evidence to the persisted task resource scope. For V2, this task FK provides the stable provenance path if:

- task envelope JSON is immutable;
- V2 task insertion verifies the release pair against the immutable release ledger;
- result rows cannot be moved to another task;
- result reads retrieve the task's exact release identity when policy provenance is needed.

Do not add redundant policy fields to result JSON solely for display. If an external audit/export requires denormalized release fields, they must be copied from the immutable task row and SQL-checked against it.

## 8. Required tests before DDL

1. Persist valid V1 task; read it back byte-for-byte and preserve existing event semantics.
2. Persist valid V2 task only after resolving an approved fixture release; verify JSON contains exact ID/digest.
3. Reject V2 task with missing/unknown release, mismatched digest, invalid canonical fields or wrong tenant.
4. Reject unsupported schema versions and V1/V2 mixed fields.
5. Verify V1 row can be read after V2 support is deployed without mutation or inferred digest.
6. Verify task identity/envelope immutability for both versions.
7. Verify all existing state transition, result, evidence, expiry, append-only and idempotency tests remain valid.
8. Verify V2 result evidence cannot escape the task's exact resource scope.
9. Verify plan V1 rejects V2 task; plan V2 accepts only exact matching release pair.
10. Verify direct SQL cannot insert a V2 task with an unregistered or mismatched release pair.
11. Verify a release pointer change during task creation cannot split the selected release ID and digest.
12. Replay all migrations from a clean database and upgrade a representative pre-V2 database; test both in isolated local D1/SQLite and the exact Wrangler migration sequence.

## 9. Sequencing and prohibitions

Order:
1. V2 schema/digest tests and typecheck.
2. Resolver with synthetic fixture repository and fail-closed tests.
3. Explicit immutable release approval and durable registry design.
4. Version-discriminated task parser and V2 ledger source without changing V1 behavior.
5. Migration proposal for task release binding, after complete trigger inventory.
6. V2 execution-plan contract and ledger/SQL versioning.
7. Full test suite, typecheck, lint, build, clean migration replay and upgrade tests.
8. Only then consider active read/prepare route integration.

No DDL, historical backfill, production D1 write, policy activation, plan dispatch, task dispatch, scheduler, execute capability, commerce action, financial action, merge or deployment is authorized by this design.
