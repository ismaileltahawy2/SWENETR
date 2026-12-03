> **ACTIVE FX SCOPE REFERENCE — SUBORDINATE TO CANONICAL POLICY (2026-11-27).** FX is indicative product-display only and must not enter commission, reporting, TAHAWY, reserve, Budget Surplus or settlement calculations. The consolidated currency/FX boundary is in [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md).


## 2026-11-07 — Explicit-selection and quote-method clarification

The phrase “selected/home display currency” means a currency the customer explicitly chooses in SWENETR. Do not derive, preselect, or silently substitute it from country, IP address, billing/shipping address, locale, browser/device language, or UI language. Without an explicit selection, show the merchant's original price only.

The default future quote method is one direct provider-published pair for which the exact pair and intended commercial display use have documented rights clearance. Do not blend providers, invert quotes, pivot through EUR/USD, derive cross-rates, or use gold valuation bridges by default. Any such alternative requires separate source-rights and methodology review plus explicit owner authorization. No provider or quote path is active, and this clarification does not authorize code/schema changes or foreign-currency product/order support.
# Owner Decision — FX Display-Only Scope

**Date:** 2026-11-06  
**Status:** Approved policy boundary; provider and production implementation remain unapproved.

## Decision

SWENETR needs exchange rates only to show customers an indicative equivalent of a foreign-currency product price in the customer's selected display currency.

Exchange rates are not needed for commission calculations, commission reports, financial reports, settlement, payouts, reserves, or wallet accounting. Commissions and every related entitlement remain denominated in the underlying deal currency from calculation through ledger and payout. Financial reports must show separate totals per currency and must not convert or add unlike currencies into a synthetic total.

## Product display rules

- The merchant's original product amount and currency remain canonical.
- The local-currency equivalent is secondary, approximate, informational and non-binding.
- It must not overwrite the product price, alter checkout, determine the order currency, or enter a financial ledger.
- Use an explicit customer display-currency preference. Do not infer settlement currency from locale, IP address or device language.
- Show the original price only when the customer has no explicit display-currency preference or a fresh supported rate is unavailable.
- Display the rate source and observation timestamp; define freshness and stale-rate behavior before implementation.
- Presentation rounding must never be reused for accounting minor-unit precision or transaction arithmetic.

## Technical boundaries

- FX display retrieval/read models must be separate from financial currency-conversion writers, commission writers, order snapshots, reserves and settlement.
- No FX-derived amount may become an amount due or payout value.
- No provider or ingestion route is approved for production by this decision. Frankfurter remains an evaluation candidate only; CBE/SIX reuse and licensing gates remain open where applicable.
- Existing historical conversion records remain immutable. Existing reporting conversion code must be audited and retired/disabled only through a separately tested code change.

## Explicit non-actions

This decision alone does not modify runtime code, schema, product creation, financial records, historical conversions, commissions, settlement, payouts, provider credentials, ingestion, or deployment.
## 2026-11-06 — Reporting conversion path retirement verified

The separately tested retirement has now been implemented and verified on the active SWENETR branch:

- `resolveFulfilledOrderReportingConversion` is a fail-closed retired service that immediately rejects and performs no database reads or writes.
- `persistCurrencyConversion` rejects every new `purpose="reporting"` request before database access, regardless of target currency.
- Historical conversion rows remain immutable and available only through explicit read-only history access; no reporting workflow may replay or create a new row.
- Regression tests use database doubles that throw on `prepare()` to prove the retired service and reporting writer reject without database access.

The code retirement commit `370a0294292eb9cfd11aafd6a5c040f60a161d14` passed CircleCI. The final documentation commit on the current branch is `56e920aca0b79228bb1e8224eda83e48344bcc7a`, also verified `ci/circleci: verify` success.

This closes the financial reporting FX writer retirement requirement. It does **not** authorize product-display FX. The generic `purpose="comparison"` conversion writer is not an approved display-quote path and must not be reused for product display, because it persists into the financial conversion table. Product display requires a separate read-only quote model/path and independent source/licensing/freshness approval.


## Current implementation status — 2026-11-07

The implementation actions called for above have been completed and verified on the active branch:

- The fulfilled-order reporting conversion service fails closed before database access.
- The application conversion writer rejects both `reporting` and `comparison` purposes before database access.
- Migration 0158 blocks direct SQL inserts for both purposes. Historical rows are preserved and immutable.
- Shared storefront/merchant formatting no longer exposes unapproved foreign-currency minor-unit integers as if they were major-unit prices; EGP formatting remains unchanged.
- These changes do not provide an FX quote or a converted customer display amount.

This status supersedes the earlier statement that the comparison writer capability remains available. No provider or production ingestion is approved. Customer-facing display FX, customer preference storage, source licensing, quote freshness policy, precision registry activation, and foreign-currency product/order support remain separate open gates.


## 2026-11-07 — Follow-up enforcement and storefront boundary

Additional implementation safeguards have passed CircleCI on the active branch:

- Migration 0160 now enforces the existing EGP-only, two-minor-digit policy for new TAHAWY aggregation claims at the SQL boundary, matching the application writer. It does not rewrite historical foreign-currency claims and does not block exact compensating reversals.
- The legacy TAHAWY FX arithmetic module is explicitly deprecated; it remains isolated mathematical reference/test code and is not an approved financial or aggregation conversion path.
- The retired conversion writer no longer contains unreachable precision-resolution or insert logic. Its public write function is a permanent fail-closed compatibility boundary; historical rows are exposed only through a read-only lookup.
- Product creation and ordinary order placement remain EGP-only. Order placement rejects a foreign-currency product before price/commission calculation and stock reservation.
- The shared storefront formatter still suppresses foreign-currency minor-unit integers. Future original-currency display requires an authenticated precision tuple; a converted equivalent additionally requires an independent, fresh, legally cleared display quote.

No FX provider, quote ingestion, customer display-currency preference, precision registry, foreign-currency order support, settlement conversion, or payout capability was enabled.


## 2026-11-08 — isolated read-only CBE provider implemented (not activated)

Added `src/lib/commerce/cbe-official-rates-provider.ts` as an isolated read-only adapter for the approved official CBE public page. It performs one ordinary HTTPS GET to the exact CBE Official Exchange Rates page, validates each redirect manually before following it (maximum three, same official HTTPS host only), requires the final response URL to match the validated request, requires HTTP 200 and HTML/UTF-8, caps the response at 1 MiB while streaming, hashes the raw response bytes, invokes the strict 18-row parser, and rejects a publication date outside the explicit freshness window.

The adapter generates the UTC retrieval timestamp and Egypt-local calendar date from the server clock (`Africa/Cairo`); only `maxAgeDays` is a mandatory caller-supplied policy input. It has no default freshness threshold, no database/cache dependency, and no financial writer. It does not calculate converted product prices, write quotes, alter products/orders, or connect to a customer-facing route. This is a provider primitive only, not production activation.

Regression tests cover server-clock-derived Cairo date, mandatory freshness input, manual redirect allow/deny (including rejecting an automatic redirect), final URL/origin, response digest, HTTP/content-type/encoding/body-size failures, parser rejection, and stale-rate rejection. CircleCI passed on exact code/test head `1b9e5c5fa1e2c892470b7fdeb20731376fae5ef2`: https://app.circleci.com/workflow/d584451b-fc78-4b93-87ce-767f7233f304/job/43602104-2a07-4859-832f-b564c9a142de.

**Still not approved/implemented:** no freshness threshold or weekend/holiday policy has been selected; no cache, customer display-currency preference, quote serving endpoint, product price conversion, precision activation, or storefront display has been connected. Original merchant price remains the only supported display. All FX financial boundaries remain disabled.


### Approved CBE rate-side selection encoded — 2026-11-08

Added `selectCbeBankRateSide` / `selectCbeDisplayRate` as pure display-only helpers. They encode the already recorded owner decision: foreign-currency→EGP uses the CBE bank-buy side; EGP→foreign-currency uses the bank-sell side. The helper preserves the CBE quote denomination (`quoteUnits=100` for JPY) and performs no amount arithmetic. Foreign-to-foreign cross rates remain out of scope. Tests pass on exact code/test head `f2c4ab8626266bc987ed8d5a93d410ecabd53617`: https://app.circleci.com/workflow/93b15851-e0be-4a4c-ac2b-4430b9d23d64/job/d25aa110-4595-4b62-8322-4a4d549b2120.


### CBE redirect boundary hardened — 2026-11-08

The provider now requests with manual redirect handling rather than automatic follow. It validates each `Location` before making the next request and permits only HTTPS `www.cbe.org.eg` with no credentials or nonstandard port, with a maximum of three redirects. Off-origin redirects are rejected before any request is sent to that destination. CircleCI passed on exact code/test head `9b281885ea36fd37b633be41175808e5e4980b56`: https://app.circleci.com/workflow/2fe1d140-291b-4a73-ac06-89ff4a084349/job/4cb6a61f-90bc-420f-a1cb-38347265caa0.


## Owner-approved freshness policy — 2026-11-08

The owner approved a **maximum age of four calendar days** for the CBE Official Exchange Rates publication used solely for indicative product-display quotes.

- Age is calculated as the difference between the published CBE date and the current Egypt-local calendar date (`Africa/Cairo`).
- A publication exactly four calendar days old remains eligible; on the fifth calendar day it is stale.
- Friday/Saturday weekends and Egyptian public holidays do **not** extend the four-day limit. There is no automatic holiday/weekend grace period or inferred publication calendar.
- Future-dated, invalid, ambiguous, or older-than-four-day observations fail closed.
- If the quote is stale, missing, unsupported, or fails source validation, show the merchant's original price and currency only.
- This policy applies only to display information. It does not authorize FX in checkout, order snapshots, commissions, reports, reserves, wallets, settlement, or payouts.

The implementation now uses one non-overridable constant, `CBE_OFFICIAL_RATE_MAX_AGE_DAYS = 4`; provider callers cannot select a looser or different threshold. Exact four-day and fifth-day boundaries are covered by freshness and provider tests. This is not provider activation or customer-facing display activation.

## 2026-11-08 — Owner approval: separate accounting and presentation precision

Approved policy:

1. SIX, as ISO 4217 Maintenance Agency, remains the source authority for financial/accounting currency precision. CLDR data must not be used to authorize or calculate product/order/commission/ledger/reserve/wallet/settlement/payout amounts.
2. CLDR 49 normal `_digits` may be used only for localized indicative presentation formatting, pinned to the audited `cldr-json` 49.0.0 metadata file blob `3f66e0733c578ddea370fdcd2829263f31b40dfc`. Do not use CLDR cash digits or cash rounding for merchant-listed product amounts.
3. The optional CBE display quote path remains limited to the exact 18 currencies directly published by the CBE Official Exchange Rates parser. This does not activate other ISO/CLDR currencies or imply foreign-currency product/order support.
4. Unsupported or stale quote: show the original merchant price only. Without explicit customer display-currency selection, show the original merchant price only.
5. This approval does not authorize financial registry seeding, SIX data redistribution, foreign-currency commerce, checkout conversion, cross rates, or production display activation.

The corresponding narrow CLDR 49 precision resolver and CBE display arithmetic wrapper are implemented as isolated pure functions. Exact-head CI verification remains required before acceptance.


**Verification update — 2026-11-08:** The isolated CLDR 49 resolver, CBE arithmetic wrapper and validated quote-to-display composition passed CircleCI on exact head `f1a05a7e6766fac560f4fe9844a651af8a2ac0cd`: https://app.circleci.com/workflow/472fddc1-5286-4b0d-9cf5-17b6ce76a144/job/0dde59d6-a703-402f-ad33-18bc7cb2a540. This does not activate customer-facing FX display or any financial capability.
