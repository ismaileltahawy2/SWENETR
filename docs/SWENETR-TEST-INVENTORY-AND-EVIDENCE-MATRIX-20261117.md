# Current test inventory and no-test checkpoint — 2026-12-14

**Exact reviewed tree baseline:** `6d17d35d3635109e13f22d07a32f93cfab1e95c3` on `integration/issue-202-218-architecture-20261203`; recursive tree is not truncated.

- The complete recursive tree contains **305 files under `tests/`**, including **303 files matching `tests/**/*.test.ts`** and helper/fixture entry points.
- The broader repository contains **396 files under `src/`**, **427 under `packages/`**, **18 under `scripts/`**, **177 under `docs/`**, and **380 active numbered SQL migrations through prefix 0392**.
- Nine explicit no-test guards remain active across the seven GitHub Actions workflow files. No tests, lint, typecheck, build, D1, Worker, HTTP/RPC or Android verification have been run on the current review line after the latest source changes.
- Earlier run evidence remains attached only to its exact historical SHA. The 2,145 pass / 4 fail result on SHA `65dad202...` is a prior failure checkpoint, not the current head's result. The adaptation-scanner failure on `c42ccb9...` was a static-check false positive on a test's plain-text compatibility-facade inspection; the scanner was corrected later. The Android run failed downloading Bun before dependency installation or tests.
- The active stockout route source contracts include migration 0109's contiguous per-origin attempt and no-repeat-receiver guards; `tests/stockout-route-d1-result-envelope-contract.test.ts` now pins those rules and their sequential Worker RPC fixture sequence. The D1/Worker runtime harness remains authored-only and was not run.
- This inventory records structural presence, not test coverage, test pass rate, or implementation completeness. The static review remains open; do not remove the hold until all source, route, migration, harness and documentation defects are reconciled and the owner authorizes verification.

---

# Historical test and acceptance inventory snapshot — 2026-12-07 (superseded)

**Audited source/test SHA:** `d9f36bd25cf2a32b16dfa53fabfaf1d34ab9ddcd` on `integration/issue-202-218-architecture-20261203`.

- The current integration tree contains **246** `tests/*.test.ts` files (the `tests/` subtree has 248 entries including helper/fixture paths). The full source/package test inventory is larger than the historical 2026-11-17 classification below.
- Major test families present: agent control plane / mission and effect lifecycle; commission engine / payer snapshots / pending vault / canonical journal; referral V2/V3/V4; Association and Budget Surplus; TAHAWY and compensation; currency registry / precision / FX display; commerce order / fulfillment / cancellation / stock concurrency; canonical product identity / stockout routes; UI, authorization and HTTP/RPC security.
- Exact full-suite evidence on the preceding SHA `65dad20220c0dba39ef1a5680c538fa7f0399b47`: **2,145 passed / 4 failed / 2,149 total** across 246 files. The four failures were in mission-cancellation finalization. The same run's UI contract, adaptation contract, lint and typecheck steps passed; downstream FNF, FNF React, Quanta, D1, rollback, backup/restore, Worker, transport, currency, security and production-build steps were skipped.
- Root cause: the quiescence snapshot uses migration 0214's `agent_mission_cancellation_source_revisions`; request-creation race checks use migration 0216's separate `agent_mission_cancellation_request_source_revisions`. An intermediate migration 0337 incorrectly crossed the two revision domains and has been removed from the active tree. Tests now assign distinct values to both domains and verify that finalization uses the 0214 quiescence counter.
- CircleCI `ci/circleci: verify` reports SUCCESS on the corrected source/test SHA `d9f36bd...`. At audit time no GitHub Actions run was returned for this exact SHA; the Android/DroidRunner exit-code-0 result is also not established. Therefore the test suite and acceptance ladder remain **NOT ACCEPTED** until exact-head re-execution.
- The active DroidRunner workflow is configured to run the complete suite on Android ARM64 with a 15-second per-test deadline; the deadline is platform configuration, not permission to skip slow tests.
- The dedicated local D1 harness remains a separate gate. SQLite tests and source-contract tests do not establish Wrangler/D1 trigger compilation, populated upgrade, rollback, backup/restore, Worker transport or real concurrency.
- No test bypass, test deletion, relaxed expected result, production D1 write, deployment or financial activation is authorized as a way to close these defects.

## Required acceptance order

1. Focused migration-0214/0216 revision-domain tests and all four mission-finalization regressions.
2. Complete Bun suite: all 246 test files, zero failures.
3. FNF, FNF React and Quanta package suites.
4. UI/adaptation contracts, lint and typecheck on the same SHA.
5. Clean and populated D1 replay, repeat-apply idempotency, foreign-key integrity, effective trigger/schema assertions, interrupted rollback and backup/restore.
6. Worker build/runtime, server transport, currency precision runtime, HTTP/RPC security and production build.
7. Android ARM64 DroidRunner/Termux complete run with exit code 0.
8. Separate browser role journeys and hosted/production acceptance only after prior gates and explicit owner release approval.

---

# Current test inventory refresh — 2026-11-24 (reconciled)

Audited ref: fix/shared-commission-payer-split-20261124 @ bb58c5d1c0da1632fd250c22a4705b021b0e937b.

- Recursive tree contains 200 test files matching .test.ts, .test.tsx, .test.js or .test.mjs under tests/; the tests/ directory contains 217 paths including helpers and fixtures.
- The 155-test inventory and its family counts below are a historical 2026-11-17 classification; they are not current totals or proof of coverage.
- CircleCI on exact current PR #169 HEAD bb58c5d... reports SUCCESS: https://app.circleci.com/workflow/ed53a833-63b7-44f7-84f8-efd95f172d17/job/f247a904-ac54-493a-8240-f19ed1187534.
- CircleCI on underlying PR #97 HEAD 79c5168... reports FAILURE: https://app.circleci.com/workflow/7bc30007-fa41-4458-91b9-e2468f51dee9/job/15185c90-029e-4d36-ac01-d5d9f960c33c. Raw failure cause is not established. Do not transfer #169's green status to #97 or another SHA.
- An earlier PR #169 HEAD 982061a... reported failure; it was superseded by bb58c5d..., whose exact status is green. Preserve the former as historical CI evidence, not current branch status.
- No local Bun/Termux test execution is claimed by this inventory refresh. CI status alone does not establish which steps ran unless the job log/artifacts are inspected.
- Keep evidence categories separate: authored source, executed unit/source tests, SQLite integration, local D1, Worker/RPC, browser E2E, hosted D1 and production acceptance. Test-file counts are not pass rates or coverage percentages.

---
---

# SWENETR — Test Inventory and Evidence Matrix
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Inventory HEAD:** `1f3aa0a0856fb100cb6ab4fe037ef58c36bb6656`  
**Method:** Recursive tree inventory plus filename-family classification. This records test assets and intended coverage areas only; it does not claim that any test passed.

## 1. Inventory

- 155 files matching `tests/*.test.ts` at the inventory HEAD.
- 1 helper source: `tests/helpers/apply-test-migration.ts`.
- 1 checked-in fixture: `tests/fixtures/cbe-official-rates-normalized-20261107.html`.
- The directory contains 159 paths total when helper/fixture directories and files are included; do not report that as 159 test files.
- Prior source-to-source comparison counts were recorded against an earlier commit. This 155 count is the current dated branch-tree inventory at the SHA above.

## 2. Coverage families (overlapping filename filters)

| Family | Matching test files | Representative coverage areas |
|---|---:|---|
| Commerce / orders / commission / referral / Association / surplus | 72 | Order snapshots, pricing, idempotency, fulfillment, reserves, referral attribution, V3, Association and Budget Surplus |
| Agent control plane / credentials / missions / effects | 41 | Grants, approval, lease fencing, task lifecycle, reconciliation, cancellation, verifier and secret quarantine |
| Schema / migration | 20 | Migration guards and selected populated-upgrade/schema invariants |
| TAHAWY / aggregation | 11 | Exact units, source context, claim/reversal, FX and V3 hold/settlement |
| UI / route contracts | 9 | Landing, dashboard attribution, role/reviewer and stockout UI contracts |
| Stockout / routing | 7 | Route eligibility, episode/restock, journey snapshot, attribution and storefront contract |

**Counts overlap:** a test may belong to several families (for example, a V3 stockout/eligibility migration test). Do not sum these rows to obtain a total.

## 3. Important test assets observed

- `tests/schema.test.ts`: migration filename/order and schema contract assertions.
- `tests/commerce-ledger-sqlite.test.ts`: SQLite ledger/transaction regression coverage.
- `tests/referral-v3-fulfillment-settlement-sqlite.integration.test.ts`: SQLite integration path for V3 fulfillment settlement.
- `tests/order-stock-concurrency.test.ts` and `tests/order-placement-idempotency.test.ts`: stock and order retry/concurrency contracts.
- `tests/registration-referral-weighting.test.ts` and `tests/registration-tree-weighting-version-migration.test.ts`: arithmetic and version-snapshot coverage.
- `tests/agent-secret-quarantine-cleanup-lease.test.ts`, `tests/agent-lease-fencing.test.ts` and related agent tests: lease and secret-cleanup behavior.
- `tests/landing-contract.test.ts` and `tests/merchant-dashboard-attribution.test.ts`: source/UI contracts, not full browser acceptance.

## 4. Evidence ladder — do not conflate

| Evidence level | What it proves | Current status in this work pass |
|---|---|---|
| Test source exists | A test was authored | SOURCE-OBSERVED |
| Pure unit test executes | Helper behavior for covered inputs | NOT RUN in this pass |
| Static source/SQL contract test executes | Expected text/SQL fragments remain present | NOT RUN in this pass; does not prove runtime behavior |
| SQLite integration test executes | Covered SQL transaction behavior in its configured SQLite environment | NOT RUN in this pass |
| Local D1 migration replay | Migration runner order and D1-compatible behavior on isolated database | NOT RUN |
| Worker integration | Actual Worker bindings, request context and D1 behavior | NOT RUN |
| Browser E2E | Authenticated role journey and rendered interaction | NOT RUN |
| Hosted/production verification | Exact deployed bindings/data and production behavior | NOT AUTHORIZED / NOT PERFORMED |

## 5. Known gaps against the architecture

1. The new owner-directed referral allocation schedule is not fully specified; tests cannot be treated as policy approval. Current order writer persists tree V2 (4:2:1); exact fourth beneficiary weight in the owner example remains unresolved.
2. V3 source tests still need an explicit negative contract for any unauthorized customer-side beneficiary and exact proof of the customer-side 10% qualifying event.
3. Full 234-file migration replay and FK verification remain separate from migration filename/SQL-fragment tests.
4. `updateOrderStatus` cross-context atomicity requires independent D1 integration/concurrency evidence, not only static source checks.
5. Stockout referral retry after an uncertain response needs a stable client intent key and a replay test using the same key.
6. Supplier onboarding, customer order history, returns/disputes and full localization need browser journey acceptance.
7. Accessibility/visual QA for RTL/LTR and responsive states is not established by the current filename inventory.

## 6. Current CI and execution state

- Source inventory snapshot: `1f3aa0a0856fb100cb6ab4fe037ef58c36bb6656`.
- CircleCI combined status on that snapshot: **pending** at the time of the check.
- GitHub Actions workflow runs associated with that snapshot: none returned by the available commit workflow-run query. The documentation-only commits after this snapshot require their own exact-SHA status check.
- No Bun test, lint, typecheck, build, SQLite suite, D1 replay or browser test was triggered by this inventory.

## 7. Status

- **INVENTORIED:** 155 test source files and key helper/fixture paths.
- **CLASSIFIED:** overlapping test families by filename.
- **NOT RUN:** all tests in this pass.
- **NOT PROVEN:** test quality/completeness, migration replay, hosted D1, Worker behavior, browser acceptance, legal/security readiness.
- **NO MUTATION:** no source, migration, database, deployment, financial state, Trade or Network source changed.

## 8. Validation pipeline and local D1 safety harness (source inspection)

### Package scripts
- `bun run test`: executes `bun test tests/*.test.ts`.
- `bun run test:d1:local`: executes `scripts/test-d1-local.sh`.
- `bun run build`: UI contract check, route generation, TypeScript check and Vite build.
- `bun run lint`, `bun run typecheck`, `bun run check:ui`, `bun run check:adapted` are separate validation steps.
- Worker diagnostics include `build:cloudflare`, `check:server-transport`, `test:currency-precision-runtime` and `test:http-rpc-security` on the configured branch filter.

### Local D1 harness safeguards
The inspected `scripts/test-d1-local.sh` pins `wrangler.d1-test.jsonc`, database name `swenetr-d1-test-only`, a zero placeholder database ID and `migrations_dir=migrations`. It verifies every Wrangler D1 command contains `--local` and rejects `--remote` / `--preview`; it applies migrations twice, reads Wrangler's `d1_migrations` ledger, compares the exact checked-in filenames, and smoke-checks selected columns/tables/triggers/views. This is a useful local D1 gate, but it has not been run in this pass.

### SQLite-vs-D1 distinction
`tests/helpers/apply-test-migration.ts` contains a Bun SQLite-only compatibility shim for migration 0133: it temporarily detaches external triggers whose SQL references `commission_allocations`, applies the rebuild transaction, and restores the exact stored trigger SQL. This is test-harness behavior, not production migration logic and not proof of Wrangler/D1 behavior. The dedicated local D1 harness remains necessary.

### CircleCI execution order
The inspected `.circleci/config.yml` pins Bun 1.4.4 and runs frozen install, UI contract, adaptation contract, lint, typecheck, CircleCI Smarter Testing, the full `bun run test`, `bun run test:d1:local`, selected Worker diagnostics, and production build. A current `pending` status does not prove any of those steps have completed.

## 9. D1 harness hardening added after trigger-lineage review

The local-only `scripts/test-d1-local.sh` was updated to add two post-migration evidence checks:

- Query `pragma_foreign_key_check` through a single-row CASE expression and fail unless the result is `FOREIGN_KEY_CHECK_OK`. This makes foreign-key violations a visible test-harness failure rather than relying on a bare PRAGMA result inside a migration.
- Inspect effective `sqlite_master.sql` for the reserve terminal guard and stockout notification identity guard, asserting both released/reversed terminal protection, commission-allocation V2 identity/financial immutability, and route-scoped stockout notification identity immutability. This catches same-name `CREATE TRIGGER IF NOT EXISTS` collisions that a trigger-name-only check would miss.

The script was source-edited only. It has **not** been executed, and no local/remote D1 database was created or changed. Shell syntax, Wrangler output formatting and D1 table-valued PRAGMA behavior remain unverified until the local harness runs.


### Additional D1 effective-trigger assertions

The local-only D1 harness now also checks the final stockout notification audit-field guard for both old/new route-linked stockout classification and immutable message content. These checks remain source-edited but unexecuted; no CI or local test success is claimed.

## 10. Stockout journey schema and evidence-boundary assertions (2026-11-18)

`scripts/test-d1-local.sh` now contains additional post-migration assertions for:
- Journey session/hop/event table constraints: non-empty unique idempotency keys, one ordered hop per journey, unique route/predecessor, unique append key, maximum four hops, valid snapshot JSON, and a 64-character lowercase hexadecimal snapshot digest.
- The final effective 0136 session/event/hop transition and append-only guards, including cancellation-before-allocation and fulfillment bound to the same order, allocation, journey, terminal hop and snapshot digest.
- The foundational 0120 route-intent and fulfilled-evidence triggers, including pending-order/route/idempotency binding, immutable intent identity, fulfilled order/allocation/intent binding and no-delete guards.

**Evidence classification:** these are static assertions added to the local D1 harness; they have not been executed. They do not establish a successful migration replay, D1 transaction behavior, or end-to-end fulfillment. Current branch CI status must be checked on the exact head SHA; `pending` is not a pass.