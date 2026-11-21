> **Superseding implementation and owner-policy note — 2026-11-21:** No sales or completed transactions have occurred. The active rate is **2.5% (250bp) from public launch**, beginning with the first transaction, allocated **50/20/20/10**. There is no historical 1% delta, buyer/project liability, or retroactive correction. Any 1% / 100bp / 50-40-10 material in this dated inventory is historical schema/test-fixture evidence only, not a current operational path. On 2026-11-21 the deprecated 1% operational calculators were removed, current-policy tests/source guards replaced their old arithmetic tests, and migration 0171's 250bp admission trigger was added to local D1 smoke assertions. See the current commission policy and execution register for exact evidence.

# PDSE Commission Allocation Writer Inventory — Classification Update — 2026-11-11

## Inspection checkpoint

Branch: `docs/parallel-development-engine-20261110`  
Source checkpoint: `37e42d08739a00fe948fdc9561fdc8313f0f2064`  
Scope: targeted reinspection of allocation-writing tests, migration history and known production settlement writer. This is not yet a repository-wide exhaustive audit.

## New finding: legacy compatibility tests are not all accidental current-policy fixtures

### A. `tests/commission-basis-invariants.test.ts`

The test file deliberately contains two distinct concerns that must not be conflated:

1. The test named **“commission rate migration preserves legacy 1% snapshots and enforces new 2.5% snapshots”** inserts a 1% row through a helper that omits rate/version columns, then asserts the 100bp/v1 defaults. This is a historical migration compatibility assertion, not evidence that the current production allocation writer intentionally charges 1%. However, the row is currently created after the full migration chain. A future strict insert guard will reject it. Refactor the test to seed the legacy row before migration 0151 (or use a dedicated pre-0151 database), then apply 0151 and the strict guard and assert the row remains unchanged.
2. Tests named **“database 50/40/10 split trigger…”** use the deprecated historical `calculateCommissionAllocation` helper and intentionally exercise the legacy v1 1% + 50/40/10 database trigger, including remainder and MAX_SAFE_INTEGER cases. These are historical compatibility tests. They must be migrated to a pre-0151/pre-strict-guard fixture or rewritten as pure helper tests plus a populated-upgrade preservation test. Do not simply change their expected arithmetic to current 2.5% and v2; that would erase the historical contract being tested.

The ordinary helper `insertAllocation` currently omits rate/version and defaults to 100bp/v1. Its use must be classified per test rather than globally replaced: some calls are historical snapshots; others are generic fixtures that should become explicit 250bp/v2.

### B. `tests/commission-reserve-terminal-states.test.ts`

The shared `createMigratedDatabase` helper applies every migration and then creates a 100bp/v1 allocation (gross 1,000, fee 10, split 5/4/1) with omitted rate/version. This is a post-migration fixture and will fail under the strict admission guard. Its dependent reserve-terminal-state tests should use a current 250bp/v2 allocation (gross 1,000, fee 25, split 13/10/2, with the v2 component columns explicitly populated where required). If a test specifically requires a historical 1% allocation, isolate that fixture before 0151 and prove it is preserved through upgrade.

The same file already contains explicit current 250bp/v2 fixture patterns in its association/T AHAWY setup; reuse the current-policy arithmetic rather than carrying forward 1% values.

### C. Existing already-classified files

- `tests/referral-settlement-attribution-sqlite.test.ts`: helper explicitly supplies 250bp/v2; preserve as a current-policy positive fixture. It also exercises a historical split-version branch; that branch must be evaluated against the strict current split admission rule and, if it is a deliberate legacy case, seeded before strict-guard activation.
- `tests/transaction-referral-target-migration.test.ts`: its historical allocation (gross 100,000 / fee 1,000 / project 500 / referral 400 / Association 100) is an intentional pre-guard migration fixture. Keep its historical semantics and make the migration sequence explicit.
- `tests/association-tahawy-pool-guard.test.ts`, `tests/referral-settlement-writer-sqlite.test.ts`, `tests/referral-reserve-reclassification-migration.test.ts`, and `tests/stockout-referral-routes-migration.test.ts`: continue per-insert classification. Current transaction fixtures need 250bp/v2 values; historical migration fixtures must be seeded before guard activation. Do not infer current rate from a v2 split label alone.

## Production writer boundary

The known application commission allocation fulfillment writer is separate from the referral settlement writer. The referral settlement writer writes settlement/audit/reward records and reads the allocation; it is not itself the initial `commission_allocations` creator. The known fulfillment allocation path already explicitly supplies the current 250bp rate snapshot and current split version. This does not prove that every worker, test, seed or migration write path has been exhaustively enumerated.

## Migration ordering issue discovered

The current branch contains later hardening migrations through `0170`, including no-REPLACE protections for several downstream financial ledgers. The strict allocation admission migration must be numbered after the existing latest migration on the branch at implementation time; do not assume `0152` is available or insert it into the middle of the migration chain. Confirm the latest migration list again immediately before creating the migration.

## Required next audit pass

1. Search every `INSERT INTO commission_allocations`, `INSERT OR REPLACE`, `REPLACE INTO`, and dynamic/batched writer form across the complete branch tree, not only the default-branch code-search index.
2. Classify each occurrence as current writer, current fixture, historical migration fixture, or test-only compatibility fixture.
3. Trace all production order-fulfillment entry points and Worker/D1 batch paths to the exact allocation insert.
4. Refactor fixture setup so legacy rows are created before the new strict guard, while current fixtures explicitly supply 250bp/v2 and the v2 split version.
5. Add strict-guard tests for omitted values, explicit legacy values, mixed version pairs, wrong amount/split, INSERT OR REPLACE, historical upgrade preservation and maximum-bound rounding.
6. Run exact-branch Bun and Worker/D1 CI. No test success is claimed by this inventory.

## Status

**New classification recorded:** the 1% / 50-40-10 cases in `commission-basis-invariants.test.ts` are intentional historical compatibility coverage, but their current post-migration insertion sequence is incompatible with the planned strict guard.  
**Not implemented:** strict guard migration, fixture refactor, exhaustive writer audit, local tests, Worker/D1 verification.  
**Financial effects:** none. No historical allocation or balance was changed.
