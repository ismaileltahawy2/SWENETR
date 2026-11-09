# Currency Release Provenance — FX and TAHAWY Implementation Gap

Date: 2026-11-09
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`

## Scope and evidence

Static inspection of:
- `src/lib/commerce/tahawy-aggregation.ts`
- `src/lib/commerce/currency-conversion-writer.ts`
- `src/lib/commerce/currency-conversion-idempotency.ts`
- `tests/tahawy-aggregation-book.test.ts`
- `tests/currency-conversion-writer.test.ts`

This is source inspection only. No Bun tests were executed and no schema, runtime behavior, or financial state was changed.

## Confirmed implementation gaps

### TAHAWY aggregation context

`TahawyCurrencyContextEntry` currently carries only `source_currency` and `source_minor_digits`. `summarizeTahawyAggregationByCurrencyContext` groups by `${source_currency}:${source_minor_digits}`. It therefore merges two entries whose code and exponent match even if their immutable currency-definition releases differ.

Required future context key:
`(source_currency, source_minor_digits, source_currency_definition_release_id)`.

The pure helper should require a non-empty canonical release ID once the registry contract exists. It must not infer or fetch a release itself; the ledger/read-model caller must supply a release ID resolved from trusted persisted source evidence. Output should retain the release ID so downstream callers cannot accidentally collapse the contexts again.

### FX conversion writer

`persistCurrencyConversion` reads the immutable rate snapshot's ID, currency pair, and scaled rate. It resolves both minor-unit exponents through runtime `getCurrencyMinorDigits()`, compares them with request digits, and persists source/target digits without source/target definition-release IDs.

The conversion idempotency identity is currently `(purpose, reference_type, reference_id, rate_snapshot_id)`. Payload equality compares amounts, currency codes, minor digits, rounding rule, and conversion-rule version. It cannot detect a changed source or target definition release when the currency code and exponent remain unchanged.

Required future contract:
- Persist source and target definition-release IDs on the conversion, or reference immutable release-bound source/target definition evidence with equivalent guarantees.
- Resolve both IDs server-side from trusted immutable rate/source evidence; never trust client-supplied release IDs.
- Include both release IDs in exact retry equality and post-write readback.
- Ensure the rate snapshot itself pins the release identity for each currency leg, or establish an equally strong immutable FK ancestry.
- Preserve the existing reporting/comparison-only scope and settlement fail-closed behavior.

### Existing test coverage boundary

The FX writer tests already cover exact retry, concurrent exact retries, conflicting payloads, ambiguous/lost acknowledgement reconciliation, int64 bounds, runtime precision mismatch, rate-snapshot pair mismatch, and settlement rejection. These are useful foundations but do not cover release identity.

The TAHAWY book tests exercise source ownership, exact beneficiary/amount, held-source constraints, reservation and compensation, but fixtures do not carry a currency-definition release ID. They cannot detect cross-release aggregation.

## Required regression cases after registry schema is approved

1. Same code + same exponent + different release IDs produce separate TAHAWY aggregation contexts.
2. Same logical FX identity + identical source/target release IDs reuses the original row.
3. Same logical FX identity + changed source release ID conflicts and leaves the original row unchanged.
4. Same logical FX identity + changed target release ID conflicts and leaves the original row unchanged.
5. Release IDs are resolved from trusted persisted source/rate snapshot evidence; forged caller values cannot select them.
6. Existing reporting conversions and historical TAHAWY claims remain readable after a release is superseded or suspended for new transactions.
7. Settlement remains rejected in both application and database boundaries.

## Gate

This finding belongs after the approved immutable currency-release governance and source-time tuple design, and before FX/TAHAWY production writer changes. It does not authorize a migration, currency activation, historical backfill, conversion writer change, TAHAWY claim/reversal, settlement, payout, or money movement.

Verification classification: **static source review only; tests not run; no implementation change**.


## 2026-11-09 — exact FX/gold/TAHAWY migration-chain cross-check

Additional static inspection of the actual checked-in migrations on this branch:

- `0018_currency_conversion_snapshots.sql` creates immutable `exchange_rate_snapshots` and `currency_conversions`. The rate snapshot binds currency codes, scaled rate, source reference and effective/capture timestamps. The conversion binds amount, source/target currency, minor digits, rounding and conversion-rule version. Neither row contains a currency-definition release ID.
- `0019_gold_reference_fx_fallback.sql` creates immutable gold price snapshots with currency + minor digits, and gold conversion rows linked to source/target price snapshot IDs. Neither gold price snapshot carries a currency-definition release ID.
- `0020_gold_reference_timestamp_instant_match.sql` and `0026_gold_effective_instant_comparison.sql` replace the gold-conversion guard so it compares valid effective instants using `julianday()`, rather than timestamp text. `0021_currency_snapshot_timestamp_integrity.sql` requires valid FX/gold timestamps and capture time at or after effective time. `0027_gold_timestamp_precision.sql` rejects gold timestamp precision finer than milliseconds because SQLite instant comparison is millisecond-limited.
- `0022_currency_conversion_idempotency_payload.sql` rejects any second row with the same logical conversion identity at the database boundary. Exact retry reuse is therefore an application read/reconcile behavior, not a database upsert. It checks duplicate identity but cannot compare a missing release tuple.
- `0023_currency_conversion_rule_version.sql` pins `fx-minor-units-v1`; `0024_gold_reference_conversion_rule_version.sql` pins `fx-gold-reference-v1`; `0025_gold_same_currency_identity.sql` enforces identity for same-currency gold conversion.
- `0052_currency_conversion_settlement_fail_closed.sql` rejects `purpose='settlement'` directly in SQLite. This must remain intact in any future additive migration.
- `0073_currency_conversion_canonical_identity.sql` rejects surrounding whitespace in conversion reference identity.
- `0074_tahawy_aggregation_fx_snapshot_consistency.sql` checks a TAHAWY claim's FX snapshot against source currency, rate source and exact `effective_at` text. It does not check currency-definition release identity. Its exact-text timestamp equality is stricter than the gold instant-equivalence rule; preserve this historical predicate unless a separately reviewed compatibility decision explicitly changes it.
- `0072_tahawy_aggregation_book.sql` stores source currency and digits plus optional FX snapshot metadata; `0079_tahawy_source_reversal_requires_compensation.sql` requires exact claim compensation before terminal source reversal. Future release identity must join the immutable claim and reversal equality tuple; legacy rows remain unknown rather than being backfilled by inference.

### Migration design consequences

1. Add release references only to new FX/gold snapshot and conversion evidence through a coordinated additive schema contract. Do not update old snapshots or conversions to point at the current release.
2. Enforce each new snapshot's currency, digits and release ID against the exact immutable release-scoped definition. A rate snapshot has two currency legs; a gold price snapshot has one. A gold conversion should derive each leg's release identity through its respective price snapshot and verify the full tuple.
3. Preserve current uniqueness/idempotency identities and extend payload equality/readback with source and target release IDs. Do not replace the current duplicate rejection with an upsert.
4. Keep both arithmetic rule-version guards, all timestamp integrity/precision guards, canonical reference identity, same-currency identity, immutable update/delete guards, and settlement fail-closed trigger.
5. Extend TAHAWY claim/reversal matching to include source release identity and ensure any FX evidence remains tied to the exact source definition. Historical claim rows with no release remain readable but cannot be treated as release-proven.
6. Add regression coverage for offset-equivalent gold timestamps, malformed/capture-before-effective timestamps, sub-millisecond rejection, exact FX retry vs changed-release conflict, gold source/target release mismatch, TAHAWY source release mismatch, and settlement rejection at application + database boundaries.

**Disposition:** migration-source review only. No migration, writer, test, snapshot, conversion, TAHAWY claim, registry release, or financial state changed. No Bun tests were run.