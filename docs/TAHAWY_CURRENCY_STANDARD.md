> **Current controlling status (2026-11-07):** this standard defines TAHAWY's internal denomination and exact-arithmetic design; it does not authorize any FX conversion, cross-currency valuation, financial reporting conversion, wallet movement, settlement, payout, or SWENETR issuance. Its older direct → gold → cross-rate priority and TAHAWY FX helper instructions are historical design context only and are not active implementation policy. The owner-approved current FX scope is limited to a future indicative customer-facing product-price display, isolated from TAHAWY and all financial ledgers. New TAHAWY aggregation claims are EGP-only with exactly two minor digits and no FX evidence (migrations 0159/0160); historical rows remain immutable. No FX provider, gold bridge, cross-rate, or TAHAWY conversion path is active. Do not reuse TAHAWY FX arithmetic helpers for storefront display.

# TAHAWY (طحاوي) — Internal Monetary Subunit Standard

**Status:** Approved project rule  
**Rule version:** `tahawy-subunit-v1`  
**Recorded:** 2026-10-24

## Definition

TAHAWY is a virtual accounting subunit used to record and accumulate fractions of a currency's smallest conventional unit. It is not an independent currency and is not itself a payment instrument.

For each configured parent currency:

- 1 conventional minor unit = 100,000,000 TAHAWY.
- A TAHAWY balance may accumulate below one conventional minor unit.
- Once the balance reaches a complete minor unit, the system may convert that complete amount to the parent currency's minor unit for payment, subject to the payment method's supported precision and applicable rules.
- Any remainder below a complete minor unit remains an internal accounting balance; it must not be represented as independently payable cash.

## Currency identity and valuation

Every TAHAWY amount must remain attached to its parent ISO-style currency code and relevant precision/rule version. Equal TAHAWY counts in different currencies are not equal in economic value. TAHAWY must never be used to bypass foreign-exchange quote validation, evidence, freshness, or rounding rules.

## Exact arithmetic

Use integer arithmetic (BigInt where the supported range requires it) for subunit accumulation, conversion, and remainder handling. Do not use binary floating-point for monetary calculations. Conversion to a conventional minor unit must preserve the residual TAHAWY count instead of silently discarding it.

## External payment boundary

External payment instructions must use the parent currency and a supported conventional payment amount. The system must not send TAHAWY as a standalone currency code or imply that a bank, cash register, or payment rail can settle individual TAHAWY.

## FX policy

When a currency valuation path is required, use the approved order:
1. Verified direct quote.
2. Gold-reference fallback.
3. Verified cross-rate through an intermediary currency.
4. If no valid path exists, mark valuation unavailable and hold for review.

## FX conversion implementation boundary

The TAHAWY-to-TAHAWY FX helper uses the same frozen quote convention as the existing minor-unit converter: target major units per source major unit, scaled by 100,000,000. Its amount and rate inputs are integers, and the amount result remains a BigInt internal balance. It must only be called after the caller has selected and validated the quote using the approved evidence and priority rules. Currency precision must come from trusted currency configuration, not be guessed from the currency code. Rounding applies only to the internal TAHAWY integer result; conversion to payable minor units is a separate step that retains the remainder.

## Durable FX remainder and replay safety

When `convertTahawyExact` is used, the conversion record must persist the whole target-TAHAWY amount and the fractional remainder as an exact numerator/positive denominator pair. Persist the source amount and currency, target currency, frozen rate and rate convention, source/target minor-unit precision, rule version, quote/evidence reference, and a unique conversion/operation identifier alongside those values. Do not persist the remainder as a floating-point decimal.

The remainder is part of the converted value, not a second independent credit. Subsequent accumulation must combine it using exact rational/integer arithmetic and a defined normalization policy; it must not count both the original source value and the converted target value as spendable balances. If the same operation is retried, its idempotency key must resolve to the existing conversion record rather than crediting the whole amount or remainder again. A retry with the same key but different immutable inputs must be rejected for review.

A conversion is not complete merely because the whole-unit result was written. The whole amount and remainder must be committed atomically, or represented by an append-only ledger operation whose durable status makes partial writes recoverable. If the persistence layer cannot guarantee this, do not treat the conversion as settled. These are implementation requirements; this document does not claim that every current persistence path already enforces them.

This standard defines an internal unit and does not itself authorize FX conversion or payment.

## SWENETR denomination boundary — owner clarification (2026-10-27)

The rule `100,000,000 TAHAWY = 1 conventional minor unit of the relevant parent live currency` is independent of any SWENETR denomination. It must **not** be reused as a TAHAWY-to-SWENETR conversion ratio. The canonical SWENETR unit definition remains unresolved and must be explicitly reconciled and versioned before any SWENETR issuance, mining, conversion, threshold decision, redemption, or settlement. Until then, any aggregation arithmetic using a provisional ratio is planning-only and cannot unlock a user choice. Buying, selling, and market trading SWENETR remain prohibited.

## Intellectual-property action item

When SWENETR begins formal legal registration and engages legal/IP counsel, explicitly review TAHAWY for possible patent or other appropriate intellectual-property protection before any further public technical disclosure. Prepare a dated invention record and prior-art search, then ask a qualified Egyptian patent/IP professional to assess eligibility and filing strategy. Do not assume the concept is automatically patentable: Egyptian law excludes certain subject matter, including mathematical methods and programs/schemes, and requires novelty, inventive step, and industrial applicability. Preserve the original concept date and subsequent technical implementation history.

**Reminder trigger:** At the start of SWENETR's formal legal-registration process or first engagement with an IP lawyer, raise this TAHAWY protection review as a required agenda item.

## Current FX policy supersession — 2026-11-07

This section is controlling and supersedes the older “FX policy” priority list and implementation instructions above wherever they imply that TAHAWY may perform or rely on currency conversion.

- TAHAWY is not an FX valuation, currency conversion, settlement, or payout mechanism. Its internal subunit definition does not authorize any cross-currency conversion.
- No direct quote, gold-reference fallback, intermediary pivot, cross-rate, or TAHAWY FX conversion path is active or approved for new financial use.
- FX is limited to a separately approved future indicative customer-facing product-price equivalent. That display-only feature must remain outside TAHAWY, its aggregation claims, all reward/commission ledgers, and every financial record.
- New TAHAWY aggregation claims remain EGP-only, exactly two minor digits, and contain no FX evidence under the current application and SQL guards (migrations 0159 and 0160). Historical foreign-currency records remain immutable; exact compensating reversals are preserved.
- The legacy TAHAWY FX arithmetic module is deprecated and retained only as isolated historical/reference test code. Do not connect it to a production writer, aggregation claim, wallet, or storefront quote.
- Equal TAHAWY counts across different parent currencies must not be compared, added, or treated as equivalent economic value. Any future change to TAHAWY denomination or conversion requires a separate owner-approved, legally reviewed architecture decision.

No TAHAWY conversion, issuance, wallet movement, FX provider, quote ingestion, schema change, or deployment is authorized by this clarification.
