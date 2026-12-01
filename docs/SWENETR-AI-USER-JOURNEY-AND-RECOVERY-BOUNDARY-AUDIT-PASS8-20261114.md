# SWENETR AI User Journey and Recovery Boundary Audit — Pass 8
Date: 2026-11-14

## 1. Scope and evidence boundary

This pass maps the user-facing AI workspace, admin approval/audit screens, server-function entry points, idempotency replay, result recovery and timeout behavior against the control-plane boundary recorded in Pass 7.

Snapshot: branch `docs/core-architecture-boundary-map-20261114`, HEAD before this pass `4c08c3720e3f55c681d7885179b306125a08ea8c`. Source files and relevant test sources were inspected. No UI/runtime code was changed and no test/build was run.

## 2. User-facing AI workspace

Route: `src/routes/ai.tsx`.

The workspace is explicitly titled “مساعد العمليات الذكي” and describes the available work as read and prepare tasks, with each task and result written to an audit ledger. It derives the visible action cards from `listAgentCapabilities()`, filtered by the authenticated account role. The server remains the authority for identity and permissions; the page itself states that selection in the UI does not grant access.

Current visible capabilities:
- Public catalog projection read.
- Public merchant directory read.
- Public aggregate platform statistics read.
- Customer's own order list and customer-visible order timeline.
- Merchant's own order list and customer-visible order timeline.
- Merchant's own inventory projection.
- Supplier workspace metadata preparation only; it does not create offers or stock.

The UI submits only registered capability IDs and a request ID. Order timeline reads additionally submit the requested order ID, which is bound into the idempotency request key. Supplier preparation uses a separate server function. The page exposes task history, stored-result retrieval and state-event history. It does not present an execute-mode business operation.

## 3. Admin approval and audit journey

Routes:
- `src/routes/admin.approvals.tsx`
- `src/routes/admin.ai-tasks.index.tsx`
- `src/routes/admin.ai-tasks.$taskId.tsx`

The pending-approval API requires the configured `SWENETR_ADMIN_USER_ID` and a matching authenticated session, then reads only tasks in `awaiting_approval` with mode `execute`, a persisted manifest and no persisted approval. It revalidates the manifest digest and checks for a registered execute capability and matching command before setting `approvalEligible`.

The approval page displays the proposed payload, manifest digest, resource, policy version and expiry. When no command/capability binding exists, it explicitly explains the blocker and disables the approval button. With the current empty command registry and read/prepare-only capability registry, no current proposal is eligible for approval through this path.

If a future proposal becomes eligible, the UI calls `approveAiTask`. That server function rechecks the configured admin identity, exact task/resource/policy binding, persisted manifest and approval window, then records immutable human approval evidence. The UI's success message explicitly says that approval was recorded but the commercial action was not executed. There is no UI claim that approval itself performs the action.

The task audit screen displays task envelope, state events, manifest, approval record and consumption timestamp when present. It is an audit view, not an execution console.

## 4. Request identity, replay and ambiguous transport

The AI workspace keeps a stable request ID per capability (and per exact order ID for timeline reads). On an ambiguous network exception, it retains the same key and tells the user to retry using that key. This prevents a lost response from automatically creating a second logical task.

The replay contract is stricter than task ID alone:
- Authenticated principal and tenant must match.
- Request key and capability must match.
- Resource-scoped order timeline reads must match the exact order ID.
- The persisted task envelope must match.
- Only a completed, stored, permitted result is replayed.
- In-progress tasks are not replayed as completed results.
- Prepare replay accepts metadata-only preparation output and rejects business payload output.

Source-level tests cover changed envelopes, cross-principal/tenant replay, changed capability, changed order ID, in-progress tasks and prepare-output restrictions. These test sources were inspected, not executed.

## 5. Result persistence and recovery

The read/prepare path persists a bounded task result before the final successful task-state transition. If the result write succeeds but the final state transition is interrupted, `task-result-recovery.ts` reloads the exact task/result, validates principal, tenant, capability, mode, resource and request identity, and repairs only the final ledger transition.

Recovery deliberately does not call the read/prepare adapter again. It cannot repeat the external/domain read or supplier preparation. Concurrent recovery attempts converge through optimistic state/version transitions and database guards.

`task-timeout.ts` expires only abandoned read/prepare tasks for which no result has been persisted and the deadline has elapsed. It excludes execute tasks because a side effect could have an unknown outcome. This exclusion is a critical invariant: an uncertain execution must never be blindly timed out and retried as if nothing happened.

Tests inspected:
- `tests/ai-task-result-recovery.test.ts`: persisted-result recovery, recovery from dispatched, concurrency convergence, metadata-only supplier preparation, exact order resource, wrong idempotency/principal, accessor-safe validation and timestamp validation.
- `tests/ai-task-result-replay.test.ts`: exact completed replay, envelope/principal/tenant mismatch, in-progress rejection, exact resource binding and prepare output restrictions.
- `tests/ai-task-read-lifecycle.integration.test.ts`: integrated read-result persistence and terminal success, plus an execute-task transition guard case.
- `tests/ai-capability-registry.test.ts`: read/prepare-only registration, role/resource/tenant enforcement and critical capability denial.
- `tests/ai-action-manifest.test.ts`: empty command allow-list and strict proposal digest/resource/capability checks.
- `tests/ai-approval-consumption.test.ts`: legacy caller-supplied approval tuples rejected without ledger mutation.

## 6. User journey truth table

| Journey | Current state | Boundary |
|---|---|---|
| User starts a public or own-account read | Available | Authenticated/session and capability scope checks apply; public projections remain allow-listed |
| User requests supplier preparation | Available | Metadata-only prepare; no offer, stock, order or commercial write |
| User views prior task/result/events | Available | Own principal/tenant scope; stored result is replayed, not regenerated |
| Network response is ambiguous | Recoverable | Same request key; no duplicate logical task |
| Result persisted but terminal transition interrupted | Recoverable | Ledger-only repair; adapter is not rerun |
| Abandoned read/prepare task expires without result | Recoverable | Deadline-guarded timeout |
| Agent proposes a future execute action | Infrastructure only | Manifest may be modeled, but current registry does not provide an executable command |
| Human approval | Infrastructure only / disabled in current UI | Requires eligible execute capability and command binding; approval records evidence only |
| Approval consumption to executing | Database transition exists | One-time immutable consumption plus trigger; no connected dispatcher in the inspected API composition root |
| Business command execution | Not available | No domain command adapter or execution dispatcher is wired |
| Financial settlement, reserve release, inventory/order mutation, publication or production deployment by AI | Denied / not implemented | Must remain under existing domain-owned writers and explicit release gates |

## 7. Architecture implications and next work

1. Keep the existing user-facing workspace read/prepare-only until a complete domain-owned execution slice exists.
2. Keep the approval screen disabled unless a command registry entry, execute capability and domain adapter are all present and independently validated.
3. Keep approval recording, approval consumption and business execution as three distinct events. Do not combine them into one generic “approve and execute” endpoint.
4. Keep result recovery separate from command retry. Read/prepare recovery repairs only persisted-result state; future command recovery must be command-specific and idempotent.
5. Before exposing any execute action in the UI, add its server capability, role/resource authorization, fresh version check, domain-owned atomic writer, idempotency/replay contract, audit events, recovery policy, migration guards and adversarial tests as one vertical slice.
6. Keep high-impact financial, identity, entitlement, owner-policy, public publication and production deployment operations hard-denied to general agents.
7. Add a UI contract test for the disabled approval state and the exact success wording (“approval recorded; no business action executed”) whenever the approval flow is changed.

## 8. Change and verification record

- Documentation/source/test-source inspection only.
- No UI, server-function, database migration, agent capability, approval behavior, business writer or deployment changed.
- No tests/build/CI command was run in this pass.
- Production D1 migration state and exact-head CI execution evidence remain unverified.
