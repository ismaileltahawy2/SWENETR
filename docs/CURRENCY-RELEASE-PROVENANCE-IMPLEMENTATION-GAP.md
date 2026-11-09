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
