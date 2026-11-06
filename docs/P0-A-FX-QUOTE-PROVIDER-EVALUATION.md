# P0-A — Indicative FX Quote Provider Evaluation

Date: 2026-11-07  
Status: Research only; no provider is activated.

## Scope

FX is required only for a secondary, approximate display of a foreign-currency product price in the customer's explicitly selected display currency. It must not affect the canonical merchant price, checkout/deal currency, commission, financial reports, reserves, wallets, settlement, payout, or accounting.

## Findings

**Frankfurter v2** documents daily rates for 219 currencies and 39 other assets from 108 central banks/official institutions, no API key, and commercial use of its blended rates. It encourages local caching of daily observations. It also warns that blended rates are its own calculations and may shift as new observations arrive; provider-specific endpoints remain subject to each provider's terms.

The EGP currency page reports coverage from 1994 to present and 28 providers. Frankfurter's provider directory identifies the Central Bank of Egypt (CBE) as an EGP-based official-rate provider with 19 currencies and coverage from 2024 to present. The CBE terms link resolves to the CBE disclaimer, but automated retrieval was rejected during this review; no CBE reuse permission is inferred.

The ECB framework says its reference rates are informational and not intended for market transactions. ECB statistics reuse requires attribution and no modification. An ECB-specific route is only useful for pairs it actually covers and is not a universal EGP source.

## Conditional technical recommendation

Preferred zero-cost technical candidate for general indicative display: **Frankfurter v2 blended daily rates**. Its coverage, EGP support, no-key access, and stated commercial use of blended output fit a secondary informational storefront equivalent.

For EGP display, separately evaluate the **Frankfurter CBE provider route** because it is identified as an official CBE rate. Do not use this route until CBE reuse rights are clarified.

This is not production/legal approval: Frankfurter states that underlying provider terms still apply and that it cannot grant rights it does not own. Check rights for the exact pair and method before activation.

## Future quote contract

Persist base/quote, rate, observation date, fetch timestamp, source method, provider attribution, API version, freshness deadline, and stale/missing status. Never silently mix blended, CBE-specific, and ECB-specific series. Do not compute cross rates from mismatched observation dates. If no fresh direct pair or coherent same-date pivot exists, show only the original price.

Label the converted amount indicative and non-binding. It must never become an amount due or enter a financial ledger.

## Gates

1. Confirm rights for Frankfurter blended output and underlying providers for required pairs.
2. Obtain CBE reuse clarification before using the CBE route.
3. Define attribution, freshness, rounding, stale fallback, and pair coverage.
4. Obtain explicit owner approval before connecting a provider, ingesting/caching quotes, or showing converted prices.
5. Test that quote refresh/formatting cannot write to orders, stock, commissions, reserves, wallets, reports, settlement, payout, or history.

Sources:
- https://frankfurter.dev/
- https://frankfurter.dev/license/
- https://frankfurter.dev/currencies/egp/
- https://frankfurter.dev/providers/cbe/
- https://www.ecb.europa.eu/stats/pdf/exchange/Frameworkfortheeuroforeignexchangereferencerates.en.pdf
- https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html

No provider, credentials, ingestion, cache, customer preference, converted price, schema, financial record, settlement, payout, or deployment was activated.


## Provider-method refinement after rights review

A more rights-conscious implementation should prefer **named official provider routes over Frankfurter's default blend**, wherever pair coverage permits:

- Use the ECB-specific route for a pair only when both currencies are covered by ECB reference rates for the same observation date. ECB's official reuse policy permits free commercial/non-commercial reuse of public ESCB statistics with source attribution and no modification; third-party data are excluded absent originator permission. ECB rates remain informational and non-transactional.
- Use the CBE-specific route for EGP pairs only after written CBE reuse-rights clearance. Frankfurter identifies CBE as the official EGP-based rate source, but its CBE terms link could not be retrieved in this review.
- Use the Frankfurter blended route only as a separately identified fallback candidate after the provider constituents/terms for the exact requested pair have been checked. Its general commercial-use statement does not override underlying provider rights.
- If a direct pair is unavailable, a cross-rate may be calculated only from two same-date observations with a single documented provider/method policy. If this cannot be established, fall back to the original merchant price.

This refines, rather than activates, the earlier technical recommendation. Frankfurter remains a useful free API/normalization interface; it is not automatically the legal source of every rate it returns. The preferred implementation is a per-pair, provider-specific, rights-cleared route, with CBE pending and ECB the clearest currently documented reuse policy.

Additional first-party source: ECB policy regarding reuse of ESCB statistics — https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html
