> **Current controlling disposition (2026-11-07; supersedes historical executive recommendations below):** FX is in scope only for an indicative customer-facing product-price equivalent. CBE Official Exchange Rates is the owner-selected preferred source for the EGP leg. The owner has expressly directed SWENETR to proceed on the operational assumption that CBE data officially published for public access may be used by the project; do not block this work pending separate written permission solely because the source is a government authority and the data is publicly displayed. This is an owner-approved project risk/assumption, not an independent legal opinion or proof of a particular API/automated-access method. Use an official, verifiable CBE publication/access route; preserve source evidence and attribution. Default to direct source-published pairs only. No blending, quote inversion, synthetic midpoint, EUR/USD pivot, derived cross-rate, or gold bridge. Customer display currency requires explicit customer selection in SWENETR; never infer it from country, IP, address, locale, or device/UI language. If a direct pair is missing or stale, show the original price only. FX is excluded from reporting, commission, reserves, wallets, settlement, and payout. Existing EGP-only product/order guards remain active. No provider, ingestion, or quote cache is active.

# P0-A — FX and gold source selection / evaluation plan

**Decision checkpoint:** 2026-11-07  
**Status:** CBE IS THE OWNER-SELECTED PREFERRED SOURCE FOR EGP PRODUCT-DISPLAY REFERENCE ONLY; OWNER HAS ACCEPTED PUBLIC-GOVERNMENT-DATA USE ASSUMPTION; ACCESS-METHOD VALIDATION STILL REQUIRED; NO PROVIDER CONNECTED  
**Budget rule:** EGP 0 until a paid dependency is proven necessary and separately approved.

## Executive recommendation

Do not force one vendor to serve every price domain. Use separate, explicitly typed source lanes:

1. **Global FX reference/reporting candidate: Frankfurter API v2.** It is the preferred first evaluation candidate under SWENETR's zero-cash constraint: the provider states that its blended rates are free for commercial use, require no API key, cover 239 currencies from 108 central banks/official sources, update daily, and permit local caching. Its EGP landing page currently reports 24 providers, but the page's displayed pair value does not match the latest bulk-rate endpoint sample retrieved on 2026-11-06; treat the landing-page count/value as cached or otherwise non-synchronous until verified. These are provider-published capabilities, not independent proof that Frankfurter is the most accurate source for SWENETR's pairs. Rates can be delayed, missing or revised; blended rates are Frankfurter's calculation, and underlying provider terms still apply. Use only for daily reference/reporting evaluation, never settlement.
2. **Egyptian-pound reference lane: Central Bank of Egypt (CBE).** Prefer the CBE's own published official exchange-rate series as the authoritative Egyptian reference when that exact rate type is required. The CBE site separately publishes official exchange rates and average client rates with buy/sell sides. Do not conflate those series. The public pages establish publication of rates and historical-data interfaces; they do not establish a supported public API, automated-ingestion permission, or a service-level guarantee. No production API integration is authorized until the endpoint, terms, access method and update schedule are verified.
3. **Premium FX comparator: Xe Currency Data API.** Keep Xe as the higher-capability paid alternative if Frankfurter's daily reference feed proves insufficient or if approved requirements need its alternative-source, central-bank, historical or bid/ask features. Xe's free trial lasts seven days and real trial data requires an organization email; the lowest current listed plan is paid. Do not subscribe unless separately approved. Xe capabilities/pricing are vendor claims and do not prove superior accuracy for SWENETR's selected pairs.
4. **Gold benchmark lane: LBMA Gold Price, subject to licence.** It is a benchmark administered by ICE Benchmark Administration, with intellectual-property rights held by LBMA. Usage for valuation/pricing, transactions, financial products or redistribution may require a licence. Treat it as a candidate benchmark only; do not ingest, display, store, redistribute or use it in a financial calculation until the exact SWENETR use is covered in writing and cost is approved.
5. **Secondary comparison candidate: Open Exchange Rates (OER).** It can be used as a comparison source only after plan eligibility is checked. Its own FAQ says the free plan is for personal, small-scale and open-source use and that commercial/ad-supported/business software should use a paid account. Therefore its free plan is not assumed eligible for SWENETR. Do not connect it as a production fallback on a free account.

## Current official product facts checked 2026-11-06

### Frankfurter — preferred zero-cost evaluation candidate

- The current official site describes a free, no-key API with daily rates for 239 currencies from 108 central banks and official sources, with history back to 1948. The provider says commercial use is permitted, daily observations may be stored locally for caching/historical analytics, and there are no monthly quotas (requests are still rate-limited to prevent abuse).
- The EGP currency page lists EGP coverage from 1994 onward and 28 contributing providers. The API supports provider expansion so the contributing-source evidence can be inspected for a rate response.
- Frankfurter explicitly says its rates may be late, missing or revised; blended rates are its own calculation, not an official rate from any one institution; the API is provided without warranty; and underlying provider terms apply to direct provider data.
- **Cost decision:** preferred first evaluation path at EGP 0. Use the blended daily feed only for reference/reporting. Retain response date, base/quote, provider breakdown, capture time, raw response and digest. No live data has yet been fetched or benchmarked by SWENETR.

### Xe — premium alternative

- Official product page currently lists Core at **USD 599/year** (10,000 requests/month, daily rates), Intermediate at **USD 1,799/year** (50,000/month, hourly and daily), and Prime at **USD 4,499/year** (150,000/month, 15-minute, hourly and daily). Enterprise is custom-priced.
- Xe states its API covers 170+ currencies and precious metals and includes its proprietary rate blender; its documentation describes rates sourced and validated from 100+ providers, central banks and financial institutions.
- Xe offers a seven-day trial. Its registration documentation says organization-email registrations receive real currency data, while personal-email registrations receive sample data. Trial availability and the applicable terms must be reconfirmed at signup.
- **Cost decision:** no paid plan. The trial is the only permitted initial evaluation path, if an eligible organization account is available and its terms permit the intended tests.

### CBE

- Official pages distinguish the CBE Official Exchange Rates from Average Client Rate in EGP and publish buy/sell values and historical-data pages.
- The public pages inspected do not prove a documented public API or permission for automated extraction/redistribution. The ingestion route must be confirmed with CBE or through a documented permitted interface before production wiring.

### LBMA / ICE

- LBMA states that IBA administers the LBMA Gold Price and that LBMA owns the intellectual property.
- LBMA/ICE state that use for valuation/pricing, transactions, financial products and/or redistribution can require an appropriate licence.
- No fee or licence category is assumed in this plan. Obtain a written quote and legal determination for SWENETR's precise display, internal storage, calculation, customer-facing and redistribution uses before any implementation.

### Open Exchange Rates

- The current signup page lists a free plan with hourly updates, USD base and up to 1,000 requests/month; paid Developer is USD 12/month with hourly updates and 10,000 requests/month.
- OER's FAQ says free access is intended for personal, small-scale and open-source use and directs commercial/ad-supported/business software to a paid plan. Treat SWENETR as business software for eligibility analysis; do not rely on the free plan as production-compliant.

## Data-domain separation and safety rules

- **Reference/reporting FX is not settlement FX.** Xe/OER mid-market or reference rates must not authorize payment, payout, buyer charge, seller proceeds, cash conversion or financial settlement.
- Settlement requires a distinct bank/payment-provider quote or other legally authorized source with explicit bid/ask side, amount, fees, quote timestamp, expiry, beneficiary/counterparty and replay/idempotency rules.
- CBE official rates, CBE average client rates and Xe mid-market rates are distinct series. Persist the exact series/type; never silently substitute one for another.
- Gold is a commodity benchmark, not a currency feed. Do not use a gold price to bridge currencies or silently implement the previously discussed gold fallback without a separately approved methodology and legal clearance.
- The existing project fallback order (deal-local price, gold fallback #2, cross-rate #3) is preserved as historical owner-approved policy context. This proposal does **not** supersede it. Its technical and legal safety needs a separate owner decision before implementation; no code may silently change that order.
- Every accepted snapshot must be immutable and include provider, exact product/series, source currency, target currency, rate direction, bid/ask/mid/reference type, captured/effective timestamps, timezone, raw-response digest, provider request/reference ID where available, precision-registry release, ingestion actor/job identity, approval evidence and source licence/terms version.
- Reject unknown source, malformed values, stale data, future timestamps, mismatched currency pair, missing precision provenance, unauthenticated ingestion, and conflicting duplicate evidence. Never infer trust from a free-text source label.
- Keep existing historical snapshots and conversions immutable. Do not backfill invented provenance or rewrite historic financial values.

## Evaluation protocol — no production activation

1. Start with Frankfurter v2's public daily reference feed and inspect provider expansion/coverage for each requested pair. Do not treat its public endpoint as a settlement quote. If a premium comparison is needed, obtain explicit owner authorization before creating an eligible Xe organization trial; do not paste credentials into chat and use a secret store only after the owner authorizes the connection.
2. Retrieve a bounded, timestamp-aligned sample for a defined set of pairs and dates (at minimum USD/EGP, EUR/EGP, GBP/EGP, USD/EUR, USD/SAR), including each observation date, contributing provider dates, source type and capture timestamps. Obtain CBE official and average-client series separately where available; compare Xe only if an authorized real-data trial is available.
3. Compare like-for-like series only. Record absolute/relative deviations, missing observations, stale intervals, weekend/holiday behavior, rounding/precision, rate direction, corrections and API error behavior. Do not label one source "most accurate" without a documented benchmark dataset and acceptance thresholds.
4. Have finance/legal review the intended use, source terms, retention, derived data, display, redistribution, jurisdiction and any licence.
5. Test authentication, key rotation/revocation, request limits, conditional requests, retries, timeout/backoff, duplicate suppression, clock skew, tamper-evident raw evidence and fail-closed behavior in an isolated test harness.
6. Only after evidence is accepted, design an additive ingestion/approval service and immutable snapshot schema. Include populated-database upgrade tests, malformed/stale/untrusted-source tests, concurrent duplicate ingestion tests, audit review and Worker/D1 rollback evidence.
7. Re-enable non-EGP reporting only through a separately reviewed change with exact-head CI success and explicit approval. This plan does not lift the existing restriction.

## Open gates / explicit non-actions

- No Xe, CBE, LBMA or OER account has been created or connected by this work.
- No API key, credential, subscription, licence, fee or paid service has been acquired.
- No live provider sample has been fetched or accuracy benchmark run.
- No FX or gold snapshot has been ingested or approved.
- No ingestion worker, database migration, registry seed or financial writer has been implemented.
- No historical data, balances, commissions, orders, payouts or settlement paths have been changed.
- The temporary restriction on new non-EGP reporting conversions remains in force. EGP reporting remains under the existing guard. Settlement, payout, wallet issuance, TAHAWY/SWENETR activation and public deployment remain separately disabled.

## Official references

- Frankfurter API and terms: https://frankfurter.dev/; https://frankfurter.dev/license/
- Frankfurter EGP coverage: https://frankfurter.dev/currencies/egp/
- Frankfurter provider breakdown and API v2: https://frankfurter.dev/docs
- Xe product/pricing: https://www.xe.com/platform/xecurrencydata/
- Xe API overview: https://developers.xe.com/docs/currency-data-api
- Xe API FAQ: https://developers.xe.com/docs/currency-data-api/faq
- Xe trial registration: https://developers.xe.com/docs/currency-data-api/registration-overview
- Xe authentication/usage: https://developers.xe.com/docs/currency-data-api/getting-started
- CBE official rates: https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates
- CBE average market/client rates: https://www.cbe.org.eg/en/economic-research/statistics/exchange-rates
- CBE official historical data: https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates/historical-data
- LBMA Gold Price and licensing: https://www.lbma.org.uk/prices-and-data/lbma-gold-price
- ICE IBA licensing: https://www.ice.com/iba/about
- OER pricing: https://openexchangerates.org/signup
- OER commercial/free-plan FAQ: https://openexchangerates.org/faq

**Decision requested later:** after the evidence-only evaluation and legal review, the owner must explicitly approve any provider contract, production use, change to the historic gold fallback rule, paid spend, or reporting-guard removal.


## Source-priority correction — zero-cost commercial FX reference — 2026-11-06

The first draft preferred an Xe trial as the initial global FX evaluation. After checking Frankfurter's current first-party API and licence pages, **Frankfurter v2 supersedes Xe as the first zero-cost evaluation candidate**. Its official documentation states commercial use is permitted for the blended feed, no API key or subscription is required, daily rates cover 239 currencies from 108 official/central-bank sources, local caching is permitted, and the EGP landing page has displayed a provider count that is not treated as synchronized evidence. This is a better fit for the project's EGP 0 cash budget and daily reporting scope.

Frankfurter is not proven more accurate than Xe, and its own terms warn that rates may be late, missing or revised, its blended rate is its own calculation, and provider terms apply. It remains reference/reporting only. Xe is retained as a premium comparator if actual tests show Frankfurter is insufficient and the owner separately authorizes a real-data organization trial or paid service. CBE remains the primary Egyptian official reference series; LBMA remains licence-gated; OER's free tier remains unsuitable as an assumed business-production source.

This update does not resolve the currency-precision registry/licensing gate, does not establish a production ingestion source, and does not lift the non-EGP reporting restriction.


## Public API sample check — 2026-11-06 (exploratory, not a benchmark)

A public, unauthenticated request to `https://api.frankfurter.dev/v2/rates?base=USD` was inspected on 2026-11-06. The response contained:

| Quote | Returned rate | Observation date in response |
|---|---:|---|
| EGP | 54.645 | 2026-11-05 |
| EUR | 0.88873 | 2026-11-06 |
| GBP | 0.74227 | 2026-11-06 |
| SAR | 3.75 | 2026-11-06 |

Important findings:

- The response is not a single synchronized valuation timestamp: quote rows carry different observation dates. A consumer must persist each row's own date and must not relabel the full response with one captured date.
- The Frankfurter EGP landing page currently displays USD/EGP 52.165 and lists 24 providers, which does not match the bulk endpoint's USD/EGP 54.645 observation dated 2026-11-05. This demonstrates that the landing-page display/provider count cannot be treated as synchronized live evidence; use the API response and per-row provider expansion/coverage for any later evaluation.
- This was one public endpoint inspection, not a historical stability test, provider-level source audit, independent accuracy benchmark, or CBE comparison. No provider-expansion payload was obtained in this check.
- No rates were written into SWENETR, no API integration or credentials were created, and no reporting guard was lifted.

**Evaluation disposition:** Frankfurter remains the preferred EGP 0 candidate for a bounded daily-reference evaluation, but the EGP observation-date/provider lineage must be resolved before ingestion design. CBE official series comparison is still required. Do not treat a blended mid-market observation as settlement data or as proof of the legally correct rate for an Egyptian transaction.

References:
- Bulk sample endpoint: https://api.frankfurter.dev/v2/rates?base=USD
- EGP landing page: https://frankfurter.dev/currencies/egp/
- API documentation/provider expansion: https://frankfurter.dev/
- Licence and source caveats: https://frankfurter.dev/license/


## EGP provider-level comparison against CBE — 2026-11-06

A provider-expanded single-pair request was retrieved from Frankfurter:
`https://api.frankfurter.dev/v2/rate/usd/egp?expand=providers`

It returned a blended USD/EGP rate of **54.643**, observation date **2026-11-05**, with 20 provider observations. The included `CBE` provider row was **53.942** on 2026-11-05. The other returned provider values ranged from 53.899 to 55.583; at least one provider observation was dated 2026-10-29, while several were dated 2026-11-04 and 2026-11-05. The landing page's displayed count of 24 therefore does not equal the 20 rows in this provider-expanded response.

The Central Bank of Egypt's own tables for 2026-11-05 returned:

| CBE series | USD buy | USD sell | Midpoint (derived) |
|---|---:|---:|---:|
| CBE Official Exchange Rates | 53.8726 | 54.0120 | 53.9423 |
| Average Market Rate in EGP | 53.8706 | 53.9706 | 53.9206 |

The Frankfurter provider row labelled `CBE` (53.942) agrees with the midpoint of CBE's official buy/sell values (53.9423) to rounding. The Frankfurter blended rate (54.643) is approximately **1.30% above** that official midpoint and approximately **1.34% above** the Average Market Rate midpoint. The blended output is therefore not interchangeable with the CBE series for USD/EGP. Do not use Frankfurter's blended EGP rate as the Egyptian reference when the CBE official series is the required basis.

**Updated source disposition:**

- For EGP reference values, the preferred factual source is the CBE's own official buy/sell series, preserving buy and sell separately and the exact publication date. The Average Market Rate is a separate series and must not be substituted or merged.
- Frankfurter v2 remains a candidate for non-EGP daily reference pairs and cross-checking only. Its default blended feed is not accepted as the primary EGP series.
- This comparison is a single-day sample. It does not prove long-term accuracy or justify automatic ingestion.
- The CBE website disclaimer states that its content is CBE copyright; users may make personal use or short extracts for personal use, and CBE must be cited when information is distributed or reproduced. It does not clearly grant an automated commercial data-ingestion or redistribution licence. Written permission or a qualified legal determination is required before automated commercial ingestion.
- No source data were persisted to SWENETR. No ingestion integration, credentials, schema change, settlement, or reporting-guard removal occurred.

References:
- Frankfurter provider-expanded USD/EGP: https://api.frankfurter.dev/v2/rate/usd/egp?expand=providers
- CBE Official Exchange Rates: https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates
- CBE Average Market Rate: https://www.cbe.org.eg/en/economic-research/statistics/exchange-rates
- CBE website disclaimer: https://www.cbe.org.eg/en/disclaimer


## Owner clarification — FX is for customer-facing foreign-product price display only — 2026-11-06

This owner clarification supersedes the earlier assumption that SWENETR needs FX for commission reporting or financial reporting conversions.

### Approved purpose boundary

- FX reference rates are needed only to show a customer an indicative equivalent of a foreign-currency product price in the customer's selected/home display currency.
- The merchant's original product price and currency remain canonical. The converted display value is informational, approximate and non-binding; it must never overwrite the listed price, become a new product price, or be treated as the checkout amount.
- At checkout, the order is denominated in the product/deal currency under the accepted transaction policy. Commission, referral entitlements, reserves, accruals, ledgers and payout obligations remain denominated and settled in that same deal currency. No FX conversion is required to calculate, allocate, report or pay those entitlements.
- Financial and commission reports must preserve currency separation and show totals per currency. They must not convert or add unlike currencies into a synthetic total.
- FX rates are not required for commission reports, financial reporting, settlement, payout, reserve release or wallet accounting. Any such FX use is outside the approved scope unless the owner separately authorizes it.

### Display-only implementation requirements

- Keep FX display-rate retrieval/read models separate from financial currency-conversion writes and from every settlement or commission writer.
- Preserve the original amount/currency and display the indicative local-currency equivalent as a secondary value, clearly labelled as approximate and with the rate's source and observation timestamp available to the UI.
- The display path must not write a financial conversion ledger, alter immutable order snapshots, create an amount due, or affect idempotency/settlement.
- Use the customer's explicit account/display-currency preference when available; do not infer a legal settlement currency from locale, IP, or device language. If no preference exists, show the original currency without a converted estimate rather than guessing.
- Define freshness/staleness and unavailable-rate behavior before implementation. A stale/missing/unsupported rate must fall back to showing the original product price, never a fabricated or silently carried-forward equivalent.
- Display rounding is presentation-only and must not be reused as accounting minor-unit precision or transaction arithmetic.

### Source-selection disposition

Frankfurter v2 remains a zero-cost candidate for broad indicative display-rate evaluation, not a production-approved provider. The earlier Frankfurter-versus-CBE comparison is useful as a warning that blended USD/EGP may differ materially from the CBE official series; it does not establish a display provider as approved. CBE and SIX reuse/licensing gates remain open where applicable. No provider, source, or rate is yet approved for production display.

### Explicit non-actions

No FX reporting writer has been removed or disabled in code by this clarification alone. Existing reporting-conversion guards and immutable historical rows remain unchanged pending a scoped caller audit and a separate implementation/test change. No provider ingestion, product price conversion, financial ledger, order snapshot, commission, settlement, payout or deployment was changed.


## Owner scope correction — customer product display only — 2026-11-06

The owner has clarified that FX is needed only to show an indicative equivalent of a foreign-currency product price in the customer's explicitly selected display currency. FX is not required for commission calculation, commission/financial reporting, settlement, payouts, reserves or wallet accounting. Commissions and all related entitlements stay in the underlying deal currency; financial reports keep separate totals per currency and do not synthesize totals by converting unlike currencies.

Accordingly, this source evaluation is now for **customer-facing indicative product-price display**, not financial reporting. Frankfurter v2 remains an EGP 0 evaluation candidate only; it is not production-approved. The earlier one-day comparison showing its blended USD/EGP observation approximately 1.30% above the CBE official midpoint remains a material caution for customer display accuracy. Do not assume that the blended feed is the most accurate EGP source. A candidate must be evaluated against the actual display pairs and source terms, with rate observation date, freshness, fallback and display-label requirements.

The original merchant-listed amount/currency remains canonical. A converted equivalent is secondary, approximate and non-binding; it must not alter product price, checkout amount, order currency, commission, any financial ledger or settlement. If the customer has no explicit display-currency preference or a fresh supported rate is unavailable, show the original price only. Display rounding is presentation-only.

The prior reporting-focused evaluation steps and temporary reporting-conversion guard notes in this document are historical context, not authorization to continue financial reporting conversions. The merchant fulfilled-order reporting conversion endpoint has been disabled in code; see [FX-DISPLAY-ONLY-OWNER-DECISION.md](./FX-DISPLAY-ONLY-OWNER-DECISION.md) and [FX-DISPLAY-ONLY-IMPLEMENTATION-TRACKER.md](./FX-DISPLAY-ONLY-IMPLEMENTATION-TRACKER.md). Historical conversion rows remain immutable. No FX provider, automated ingestion, or customer-facing display integration is approved yet.
## 2026-11-06 — Current provider terms and source-selection refinement

A fresh review of Frankfurter's current v2 documentation and provider terms adds the following distinctions:

1. Frankfurter states that its blended rates may be used commercially at no charge and that daily observations may be stored/cached locally. The public API has no API key or published monthly quota. However, Frankfurter explicitly does not own the underlying rates and cannot grant rights that a contributing provider has not granted; provider-specific terms continue to apply. Its disclaimer also warns that rates may be late, missing or revised, and that blended rates are Frankfurter's own calculation rather than an official rate. Therefore, “Frankfurter API is free for commercial use” is not equivalent to blanket redistribution clearance for every underlying provider.
2. Frankfurter's current CBE provider profile identifies CBE as an official-rate provider for EGP, with 19 currencies covered from 2024 onward. The profile links the CBE source and terms. The terms destination is the CBE disclaimer page, but that page rejected automated retrieval during this review. Prior review of the published disclaimer found copyright and attribution conditions but no clear blanket permission for automated third-party commercial redistribution. The CBE leg therefore remains legally unresolved until the terms are reviewed directly or written permission/qualified legal clearance is obtained.
3. The provider list confirms a direct CBE provider endpoint exists in Frankfurter v2. That is technically preferable to a blended EGP pair when the requested pair is covered, but it does not remove the underlying CBE terms gate. Do not silently substitute a blended rate when CBE coverage is absent or stale.
4. Frankfurter v2's blended feed is technically viable as a broad, zero-cost indicative-display candidate for pairs whose contributing-provider rights are cleared. It is not the preferred EGP reference where the CBE official series is available, given the previously measured ~1.30% difference between the blended USD/EGP observation and CBE's official midpoint on the sampled day.

### Refined recommendation (candidate, not production approval)

- **EGP pair with current CBE coverage:** use the CBE official series as the preferred factual source, preserving the published buy and sell values, publication date, and source identity. For an indicative display value only, a midpoint may be derived and explicitly labelled as a derived indicative midpoint; never call it a transaction or executable rate.
- **Non-EGP pairs:** prefer a specific official central-bank/provider observation exposed through Frankfurter v2 where available and where that provider's terms permit the intended display/cache use. Use the default blended feed only as a clearly identified fallback when its contributing providers and reuse terms are acceptable; preserve provider-level attribution and observation dates.
- **Missing, stale, unsupported or legally uncleared quote:** display the merchant's original price and currency only. No silent fallback to a different source, stale observation, or synthetic 1:1 value.
- **No financial reuse:** do not write display quotes to `currency_conversions`; do not use the existing `purpose="comparison"` conversion writer for product display. Keep quotes in a separate display-only read model/cache with pair, provider, rate, effective/observation timestamp, fetched timestamp, source reference, quote method (direct/inverse/cross), and freshness status.
- **No activation:** this recommendation does not authorize provider ingestion, caching, a production quote store, use of CBE data, or any user-facing FX feature. Legal clearance, explicit customer display-currency preference, supported pair coverage, freshness policy, decimal-safe display rounding and owner activation remain open.

### Source evidence reviewed

- Frankfurter v2 documentation and FAQ, including commercial-use, caching, provider-level and rate-quality statements: https://frankfurter.dev/
- Frankfurter data licence and provider-terms index: https://frankfurter.dev/license/
- Frankfurter CBE provider profile, current 19-currency coverage and linked CBE terms: https://frankfurter.dev/providers/cbe/
- CBE disclaimer/terms destination (automated retrieval rejected during this review): https://www.cbe.org.eg/en/disclaimer
- IMF SDDS description of CBE's daily official exchange-rate publication and indicative/reference nature: https://dsbb.imf.org/sdds/dqaf-base/country/EGY/category/EXR00

No API was called by SWENETR, no rate was stored, and no provider integration, credential, quote table, financial conversion, or production behavior was changed.

## Current controlling status — supersedes earlier reporting-oriented text (2026-11-07)

This section is the current status summary. Earlier references in this document to a “global FX reference/reporting candidate”, temporary reporting-conversion guards, or the need for reporting FX are historical research notes only and are superseded by the owner-approved display-only scope and the completed code retirement recorded below.

- **Permitted purpose:** indicative secondary display of a foreign-currency product price in the customer's explicitly selected display currency. It is not a transaction, settlement, payout, commission, reserve, wallet, or financial-reporting rate.
- **Reporting FX:** fully retired. The fulfilled-order reporting conversion service immediately fails closed without database access; the conversion writer rejects every reporting-purpose request before database access, including EGP-target requests. Historical conversion records remain immutable. See the owner decision and implementation tracker.
- **Frankfurter v2:** candidate for a bounded, zero-cost evaluation only; not a selected production provider and not authorized for ingestion or caching. Its generic blended USD/EGP sample differed from the CBE official midpoint by about 1.30% on the sampled date, so it must not be presented as the preferred EGP source.
- **EGP candidate:** CBE official series is the preferred factual source for EGP if its terms permit the intended customer-facing use. Automated commercial ingestion/reuse remains legally unresolved; written permission or qualified legal clearance is required.
- **Other currency pairs:** evaluate provider-specific official series and their individual reuse terms. A Frankfurter blended fallback is not pre-approved; no silent source switching, stale-rate carry-forward, or cross-pair construction.
- **No production source is approved.** No quote cache, provider client, ingestion, API credential, or customer-facing FX feature is active. Missing preference, unsupported pair, stale observation, or uncleared source means show the merchant's original price only.
- **No financial reuse:** display quotes must use a separate read model/cache and must never be written to `currency_conversions` or any order, commission, reserve, wallet, TAHAWY, report, settlement, or payout record.

The earlier “Frankfurter first candidate” wording is retained as an evaluation-history record only. It is not a current production-source decision.


## 2026-11-07 — First-party reuse-rights recheck

A fresh first-party source review narrows, but does not close, the source-rights gate:

- SIX's current Financial Data Standards page explicitly identifies SIX as the official ISO 4217 Maintenance Agency and the only recognized authoritative source for currency-code designations. It states that the current and historical code lists are maintained and made available online free of charge, and links List One (current currencies/funds), List Three (historical currencies/funds), and amendments. The page does not itself state an explicit licence granting commercial republication, automated extraction, redistribution, or embedding of the full XML/XLS lists.
- ISO's official ISO 4217 explainer states that ISO allows free-of-charge use of its currency codes. This supports use of the code designations, but the accessible statement does not conclusively define the reuse scope for SIX's complete downloadable dataset, its minor-unit metadata, historical rows, or a bundled registry release. Do not treat it as a blanket data-redistribution licence.
- CBE's current English disclaimer states that site text, graphics and information are CBE copyright; it expressly describes personal-use downloads/short extracts and requires attribution when information is distributed or reproduced. It does not grant an explicit automated commercial ingestion/redistribution permission. The CBE disclaimer endpoint rejected direct automated retrieval during this check; the indexed first-party page remains the source of the wording.
- Frankfurter's current licence page states that Frankfurter does not own provider rates and cannot grant rights a provider does not grant; provider terms apply where published. It also warns that rates can be late, missing or revised and that blended rates are Frankfurter's own calculation, not an official institution's rate. Its FAQ separately says blended rates are free for commercial use and may be cached, but this must not be generalized to direct provider routes or override provider-specific terms.

### Updated disposition

1. **ISO 4217 authority:** SIX remains the technically authoritative maintenance source. Its public free-download statement plus ISO's free-of-charge code-use statement is stronger evidence than before, but is not sufficient by itself to authorize embedding and redistributing the complete precision registry dataset in a commercial SWENETR product. Obtain written confirmation from SIX/ISO or a qualified legal determination covering the exact fields, storage, update, internal use, and public redistribution.
2. **EGP display quote:** CBE remains the preferred factual reference for EGP where its official series is required, but the published copyright notice does not establish automated commercial reuse rights. Obtain written permission or qualified legal clearance before ingestion or redistribution.
3. **Frankfurter:** retain as a zero-cost evaluation/API candidate only. Direct provider data remain subject to the underlying provider's terms; a blended result is not automatically the preferred EGP quote and must not silently replace CBE. No provider is production-approved.
4. **Fail-closed behavior:** until the rights and owner-activation gates close, do not seed or activate a precision registry, ingest/cache quotes, or show a converted customer price. Original merchant price remains the only safe display when a supported, legally cleared, fresh quote is unavailable.

Sources reviewed:
- SIX Financial Data Standards: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- ISO 4217 Currency Codes: https://www.iso.org/standard/64758.html
- CBE Disclaimer: https://www.cbe.org.eg/en/disclaimer
- Frankfurter Licence: https://frankfurter.dev/license/
- Frankfurter API FAQ: https://frankfurter.dev/

No dataset was downloaded into the repository, no registry or provider was activated, and no code, schema, database row, product price, order, financial record, or deployment was changed by this research.


### SIX website-terms cross-check — 2026-11-07

A further first-party check located SIX's separate website Terms of Use. They state that website information is provided for personal/information purposes and that the entire website content is copyright-protected; text, graphics, charts and other content may not be reproduced, reused, or used commercially. SIX also disclaims operational guarantees for downloaded data codes.

This increases the need for explicit scope clarification rather than treating the public download as a commercial licence. The terms page is general website terms and does not specifically identify ISO 4217 List One/List Three XML downloads as a separately licensed or excluded dataset. Conversely, ISO's statement allowing free-of-charge use of currency codes is relevant to code designations, but does not by itself resolve SIX's downloadable dataset packaging, minor-unit fields, historical list content, bulk storage, or redistribution in a commercial registry.

The SIX Exfeed Market Data Licensing Agreement's redistribution clause is not assumed to govern ISO 4217 maintenance lists; it concerns its defined market-data information products. It is not used as a substitute for a specific SIX answer about the currency-code lists.

**Disposition unchanged:** SIX remains the authoritative technical source; the reuse gate remains open. Request written confirmation specifically covering (a) alpha/numeric codes, (b) minor-unit digits, (c) current and historical list records/amendments, (d) automated internal storage/versioning, and (e) inclusion/redistribution in a commercial customer-facing product. Until answered, no registry seed or activation.

Additional first-party source:
- SIX Terms of Use: https://developer.six-group.com/en/services/legal/terms-of-use.html
- SIX Exfeed MDLA (scope distinction only): https://www.six-group.com/dam/download/market-data/exfeed/agreements-mdla/six-exfeed-mdla-gtc-v.pdf


## 2026-11-07 — ISO current licence-agreement review (material rights clarification)

A fresh review of ISO's currently published End Customer Licence Agreement found a material distinction that was not explicit in the earlier source notes:

- ISO's public ISO 4217 explainer says ISO allows free-of-charge use of its currency codes.
- ISO's current End Customer Licence Agreement separately states that use of codes/graphical symbols is subject to the selected licence type; codes or collections may not be posted, published, resold, distributed, or otherwise made available on the Internet/public platforms without additional licensing.
- The same agreement identifies digital integration/incorporation into software applications, databases, data models, structured datasets, automated tools, and digital platforms as acts requiring additional licence rights unless expressly authorized.
- The agreement also distinguishes the code designation itself from the ISO Publication/collection and restricts reproduction, distribution, adaptation, digital integration and commercial exploitation of publication content without the applicable additional rights.

### Corrected technical/legal interpretation

The earlier shorthand "ISO allows free use of currency codes" must not be interpreted as blanket authorization to copy the complete ISO 4217 list, minor-unit metadata, historical records, or an entire collection into SWENETR's commercial database or customer-facing service. At minimum, the intended implementation raises two distinct questions: (1) use of individual currency code designations in normal product/order records, and (2) extraction, structured storage, digital integration, and public exposure of the maintained code list plus minor-unit metadata. The public ISO explainer supports free-of-charge code use, while the current licence agreement expressly reserves collection publication and digital integration for separately authorized use. The precise interaction and applicability to SIX's independently published maintenance-agency lists must be confirmed by ISO/SIX in writing or by qualified counsel; this note is not a legal opinion.

### Required owner-safe disposition

1. Keep the current EGP-only product/order gate and all existing precision safeguards unchanged.
2. Do not seed a copied ISO/SIX currency registry, expose a currency-code collection through a public API, or embed downloaded ISO publication/list content into SWENETR until written permission or a qualified legal determination covers the exact use.
3. Ask ISO copyright (copyright@iso.org) and SIX, as ISO 4217 Maintenance Agency, to confirm the permitted treatment of (a) individual code designations in ordinary transactions, (b) minor-unit digits, (c) current/historical code lists and amendments, (d) internal automated database storage/versioning, and (e) customer-facing digital integration or API exposure.
4. Evaluate an independently sourced, expressly permissive currency metadata dataset only if it has demonstrable provenance, complete coverage, maintenance/update guarantees, and terms compatible with the intended use. Do not infer that an unofficial mirror or public dataset inherits ISO/SIX rights.
5. Do not substitute runtime `Intl` metadata for the authoritative accounting precision registry; it remains presentation/diagnostic only.

First-party sources:
- ISO currency-code explainer: https://www.iso.org/cms/%20render/live/en/sites/isoorg/home/standards/popular-standards/iso-4217--currency-codes.html
- ISO End Customer Licence Agreement: https://www.iso.org/terms-conditions-licence-agreement.html
- SIX ISO 4217 Maintenance Agency page: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html

No source dataset was copied, no registry was seeded, and no code, schema, financial record, provider, or deployment was changed by this review.


## 2026-11-07 — Unicode CLDR as a permissively licensed presentation-metadata candidate

A potentially useful alternative was identified for the narrow *presentation formatting* problem:

- Unicode CLDR 49 is the current published release shown by the Unicode downloads page (2026-10-22).
- The CLDR supplemental currency data contains ISO 4217 identifiers and digits, rounding, cashDigits, and cashRounding fields. The current UTS #35 documentation explains that digits is the normal formatting precision and explicitly says it is based on ISO 4217 minor units but may deviate where customary practice provides compelling evidence.
- The cldr-core data-file LICENSE in the Unicode CLDR JSON repository is Unicode License V3. It grants free rights to use, copy, modify, merge, publish, distribute, and sell copies of the Data Files, provided the copyright/permission notice accompanies copies or associated documentation. This is materially clearer for software data-file redistribution than the current ISO/SIX collection-use wording.
- The licence also disclaims warranties, including non-infringement of third-party rights. Therefore the Unicode licence is not proof that every embedded third-party datum is free of separate rights or that CLDR digits are the legal/accounting minor-unit authority.

### Candidate disposition

**Recommended evaluation:** CLDR 49 may be evaluated as the preferred zero-cost, permissively licensed source for customer-facing *formatting metadata* (normal/cash display digits and rounding) subject to a recorded provenance review and preservation of the Unicode License V3 notice. It is not a replacement for SIX as ISO 4217 Maintenance Agency and must not be promoted to accounting authority merely because it is licensed.

**Hard boundary:** CLDR's own specification says its formatting digits can deviate from ISO 4217 minor units. Therefore do not use CLDR alone to authorize order-price arithmetic, transaction precision, commission minor-unit calculation, settlement, payout, or the immutable precision_release_id tuple. For those financial purposes, retain the SIX/ISO written-rights/authority gate or obtain another source with an explicit, suitable financial-precision authority basis.

**Next safe evaluation steps (no activation):**
1. Pin the exact CLDR release/tag and cldr-core data-file hash; do not consume the mutable main branch.
2. Inspect the complete Unicode License V3 and CLDR release provenance for the exact supplementalData.xml / JSON package selected; retain the notice in any permitted distribution.
3. Compare CLDR currency codes and digits against the latest SIX List One and List Three using a one-off audit performed under a permitted access basis; record differences, missing codes, deprecated codes, and non-ISO codes separately. Do not copy SIX source data into the repository absent permission.
4. Explicitly classify each CLDR field as display-only or non-authoritative; do not silently coerce cashDigits into ordinary product-price precision.
5. Obtain qualified legal review of third-party-rights disclaimer and commercial SaaS embedding before activation.

First-party sources:
- Unicode CLDR 49 downloads/release: https://cldr.unicode.org/index/downloads
- UTS #35 supplemental currency data and digit semantics: https://www.unicode.org/reports/tr35/dev/tr35-numbers.html
- CLDR supplementalData.xml currency fractions: https://github.com/unicode-org/cldr/blob/main/common/supplemental/supplementalData.xml
- Unicode License V3 for cldr-core data files: https://github.com/unicode-org/cldr-json/blob/main/cldr-json/cldr-core/LICENSE

No CLDR data was copied into SWENETR, no source was activated, and no code/schema/financial/deployment behavior changed during this evaluation.


### CLDR 49 release pin — provenance follow-up (2026-11-07)

The official Unicode CLDR release index identifies CLDR 49 as released on 2026-10-22 and lists the stable Git tag release-49. The official GitHub release page identifies tag release-49 at commit 96e54b2 (verified release signature). The Unicode download archive publishes cldr-common-49.zip and a SHA-512 hashes directory. Therefore any future evaluation must use the immutable CLDR 49 release/tag, not the mutable main branch or latest-development snapshot. The release package's official SHA-512 manifest must be captured and checked at the time of retrieval before importing any data; no checksum is asserted in this note because the manifest contents were not retrieved here.

The official CLDR 49 release note says its data was updated to the most recent versions of external standards and data sources, including ISO 4217. That supports currency-metadata freshness as a presentation candidate, but it does not transform CLDR into the ISO 4217 Maintenance Agency or remove the documented display-vs-accounting distinction.

Additional provenance sources:
- CLDR 49 official release note: https://cldr.unicode.org/downloads/cldr-49
- CLDR 49 official archive and hashes directory: https://www.unicode.org/Public/cldr/49/
- Signed GitHub release/tag: https://github.com/unicode-org/cldr/releases/tag/release-49


## Owner direction — CBE preferred for Egyptian-pound display reference — 2026-11-07

The owner selected the Central Bank of Egypt (CBE) as SWENETR's preferred source for the Egyptian-pound reference leg used only to show an indicative equivalent of a foreign-priced product to a customer who explicitly selected EGP as the display currency. This supersedes the earlier Frankfurter-first evaluation ordering for the EGP display use case. It does not approve Frankfurter, another aggregator, or a fallback provider.

**Bounded source contract:**
- Prefer the CBE's own published **Official Exchange Rates** table as the source series for this display-only lane. Keep the separate **Average Client Rate in EGP** series distinct; do not silently substitute or merge the two.
- Preserve the exact published currency row, buy/sell side, publication date, source URL, retrieval timestamp, and unmodified source evidence. Do not invent a midpoint or convert a buy/sell quote into a synthetic rate. The display-side selection and user-facing label must be explicitly documented before implementation; until that is decided, no converted amount is rendered.
- CBE publishes direct EGP-versus-foreign-currency rows. This does not authorize inverse quotes, non-EGP cross-rates, EUR/USD pivots, gold bridges, or pairs not directly published by CBE. If the customer's selected display currency cannot be served by an eligible direct CBE row, show the product's original price and currency only.
- Treat the CBE table as a daily reference observation, not a real-time market quote, guaranteed executable rate, payment quote, or settlement instruction. Retain the bank's publication date separately from the retrieval timestamp and mark an observation stale when the publication date is not current under the approved business-day/calendar rule.
- Do not assume that a public webpage is a supported API. No scraping, automated ingestion, caching, public redistribution, or commercial display is authorized until the exact access method and reuse rights are confirmed in writing or cleared by qualified counsel.
- No CBE endpoint, scraper, worker, API client, credential, provider registry entry, quote cache, schema/migration, customer preference, or runtime path is activated by this decision. No FX-derived value may enter product price, checkout, orders, commissions, reporting, reserves, wallets, settlement, or payouts.

**Evidence and unresolved gates:** the IMF's CBE metadata describes the official series as based on the simple average of the interbank rate, indicative for other entities, published on the CBE website once each business day around 2:00 p.m. Cairo time; it separately describes average client rates as reference/guidance and notes that some other-currency values are derived through USD. These are useful methodological facts, not a licence or API guarantee. CBE's own disclaimer remains the governing first-party terms reference for reuse. The precise commercial rights, supported machine-readable access method, freshness calendar, and treatment of holidays/revisions remain open. The directional buy/sell convention was subsequently resolved by the owner: use CBE Buy for foreign-currency-to-EGP display and CBE Sell for EGP-to-foreign-currency display.

References: CBE official rates https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates ; CBE average client rates https://www.cbe.org.eg/en/economic-research/statistics/exchange-rates ; CBE disclaimer https://www.cbe.org.eg/en/disclaimer ; IMF CBE exchange-rate metadata https://dsbb.imf.org/sdds/dqaf-base/country/EGY/category/EXR00 .

This is an owner-directed source preference and documentation-only decision. It is not production approval or legal clearance. Existing EGP-only product/order guards and all FX financial boundaries remain unchanged.


## Directional buy/sell selection — owner clarification — 2026-11-07

The owner clarified that the applicable CBE side is selected from the **direction of the displayed conversion**, not by using one fixed side for every direction:

- Foreign currency → EGP (for example USD → EGP): use the CBE **Buy** quote for that foreign currency, expressed as EGP per one unit of foreign currency (respect the CBE unit convention for currencies quoted per 100 units).
- EGP → foreign currency (for example EGP → USD): use the CBE **Sell** quote for that foreign currency, expressed as EGP per one unit (or the published per-100-unit convention).

For product display, determine direction from the product's stored/original price currency to the customer's explicitly selected display currency. Thus a USD-priced product displayed in EGP uses Buy; an EGP-priced product displayed in USD uses Sell. Do not invert the quote and do not calculate a synthetic midpoint. For a currency other than EGP, use only a direct pair actually published by the approved source; CBE's EGP table does not authorize arbitrary non-EGP pairs or cross-rates. If no direct eligible quote exists, show original price and currency only.

This directional rule governs indicative display only. It does not authorize FX in checkout, order snapshots, commissions, reports, wallets, reserves, settlement, or payouts. Commercial reuse rights and a verified permitted access method remain blocking gates; no automated ingestion or runtime conversion is activated.

CBE labels its table columns Buy and Sell and expresses rates as EGP against foreign-currency units; the IMF metadata describes the CBE series and its publication/methodology. The source's own published values and units must be preserved verbatim. References: https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates ; https://dsbb.imf.org/sdds/dqaf-base/country/EGY/category/EXR00 .


## Owner instruction — proceed using publicly published CBE data — 2026-11-07

The owner explicitly instructed: "اعتبر الموافقه موجودة طالما انها جهه حكوميه و المستخدم منها بيانات عامه". Record this as an affirmative owner decision for SWENETR's project execution: treat the CBE's officially published public exchange-rate data as approved for the narrowly defined, indicative product-display use, and do not hold the work for a separate written permission request solely on the basis that CBE's general website disclaimer does not spell out a bespoke commercial licence.

This is a project-level authorization and risk assumption supplied by the owner. It must not be restated as a legal ruling, as CBE having issued a specific licence, or as proof that any undocumented API, scraping route, access-control bypass, or bulk redistribution is permitted. Implementation must use an official, publicly accessible CBE publication or documented access mechanism, comply with ordinary access controls and attribution, preserve raw source evidence, and fail closed if the official data cannot be reliably retrieved or verified. Do not bypass anti-automation controls, authentication, rate limits, or technical restrictions. If CBE later publishes contrary terms or objects to the use, suspend the feed and escalate to the owner.

The approval is restricted to the EGP product-display lane and the existing directional rule: foreign currency → EGP uses CBE Buy; EGP → foreign currency uses CBE Sell. Keep Official Exchange Rates separate from Average Client Rate in EGP; use only directly published eligible rows and preserve source units. It does not authorize non-EGP cross-rates, inverse calculations, synthetic midpoints, gold bridges, FX in checkout/orders/commissions/reports/wallets/reserves/settlement/payout, or removal of EGP-only commerce guards.

**Next implementation sequence:** (1) verify the currently available official CBE page/data payload and whether it provides a stable machine-readable public route; (2) document retrieval method, source timestamp/publication date, attribution, cache/freshness policy and failure behavior; (3) implement an isolated, read-only product-display quote adapter only after this source-contract inspection; (4) add tests proving no writes to financial tables and no effect on product price, checkout, order currency, commission, inventory, or payout. If no stable official machine-readable route exists, keep retrieval manual/administrative or show original price only; do not invent or scrape around a blocked route.

No provider integration, cache, preference, schema, or runtime conversion is activated merely by recording this instruction.

## CBE public-page access audit result — 2026-11-07

The official CBE current-rate page was successfully inspected through a browser-backed public-page extraction. It visibly exposes an HTML table with the exact Official Exchange Rates series, publication date, Currency/Buy/Sell columns, and 18 currency rows. The observed publication date was 05 Nov 2026. Representative observations were USD Buy 53.8726 / Sell 54.0120 EGP per USD, and JPY 100 Buy 34.0083 / Sell 34.1049 EGP per 100 JPY. These are dated audit evidence only, not live quotes or hardcoded runtime values.

The separate CBE page at /economic-research/statistics/exchange-rates was labelled "Average Market Rate in EGP" in the inspected snapshot and returned different values. It must remain a separate series and must not be substituted for Official Exchange Rates.

The historical-data page exposed date-range controls but no populated result, downloadable CSV/XLSX link, or explicit public API endpoint in the inspected page output. Ordinary web opening of the CBE current-rate page was rejected by the origin, while the browser-backed extraction could read the rendered table. This proves that the public page content can be observed through that reader; it does not prove direct fetch access from SWENETR's Bun/edge runtime, a documented API, a stable machine-readable contract, or permission to use a hidden endpoint.

**Disposition:** The owner's public-government-data assumption remains the project authorization for the narrow indicative display use. The separate written-permission request is not a project prerequisite. However, stable technical retrieval is not yet established. Before building/activating a provider, perform a bounded server-runtime GET spike against the official page and validate response identity, date, table headers/rows, source units, duplicate/missing values, freshness, and fail-closed behavior. Do not guess or reverse-engineer hidden endpoint URLs; do not bypass access controls. Do not use TinyFish or another paid intermediary as the production rate provider. Until the direct runtime spike passes, preserve original-price-only display.

Detailed evidence and the seven-point runtime spike checklist are recorded in `docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md`.


## Third-party CBE-labelled API search — 2026-11-07

A follow-up search for a first-party CBE API did not identify an official developer specification or supported machine-readable contract. It did identify third-party services that offer API access to CBE-labelled rates sourced from the bank's public page. These services are independent intermediaries; an API that republishes CBE data is not itself a CBE endpoint and does not establish CBE endorsement or source-level authorization.

Under the owner's existing CBE source selection, do not substitute a third-party aggregator or add its credentials, SDK, quota, or recurring cost. Any future proposal to use such a service must be separately evaluated and explicitly approved, including provenance, exact source-series mapping, rate-side/unit fidelity, publication timestamp, corrections, outage behavior, terms, and total cost. The current source choice remains the official CBE Official Exchange Rates publication.

No official CBE machine-readable contract is verified by this bounded search. Continue with the direct, ordinary public-page Worker-runtime access spike; do not guess hidden endpoints or bypass origin controls. Until that spike passes, original-price-only display remains the required fallback. The owner's approval of public CBE data remains the project-level authorization for the narrow indicative display purpose; this is not a legal opinion or CBE-issued licence.

No production provider, external API, secret, dependency, cache, preference, schema, migration, or runtime conversion is activated.


## Freshness recheck — 2026-11-07

The latest official CBE search-index snapshot available in this recheck reports Official Exchange Rates dated 29 Oct 2026 (page last updated 29 Oct), while the audit date is 07 Nov 2026. A direct page open was rejected by the origin. This is not a live quote and must not be served as current. The earlier 05 Nov browser-backed observation remains historical evidence, not a fresh 07 Nov retrieval. Until an ordinary direct Worker-runtime GET returns a verifiable current publication date and passes the freshness rule, SWENETR must show the original product price only. No rate values are hardcoded or reused.

The connected TinyFish browser task could not start because its wallet balance is negative; no payment/top-up was initiated. A paid intermediary is not part of the production source plan.


## Local Workerd transport gate result — 2026-11-07

The bounded direct-GET probe now passes in local Workerd under CircleCI. On isolated diagnostic branch `diagnostic/cbe-worker-access-20261107`, commit `2a8d7aa9cce8e6bb20ba78d29a9e84bacd796e46` completed `bun run probe:cbe:worker` successfully. The script's acceptance conditions establish HTTP 200/OK, final host `www.cbe.org.eg`, HTML response under 1 MiB, Currency/Buy/Sell header markers, presence of the Official Exchange Rates label, and absence of the Average Market/Client label.

This clears only the basic local Workerd transport/series-identity gate. It does not validate the date, freshness, table structure, currency rows, numeric quote values, source units, or a production parser/runtime. The diagnostic does not parse or return rates (`parserValidated: false`). Keep original-price-only display until a genuine official-page fixture, deterministic parser tests, and date/row/side/unit validation pass. Do not activate FX conversion or financial use.


## Official CBE rendered-table contract rechecked — 2026-11-07

The current rendered official page reports `Rates for Date: 05/11/2026` and `Last Updated: 05 Nov 2026`. Its visible series text says rates are expressed in pounds. The table has exactly three headers — Currency, Buy, Sell — and 18 visible rows: USD, EUR, GBP, CAD, DKK, NOK, SEK, CHF, JPY 100, SAR, KWD, AED, AUD, BHD, OMR, QAR, JOD, and CNY (source labels retained in the detailed access audit). JPY is explicitly a 100-unit quote; preserve that scale as source metadata.

The page publication date is two calendar days before the 07 Nov audit and matches the latest business-day date visible in this extraction. No owner-approved maximum-age/holiday freshness rule exists yet, so this observation is not itself a runtime freshness decision. The extraction is browser-normalized semantic HTML, not raw origin response bytes; do not treat it as the final raw Worker parser fixture.

The next gate is a controlled raw-body excerpt from local Workerd and deterministic parser tests for exact headers, row completeness/uniqueness, currency mapping, decimal scale, JPY-100 handling, date extraction, malformed/missing/unknown values, and freshness. Original-price-only fallback remains mandatory until that gate passes.


### Live official-table diagnostic — 2026-11-07

The isolated Workerd diagnostic now captures only the official page's bounded `<table>` fragment and checks it before passing: one table, 18 expected currency labels, exact `Currency | Buy | Sell` columns, unique labels, three cells per row, four fractional decimal digits, positive Buy/Sell values, Buy no greater than Sell, and explicit `Japanese Yen 100` unit metadata. The publication-date candidate must be explicitly present in the raw response. The table HTML and parsed summary are retained as CI artifacts for review.

Exact diagnostic commits `390c959a7a84512d0834fd663e1260c09093015f` and `ccffdfc4ca1e17f775b4dddbf9f1543b3bfc7bf1` passed `ci/circleci: verify`. A subsequent change replaced floating-point quote ordering with scaled `BigInt` comparison and corrected the response-hash field name; diagnostic commit `aea4c28d8963cc7049e8a884cf3029f809a9d9fd` passed exact-head CircleCI.

This diagnostic does not constitute a production parser or fixture-backed unit test. The stored HTML artifact has not yet been independently reviewed. Do not enable customer-facing converted prices until a reviewed fixture, stable parser contract, freshness policy, and fail-closed runtime integration tests exist. FX remains display-only and excluded from all financial ledgers.

### Correction to prior live-table validation claim — 2026-11-07

A source-level review discovered an over-escaped regex in the first diagnostic table-extraction helper. Consequently, prior green CircleCI statuses do not establish successful raw-table extraction or row-level validation; that earlier conclusion is withdrawn. The regex and UTF-8 byte cap are fixed on diagnostic commit `9578a10fcca8fd65d78792b088b0ccfc7f55f9f0`, with the decoded response-text hash field corrected on `eddafd7a7534c33813b566547b9fc448a0ea5ee8`. Exact-head CI is pending. Do not treat the table parser gate as passed until the corrected diagnostic has a green exact-head status and its artifact is reviewed.


### Corrected extractor exact-head result — 2026-11-07

The corrected diagnostic commit `eddafd7a7534c33813b566547b9fc448a0ea5ee8` passed exact-head CircleCI. The fixed extractor captured the live official table fragment and the diagnostic runner's strict assertions passed: one table, exact three-column header, 18 reviewed unique currency rows, four decimal places, positive Buy/Sell values, exact integer Buy ≤ Sell, explicit publication date, and JPY-100 scale. The bounded HTML fragment and parsed summary were stored as CI artifacts. The artifacts have not yet been independently inspected byte-for-byte; therefore this is live diagnostic validation, not a pinned fixture-backed production parser test. The earlier over-escaped extractor result remains invalidated.


### Strict parser added and exercised against live Workerd response — 2026-11-07

A pure parser was added at `src/lib/commerce/cbe-official-rates-parser.ts`. It requires the official CBE series and explicit pound denomination, matches `Rates for Date` with `Last Updated`, validates the one-table/18-currency/three-column contract, maps the 18 exact source labels to ISO codes, preserves decimal strings, checks Buy ≤ Sell using `BigInt`, and retains JPY's 100-unit quote scale. It rejects unknown, missing, duplicate, malformed, stale-contract, or ambiguous structural evidence. Fixture-backed tests use a normalized semantic page fixture and explicitly do not claim raw HTML provenance.

The active-branch full CircleCI job passed on `0fd2798bae14c4356e5ef9e617a9f981e3e07888`. The same parser was then run inside isolated local Workerd against the live official page; diagnostic commit `c1cdd347baf98c9d1fb8efc421faf65cf606fac5` passed its exact-head CircleCI job, including independent row-output cross-check. This establishes a live diagnostic parse in local Workerd, not production runtime availability or a customer-facing provider.

Still open: inspect/pin the raw table artifact, decide a maximum publication-date age that accounts for Egyptian weekends/holidays, add freshness tests, and integrate only after a separately reviewed display-only provider contract. No FX rate has entered orders, commissions, ledgers, settlement, payout, wallets, or reporting.

### Explicit date-only freshness primitive — 2026-11-07

A pure `isCbeRateDateFresh` helper now compares the CBE publication date with an explicitly supplied Egypt-local date using a mandatory caller-supplied `maxAgeDays`. It rejects future/invalid dates and does not guess a default or infer weekends/public holidays. Focused regression tests passed exact-head CircleCI on `d289d1b47ebe63f7d5a9aca1a5a895acf30217e7`.

No age threshold has been selected or connected to product display. A policy decision is still required for the maximum age and treatment of Friday/Saturday weekends and public holidays. Original-price-only fallback remains mandatory.

## Controlling CBE owner authorization and freshness status — 2026-11-08

This controlling checkpoint reconciles earlier research language that required separate written CBE reuse permission. On 2026-11-07, the owner explicitly authorized using CBE's officially published public exchange-rate data for the narrowly scoped indicative product-display purpose, accepting this as a project-level risk decision rather than waiting solely for bespoke written permission.

This owner instruction:
- Is project authorization, **not** a legal opinion, a CBE-issued licence, or a guarantee that undocumented endpoints or restricted access methods are permitted.
- Is limited to the official CBE Official Exchange Rates public page, direct EGP pairs, the recorded Buy/Sell directional rule, source attribution, and ordinary public HTTPS retrieval.
- Does not authorize bypassing authentication, access controls, anti-automation controls, rate limits, or technical restrictions; no hidden endpoint guessing or third-party aggregator substitution.
- Is now paired with the owner-approved maximum publication age of four Egypt-local calendar days. There is no Friday/Saturday weekend or public-holiday extension; day five is stale.
- Requires original-price-only fallback whenever the CBE observation is stale, missing, malformed, unsupported, or cannot be verified.

The read-only CBE parser/provider and freshness tests are implemented on the active branch. This does **not** activate customer-facing converted prices. The explicit customer display-currency preference, authoritative precision context for the original foreign-currency amount, isolated display quote/read model, and end-to-end no-financial-side-effect acceptance remain separate prerequisites. Existing EGP-only product/order/commission controls remain unchanged.


## 2026-11-08 — CLDR 49 presentation metadata provenance completed

The CLDR 49 source evaluation has now captured the exact official release provenance and the relevant normal currency digits for the CBE-supported 18-currency set. The official archive SHA-512, signed CLDR source release commit, versioned JSON tag, exact `currencyData.json` blob SHA, and Unicode License V3 notice are recorded in `docs/P0-A-CLDR-49-PRESENTATION-METADATA-AUDIT.md`.

This closes the provenance-evidence collection step for evaluating CLDR as a presentation-only metadata candidate. It does **not** make CLDR the financial precision authority, authorize non-EGP product/order/commission support, or activate a precision registry. Only normal `_digits` is relevant to ordinary product-price formatting; cash digits/rounding must not be substituted. EGP falls back to CLDR's default two digits in this release; all other 17 CBE parser currencies have explicit entries.

No CLDR data was imported into SWENETR and no runtime behavior changed.
