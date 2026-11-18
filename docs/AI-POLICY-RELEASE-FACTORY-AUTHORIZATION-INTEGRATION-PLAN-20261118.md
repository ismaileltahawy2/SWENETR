# AI Policy Release — Factory and Active Authorization Integration Plan

**Date:** 2026-11-18  
**Status:** Source-mapped implementation plan only; no runtime or DDL changes.  
**Branch:** `docs/core-architecture-boundary-map-20261114`

## 1. Exact current call chain

### Read route

1. `src/lib/api/commerce.functions.ts` validates a registered read capability and optional timeline order ID.
2. Timeline reads verify order ownership in the commerce database before task construction.
3. `createSessionBoundAiTask` in `src/lib/ai/server-task-factory.ts` synchronously selects capability metadata from `AGENT_CAPABILITIES`, stamps `policyVersion: "commerce-ai-v1"`, and returns a V1 envelope.
4. The route validates the returned task shape/resource assumptions, then calls `authorizeAiTask`.
5. `authorizeAiTask` in `src/lib/ai/task-authorization.ts` parses V1 and checks the process-global `AGENT_CAPABILITIES` registry plus trusted actor, tenant, role, time window and resource-owner context.
6. `createAiTaskRun` persists only V1 envelope JSON and the initial queued event. The route then advances its read-adapter workflow and persists a V1 result.

### Supplier prepare route

The supplier route uses the same synchronous factory and V1 authorization preflight, then persists a V1 task and a `needs_input` result. It does not create supplier offers, stock, orders or approval evidence.

## 2. Integration constraints derived from the call sites

- Policy resolution is asynchronous (`resolvePolicyRelease`) while the current task factory and `authorizeAiTask` are synchronous. The new path must be explicitly async; do not hide repository I/O inside a synchronous helper or use a global mutable cache.
- The factory currently selects the capability before building the task. A V2 factory must obtain the server-selected active release identity from a trusted current-pointer read, resolve the exact release, and select the capability only from that verified release.
- Browser input must remain limited to the requested capability and the existing route-specific resource ID. The client must not submit `policyReleaseId`, `policyManifestDigest`, capability metadata, role, risk, scope or mode.
- The active pointer read and release record read must be consistent with the approved activation model. A task must receive one exact release ID/digest pair; no second read may silently replace it.
- The authorization preflight must resolve the task-pinned pair, not reread the active pointer. This preserves a task's historical policy if another release becomes current.
- The resolver is a policy authority, not an identity or ownership authority. Existing current-user authentication, timeline ownership query, trusted tenant/role checks, and resource-owner lookup remain mandatory.
- The route imports `AGENT_CAPABILITIES` for additional approval-eligibility presentation logic. Replacing runtime authorization authority does not imply deleting every registry import; each remaining use must be classified separately.

## 3. Required new interfaces — proposal

These are conceptual signatures, not source additions:

```ts
type ActivePolicyRelease = Readonly<{
  policyReleaseId: string;
  policyManifestDigest: string;
  pointerVersion: number;
}>;

interface PolicyReleaseSelectionRepository {
  readActiveRelease(): Promise<ActivePolicyRelease | null>;
}

async function createSessionBoundAiTaskV2(input, dependencies): Promise<
  | { ok: true; task: AiTaskEnvelopeV2; resource: AiTaskEnvelopeV2["resourceScope"][number] }
  | { ok: false; reason: "active_release_unavailable" | "release_unresolved" | "capability_not_in_release" | "role_not_allowed" | "resource_not_allowed" | "task_invalid" }
>;

async function authorizeAiTaskV2(
  input: unknown,
  context: AiTaskAuthorizationContext,
  repository: PolicyReleaseRepository,
): Promise<AiTaskAuthorizationDecisionV2>;
```

The active-release selector is a task-creation dependency only. Authorization accepts only the immutable pair already present in the V2 envelope. Neither helper may activate or mutate a release.

## 4. Capability and resource checks

For every requested capability/resource pair, the V2 authorization path must:

1. Parse the V2 envelope with the strict V2 schema and reject mixed V1/V2 fields.
2. Resolve exact `(policyReleaseId, policyManifestDigest)` through the immutable resolver; missing, unavailable, malformed or mismatched release fails closed.
3. Resolve the capability only through the resolver's verified release object; no global registry fallback or registry union.
4. Require capability ID to match the task's intent and declared capability list according to the existing single-capability route contract.
5. Require manifest mode to equal task mode and be `read` or `prepare`; reject `execute` and any execution-enabled entry.
6. Require actor role in the release's `allowedRoles`.
7. Require the resource type in the release's `resourceTypes`.
8. Preserve existing authenticated human principal, actor ID, tenant, owner lookup, task expiry and clock-skew rules.
9. Return the same read/prepare-only effect vocabulary; never return a dispatch authorization.

## 5. Persistence and idempotency sequencing

- V2 task persistence is blocked until the task ledger has an additive V2 representation and SQL guards that validate the exact release pair against the immutable release ledger. Current `createAiTaskRun` is V1-only.
- Existing idempotency lookup must not treat a V1 task with the same request key as a V2 task. Replay requires exact stored task schema version, exact task identity, principal, tenant, capability, resource and policy release pair.
- Lost-ack recovery must reload the stored envelope, resolve the exact historical release and revalidate the persisted result under that release. It must never use the current active pointer.
- A retry after release activation changes must still replay the original task only if the original pinned release remains resolvable and the replay contract permits it. Revocation effects are deliberately blocked pending owner decision.
- The initial queued event, task row and release-pair binding must be atomic. No task may persist if the release row is missing or digest mismatches.

## 6. Implementation sequence and gates

1. Owner reviews and approves the exact `commerce-ai-v1` candidate manifest digest, or rejects it and requests a revised candidate. Current candidate status is `candidate-not-approved-not-active`; do not assume approval.
2. Owner resolves release revocation semantics for new tasks, pending approvals, approved-but-unconsumed tasks, consumed approvals and in-flight read/prepare tasks.
3. Complete the immutable release registry/event/current-pointer logical model, unique constraints, append-only triggers and atomic activation rules. The repository adapter contract's duplicate-row/cardinality rule is mandatory.
4. Implement and test the read-only repository adapter independently: exact ID, bounded 0/1/2 row cardinality, same-statement snapshot, unavailable/malformed/duplicate cases, no current-pointer access, no write methods.
5. Design additive V2 task-ledger persistence and SQL triggers; preserve V1 bytes and migration replay. Include atomic release-pair FK/integrity checks.
6. Implement async V2 factory and authorization as a separate path. Keep V1 factory/authorization unchanged for historical compatibility until an explicit migration plan is approved.
7. Add route integration tests for read and supplier prepare, including owner/tenant isolation, active-pointer race, release switch between task creation and authorization, exact digest mismatch, missing release, and replay/recovery.
8. Align result, execution-plan, action-manifest, approval, consumption, audit and owner/admin readback before treating V2 as end-to-end.
9. Run focused Bun tests, full suite, typecheck, lint/build and isolated D1 clean/upgrade replay on one exact head; inspect CI separately.

## 7. Explicit non-goals

No V1 route migration, schema change, DDL, migration, D1 access, release approval/activation, current-pointer write, revocation behavior, dispatch, execute capability, financial/commerce mutation, merge or deployment is included in this plan.

## 8. Evidence status

Source mapping is based on the current branch versions of `commerce.functions.ts`, `server-task-factory.ts`, `task-authorization.ts`, `task-contract.ts` and `task-state-ledger.ts`. This plan is design evidence only. It does not claim runtime integration or test execution.