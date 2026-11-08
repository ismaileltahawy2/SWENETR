# P0-A — Indicative FX Quote Provider Evaluation

> **Controlling disposition (2026-11-07; supersedes earlier conditional recommendations in this research note):** no provider is selected or production-approved. The earlier Frankfurter blended-rate preference is retained only as historical technical research, not as the implementation default. The default future method is a direct provider-published pair only after rights clearance for that exact pair and intended commercial display. Do not enable blended output, inversion, pivoting, or derived cross-rates by default. ECB reuse terms do not automatically authorize transformations; CBE remains blocked pending written rights clarification. If the exact pair is unavailable, stale, unattributed, or not rights-cleared, display only the original merchant price. The customer must explicitly select a display currency; never infer it from locale, country, IP, address, or device language. No provider, preference, ingestion, cache, or converted display is active. Existing EGP-only product/order guards remain unchanged.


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


## 2026-11-07 — Rights-first correction: provider-direct pairs only by default

The current official Frankfurter documentation exposes two separate facts that must be enforced together: its FAQ says the default blended rates are Frankfurter's own calculation and free for commercial use; its data licence says Frankfurter does not own the underlying rates and that provider terms apply wherever a provider publishes them. The API also exposes provider filtering and provider attribution for blended observations. Consequently, the general statement that blended output is commercially usable is not sufficient to establish the reuse rights of every underlying observation or pair in a mixed-provider blend. Keep the blend disabled until a documented rights assessment establishes the exact permitted use and attribution for the requested currencies.

The ECB reuse policy allows free commercial reuse of publicly released ESCB statistics with source attribution and no modification, excludes third-party data without originator permission, and warns that revisions may occur. The ECB website disclaimer separately says information may be freely used if reproduced accurately and attributed, and any user modification must be explicitly stated. These terms are not a blanket permission to transform EUR-based ECB observations into arbitrary cross-rates. For the default safe implementation, accept only a provider-published direct pair whose own terms permit the intended display; do not synthesize cross-rates from two ECB observations unless qualified legal review confirms the derived calculation is allowed and the UI explicitly identifies it as derived with both inputs.

### Revised source-selection rules

1. **Direct provider-published pair:** preferred. Record the provider, original pair, observation date, source URL/method, and attribution; use only when that provider's terms are cleared.
2. **Frankfurter blended pair:** blocked by default pending pair-level review of blend composition, underlying provider rights, attribution and commercial display. Frankfurter's FAQ statement alone is not enough to clear third-party data rights.
3. **Derived cross-rate:** disabled by default. Requires explicit source-rights/legal clearance, same-date inputs, traceable input observations, and UI disclosure that the amount is derived. If any requirement fails, show the merchant's original price only.
4. **CBE EGP pair:** blocked pending written CBE reuse-rights confirmation. Frankfurter's CBE provider profile does not grant CBE rights.
5. **ECB pair:** use only a directly published pair if available under ECB's reuse policy. For a derived pair, obtain qualified legal review first; ECB reference rates are informational, not transaction rates.

### Required behavior for unsupported display pairs

Do not pivot silently through EUR or USD. Do not combine rates with different observation dates, providers, or methodologies. Do not substitute a current rate for a stale rate without changing its observation timestamp. If a cleared direct pair is unavailable or stale, omit the converted display amount and retain the original merchant price. No error should block browsing or purchasing in the merchant's original currency.

Official sources reviewed:
- Frankfurter FAQ/API, including provider filtering and attribution: https://frankfurter.dev/
- Frankfurter data licence and provider terms: https://frankfurter.dev/license/
- ECB policy regarding reuse of ESCB statistics: https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html
- ECB disclaimer and copyright: https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html

This correction supersedes any earlier implication that Frankfurter blended rates or ECB-derived cross-rates are already cleared for SWENETR. No provider is approved or active.


## Controlling CBE owner authorization and freshness status — 2026-11-08

This controlling checkpoint reconciles earlier research language that required separate written CBE reuse permission. On 2026-11-07, the owner explicitly authorized using CBE's officially published public exchange-rate data for the narrowly scoped indicative product-display purpose, accepting this as a project-level risk decision rather than waiting solely for bespoke written permission.

This owner instruction:
- Is project authorization, **not** a legal opinion, a CBE-issued licence, or a guarantee that undocumented endpoints or restricted access methods are permitted.
- Is limited to the official CBE Official Exchange Rates public page, direct EGP pairs, the recorded Buy/Sell directional rule, source attribution, and ordinary public HTTPS retrieval.
- Does not authorize bypassing authentication, access controls, anti-automation controls, rate limits, or technical restrictions; no hidden endpoint guessing or third-party aggregator substitution.
- Is now paired with the owner-approved maximum publication age of four Egypt-local calendar days. There is no Friday/Saturday weekend or public-holiday extension; day five is stale.
- Requires original-price-only fallback whenever the CBE observation is stale, missing, malformed, unsupported, or cannot be verified.

The read-only CBE parser/provider and freshness tests are implemented on the active branch. This does **not** activate customer-facing converted prices. The explicit customer display-currency preference, authoritative precision context for the original foreign-currency amount, isolated display quote/read model, and end-to-end no-financial-side-effect acceptance remain separate prerequisites. Existing EGP-only product/order/commission controls remain unchanged.
