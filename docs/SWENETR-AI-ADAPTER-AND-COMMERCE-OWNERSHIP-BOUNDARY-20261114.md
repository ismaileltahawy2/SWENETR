# AI Adapter and Commerce Ownership Boundary Audit

Date: 2026-11-14
Scope: static source inspection of the AI capability registry, task/approval/result modules, the nine AI-support server functions in `commerce.functions.ts`, and focused AI tests.

## 1. Architectural boundary

The AI subsystem is an orchestration, read-projection, preparation, task-lifecycle and human-approval evidence layer. It is not an independent commerce command authority.

The reviewed AI modules do not import the commerce API composition root or commerce write modules. `commerce-read-projections.ts` imports commerce query result types only and projects allowlisted fields. Task, result, approval, manifest and execution-plan ledgers persist AI workflow evidence in their own AI tables; those writes do not establish authority to mutate orders, inventory, commissions, referral entitlements, Association, TAHAWY or currency ledgers.

The commerce domain remains the owner of commerce reads/writes and must remain the sole authority for any future commercial execution command. An AI task approval is evidence of human approval for a task-bound action manifest, not a substitute for domain authorization, current resource validation, idempotency, accounting guards or a commerce writer.

## 2. Capability registry and execution posture

- Capability modes are `read`, `prepare`, and `execute`; risk classifications are low/material/critical.
- Every capability currently declares `executionEnabled: false`.
- The current read capabilities are the only type accepted by `readAiCommerceResource`.
- `supplier.workspace.prepare` is the one preparation capability found in the registry; it is not a supplier offer, inventory, purchase-order or fulfillment command.
- Registry authorization rejects a selected capability when execution is enabled or the mode is execute; this is a fail-closed posture, not a promise that future execution will be automatically safe.
- The action-command registry is currently an empty object typed against the command definition. There is no registered executable commerce command in the inspected source.

## 3. Nine AI-support server-function responsibilities

| Server function | Boundary and side effect |
|---|---|
| `readAiCommerceResource` | Authenticated human read adapter. Requires first-primary D1, validates read capability, actor role and resource ownership, authorizes the task envelope, records AI task lifecycle/result evidence, then calls existing commerce read queries and allowlist projections. It does not introduce a commerce write path. |
| `prepareAiSupplierWorkspace` | Authenticated supplier-only preparation flow. Validates supplier identity, tenant/resource scope and prepare mode; persists AI task/result lifecycle. Returned content explicitly states supplier offer and inventory ownership contracts are not implemented. |
| `approveAiTask` | Privileged human approval-evidence command. Requires actor ID to match configured `SWENETR_ADMIN_USER_ID`, checks task/manifest/resource binding and records immutable approval evidence. It does not execute the approved commercial action. |
| `listMyAiTaskRuns` | Authenticated principal/tenant-scoped AI task read. |
| `listMyAiTaskStateEvents` | Authenticated principal/tenant-scoped AI task event read. |
| `getMyAiTaskResult` | Authenticated principal/tenant-scoped result read with envelope and persisted-scope validation. |
| `listPendingAiTaskApprovals` | Privileged admin-only approval queue read; checks configured admin identity and evaluates manifest/capability/command eligibility for display. |
| `getAiTaskAudit` | Privileged admin-only audit read over task, state, approval, manifest, plan and result evidence. |
| `listRecentAiTasks` | Privileged admin-only cross-tenant AI task index read. |

All nine handlers use first-primary D1 and resolve the current actor on that same handle. The first two are task/read-preparation adapters; the next is approval evidence; the remaining six are task/approval/audit read surfaces.

## 4. Human approval is not execution authorization

The approval path has distinct stages:
1. Admin identity gate in the server handler using `SWENETR_ADMIN_USER_ID`.
2. Exact task-envelope and action-manifest lookup and resource binding checks.
3. Task-bound approval preflight, including requester/approver separation and approval window/policy/digest constraints.
4. Immutable approval evidence persistence in `ai_human_approval_records`.
5. A separate consumption/transition module can validate persisted evidence and move an eligible AI task toward `executing`; this is AI workflow state, not a commerce mutation.

The existence of approval consumption or an `executing` task state does not enable capability execution. Domain-side authorization and a separately approved, source-backed commerce writer would still be required. No such executable command is registered in the inspected action-command registry.

## 5. Tests and coupling

- `tests/ai-task-result-api.test.ts` reads `commerce.functions.ts` and locates literal handler boundaries; moving handlers requires migrating those assertions with the implementation.
- `tests/ai-supplier-workspace-route-contract.test.ts` reads the route, API source and task factory to assert the supplier preparation wiring.
- `tests/ai-task-approval-authorization.test.ts` exercises pure task-bound approval preflight.
- `tests/ai-task-read-lifecycle.integration.test.ts` exercises task-state transition controls against a test SQLite schema.
- Other focused tests cover capability registry, task authorization, approval consumption/evidence, manifest, projections, task/result ledgers and recovery/replay.
- Test presence is not evidence that the suite has been run in this session. No tests were executed for this audit.

## 6. Required architecture rules

1. Keep AI orchestration and AI evidence ledgers separate from commerce domain command ownership.
2. AI read adapters may call commerce read queries and must pass through explicit allowlist projections; they must not return raw commerce records.
3. Supplier preparation remains preparation-only until a separately specified supplier commercial lifecycle exists.
4. Human approval evidence must never directly authorize a generic SQL mutation or bypass the relevant commerce command.
5. Any future execute capability requires a concrete registered command, explicit domain owner, authenticated actor/resource checks, fresh state validation, idempotency, transactional writer, readback/recovery, audit evidence and dedicated integration/security tests.
6. Preserve `executionEnabled: false` until that entire command contract and implementation are approved and verified.
7. When extracting server-function modules, migrate source-coupled API tests in the same change; re-export facades alone will not satisfy tests that inspect literal handler bodies.

## 7. Evidence limitations

This is a focused source-boundary audit, not an exhaustive scan of every AI-related SQL statement, migration trigger, runtime environment or all possible import paths. It does not establish deployed D1 state, production execution behavior, or test success. No runtime, schema, migration, financial policy or ledger behavior was changed.
