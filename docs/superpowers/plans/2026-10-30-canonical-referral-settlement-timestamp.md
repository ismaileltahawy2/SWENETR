# Canonical Referral Settlement Timestamp Guard Implementation Plan

> **For agentic workers:** Execute this plan task-by-task. Each task is tracked with checkbox syntax.

**Goal:** Reject any referral-settlement transition from `preparing` to `committed` unless `committed_at` is a real, canonical SQLite timestamp.

**Architecture:** Keep the existing settlement immutability and conservation guards intact. Add a dedicated append-only migration trigger for canonical timestamp validation, and assert the exact guard error in the existing migrated-SQLite regression test.

**Tech Stack:** SQLite/D1 migrations, Bun test runner, TypeScript repository.

**Spec:** `docs/EXECUTION-REGISTER.md` and the existing referral reserve guard migrations/tests.

## Global Constraints

- Do not add a referral settlement runtime writer, payout lifecycle, or live-money movement.
- Do not release or consume held referral reserves.
- Do not modify production data, deploy, or merge any pull request.
- Keep the change limited to the canonical commit timestamp invariant and its regression coverage.

## Review Focus

- Malformed timestamp text must be rejected.
- Impossible calendar dates must not be normalized into accepted values.
- Fractional seconds and timezone suffixes must be rejected by the fixed canonical format.
- A valid canonical timestamp must remain accepted after all settlement guards are satisfied.
- Non-timestamp immutable-header mutations must continue to use the existing immutability guard.

---

### Task 1: Enforce canonical settlement commit timestamps

**Files:**
- Create: `migrations/0134_referral_settlement_canonical_commit_timestamp.sql`
- Modify: `tests/referral-reserve-reclassification-migration.test.ts`
- Create: `docs/superpowers/plans/2026-10-30-canonical-referral-settlement-timestamp.md`

**Interfaces:**
- Consumes: `commission_referral_settlements` and its existing `preparing → committed` transition.
- Produces: a database-level rejection with the message `referral settlement commit timestamp must be canonical` for non-canonical commit timestamps.

- [ ] Verify the existing malformed-transition regression expects the dedicated canonical-timestamp error.
- [ ] Add the dedicated migration trigger requiring a 19-character timestamp that SQLite parses and round-trips unchanged.
- [ ] Run `bun test tests/referral-reserve-reclassification-migration.test.ts`.
- [ ] Run `bun run test` and the repository's configured CI verification.
- [ ] Commit the focused migration and regression change.
