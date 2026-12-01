# SWENETR AI Module Dependency Layers and Compile-Time Guards Audit — Pass 10
Date: 2026-11-14

## 1. Scope and evidence boundary

This pass inspects all 28 TypeScript modules under `src/lib/ai/` on the current branch, classifies their imports and persistence responsibilities, and records compile-time safeguards that keep the initial agent architecture non-executable.

Snapshot: branch `docs/core-architecture-boundary-map-20261114`, HEAD before this pass `4c573cc6e94795820cf607dea3dda455db4292d3`. All 28 AI library module import lists were inspected directly. Selected module bodies were inspected for actual database access and command registration. This is a source-level static dependency audit; no TypeScript build, test, bundler graph or runtime import trace was run.

## 2. Dependency layers observed

### Layer A — Pure contracts, schemas and policy

Representative modules:
- `task-contract.ts`
- `task-result-contract.ts`
- `approval-contract.ts`
- `action-manifest-contract.ts`
- `execution-plan-contract.ts`
- `capability-registry.ts`
- `action-command-registry.ts`
- `plain-data-snapshot.ts`
- `task-action-digest.ts`
- `format-task-minor-currency.ts`
- `task-result-display.ts`
- `task-result-replay.ts`
- `task-authorization.ts`
- `task-bound-approval.ts`
- `task-approval-authorization.ts`

These modules are composed from Zod, types and other AI pure modules. They do not import the commerce API composition root or D1 runtime. They are suitable for deterministic unit testing and should remain free of request, database and UI dependencies.

### Layer B — AI persistence and workflow ledgers

Representative modules:
- `task-state-ledger.ts`
- `task-state-event-queries.ts`
- `task-result-ledger.ts`
- `task-result-readback.ts`
- `task-result-recovery.ts`
- `task-timeout.ts`
- `action-manifest-ledger.ts`
- `approval-evidence-ledger.ts`
- `approval-task-transition.ts`
- `execution-plan-ledger.ts`
- `approval-consumption.ts`

These modules receive a narrow D1 structural type (`Pick<D1Database, ...>`) and import pure AI contracts. They persist task/approval/manifest/plan evidence or perform guarded state transitions. They do not import commerce server handlers or domain write modules in the inspected source. Database triggers provide independent constraints beyond TypeScript preflight.

Notable boundaries:
- `task-result-ledger.ts` reloads the persisted task envelope and compares it with the submitted envelope before validating/persisting a result.
- `task-result-recovery.ts` imports only the task state transition and pure task/result contracts; it repairs ledger state, not domain work.
- `approval-task-transition.ts` reloads persisted task, manifest and approval, validates their binding and consumes approval by one INSERT; it explicitly does not dispatch a business action.
- `approval-consumption.ts` is a compatibility entry point that rejects caller-supplied tuples with `manifest_bound_path_required`.
- `execution-plan-ledger.ts` stores a declarative plan and returns `dispatchable: false`.

### Layer C — Commerce read projection boundary

`commerce-read-projections.ts` imports commerce query result types using TypeScript `import type` only. It converts the source query DTOs to explicit AI allow-list projections. It does not execute queries, import D1, or expose raw commerce rows.

The explicit projection functions omit private merchant/customer contact and ownership data from AI-facing order projections, and keep public merchant/platform results limited to their documented fields. The query modules remain the domain query owners; the AI projection module owns only the AI DTO contract.

### Layer D — Request/application composition

`src/lib/api/commerce.functions.ts` is the server-function composition root. It binds request/session identity, first-primary D1 context, rate limits, role/owner/admin authorization, capability checks, domain query calls, task ledger writes and result projections. Routes invoke these server functions rather than importing D1 or ledger modules directly.

This layer should remain the only place where a user-facing AI request is converted into an authenticated application workflow. Domain reads/writes should continue to be invoked through their domain-owned adapters and not through model-generated names or SQL.

### Layer E — Route/UI

`src/routes/ai.tsx` provides the read/prepare workspace and task history/result/event UX. Admin routes provide approval queue and immutable task audit views. They consume server-function outputs and do not directly import AI ledger persistence functions.

## 3. Dependency direction

The inspected source supports this intended direction:

```text
Route / UI
   |
   v
Server-function composition root
   |                 \
   v                  v
AI application     Commerce domain query/write owners
workflow/ledger    (only through explicit domain contracts)
   |
   v
Pure AI contracts / capability policy / digest / validators

Database migrations and triggers independently constrain ledger and domain writes.
```

No circular import was identified in the inspected 28-module AI library import graph. This is a source-import inspection conclusion, not a full TypeScript module-graph or bundler verification.

## 4. Compile-time fail-closed guards

Two important types currently make executable registration impossible without an explicit source-contract change:

- `AgentCapability.executionEnabled: false` in `capability-registry.ts`.
- `AiActionCommandDefinition.executionEnabled: false` in `action-command-registry.ts`.

The capability registry is typed so every registered capability is disabled for execution. The command registry is an empty object satisfying the command-definition record type, and its interface fixes `executionEnabled` to literal `false`. This means a future command cannot simply be inserted with `executionEnabled: true`; the compile-time contract itself must be deliberately redesigned and reviewed.

The runtime validators add further barriers:
- `server-task-factory.ts` only accepts registered read/prepare capabilities.
- `authorizeAgentCapability` denies unknown, disabled and hard-denied critical capabilities.
- `validateAiActionManifest` requires a registered capability and command binding but always returns `dispatchable: false`.
- `validateAiExecutionPlan` rejects execute operations and returns `dispatchable: false`.

These layers are intentionally redundant: a future feature must not accidentally gain execution merely because one guard is weakened.

## 5. Architecture strengths and remaining boundaries

Strengths observed:
1. Pure schemas/policies are separable from D1 persistence.
2. D1 ledger modules consume narrow database interfaces and persisted task envelopes.
3. AI read DTO projection is explicit and type-only coupled to commerce query DTOs.
4. The API composition root remains the request/session authorization boundary.
5. Database triggers independently enforce state, scope, immutability and evidence correspondence.
6. The empty command registry and literal-false types provide compile-time fail-closed behavior.

Open proof items:
- Run a real TypeScript/bundler dependency graph at exact PR HEAD to detect cycles, server/client leakage and accidental inclusion of D1 modules in client chunks.
- Complete all-repository caller/re-export closure for AI helpers; this pass inspected all AI module imports, not every external reference in all 388 source/test files.
- Confirm all route modules are server/client isolated as intended under the generated TanStack Start build.
- Verify production D1 has migrations 0185–0206 applied in the intended order; source presence alone does not prove deployed schema state.
- Add an architectural lint/check that prevents route modules from importing `src/lib/ai/*ledger` and prevents pure AI contract modules from importing D1, commerce API or runtime bindings.
- When a domain command is introduced, add a domain-owned adapter layer rather than allowing AI ledger modules to import commerce writers directly.

## 6. Recommended dependency guardrails

1. Pure AI contract/policy modules may import only pure AI modules, Zod and type-only domain contracts.
2. AI ledgers may import pure AI contracts and narrow DB interfaces; they may not import `commerce.functions.ts`, route modules or arbitrary domain writers.
3. Commerce query/write owners must remain authoritative for business facts and side effects.
4. Server-function composition owns session, actor, tenant and request context; never move request-global auth into pure modules.
5. UI modules may import server-function references and safe DTO types only; no direct D1 or server ledger imports.
6. Every future execute command must be a separate domain-owned adapter with its own schema, authorization, expected-version check, idempotency, atomic writer, recovery and test suite.
7. Keep compile-time literal-false guards until a specific vertical slice passes its approval gate; do not globally change them to booleans as preparatory work.

## 7. Change and verification record

- Static source import inspection of all 28 `src/lib/ai/*.ts` files and selected module bodies.
- No runtime, TypeScript type, migration, route, capability, command, domain writer or deployment changed.
- No tests/build/bundler graph or production D1 query was run.
