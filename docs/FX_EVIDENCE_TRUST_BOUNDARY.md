> **Current scope supersession (2026-11-07):** this document's original direct/gold/cross-rate priority and financial-reliance examples describe legacy architecture, not current authorization. The current owner policy permits only a future indicative customer-facing product-price display quote, isolated from all financial and TAHAWY ledgers. No financial reporting conversion, commission conversion, settlement, reserve, wallet, accrual, or payout FX is permitted. Default display method is a direct provider-published pair with exact-pair rights clearance; no gold bridge, pivot, inverse, blended rate, or derived cross-rate is enabled by default. Customer display currency must be explicitly selected. This trust-boundary helper is not an approved product-display quote implementation and must not be reused without a separate design and approval. No provider is active.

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
