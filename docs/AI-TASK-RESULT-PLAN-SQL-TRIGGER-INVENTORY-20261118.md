# AI Task / Result / Plan SQL Trigger Inventory

**Date:** 2026-11-18  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Status:** Static inventory from migration source; no DDL or runtime changes.

## 1. Task-run and state-event boundary

| Migration | Trigger / object | Invariant |
|---|---|---|
| `0186_ai_task_state_ledger.sql` | `ai_task_runs`, `ai_task_state_events` | Task identity/envelope columns are immutable; state events are append-only; unique `(task_id, version)`. |
| `0187_ai_task_state_transition_guards.sql` | `trg_ai_task_runs_state_transition_guard` | Version increments exactly one and follows initial state graph; task rows cannot be deleted; each event must match current persisted state/version and prior event. |
| `0193_ai_read_prepare_terminal_success.sql` | Replaces state-transition guard | Adds direct `dispatched -> succeeded` for read/prepare only. |
| `0198_ai_read_prepare_expiry_transitions.sql` | Replaces state-transition guard | Adds queued/policy_checked timeout for read/prepare only after immutable envelope expiry. |
| `0200_ai_timeout_requires_expiry_and_no_result.sql` | `trg_ai_read_prepare_timeout_requires_expiry_and_no_result` | Timeout requires deadline reached and no result row. |
| `0204_ai_success_requires_persisted_result.sql` | `trg_ai_read_prepare_success_requires_result` | Read success requires `completed`; prepare success requires `needs_input`. |
| `0205_ai_task_runs_start_queued.sql` | `trg_ai_task_runs_must_start_queued` | Direct inserts must begin `queued`, version zero. |
| `0206_ai_persisted_result_completion_only.sql` | `trg_ai_persisted_result_allows_completion_only` | Once a success-qualifying result exists, only recovery-safe completion transitions are allowed. |

## 2. Result evidence boundary

| Migration | Trigger / object | Invariant |
|---|---|---|
| `0189_ai_task_result_ledger.sql` | `ai_task_results`, scope guard | One immutable result per task; tenant and task match; only read/prepare; evidence is a subset of persisted task resource scope; no side effects. |
| `0190_ai_task_result_persisted_window_guard.sql` | persisted-window guard | V1 result shape, valid evidence/warnings arrays, no side effects, producedAt inside immutable task window. |
| `0194_ai_task_result_output_guard.sql` | output guard | Output only for read mode; object/array; maximum 48,000 bytes. |
| `0199_ai_result_requires_active_task.sql` | active-task guard | Result insert only while task is `policy_checked` or `dispatched`. |
| `0201_ai_completed_read_requires_output.sql` | completed-read guard | Completed read must include output. |
| `0202_ai_completed_read_requires_exact_evidence.sql` | exact-evidence guard | Completed read requires exactly one evidence record. |
| `0203_ai_task_output_requires_completed_status.sql` | output-status guard | Output is forbidden unless status is completed. |

## 3. Execution-plan boundary

| Migration | Trigger / object | Invariant |
|---|---|---|
| `0192_ai_task_execution_plan_ledger.sql` | plan table/task guard/content guard/immutability guards | One immutable plan per task; task/tenant/policyVersion/time window match; V1 plan shape; read/prepare operations only; task capabilities and resources; dependency references and cycle check. |
| `0195_ai_execution_plan_integrity_guards.sql` | mode/resource-version/unique-step guards | Read/prepare only; exact expected resource version; unique step IDs. |
| `0196_ai_execution_plan_capability_resource_guards.sql` | capability-resource/timestamp guards | Capability maps to exact resource type; JSON createdAt equals indexed row timestamp. |
| `0197_ai_execution_plan_sql_shape_guards.sql` | step-shape/timestamp guards | Strict step field types and bounds; valid timestamp. |
| `0207_ai_execution_plan_capability_registry_parity.sql` | replaces content and capability-resource guards | Strict V1 top-level shape; capability mapping aligned to expanded registry; preserves dependency and scope checks. |
| `0208_ai_execution_plan_dependency_cycle_guard.sql` | replaces content and capability-resource guards | Corrects recursive cycle detection; retains V1 policyVersion, digest, scope, shape and capability constraints. |

## 4. Important findings / design constraints

1. V2 support is not a localized `INSERT` change. The task insert, persisted-envelope readers, result validators/SQL guards, plan validators/SQL guards and audit projections all currently assume V1 fields in distinct places.
2. Task identity immutability covers `envelope_json`, but the task row has no release ID/digest columns. A V2 policy pair can only become authoritative after an immutable release registry and exact pair verification are available at the SQL boundary.
3. Result rows are task-linked and their evidence is checked against `envelope_json.resourceScope`; they do not independently store policy provenance. That relationship can be retained for V2 only if the immutable task envelope itself is release-verified.
4. Result trigger `0190` requires `schemaVersion=1`. A V2 result contract therefore needs its own explicit version branch; changing the task envelope alone does not make results V2-compatible.
5. Plan SQL has multiple independently installed guards, including two later replacement migrations (`0207`, `0208`). Any future plan V2 migration must replace the final active guards, not merely patch `0192`.
6. Migration numbering is not unique in this branch: `0201` and `0202` each have two distinct files (AI and commerce). `tests/migration-order-contract.test.ts` explicitly checks padded prefixes and that lexical filename order equals the repository's Wrangler-like numeric-prefix comparator (ties break lexically). Use full filenames when reasoning about individual migrations; do not assume the numeric prefix uniquely identifies one file.
7. The task-ledger test harness applies task/result migrations through `0206`; it does not by itself establish the final plan SQL state. The execution-plan test harness and migration configuration must be reviewed separately before claiming a complete SQL replay.
8. `0208` changes the recursive cycle check; preserve its corrected path/visited semantics when designing plan V2. Do not copy the earlier 0192/0207 recursive query.

## 5. V2 migration gates

- Release registry DDL and exact `(release_id, manifest_digest)` uniqueness/foreign-key strategy must be finalized first.
- Task V2 insert must validate schemaVersion=2 and exact release pair against the approved immutable registry, while V1 rows remain byte-preserved and policyVersion-bound.
- Task result V2 shape and SQL branch must preserve all invariants above, including active task, task/tenant, resource scope, no side effects, expiry, output restrictions, exact evidence and completion prerequisites.
- Plan V2 must be a separate schema/digest version and bind exact task release ID+digest; V1 plan SQL and historical rows remain intact.
- Test the final composed trigger set in clean replay and upgrade paths, including direct SQL adversarial cases and race/idempotency cases.
- Do not implement a JSON-only release pair check that accepts fabricated release identities.

## 6. Verification limits

Migration files were statically read from the branch. This inventory is source evidence, not proof of successful migration replay. Bun, SQLite test harnesses, Wrangler migration ordering, D1 behavior and CI remain unverified in this work session. No DDL, runtime code, production data or dispatch behavior changed.
## 7. Test harness and repository command evidence

- `tests/ai-task-state-ledger.test.ts` applies `0186`, `0187`, result migrations `0189`, `0190`, `0193`, `0198`–`0206` (including the task start-queued guard) in an in-memory SQLite database. It exercises task insert, state transition races, event matching, result evidence, success/timeout and immutability. It does not apply the execution-plan migrations.
- `tests/ai-execution-plan.test.ts` applies `0186`, `0187`, `0192`, `0195`–`0197`, `0207` and `0208` in an in-memory SQLite database. It exercises plan persistence, direct SQL scope/capability/resource-version rejection, strict shape, immutability, registry parity and cyclic dependency rejection using the final 0208 trigger.
- The plan test includes a focused forward-upgrade check that installs 0192/0196/0197 first, then applies 0207 and inspects replacement trigger SQL. The general plan setup then includes 0208.
- `tests/migration-order-contract.test.ts` checks zero-padded numeric prefixes and deterministic ordering. This is a source-level ordering contract; it does not execute every migration against a clean D1 database or a production-like upgrade snapshot.
- `package.json` exposes `bun run test`, `bun run typecheck`, `bun run lint`, `bun run build`, and `bun run test:d1:local`. `test` is `bun test tests/*.test.ts`; `build` includes UI checks, route generation, TypeScript and Vite build. These commands were inspected, not run.
- `wrangler.d1-test.jsonc` declares a test-only D1 binding and `migrations_dir: migrations`; its configured database ID is all zeros. No Wrangler command was run and no remote/local D1 was accessed.
### Local D1 smoke-harness hardening

`scripts/test-d1-local.sh` already checks the final migrated AI tables and named guards, then inspects capability and resource mappings in the installed plan triggers. Its comments/check messages referred to 0207 even though 0208 replaces the content guard afterward. The harness now identifies 0208 as the final guard and additionally checks for the corrected visited-path cycle detector (`json_insert` path tracking and explicit `cycle=1` rejection). The SQL path token's `$` is escaped for Bash double-quoted argument handling.

This is a source-level harness improvement only. The script was not executed; no local D1 was created and no migration was applied.
