# Foreign-Currency Product Price Display — Architecture Contract

**Date:** 2026-11-06  
**Status:** Owner-approved purpose boundary; architecture documented; production source and runtime implementation not approved.  
**Related decisions:** `FX-DISPLAY-ONLY-OWNER-DECISION.md`, `FX-DISPLAY-ONLY-IMPLEMENTATION-TRACKER.md`.

## 1. Owner-approved purpose

FX is required only to show a customer an indicative equivalent of a product/deal price in the customer's selected home/display currency when that currency differs from the deal currency.

FX is not required for commission calculation, commission reporting, financial reporting, reserve accounting, wallet accounting, settlement or payout. Commission and every entitlement remain in the deal currency. Financial totals remain partitioned by currency; unlike currencies must never be summed.

## 2. Three distinct currency concepts

The implementation must not overload one currency field for three separate concepts:

1. **Product/deal currency** — the currency in which the merchant's canonical listed price is stored and the deal is denominated. The existing approved pricing policy says the authoritative transaction currency is the legally applicable local currency for the country/place where the deal is concluded. Preserve that rule unless the owner changes it explicitly.
2. **Customer display currency** — the customer's chosen/home currency used only for the secondary indicative display. It is not a transaction, collection, settlement or payout currency. It may differ from the deal currency.
3. **Precision context** — the approved minor-unit digits and provenance for the original financial amount, separately from presentation rounding for the converted display equivalent.

The converted display equivalent must never overwrite the merchant's original amount/currency or become the order amount. The order's currency snapshot remains the product/deal currency. The commission basis, 2.5% commission, 50/20/20/10 allocation, reserves, ledgers and payout obligations all remain in that same deal currency.

## 3. Current repository facts (verified source inspection)

- `products` stores `price_minor` and `currency`; `orders` stores `unit_price_minor`, `total_minor` and `currency` (migration `0002_commerce_core.sql`).
- Product creation in `src/lib/api/commerce.functions.ts` currently accepts a decimal `price`, validates/converts it with two digits, and hardcodes `currency='EGP'`.
- `placeOrder` currently rejects every product whose currency is not EGP before stock reservation. The rejection is an application guard, not a schema-level restriction.
- The order insert snapshots the product currency into `orders.currency`; the product stock update also checks the same currency and price to protect against a stale listing.
- Migration `0050_commerce_currency_code_shape.sql` checks only three uppercase letters. It does not prove that a code is an assigned ISO 4217 currency or that its precision is authoritative.
- `src/lib/commerce/currency-minor-units.ts` resolves runtime digits from JavaScript `Intl`/ICU. It is not a pinned, approved financial registry.
- The public storefront's `money()` currently formats EGP from two digits and renders non-EGP as raw minor units with an explicit “precision unknown” label. There is no customer display-currency preference or indicative FX display path in the inspected storefront.
- The order modal and commission preview currently allow calculation only for EGP. This is consistent with the server-side EGP-only guard.
- Commission allocation code is separate from FX. The active owner-approved commission policy is 2.5% of eligible gross sale value with 50% project / 20% registration referral tree / 20% merchant transaction referral / 10% Association. The buyer bears the commission separately; it is not embedded in the merchant-listed price.

This is a repository-source inspection at the branch head recorded with this document. It does not prove the absence of external integrations or operational writers.

## 4. Display behavior contract

- Display the canonical merchant/deal amount and currency as the primary price.
- When an explicitly configured customer display currency differs, show a secondary value such as “approximately [amount] [currency]”.
- Label the secondary amount as indicative/approximate; never label it as the amount payable.
- Preserve the quote's source identifier, base/quote pair, rate, observed/effective timestamp, retrieval timestamp, and freshness classification in the display read model.
- A stale, missing, unsupported or unlicensed quote means show the original price only. Do not silently reuse a stale rate, infer a 1:1 rate, or fabricate an equivalent.
- Use a customer-selected display-currency preference (or a verified, explicitly stored customer-country preference mapped to a currency). Do not use IP, device language or UI locale as a settlement-currency decision.
- Presentation rounding is separate from transaction arithmetic and must never be fed into an order, commission, reserve, wallet, or payout writer.
- Do not write a display quote into `currency_conversions` or any financial ledger. Do not mutate product/order snapshots when the quote refreshes.

## 5. FX source boundary

Frankfurter v2 remains a zero-cost evaluation candidate for indicative display rates only; it is not approved for production. The observed USD/EGP sample discrepancy against the CBE official midpoint is a reason to evaluate source suitability, not to assume blended rates are accurate enough. CBE series and SIX currency metadata remain subject to their own access/reuse/licensing checks. No API key, paid plan, ingestion job, provider contract, or production source is approved by this document.

The rate source and currency-precision registry are separate authorities:
- An FX provider supplies an observed exchange rate and its timestamps/source evidence.
- A currency metadata authority supplies code validity and minor-unit precision.
Neither substitutes for the other.

## 6. Financial and historical invariants

- Deal currency is fixed at order creation and copied from the canonical product/deal price under the existing place-of-sale currency rule.
- The commission calculation and all four commission components use that exact currency and gross eligible amount.
- Financial reports group by currency; no FX-normalized commission or synthetic cross-currency total is created.
- Historical orders, commission allocations, accruals and conversion rows remain immutable. No retroactive rewrite or automatic cash movement.
- The existing fulfilled-order financial reporting FX endpoint remains disabled. Historical conversion rows remain readable; they are not repurposed as product display quotes.

## 7. Implementation sequence and gates

1. Complete and approve the versioned currency-code/minor-unit registry and licensing/reuse basis for the currencies actually supported. Do not seed a production registry from unlicensed or unverified data.
2. Extend product creation to accept only currencies present in the approved active registry, and persist original currency, minor digits and registry release as immutable product-price context. Keep EGP behavior backward compatible.
3. Extend order creation to snapshot the product/deal currency, original unit and gross amounts, minor digits, registry release, and commission policy/rate versions. Preserve idempotency, stock reservation, stockout routing, and order/commission currency equality.
4. Implement customer display-currency preference and a separate display-only quote/read path. It must not use financial conversion writes.
5. Define source licensing, pair coverage, rate freshness/max age, refresh cadence, stale/missing fallback, source timestamp display, and presentation rounding before enabling live quotes.
6. Add tests for currency registry allow/deny, precision mismatch, safe integer bounds, exact product/order currency snapshot, stale quote fallback, customer preference changes, quote refresh without financial writes, and commission/ledger currency invariants.
7. Verify populated-database migrations and exact-head CircleCI. No production deployment or provider ingestion without separate approval.

## 8. Explicitly unresolved owner decision

The existing policy fixes the deal currency to the legally applicable local currency at the place where the deal is concluded, while the new display policy refers to the customer's home/display currency. Those currencies can differ. The architecture above keeps them separate and preserves the existing place-of-sale rule. If the owner intends the merchant to list a product in a foreign currency and have that foreign amount itself become the deal basis, that would change the existing transaction-currency policy and must be decided explicitly before implementation. Do not silently reinterpret “customer's country currency” as the deal currency.

## 9. Non-actions

No product/order currency guard, schema, financial record, historical snapshot, commission rule, settlement, payout, FX provider, rate ingestion, display quote, or deployment is changed by this architecture document.


## 10. Additional database-level EGP-only guard confirmed — 2026-11-06

A deeper commission-snapshot migration audit found a second, independent barrier beyond the application `placeOrder` check: migration `0153_buyer_paid_commission_order_snapshot.sql` has both an order-insert guard and a fulfillment guard that require `NEW.currency IS NOT 'EGP'` to be false (i.e. require EGP). The guard validates the current buyer-paid 250bp commission snapshot and will reject non-EGP orders even if an application check is removed. Migration `0154_commission_allocation_order_snapshot_guard.sql` also enforces order/allocation currency equality.

Therefore, future non-EGP deal support requires a coordinated, forward-only database migration that replaces the EGP-specific constraints with approved registry/version/precision checks while preserving the 2.5% buyer-paid snapshot invariants, immutable order facts, order/allocation currency equality, and historical legacy rows. Never edit migration 0153 in place or bypass its triggers. Add clean-schema and populated-database tests for both the old EGP path and newly approved non-EGP paths before activation.


## 11. Commission path currency propagation audit — 2026-11-06

The inspected commission calculation and ledger code is largely currency-parametric once it receives a valid deal amount in integer minor units:

- `calculateBuyerPaidCommissionOrderPrice` and `calculateCommissionMinor` calculate from integer gross minor units and do not perform FX conversion.
- The fulfillment writer copies `order.currency` into `commission_allocations`, component accruals, Association rewards and surplus records.
- The inspected schema guards require child referral/Association/component currency to match the parent allocation, and migration `0154` requires allocation currency to match the order.
- TAHAWY accruals preserve the currency context; the helper's fixed TAHAWY-per-minor-unit factor is not an FX conversion and does not authorize combining different currencies.

This is a useful foundation, not proof of end-to-end non-EGP readiness. The order writer still rejects non-EGP, migration `0153` hardcodes EGP in insert and fulfillment guards, and product/order/commission source snapshots do not yet carry an approved precision-registry release. These are the controlling blockers. No commission arithmetic or ledger writer was changed.


## 12. Merchant UI and customer preference audit — 2026-11-06

The merchant dashboard product form submits a numeric `price` only; it has no currency selector. The server action then converts with two digits and persists EGP. The public language selector/locale is presentation language only and is not a customer display-currency preference. The inspected initial `users` table contains identity/contact/role fields only, and no display-currency preference field was found in the inspected migrations/API. Consequently, both merchant-side product currency selection and customer-side display-currency preference are missing UI/data contracts; neither can be solved by adding an FX display component alone.
## 13. Display-quote evidence contract — design proposal only

The display quote is a presentation observation, not a financial conversion record. A future isolated quote cache/read model should preserve enough evidence to explain exactly what the customer saw without creating a payable amount.

### Minimum quote record

- canonical `base_currency` and `quote_currency` (the direction must be explicit);
- rate as a decimal string or integer mantissa plus scale, never a JavaScript binary floating-point value used for monetary calculation;
- provider ID and provider series/type (for example, CBE official, another named official central-bank series, or Frankfurter blended);
- provider's own observation/publication date and timestamp when supplied;
- retrieval timestamp from SWENETR;
- source URL/reference or provider observation identifier, plus a digest of the raw response when retention terms permit;
- quote method: direct, inverse, or cross; cross quotes must identify both input observations and may be disabled until a same-source/same-date policy is approved;
- source quality/freshness state and explicit stale/unavailable reason;
- presentation rounding policy/version, separate from the financial currency precision release.

A quote cache key must include the ordered pair, provider/series and source observation identity. A fetched timestamp must never be substituted for the provider's observation date.

### Provider precedence and fallback

1. When the requested EGP pair is covered by the CBE official series and the relevant reuse terms are cleared, use that named series as the primary source; preserve buy/sell observations separately. A midpoint used for display is derived and must be labelled as indicative.
2. For other pairs, prefer a named official provider observation when available and legally cleared. Record the actual provider and its observation date.
3. Use a Frankfurter blended quote only where the intended use and all relevant provider terms have been reviewed. Identify it as blended/indicative; do not describe it as an official central-bank quote.
4. Do not silently switch between CBE, another official provider, and blended rates when a source is absent, stale, or legally uncleared. The safe fallback is the original product price only.
5. Direct/inverse/cross selection is deterministic and auditable. Do not construct a cross rate from observations with incompatible source dates or provider series unless a separately approved rule defines the permissible difference.

### Freshness and rendering

Freshness must be computed from the provider's observation date/time and the source's publication calendar, not merely from cache retrieval time. A quote can be newly fetched but stale. Until a source-specific business-day/holiday calendar and maximum age are approved, the implementation must fail closed when freshness cannot be established. Weekend/holiday carry-forward must be explicit and bounded; never silently roll a quote indefinitely.

The UI should show the original merchant amount as the primary value and the approximate display equivalent as secondary text, with the source observation date available on inspection. Missing preference, unsupported pair, stale quote, missing source attribution, or legal-clearance failure means original price only.

### Isolation and test requirements

- Keep display quote storage/cache and retrieval interfaces separate from `currency_conversions`, `exchange_rate_snapshots`, gold snapshots, orders, commission allocations, accruals, reserves, wallets, TAHAWY, financial reports and settlement.
- Quote refresh must not mutate a product or order, create a payable balance, or invoke any financial writer.
- Use exact decimal/rational arithmetic for quote application and presentation rounding. Tests must cover inverse quotes, rounding ties, large amounts, unsupported pairs, stale observations, source changes, missing provenance, and provider failure.
- A read-only customer view may consume a cached quote, but cache population itself is a separate display-only write path with a narrowly scoped schema/API and no ledger privileges.

**Status:** design proposal; no cache schema, provider client, freshness threshold, source activation, or user-facing quote has been implemented or approved.

## 2026-11-07 — Current activation and source-approval gate

This section clarifies the distinction between an owner-approved purpose and an approved production implementation.

The owner-approved purpose is limited to a secondary, indicative customer display of the merchant's original foreign-currency product price in an explicitly selected customer display currency. This does not approve any particular FX source or provider, does not approve rate ingestion/cache persistence, and does not approve non-EGP product creation or ordering.

Current source disposition:
- CBE official rates are the preferred EGP factual candidate only if the exact customer-display reuse and automated access terms are cleared. That legal clearance is still open.
- Frankfurter v2 is a zero-cost evaluation candidate, not a production source. Its blended USD/EGP sample is not an acceptable substitute for the CBE official series where the latter is required.
- No production FX source, quote cache, provider client, API credential, or display feature is activated.

Until source rights, pair coverage, freshness policy, customer preference storage, and a separate display-only read path are approved and tested, the storefront must continue showing the original merchant price/currency only. The display path must not reuse the comparison-purpose financial conversion writer.

## 2026-11-07 — Final storefront/UI source trace

A direct source read of `src/routes/index.tsx`, `src/routes/dashboard.tsx`, `src/lib/api/commerce.functions.ts`, and `src/lib/commerce/currency-minor-units.ts` confirms the current display boundary:

- The public storefront's `money()` formats EGP using two digits. For a non-EGP code it prints the raw integer minor amount with an explicit “minor unit; precision undocumented” label; it does not pretend that the integer is a major-unit amount.
- The storefront's commission preview returns no calculation for a selected product whose currency is not EGP. The UI also tells the customer that commission is not enabled for that currency until its precision is approved.
- The merchant dashboard uses the same conservative non-EGP raw-minor display. The product creation form still submits a numeric price only; there is no currency selector or precision-release field.
- `getCurrencyMinorDigits` uses runtime ICU/Intl metadata. It rejects malformed/unsupported codes and missing precision, but it is not a pinned financial registry release and must not be used to silently activate foreign-currency commerce.
- The public language/locale selection is not a stored display-currency preference. No customer display-currency setting or product-display FX quote path was found in the inspected UI/API.

### Consequence for the first display-only implementation

Do not replace the current raw-minor fallback with a guessed two-decimal display. Before showing any converted equivalent, the implementation needs (a) an approved precision context for the original merchant amount, (b) an explicit customer display-currency preference, (c) a legally cleared and freshness-validated FX quote, and (d) a separate display-only read model. If any of these is absent, keep the original price/currency as the only displayed value. This UI work does not require changing commission calculation or financial reporting.

**Status:** source trace only; no UI, preference, quote, registry, or provider code changed.


## 13. Current implementation delta — 2026-11-07

This section supersedes the earlier current-UI description in Sections 3 and 9 where it says non-EGP values are rendered as raw minor-unit amounts.

- A shared `formatMerchantListedPrice` helper is now used by the public storefront and merchant dashboard.
- EGP remains formatted using the existing two-digit convention.
- Non-EGP values are suppressed with a localized unavailable/unapproved-precision message; the raw minor-unit integer is not presented as a major price.
- Invalid currency-code shapes and unsafe/non-positive amounts fail closed.
- This is a presentation safety measure only. It does not validate ISO assignment, establish accounting precision, enable foreign-currency products/orders, or provide an FX equivalent.
- The current product API remains EGP-only and order placement plus migration 0153 remain EGP-gated. No customer display-currency preference, quote model, provider ingestion or converted display amount exists.

The legacy `reporting` and `comparison` conversion purposes are both retired for new writes at the application and SQL layers. Product display must not reuse the legacy `currency_conversions` table or the financial FX snapshot structures.

**No activation:** This implementation delta does not authorize foreign-currency product creation, order placement, FX quote retrieval, provider use, registry seeding, or deployment.


## FX display source comparison and recommendation — 2026-11-07

This evaluation concerns only indicative customer-facing product-price equivalents. It does not select a source for commissions, financial reports, settlement, reserves, wallets, accruals or payout; those uses are prohibited by the current owner policy.

| Candidate | Verified characteristics | Constraints | Disposition |
|---|---|---|---|
| Central Bank of Egypt (CBE) official rates | Preferred primary authority for an EGP leg when it publishes the required pair/rate; official source attribution is possible | Reuse, automated retrieval and commercial display terms need explicit clearance; coverage and publication timing must be checked per pair | Preferred for EGP pairs only after rights and coverage approval |
| European Central Bank (ECB) reference rates | Published for information, usually around 16:00 CET on working days; ECB permits free reuse of information obtained directly subject to accurate reproduction and source citation | EUR is the base; not every currency is covered; rates are reference values, not transaction prices; cross-rates would be derived and must be labelled | Strong rights-transparent candidate for supported EUR-based display pairs; still requires product freshness/coverage policy |
| Frankfurter v2 blended feed | Free API, no API key; daily data; its own terms say blended rates are free to use and may be stored/cached | Frankfurter does not own underlying provider rates; individual provider terms apply to direct-source use; blended rates are its own calculation and may be late, missing or revised | Evaluation candidate only; do not adopt as a universal fallback or treat blended output as an official central-bank rate |
| Direct provider feeds via Frankfurter | Allows provider-specific retrieval | Every underlying provider's terms apply; some providers publish no terms, which is not affirmative permission | Approve provider-by-provider only |

Sources:
- CBE source/terms assessment already recorded in this architecture and the P0-A reconciliation.
- ECB rates and use terms: https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html and https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html
- Frankfurter API and terms: https://frankfurter.dev/ and https://frankfurter.dev/license/

### Recommended source policy

1. Do not select one global FX provider yet. Build a provider allowlist per currency pair and jurisdiction.
2. For EGP-involved pairs, prefer a CBE-published official observation when the exact pair is available and the intended commercial display/retrieval rights are confirmed. No silent substitution with a blended feed when CBE is missing or stale.
3. For EUR-based pairs, ECB may be used only after confirming pair coverage and implementing its attribution, accuracy and timestamp requirements. Any derived cross-rate must retain both source legs and the calculation method.
4. Frankfurter blended rates may be considered only for pairs with documented underlying source rights, a defined fallback policy, and clear labelling as an indicative blended reference. Its MIT software licence does not grant rights to the underlying central-bank data.
5. Store only in a dedicated display quote model/cache with source, pair, rate, direct/inverse/cross method, both source legs where applicable, observation/effective timestamp, fetch timestamp, freshness state, and attribution text.
6. On missing, stale, unsupported or legally uncleared quotes, show the merchant's original listed price only.
7. No provider integration, scheduled ingestion, API credential, quote table, FX cache, display-currency preference, or UI conversion is approved by this research.

**Recommendation:** CBE-first for supported EGP pairs, ECB as a separate EUR-source option, and no universal Frankfurter fallback. All are conditional on source-specific rights and freshness checks. The existing EGP-only transaction boundary and no-financial-FX policy remain unchanged.


## Current-state correction — 2026-11-07

This section supersedes earlier UI inventory wording that described non-EGP prices as raw minor-unit values or implied that runtime Intl precision was used by a live TAHAWY/reporting path.

- The homepage and merchant dashboard now share `formatMerchantListedPrice`: EGP is formatted using the approved two-digit EGP contract; non-EGP values are suppressed with an explicit unapproved-precision message. Raw foreign minor-unit integers are not shown as if they were major-unit prices.
- Product creation and order placement remain EGP-only. The order path rejects non-EGP before stock reservation and commission calculation.
- `getRuntimeCurrencyFractionDigits` is diagnostic Intl formatting metadata only; it is not used to price, order, commission, settle, aggregate TAHAWY, or approve foreign currencies.
- No customer display-currency preference, FX quote/cache, provider integration, or foreign-currency UI conversion is implemented.
- The only approved FX scope is a future indicative equivalent beside the merchant's original listed price. It must be explicitly labelled, sourced, freshness-checked, and isolated from transaction/financial data. On missing/stale/unsupported/legal-uncleared quotes, show the original listed price only.

No FX provider, precision release, registry seed, or foreign-currency activation is approved by this correction.


## 2026-11-07 — Current storefront and runtime precision boundary

This section supersedes earlier references in this document to the former `getCurrencyMinorDigits` export or to any reporting/comparison conversion writer as a possible product-display dependency.

- The runtime helper is now named `getRuntimeCurrencyFractionDigits`; it exposes runtime Intl formatting metadata only. It is not a licensed ISO 4217 registry, not a stable accounting precision contract, and not sufficient to display an unapproved foreign-currency merchant amount.
- Current storefront formatting continues to display approved EGP values and suppresses unapproved foreign-currency minor-unit values rather than guessing their major-unit scale.
- No customer display-currency preference, FX provider, display quote cache/read model, or foreign-currency product-price equivalent is implemented.
- The retired `reporting` and `comparison` writers and the legacy `currency_conversions` table must not be reused. A future display quote must be a separately designed, read-only presentation capability with explicit source, pair, rate method, observation/fetch timestamps, freshness state, and legal reuse clearance.
- FX display data must never modify merchant-listed price, checkout amount, order currency, commission basis, reserves, wallets, accruals, reports, settlement, payout, or TAHAWY records.

Until the precision source and its reuse rights, display-currency preference, pair coverage, freshness rules, and isolated quote model are approved and tested, the only supported storefront behavior is the original merchant price in its approved currency, or a clear unavailable state where precision is not approved.

This is a documentation clarification; no storefront behavior or transaction policy changed.


## 2026-11-07 — Storefront price-rendering surface audit

A route-level source inspection covered all files under `src/routes` and the commerce price-formatting helpers.

- The homepage route (`src/routes/index.tsx`) uses the shared `formatMerchantListedPrice` formatter for product-card and selected-product price rendering.
- The merchant dashboard (`src/routes/dashboard.tsx`) uses the same formatter for inventory price display and product selectors.
- The dashboard's legacy order display deliberately labels non-EGP raw minor-unit values as historical precision-unknown data; it does not present them as major-unit prices or convert them.
- The app shell route has no product-price rendering path. No additional route-level product/store/catalog price renderer was identified in the current route directory.

This audit supports the current fail-closed storefront behavior but does not establish an FX quote capability. No display currency preference, provider, quote cache, or converted price was added. If a new product surface is introduced later, it must use the shared formatter and the same currency-precision gate rather than rendering raw minor-unit values.


### Clarification: original-currency display versus converted equivalent

Precision approval and FX quote availability are separate gates:

- Once a foreign currency's original amount precision is authenticated and activated, the merchant-listed amount may be formatted and displayed in that original currency even if no FX quote is available.
- A converted customer-currency equivalent requires the separate display-only quote, a supported pair, a fresh observation, and a clear approximate-value label.
- If the quote is missing, stale, or unsupported, retain the original-currency amount only; never hide it merely because the optional equivalent cannot be calculated.
- Until precision itself is approved, the current formatter continues to suppress the foreign minor-unit integer.

No foreign-currency display behavior is activated by this clarification.


### Formatter contract required before foreign original-price display

The current `formatMerchantListedPrice(amountMinor, currency, locale)` contract has no precision-release input and intentionally hardcodes the active EGP scale (`/ 100`, two fraction digits). It must not be generalized by calling runtime `Intl` to guess foreign minor digits.

Before enabling an original foreign-currency price, introduce a server-validated display input carrying the authenticated `currency`, `minorDigits`, and canonical `precision_release_id` tuple. The formatter may use those supplied, approved digits for decimal scaling and localized formatting; it must not resolve or authorize precision itself. A converted equivalent remains a separate optional quote input and may never feed financial calculations.

## 14. Controlling clarification — explicit preference, direct pairs, and commerce dependency (2026-11-07)

This section supersedes any earlier wording in this document that permits a customer-country preference fallback or an unapproved cross-rate fallback.

### Customer display-currency selection

- A converted equivalent may be requested only when the customer has explicitly selected a display currency in SWENETR.
- Do not infer or auto-select that currency from country, IP address, shipping/billing address, device language, browser locale, or UI language. A stored country-to-currency mapping is not a substitute for the explicit preference.
- If no explicit preference exists, show the canonical merchant price only.
- The display preference is presentation state. It must never select or change product/deal currency, checkout currency, legal place-of-sale currency, commission currency, or payout currency.

### Provider-pair method

- The default eligible quote is a direct pair published by one identified provider, for which the exact pair and intended commercial display use have documented rights clearance.
- Do not pivot through EUR/USD, blend providers, invert a quote, or derive a cross-rate by default. Inverse or derived methods require their own documented rights/method approval and explicit owner authorization before implementation.
- If the exact direct pair is unavailable, stale, unsupported, unattributed, or not rights-cleared, omit the equivalent and show the original price only.
- A Frankfurter API response is not itself proof that all underlying observations in a blend are cleared. Do not enable blended output by default.

### Dependency separation

There are two distinct future capabilities and gates:

1. **Foreign-currency product/deal support:** requires a separately approved transaction-currency policy, licensed authoritative precision registry, immutable product/order precision provenance, forward-only database migration, and populated-database tests. The existing EGP-only product/order/commission guards remain active until all those gates close.
2. **Indicative display equivalent:** requires an explicitly selected customer display currency, an isolated display-only quote/read model, a rights-cleared direct provider pair, source attribution, freshness policy, and proof of zero financial side effects.

The second capability cannot create the first. A display quote must never make an otherwise unsupported foreign-currency product listable, orderable, payable, or commission-eligible. Conversely, once a foreign original price is independently precision-approved and supported, missing FX must not hide that original price; it only removes the optional converted equivalent.

No schema, product/order guard, provider, quote cache, preference field, currency activation, financial record, or deployment is authorized by this clarification.


## Controlling CBE owner authorization and freshness status — 2026-11-08

This controlling checkpoint reconciles earlier research language that required separate written CBE reuse permission. On 2026-11-07, the owner explicitly authorized using CBE's officially published public exchange-rate data for the narrowly scoped indicative product-display purpose, accepting this as a project-level risk decision rather than waiting solely for bespoke written permission.

This owner instruction:
- Is project authorization, **not** a legal opinion, a CBE-issued licence, or a guarantee that undocumented endpoints or restricted access methods are permitted.
- Is limited to the official CBE Official Exchange Rates public page, direct EGP pairs, the recorded Buy/Sell directional rule, source attribution, and ordinary public HTTPS retrieval.
- Does not authorize bypassing authentication, access controls, anti-automation controls, rate limits, or technical restrictions; no hidden endpoint guessing or third-party aggregator substitution.
- Is now paired with the owner-approved maximum publication age of four Egypt-local calendar days. There is no Friday/Saturday weekend or public-holiday extension; day five is stale.
- Requires original-price-only fallback whenever the CBE observation is stale, missing, malformed, unsupported, or cannot be verified.

The read-only CBE parser/provider and freshness tests are implemented on the active branch. This does **not** activate customer-facing converted prices. The explicit customer display-currency preference, authoritative precision context for the original foreign-currency amount, isolated display quote/read model, and end-to-end no-financial-side-effect acceptance remain separate prerequisites. Existing EGP-only product/order/commission controls remain unchanged.


## 2026-11-08 — Isolated EGP-to-foreign display arithmetic primitive

Added `src/lib/commerce/cbe-egp-display-amount.ts` and focused tests. The helper accepts an EGP source amount in minor units, one matching direct CBE currency row, and a separately supplied target presentation-digit count. It uses the CBE **Sell** value for EGP→foreign conversion, preserves the source quote denomination (including JPY per 100), uses `BigInt` throughout, and rounds only the final presentation amount half-up.

The helper is deliberately one-directional because current product creation/order support is EGP-only. It does not implement foreign→EGP original-price precision, foreign-to-foreign pairs, a source fetch, cache, quote persistence, account preference, UI rendering, or any database/financial writer. The target digit count is validated structurally but not authorized by this helper; CLDR 49 remains an unelected presentation candidate and must be separately approved before a caller supplies its digits.

Tests cover direct Sell-side arithmetic, JPY-100 denomination, half-up rounding, zero input, mismatched/identity targets, malformed rate scale, invalid precision, and invalid quote denomination. This is a pure display primitive only; it does not activate converted prices or lift EGP-only commerce gates.


## 2026-11-08 — Direct CBE EGP display-quote resolver

Added `src/lib/commerce/cbe-egp-display-quote.ts` as a pure resolver from a validated CBE observation to a direct EGP→foreign indicative quote. It accepts only the official CBE source/series, exact source URL, valid digest and retrieval timestamp, current four-day freshness, and an exact currency row. It selects the CBE Sell side, preserves the published quote units, and returns source/publication/retrieval provenance. It returns no quote for EGP identity or unsupported direct pairs and rejects stale or malformed/tampered evidence.

The resolver does not fetch, cache, persist, format, or serve quotes; it does not construct inverse/cross rates or touch financial data. It is not connected to an account preference, API endpoint, or storefront.

## 2026-11-08 — Owner-approved CLDR presentation precision and composed CBE read model

The owner approved SIX/ISO 4217 as the financial/accounting precision authority and CLDR 49 normal `_digits` strictly for localized indicative presentation. The optional CBE display path is limited to the exact 18 direct currencies published by the CBE parser. The narrow resolver is pinned to CLDR JSON blob `3f66e0733c578ddea370fdcd2829263f31b40dfc`; it does not use cash digits or cash rounding and fails closed outside the CBE allowlist.

Added:
- `src/lib/commerce/cbe-display-precision.ts`: immutable 18-currency presentation-only precision mapping.
- `calculateCbeEgpToForeignDisplayAmount`: caller cannot supply/override target digits.
- `buildCbeEgpIndicativeDisplayResult`: composes a validated, fresh, attributed CBE observation, direct CBE Sell quote, CLDR precision provenance and integer-only indicative amount.
- Focused tests for all 18 precision values, exact allowlist, USD/JPY arithmetic, JPY per-100 denomination, unsupported codes and stale observations.

CircleCI passed on exact code/test head `f1a05a7e6766fac560f4fe9844a651af8a2ac0cd` and documentation head `707421b3a9a6a5f35752a77d1f20552c741ab755`.

This remains an isolated pure read-model primitive. It is not connected to account preference, cache, API, storefront, checkout or product/order currency support. Existing EGP-only guards and all financial precision/commission/ledger/reserve/wallet/settlement/payout behavior remain unchanged. SIX List One reuse/licensing and full financial registry activation remain separate gates.

## 2026-11-08 — Customer preference storage layer implemented

Added migration `0181_customer_display_currency_preference.sql` after migration `0180`. The nullable `users.customer_display_currency` field is explicitly a customer presentation preference; NULL means no preference. Database triggers restrict it to customer-role accounts and the exact 19-value presentation allowlist (EGP plus the 18 direct CBE display currencies). A customer role cannot be changed while a non-null display preference remains attached.

Added authenticated no-store preference read/write server functions and a customer `/account` settings page. Customer login now routes to that page. The preference UI explains that the original merchant-listed price remains authoritative and that no converted display amount will appear until source rights and runtime quote activation are approved.

This layer persists preference only. It does not fetch CBE data, render converted prices, change any product/order/commission currency, or write to financial records. The EGP-only transaction/commission safeguards remain unchanged.


**Verification completed — 2026-11-08:** CircleCI passed on exact implementation head `f47415c45bc10a0fde230fd897632b1cdca700eb` (`https://app.circleci.com/workflow/b06433bc-9b19-407a-918c-b019e6d5af35/job/92748ea3-6eeb-41b5-b08f-9726e6b58438`). The configured branch verification includes full tests, D1 migration smoke test, Worker build, server-function transport verification, runtime currency-precision checks, HTTP/RPC security checks and production build. This does not authorize CBE source reuse or activate live converted-price rendering.

## 2026-11-08 — CBE commercial-reuse rights gate reviewed

A targeted review of the official CBE website disclaimer found that CBE claims copyright over website text, graphics and information. Its stated permitted uses describe printing/downloading for personal use, short extracts for personal use, and hyperlinks; where information is distributed or reproduced, CBE must be cited, the information must remain accurate, and transformations (including calculated average rates) must be disclosed. The disclaimer ends with “All rights reserved 2026”. This is not an affirmative commercial redistribution/API license for a commercial marketplace.

The public AllRatesToday CBE mirror is not a substitute for permission: the surfaced dataset metadata identifies the data license as CC BY-NC 4.0 (non-commercial), even though the repository's SDK code is MIT. Code license and underlying rate-data license are separate. Do not use that mirrored dataset/API for SWENETR commercial customer display without a separate commercial grant.

**Gate decision for implementation:** keep the CBE parser/provider and pure calculation tests as isolated research/test primitives only. Do not connect the live provider to customer requests, scheduled ingestion, shared cache, storefront rendering, or any production endpoint until written commercial reuse permission is obtained from CBE or a different source provides an explicit commercial license. The customer preference may be saved, but the storefront must continue to show the merchant-listed price only. This is a rights-risk engineering gate, not a legal opinion.

Sources reviewed:
- CBE disclaimer: https://www.cbe.org.eg/en/disclaimer
- AllRatesToday CBE API/data description: https://allratestoday.com/central-bank-rates-api/cbe
- AllRatesToday dataset license metadata: https://huggingface.co/datasets/AllRatesToday/central-bank-exchange-rates

## 2026-11-08 — Frankfurter commercial-use and EGP provenance review

Frankfurter is a promising no-key, zero-cost candidate, but the license boundary is more nuanced than its MIT software license:

- Frankfurter's current license page says its software/docs are MIT, but its rate data are collected from central banks and official institutions; it does not own the rates or grant rights the upstream provider does. Where a provider publishes terms, those terms apply.
- Its FAQ says the default blended rates are free for commercial use and local caching is permitted. However, the same license page expressly keeps provider terms relevant, and the CBE provider page links directly to the CBE disclaimer as its terms.
- Frankfurter lists EGP coverage (1994–present, 28 providers) and a CBE provider series (2024–present, 19 currencies). Its provider-specific CBE endpoint therefore remains subject to CBE terms. The CBE disclaimer does not affirmatively grant commercial redistribution rights.
- Do not infer that a blended EGP output is automatically cleared merely because Frankfurter describes blended rates as commercially usable; Frankfurter also states it cannot grant rights the upstream provider does not. Written clarification from Frankfurter is required on whether its commercial-use permission covers blended EGP outputs that may incorporate CBE observations, or choose a separately licensed EGP provider.

**Current decision:** no production FX endpoint or ingestion is activated. Keep the customer preference layer active as a preference only; show original merchant prices only. Next technical step is a provider-neutral adapter contract and source eligibility matrix, with each pair/provider route blocked until its own commercial-use terms are established.

Sources:
- Frankfurter license and upstream-provider terms: https://frankfurter.dev/license/
- Frankfurter commercial-use FAQ and API coverage: https://frankfurter.dev/
- EGP coverage: https://frankfurter.dev/currencies/egp/
- CBE provider page and linked terms: https://frankfurter.dev/providers/cbe/
- CBE disclaimer: https://www.cbe.org.eg/en/disclaimer

## 2026-11-08 — Runtime source-rights fail-closed gate

Added `fx-display-source-policy.ts` and focused tests. The current candidate identifiers (direct CBE page, Frankfurter CBE provider route, Frankfurter blended EGP route, and AllRatesToday CBE mirror) are all explicitly blocked. Unknown source identifiers also fail closed. Any future source activation requires a reviewed code change that records a commercial-use approval and its evidence; MIT licensing of an API client cannot be treated as a data license.

The policy is intentionally not wired to customer requests because there is no production quote endpoint yet. The customer preference remains a saved presentation preference only. This guard is an additional defense against accidental source activation while the provider rights question is resolved.

## 2026-11-08 — Provider-neutral read-only quote contract

Added `fx-display-provider-contract.ts` as the source-independent boundary for future product-display quotes. It requires an explicit source identifier, exact requested target currency, HTTPS source URL, publication and retrieval timestamps, and a positive exact rational rate represented by BigInt numerator/denominator (never floating point). The resolver validates the direct-display currency allowlist, integer-only minor-unit conversion, quote freshness and retrieval timestamp. It is read-only and has no database/cache/financial-writer dependency.

Crucially, the commercial source policy is checked **before** the adapter is invoked. At the time of this initial contract review, all reviewed providers were blocked. The later owner-approved CBE-only exception and its request-scoped read path are documented in the 2026-11-08 implementation section below. The new tests assert this fail-closed ordering and unsupported-currency/input rejection. The contract does not authorize any provider, activate a quote endpoint, or render a converted product price.

Verification for this addition: pending exact-head CI.

## 2026-11-08 — Additional Egypt-focused FX provider rights review

Two no-key candidates were checked against their published terms:

- **Daleelak free API:** the endpoint is available without a key and describes the feed as informational; however, its own API page says the free tier is “for information only” and its FAQ says a commercial license is coming with the paid tier. It is therefore not cleared for commercial product-display use on the free tier. The terms also describe the feed as indicative and recommend confirming rates with the bank.
- **ExchangeRate-API Open Access:** the documentation allows commercial currency-conversion use and caching with attribution, but its binding terms prohibit redistribution and prohibit use in a product/service offering programmatic or automatic access to exchange-rate data. That restriction is not safely compatible with SWENETR's product-display use without written provider confirmation. Its terms also disclaim suitability for actual transactions/financial data; SWENETR must never use it for financial writers in any case.

Both candidates were added to the runtime source policy as blocked:
- `daleelak_free_tier` — `commercial_license_not_included_in_free_tier`
- `exchangerate_api_open` — `no_redistribution_or_automated_access`

Frankfurter blended EGP remains the only promising no-key route identified in this review, but remains blocked pending written clarification of its commercial-use grant in the presence of upstream EGP/CBE observations. No provider has been activated.

Evidence:
- Daleelak API and its commercial-license FAQ: https://getdaleelak.com/en/api
- Daleelak terms: https://getdaleelak.com/en/terms
- ExchangeRate-API Open Access documentation: https://www.exchangerate-api.com/docs/free
- ExchangeRate-API terms, especially License and Data Caching Policy: https://www.exchangerate-api.com/terms
- Frankfurter license and upstream-provider terms: https://frankfurter.dev/license/

The provider-neutral adapter contract additionally pins each source identifier to its expected HTTPS hostname (CBE, Frankfurter, AllRatesToday/Hugging Face, Daleelak, or ExchangeRate-API). A quote cannot self-identify a different target currency, source ID, or arbitrary HTTPS origin. Publication and retrieval timestamps are independently checked as explicit timezone-qualified instants; conversion uses exact BigInt rational arithmetic and presentation-only precision. At the time of this initial contract review, all sources were blocked before adapter invocation. The later CBE-only owner-approved exception is documented below; the other nine providers remain blocked.

The EGP source amount scale is fixed inside the adapter contract at 2 minor digits (EGP piastre scale); callers cannot override it. Only the target's presentation digits come from the pinned CLDR-49 display table. This prevents a client/request from silently changing the source-price scale.

## 2026-11-08 — Exact FX display arithmetic isolated and tested

Extracted `calculateIndicativeFxDisplayMinorAmount` into `fx-display-minor-amount.ts`. The pure helper accepts only BigInt source minor units and a positive exact rational rate; it fixes the source scale at EGP's two minor digits and accepts only a target display scale from 0 to 3. It performs half-up rounding entirely with integer arithmetic and has no provider, source-rights, persistence, order, commission, or financial-writer dependency.

Added tests for:
- EGP-to-target rational conversion;
- zero-, two-, and three-digit target scales;
- exact half-unit rounding;
- amounts beyond JavaScript's safe integer range;
- negative amounts, unsupported precision, zero/invalid rates.

The provider-neutral quote contract now delegates to this tested arithmetic helper after its commercial-source gate, target allowlist, quote-source/target matching, pinned HTTPS host, and timestamp/freshness checks.

**Verification:** CircleCI `ci/circleci: verify` passed on exact code-and-test head `ef2497490ac5f36318239213116ed6bc8affb0d2`: https://app.circleci.com/workflow/a0e05263-ab58-4557-8925-cc107a4e7187/job/4060c829-5957-4a1c-bc10-08e88afec3a9. This is a pure calculation and policy-boundary test; no FX provider was activated and no customer-facing converted price was enabled.

## 2026-11-08 — Dedicated product-display freshness boundary

During review, the adapter contract was found to be calling the deprecated legacy `fx-quote-freshness.ts` helper, whose own contract explicitly forbids reuse in product-display flows. Corrected this before activation: added independent `fx-display-quote-freshness.ts` with strict timezone-qualified timestamp validation, impossible-date rejection, explicit future-skew handling, source identifier validation, and maximum-age checks. The display quote adapter now uses only this dedicated helper; the deprecated legacy helper remains untouched.

Added tests for UTC and numeric-offset instants, stale observations, future timestamps, impossible dates, ambiguous local timestamps, RFC3339 unknown offset, invalid offset bounds, and invalid freshness controls.

**Verification:** CircleCI `ci/circleci: verify` passed on exact code-and-test head `3efbff25c69e0ec15652ce9fb03a039dc3452145`: https://app.circleci.com/workflow/28826e27-8bc2-45bf-b5d5-79028c6e483a/job/d6bf72ba-b982-4adf-95b8-a7d69279301f. No provider or customer-facing quote path was activated.

Additional fail-closed regression coverage: the provider-contract test now iterates every currently listed source candidate and asserts that each one throws at the commercial-rights gate before its adapter's `fetchQuote` function is called. CircleCI passed this expanded test set on exact head `4ac65c54e89ba254f6f9689d023e27e61f593e08`: https://app.circleci.com/workflow/4176ba65-3f78-43ea-a7ef-75cb63ae2cad/job/ab9e68ae-0980-4832-a318-a781b5a01068.

## 2026-11-08 — ExchangeRate.dev candidate rights and coverage review

A new provider candidate was reviewed: **ExchangeRate.dev** (Nusantara Ventures, LLC).

Published terms reviewed on 2026-11-08:
- The Free plan is $0/month, 5,000 API calls/month, 10 requests/minute, and a 15-minute delay; visible linked credit is required.
- The provider's terms expressly permit commercial display on the integrator's own website/app on the Free plan only with a visible link reading **“Rates by Exchangerate.dev”** on each page/screen displaying the data.
- The same terms prohibit reselling, redistributing, sublicensing, or passing raw/derived rates through SWENETR's own API, SDK, feed, file export, or dataset without a separate written agreement. A display-only integration must not expose a SWENETR rate feed or bulk export.
- Its documentation labels rates indicative and prohibits use for settlement, regulated trading, financial reporting, or as an authoritative source. This candidate could only ever support the separately scoped product-display estimate, never transaction pricing or any financial writer.
- Its API documentation describes source/effective-time/freshness metadata and a 144-currency catalogue; an Arabic public conversion page visibly lists EGP. This is not yet proof that the exact EGP/USD quote route is available on the intended endpoint or which upstream source supplies EGP.

**Disposition: blocked, not approved.** The free-plan display grant is promising, but the following remain unverified:
1. A live EGP-base response from the documented API with EGP/USD availability, exact quote direction, source class, effective timestamp, and stale/derived flags.
2. The provenance and licensing/redistribution rights of the upstream observations used specifically for EGP. The API provider's own display grant does not automatically prove it has all upstream rights needed for that EGP observation.
3. Whether internal caching for this exact product-display use is permitted, retention limits, and whether a linked credit adjacent to the converted product price satisfies the provider's requirement.
4. Whether any EGP quote is a direct observation or derived cross; do not silently use a derived quote where the architecture requires a direct source.
5. Whether the provider's current Free-plan limits and terms remain stable enough for the zero-cost operating policy.

Runtime policy entry added:
- `exchangerate_dev_free` — `blocked`
- reason: `egp_upstream_provenance_and_cache_terms_unconfirmed`
- pinned API origin: `api.exchangerate.dev`

The candidate is included in the exhaustive blocked-provider regression test. No API request, key creation, cache, scheduled job, provider adapter, customer price conversion, or public attribution UI was activated. The user-facing display remains original merchant price only.

Evidence reviewed:
- Documentation: https://exchangerate.dev/docs
- API reference and metadata: https://exchangerate.dev/docs/api-reference
- Free-plan pricing and commercial-use terms: https://exchangerate.dev/pricing
- Terms of Service (effective 2026-10-08; revised 2026-10-18): https://exchangerate.dev/terms
- Methodology: https://exchangerate.dev/methodology
- Public Arabic conversion page listing EGP: https://exchangerate.dev/ar/convert

## 2026-11-08 — Quote-validation boundary hardening

A follow-up source review caught a stale identifier left in the provider contract after the earlier freshness-helper separation: the retrieval timestamp check still referenced the legacy `isFxQuoteFresh` name. This was corrected so both publication and retrieval timestamps use the dedicated product-display freshness validator. The two timestamps must be valid timezone-qualified instants, publication must be within the configured age window, retrieval must not be in the future, and retrieval cannot precede publication.

Quote-shape/provenance validation was extracted into a pure `validateFxDisplayProviderQuote` function so its rules can be tested independently even while all commercial sources are blocked. Tests now cover a valid but unapproved quote shape, mismatched source and target, arbitrary HTTPS host, invalid rational rate, stale publication, retrieval-before-publication, future retrieval, and the new ExchangeRate.dev API-host pin. Passing this validator does **not** grant commercial approval; the runtime policy gate remains before all adapter network calls.

No quote-fetch adapter or customer-facing conversion was enabled.

## 2026-11-08 — Lossless decimal-rate boundary

Added `parsePositiveDecimalRate` to convert an original decimal text token into a reduced BigInt rational without passing through JavaScript `number`. It rejects numeric inputs, exponent notation, malformed/ambiguous decimals, non-positive rates, and more than 18 fractional digits. Tests cover reduction, trailing zeros, high precision, and rejection cases.

This is deliberately a parser for the original decimal token, not a JSON-number coercion helper. A future provider adapter must preserve the raw decimal lexeme (or use a reviewed lossless JSON parser) before calling it. It must not call `String(parsedNumber)` and claim that the original provider precision was preserved. No provider client or API request was added.

The quote validator also now bounds untrusted provider metadata: source labels are limited to 120 characters and must not contain surrounding whitespace; source URLs are limited to 2,048 characters; exact rational numerator and denominator are each limited to 40 decimal digits. Regression tests cover oversized labels, URLs, and rate integers. These are parser/resource guards only and do not alter provider approval.

The decimal-token parser now also caps the reduced numerator at 40 decimal digits, matching the provider quote contract's rational-size bound; the test suite includes a 41-digit rejection case.

### Follow-up: ExchangeRate.dev documentation consistency

A second pass found public documentation inconsistencies that reinforce the blocked disposition:
- Current English API reference/pricing/Terms state a 144-currency catalogue, 5,000 Free calls/month, and a 10 req/min limit.
- The Arabic landing page still advertises 31 currencies, 465 pairs, and 10,000 calls/month, with a currency-specific list that includes EGP.
- The public methodology defines `live`, `ecb_daily`, and `market_daily` as data classes, not upstream vendor identities. It does not identify the specific upstream supplier/licence for EGP in the inspected public material.
- The terms distinguish commercial display (allowed on Free with visible linked credit) from redistribution (prohibited without separate written agreement). The exact boundary for any internal cache used to power SWENETR product display remains to be confirmed.

For implementation planning, use the stricter current English Free-plan figures (5,000/month, 10/minute) provisionally, but do not rely on either page's currency count as proof of EGP API availability. Require an actual EGP/USD API response and provider-written confirmation of EGP upstream provenance/rights and display-cache conditions before changing the runtime source policy. No public request or account/key registration was performed.

The provider quote contract now requires explicit observation provenance: `dataClass` (official reference, live indicative, daily reference, or market daily), `isDerived`, `isStale`, and `marketSession`. The current display resolver accepts only non-stale, non-derived quotes and carries those provenance fields into its result. This prevents a provider's fallback/cross calculation or closed-market stale value from being presented as a direct fresh quote without an explicit future architecture change. These fields do not affect financial pricing.


## 2026-11-08 — Fawaz exchange-api CC0 snapshot: upstream rights blocker

The repository fawazahmed0/exchange-api was inspected directly through its GitHub source, including LICENSE, README, currscript.js, package.json, and .github/workflows/run.yml. Its repository LICENSE is CC0 1.0, which is broad for rights held by the affirmer, but section 4(c) expressly disclaims responsibility for clearing rights held by other persons and obtaining third-party permissions. The npm package metadata currently reports License: none, so the published artifact's own licensing metadata is not identical to the repository's CC0 declaration.

The critical issue is upstream provenance. The build workflow consumes secret inputs CURRLINK, CURRLINK2, CURRLINK3, CURRLINK3KEY, and CRYPTOLINK. The source script fetches a primary currency feed, a second feed by browser interception, and a crypto feed; it parses source values through JavaScript floating-point numbers, combines them, and generates daily cross-rates. The exact source URLs are not published in the repository. In public issue #36, the maintainer stated that the service previously scraped Google/Bing and then switched to a stable paid API whose name is withheld because the URL contains API keys. In issue #147, an auditor asked for the rates' origin and the maintainer directed them to issue #36; no upstream provider identity or licence grant was disclosed.

Consequences for SWENETR:
- The repository's CC0 declaration cannot be treated as proof that the maintainer owns or can sublicense the upstream source observations.
- No direct evidence was found that the hidden paid provider authorizes redistribution or commercial product display of its data through this generated snapshot.
- The build script uses floating-point parsing/normalization, so it is not a suitable exact-decimal source for the current BigInt quote contract without an independent lossless source-token path.
- The data is described as daily updated and does not carry per-pair effective-time/source/freshness metadata in the published API schema. It cannot meet a stronger provenance/freshness requirement merely because the files are dated.

**Disposition: blocked.** Added runtime policy candidate `fawaz_exchange_api_cc0` with reason `upstream_rate_data_license_and_provenance_unknown`. Its documented origins are pinned in the quote validator to jsDelivr and the Cloudflare fallback (`latest` or ISO-date subdomain), with tests rejecting arbitrary lookalike subdomains. The policy still rejects it before any adapter network call.

Evidence:
- Repository and CC0 licence: https://github.com/fawazahmed0/exchange-api
- Build script: https://github.com/fawazahmed0/exchange-api/blob/main/currscript.js
- Daily publication workflow: https://github.com/fawazahmed0/exchange-api/blob/main/.github/workflows/run.yml
- Maintainer's upstream-source explanation: https://github.com/fawazahmed0/exchange-api/issues/36
- Auditor provenance question and maintainer referral: https://github.com/fawazahmed0/exchange-api/issues/147
- Published package metadata: https://www.npmjs.com/package/@fawazahmed0/currency-api

No API request, key, scraping, data ingestion, cache, or customer conversion was activated.


A new source-level isolation regression scans the authenticated commerce API, currency-conversion writer, commission allocators, TAHAWY FX legacy helper, and V3 fulfillment/settlement modules. It rejects direct imports of any customer FX display quote, freshness, source-policy, or display arithmetic module. This is a guard against accidental future coupling; it does not replace runtime authorization or prove indirect dependency graphs.


### CBE display-result runtime gate closed by default

A final boundary audit found that the existing CBE-specific pure quote builder and amount composer predated the provider-neutral source-policy gate. The CBE transport reader remains available for isolated source inspection and parser tests, but the final customer-facing result composer now calls assertFxDisplaySourceApproved("cbe_official_page") before returning any converted amount. Since CBE remains blocked in the current commercial-rights policy, valid USD/JPY display-result attempts fail closed; unsupported/EGP identity targets still return no secondary amount, and stale observations are rejected. Tests were changed to assert this blocked state rather than imply that a customer amount is currently available. The separate CBE quote-shape and arithmetic tests remain for future approved-source work.


## 2026-11-08 — AfriRate Free candidate: promising terms, unresolved rate-side match

AfriRate (Statotech Systems) is a stronger Egypt-focused candidate than a generic blended feed, and its published terms are materially clearer about first-party product use:

- Its Free API tier is 10 requests/minute and 300/day, requires a bearer API key, and has a server API base at `https://afrirate.statotec.com/api/v1/`.
- Its terms (last updated 15 October 2026) say rates are fetched directly from each central bank and republished with source attribution intact. Section 3 expressly says edge caching for your own product is fine, while reselling/mirroring the API verbatim or rebroadcasting raw data as a competing service is prohibited. This is promising for an integrated SWENETR display, but the exact commercial customer-facing display grant and downstream attribution wording should still be confirmed in writing under the parent Statotech terms.
- API responses preserve rates as decimal strings and include `source`, `rate_date`, `updated_at`, `stale`, and optional `bid`/`ask` fields. This is a better fit for exact parsing and freshness than feeds that return only floating-point numbers.
- The Egypt page currently exposes six pairs (USD, GBP, EUR, AUD, CNY, JPY), sourced as `cbe`, with 10/min and 300/day free limits. It is not coverage for all 18 preferred display currencies; missing pairs must fall back to the original merchant price only.
- The public Egypt page describes the displayed number as a mid-market reference and exposes bid/ask separately. The observed USD/EGP number is consistent with the CBE Average Market Rate page, not necessarily the separate CBE Official Exchange Rates page used by the existing CBE parser. The current SWENETR CBE display model deliberately selects the CBE Sell side for EGP→foreign display. AfriRate's `ask` mapping to CBE Sell must be confirmed before it can be substituted; do not silently replace sell-side display with midpoint.
- The upstream CBE source is still subject to the CBE public-data rights question. AfriRate's terms say it preserves attribution but do not themselves prove the upstream CBE licence; the project's owner-approved limited indicative-display risk assumption remains documented separately and is not a legal opinion.
- The provider's public page showed a latest Egypt rate date of 2026-11-05 while the site was updated roughly 16 hours earlier. The API's `stale` flag and source `updated_at` must be treated as authoritative; do not assume a fresh HTTP response means a fresh rate.
- Privacy disclosure says API keys are stored in plaintext by the provider and identifies AWS EC2 as the data-service subprocessor. If later used, keep the key only in server-side secret storage, never in browser code or URLs. The docs explicitly prefer Authorization headers because query parameters leak into logs/history.

**Disposition: blocked pending written confirmation.** Policy candidate `afrirate_free` is blocked with reason `commercial_display_scope_and_rate_side_unconfirmed`; allowed API origin is pinned to `afrirate.statotec.com`. Required confirmation: (1) commercial display to SWENETR end customers is expressly permitted on the free tier; (2) edge cache retention and source attribution requirements for the exact product-page use; (3) whether `ask` is exactly the CBE sell side and whether the feed uses the CBE Average Market Rate rather than the official exchange-rate table; (4) direct EGP pair coverage and source freshness guarantees. No account, key, API request, cache, or adapter was created.

Evidence:
- API docs: https://afrirate.statotec.com/docs
- Terms of Service: https://afrirate.statotec.com/terms
- Privacy policy: https://afrirate.statotec.com/privacy
- Egypt source page: https://afrirate.statotec.com/egypt
- CBE Average Market Rate page: https://www.cbe.org.eg/en/economic-research/statistics/exchange-rates
- CBE Official Exchange Rates page: https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates


### AfriRate Free plan commercial-use disposition

The pricing page changes the practical assessment: Free is described as suitable for personal projects, side tools, and most embed widgets; Starter ($9.99/month) is the tier described for side businesses and small production apps; Pro ($29/month) is for production apps and B2B integrations. Because SWENETR is intended to be a commercial production platform, the Free tier cannot be treated as approved for production customer display even though the general terms allow building with the API and edge caching for your own product. Under the project's free-tools-first rule, AfriRate Free is therefore blocked with runtime reason `production_commercial_use_requires_paid_plan`. Starter is the lowest published tier that appears aimed at production use, but no paid plan was selected or purchased. The remaining technical questions (exact CBE source series, bid/ask mapping, attribution) would still need written clarification before any paid-tier integration.


The FX isolation regression's explicit scan set has been expanded to include the general currency-conversion engine, commission restatement previews/summaries, budget-surplus access, referral distribution and settlement evidence/plans/destinations, TAHAWY aggregation, FX conversion evidence, gold-reference conversion, fulfilled-order reporting conversion, and the V3 enrollment/evidence/fulfillment/settlement writers and planners. It still checks direct source imports only, not runtime dynamic loading or transitive module graphs.


## 2026-11-08 — Fexant Free CBE API review

Fexant is a stronger commercial-use candidate than the providers whose Free tiers are explicitly non-commercial:

- Its published Terms (last updated 24 October 2026) grant temporary use for personal **or commercial** purposes on the API service, and prohibit only misrepresenting the data source, unlawful use, and reverse engineering among the listed restrictions. Its pricing FAQ says all plans, including the Free Starter plan, may be used commercially.
- Free Starter is $0, 10 requests/minute, 100 requests/day, current rates only, no webhooks or SLA. A single full CBE bank-rates request per day could fit this quota if caching/retention is permitted.
- Fexant identifies the Central Bank of Egypt as bank code CBE and shows Buy, Sell, and Mid values plus a latest rate date and last-update timestamp. Its CBE page shows nine pairs (USD, EUR, GBP, CHF, JPY, SAR, KWD, AED, CNY), with JPY quoted per 100 units.
- Its page explicitly links the source rates page to CBE `/en/economic-research/statistics/exchange-rates`, the Average Market Rate page, not the separate `/cbe-exchange-rates` page used by SWENETR's current CBE official-rate parser. The feed's values therefore cannot be assumed to match the current SWENETR CBE Official Sell-side model; the exact CBE series and the meaning/mapping of Fexant Buy/Sell/Mid must be confirmed.
- API docs show a JSON numeric `rate` field (example `92.5`), not a decimal string. Until a real response is inspected, do not assume the original decimal token is preserved by `JSON.parse` or coerce a JS number back to text. The current exact arithmetic boundary requires a lossless decimal token or a separately verified fixed-scale integer.
- Terms use the phrase “temporarily use” but do not specify cache TTL/retention or whether customer-facing price display in a commercial marketplace is expressly included. The commercial-use grant is promising, but obtain written confirmation of product-page display, short-lived cache retention, attribution, and source-series semantics before activation.
- Fexant updates its central-bank feeds twice daily (09:00 and 14:00 UTC); its CBE page showed latest rate date 2026-11-05 and last update 2026-11-07 16:01 UTC. The snapshot date, not the fetch time alone, must control freshness. No stale flag is documented in the inspected API response example.

**Disposition: blocked, but high-priority candidate.** Runtime policy candidate `fexant_free` remains blocked with reason `source_series_cache_and_lossless_rate_representation_unconfirmed`; API origin is pinned to `www.fexant.com`. Required evidence before activation: written confirmation of product display and cache retention; an exact API sample with full CBE rows and source-series identification; a precision-preserving numeric representation strategy; and explicit confirmation whether its “Sell” field matches the CBE Sell side already chosen in SWENETR. The CBE upstream public-data rights assumption remains separately documented. No key was requested, no API request was sent, and no provider was activated.

Evidence:
- Terms: https://www.fexant.com/terms
- Pricing and commercial-use FAQ: https://www.fexant.com/pricing
- API reference: https://www.fexant.com/docs/api
- CBE bank page: https://www.fexant.com/bank/CBE
- CBE USD/EGP history: https://www.fexant.com/currency-pair/CBE/USD-EGP
- Help Center: https://www.fexant.com/support


## 2026-11-08 — Apply the user's owner-approved CBE display-only decision

The prior user decision was retrieved and applied to the runtime policy: treat CBE's public government-published data as available for SWENETR's limited indicative product-price display without waiting for separate written permission. This is an owner-accepted operational risk assumption, **not** a legal conclusion or proof that CBE grants a commercial redistribution licence. The permitted scope is only an indicative secondary price display; it does not authorize transaction pricing, binding quotes, orders, financial records, commissions, ledgers, reserves, wallets, settlement, or payouts.

The CBE official source policy is now the sole approved source (`cbe_official_page`, reason `owner_accepted_limited_indicative_display_risk`). Its existing CBE parser/provider and display quote/result path may be used for a direct EGP→foreign indicative display, using the already-established CBE Sell side and CLDR-49 target precision. All other nine reviewed provider candidates remain blocked.

**Explicit storage constraint from the same decision:** no caching and no persistent storage of CBE rate snapshots. A future customer display request must fetch one CBE observation for that request, validate its publication date and source evidence, compute the display amount in memory, return the result, and discard the observation. Do not add D1/KV/R2 storage, Cache API, edge cache, in-memory cross-request cache, scheduled ingestion, or rate snapshot tables unless the user separately authorizes that change. Avoid repeated fetches within one page load: one observation should serve all eligible EGP products in that response.

Current implementation status: source policy and pure display-result boundary now reflect the owner decision, and tests again verify CBE USD Sell-side and JPY-per-100 result composition. This paragraph records the pre-integration checkpoint and is superseded by the 2026-11-08 customer product-list integration section later in this document. The current implementation fetches one CBE observation per eligible opted-in customer request, uses it only in memory, returns optional secondary display amounts, and falls back to the original merchant-listed price on any failure. No rate cache or persistent rate storage was introduced. Keep the CBE API key-free direct page reader as it is; do not introduce an aggregator key for this approved CBE path.


## 2026-11-08 — No-cache CBE customer product-display path wired

Implemented the first customer-facing display path under the owner-approved CBE-only scope:
- `listProducts` now checks the signed-in user's customer role and saved display preference. Anonymous users, merchants, suppliers, customers with NULL preference, EGP preference, or unsupported currency receive the original product rows only.
- For an authenticated customer with an approved foreign display preference, the server performs exactly one direct CBE official-rates fetch for that product-list request. The observation is held only in request memory and used for all eligible EGP products in that response; no rate cache, database table, KV/R2, Cache API, scheduled ingestion, or cross-request memory cache was added.
- The personalized response is marked `Cache-Control: private, no-store`. If the CBE fetch, freshness validation, target currency, rate selection, or arithmetic fails, the API returns the original product rows unchanged.
- A pure enrichment helper adds only optional `display_price_minor`, `display_currency`, `display_rate_date`, and `display_rate_side="sell"` fields. It preserves `price_minor` and `currency` exactly, skips non-EGP/unsafe/unsupported amounts, and rejects display amounts beyond JavaScript safe integer precision.
- The store card shows the original merchant-listed price as primary and a secondary “indicative CBE Sell-side” amount with the CBE source link and rate date. The order action still uses the original product price/currency; no converted amount is sent into checkout or any financial writer.
- Account display preference page now supports Arabic RTL and English LTR using the saved site language.

The financial isolation regression keeps the display enrichment and CBE quote modules out of commission, ledger, reserve, wallet, settlement, referral, TAHAWY, and financial conversion writers. The commerce API test asserts that the CBE fetch is confined to the product-list handler, occurs once per request, uses `private, no-store`, and introduces no writes or cache calls.

**Verification:** pending exact-head CircleCI for this wiring change. No visual browser/E2E test is claimed. CBE rate snapshots are not stored or cached.


## 2026-11-08 — Customer product-list CBE display integration

The customer storefront read path is now wired for the previously owner-approved, limited CBE display-only scope. `listProducts` first loads the original merchant-listed products, then checks the authenticated session and `customer` role, reads that customer's nullable display-currency preference, and exits unchanged for anonymous users, non-customers, NULL preference, EGP identity, or an unsupported code. For an opted-in customer with a supported foreign display currency, it sets `Cache-Control: private, no-store`, fetches the CBE Official Exchange Rates page exactly once for that server request, and enriches eligible EGP products in memory using the validated CBE Sell-side quote and CLDR-49 presentation precision. It does not persist or cache the rate observation. All original `price_minor` and `currency` fields remain unchanged; non-EGP products remain unchanged; unavailable, stale, unsupported, or invalid quotes omit only the secondary amount and retain the merchant price.

The home product cards now show the merchant-listed price as the primary amount and, only when the optional server result exists, a secondary approximate amount with CBE Sell-side attribution and publication date. The CBE source link points to the official CBE rates page. No checkout/order/commission/ledger/reserve/wallet/settlement/payout code was changed. The customer's preference remains a presentation setting only and is not copied into any transaction record.

Regression coverage now includes the pure enrichment helper (original-price immutability, non-EGP preservation, EGP identity/unsupported currency fallback, unsafe amount fallback, stale observation fallback) and a source-level API guard (single CBE fetch and enrichment call, customer-role gate, allowlist check, private no-store header, no database writes or Cache API). The exact-head CircleCI run for the current integration checkpoint must be recorded separately after the latest test change. No browser visual/E2E test or production deployment is claimed.

**Operational constraint:** direct CBE retrieval occurs once per opted-in customer product-list request, with no cross-request cache. Do not add shared cache, persistence, scheduled ingestion, rate tables, or aggregator provider without a separate owner decision. The display amount is informational only and must never flow into order placement or financial calculations.


## 2026-11-08 — CLDR-49 secondary-price formatter and order isolation

A storefront formatting audit found that the existing merchant-price formatter intentionally suppresses foreign-currency values because foreign currencies are not activated for commerce. That formatter remains unchanged. A separate `formatCbeIndicativeDisplayPrice` now formats only the optional secondary CBE amount, deriving fixed fraction digits from the pinned CLDR-49 CBE display precision map (e.g. USD 2, JPY 0, KWD 3). Unsupported currencies, unsafe/negative values, or formatting errors return no secondary amount. This keeps display formatting distinct from the merchant-listed price and financial currency registry.

The enrichment path now rejects zero-value source prices and the API skips the CBE request unless at least one product has a positive, safe-integer EGP amount. The storefront regression verifies that the original merchant price remains primary and that the modal/commission preview/order payload continue to use the original product ID and merchant price fields; display-only amount/currency fields are not sent to `placeOrder`. The dedicated formatter has USD/JPY/KWD precision tests and remains excluded from financial writers.

**Exact-head CircleCI:** `ci/circleci: verify` passed on `ceaa758863718d28a02fbe8db0dda4cd9d3e1745`: https://app.circleci.com/workflow/44a6ffe6-c028-4d53-b46c-006540c7fb84/job/80fe294c-6e94-40f0-9c53-103b58da7dda. No browser visual/E2E run or deployment is claimed.


**Formatting precision hardening:** The secondary CBE formatter now keeps the amount in BigInt major/minor units and uses `Intl.NumberFormat.formatToParts` only for locale grouping, currency placement, decimal separator, and localized fractional digits. This avoids converting a large safe minor-unit integer to a floating-point major amount and accidentally losing the last minor units. A maximum-safe-integer regression verifies the exact USD `.91` fractional tail; the formatter tests also cover USD 2 digits, JPY 0 digits, and KWD 3 digits. Exact-head CircleCI passed on `f9ca80ac6fb1ca16701c695e0b93d2d5b7fabecd`: https://app.circleci.com/workflow/60e1b0be-9396-4daa-88ad-2856e1c653fc/job/5e01a815-3f94-4e42-a28e-34e0727c2084.
