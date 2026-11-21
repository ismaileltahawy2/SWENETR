# SWENETR — P0 Migration Rollback and Recovery Rehearsal

**Status:** DESIGN / REHEARSAL PLAN ONLY — not executed against hosted or production D1.  
**Working branch:** `fix/commission-reserve-terminal-states`  
**Recorded checkpoint:** 2026-11-09  
**Latest code/CI checkpoint reviewed:** `9728734d69acb8cb972d45a9670307ef215723b1` — CircleCI `ci/circleci: verify` reported success. This document is a subsequent documentation-only artifact; it does not inherit that CI status.

## 1. Objective and non-negotiable boundary

Establish a repeatable recovery method for forward-only SQLite/D1 schema changes while preserving immutable order, commission, referral, Association, TAHAWY, reserve, and audit facts.

This document authorizes no remote query, export, migration, restore, production write, deployment, release, payout, or merge. All rehearsal steps below must first run against disposable local D1/SQLite fixtures. Any hosted/production recovery operation requires a separately approved maintenance plan and explicit owner authorization.

## 2. Current repository evidence

- The branch has a local-only D1 migration harness in `scripts/test-d1-local.sh`. It asserts a test-only database name and placeholder ID, rejects remote/preview flags, applies migrations twice, verifies the Wrangler migration ledger contains every numbered migration, and checks selected schema guards.
- CircleCI's `verify` job runs the full Bun test suite and `bun run test:d1:local`. On this branch it also runs the Cloudflare Worker build, server-transport checks, currency-precision runtime checks, HTTP/RPC security tests, and production build.
- Populated synthetic migration coverage already exists. Examples include `tests/referral-settlement-populated-upgrade.test.ts` (pre-0121 reserve/Surplus rows upgraded through 0121–0123) and the 0180 historical TAHAWY claim/reversal fixture described in `docs/P0-A-BEHAVIORAL-AND-POPULATED-MIGRATION-TEST-INVENTORY.md`.
- Those tests preserve seeded legacy facts in disposable SQLite. They are not a backup of hosted/production data and do not establish a production restore path.
- The repository has no general down-migration runner. Existing migration history is forward-only; do not invent inverse SQL or rename/reorder applied migration files to simulate rollback.

## 3. Recovery decision tree

### A. Migration failed before application data was changed

1. Stop the release pipeline and prevent automatic retry against a shared database.
2. Capture the exact migration filename, commit SHA, Wrangler version, D1 migration ledger, and complete error output.
3. Determine whether the failed migration is recorded as applied. Do not infer this from a partial CLI message; query the migration ledger in the authorized environment.
4. Reproduce the failure on a disposable database with the same prior schema and representative legacy fixtures.
5. Correct the defect with a new forward migration or a corrected not-yet-applied migration under reviewed migration-history rules. Never edit an already-applied migration as a production repair.
6. Re-run clean-chain, populated-upgrade, foreign-key, trigger, idempotency, and application-compatibility tests before any separately authorized retry.

### B. Migration applied, schema is valid, but an application defect is found

Prefer a forward-only corrective migration or an application compatibility fix when the persisted data remains valid. Preserve all immutable facts and append compensating records where the accounting contract requires them. Do not restore the entire database merely to undo an application deployment if a safe forward fix is available.

### C. Confirmed destructive data corruption or irrecoverable migration result

A point-in-time restore is a last-resort, whole-database recovery, not a schema rollback.

Before any authorized restore:
1. Freeze writes and record the incident time, affected operations, exact database identity, application commit, and migration ledger.
2. Verify the database storage subsystem and actual Time Travel/backup availability. Do not assume that the account has a particular retention window or backup capability.
3. Record the current bookmark and the intended pre-incident bookmark/timestamp. Preserve the current state first where feasible so the restore can itself be undone.
4. Export a recovery copy only in an approved maintenance window. Cloudflare documents that a D1 export can block other database requests; export is not a zero-impact background operation.
5. Compare the candidate recovery point against the incident timeline and identify every valid write that would be lost after that point. Define a separately reviewed replay/reconciliation plan before proceeding.
6. Obtain explicit owner authorization for the exact database, bookmark/timestamp, expected data-loss window, write freeze, and restore operation.
7. Restore only under the approved runbook, then verify migration ledger, foreign keys, critical row counts, immutable financial facts, balances/conservation, and Worker/schema compatibility before reopening writes.
8. Retain the pre-restore bookmark and incident evidence. Do not claim recovery complete until read-only reconciliation and owner sign-off.

A restore overwrites the database in place and can discard all writes after the selected point. It must never be run by CI or as an automatic response to a failed migration.

## 4. Required disposable rehearsal matrix

| Scenario | Fixture / injected condition | Required assertion |
|---|---|---|
| Clean install | Empty local D1, complete ordered migration set | All migrations apply; ledger records every filename; second apply is a no-op |
| Populated legacy upgrade | Seed rows at the exact pre-migration schema for each table rebuild/backfill | All pre-existing IDs, values, statuses, timestamps, lineage and currency context are preserved unless an explicitly approved additive transformation is specified |
| Foreign-key integrity | Seed valid parent/child facts before migration | `PRAGMA foreign_key_check` returns no rows after migration |
| Trigger/view rebuild | Include dependent cross-table triggers and views before a table rebuild | Migration completes in intended order; every required trigger/view is restored and behaviorally exercised |
| Interrupted migration | Inject failure at a deterministic statement boundary in a disposable database | No unreviewed partial state is mistaken for success; retry/repair path is deterministic and documented |
| Post-migration application mismatch | Run old and new application contracts against the migrated disposable schema | Old workers fail closed where version mismatch is unsafe; new worker reads/writes only matching snapshots |
| Financial reconciliation | Seed order, allocation, reserves, held rewards, Surplus and TAHAWY source rows | Exact IDs and source lineage survive; integer/string amounts conserve; no duplicate entitlement or payout state appears |
| Recovery rehearsal | Use only a disposable database snapshot and a simulated pre-change bookmark | Recovery procedure is executable, data-loss window is measurable, and post-restore invariants are verified without touching shared/production D1 |

Use stable fixture IDs and compare complete row projections before/after. For financial facts, compare exact integer or decimal-string values; do not convert large TAHAWY values through JavaScript floating-point numbers. Include `PRAGMA foreign_key_check`, `sqlite_schema` object inventory, migration-ledger comparison, and domain-specific conservation assertions.

## 5. D1-specific operational facts to verify before any future recovery

- Cloudflare D1 Time Travel is available for databases on the production storage subsystem; the documented restore window is bounded (currently up to 30 days on Workers Paid and 7 days on Workers Free). Verify the actual database `version` and account retention before relying on it.
- Time Travel restore is destructive and overwrites the database in place. Cloudflare documents that in-flight queries/transactions are cancelled and that the previous bookmark can be used to undo a restore.
- Time Travel does not currently provide a clone/fork workflow. Therefore, a rehearsal must use a disposable database and a separately obtained safe fixture/export; never rehearse a restore against the only shared or production database.
- D1 SQL export can block other database requests while it runs. Cloudflare also documents JavaScript 52-bit precision limitations for numeric values in exported data. Review export fidelity for every high-precision field before treating a dump as a complete financial recovery artifact.
- Legacy alpha databases use a different backup model. Check the database storage version first; do not assume the current Time Travel commands apply to every D1 database.

Official operational references:
- [Cloudflare D1 Time Travel and backups](https://developers.cloudflare.com/d1/reference/time-travel/)
- [Cloudflare D1 import/export](https://developers.cloudflare.com/d1/best-practices/import-export-data/)
- [Cloudflare Wrangler D1 commands](https://developers.cloudflare.com/workers/wrangler/commands/d1/)

## 6. Exit criteria

This workstream is not complete until all of the following are evidenced:

- [ ] The active migration inventory is reconciled against exact full filenames, dependencies, duplicate numeric prefixes, triggers, views, and foreign keys.
- [ ] Each table-rebuild/backfill migration with financial descendants has a populated pre-migration fixture and exact preservation assertions.
- [ ] The interrupted-migration and deterministic forward-repair path is rehearsed on disposable local D1.
- [ ] A disposable restore/recovery rehearsal is documented with actual Wrangler version and database storage mode; no hosted/production restore is required or authorized by this checklist.
- [ ] The full exact-head CircleCI suite passes after any code/test change.
- [ ] Hosted D1 concurrency/isolation and production Worker default-off inspection remain separate acceptance gates.
- [ ] No payout, reserve release, production migration, merge, deployment, or money movement is inferred from successful local/CI rehearsal.

**Current status:** DESIGN + ISOLATED SQLITE MIGRATION-INTERRUPTION UNIT VERIFIED by CircleCI at `d65278bc9330ca91a103ec7dfd81ed6e315ca8df`. The unit proves the Bun SQLite test helper rolls back partial DDL/DML and permits a corrected forward retry. A disposable Wrangler D1 interrupted-migration rehearsal and a disposable backup/restore rehearsal remain NOT EXECUTED. No remote or production D1 operation has been performed.


## 2026-11-21 — Isolated SQLite migration interruption unit added

Added a deterministic helper-level regression that fails a migration after its first DDL/DML statements, verifies transaction rollback removes the partial table and preserves the pre-existing legacy row byte-for-byte as text, then retries a corrected additive migration and verifies the foreign-key graph.

**Scope limit:** this exercises the Bun SQLite `applyTestMigration` transaction wrapper only. It does not close the separate disposable Wrangler D1 interruption or restore/recovery rehearsal gates below. No production or shared database was accessed.


## 2026-11-21 — Disposable Wrangler D1 interruption rehearsal wired into CI

A second, tool-level rehearsal is now defined in `scripts/test-d1-interrupted-migration.sh` and exposed as `bun run test:d1:interrupted`. CircleCI's verify job invokes it after the existing full-chain local D1 migration smoke test.

The script creates a temporary Wrangler config and migration folder with a synthetic database name and all-zero placeholder ID, plus a dedicated `--persist-to` directory. Every Wrangler D1 call is forced through `--local`; the script rejects explicit `--remote` and `--preview` arguments. It does not read or mutate `wrangler.jsonc`, `wrangler.d1-test.jsonc`, any configured real database ID, or any hosted database.

The deterministic scenario:
1. Applies a valid migration that creates a legacy table and seeds an arbitrary-precision amount as exact text.
2. Attempts a second migration that creates a child table and inserts a row, then deliberately fails on a missing table.
3. Requires the child table to be absent, the first migration and legacy row to remain, and the failed migration not to appear in `d1_migrations`.
4. Replaces the not-yet-applied fixture migration with a corrected forward version and retries.
5. Requires the child row to preserve the exact text amount, both migrations to be recorded, and `PRAGMA foreign_key_check` to be empty.

**Status:** CI VERIFIED on exact code/test head `507fc63f6e55cbdcd3cbac9e4feed1d060493452`; CircleCI `ci/circleci: verify = success`. The isolated Wrangler D1 interruption/rollback/forward-retry scenario passed as part of the exact-head CI job. This is still not a backup/restore rehearsal or hosted D1 concurrency/Worker-handler test.

**CircleCI job:** https://app.circleci.com/workflow/97ac66a6-f769-46e4-b0f5-8d1286f61bdc/job/bacaaf2d-e15f-4abe-b23e-3540a8a805b3

Cloudflare's D1 Wrangler reference documents `--persist-to` for local D1 commands and specifies that a failed migration is rolled back while earlier successful migrations remain applied: https://developers.cloudflare.com/d1/wrangler-commands/


## 2026-11-21 — Disposable Wrangler D1 export/restore rehearsal added

A second isolated recovery test is now defined in `scripts/test-d1-backup-restore.sh`, exposed as `bun run test:d1:backup-restore`, and wired into CircleCI after the interrupted-migration rollback rehearsal.

The test creates two separate Wrangler local D1 databases using distinct synthetic all-zero UUID variants and separate temporary working directories/configurations. It never reads the project deployment config and every D1 command is forced to `--local`; explicit `--remote` and `--preview` arguments are rejected.

The source fixture includes:
- A parent/child relationship with a foreign key.
- An arbitrary-precision amount stored as exact text.
- An index, view, and immutable-field trigger.
- A post-export source mutation to prove the restored database is the captured export, not a live copy.

The test runs Wrangler's documented local D1 export to a D1-compatible SQL file, imports it into the second local database using `d1 execute --file`, and verifies exact parent/child values, absence of the post-export row, schema objects, trigger enforcement, foreign-key integrity, and `PRAGMA integrity_check`.

**Status:** CI VERIFIED on exact branch head `32c267bdc3d39d4cb6b8e9eab40802550a0a4a4e`; CircleCI `ci/circleci: verify = success`. The configured job ran the isolated local export/import scenario. The script has not been independently executed outside CircleCI. This is a disposable local export/import rehearsal only; it is not a production backup, Cloudflare Time Travel restore, remote D1 rehearsal, encrypted off-site backup, retention policy, or disaster-recovery approval.

**CircleCI job:** https://app.circleci.com/workflow/61cd400c-b784-43ca-a232-543959c03cf1/job/2ecf01c1-70fe-4ab0-83ae-0f921b63f0b3

Cloudflare documents `wrangler d1 export --local` and restoring a D1-compatible SQL export with `wrangler d1 execute --local --file`; export may block requests while running and is not supported for virtual tables. See https://developers.cloudflare.com/d1/best-practices/import-export-data/ and https://developers.cloudflare.com/d1/reference/time-travel/.
