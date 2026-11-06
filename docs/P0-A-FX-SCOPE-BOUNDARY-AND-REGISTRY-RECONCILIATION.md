# P0-A — FX scope boundary and currency-registry reconciliation

**Date:** 2026-11-06  
**Status:** Architecture clarification; documentation only.  
**Applies to:** `FOREIGN-CURRENCY-PRODUCT-DISPLAY-ARCHITECTURE.md`, `FX-DISPLAY-ONLY-IMPLEMENTATION-TRACKER.md`, `CURRENCY-PRECISION-REGISTRY-PLAN.md`, and `CURRENCY-PRECISION-CONTRACT.md`.

## 1. Owner-approved FX boundary

The owner's latest clarification is authoritative for the current implementation sequence:

- FX is required only to show a customer an indicative equivalent of a foreign-currency product price in the customer's selected display currency.
- FX must not be used in commission calculation, commission reporting, financial reports, reserves, wallets, accruals, settlement, payout, or any movement of money.
- A completed transaction and every commission entitlement remain denominated in the transaction's original currency.
- Financial reports must preserve separate totals by currency. They must not convert or sum unlike currencies into a synthetic common-currency total.
- The merchant's original price and currency remain the commercial source of truth. A display quote is secondary, indicative, timestamped, and non-binding. It must not change product price, checkout amount, order currency, commission basis, ledger entries, or payout currency.
- If the customer has no explicit display-currency preference, or no sufficiently fresh and supported quote exists, show the original price only.

This supersedes any earlier design wording that treats reporting FX as an intended active use case. The legacy reporting-conversion endpoint remains disabled. Historical conversion records, if present, remain immutable and are not deleted or rewritten.

## 2. Keep three separate currency contexts

1. **Product/deal currency:** the merchant's original price currency and the transaction currency allowed by the existing place-of-sale policy. It controls checkout, immutable order snapshots, commission arithmetic, entitlement ledgers, and settlement denomination.
2. **Customer display currency:** an optional presentation preference. It is not a transaction-currency selector and cannot change the deal's legal/commercial currency.
3. **Display quote:** a read-only FX observation for presentation, with provider/source, pair, observed-at time, retrieval time, freshness state, and rounding/presentation metadata. It is not a financial conversion record.

Do not reuse `currency_conversions` as the display quote store. That table is part of the financial/conversion audit domain and must not receive display-only quote writes. A separate read model/cache is required if and when display FX is implemented.

## 3. Precision source is not an FX-rate source

Two independent source decisions are required:

- **Transaction precision registry:** an immutable, versioned, reviewed source for currency codes, transaction eligibility, and accounting minor-unit digits used to create product/order/financial source facts. SIX/ISO 4217 remains the technical authority candidate, but project adoption, permitted internal/public use, licensing, classification, and update policy remain open. No SIX dataset may be seeded or bundled before those gates close.
- **Display formatting metadata:** locale-aware display precision/symbol conventions may use a separately reviewed presentation source such as a pinned CLDR release, provided it is never treated as accounting authority. CLDR 49 was rejected as the source of financial minor units because the recorded comparison found material divergences from SIX.
- **Display FX rate provider:** must be evaluated for the actual customer display pairs, freshness, timestamp semantics, source transparency, availability, commercial reuse terms, and cost. Frankfurter remains an evaluation candidate only; no rate provider is production-approved.

A rate provider does not establish currency minor-unit precision. A currency-code/precision source does not establish FX rates.

## 4. Reporting and accounting consequences

- Remove FX-based financial-reporting conversion from the future target architecture. Do not build replacement reporting conversion writers or report-level FX aggregation.
- Financial reports should group by transaction currency and preserve each currency's native integer amounts and precision provenance.
- If a future management report needs a cross-currency analytical view, that is a separate owner-approved non-financial valuation feature, clearly labelled as indicative and excluded from accounting totals. It is not part of current scope.
- Commission percentages and splits are calculated against the eligible gross sale value in the same deal currency. The 2.5% buyer-paid commission and 50/20/20/10 allocation do not require FX.
- TAHAWY/source precision lineage remains a separate accounting-context requirement; it must not be conflated with display quotes or display currency preferences.

## 5. Current implementation boundary

The following restrictions remain in force:

- Product creation is currently EGP-only and uses two minor digits.
- Order placement is currently EGP-only and rejects unsupported product currency before stock reservation.
- Migration 0153 independently enforces EGP for the new buyer-paid commission snapshot at insertion and fulfillment.
- Migration 0154 enforces order/allocation currency equality; preserve it for every future supported currency.
- No approved immutable transaction-currency precision registry/release is active.
- No customer display-currency preference or display-only FX quote path is implemented.
- No FX provider, commercial reuse licence, API credential, ingestion process, or production source is approved.

Do not remove EGP guards, edit migration 0153 in place, seed a registry, or enable foreign-currency orders as part of this documentation clarification.

## 6. Ordered next work

1. Complete a bounded repository-wide audit of currency-bearing writers/readers and all EGP-only application/database guards on the active branch. Record file/migration paths and distinguish transaction restrictions from display-only formatting.
2. Finish the minimum transaction precision registry proposal: exact supported-for-commerce subset, source evidence/provenance, classification, effective dates, immutable release/activation, licensing determination, and legacy-unknown handling.
3. Resolve SIX/ISO reuse and update terms for the intended private/internal and public-commercial uses. Until then, keep the dataset out of the repository and runtime.
4. Keep product/deal currency policy unchanged (place-of-sale rule) unless the owner explicitly supersedes it. Customer display currency remains presentation-only.
5. Only after registry approval, propose additive schema/runtime changes for product and order precision snapshots and a forward-only replacement for the 0153 EGP predicates. Preserve 0153's 250bp buyer-paid invariants and all 0154 currency-equality guards.
6. Separately design display-currency preference and a read-only display quote path. Define allowed pairs, provider/licensing, freshness threshold, stale/missing fallback, and presentation rounding. It must not write to financial conversion/ledger tables.
7. Test clean and populated database migrations, exact idempotent replay, registry rotation, unsupported currency rejection, 0/2/3/4-digit arithmetic, immutable history, commission conservation, and Worker/D1 parity before any activation proposal.

## 7. Explicit non-actions

This clarification does not implement multi-currency product entry, foreign-currency ordering, display-currency preferences, FX quote retrieval, financial reporting conversion, currency-registry seeding, rate ingestion, commission changes, TAHAWY issuance, settlement, payout, deployment, or any historical-data rewrite.
