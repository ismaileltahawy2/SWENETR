> **Superseding implementation and owner-policy note — 2026-11-21:** No sales or completed transactions have occurred. The active rate is **2.5% (250bp) from public launch**, beginning with the first transaction, allocated **50/20/20/10**. There is no historical 1% delta, buyer/project liability, or retroactive correction. Any 1% / 100bp / 50-40-10 material in this dated inventory is historical schema/test-fixture evidence only, not a current operational path. On 2026-11-21 the deprecated 1% operational calculators were removed, current-policy tests/source guards replaced their old arithmetic tests, and migration 0171's 250bp admission trigger was added to local D1 smoke assertions. See the current commission policy and execution register for exact evidence.

# PDSE Commission Allocation Writer Follow-up — 2026-11-11

## Evidence checkpoint

Inspected source ref: `5308b8ebdec40af3b8ef3e2fd50ffeed12875c2c`.
This follow-up narrows two files left open by the initial test-writer inventory. It is a source inspection only; no code, migration, test fixture, allocation, or financial row was changed.

## Attribution fixture is already current-rate compliant

`tests/referral-settlement-attribution-sqlite.test.ts` helper inserts:
- gross: 10,000 minor units
- commission: 250
- project: 125
- referral aggregate: 100
- Association: 25
- rate: 250bp
- rate version: `commission-rate-v2-250bp`

Its route/referral scenario is not a legacy 1% allocation source. Preserve it as a positive current-policy fixture. Do not mechanically rewrite it merely because it contains a direct insert.

## Transaction referral target migration fixture is intentionally historical

`tests/transaction-referral-target-migration.test.ts` seeds:
- gross: 100,000
- commission: 1,000
- project: 500
- referral aggregate: 400
- Association: 100
- split label: `commission-split-v2-50-20-20-10`
- no explicit commission rate/version columns

The order and rewards are explicitly named historical and the test exercises migration/target attribution for already-existing rows. It must remain a historical pre-upgrade fixture, not be converted to a new 250bp transaction. Its setup must be positioned before the new strict post-upgrade insert guard in the migration test harness, or loaded from a pre-guard database snapshot. The v2 split label must not be misread as proof of 250bp rate.

## Additional legacy-rate assertion found

`tests/commission-basis-invariants.test.ts` has a merchant-listed allocation assertion expecting gross 1,000 and commission 10. This is a legacy-rate assertion and must be classified explicitly as either:
1. a historical pre-0151 snapshot preservation assertion, or
2. an outdated current-policy expectation that must become 25.

Do not silently change it until the test's intended historical/current state is established. The file also contains an explicit test that relies on omitted rate fields defaulting to 100bp/v1. That behavior is precisely the compatibility path the proposed strict insert guard must close for post-migration writes.

## Revised disposition

- Attribution test: current 250bp; retain.
- Transaction-referral target test: historical 100bp; retain only in a pre-guard historical fixture/upgrade scenario.
- Commission-basis merchant-listed assertion: unresolved intent; classify before changing.
- Strict migration remains blocked on exhaustive writer inventory, fixture harness sequencing, and proof that insert guards cover all supported insert forms (including replacement semantics) on SQLite and D1/Worker.
