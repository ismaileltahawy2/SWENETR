# Referral Code Integrity

## Purpose

Registration referral codes must be unique, opaque, and available to every existing user. A referral-code collision must never silently leave a user without a usable code or cause account creation to fail.

## Database enforcement

- Migration `0066_referral_tree_foundation_and_payout_gates.sql` originally generated codes from a shortened user ID. Similar IDs could therefore produce the same code.
- Migration `0105_referral_code_collision_resistance.sql` replaces that trigger with a generated code using `SW` plus 128 random bits encoded as uppercase hexadecimal.
- The `UNIQUE` constraint on `user_referral_codes.referral_code` remains the database-level final guard.
- Migration 0105 also backfills users missing a code, including legacy users skipped by the original `INSERT OR IGNORE` backfill after a prefix collision.
- Referral code identity remains immutable. Existing codes are not rewritten, and code status can still be disabled using the existing lifecycle controls.

## Verification

The `tests/referral-code-uniqueness.test.ts` suite checks:
1. New users whose IDs share a prefix receive distinct generated codes.
2. Legacy users whose prefix-derived codes collide are repaired by migration 0105 and both end up with distinct codes.

## Safety boundary

A referral code alone does not authorize commission payout. Existing attribution verification, reconciliation, and fail-closed payout controls remain in force.
