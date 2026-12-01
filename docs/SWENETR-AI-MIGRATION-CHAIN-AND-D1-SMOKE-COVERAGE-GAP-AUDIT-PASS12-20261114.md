# SWENETR AI Migration Chain and D1 Smoke Coverage Gap Audit — Pass 12
Date: 2026-11-14

## 1. Scope and evidence boundary

This pass compares AI migration files 0185–0206 with the migration subsets loaded by AI SQLite tests and with the complete local D1 smoke script.

Snapshot: branch `docs/core-architecture-boundary-map-20261114`, HEAD before this pass `323c360044cda4f371126ff3f00700fe74fddd78`. Inspected the AI migration SQL files, `tests/ai-approval-task-transition.test.ts`, `tests/ai-task-state-ledger.test.ts`, `tests/ai-task-read-lifecycle.integration.test.ts`, `tests/ai-execution-plan.test.ts`, `tests/ai-task-result-ledger.test.ts` and `scripts/test-d1-local.sh`. No tests or migration commands were run.

## 2. Migration family and invariants

The AI migration family currently includes:

| Migration | Main responsibility |
|---|---|
| 0185 | Immutable one-time approval consumption ledger |
| 0186 | Task run and append-only state-event ledgers |
| 0187 | Legal state transitions, immutable task identity and event/state correspondence |
| 0188 | Approval consumption must bind to an awaiting-approval task; trigger advances task to executing and appends event |
| 0189 | Immutable task-result ledger and task-scope guard |
| 0190 | Persisted task validity-window guard for results |
| 0191 | Immutable human-approval evidence and consumption-to-record binding |
| 0192 | Immutable declarative execution-plan ledger; read/prepare-only plan guard |
| 0193 | Read/prepare terminal success requires persisted result |
| 0194 | Bounded read output guard |
| 0195 | Execution-plan task-mode, resource-version and unique-step guards |
| 0196 | Capability/resource pairing and timestamp consistency |
| 0197 | Execution-plan step-shape and timestamp guards |
| 0198 | Read/prepare expiry transition constraints |
| 0199 | Result requires active read/prepare task |
| 0200 | Timeout requires deadline expiry and absence of persisted result |
| 0201 action manifest | Immutable action-manifest ledger; approval and consumption must bind to manifest digest |
| 0201 completed-read output | Completed read must include output |
| 0202 | Completed read requires exactly one evidence record |
| 0203 | Output requires completed result status |
| 0204 | Successful read/prepare state requires persisted result |
| 0205 | New task runs must start queued at version zero |
| 0206 | Persisted result permits only the corresponding completion transition |

The two files sharing prefix `0201` have distinct full migration names. The test harness that sorts filenames lexically places `0201_ai_action_manifest_ledger.sql` before `0201_ai_completed_read_requires_output.sql`. Their inspected triggers are independent; no ordering dependency between those two files was identified in this source review. Keep both exact names in any migration ledger assertion.

## 3. Existing test migration coverage

| Test suite | Migration subset observed | Purpose / limit |
|---|---|---|
| `ai-task-read-lifecycle.integration.test.ts` | 0186, 0187, 0189, 0190, 0193 | Integrated task/result/success path and an execute-state bypass case; deliberately not the full approval/plan chain |
| `ai-task-state-ledger.test.ts` | 0186, 0187, 0189, 0190, 0193, 0198–0206 (including both 0201 files) | State/result/expiry/timeout guards; no approval manifest chain |
| `ai-approval-task-transition.test.ts` | 0185–0191 plus 0201 action manifest | Approval evidence, manifest binding and one-time consumption; does not load every later read/result/plan guard |
| `ai-execution-plan.test.ts` | Source-level contract and ledger checks; test file does not declare a migration list in its inspected source | Validates plan contract and selected SQL guard expectations; not a full migration-chain execution |
| `ai-task-result-ledger.test.ts` | No explicit migration filename list in inspected source | Tests result ledger and SQL guard behavior through its own fixtures/helpers; exact migration set not proven by the filename scan |

The focused SQLite tests are useful because they isolate individual invariants. They do not, by themselves, prove the complete ordered migration chain works together in the same D1 schema.

## 4. Full local D1 smoke script

`scripts/test-d1-local.sh`:
- Fails closed to the test-only Wrangler configuration and requires `--local`.
- Applies all configured D1 migrations twice and checks that the second application is a no-op.
- Reads `d1_migrations` and checks every checked-in `migrations/[0-9]*_*.sql` filename is recorded.
- Checks selected order/commission columns and triggers.
- Checks stockout/restock/referral trigger names later in the script.

However, the script contains **no AI-specific schema or trigger assertions**: it does not query for `ai_task_runs`, `ai_task_state_events`, `ai_task_results`, `ai_action_manifests`, `ai_human_approval_records`, `ai_human_approval_consumptions`, `ai_task_execution_plans`, or their key triggers. Thus the migration ledger can confirm every migration filename was marked applied without this smoke script independently confirming the AI tables and critical guards exist in the final local schema.

This is a coverage gap in the smoke-check contract, not proof that the migrations fail.

## 5. Recommended additions to the local D1 smoke contract

Before enabling any AI execution command, extend the local D1 smoke suite to verify at least:

1. All seven AI ledger tables listed above exist after the full migration chain.
2. Critical task guards exist: queued/version-zero insertion, identity immutability, transition graph, state-event correspondence, result scope/window/output, timeout, and success-requires-result.
3. Approval guards exist: append-only approval/consumption, awaiting-approval binding, persisted approval evidence, one-time consumption, exact manifest digest, and consumption-to-executing lifecycle trigger.
4. Plan guards exist: read/prepare-only mode, capability/resource match, expected resource version, step uniqueness/shape, timestamp consistency and immutable plan.
5. A test-only transaction demonstrates invalid task state, fabricated state event, altered approval, duplicate consumption, manifest mismatch, executable plan and result-before-task-state are rejected.
6. The final D1 schema includes both distinct 0201 migration names in `d1_migrations`.

Keep these checks local-only and read-only with respect to any real account or production D1. Use a fresh test database or isolated transaction fixtures; do not add remote flags or production credentials to the script.

## 6. Architectural consequence

- Keep the focused unit/integration suites; they provide sharper diagnostics.
- Add a full-chain AI D1 smoke layer to prove migration composition and trigger presence.
- Do not treat “migration name recorded” as equivalent to “all intended schema guards verified”.
- Do not enable a command based solely on green unit tests; require exact-head full test suite, local full-chain AI smoke, and command-specific integration tests.
- Production D1 state remains a separate deployment verification gate.

## 7. Change and verification record

- Source and test-harness inspection only.
- No migration, test, smoke script, runtime, CI configuration or deployment changed.
- No local D1 migration was applied.
- No tests/build/CI command was run.
