# Referral Timestamp Guard Assertion Alignment

**Goal:** Make the migration regression tests assert the exact error emitted by the canonical timestamp guard already present in migration 0134.

**Architecture:** Test-only follow-up on PR #42. Do not duplicate or alter the existing migration, settlement writer, reserve lifecycle, or payout behavior.

**Tech Stack:** Bun, bun:sqlite, SQLite migrations.

**Spec:** `migrations/0134_referral_settlement_canonical_commit_timestamp.sql`

## Global Constraints
- No financial writes, settlement execution, payout, deployment, or merge.
- Preserve all existing invalid timestamp cases and valid timestamp behavior.
- Assert the exact dedicated guard error.

## Review Focus
- Malformed timestamp.
- Impossible calendar date.
- Fractional seconds.
- Valid canonical timestamp remains accepted.

### Task 1: Align timestamp error assertions
- [ ] Replace the three stale regex assertions in `tests/referral-reserve-reclassification-migration.test.ts` with the exact migration error.
- [ ] Run the focused migration test and full CI verification.
- [ ] Record the CI result; do not claim local execution unless performed.
