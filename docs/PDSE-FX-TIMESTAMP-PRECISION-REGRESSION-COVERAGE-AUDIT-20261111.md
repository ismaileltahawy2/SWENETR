# PDSE — FX timestamp precision regression coverage audit

Date: 2026-11-11  
Financial source inspected: `feat/partial-reversal-on-referral-settlement-stack-20261104` at `ecf899708af53f78ceb8d01b1d982aa6977102fe`.  
Scope: migration 0170, the analogous gold timestamp guard, and focused SQLite tests.

## Finding

Migration 0170 adds a database insert trigger on `exchange_rate_snapshots` that rejects `effective_at` or `captured_at` values with four or more fractional-second digits. Migration 0027 applies the same boundary to `gold_reference_price_snapshots`.

Correction to the initial audit: explicit persistence-trigger regression coverage already exists in `tests/currency-conversion-idempotency-sqlite.test.ts`, test `rejects invalid snapshot chronology and non-identity same-currency FX rates`. It attempts four-digit fractions (`.1234Z`) independently in both timestamp columns for both FX and gold snapshots, expects the millisecond-precision guard error, and checks that no invalid rows persist. This covers the principal migration 0170 and 0027 rejection paths.

The same file also has separate coverage for gold snapshots whose effective instants differ and for equivalent timestamp instants with different UTC offsets. Application-level gold conversion validation is separately covered in `tests/gold-reference-conversion.test.ts`.

## Remaining bounded coverage opportunities

The current SQL regression covers the four-digit rejection boundary, not the entire accepted/rejected fractional-length matrix. The following additions would strengthen it but are not blockers established by this audit:
- Explicitly accept timestamps with 1, 2, and 3 fractional digits in both `effective_at` and `captured_at`.
- Explicitly reject a longer fraction such as `.12345` in both columns (the trigger's GLOB condition is written for four or more digits; the existing `.1234` cases exercise that branch).
- Repeat at least one over-precision rejection with an explicit timezone offset, because the current direct SQL cases use UTC `Z`.
- Assert the persisted-row counts after each individual rejected insert, rather than only at the end of the paired cases, if finer fault localization is desired.

These are incremental coverage improvements. Do not report the trigger as untested or the existing tests as absent.

## Risk boundary

The insert guards do not rewrite or validate previously persisted rows; any historical-row assessment is separate from this future-write boundary and must not mutate immutable snapshots.

Do not broaden this into settlement FX activation. Migration 0169 independently blocks gold-reference conversion purpose `settlement`; timestamp precision does not authorize FX settlement or alter source approval, rate provenance, currency minor digits, or conversion policy.

## Evidence and non-claims

- Inspected migrations 0027, 0168, 0169, 0170; `tests/currency-conversion-idempotency-sqlite.test.ts`; `tests/gold-reference-conversion.test.ts`; `tests/fx-quote-freshness.test.ts`.
- Static source/test inspection only. No tests executed, no migration or production code changed, no historical data scanned, and no hosted D1 evidence claimed.
