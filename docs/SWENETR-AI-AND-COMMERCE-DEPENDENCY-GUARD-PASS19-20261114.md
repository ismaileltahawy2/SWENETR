# SWENETR AI and Commerce Dependency Guard — Pass 19 (2026-11-14)

## Change

Added `tests/ai-module-boundary.test.ts` with two source-level architecture contracts:

1. Recursively scans tracked route and component source files (`.ts`, `.tsx`, `.js`, `.jsx`) and rejects imports resolving to `src/lib/ai/*`, except the documented pure `@/lib/ai/capability-registry` presentation import in `src/routes/ai.tsx`.
2. Recursively scans `src/lib/commerce/*` and rejects imports resolving to `src/lib/ai/*`.

The import matcher covers static `from` imports, side-effect imports, and literal dynamic `import(...)` specifiers. Relative imports and the configured `@/` source alias are resolved against the source tree.

## Why this guard exists

- AI task/result/approval/manifest/plan ledgers are server-side workflow infrastructure, not route/component dependencies.
- The UI may render the pure capability registry for presentation; server-side authorization remains authoritative.
- Commerce domain/query/writer modules own commercial behavior and must not depend on agent orchestration.
- This guard makes the reviewed dependency direction fail the test suite if a future change introduces a direct forbidden import.

## Explicit limitations

- This is a source-level import guard, not a complete TypeScript compiler/bundler dependency graph.
- Computed dynamic imports, arbitrary custom aliases, package export indirection, generated code, reflection, and runtime loading are not proven absent.
- The test was added but has not been executed locally or by a verified exact-head CI result.
- It does not prove client bundle isolation or TanStack server-function transport behavior.

## Verification and safety

- The test is included by the existing `bun test tests/*.test.ts` command according to `package.json`.
- No production runtime, migration, schema, capability, financial policy, ledger, deployment, or public surface changed.
- No test/build/typecheck was run in this pass.
- The guard does not enable AI command execution and does not authorize adapter extraction.
