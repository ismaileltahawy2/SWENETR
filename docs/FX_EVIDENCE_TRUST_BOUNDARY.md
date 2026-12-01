# FX Evidence Trust Boundary

**Status:** Engineering control requirement  
**Applies to:** Direct quotes, gold-reference snapshots, cross-rate legs, and TAHAWY FX conversion.

## What the evidence selector proves

The application helper `selectFxConversionMethodFromEvidence` verifies that the supplied evidence has a non-empty source label, an explicit valid timezone-qualified timestamp, acceptable freshness, and aligned effective instants for gold references or cross-rate legs. It then applies the configured priority: direct quote, gold reference, cross-rate, or unavailable.

These checks establish timestamp and shape validity only. A caller-supplied source string is metadata, not proof that a provider is approved or that the quote was actually obtained from that provider.

## Required controls before financial reliance

A production caller must not treat the evidence selector alone as provider authentication or settlement authorization. Before a quote can be used for a financial decision, the surrounding ingestion and authorization path must:

1. Resolve the provider from a server-controlled registry or allowlist; never trust a browser-supplied provider name as authority.
2. Verify the provider response through the approved transport/authentication mechanism and preserve a stable source reference or response digest where appropriate.
3. Validate pair direction, currency codes, configured currency precision, positive rate, source/target identity rules, and the quote's effective/captured timestamps.
4. Apply the configured maximum age and future-skew policy using a trusted clock.
5. Freeze the quote/evidence identifiers and conversion-rule version with the resulting conversion record.
6. Keep valuation separate from settlement authorization; a valid rate is not permission to move funds.
7. Fail closed to `unavailable` / manual review when provider identity, quote provenance, currency precision, or evidence integrity cannot be established.

## Timestamp consistency

Gold fallback requires both currency reference prices to describe the same effective instant. Cross-rate conversion requires every leg to be fresh and aligned to that same instant. ISO timestamps can express one instant using different offsets; compare parsed instants, not raw timestamp strings. Database constraints that enforce this rule must reject malformed timestamps rather than treating them as equal.

Migration `0021_currency_snapshot_timestamp_integrity.sql` adds database insert guards requiring parseable effective/capture timestamps and capture time at or after effective time for both FX and gold-reference snapshots. It also enforces identity rates for same-currency FX snapshots. SQLite's timestamp parser is a database-level integrity check, not a substitute for the application's strict timezone-qualified ISO timestamp validation.

Migration `0022_currency_conversion_idempotency_payload.sql` rejects a second conversion record with the same logical identity (purpose, reference type, reference ID, and rate snapshot), rather than silently allowing a replay or conflicting result. The application should still make retries explicit and idempotent: a duplicate request must load and verify the existing immutable result instead of inserting another row. Database rejection alone is not a user-friendly retry strategy.

Migration `0023_currency_conversion_rule_version.sql` rejects inserts whose `conversion_rule_version` is not `fx-minor-units-v1`. A future arithmetic rule must introduce an explicit, reviewed version transition rather than allowing unknown or legacy version labels to enter new records.

## Conversion arithmetic integrity

`assertCurrencyConversionMatchesSnapshot` in `src/lib/commerce/currency-conversion-idempotency.ts` checks the requested conversion against the frozen snapshot using integer arithmetic. It verifies the snapshot ID and currency pair, the rate scale, supported precision and rule version, and the target amount under the declared rounding rule. Same-currency conversions must preserve the amount and use an identity-rate snapshot. Call this guard with a trusted snapshot loaded from immutable storage before inserting a conversion record; do not build the snapshot object from untrusted request fields. This is an application-layer invariant and does not replace database immutability, provider authentication, or settlement authorization.

## Operational tests required

- Approved provider succeeds; unknown or unapproved provider fails closed.
- Caller cannot elevate trust by changing only a source label.
- Stale, future-out-of-policy, malformed, or mismatched-pair quote is rejected.
- Gold and cross-rate inputs with equivalent timestamps in different offsets are accepted; genuinely different instants are rejected.
- Quote evidence, conversion result, and idempotency reference remain bound to the same immutable operation.
- A rejected or unavailable valuation cannot proceed to settlement.
- Snapshot insertion rejects malformed timestamps, capture-before-effective chronology, and non-identity same-currency rates.
- A duplicate logical conversion identity is rejected even if a retry changes its amount, rounding rule, or rule version.

## Current implementation boundary

`src/lib/commerce/fx-source-registry.ts` provides an exact-match allowlist primitive, with boundary tests in `tests/fx-source-registry.test.ts`. `src/lib/commerce/fx-trusted-conversion-evidence.ts` applies that allowlist before the existing freshness and route-priority checks, with tests in `tests/fx-trusted-conversion-evidence.test.ts`. The allowlist must be constructed from trusted server configuration and must never come from request data. These checks do not authenticate provider responses or prove quote provenance.

The evidence-selection helper still does not authenticate providers, calculate amounts, or authorize settlement. Do not represent the controls above as enforced end-to-end until provider authentication is wired into trusted ingestion and authorization paths and tested there.


## 2026-11-10 — FX snapshot timestamp precision boundary

Migration `0170_fx_timestamp_precision.sql` adds a database insert guard on both `exchange_rate_snapshots.effective_at` and `captured_at`, rejecting timestamp text with more than three fractional-second digits. This complements migration 0021: SQLite's `julianday()` comparison is millisecond-granular, so accepting finer textual precision could collapse distinct instants during the capture-at-or-after-effective comparison.

A schema regression test now exercises all three cases against the complete ordered migration chain: a valid three-digit fractional timestamp is accepted; a four-digit effective timestamp is rejected; and a four-digit capture timestamp is rejected. This is a database-boundary regression only. It does not authenticate a quote provider, validate source publication semantics, establish currency precision provenance, or authorize conversion/settlement.

The application freshness helper independently accepts at most three fractional-second digits in timezone-qualified provider timestamps. The SQL trigger is defense in depth for direct database insertion. No existing snapshot is rewritten; the guard applies to new inserts only.


## 2026-11-10 — reporting handler snapshot trust boundary

The authenticated `createOrderReportingConversion` action loads the requested `exchange_rate_snapshots` row by ID and checks that its `source_currency` matches the owned fulfilled order. It then derives source amount/currency from the order and computes a reporting conversion. The action does not load or require provider-authentication evidence, a source-registry release, or a quote-publication evidence relation for the selected snapshot.

The reviewed application source contains no production quote-ingestion writer or provider fetch/parser that creates `exchange_rate_snapshots` or `gold_reference_price_snapshots`. The CBE ingestion document remains proposal-only. Accordingly, the reporting action's snapshot lookup proves row existence and pair compatibility, not provider authenticity or quote provenance. This is a reporting/valuation trust gap; the action remains explicitly non-settlement and does not move money.

Until an approved ingestion/evidence writer exists, any snapshot eligible for reporting must be treated as provenance-unverified unless independently established by an authorized operational process. Do not activate financial reliance, settlement, or currency enablement on the strength of row immutability, the free-text `rate_source`, or caller selection of a snapshot ID. A future handler should require the snapshot to join to immutable, server-authenticated source evidence and a reviewed currency-definition release before valuation is treated as trusted.


## 2026-11-10 — evidence-helper call-site and precision-runtime audit

A bounded call-site review compared the FX evidence helpers with the actual commerce entrypoints and conversion writer:

- `selectFxConversionMethodFromEvidence` and `selectFxConversionMethodFromTrustedEvidence` are exercised by their focused unit suites, but neither helper is imported or invoked by the reviewed `src/lib/api/commerce.functions.ts`, `src/lib/commerce/currency-conversion-writer.ts`, or `src/server.ts` entrypoints. The trusted wrapper accepts an injected `ReadonlySet<string>`; the helper's contract requires trusted server construction, but the wrapper itself does not load or bind a server-owned policy release.
- The reporting action calls `getCurrencyMinorDigits` for the order source currency and snapshot target currency. The shared conversion writer independently calls it again for both currencies and compares the result with caller-provided digit fields. This is runtime consistency checking, not a historical currency-definition release binding.
- The TAHAWY aggregation-choice handler also resolves source minor digits through `getCurrencyMinorDigits` before writing its claim row. The stored digits are a runtime-derived snapshot but are not linked to an immutable SIX-backed SWENETR currency-definition release.
- The reviewed evidence-selection helpers accept a source label and timestamp as input. They can apply allowlist membership, freshness windows, and route priority, but they cannot prove that the quote was fetched from that source, authenticate a provider response, or bind a quote to immutable ingestion evidence.

**Disposition:** helper-level tests demonstrate the helpers' isolated validation behavior only. They do not establish that production reporting or TAHAWY application paths enforce those checks. The reporting handler's current behavior remains the previously documented snapshot-existence/source-currency/arithmetic path; do not describe the helper suite as end-to-end source or freshness enforcement.

**Required next design gate:** define and approve a server-owned, versioned source-policy/evidence loader; specify how a snapshot is joined to authenticated provider evidence; approve quote freshness and valuation-time semantics; and bind source/target precision to immutable currency-definition release identities. Only then should the helpers be wired into application paths with endpoint-level Worker/D1 tests. No arbitrary allowlist, freshness duration, target-pair policy, or registry release is introduced by this audit.

**Scope:** static source and test inspection only. No runtime code, schema, test, FX snapshot, conversion, TAHAWY claim, currency registry, provider configuration, financial state, settlement, payout, deployment, or merge changed. No local Bun or hosted D1 execution claimed.
