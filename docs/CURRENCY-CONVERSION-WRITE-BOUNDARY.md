# Currency Conversion Write Boundary

**Status:** A reusable persistence writer now exists in `src/lib/commerce/currency-conversion-writer.ts` for reporting/comparison conversions. It is not yet wired into an authenticated application action, and real local D1/Worker handler integration remains open.

## Current verified boundary

- `src/lib/commerce/currency-conversion-idempotency.ts` validates an immutable rate snapshot, exact integer arithmetic, and exact retry payload equivalence.
- `migrations/0018_currency_conversion_snapshots.sql` through `migrations/0027_gold_timestamp_precision.sql` enforce schema-level snapshot pairing, immutable records, unique logical identities, version constraints, and gold-reference timestamp rules.
- `tests/currency-conversion-idempotency.test.ts` exercises the pure application guard.
- `tests/currency-conversion-idempotency-sqlite.test.ts` exercises the migrated SQLite schema in memory.
- `src/lib/commerce/currency-conversion-writer.ts` now loads a trusted snapshot, validates integer arithmetic and storage bounds, inserts an immutable record, and reconciles uniqueness conflicts by re-reading the winning row and allowing only an exact payload match. It intentionally excludes `settlement` purpose. The caller must authenticate/authorize the business reference before invoking it.

## Required writer contract

1. Accept only a validated business reference and an explicit purpose (`reporting`, `comparison`, or `settlement`). The caller must be authenticated/authorized for that reference; settlement must remain unavailable unless a separate approved settlement workflow authorizes it.
2. Load the referenced rate snapshot from the trusted database. Never accept the rate or snapshot currency pair as caller-authoritative values.
3. Build the full conversion payload from the frozen source amount, snapshot, currency precision, rounding rule, and version. Validate all monetary values against the storage integer range before binding them to D1; do not coerce arbitrary `bigint` values to JavaScript `number`.
4. Call `validateCurrencyConversionWrite` before attempting persistence. Invalid arithmetic, identity, version, or payload must fail closed.
5. Insert one immutable conversion row under the database uniqueness constraints. Treat uniqueness conflict as a signal to read the existing row by the full logical identity and compare every immutable payload field. Reuse only an exact match; return a conflict/review result for any mismatch. Do not update the original row, overwrite amounts, or silently switch snapshots.
6. Because the read-then-insert sequence alone is racy, the unique database constraint is the authority. On an insert conflict, re-read the winning row and apply the same exact-match rule. If the outcome cannot be confirmed, return an indeterminate/failure result rather than claim success.
7. Keep conversion recording separate from money movement. A `purpose='settlement'` record is not permission to release a reserve or pay a participant.
8. Keep audit evidence for creation/reuse/conflict and never log sensitive customer data or credentials.

## Required tests before calling this integrated

- Real handler tests against an isolated local D1/Worker runtime, not only pure functions or in-memory SQLite.
- First write succeeds; identical retry returns/references the same persisted row without a second row.
- Same logical identity with changed amount, currencies, precision, rounding rule, version, or snapshot is rejected and leaves the original row unchanged.
- Two concurrent identical requests create exactly one row and both resolve consistently.
- Two concurrent conflicting requests create at most one row; the loser returns conflict and cannot mutate the winner.
- Injected insert/read failures produce no false success; retries can safely reconcile an ambiguous write.
- Invalid/out-of-range integer amounts and malformed identities fail before persistence.
- No test path may access a remote/preview/production database.

## Acceptance boundary

A green CircleCI run is evidence only for the configured checks that actually ran. Until a dedicated writer and isolated D1/Worker tests exist and pass, the currency conversion persistence integration remains **open**.
