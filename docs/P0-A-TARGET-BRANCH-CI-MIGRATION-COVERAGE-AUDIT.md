# P0-A — Target-branch CI and D1 migration coverage audit

**Date:** 2026-11-07  
**Repository:** `ismaileltahawy2/SWENETR`  
**Branch:** `fix/commission-reserve-terminal-states`  
**Audited head:** `6427afee2c23092a96fffd3d75b08f5971b7f8e0`

## Scope and evidence

This is a read-only source/configuration audit. It does not claim that a local test command was executed in this review.

- GitHub branch comparison reports `fix/commission-reserve-terminal-states` is identical to audited head `6427afee2c23092a96fffd3d75b08f5971b7f8e0` (ahead 0, behind 0).
- The exact-head combined status for that commit reports `ci/circleci: verify` = success.
- `package.json` defines:
  - `test`: `bun test tests/*.test.ts`
  - `test:d1:local`: `bash scripts/test-d1-local.sh`
  - `test:currency-precision-runtime`: `bun scripts/check-currency-precision-runtime.mjs`
- `.circleci/config.yml` runs the complete `bun run test` suite and then `bun run test:d1:local` in the `verify` job. On `fix/commission-reserve-terminal-states`, the Cloudflare build and diagnostics are also selected by the branch filter. The currency-precision diagnostic is not a CBE network probe.
- `wrangler.d1-test.jsonc` binds D1 to the test-only database name `swenetr-d1-test-only`, a zero UUID placeholder, and the migrations directory.
- `scripts/test-d1-local.sh` fails closed unless the test-only config and placeholder ID are present, rejects remote/preview flags, applies migrations twice locally (second run checks idempotent migration-ledger behavior), lists applied migrations, and compares every numbered SQL migration filename against `d1_migrations`.
- The same local D1 harness checks the migrated order commission snapshot columns, buyer-paid snapshot and allocation/fulfillment triggers, referral channel version guards, commission-policy tables/columns/views/triggers, reserve settlement schema and immutability guards, restatement reconciliation view, Association/stockout guards, and owner-policy audit tables/triggers/default state.

## Corrected test-coverage conclusion

The target branch does have a substantial local D1 migration smoke harness and CircleCI explicitly invokes it. This corrects the overly broad earlier impression that migration coverage had not been identified.

However, the harness is primarily a migration-application and schema-object smoke test. Its source checks the presence of columns, tables, views, triggers, migration-ledger entries, and selected default values. Those checks do **not** by themselves prove:

- populated pre-migration database compatibility or preservation of real legacy rows;
- behavioral acceptance/rejection for every trigger path and state transition;
- authenticated Cloudflare Worker-to-D1 execution;
- concurrency, rollback, retry, or end-to-end commerce correctness;
- production D1 schema/data state.

The package test command also runs `tests/*.test.ts`, but this audit did not enumerate or execute each matching test file. Do not infer full behavioral coverage from the script names or a green CircleCI badge.

## Safety boundary and remaining gates

- No production or shared preview D1 query, migration, seed, or write was run. Repository deployment notes identify shared preview/production D1 risk; the test harness explicitly uses local mode and a test-only placeholder binding.
- Do not run the local migration harness against a remote database or change its `--local` guard.
- No application code, migration, provider, quote cache, currency preference, financial ledger, or deployment was changed.
- Still open: enumerate branch-specific behavioral tests and their exact coverage; inspect CI test reports/logs where available; obtain an isolated populated D1 fixture or verified backup/rollback for compatibility testing; separately prove direct ordinary CBE GET from a supported Worker runtime and validate an authentic official HTML fixture before any provider activation.
- Keep product display fail-closed: original currency/price only until a fresh, validated CBE quote can be retrieved through an approved ordinary access path. FX remains excluded from all financial calculations and ledgers.

## References

- `.circleci/config.yml`
- `package.json`
- `wrangler.d1-test.jsonc`
- `scripts/test-d1-local.sh`
- `migrations/0153_buyer_paid_commission_order_snapshot.sql`
- `migrations/0154_commission_allocation_order_snapshot_guard.sql`

No local Bun test, populated-D1 compatibility test, CBE Worker network probe, or production verification is claimed by this audit.
