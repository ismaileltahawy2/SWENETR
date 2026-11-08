# FX Display-Only Implementation Tracker

> **Controlling status (2026-11-07; supersedes earlier historical proposals below):** the generic conversion writer rejects both `reporting` and `comparison` purposes before database access; migration 0158 blocks direct SQL inserts for both purposes. Historical rows remain read-only. Do not reuse that writer/table for display quotes. No display preference, provider, quote cache, or converted price is active. Display currency must be explicitly selected by the customer. Quote eligibility is limited by default to a direct provider-published pair with documented rights for that exact pair and intended commercial display. No blended provider output, inverse quote, EUR/USD pivot, or derived cross-rate is enabled by default. If no fresh, attributed, rights-cleared direct pair exists, show the original merchant price only. Foreign-currency product/order support is a separate gated capability; existing EGP-only guards remain active. Earlier statements in this tracker that comparison writes remain available, or that pivots/cross-rates may be used, describe historical states/proposals and are not current implementation instructions.


**Date:** 2026-11-06  
**Owner policy:** See [FX-DISPLAY-ONLY-OWNER-DECISION.md](./FX-DISPLAY-ONLY-OWNER-DECISION.md).  
**Status:** Financial reporting FX endpoint disabled; customer-facing display FX not implemented.

## Initial caller audit

- The application API previously defined one merchant-only server action, `createOrderReportingConversion`, in `src/lib/api/commerce.functions.ts`.
- That action called `resolveFulfilledOrderReportingConversion`, which read an immutable exchange-rate snapshot, calculated a target amount using runtime currency precision, and persisted a `purpose='reporting'` row through the currency-conversion writer.
- No references to `createOrderReportingConversion` or reporting-conversion state were found in the inspected `src/routes/index.tsx`, `src/routes/dashboard.tsx`, or `src/routes/developer.tsx`. This is a bounded inspection, not proof that no other consumer exists elsewhere in the repository or in an external integration.
- The writer also supports `comparison`; that purpose is not conflated with the merchant fulfilled-order reporting action.

## Implemented under the owner decision

- The legacy `createOrderReportingConversion` server action is retained as a compatibility endpoint but now fails closed with a clear Arabic message. It no longer authenticates/loads an order, reads an FX snapshot, calls the reporting conversion service, or writes a conversion.
- Removed the reporting conversion service imports from the application API.
- Replaced the former tests that expected reporting writes with regression assertions that the endpoint rejects without an order lookup or financial conversion write.
- Code commit: `112a3700d953ad8637eab868bf5b2f458d8ae98b`.
- Exact-head CircleCI success for the test-bearing follow-up commit `7a67b64561f20409287b916cb18cb77652e0aa47`: https://app.circleci.com/workflow/e6be3455-3f7f-4704-9261-35115df8ac75/job/90f993d8-f79a-4e29-98f0-3d3e32085575.
- The internal `fulfilled-order-reporting-conversion.ts` helper remains only as a fail-closed compatibility boundary and throws before database access. The generic writer rejects all reporting-purpose requests before database access; its separate comparison-purpose capability remains but is not approved for customer display FX. Historical conversion rows are not deleted or rewritten.

## Remaining work

1. Complete a repository-wide reference search for the legacy action/service and check for external integrations before deleting the fail-closed compatibility helper or changing generic comparison-writer/schema support.
2. Design a separate display-only quote model/read path. It must not write to `currency_conversions`, change product/order/commission snapshots, or call settlement/commission writers. A design contract is now recorded in `FOREIGN-CURRENCY-PRODUCT-DISPLAY-ARCHITECTURE.md`; implementation remains blocked.
3. Specify account display-currency preference, allowed currency coverage, source licensing, observation timestamp, maximum age, stale/missing fallback and presentation rounding.
4. Complete legal/source clearance for the CBE and any selected Frankfurter provider series. Frankfurter's free commercial-use statement does not override underlying provider terms.

## Verification boundary

No schema, financial data, historical conversion, order, commission, reserve, settlement, payout, provider credential, rate ingestion or deployment was changed. No customer-facing FX display feature or product-price conversion has been implemented. No local Bun run is claimed; verification is the exact-head CircleCI result above.


## Multi-currency commerce dependency discovered — 2026-11-06

- The current `createProduct` API hardcodes newly created product currency to EGP and converts the entered price using two decimal digits.
- The current `placeOrder` API rejects a product when its currency is not EGP.
- Therefore, the repository does not yet support end-to-end foreign-currency product listing and ordering in the inspected core API. A display-only FX quote by itself cannot make foreign-currency products sellable.
- Before implementing foreign-currency product display end to end, the multi-currency commerce contract must explicitly settle product price currency, transaction/deal currency, customer checkout amount, immutable order currency snapshot, commission basis and payout currency, and the authoritative precision source. Do not silently reinterpret the existing EGP-only guards or the earlier local-place-of-sale currency policy.
- This is an identified architecture dependency, not an implementation authorization. No product/order currency guards or schemas were changed.


## 2026-11-06 — currency concepts and storefront audit

The owner-approved architecture is now captured in `docs/FOREIGN-CURRENCY-PRODUCT-DISPLAY-ARCHITECTURE.md`. It separates product/deal currency, customer display currency, and precision context. It preserves the existing place-of-sale transaction-currency rule while making the customer's selected/home currency a display-only target.

Additional source findings:

- `migrations/0002_commerce_core.sql` stores product `price_minor/currency` and order `unit_price_minor/total_minor/currency`; it does not store a precision-registry release.
- `migrations/0050_commerce_currency_code_shape.sql` validates uppercase three-letter shape only, not ISO assignment or precision authority.
- `src/routes/index.tsx` currently formats EGP using two digits and deliberately renders non-EGP minor units as raw values with an “unknown precision” warning. No customer display-currency preference or FX quote path was found in the inspected storefront.
- The order modal/commission preview currently supports EGP only. The server rejects non-EGP orders before stock reservation.
- Product creation hardcodes EGP and two digits. The order snapshot copies the product currency unchanged, which is a useful same-deal-currency invariant to preserve when expanding the supported registry.

**Architecture dependency:** the product/deal currency remains the legally applicable local currency of the place where the deal is concluded under the pre-existing policy. The customer's home/display currency can differ and must never be silently substituted as the deal currency. If the owner intends foreign-listed currency itself to become the transaction basis, that changes the earlier policy and requires a separate explicit decision.

No product/order currency guard, schema, FX source, rate ingestion, display UI, financial record, or historical snapshot was changed by this audit. The architecture document is design-only; provider licensing and the authoritative currency registry remain open gates.


## Database-level EGP-only commission guard — 2026-11-06

A deeper schema review confirmed that the non-EGP restriction is not only in the API. Migration `0153_buyer_paid_commission_order_snapshot.sql` requires EGP in both the new-order buyer-paid commission snapshot insert guard and the fulfillment guard. Migration `0154_commission_allocation_order_snapshot_guard.sql` separately enforces currency equality between order and allocation.

Any future non-EGP enablement therefore needs a new forward-only migration replacing the EGP-only predicate with approved currency-registry/precision validation, while retaining all current 2.5% buyer-paid commission checks, immutable snapshots and order/allocation currency equality. Do not modify 0153 in place, disable triggers, or bypass the database guard. This migration is not implemented or authorized for activation yet.


## Commission currency propagation review — 2026-11-06

Positive findings: the buyer-paid commission helper and gross-rate calculator operate on integer minor units without FX; fulfillment propagates `order.currency` into the commission allocation and child ledgers; inspected schema guards enforce currency equality across allocation, referral/Association rewards and TAHAWY component accruals. This supports the required “same deal currency end to end” design.

Limitations: currency-generic arithmetic is not equivalent to approved multi-currency support. The API still blocks non-EGP, migration 0153 still requires EGP in both insert and fulfillment guards, and source records lack approved precision-registry release provenance. Do not remove those guards until the registry and forward-only migration are ready and covered by populated-database tests.


### Merchant form and customer preference UI gaps

- The merchant dashboard product form contains a price input but no currency selector; the API hardcodes EGP.
- The storefront language/locale setting is not a currency preference. No customer display-currency preference field or selector was found in the inspected user schema/API.
- Both controls/data contracts are required before full foreign-currency product listing and customer-local indicative display can be delivered.


## 2026-11-06 — Exact API/database currency-gate trace

A focused read of the active branch source confirms the current multi-currency boundary at the actual write points:

- `createProduct` validates the entered major-unit price with `majorToMinorUnits(price, 2)` and inserts the literal currency `EGP`. The API has no currency input and does not resolve a registry release.
- `placeOrder` first reconciles an existing idempotency key, then loads the product and validates its ownership, stockout journey, and price. For a new order it rejects `product.currency !== "EGP"` before calculating the order/commission amounts and before the D1 batch that decrements stock and inserts the order. This is a safe fail-closed application boundary; do not move or remove it independently of the database migration.
- The order insert copies the product currency into `orders.currency`; the stock decrement predicate also matches the exact product price and currency. Preserve both checks when a registry-backed path is eventually introduced.
- Migration `0153_buyer_paid_commission_order_snapshot.sql` independently requires `NEW.currency = 'EGP'` for both a new snapshot-required order and fulfillment. It also enforces the 250bp buyer-paid snapshot, gross basis, buyer payable total and seller-net invariants.
- Migration `0154_commission_allocation_order_snapshot_guard.sql` does not itself require EGP. It requires allocation currency to equal the immutable order currency and binds gross, commission, rate, payer and split versions to the order snapshot. That equality guard must remain in force for every supported currency.
- Neither the inspected product/order schema nor the 0153/0154 snapshot contract carries a currency-registry release ID or source-time minor-digit provenance. The three-letter currency shape constraint in migration 0050 is not a substitute.

### Required forward-only implementation contract (not yet authorized)

1. Keep EGP creation and ordering behavior unchanged until a reviewed registry release and its permitted internal-use basis are approved.
2. Add registry-backed product-price resolution and immutable product precision provenance; never accept a caller-supplied currency/digit pair as authoritative.
3. Snapshot the exact currency, minor digits and registry release into the order at creation. Idempotent replay must return that stored snapshot and must not consult a later active registry.
4. Add a new forward migration that replaces only the EGP-specific predicates in the 0153 insert/fulfillment guards with a lookup against the approved immutable registry release. Preserve every other 0153 invariant and all 0154 order/allocation equality checks. Do not edit 0153 in place or disable existing triggers.
5. Test registry allow/deny and 0/2/3/4-digit arithmetic, unsupported and non-transaction codes, product/order currency mismatch, stale registry version, retry after registry rotation, immutable historical orders, allocation currency equality, and commission conservation. Include a populated pre-change database and prove legacy rows remain byte/value-identical.
6. Keep customer display FX in a separate read model. It must not write `currency_conversions`, alter checkout amounts, or feed commission/ledger arithmetic.

**Disposition:** source-level EGP gates are confirmed and mapped; no safe currency-expansion code change is justified yet because registry source/licensing and the final transaction-currency contract remain unresolved. No code, schema, product, order, commission, historical, provider, or deployment state was changed by this audit.
## 2026-11-06 — Reporting FX retirement and display-path separation

The previously requested audit/retirement of the financial reporting conversion path is complete:

- `src/lib/commerce/fulfilled-order-reporting-conversion.ts` now throws immediately and makes no database access.
- `src/lib/commerce/currency-conversion-writer.ts` rejects all new `purpose="reporting"` requests before any read or write, including EGP-target requests.
- Tests prove both rejections occur without calling the database adapter.
- Existing historical conversion rows remain immutable and are not deleted or rewritten.

Verified code commit: `370a0294292eb9cfd11aafd6a5c040f60a161d14` — CircleCI success. The current documentation head `56e920aca0b79228bb1e8224eda83e48344bcc7a` also has `ci/circleci: verify` success.

**Important boundary:** `purpose="comparison"` remains a generic conversion-writer purpose and still persists into `currency_conversions`. No production product-display caller has been identified or approved. Do not use this writer for indicative product prices. The future display path must retrieve a provider quote into a separate display-only model/cache, keep source/base/quote pair/rate/effective and fetched timestamps/freshness evidence, and must have no write path to orders, `currency_conversions`, commissions, reserves, wallets, financial reports, settlement or payout.

Remaining gates are unchanged: legal clearance and source selection, immutable financial precision registry and non-EGP product/order design, explicit customer display-currency preference, rate freshness/rounding policy, and tests proving quote refresh has no financial side effects.


## Current controlling status — 2026-11-07

This section supersedes the earlier statement that the generic comparison writer remains available.

- Application `persistCurrencyConversion` rejects both `reporting` and `comparison` before database access.
- Migration 0158 rejects direct SQL inserts for both purposes on the current schema. Existing historical conversion rows remain immutable and readable.
- The current writer tests assert reporting/comparison rejection before database access and preserve read-only lookup coverage for historical rows. SQL migration tests separately prove 0158 blocks direct inserts while preserving existing immutable records.
- The storefront and merchant workspace now share a fail-closed price formatter: EGP uses the existing two-digit convention; unapproved non-EGP amounts are not rendered as raw minor-unit integers. Invalid currency identifiers and unsafe amounts fail closed.
- This formatter does not implement FX display. No customer display-currency preference, approved FX provider, quote cache/read model, or live indicative equivalent exists yet.
- No reporting/comparison financial FX is permitted. Any future product-display quote must be isolated from all financial conversion and ledger tables.
- Foreign-currency product creation and ordering remain disabled by existing application and database EGP gates. The display-only FX feature cannot by itself make such products transact.


## 2026-11-07 — Follow-up enforcement and formatter contract

- Migration 0159 blocks FX evidence on every new TAHAWY aggregation claim. Migration 0160 independently requires EGP and exactly two minor digits on every new claim at the SQL boundary, matching the current application writer.
- Both TAHAWY guards apply only to new claims. Historical foreign-currency claims are not rewritten, and exact compensating reversals remain possible; populated-schema and full-book tests cover these cases.
- The legacy conversion writer no longer contains unreachable precision-resolution or insert code. Its write export is permanently fail-closed; historical conversion lookup remains read-only. The legacy conversion idempotency and TAHAWY FX arithmetic modules are deprecated/non-production.
- Product creation remains EGP/two-digit only. Order placement rejects non-EGP before price/commission calculation and before stock reservation; source-contract tests cover both boundaries.
- The current shared formatter intentionally suppresses all foreign-currency minor-unit values. Before original foreign-currency display is enabled, it must accept a server-validated `(currency, minorDigits, precision_release_id)` tuple; it must not resolve precision using runtime Intl. A converted equivalent is a separate optional display quote.
- When precision is approved but a quote is missing/stale/unsupported, show the original merchant price only. Do not hide a precision-approved original price merely because the optional converted equivalent is unavailable.
- No precision registry, source release, activation, customer display-currency preference, FX provider, ingestion, quote cache/read model, foreign-currency order, settlement FX, or payout is active.

Exact-head implementation and documentation checkpoint `3f5de10a5b2cdf9f3503113b0261f2555445f31a` passed CircleCI: https://app.circleci.com/workflow/56679f70-a66c-4846-85f7-dcc39c8796a8/job/9233df23-c12b-4915-a848-2b47b55f82c3. Later execution-register/master-plan documentation commits have their own status checks; no deployment or financial mutation is implied.


## 2026-11-07 — Display-precision source candidate update

Unicode CLDR 49 is now recorded as a zero-cost, Unicode License V3 candidate for *presentation formatting metadata only*. Its supplemental currency fraction data defines normal and cash formatting digits/rounding, but UTS #35 explicitly allows normal display digits to deviate from ISO 4217 minor units. Therefore:

- CLDR may be evaluated for display-only formatting after release pinning, hash/provenance capture, third-party-rights review, and retention of the Unicode License V3 notice.
- CLDR must not independently authorize order or accounting precision, commission arithmetic, settlement, payout, or precision_release_id activation.
- SIX remains the ISO 4217 Maintenance Agency; written rights/authority clarification remains required for the canonical financial precision registry and full ISO/SIX code-list integration.
- No CLDR data is copied or active. No foreign-currency product/order or converted display price is enabled.

Detailed source evidence is recorded in docs/P0-A-FX-SOURCE-SELECTION-AND-EVALUATION.md.


## 2026-11-07 — Provider and CLDR provenance follow-up

- The CLDR presentation-metadata candidate is pinned to official CLDR 49, tag release-49, signed commit 96e54b2. Its release archive SHA-512 manifest must be verified before any import; no checksum or import is claimed.
- Frankfurter v2 is the preferred zero-cost *technical candidate* for general indicative daily product-price display: documented broad currency coverage, EGP support, keyless access, and stated commercial use of blended output. It is not production/legal approved; exact provider terms still apply.
- Frankfurter's CBE-specific route is a candidate for official EGP reference rates, but CBE reuse rights remain unresolved. The CBE terms endpoint rejected automated retrieval; no permission is inferred.
- A standalone provider assessment is recorded in docs/P0-A-FX-QUOTE-PROVIDER-EVALUATION.md. No provider, ingestion, cache, customer preference, converted display, or financial behavior is active.


### Provider-method refinement — rights-first selection

Prefer provider-specific official rates over an opaque blend where coverage permits:
- ECB provider-specific route: candidate for pairs covered by ECB on the same observation date; ECB public ESCB statistics may be reused commercially with attribution and without modification, subject to its disclaimers and third-party-data exclusions.
- CBE provider-specific route: preferred candidate for EGP pairs, but remains blocked until CBE reuse rights are clarified.
- Frankfurter blended route: secondary fallback candidate only after checking the underlying provider constituents/terms for the exact pair; its own commercial-use statement does not override source-provider rights.
- Cross-rates require coherent same-date observations under one documented method; otherwise show original price only.

This is source-selection refinement only. No quote path/provider/cache is active. Detailed evidence: docs/P0-A-FX-QUOTE-PROVIDER-EVALUATION.md.


### 2026-11-07 — Direct-pair-only default and rights correction

Current official Frankfurter terms distinguish its commercial-use statement for blended output from the fact that Frankfurter does not own underlying rates and provider terms apply where published. ECB permits reuse of public ESCB statistics with attribution and without modification, excludes third-party data without permission, and requires explicit disclosure of modifications under its site copyright terms. Therefore no blend or derived cross-rate is cleared by default.

Implementation default, once separately authorized: use only a direct provider-published pair with documented provider rights and attribution. Do not pivot silently through EUR/USD or calculate a cross-rate unless legal review clears the exact transformation and the UI labels it as derived with traceable same-date inputs. If no cleared, fresh direct pair exists, show only the merchant's original price. CBE remains blocked pending written rights clarification. No provider or quote path is active.

Detailed correction: docs/P0-A-FX-QUOTE-PROVIDER-EVALUATION.md.


## 2026-11-07 — Display-only quote contract (design artifact; not schema)

This is a logical contract for future implementation, not an approved database migration or production API.

### Inputs
- Merchant's immutable product price and currency (source of truth).
- Customer's explicitly selected display currency; never infer it from IP, country, locale, device language, or shipping address.
- A source-approved direct provider pair and a rights-cleared source/method configuration.

### Logical quote evidence
A quote object must carry: base currency, quote currency, exact decimal rate as received, source/provider identifier, direct-pair method identifier, provider endpoint/version, observation date, fetched-at timestamp, freshness deadline, attribution text/URL, and source-response digest where retention is permitted. Do not coerce a decimal rate through binary floating-point for monetary formatting. This object is presentation evidence only and is not an order-price snapshot or ledger entry.

### Output
The display layer may derive a clearly labelled approximate equivalent from the original product amount and a fresh approved quote, using display-only rounding metadata. It must retain and show the merchant's original amount/currency as primary. It must not mutate product data, order snapshots, checkout amount, order currency, commission base, inventory, reserve, wallet, report, settlement, payout, or historical records.

### Failure behavior
No explicit display-currency preference, unsupported pair, unapproved source, missing observation date, stale quote, invalid/non-positive rate, provider error, or rights/attribution configuration gap means: omit the converted equivalent and render the original price normally. FX failure must never block browsing, adding to cart, or completing a valid original-currency transaction.

### Isolation and acceptance criteria
1. Quote retrieval is read-only and isolated from commerce write paths.
2. No write to existing conversion, reporting, comparison, TAHAWY, or financial FX ledgers is allowed.
3. No cross-rate or silent pivot is allowed by default; direct provider pair only.
4. A display refresh cannot change an existing order's currency or price snapshot.
5. Display rounding cannot flow back into arithmetic or persisted merchant prices.
6. Every rendered equivalent exposes its source/method and observation date; stale/missing quotes fall back to original price.
7. Tests must prove the above at formatter, storefront read model, product/order API, and database boundary before any activation.

### Activation gates
Legal source-rights clearance, explicit owner approval, display-currency preference UX, immutable source/provenance policy, freshness and cache-retention policy, precision-source classification, populated-database migration review if any persistence is proposed, and passing exact-head CI. Until those gates close, this contract remains design-only.

## 2026-11-07 — Owner-preference and product-support dependency clarification

The controlling architecture clarification is recorded in `docs/FOREIGN-CURRENCY-PRODUCT-DISPLAY-ARCHITECTURE.md` section 14.

- Display currency requires an explicit customer selection in SWENETR. Do not infer or auto-select it from country, IP, address, locale, browser/device language, or UI language. Without an explicit preference, show the canonical original price only.
- Default quote eligibility is one direct provider-published pair with documented rights for the exact pair and intended commercial display. No default inverse, EUR/USD pivot, cross-rate, or blended multi-provider quote. Those methods require separate rights/method review and explicit owner authorization.
- A foreign-currency product/deal capability and its immutable precision/transaction support are separate prerequisites from the optional indicative display equivalent. The display quote must not bypass the existing EGP-only product/order/commission application and SQL guards.
- Once an original foreign price is independently precision-approved and supported, a missing/stale quote removes only the secondary equivalent; it must not hide the original amount. Until precision is approved, retain the existing fail-closed formatter.
- This is documentation-only. No preference field, UI, schema, provider, quote cache, FX ingestion, currency activation, financial behavior, or deployment was changed.


## 2026-11-08 — Owner-approved four-calendar-day freshness policy implemented

The owner approved a maximum CBE publication age of four calendar days, with no weekend or public-holiday extension. The implementation now enforces this as a fixed, non-overridable policy constant:

- `CBE_OFFICIAL_RATE_MAX_AGE_DAYS = 4` in `cbe-official-rates-freshness.ts`.
- The provider no longer accepts caller-supplied freshness thresholds. Its output records the fixed four-day policy.
- Age uses Egypt-local calendar dates. Exactly four days old is accepted; five days old, future dates, and invalid dates are rejected. Friday/Saturday and public holidays do not add grace days.
- Tests cover the exact four-day boundary and fifth-day rejection in both the pure freshness helper and provider integration.
- Stale/missing/invalid quotes must continue to fall back to the merchant's original price only.

This closes the freshness-policy decision and its code enforcement only. It does not activate CBE ingestion, a quote cache/read model, customer display-currency preference, converted storefront prices, or any financial conversion. Existing EGP-only product/order and all commission/ledger/settlement boundaries remain unchanged.


## 2026-11-08 — EGP-to-foreign display arithmetic primitive

A pure helper now calculates an indicative EGP→foreign display amount from a direct CBE Sell quote using integer-only arithmetic. It preserves CBE's quote-unit convention, including JPY per 100, and applies half-up rounding only at the final target display precision. It is intentionally EGP-source-only while product creation and ordering remain EGP-only.

The helper is not wired to a provider fetch, quote cache, account preference, API route or storefront. Target display digits are an input contract, not a precision authorization. CLDR 49 is a pinned presentation candidate under audit, not yet imported or activated. No financial conversion or ledger path is used.


## 2026-11-08 — Direct CBE EGP display-quote resolver

Added `src/lib/commerce/cbe-egp-display-quote.ts` as a pure resolver from a validated CBE observation to a direct EGP→foreign indicative quote. It accepts only the official CBE source/series, exact source URL, valid digest and retrieval timestamp, current four-day freshness, and an exact currency row. It selects the CBE Sell side, preserves the published quote units, and returns source/publication/retrieval provenance. It returns no quote for EGP identity or unsupported direct pairs and rejects stale or malformed/tampered evidence.

The resolver does not fetch, cache, persist, format, or serve quotes; it does not construct inverse/cross rates or touch financial data. It is not connected to an account preference, API endpoint, or storefront.

## 2026-11-08 — Owner-approved CLDR 49 presentation precision boundary implemented

The owner approved a strict separation: SIX/ISO 4217 remains the financial/accounting precision authority; CLDR 49 is used only for localized indicative display formatting. Customer-facing display-quote eligibility remains limited to the exact 18 currencies published directly by the CBE parser. No inverse/cross rates or additional currencies are enabled.

Implemented on this branch:

- Added `cbe-display-precision.ts` with the CLDR 49 normal `_digits` values for exactly the 18 CBE-supported currencies, pinned to JSON blob `3f66e0733c578ddea370fdcd2829263f31b40dfc`.
- Added `resolveCbeDisplayPrecision`, which returns a presentation-only precision tuple and fails closed for EGP identity, malformed codes and all currencies outside the CBE 18-code allowlist.
- Added `calculateCbeEgpToForeignDisplayAmount`, which resolves the precision internally; callers cannot supply or override target digits. It delegates to the existing integer-only, CBE Sell-side display arithmetic and preserves quote denomination, including JPY per 100.
- Added focused tests for all 18 precision values, exact allowlist coverage, pinned provenance, unsupported-code rejection, USD/JPY arithmetic and no caller-supplied precision.

This is a pure isolated primitive only. It is not connected to account preference, API, cache, product storefront, checkout, product/order currency support, or any financial writer. SIX-derived financial precision, EGP-only transaction guards, commissions, ledgers, reserves, wallets, settlement and payout behavior are unchanged. No source data was imported as a full registry and no schema was changed.

**Verification pending:** exact-head CircleCI and type/lint checks must pass before this implementation is marked verified.

### Validated quote-to-display result composition — 2026-11-08

Added `buildCbeEgpIndicativeDisplayResult` as a pure composition boundary. It first validates the observation and builds the attributed direct CBE quote, then resolves the pinned CLDR 49 precision tuple for the same currency, selects the matching rate row from that validated observation, and calculates the indicative amount through the CLDR-bound integer arithmetic helper. It returns the amount, quote provenance and precision provenance together, or no result for EGP identity/unsupported direct pairs. Stale or tampered observations fail closed.

Focused tests cover USD and JPY composition, JPY per-100 denomination, unsupported targets and stale observations. This remains an isolated library primitive: no fetch, persistence, account preference, API, storefront, checkout, foreign-currency order support or financial writer is connected. Exact-head CircleCI verification is pending.


**Verification completed:** CircleCI `ci/circleci: verify` passed on exact final implementation/documentation head `f1a05a7e6766fac560f4fe9844a651af8a2ac0cd`. Run: https://app.circleci.com/workflow/472fddc1-5286-4b0d-9cf5-17b6ce76a144/job/0dde59d6-a703-402f-ad33-18bc7cb2a540. This confirms the repository's configured verification workflow on that exact commit; it is not a production deployment or customer-facing feature activation.

## 2026-11-08 — Customer display-currency preference persistence and account UI

Implemented the first account-integrated layer without enabling live FX display:

- Added forward-only migration `0181_customer_display_currency_preference.sql` after the current migration head (`0180`). It adds nullable `users.customer_display_currency`; NULL means no explicit preference and therefore original merchant price only.
- Database triggers enforce that only `customer` accounts may store a preference and that the value is exactly EGP or one of the 18 direct CBE display currencies. Non-customer accounts cannot set it; changing a customer to another role while a preference remains set is rejected.
- Added the shared strict allowlist module `customer-display-currency.ts` and unit tests for exact uppercase values, malformed/unsupported values and NULL behavior.
- Added authenticated, no-store GET/POST server functions `getMyDisplayCurrencyPreference` and `setMyDisplayCurrencyPreference`. Writes are restricted to the signed-in customer identity; the client cannot specify another user ID.
- Added `/account` customer settings UI and routed successful customer login/registration to it. It clearly states the preference is display-only and no converted amount is shown until source-use rights and the runtime quote path are separately approved.
- Added SQLite migration tests for valid values, unsupported currencies, non-customer writes and role-change protection.

**Important non-activation:** this stores a preference only. It does not call the CBE provider, create/cache a quote, render a converted price, change product/order currency, or write any financial record. SIX accounting precision and all EGP-only commerce, commission, ledger, reserve, wallet, settlement and payout guards remain untouched.

**Verification pending:** exact-head CircleCI, build/typecheck and the full migration suite must pass before this layer is marked verified.


**Verification completed:** CircleCI `ci/circleci: verify` passed on exact implementation head `f47415c45bc10a0fde230fd897632b1cdca700eb` (`https://app.circleci.com/workflow/b06433bc-9b19-407a-918c-b019e6d5af35/job/92748ea3-6eeb-41b5-b08f-9726e6b58438`). The configured job includes lint, TypeScript typecheck, full Bun test suite, local D1 migration smoke test, Cloudflare Worker build, generated server-function transport verification, currency-precision runtime check, HTTP/RPC security check and production bundle build. The customer preference migration tests and new server-function transport IDs were included in this run. This is repository verification only; no production deployment or live FX display activation occurred.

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


The customer account display-currency settings page now follows the site's persisted language preference (`swenetr-language`) and renders Arabic RTL or English LTR copy, including currency names, labels, explanatory text, save feedback, and navigation. Non-Arabic selections use the site's existing English fallback. This closes the earlier Arabic-only page gap without changing the stored preference/API contract or enabling converted prices.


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
