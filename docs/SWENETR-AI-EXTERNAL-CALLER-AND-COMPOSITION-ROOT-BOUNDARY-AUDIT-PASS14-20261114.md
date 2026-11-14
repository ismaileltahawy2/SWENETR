# SWENETR AI External Caller and Composition-Root Boundary Audit — Pass 14 (2026-11-14)

## Scope and source identity

- Repository: `ismaileltahawy2/SWENETR`
- Branch: `docs/core-architecture-boundary-map-20261114`
- Inspected HEAD: `b6d2a69aad6f34084533941077fe47e030c7f095`
- This pass inspects the checked-in Git tree and the full contents of the AI server-function composition root plus the four AI-facing route modules listed below.
- This is a direct-caller inventory for the inspected files, not an exhaustive repository-wide proof of every alias, re-export, wrapper, generated reference, dynamic import, or test/script consumer.

## Confirmed production composition boundary

The AI library is not independently exposed as a transport surface in the inspected production routes. The principal server composition root is:

- `src/lib/api/commerce.functions.ts`

It imports AI policy/contracts, projections, workflow ledgers, replay/recovery and task-factory modules from `src/lib/ai/`, then exposes the AI workflow through typed TanStack Start server functions. The imports observed in this file include:

- authorization and capability policy: `task-authorization`, `capability-registry`, `action-command-registry`;
- task and manifest contracts: `task-contract`, `action-manifest-contract`;
- read DTO projection: `commerce-read-projections`;
- approval evidence: `approval-evidence-ledger`;
- state/event/result persistence: `task-state-event-queries`, `task-state-ledger`, `task-result-ledger`, `task-result-contract`, `task-result-readback`;
- replay/recovery/deadline handling: `task-result-replay`, `task-result-recovery`, `task-timeout`;
- session-bound task construction: `server-task-factory`.

The file also imports the capability registry more than once in separate import declarations. This is a cleanup observation only; it is not a runtime defect finding.

## Server-function surface observed

The AI-specific server-function exports found in the composition root are:

| Function | Method | Boundary observed |
|---|---|---|
| `readAiCommerceResource` | POST | Authenticated session; registered read capability; task authorization and read projection |
| `prepareAiSupplierWorkspace` | POST | Authenticated session; fixed supplier prepare capability; prepare-only task flow |
| `approveAiTask` | POST | Configured administrator identity; persisted task/manifest/approval evidence path |
| `listMyAiTaskRuns` | GET | Authenticated human principal + tenant scoped to current actor |
| `listMyAiTaskStateEvents` | GET | Authenticated principal/tenant ownership passed to event query |
| `getMyAiTaskResult` | GET | Authenticated principal + tenant ownership checked in query |
| `listPendingAiTaskApprovals` | GET | Configured administrator identity; awaiting-approval execute tasks with manifests |
| `getAiTaskAudit` | GET | Administrative task audit surface |
| `listRecentAiTasks` | GET | Configured administrator identity; recent task/approval/plan/result overview |

Additional source observations:
- The server functions use `requireDb().withSession("first-primary")` in the inspected AI request paths.
- AI task creation is session-bound through `createSessionBoundAiTask`; browser input selects a registered capability and a constrained optional order ID, not an arbitrary actor or tenant.
- The action-command registry is empty in the inspected source. Manifest validation returns `dispatchable: false`; the execution-plan validator returns `dispatchable: false`; current authorization rejects `mode === "execute"`.
- Approval consumption is a persisted evidence/state transition, not a business-command dispatcher. The inspected approval transition module documents this boundary explicitly.
- No generic business dispatcher was identified in the inspected composition-root imports or route call sites. This statement is scoped to those inspected files, not a repository-wide absence proof.

## Route/UI consumers directly observed

| Route | Direct API dependencies | Purpose |
|---|---|---|
| `src/routes/ai.tsx` | `getAccount`, `readAiCommerceResource`, `prepareAiSupplierWorkspace`, `listMyAiTaskRuns`, `listMyAiTaskStateEvents`, `getMyAiTaskResult`; direct capability-registry read | Authenticated read/prepare workspace and own task history/result/event views |
| `src/routes/admin.approvals.tsx` | `approveAiTask`, `listPendingAiTaskApprovals` | Administrative approval queue |
| `src/routes/admin.ai-tasks.index.tsx` | `listRecentAiTasks` | Administrative task index |
| `src/routes/admin.ai-tasks.$taskId.tsx` | `getAiTaskAudit` | Administrative task audit detail |

The inspected route modules call the server-function exports directly. No route-level import of D1 ledgers or workflow persistence modules was observed in these four files.

## Current closure classification

1. **Confirmed:** one primary server composition root for the inspected AI server-function surface: `src/lib/api/commerce.functions.ts`.
2. **Confirmed:** four route modules directly consume the AI workspace/approval/audit APIs as listed above.
3. **Confirmed:** the public AI workspace directly reads the capability registry for capability presentation; server authorization remains in the server-function path.
4. **Not proven:** that no other source file imports an AI module through an alias, barrel, re-export, wrapper, generated route artifact, test helper, script, or dynamic import.
5. **Not proven:** that all references across the complete 1,321-file repository tree were semantically inspected. A GitHub code-search attempt for the import path returned zero results and is not treated as evidence of absence or as a reliable branch-scoped search.
6. **Not proven:** client/server bundle isolation, TanStack Start transport parity for every AI server function, or runtime authorization equivalence.
7. **Not verified:** current production D1 migration application state or live task/approval/manifest/plan data.

## Required next proof work

- Complete a branch-pinned source scan of all tracked source, config, test, and script files for AI imports and symbol references, including aliases/re-exports and dynamic import forms; retain the scanned path set and exact HEAD.
- Reconcile every discovered consumer to this composition-root map and classify production, test-only, tooling, generated, and documentation references separately.
- Inspect complete handler bodies for the nine AI exports and map each endpoint to caller-controlled inputs, session/role/owner checks, D1 reads/writes, return DTO, replay/recovery behavior, and relevant migration guards.
- Add or verify an automated architecture contract that rejects route/component imports of D1 AI ledgers and rejects any new business dispatcher or executable capability without an explicit reviewed architecture change.
- Keep command execution disabled until global caller closure, transport/client-isolation proof, adversarial D1 behavior tests, exact-head CI, and production migration-state evidence are all complete.

## Change and verification status

- Documentation/source inspection only.
- No runtime source, migration, schema, capability, financial policy, ledger, deployment, or public surface changed.
- No tests, typecheck, build, or production D1 inspection were run in this pass.
- This pass does not authorize AI command execution or adapter extraction.
