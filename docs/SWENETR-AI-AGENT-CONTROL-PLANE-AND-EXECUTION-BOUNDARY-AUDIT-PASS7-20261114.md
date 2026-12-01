# SWENETR AI Agent Control Plane and Execution Boundary Audit — Pass 7
Date: 2026-11-14

## 1. Purpose and evidence boundary

This pass distinguishes the existing AI task/control-plane infrastructure from an actual agent capable of executing SWENETR business commands. It traces capability registration, task lifecycle, read/prepare adapters, action proposals, human approval, approval consumption and command dispatch boundaries.

Snapshot: branch `docs/core-architecture-boundary-map-20261114`, HEAD before this pass `86edf93aad47f9ccc7220f13d0b4e7ebbc91a6ad`. Direct source inspection covered `src/lib/ai/*`, the AI-related server-function sections/imports in `src/lib/api/commerce.functions.ts`, AI route modules, and migrations 0185–0201 plus 0203/0205. This is source inspection only. No AI task was created, no capability was executed, and no tests/build were run.

## 2. Current architecture classification

The repository currently contains an **AI control plane and read/prepare workflow**, not a generally executable autonomous-agent runtime.

### 2.1 Capability registry

`src/lib/ai/capability-registry.ts` registers the current catalog, merchant-directory, platform-stats, customer-order, merchant-order, merchant-inventory and supplier-workspace capabilities. Each registered capability sets `executionEnabled: false`. Registered modes are read or prepare; there is no registered execute capability.

The registry also explicitly denies high-impact capability IDs including money movement, reserve release, commission changes, entitlement changes, role grants, verification overrides, owner-policy changes, public publication, production deployment and audit-history deletion. Authorization requires authenticated actor, tenant scope, role, resource type and ownership/tenant match.

### 2.2 Task and read/prepare lifecycle

The exposed task creation handlers in `commerce.functions.ts` authorize read or prepare capability requests, persist an immutable task envelope and initial queued event, move the task through policy_checked, run the relevant read adapter or prepare-only profile review, persist a bounded result, and then record the task lifecycle result. Read results are explicitly marked `sideEffectsPerformed: false`. Supplier preparation reports unsupported offer/stock/order/commercial actions as blockers rather than performing them.

The task state ledger writes `ai_task_runs` and `ai_task_state_events` with an ordered D1 batch and optimistic version checks. Database migration 0187 independently validates the transition graph and event-to-current-state correspondence. Migration 0205 requires new task runs to begin queued at version zero. Result persistence and output guards bind results to persisted task identity/scope and permitted terminal/read states.

### 2.3 Action proposal and approval control plane

The action-manifest ledger persists an immutable, digest-bound proposal and returns `dispatchable: false`. Its source comment states that the capability registry has no execute capability. Migration 0201 binds a manifest to the exact persisted awaiting-approval task and requires human approval to bind to that manifest digest.

The admin approval handler in `commerce.functions.ts` verifies the configured admin identity, exact task scope, one-resource constraint, manifest digest and approval window, then records immutable human approval evidence. Migration 0191 independently validates the approval against the task and manifest and prevents update/delete. Approval is not a command execution.

One-time consumption is a separate action. `consumeApprovalAndAdvanceAiTask` validates persisted task, manifest and approval facts, then inserts one consumption row. Migrations 0185 and 0191 enforce one-time immutable consumption and exact approval/manifest correspondence. Migration 0188's AFTER INSERT trigger advances the matching awaiting_approval task to executing and appends its state event in the same SQLite statement transaction. The TypeScript helper's returned `state: "executing"` therefore depends on that database trigger; the helper itself issues only the consumption INSERT.

### 2.4 Execution plans and command registry

The execution-plan ledger stores immutable declarative plans and returns `dispatchable: false`. Migrations 0192 and 0195–0197 constrain those plans to read/prepare task modes, declared resources and expected versions, unique step IDs, known capability/resource pairs, bounded step shape and valid timestamps. A plan is not a SQL script or business command.

`src/lib/ai/action-command-registry.ts` is intentionally empty:
`AI_ACTION_COMMANDS = {}`.
Its command definition requires a payload schema, exact resource types, fresh resource-version validation and an explicit execution policy. Every command currently declares `executionEnabled: false`. The admin pending-approval projection computes `approvalEligible` only when both an execute-mode capability and a matching registered command exist. With the current empty command registry and no execute-mode registered capability, no task is presently eligible for business-command execution through this policy registry.

## 3. Integration findings

The API composition root imports task creation/transition/result helpers, read projections, action-manifest validation and human-approval recording. It does not import the standalone `persistAiActionManifest`, `persistAiExecutionPlan` or `consumeApprovalAndAdvanceAiTask` helpers. No business dispatcher or domain command adapter was found in the inspected AI registry/API source.

The approval endpoint requires a pre-existing manifest and records approval evidence. The separate consumption helper and lifecycle trigger are present, but their call path is not connected from the inspected API composition root. Therefore, the presence of approval-consumption code and an `executing` lifecycle state must not be described as an operational agent execution pipeline.

The current AI task API does expose read workflows and supplier prepare-only review. It also exposes administrative task/approval/audit views. These are meaningful infrastructure foundations, but they do not yet authorize agents to create products, alter inventory, accept/fulfill orders, settle commissions, release reserves, move money, change policy, publish the platform or deploy production.

## 4. Required architecture before any command execution

A future executable command must be added only through an explicit domain-owned vertical slice with all of the following:

1. A registered capability with an explicit risk class, permitted role, tenant/resource scope and execution mode.
2. A non-empty command registry entry with a strict Zod payload schema and fixed command identifier; free-form action strings must never be executable.
3. A domain-owned adapter that re-reads the authoritative resource on a first-primary session and checks ownership, tenant, status and expected version at execution time.
4. A domain-specific idempotency key and replay/readback contract that resolves ambiguous D1 acknowledgements without blind retry.
5. A human approval bound to the exact immutable action-manifest digest, resource identity/version, requester, approver, policy version and expiry.
6. A single-use approval-consumption transition whose database trigger and audit event are proven at the exact migration state.
7. A command-specific atomic write boundary and database constraints; no generic model-generated SQL, table name, arbitrary query or dynamic DML.
8. Before/after evidence, result projection, audit trail, failure/recovery semantics and explicit tests for replay, concurrency, authorization, stale version and lost acknowledgement.
9. A deny-by-default policy for critical financial, identity, publication and deployment operations. Owner-only actions remain separately protected and are not granted to an agent by registration alone.
10. A separately approved release gate before any production execution capability can be enabled.

## 5. Architectural decision

Keep the current separation:

- **Agent reasoning/planning:** may interpret intent and propose bounded work.
- **Capability authorization:** decides whether the task may read or prepare a specified resource.
- **Task ledger:** records workflow state and immutable evidence.
- **Action manifest:** describes a proposed action; it is not executable.
- **Human approval:** binds an authorized human decision to the exact manifest.
- **Domain command adapter:** not yet implemented/registered.
- **Execution dispatcher:** not present; do not invent a generic dispatcher or route around domain ownership.
- **Business ledgers:** remain exclusively under their existing commerce/finance domain writers.

Do not add a broad "agent can operate the whole platform" permission. Build future execution as narrow domain-owned capabilities, one complete vertical slice at a time, only after the above evidence is available. Continue current work on architecture and read/prepare control-plane proof without changing runtime behavior.

## 6. Change and verification record

- Documentation/source inspection only.
- No runtime TypeScript, migration, capability policy, business writer, agent command, dispatcher, ledger or deployment changed.
- No tests/build/CI execution was initiated by this pass.
- Findings are limited to inspected source and migration contracts; production D1 migration state is not verified.
