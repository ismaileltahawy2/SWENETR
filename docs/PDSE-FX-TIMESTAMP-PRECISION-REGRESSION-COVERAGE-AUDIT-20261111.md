# PDSE — FX timestamp precision regression coverage audit

Date: 2026-11-11  
Financial source inspected: `feat/partial-reversal-on-referral-settlement-stack-20261104` at `ecf899708af53f78ceb8d01b1d982aa6977102fe`.  
Scope: migration 0170, the analogous gold timestamp guard, and the focused SQLite test inventory.

## Finding

Migration 0170 adds a database insert trigger on `exchange_rate_snapshots` that rejects `effective_at` or `captured_at` values with four or more fractional-second digits. Its stated purpose is to prevent SQLite date-time comparisons from collapsing distinct sub-millisecond instants.

The earlier gold-reference migration 0027 uses the same precision boundary on `gold_reference_price_snapshots`. The two guards are structurally parallel.

The inspected focused test file `tests/commission-reserve-terminal-states.test.ts` has FX snapshot immutability, conversion currency-pair, reporting identity, and settlement-purpose fail-closed tests. The bounded full-file search found no explicit regression for the new 0170 millisecond-precision trigger and no explicit fractional-precision regression for the analogous gold trigger. `tests/fx-quote-freshness.test.ts` tests application-level quote freshness, not the SQLite persistence trigger.

## Test gap

Add focused SQLite migration tests (test-only; no production migration change) for both tables:
- Accept canonical timestamps with no fractional part and exactly 1, 2, or 3 fractional digits.
- Reject 4 and more fractional digits independently in `effective_at` and `captured_at`.
- Confirm rejected inserts leave no row.
- Confirm the trigger rejects both UTC `Z` and explicit-offset timestamp spellings with over-precision.
- Keep valid offset-equivalent timestamp tests separate from precision rejection, so instant equality and representational precision are not conflated.

A concise boundary matrix should include `.1`, `.12`, `.123` as accepted and `.1234`, `.12345` as rejected, with the same cases applied to each timestamp column. Use fresh IDs per insert and verify row counts after every rejection.

## Risk boundary

This is a coverage gap, not evidence that the trigger is missing: migration 0170 exists, and migration 0027 already protects the gold snapshot table. Existing persisted rows are not rewritten by either insert trigger; any legacy-row assessment must remain separate from this future-write guard and must not mutate immutable snapshots.

Do not broaden this into settlement FX activation. Migration 0169 independently blocks gold-reference conversion purpose `settlement`; the new precision rule does not authorize FX settlement or alter source approval, rate provenance, currency minor digits, or conversion policy.

## Evidence and non-claims

- Inspected migrations 0027, 0168, 0169, 0170 and the relevant FX/gold tests in `tests/commission-reserve-terminal-states.test.ts`, plus `tests/fx-quote-freshness.test.ts`.
- Static source/test inspection only. No tests executed, no migration or production code changed, no historical data scanned, and no hosted D1 evidence claimed.
