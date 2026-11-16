# SWENETR D1 Backup and Restore Runbook

**Status:** Prepared; execution blocked on verified owner access to the production Cloudflare account and an identified destination database.  
**Scope:** Documentation and isolated recovery preparation only. This runbook does not authorize a production write, migration, restore, deployment, or traffic switch.

## 1. Source-of-truth and safety boundary

- The published SWENETR Trade deployment remains the production reference.
- SWENETR Network remains the backup project copy, not a substitute for a database backup.
- The repository's `app.manifest.json` currently declares `"db": true`.
- The repository's `wrangler.jsonc` explicitly warns that the platform's preview and production share one D1 database. A preview migration or test write can therefore affect production.
- The repository currently contains migration files `0001_init.sql` through `0004_storefront_taxonomy_feedback.sql`. These files describe schema changes; they do not contain production records and are not a backup.
- Do not infer a production database name or ID from the placeholder Wrangler configuration. Obtain and verify it from the authenticated Cloudflare account and deployment binding.

**Hard stop:** If the database identity, account, environment, or destination cannot be proven, do not run a command with `--remote`.

## 2. Backup prerequisites

Before exporting:

1. Confirm the authenticated Cloudflare account belongs to the project owner.
2. Identify the exact D1 database bound to the published SWENETR Trade deployment; record its database name, ID, account ID, and binding evidence in a restricted operator record (never commit credentials or tokens).
3. Confirm whether preview and production still share the same database. Assume they do until proven otherwise.
4. Schedule a low-traffic maintenance window. Cloudflare documents that a D1 export blocks other database requests while it runs.
5. Ensure the backup destination is encrypted, access-controlled, and outside the Git repository. Never commit a production SQL dump.
6. Confirm sufficient disk space and that the operator can retain at least two independent copies.

## 3. Export the complete database

Run only after all prerequisites are satisfied and the database identity has been independently checked:

```sh
npx wrangler d1 info <VERIFIED_DATABASE_NAME>
npx wrangler d1 export <VERIFIED_DATABASE_NAME> --remote --output=./secure-backup/swenetr-trade-YYYY-MM-DD_HH-mm-ss.sql
```

Use a real timestamp in the filename. Do not use a placeholder literally.

Immediately verify that the output exists, is non-empty, and contains both schema and data. Calculate a SHA-256 digest:

- Linux/macOS: `sha256sum <backup-file>`
- Windows PowerShell: `Get-FileHash <backup-file> -Algorithm SHA256`

Record the digest, byte size, export timestamp (UTC), database identity, Wrangler version, and operator in the restricted backup manifest. Copy the SQL dump and manifest to a second encrypted location. Do not put either in GitHub.

If the export fails, is truncated, or its identity cannot be verified, mark the backup **FAILED / NOT RESTORABLE**. Never describe it as complete.

## 4. Restore rehearsal — isolated database only

A restore test must target a newly created, separate D1 database in a non-production account/environment. It must not target the live database, its shared preview binding, or the published Worker.

1. Create a clearly named recovery-test database in the destination account. Record its returned ID.
2. Import the dump into that empty database:

```sh
npx wrangler d1 execute <ISOLATED_RECOVERY_DATABASE_NAME> --remote --file=<BACKUP_SQL_FILE>
```

3. Enumerate tables and indexes:

```sh
npx wrangler d1 execute <ISOLATED_RECOVERY_DATABASE_NAME> --remote --command "SELECT type, name, tbl_name FROM sqlite_schema WHERE type IN ('table','index') ORDER BY type, name;"
```

4. Run SQLite integrity validation:

```sh
npx wrangler d1 execute <ISOLATED_RECOVERY_DATABASE_NAME> --remote --command "PRAGMA integrity_check;"
```

Expected integrity result: exactly `ok`.

5. Compare per-table row counts between the source export's recorded pre-export inventory and the restored database. Include application tables and migration metadata; exclude Cloudflare-internal tables such as `_cf_KV` from application-table comparisons.
6. Validate key invariants: foreign-key consistency, unique constraints, order/product/user references, session ownership, commission/referral ledger totals where those tables exist, and preservation of historical order snapshots.
7. Run application integration tests against the isolated recovery database only. Use synthetic accounts and orders; never use real customer credentials or create live transactions.
8. Record results, command output, timestamps, database IDs, row counts, and checksums in the restricted recovery report.

A successful SQL import alone is **not** proof of a successful recovery. The rehearsal passes only when integrity, row-count reconciliation, critical invariants, and application-level read/write tests all pass.

## 5. Migration rehearsal and rollback

- Keep the recovered database isolated from all live Worker bindings.
- Apply candidate migrations only to a disposable test database cloned from the verified backup.
- Capture a fresh pre-migration export before each migration batch.
- Apply one migration batch at a time; inspect migration history and schema after each batch.
- Re-run integrity checks, row-count comparisons, and the application regression suite.
- Test rollback using a separately retained pre-migration copy. Do not assume every DDL operation is safely reversible.
- Never use `wrangler d1 migrations apply --remote` against the current shared preview/production database as a rehearsal.

## 6. Backup acceptance record

The backup is accepted only when every item below is evidenced:

- [ ] Production database identity and binding verified.
- [ ] Complete remote export created successfully.
- [ ] Export file is non-empty and SHA-256 recorded.
- [ ] Two encrypted copies stored outside the repository.
- [ ] Restore to a separate D1 database completed.
- [ ] `PRAGMA integrity_check` returned `ok`.
- [ ] Table-by-table row counts reconciled.
- [ ] Critical application invariants passed.
- [ ] Isolated application tests passed.
- [ ] Migration rehearsal and rollback evidence recorded.
- [ ] Recovery report reviewed and dated.

Until all checks are evidenced, status remains **BACKUP NOT VERIFIED** and production remains unchanged.

## 7. Current execution blocker

The repository inspection available to this workflow does not expose Cloudflare account credentials, the production D1 database identifier, or a verified export artifact. The existing Wrangler config contains placeholders and expressly warns that preview and production share data. Therefore no remote export, remote query, migration, or restore was attempted.

## References

- Cloudflare D1 import/export: https://developers.cloudflare.com/d1/best-practices/import-export-data/
- Wrangler D1 commands: https://developers.cloudflare.com/d1/wrangler-commands/
