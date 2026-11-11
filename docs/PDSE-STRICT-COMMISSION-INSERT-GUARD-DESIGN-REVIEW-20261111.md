# PDSE Strict Current Commission Insert Guard — Migration Design Review — 2026-11-11

## Status

**Design review only.** No migration, application writer, test, ledger, or financial record was changed.

Inspected branch: `docs/parallel-development-engine-20261110`.

## Confirmed existing enforcement layers

1. `0151_commission_rate_250bp_versioned.sql` allows both 100bp/v1 and 250bp/v2 on INSERT, and checks the commission amount against the selected rate. Its immutable UPDATE trigger protects the rate snapshot after insertion.
2. `0065_versioned_commission_split_guard.sql` allows both historical `commission-split-v1-50-40-10` and current `commission-split-v2-50-20-20-10`, validating each split independently.
3. `0083_commission_allocation_exact_safe_integers.sql` validates all monetary allocation columns as exact safe integer minor units and positive gross.
4. Therefore the missing control is not a general arithmetic guard. It is a **current-policy admission guard** that rejects legacy rate/split versions on every new allocation after its activation.

## Required semantics for the additive guard

The new migration should add a dedicated `BEFORE INSERT` trigger with fail-closed predicates:

- `commission_rate_basis_points = 250`.
- `commission_rate_version = 'commission-rate-v2-250bp'`.
- `rule_version = 'commission-split-v2-50-20-20-10'`.
- `commission_minor` equals the exact 250bp gross calculation using the same rounding contract as the application writer.
- Existing exact-safe-integer and versioned component-split guards remain active and independently validate the monetary fields.

Do not change the existing historical row values, defaults, rate/split columns, or immutable UPDATE protections as part of this additive guard. A default of 100bp may remain physically present, but omission must fail at the new admission boundary. The strict guard must reject explicit legacy values too.

## Important migration and test risks

### 1. Do not overstate the existing split guard

The v2 split guard proves the 50/20/20/10 component arithmetic only when the row declares v2. It still deliberately accepts v1 rows. The new admission trigger must explicitly require v2; relying on migration 0065 alone leaves a legacy split path.

### 2. Keep historical fixture creation before guard activation

A populated-upgrade test must:
1. create the pre-0151 schema;
2. insert a real historical 100bp/v1 allocation using the old schema semantics;
3. apply migration 0151 and all intervening migrations in order;
4. assert the historical row's ID, gross, fee, rate/version, split fields, status and identity remain byte-for-byte/equivalently unchanged;
5. apply the new strict admission migration;
6. assert new legacy inserts fail while valid 250bp/v2 inserts succeed.

Do not seed historical rows by temporarily disabling the strict guard in a production-like post-migration database.

### 3. Rounding and integer arithmetic — bound verified

The application writer uses BigInt half-up rounding:

`(grossMinor * 250 + 5000) / 10000` with integer division.

Migration 0083 caps `gross_minor` at JavaScript MAX_SAFE_INTEGER (9,007,199,254,740,991). At that maximum, multiplying by 250 and adding 5,000 yields approximately 2.252×10^18, below SQLite's signed 64-bit maximum (approximately 9.223×10^18). Therefore the 250bp numerator remains within signed 64-bit integer range for every currently schema-accepted gross value; SQLite need not promote this expression to REAL. The same half-up expression is suitable for the current bound, provided `typeof(gross_minor) = 'integer'` and the exact-safe-integer guard remains active.

The migration tests should still cover gross values at the accepted maximum and around half-unit rounding boundaries, and assert SQL results match the application's BigInt calculation. Do not silently change the existing rounding rule.

### 4. SQLite trigger behavior and D1 must be tested separately

The new migration must explicitly test:
- omitted rate and split fields;
- explicit 100bp/v1;
- 100bp/v2 and 250bp/v1 mismatches;
- explicit legacy v1 split;
- current 250bp/v2 but incorrect fee;
- current fee with incorrect component split;
- fractional/REAL values and unsafe integers;
- ordinary INSERT and INSERT OR REPLACE;
- historical row preservation;
- update attempts against immutable rate/version;
- exact idempotent retry and conflicting duplicate payload.

Run the SQLite suite and Worker/D1 harness separately. A green SQLite-only result is not proof of D1 runtime behavior.

## Acceptance matrix

| New allocation payload | Expected |
|---|---|
| Omits rate/version or split version | Reject |
| Explicit 100bp/v1 + legacy split | Reject |
| Explicit 250bp/v2 + legacy split | Reject |
| Explicit 100bp/v2 or 250bp/v1 | Reject |
| 250bp/v2 + v2 split + incorrect fee | Reject |
| 250bp/v2 + v2 split + incorrect component values | Reject |
| Exact 250bp/v2 + exact v2 split + exact integer amounts | Accept |
| Existing historical 100bp/v1 row predates guard | Preserve unchanged |

## Scope boundary

This migration closes future legacy allocation admission only. It does not calculate or post retroactive 1.5 percentage-point deltas, create receivables, claw back payouts, release reserves, change buyer balances, or authorize any financial write. Historical reconciliation remains a separate, read-only-first workflow with its own approval and compensating-entry controls.

## Disposition

**Ready for implementation after** the full writer/fixture inventory is complete and the multiplication/rounding bound is proven. Do not mark the 1% write path closed until the migration and exact-head SQLite + Worker/D1 CI are green.
