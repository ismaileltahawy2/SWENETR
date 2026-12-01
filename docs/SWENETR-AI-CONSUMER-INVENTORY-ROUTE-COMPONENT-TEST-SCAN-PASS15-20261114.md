# SWENETR AI Consumer Inventory — Route, Component, Test and Support-Code Scan — Pass 15 (2026-11-14)

## Source snapshot and method

- Repository: `ismaileltahawy2/SWENETR`
- Branch: `docs/core-architecture-boundary-map-20261114`
- Inspected source snapshot: `8635b9b2daccb232d86ae14e9d4eba158ea316dc`
- Enumerated the recursive Git tree, then fetched and inspected the tracked route/component source files, non-AI support modules, component barrels, and the 37 AI/task/approval/capability-named test files.
- This is a bounded path-family scan. It is not a proof of every tracked file's semantic contents or every possible dynamic/runtime reference.

## Route and component scan

- Enumerated 129 tracked route/component paths in total, including UI primitives and barrel files.
- Inspected all 47 route files and non-UI component TSX source files in the bounded set; no component outside the already-mapped AI routes imported an AI library module or called an AI task endpoint.
- The one non-AI component API import found was `src/components/public-page.tsx` → `submitPublicMessage`; it is unrelated to AI orchestration.
- Confirmed direct production route consumers remain:
  - `src/routes/ai.tsx`: capability registry presentation plus authenticated AI workspace/history/result/event APIs.
  - `src/routes/supplier.tsx`: `prepareAiSupplierWorkspace` only; supplier preparation remains a preparation workflow, not a supplier write or commerce execution path.
  - `src/routes/admin.approvals.tsx`: pending approval queue and approval evidence API.
  - `src/routes/admin.ai-tasks.index.tsx`: administrative task list.
  - `src/routes/admin.ai-tasks.$taskId.tsx`: administrative task audit.
- No other route/component AI caller was observed in this inspected set.

## Support-code and barrel scan

Inspected 17 non-AI support modules covering the app layout, hook, auth routing, server bindings, config, server entry, security headers, error handling and utility modules. No AI-library import or AI task API call was found.

Inspected all 15 non-UI component `index.ts` barrels. No AI-library import or AI task API re-export was found.

The scan did not fetch every commerce module, every generated artifact, or every configuration file. Those remain explicit residual scope.

## AI-named test inventory

The tracked tree contains 37 test files with AI/task/approval/capability/execution-related names. Their roles are:

1. **Direct unit/integration tests of AI modules:** import specific `src/lib/ai/*` contracts, policy functions, ledgers, replay/recovery, approval and result helpers. These are test consumers of domain modules, not production entrypoints.
2. **SQLite/D1 migration-backed integration tests:** load migration SQL into isolated `bun:sqlite` databases and exercise AI ledgers/state transitions/results/approval flows. They do not call the production TanStack server functions as a running HTTP service.
3. **Source-contract tests:** read source text to assert architecture/route/API contracts. Confirmed source readers include:
   - `tests/ai-task-result-api.test.ts`: reads `commerce.functions.ts`, `routes/ai.tsx`, and state-event query source.
   - `tests/ai-supplier-workspace-route-contract.test.ts`: reads `commerce.functions.ts` and `server-task-factory.ts`.
   - `tests/ai-workspace-order-timeline-ui.test.ts`: reads `routes/ai.tsx`.
   - `tests/ai-task-result-display.test.ts`: reads `routes/ai.tsx` and the capability registry.
   - `tests/ai-public-merchant-directory.test.ts`: reads source files for public AI projection contracts.
   - `tests/ai-d1-smoke-contract.test.ts`: reads the local D1 smoke script and migration SQL.
4. **Adjacent non-AI tests:** PDSE graph/evidence tests and TAHAWY source/claim tests appear in the path-name candidate set, but are not AI server-function callers.

The AI test set includes direct module imports and source-coupled tests; it does not establish transport-level request parity. The source-coupled tests must move with any future composition-root extraction rather than relying only on a compatibility re-export.

## Support scripts

No AI/task-named production script path was present in the tracked tree. The AI D1 smoke behavior is embedded in `scripts/test-d1-local.sh` and guarded by `tests/ai-d1-smoke-contract.test.ts`; the script itself was not re-fetched in this pass. PDSE verification scripts are separate architecture-document tooling, not AI agent dispatchers.

## Updated consumer classification

| Consumer class | Finding | Status |
|---|---|---|
| AI workspace route | Direct API + capability registry consumer | Confirmed |
| Supplier route | Prepare-only AI endpoint consumer | Confirmed |
| Admin approval/task routes | Admin queue/audit API consumers | Confirmed |
| Other inspected routes/components | No AI caller found | Bounded scan only |
| Component barrel re-exports | No AI re-export found | Confirmed for 15 inspected barrels |
| AI unit/integration tests | Direct AI module consumers | Confirmed |
| Source-coupled tests | Read composition root/route source | Confirmed |
| Scripts/config/generated references | Not exhaustively inspected | Open |
| Full repository alias/re-export/dynamic caller closure | Not proven | Open |

## Required next proof work

- Scan remaining tracked `src/lib/commerce/*` modules, generated route artifacts, scripts, configuration and test utilities for AI imports, endpoint references and re-export chains.
- Inspect every AI-named test's full source-coupled assertions before changing the composition root; preserve exact handler source contracts or migrate them with the extraction.
- Build a branch-pinned machine-readable caller manifest with path, symbol, import form, consumer class, and evidence line; validate it against the exact tree SHA.
- Add a durable architecture guard that prevents route/component imports of AI D1 ledgers and unreviewed dispatch-capability introduction.
- Keep AI business execution disabled. No extraction or command enablement is authorized by this inventory.

## Change and verification status

- Documentation/source inspection only.
- No runtime source, migration, schema, capability, financial policy, ledger, deployment, or public surface changed.
- No tests, typecheck, build, or production D1 inspection were run in this pass.
- This pass does not prove repository-wide global caller closure.
