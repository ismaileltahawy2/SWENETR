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


## 8. Additional active-branch source audit — 2026-11-06

Read-only source inspection on `fix/commission-reserve-terminal-states` confirmed these exact current boundaries:

- `src/lib/api/commerce.functions.ts`: product insert hardcodes `currency='EGP'` and calls `majorToMinorUnits(data.price, 2)`; order placement rejects `product.currency !== "EGP"` before stock reservation; TAHAWY aggregation-choice creation separately rejects non-EGP and sets `sourceMinorDigits = 2`.
- `src/routes/index.tsx`: the storefront `money()` formatter divides EGP minor units by 100 and uses two fraction digits. Non-EGP values are deliberately shown as raw minor units with an unknown-precision warning. The buyer commission preview is EGP-only.
- `src/routes/dashboard.tsx`: merchant price formatting also divides EGP minor units by 100; non-EGP values remain raw and explicitly marked as precision-unknown. Historical order display only formats the new commission snapshot path when the order currency is EGP.
- `migrations/0153_buyer_paid_commission_order_snapshot.sql`: both the insert and fulfillment guards require EGP in addition to the immutable 250bp buyer-paid snapshot invariants.
- `migrations/0154_commission_allocation_order_snapshot_guard.sql`: requires allocation currency to equal the order currency in both the allocation/order consistency and fulfillment allocation checks. It does not hardcode EGP; preserve this invariant.
- `migrations/0050_commerce_currency_code_shape.sql`: enforces uppercase three-letter shape only. Its historical comment says support/precision remain the responsibility of a “runtime currency registry”; the current source audit shows the live helper is runtime `Intl`, not a pinned project-owned registry. Treat the comment as historical intent, not proof that an authoritative registry exists.

### Classification

- **Transaction/accounting gates:** product creation, order placement, TAHAWY aggregation-choice creation, migration 0153, and migration 0154.
- **Presentation-only gates:** storefront and merchant-dashboard formatting. Their EGP-only formatting does not imply an approved FX display quote path.
- **Shape-only database validation:** migration 0050. It is not a supported-currency or precision authority.

This confirms that the next safe code change is still not removal of an EGP check. The required registry/licensing and immutable source-snapshot contract must be completed first; the customer display quote is a separate, read-only presentation workstream.


## 9. Currency-related migration lineage review — 2026-11-06

A targeted read of the foundational and currency-specific migrations adds important historical context:

- `0002_commerce_core.sql` gives products and orders an EGP default. A SQL default is not, by itself, an allow-list; the active application and later guards impose the current EGP-only behavior.
- `0018_currency_conversion_snapshots.sql` originally describes immutable FX snapshots for cross-currency reporting and settlement. That comment records the historical design intent, not the current owner-approved scope. Reporting FX is now out of scope; settlement FX remains prohibited by the existing fail-closed controls.
- `0018` stores source/target currency and minor digits on conversion rows, and makes snapshots/conversions immutable. It does not provide an authoritative currency-to-minor-digit registry or prove that the supplied digits are correct.
- `0019_gold_reference_fx_fallback.sql` stores a currency and minor-digit value with each gold price snapshot and binds conversion rows to their source/target snapshots. This is immutable evidence for the legacy gold-reference path, not a replacement for a transaction precision registry or approval to use gold FX in customer display.
- `0021` validates snapshot timestamps and same-currency identity rates; `0022` protects conversion idempotency identity; `0023` restricts conversion rule versions. These are conversion integrity controls, not currency eligibility/precision authority.
- `0050` validates only three-letter uppercase currency-code shape on products, orders, and commission allocations. Its own comment anticipates a runtime currency registry, but no pinned, owner-approved registry release has been identified.
- `0073` protects canonical conversion reference identity. `0074` binds legacy TAHAWY aggregation FX evidence to its source currency and rate snapshot. Neither creates a supported FX display quote path.
- `0153` independently contains two EGP predicates: one in the order insert guard and one in the fulfillment guard. `0154` remains currency-generic and requires the allocation currency to match the order currency.

### Required interpretation

The database contains historical FX and gold-reference infrastructure whose comments mention reporting, settlement, and aggregation. The owner's current boundary supersedes those historical comments for new product work: no new FX conversion is to be used for commissions, financial reporting, reserves, wallets, settlement, or payout. Do not delete historical tables or rewrite prior rows. Keep legacy write paths fail-closed where already required; display-only FX, if later approved, must use a separate read-only quote model.

**Scope note:** this was a targeted review of foundational and currency-specific migrations, not yet a line-by-line review of all 147 migration files. No claim is made that every migration has been exhaustively inspected.


## 10. Close the remaining financial-reporting FX writer — 2026-11-06

A deeper application-path audit found a gap between the disabled legacy server endpoint and its lower-level writer:

- `src/lib/api/commerce.functions.ts` already returns a fail-closed response from the legacy `createOrderReportingConversion` endpoint.
- However, `persistCurrencyConversion` in `src/lib/commerce/currency-conversion-writer.ts` still allowed new `purpose="reporting"` writes when the target currency was EGP. The earlier temporary guard blocked only non-EGP targets.
- `resolveFulfilledOrderReportingConversion` could therefore still create a new EGP reporting conversion if called directly, despite the owner-approved display-only FX policy.

### Corrective change

- The writer now rejects every new/replayed `purpose="reporting"` write before any database lookup, regardless of target currency.
- `purpose="comparison"` remains a separate technical purpose and is not financial reporting, commission, settlement, or payout. A production product-display caller has not been identified or approved; see section 11.
- Historical records remain immutable and can still be inspected through the dedicated read-only lookup. No historical row is deleted, rewritten, or reclassified.
- Regression coverage changes the writer's normal create/retry/concurrency tests to the comparison purpose and adds/updates explicit reporting rejection coverage, including a service-level attempt to create a new EGP-target reporting conversion that must leave the table unchanged.
- The legacy server endpoint remains fail-closed.

### Verification state

Code changes were committed in:
- `72ed7cdb6b949e70b6252905e0a3875b5952ee0c` — writer guard.
- `889d9a5756203424d58a6ed06eb96b6aae2fa6dc` — first regression-test adjustment; its CircleCI check reported failure, so it is not treated as verified.
- `d8319f95e79ff2b57da35148b7b1fe493944413c` — corrected the non-EGP legacy-service expectation after reviewing the test path. CircleCI result is pending/not yet returned at the time of this note.

No local Bun execution is claimed. No product/order currency, commission calculation, reporting data, historical row, settlement, payout, or deployment was changed.


## 11. Retire the reporting orchestration and define the precision-registry gate — 2026-11-06

### Reporting orchestration shutdown

A follow-up source audit found that the lower-level writer guard alone was not sufficient: the orchestration service performed a historical-row lookup and could return a prior reporting conversion as a successful `reused` result before it reached the writer.

The service `src/lib/commerce/fulfilled-order-reporting-conversion.ts` is now retired at its entry point. It rejects both historical replay and new conversion requests before touching the database. Its tests use a database double that throws on any `prepare()` call, proving the service cannot read or write conversion history. The server compatibility endpoint remains fail-closed.

The only remaining supported use of `persistCurrencyConversion` at the type/API level is `purpose="comparison"`. A repository-scoped source audit of the commerce modules, API functions, storefront, dashboard, and other application source paths did not identify an active production caller of this writer or an implemented foreign-currency product quote UI. The comparison-purpose writer is therefore not to be treated as an already implemented product-display feature or as an approved quote provider. It remains isolated until a separate read-only product-display quote design is approved.

### Currency precision registry — minimum future contract (design only)

The current `getCurrencyMinorDigits` helper reads runtime ICU/Intl data and accepts only 0–4 digits. This is a fail-closed runtime fallback, not a pinned, reproducible, project-owned financial registry. Do not use it as the authority for enabling non-EGP commerce.

Any future registry implementation must provide all of the following before non-EGP product/order support is enabled:

1. **Currency identity and eligibility:** canonical three-letter code, ISO assignment/status, and a separate SWENETR commerce-eligibility state. A syntactically valid code or an ISO-listed code does not automatically become transaction-eligible.
2. **Authoritative precision:** exact accounting minor-unit digits as an integer (storage policy currently accepts 0–4), with explicit handling for unknown, unsupported, withdrawn, test, and non-currency codes. Unknown precision must fail closed; no fallback to two digits or locale inference.
3. **Immutable release identity:** stable registry release ID, source/dataset version, source hash, acquisition timestamp, effective-from/effective-to interval, and immutable release content. A later release creates a new record; it never rewrites prior releases.
4. **Provenance and legal clearance:** named authority, source URI, acquisition method, licence/contract reference, permitted internal/commercial use, redistribution restrictions, and legal approval state. SIX/ISO adoption and licence clearance remain open; no SIX/ISO dataset may be seeded or redistributed before clearance.
5. **Activation governance:** explicit owner approval, activation timestamp, and supported-currency allow-list tied to a specific immutable release. Registry existence alone does not activate a currency.
6. **Historical evidence:** product and order snapshots must retain currency code, exact minor digits, registry release ID, and the applicable effective interval/revision evidence. Existing historical orders with no reliable registry evidence remain explicitly legacy/unknown; do not infer digits and backfill them from current Intl or a later registry release.
7. **Separation of concerns:** precision registry is not an FX rate provider. FX quote source, quote timestamp/freshness, and display conversion policy are separate. Locale and customer display currency must never alter transaction currency, checkout totals, commission currency, reserve currency, or ledger currency.
8. **Forward-only migration:** future migrations may replace the current EGP-only predicates only after registry/licence/owner gates pass. Preserve the immutable 250bp buyer-paid commission snapshot and migration 0154's currency-equality invariant. No in-place edits to historical migrations.
9. **Fail-closed lifecycle:** unknown, expired, withdrawn, unlicensed, inactive, or unsupported registry releases cannot authorize new transactions. Existing snapshots remain readable for historical audit.

### Display-only FX contract

A future foreign-product display quote must be a separate read-only presentation path. It may show the merchant's original amount and currency plus a clearly labelled indicative customer-display-currency equivalent. It must not write financial conversion rows, affect product price, checkout, order currency, commission basis, commissions, TAHAWY, reserves, financial reports, settlement, or payouts. If the quote is missing, stale, unsupported, or not legally approved, show the original merchant price only. No display quote provider or ingestion process is approved yet.

### Verification

- The reporting orchestration retirement and its database-no-access regression tests are in commit `370a0294292eb9cfd11aafd6a5c040f60a161d14`; CircleCI `ci/circleci: verify` passed.
- The latest source-comment clarification is a documentation-only code-comment change; its CI status is to be checked separately.
- No registry data, FX provider, licence, API key, product/order currency enablement, historical backfill, financial conversion row, payout, or deployment was introduced.


## 12. FX display-source assessment — 2026-11-06

This assessment is limited to an indicative product-price display quote. It does not authorize financial conversion, transaction pricing, settlement, or use of an FX feed in accounting.

### Candidate comparison

- **Frankfurter v2 — preferred technical candidate, not yet approved for production.** Its current documentation describes daily reference data from 108 central banks and official institutions, provider-specific endpoints, source/date metadata, and a public API that requires no API key. It explicitly warns that rates can be late, missing, or revised and that the blended rate is Frankfurter's own calculation rather than an official institution's rate. Provider-specific source terms remain applicable; Frankfurter cannot grant rights beyond those held by each underlying provider.
- **Frankfurter's CBE provider — preferred EGP-specific source candidate.** Frankfurter identifies the Central Bank of Egypt as an official-rate provider, with coverage from 2024 onward and 19 currencies. Its CBE provider endpoint can be queried separately from the blended feed. The linked CBE terms page could not be retrieved during this review, so commercial display/redistribution permission is not cleared.
- **ECB direct reference rates — authoritative for covered EUR pairs, but not a universal source.** The ECB publishes around 16:00 CET on working days and explicitly says its reference rates are for information only and strongly discourages transaction use. That scope is compatible with indicative display, but coverage is limited and does not replace an EGP source.
- **ExchangeRate-API free/open endpoint — not recommended for SWENETR's product display.** It updates once daily and permits commercial use, but requires attribution and its terms prohibit redistribution or embedding data in a product/service offering programmatic or automatic access to exchange-rate data. That restriction creates an avoidable legal ambiguity for a marketplace product display.

### Recommendation

Adopt **Frankfurter v2 as the preferred integration candidate**, subject to a written licence/terms review before activation. Use provider-pinned CBE rates for EGP pairs when CBE publishes the pair; do not substitute a blended quote silently when the CBE observation is absent or stale. For non-EGP pairs, prefer a specific official provider only after its source terms and coverage are checked; otherwise a blended Frankfurter rate may be considered only as an explicitly labelled indicative estimate with source date/provider provenance. If no approved, sufficiently fresh quote exists, show the merchant's original price only.

Do not treat a single provider's "official" status as a guarantee of a transaction rate, nor use this display source for commissions or settlement. Do not scrape CBE pages directly, seed snapshots, or activate an ingestion job until the CBE/Frankfurter and relevant underlying-provider terms are cleared.

### Evidence reviewed

- Frankfurter API v2 documentation and provider attribution: https://frankfurter.dev/
- Frankfurter data licence and underlying-provider terms: https://frankfurter.dev/license/
- Frankfurter Central Bank of Egypt provider profile: https://frankfurter.dev/providers/cbe/
- Frankfurter EGP currency coverage: https://frankfurter.dev/currencies/egp/
- ECB reference-rate methodology and informational-only disclaimer: https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html
- ExchangeRate-API open endpoint conditions: https://www.exchangerate-api.com/docs/free and https://www.exchangerate-api.com/terms

**Decision status:** Frankfurter v2 is the recommended candidate, not an approved production source. Underlying data rights—especially CBE terms—and owner activation remain open. No API key, provider integration, snapshot ingestion, or application code was added.


## 13. CBE source-use terms clarification — 2026-11-06

The CBE disclaimer was located in a separate search after the Frankfurter provider page linked to it:

- CBE states that, unless otherwise specified, website text, graphics, and information are copyrighted by the Central Bank of Egypt.
- It permits users to use information obtained directly from the CBE website, including printing/downloading and short personal-use extracts. When information is distributed or reproduced, the CBE must be clearly cited as the source and the information must appear accurately.
- If the information is transformed by the user (the CBE gives calculation of average rates as an example), that transformation must be stated explicitly.
- The disclaimer does not provide a clear blanket commercial redistribution licence for a third-party intermediary's API or for all forms of derived product-price display.

Accordingly, CBE remains the strongest EGP reference-data authority candidate, but this disclaimer does not close the licence gate. Before production display, obtain written confirmation or legal clearance covering commercial display of the CBE-derived indicative equivalent through SWENETR, required attribution wording, any restrictions on caching/republication, and whether use through Frankfurter's intermediary is covered. Any display must identify the CBE as the underlying source where applicable and disclose that the converted amount is an indicative calculation, not a transaction rate.

Source: https://www.cbe.org.eg/en/disclaimer (last updated 2026-03-10).


## 14. Product-display quote integration contract and current blockers — 2026-11-06

### Current implementation facts

- Product creation in `src/lib/api/commerce.functions.ts` hardcodes `EGP`; order placement rejects a non-EGP product before stock reservation.
- Migration `0153_buyer_paid_commission_order_snapshot.sql` enforces EGP for new buyer-paid 250bp ordinary orders and fulfillment. Migration `0154_commission_allocation_order_snapshot_guard.sql` separately enforces order/allocation currency equality; that invariant must remain.
- The storefront and dashboard display the merchant's recorded amount. For non-EGP values they currently show raw minor units and an explicit unknown-precision warning; they do not show a converted buyer-local equivalent.
- The current user schema and inspected product API do not expose a buyer preferred display currency or a verified country-to-currency setting. Language/locale alone is not a safe substitute for a country or currency preference.
- The FX conversion writer persists financial-purpose conversion records and is not suitable for display quotes. The reporting purpose is retired; the comparison purpose has no approved production product-display caller.

### Required separation

A future display quote must be an ephemeral/read-only presentation object, not a `currency_conversions` row. Minimum fields:

- original product amount in exact original minor units and original currency;
- source and target display currency codes;
- original amount's precision evidence (from the approved currency registry, not Intl fallback);
- quote rate as an exact rational/scaled integer representation, never binary floating-point money arithmetic;
- provider and underlying rate-source identifiers;
- provider observation date/time and retrieval timestamp;
- freshness/expiry decision and explicit indicative-only label;
- conversion algorithm/rounding version and target precision registry release;
- no order ID, commission ID, reserve ID, payout ID, or financial ledger reference.

The quote response must not be accepted as input by `placeOrder`, `createProduct`, commission allocation, reserve, TAHAWY, reporting, or settlement APIs. It must not mutate product price or user wallet state.

### Buyer display-currency preference

Do not infer display currency from UI language, IP geolocation, phone country code, shipping text, or browser locale. The preferred design is an explicit buyer-selected display currency, with a clearly visible default only when a verified account preference already exists. Until such a preference is set, display the merchant's original price only. A later account setting must be presentation-only and must never update product or order currency.

### Quote selection and fallback

1. Request only a supported source/target pair from an approved provider and approved immutable currency-precision release.
2. For EGP pairs, use a CBE-pinned quote only where the underlying CBE observation exists and its source-use terms have been cleared. Do not silently substitute a blended rate.
3. For other pairs, use a provider-specific official source only after its data rights, coverage, and freshness are cleared. A blended reference rate requires explicit owner approval and an indicative label.
4. Reject future-dated, stale, missing, unsupported, malformed, or unlicensed quotes. Never silently carry forward a prior day's value beyond the configured freshness window.
5. On any rejection or provider outage, render the original merchant price without a converted amount. Do not block browsing or order placement solely because the optional display quote is unavailable.

### Required tests before implementation can be approved

- UI preference is explicit and independent of language/locale.
- Original merchant amount/currency remain unchanged after a quote is fetched, refreshed, or removed.
- Quote is display-only and cannot be passed into order/commission/settlement inputs.
- Exact integer/rational arithmetic and target precision use a pinned registry release.
- Provider/source/date are visible with an indicative-only label.
- Stale, future-dated, missing, unsupported, unlicensed, or malformed quotes fall back to original price only.
- CBE-pinned EGP quote absence does not silently fall back to blended Frankfurter.
- No insert/update/delete occurs in `currency_conversions`, rate snapshots, gold snapshots, orders, products, commissions, reserves, wallets, or reporting tables from the display path.
- A quote refresh cannot change the amount charged at checkout; checkout continues to use the merchant/order transaction currency and its immutable order snapshot.
- Existing EGP-only order guards and migration 0154 currency-equality guards remain intact.

### Current decision gates

No buyer display-currency preference model, FX provider licence clearance, immutable precision registry release, quote cache policy, or owner-approved freshness threshold exists yet. Therefore this section is an implementation contract only: no endpoint, UI, schema, cache, provider client, or FX ingestion job is introduced by this commit.

## 15. Currency-precision propagation audit across commerce and entitlement ledgers — 2026-11-06

This is a repository-scoped schema and source audit. It does not claim to inspect external database imports, production data, or operational jobs.

### Findings by record family

| Record family | Existing currency/amount context | Precision registry release and digits |
|---|---|---|
| `products` | `price_minor` and `currency`; product creation currently fixes EGP | Neither immutable release ID nor explicit minor digits |
| `orders` | `unit_price_minor`, `total_minor`, `currency`; migration 0153 adds immutable buyer-paid commission amount snapshots | Neither release ID nor explicit minor digits; 0153 currently requires EGP |
| `commission_allocations` | Gross, commission, split components and `currency`; migration 0154 binds allocation currency and amounts to the order snapshot | Neither release ID nor explicit minor digits |
| Association pool/rewards and commission reserves | Integer `amount_minor` plus `currency`; guards reconcile against the parent allocation and enforce pool conservation | No independent precision evidence; inherit currency identity from allocation only |
| Vertical and horizontal referral rewards | Integer `amount_minor` plus `currency`; migration 0064 requires reward currency to match the allocation | No release ID or explicit minor digits |
| Budget Surplus minor-unit entries | Integer `amount_minor` plus `currency`; allocation and bucket conservation guards | No release ID or explicit minor digits |
| TAHAWY commission component accruals and Association TAHAWY rewards | Exact `amount_tahawy` plus source `currency`, tied to allocation snapshots | No registry release ID or explicit minor digits on these rows; source allocation itself lacks the precision evidence |
| TAHAWY aggregation book | `source_amount_minor`, `source_currency`, and `source_minor_digits` are persisted and checked for compensation consistency | Explicit digits exist, but no immutable precision registry release ID or provenance; digits are currently supplied by application logic |
| Currency conversion history | Source/target currency and minor digits, exact amounts, rounding and conversion-rule version | No precision registry release ID; conversion-rule version describes arithmetic, not source metadata authority |

### What the current guards do—and do not—prove

- The currency-equality triggers on Association, referral, reserve, surplus, and TAHAWY child records prevent cross-currency mismatches against their parent allocation. They do not prove that the parent currency code is ISO-assigned, commercially enabled, or paired with authoritative minor-unit precision.
- Migration 0154 correctly preserves order/allocation currency equality and immutable 250bp buyer-paid commission facts. It does not add precision metadata; do not weaken or replace its equality invariant when designing a future registry migration.
- Migration 0153 deliberately blocks new ordinary orders and fulfillment outside EGP. Keep that fail-closed boundary until the registry, licence, activation and historical snapshot requirements in section 11 are satisfied.
- TAHAWY aggregation's `source_minor_digits` is a useful existing snapshot field, but without a registry release identifier it cannot independently prove which authoritative dataset or effective revision supplied those digits.
- The conversion writer's `conversion_rule_version` must not be repurposed as a currency-registry version. These are separate immutable dimensions.

### Required future migration shape

Before enabling any additional transaction currency, a forward-only migration plan must cover the full chain—not only products and orders:

1. Add immutable precision release identity and exact minor digits to new product and order snapshots, with a defined effective-time rule.
2. Carry the same currency precision context into commission allocations and all child financial records: Association rewards, reserves, referral rewards, reclassifications, Budget Surplus, and any live-currency accrual/settlement projection.
3. Add precision provenance to TAHAWY source aggregation records; preserve the existing source amount/currency/digits snapshot and never infer missing historical digits.
4. Validate every child record against its parent order/allocation's currency, digits, and registry release—not merely currency code equality.
5. Keep historical rows without reliable evidence marked legacy/unknown. Do not backfill from current Intl, current registry data, locale, or a later release.
6. Keep FX display quotes outside all these financial ledgers. No FX quote may alter the transaction currency, minor-unit amount, commission amount, TAHAWY source, reserve, surplus, settlement, or payout.

### Current disposition

The audit identifies a cross-ledger precision-provenance gap, not an immediate arithmetic defect in the existing EGP-only order path. The current EGP-only product/order guards remain the safety boundary. No schema, application code, historical row, or production currency support was changed by this audit. The next implementation-ready task is to specify a registry-backed currency context contract and migration/test matrix; actual registry data seeding remains blocked on SIX/ISO licensing and explicit owner approval.

## 16. Proposed immutable currency-context contract and migration/test sequence — design only

This section defines the target contract for a future owner-approved implementation. It does not select a data licence, import a currency dataset, authorize new currencies, or change the current EGP-only path.

### Canonical data model

Use three separate concepts rather than one mutable lookup table:

**A. Immutable precision release**

One row per acquired source release, containing:

- stable release ID and source authority/dataset identifier;
- source version or publication identifier, acquisition timestamp, effective-from/effective-to interval;
- exact source file hash and acquisition URI/method;
- source licence/contract identifier and legal-clearance state;
- importer/schema version and validation result;
- immutable created timestamp.

A source update creates a new release. Existing release metadata and contents are never rewritten. A release must not become eligible merely because it was imported successfully.

**B. Immutable precision entry**

One row per currency code within a release, containing:

- canonical three-letter code;
- source assignment/status and currency classification;
- authoritative minor-unit digits, with current storage support bounded to 0–4;
- any source-specific effective interval or withdrawal/suspension evidence;
- composite identity (release_id, currency_code).

Unknown or unsupported precision is represented explicitly as unavailable/ineligible, not as a default of 2. Test, fund, precious-metal, withdrawn, and non-currency codes must not become commerce currencies by satisfying a three-letter regex.

**C. Separate commerce activation**

A separate append-only activation decision binds a currency to one exact precision release and entry. It records owner approver identity, approval timestamp, activation/deactivation interval, and policy version. Only an active, legally cleared, effective release may authorize creation of a new product/order. Deactivation blocks new commerce but does not invalidate historical snapshots or prevent audit reads.

### Required snapshot propagation

For every new transaction-capable product and order, persist the exact tuple:

**currency_code + minor_digits + precision_release_id**

The order copies the product's immutable currency context at placement. The commission allocation copies the order's context. Every child amount ledger inherits and is checked against the same tuple: Association, reserves, vertical/horizontal referrals, reclassification, Budget Surplus, TAHAWY accrual/source records, and any future settlement projection.

The tuple is evidence, not a live pointer. A later registry release must not reinterpret an old order. If the source changes a currency's minor digits or status, new commerce follows the newly activated release while old records remain bound to their original release.

For legacy records that have no trustworthy source release, retain **legacy_unknown** provenance. Never synthesize a release ID or derive historical digits from Intl, CLDR, a locale, a present-day provider, or a later ISO release.

### Validation and arithmetic boundaries

- Currency code validation, commerce eligibility, precision resolution, and FX quote selection are four distinct checks.
- Product creation must validate the selected active currency context before storing price_minor.
- Order placement must copy and validate the exact product context before stock reservation; no FX display quote is accepted as an order input.
- Commission calculations continue to use the order's gross amount in its own minor units. The 250bp rate and buyer-pays rule do not change because the currency changes.
- Child ledger writes must compare code, digits, and release ID with the immutable order/allocation context.
- TAHAWY remains a separate exact internal unit. Its source context records the original currency and precision release; this does not make TAHAWY a live currency or authorize conversion/payout.
- Presentation formatting may use locale-aware formatting after authoritative digits are known. Intl/CLDR may format values but cannot select or replace the accounting precision source.

### Forward-only rollout and acceptance matrix

| Stage | Required change (future work) | Minimum acceptance evidence |
|---|---|---|
| 0. Source clearance | Obtain and record dataset rights, redistribution limits, attribution, retention and commercial-use clearance | Reviewed licence/contract; exact source file/hash and provenance |
| 1. Registry foundation | Add immutable release, entry, and activation records | Migration tests for duplicate codes, invalid digits, missing source metadata, release immutability, activation authorization, and effective intervals |
| 2. Product context | Add currency selector only for active entries; snapshot the tuple on product | Unsupported/inactive/unknown precision rejected before product write; supported currency stored with exact release |
| 3. Order context | Copy product tuple into order snapshot before inventory reservation | Product/order tuple equality; retry/idempotency; stale/deactivated product blocked for new order; old order unchanged |
| 4. Commission and child ledgers | Propagate and guard the tuple across allocations and every child entitlement/reserve/surplus record | Cross-table mismatch tests for code, digits, and release ID; conservation and terminal-state tests remain green |
| 5. TAHAWY source evidence | Add precision release identity to source aggregation and reversal/compensation evidence | Original source tuple preserved on claims, reversals and compensating entries; no currency-context mixing |
| 6. Display formatting | Use snapshot digits for original price; separately build optional display-only FX quote | Decimal/rational arithmetic tests; display quote cannot reach checkout or financial writers |
| 7. Controlled activation | Owner activates one cleared currency/release at a time | Explicit activation audit, rollback/deactivation test, no automatic activation from registry import |

### Invariants that must survive every stage

1. Existing EGP-only guards stay in place until each rollout gate is independently accepted.
2. Migration 0153's immutable 250bp buyer-paid order snapshot remains intact.
3. Migration 0154's order/allocation currency equality check is extended to the full precision tuple, never removed.
4. Historical order, allocation, commission, referral, Association, reserve, and surplus facts remain immutable; corrections use reviewed append-only compensating records.
5. FX display quotes remain outside all transaction and entitlement records.
6. No combined financial reporting totals across currencies; report totals remain separated by transaction currency.
7. No live-currency settlement, payout, or TAHAWY conversion is enabled by precision-registry work.

**Implementation status:** proposed contract and rollout sequence only. No migration number is reserved, no table is created, no data is imported, and no foreign currency is activated by this section.

## 17. Existing test coverage versus precision-registry acceptance gaps — 2026-11-06

The following is a source-level test inventory. A listed test file proves only the cases it actually asserts; it does not imply that an unimplemented registry or multi-currency path has been tested.

### Existing evidence

- **Buyer-paid order snapshot and legacy migration:** tests/buyer-paid-commission-order-snapshot-migration.test.ts exercises populated legacy orders across migrations 0153/0154, preserves existing records, blocks fulfillment of legacy orders without the required snapshot, verifies the 250bp buyer-paid snapshot, and rejects partial or policy-invalid snapshots.
- **Order/allocation currency consistency:** the same migration test and tests/commission-reserve-terminal-states.test.ts cover gross/currency mismatch rejection and reserve lifecycle/immutability constraints. They test currency equality, not minor-digit or registry-release equality.
- **Commission arithmetic:** tests/commission-allocation.test.ts covers integer-minor-unit fee calculation, 2.5% rounding, safe-integer bounds, and conservation of the 50/20/20/10 split. It does not establish the authority of the currency precision passed into those integer amounts.
- **TAHAWY aggregation:** tests/tahawy-aggregation-book.test.ts covers source ownership/status, exact amount, source currency and source minor digits, reversals/compensation, and record-only behavior. The schema currently has no precision release identifier to assert.
- **Conversion retry integrity:** tests/currency-conversion-writer.test.ts covers exact retry payload matching, including source/target digits and computed amounts, plus rejection of financial-reporting writes and the retired reporting service's no-database-access behavior. It does not authenticate the digits against a pinned registry release.
- **Runtime precision helper:** tests/currency-minor-units.test.ts verifies Intl-derived USD/JPY/KWD digits and malformed/unsupported code rejection. This is runtime metadata coverage, not a reproducible financial registry test.

### Missing acceptance tests before foreign-currency commerce

1. Import a legally cleared, hash-pinned source release and prove deterministic re-import/idempotency.
2. Reject invalid/unknown precision, non-currency codes, unsupported classifications, expired releases, and missing provenance.
3. Prove release entries and activation decisions are immutable/append-only and that importing a release never activates it automatically.
4. Prove product creation rejects inactive or unknown currency contexts before any product write.
5. Prove order placement copies the exact product precision tuple and rejects a deactivated/stale tuple before inventory reservation.
6. Prove commission allocation and every Association/referral/reserve/reclassification/Surplus child row reject a mismatch in currency code, minor digits, or precision release ID.
7. Prove TAHAWY claims, reversals and compensation preserve the original source precision release, and do not combine different currency contexts.
8. Prove legacy rows with missing evidence remain unknown after registry import and are never silently backfilled.
9. Prove display FX uses separate quote data, exact arithmetic and source freshness, and performs no writes to financial conversion, order, commission, reserve, wallet, or reporting tables.
10. Re-run all current commission conservation, terminal-state, retry/idempotency, historical migration and stock reservation race tests after each forward-only migration.

### Test-status boundary

Current EGP-only behavior and the existing invariants above have repository tests. A pinned registry, foreign-currency product/order flow, registry-aware child ledgers, and product display FX have not been implemented and therefore are **not tested or approved**. CircleCI passing a documentation-only commit does not constitute acceptance of those future behaviors.

## 18. Ledger-by-ledger precision provenance impact map — source audit 2026-11-07

This is a schema/source audit, not a migration proposal to execute immediately. The active schema is still EGP-only for new ordinary orders. The current design gap is broader than adding `minor_digits` to products and orders: every persisted amount that can be reserved, attributed, reclassified, aggregated, or audited must retain the same immutable precision provenance as its source order.

### Source-of-truth chain

| Layer | Current source evidence | Precision/provenance gap | Required future invariant |
|---|---|---|---|
| Product | `products.price_minor`, `products.currency` in 0002 | No persisted minor digits or precision release ID | Product price binds to one active, legally cleared precision release |
| Order | `orders.unit_price_minor`, `total_minor`, `currency`; 0153 buyer-paid snapshot | No minor digits or release ID; 0153 intentionally requires EGP | Order copies product's exact currency/digits/release tuple before stock reservation |
| Commission allocation | `commission_allocations.gross_minor`, `commission_minor`, component shares and `currency` | 0154 checks order/allocation currency and amounts, but not digits/release | Allocation copies and matches the full order tuple; 250bp and payer/split snapshots remain unchanged |
| Commission reserves | `commission_reserves.amount_minor`, `currency`, bucket/reason | Amount is linked to allocation, but no explicit digits/release fields | Reserve context equals allocation/order tuple; all cap/conservation triggers remain exact |
| Association rewards | `association_pool_rewards` and `association_reward_tahawy` carry minor/Tahawy amounts and currency | Currency equality exists; no precision release identity or explicit minor digits on reward rows | Reward and reserve share one exact source tuple; equal-pool calculations use the allocation's snapshot digits |
| Vertical referral rewards | `referral_tree_rewards.amount_minor`, `currency`, plus TAHAWY amount | Currency equality exists; no release ID/digits; ancestry evidence is separate | Each reward inherits the order/allocation tuple; registration ancestry does not create a new currency context |
| Horizontal merchant referral rewards | `transaction_referral_rewards.amount_minor`, `currency` | Currency equality exists; no release ID/digits | Every merchant-route reward and final executing-merchant exclusion remain tied to the same order tuple |
| Referral reserve settlement/reclassification | `commission_referral_settlements.currency`, `commission_reserve_reclassifications.amount_minor/currency` | Source and destination equality is currency-only | Settlement, each reclassification, and destination row match code/digits/release; no cross-currency pool aggregation |
| Budget Surplus | `budget_surplus_entries.amount_minor/currency`; TAHAWY surplus is separate | Currency matches allocation and amounts are exact safe integers, but no release ID/digits | Surplus inherits exact allocation provenance; never combine amounts across currencies or release contexts |
| TAHAWY component accruals | `commission_component_accruals.amount_tahawy/currency` | Matches allocation currency and immutable TAHAWY snapshot; no precision release ID | Preserve both TAHAWY amount and original transaction precision tuple for audit |
| TAHAWY Association ledger | `association_reward_tahawy.amount_tahawy/currency` | Currency-only match to allocation | Same full tuple as the order/allocation, even though TAHAWY itself is not a live currency |
| TAHAWY referral ledger | `referral_tree_rewards.amount_tahawy` on reward row | Parent referral reward still lacks precision release ID/digits | Inherit full tuple from parent order/allocation and preserve it through reversal/compensation |
| TAHAWY aggregation book | `source_amount_minor`, `source_currency`, `source_minor_digits`; optional FX fields | Stores digits but no authoritative precision release ID; source FX fields are legacy context, not a reason to require reporting FX | Add source precision release ID; retain source currency/digits on claim and exact reversal; no FX needed for aggregation or reports |
| Conversion history | `currency_conversions` stores source/target digits and rule version | No precision registry release ID; `conversion_rule_version` is arithmetic version, not source-data version | Historical rows remain immutable; do not repurpose this table for product-display FX |

### Key conclusions from the audit

1. Existing DB triggers already enforce currency equality at several boundaries: 0154 order/allocation; 0064 referral reward/allocation; 0069 Association TAHAWY/allocation; 0063 Budget Surplus/allocation; 0122 referral settlement/reclassification/destination. These checks are valuable and must be extended, not replaced, with `minor_digits` and `precision_release_id`.
2. The reserve and reclassification design is append-only and conserves each component pool. A precision migration must extend every insert/update/reclassification/destination consistency predicate without weakening amount caps, exact safe-integer checks, idempotency, or terminal-state guards.
3. TAHAWY aggregation is the only audited source book that already stores `source_minor_digits` and exact `source_amount_minor`; it still lacks a link to the authoritative release that justified those digits. Its existing reversal trigger compares source amount, currency, digits, and FX evidence exactly; a future release ID must join that equality.
4. Current 0153 deliberately hardcodes EGP for the 250bp buyer-paid snapshot, and 0154 checks allocation currency equality. This is the correct fail-closed state today. Do not edit either migration. Any future multi-currency enablement must use a forward-only migration and retain the exact 250bp snapshot and payer/split policy.
5. The current `Intl` helper can identify common runtime digits but cannot prove which source release was valid when a product/order was created. Do not backfill historical digits/release IDs from runtime metadata.
6. No FX conversion is required to calculate or report these ledgers. Each ledger remains denominated in its transaction currency; aggregate reporting must group by currency (and precision context where historical evidence differs).

### Required migration acceptance scope

A future forward migration must cover all rows in this table, not just products/orders. For every table pair, add both positive-path and mismatch rejection tests for currency code, minor digits, and precision release ID. Include direct SQL trigger tests that bypass application writers, and application tests that prove invalid precision is rejected before inventory reservation or any financial insert. Re-run the existing order-race, commission-conservation, reserve-terminal-state, referral reclassification, Association eligibility, TAHAWY reversal, and historical migration suites.

**Status:** audit complete at source/schema level for the listed paths. No schema change, historical backfill, registry import, FX ingestion, or non-EGP activation was performed.

## 19. Application writer trace and pre-reservation enforcement points — 2026-11-07

The database inventory above was cross-checked against the active application writer in `src/lib/api/commerce.functions.ts`. This section records the concrete application boundaries that a future registry rollout must change. It is source evidence, not permission to remove the current guards.

### Product creation

`createProduct` currently:
- validates the merchant-entered decimal price using `majorToMinorUnits(price, 2)`;
- persists `price_minor` and hardcodes `currency='EGP'`;
- does not accept a currency, minor-digit count, or precision release identifier from the client.

Future registry-aware creation must resolve an owner-approved active currency context on the server, convert using that context's digits, and persist the exact release tuple. The client must not be trusted to supply digits or a release ID. Existing products remain unchanged.

### Order placement and stock reservation

`placeOrder` currently:
- resolves idempotent retries before touching stock;
- loads the canonical product price and currency;
- rejects non-EGP at the explicit currency guard before stock availability checks and before the order/stock reservation batch;
- calculates the buyer-paid 250bp commission snapshot from the original product amount.

The registry-aware order path must validate the product's active precision tuple after the product read and before any inventory reservation or order write. It must copy the exact product tuple into the order snapshot and include it in idempotency/replay comparisons. A stale or deactivated tuple must reject the new order without changing stock. The 0153 EGP database trigger remains an independent fail-closed barrier until a separately reviewed forward migration replaces it.

### Fulfillment and financial child writers

The fulfillment handler in the same API module creates the commission allocation and marks the order fulfilled in one D1 batch. In that same batch it inserts:
- four `commission_component_accruals` rows;
- the combined referral reserve when attribution is not yet settled;
- Association minor-unit rewards and/or reserve/Surplus rows;
- Association TAHAWY rewards and TAHAWY fractional-remainder Surplus rows;
- order and stockout journey evidence.

The statements currently propagate `order.currency` into allocations and child rows, while the schema enforces currency equality and amount conservation. They do not propagate an authoritative `minor_digits` or `precision_release_id`. A future change must carry one server-resolved tuple through the entire batch and add SQL predicates/triggers so an application omission cannot create a mismatched child row. The order status transition must remain in the same atomic batch and must not become successful if any required child evidence fails.

### TAHAWY aggregation claim writer

The claim path reads the source entitlement's currency and minor digits and writes those facts into `tahawy_aggregation_book_entries`. It currently has no precision release ID to persist. A future change must obtain the release ID from the immutable source order/allocation chain, not from the current registry lookup, and include it in both claim and reversal equality checks. The source FX columns in this table are legacy optional evidence fields; their presence does not authorize new FX-based aggregation, financial reporting, or conversion.

### Reporting and display separation

The account aggregation reader groups TAHAWY balances by source currency context and fails closed when legacy FX evidence is present but cannot be reconciled. This is not a request to re-enable FX reporting. Keep financial and TAHAWY totals partitioned by source currency; the future product-display quote must remain a separate, non-financial read model.

### Migration/test sequencing consequence

The implementation boundary is now explicit:
1. Source/legal clearance and immutable registry release.
2. Product server-side context resolution and product snapshot.
3. Order snapshot + idempotency comparison + pre-stock validation.
4. Fulfillment batch propagation to allocation, accruals, reserves, rewards, reclassification and surplus.
5. TAHAWY source claim/reversal provenance.
6. Display-only quote read model and customer preference, isolated from all financial writers.

No stage may be skipped. Keep EGP-only guards until the full stage's positive, mismatch, replay, populated-upgrade, race and direct-SQL trigger tests pass. No code or schema change was made during this writer trace.


## 21. Migration harness constraints and executable acceptance matrix — 2026-11-07

This section records a direct review of `tests/schema.test.ts`, `tests/buyer-paid-commission-order-snapshot-migration.test.ts`, and `migrations/0153_buyer_paid_commission_order_snapshot.sql`. It converts the earlier ledger impact map into concrete constraints for any future precision-registry migration. It does not authorize that migration.

### Existing migration harness facts

- The schema suite discovers SQL files dynamically from `migrations/` using `^\\d+_.*\\.sql$`, sorts filenames lexically, and applies each non-empty migration in its own SQLite transaction.
- The baseline schema suite deliberately excludes `0133_versioned_commission_rate_rebuild.sql` and `0134_commission_rate_restatement_preview.sql`; a separate populated-database test applies them in sequence. A future migration must not accidentally make the legacy baseline fixture depend on those two special migration steps.
- The suite asserts that 0133 and 0134 are adjacent in the sorted migration list and that known duplicate numeric prefixes remain exactly as historically recorded: 0116, 0117, 0118, 0119, 0122, and 0123. Do not rename or renumber old migrations to make room for precision work. Any future new prefix must be selected from the actual migration directory at implementation time and the duplicate-prefix sentinel updated only if the new file intentionally adds a duplicate.
- The populated 0133/0134 test proves a useful precedent: construct the exact pre-migration schema, insert real legacy order/allocation rows, capture financial facts and existing trigger/index names, apply the forward migrations, then assert preservation, new guards, preview conservation, immutability, and `PRAGMA foreign_key_check`.
- The 0153 migration independently requires the current ordinary-sale snapshot: 250 basis points, buyer pays, 50/20/20/10 split, EGP currency, exact amount arithmetic, immutable payer/amount fields, and fulfillment guard. This is a controlling barrier, not a temporary test fixture.

### Required future migration shape

The future registry rollout must be a forward-only migration sequence, not a rewrite of 0153 or any prior migration. Before implementation, enumerate the actual migration filenames from the branch tip and choose the next valid lexical position. The migration sequence should be split so registry provenance can be reviewed independently from commerce activation:

1. **Registry release storage:** immutable source-release metadata (source identity/version, source document reference, cryptographic digest, import method/time, licence/legal clearance reference, effective interval, status). Enforce unique release identity and prohibit update/delete after insertion.
2. **Registry entries:** immutable currency-code entries linked to one release, with ISO status/classification, integer minor digits constrained to the supported domain, and effective interval. Reject duplicate or overlapping active definitions for the same code.
3. **Activation decisions:** append-only owner decision records linking a specific release and entry to the commerce policy version, approver identity, decision time, and effective interval. A release being imported must not itself activate a currency.
4. **Transaction provenance:** add nullable precision tuple fields to products and new order snapshots first, then propagate the same tuple into allocation, component accrual, reserve, Association, vertical referral, horizontal merchant referral, settlement/reclassification, Surplus, and TAHAWY aggregation records. Use foreign keys where compatible with the existing schema and direct-SQL triggers for cross-row tuple equality. A child must match its immutable parent tuple exactly.
5. **Application enforcement:** server-resolve the tuple; never trust client-supplied digits/release IDs. Validate before product writes and, for orders, before inventory reservation. Include the tuple in idempotency/replay equivalence. Fulfillment must write all child evidence atomically with the order terminal transition.
6. **Display-only FX remains separate:** a later, independent change may introduce a quote model only after provider rights, freshness, pair coverage, and display-currency preference are approved. It must not reference financial conversion writers or write to any ledger.

### Required populated-upgrade and direct-SQL test matrix

For every table carrying the precision tuple, require the following cases. A green happy-path insert alone is insufficient.

| Test class | Required evidence |
|---|---|
| Existing populated upgrade | Seed legacy products, orders, allocations, reserves, rewards, reclassification/Surplus and TAHAWY records before migration; prove every historical business key, amount, currency, status, timestamp, idempotency key, and financial snapshot remains unchanged. |
| Legacy provenance | Existing rows without provable source release remain explicitly `legacy_unknown` (or NULL tuple with a documented legacy state); never infer digits or release IDs from current Intl/CLDR or a newer registry. |
| Valid tuple | A newly activated code with a valid release and digits can pass the appropriate registry and writer constraints only after the activation decision is present. |
| Missing/invalid tuple | Reject missing release, missing digits, unsupported code, invalid digits, inactive entry, expired interval, unapproved release, and mismatched effective time. |
| Parent/child mismatch | Direct SQL attempts with a different currency, minor-digit count, or release ID must fail for every financial child family, even when application validation is bypassed. |
| Immutability | UPDATE/DELETE of a release, entry, activation decision, or transaction precision snapshot must fail; correction is a new append-only release/decision, not mutation. |
| Order boundary | Invalid/stale product tuple and changed tuple on idempotent retry must reject before stock reservation; assert stock, order count, and events are unchanged. |
| Atomic fulfillment | Force one child insert to fail and prove order status, allocation, accruals, reserves, rewards, and inventory remain mutually consistent with no partial fulfillment. |
| TAHAWY provenance | Claim and reversal must preserve the source order/allocation release tuple; a current registry lookup must never rewrite source provenance. |
| Existing financial invariants | Re-run 250bp buyer-paid snapshot, 50/20/20/10 conservation, reserve terminal states, referral settlement/reclassification, Association eligibility, order race/idempotency, and historical 0133/0134 tests. |
| FX isolation | Quote retrieval/refresh must not change product/order/commission/reserve/wallet/TAHAWY/reporting/settlement rows; financial reporting remains partitioned by transaction currency without FX aggregation. |
| SQLite integrity | Run `PRAGMA foreign_key_check`, inspect trigger/index survival, and test each guard through direct SQL rather than only API calls. |

### Rollout gates and current status

- Do not backfill historical precision evidence unless an original source release can be proven for that exact historical transaction. Unknown remains unknown.
- Do not remove the EGP-only application or database guards, including 0153's buyer-paid snapshot guard, until all tuple propagation and acceptance tests above pass in CI.
- Do not activate non-EGP products/orders as a side effect of importing registry data. Import, legal clearance, owner activation, and transaction enablement are distinct gates.
- Do not add FX rates to financial reports, commissions, reserves, wallets, settlement, or payout. Product-display FX is an indicative secondary display only and remains blocked pending source rights and freshness policy.

**Status:** migration harness and acceptance design reviewed; documentation only. No migration file, registry table, backfill, provider integration, code path, or currency activation was created or changed.


## 22. Referral reserve settlement test audit — 2026-11-07

Reviewed `tests/referral-settlement-writer-sqlite.test.ts` and its current CI-backed commit `5fc316ca80eec539a3a59c37047f6916a1680c9a`.

### Evidence already covered

- A held referral reserve with no attribution is settled atomically into the private Budget Surplus ledger, with a committed settlement record and audit event.
- Exact retry is read-back idempotent; the settlement row remains unique and the reserve amount is not silently consumed or rewritten.
- An injected failure on the final audit insert rolls back settlement, reclassification and surplus writes together; a later exact retry can succeed.
- A simulated lost D1 batch acknowledgement after commit is resolved by primary read-back rather than duplicate posting.
- Customer and non-owning merchant actors are rejected before writes.
- The test commit has a successful CircleCI verify status. This is evidence for that commit's suite, not proof that every unexecuted local test or every production D1 behavior has been exercised.

### Precision-provenance gap

The settlement fixture is EGP-only and constructs its order/allocation/reserve rows without a precision-release tuple. The current test therefore proves settlement atomicity and retry behavior, but it does not prove that a future settlement or reclassification record preserves `(currency_code, minor_digits, precision_release_id)` from its immutable source allocation.

When the registry work is legally and technically authorized, extend this suite to assert:
1. settlement and every reclassification row inherit the exact source allocation precision tuple;
2. direct SQL attempts to write a different currency, minor-digit count or release ID are rejected;
3. Budget Surplus entries preserve the source tuple and cannot be created with guessed or current-registry provenance;
4. rollback and lost-ack read-back tests remain valid with the tuple included in the idempotency/equivalence checks.

Do not add those columns or change this settlement writer in this documentation-only pass. Keep current EGP guards and the financial FX exclusion intact.

**Status:** existing settlement test behavior reviewed; precision acceptance gap documented. No runtime code, migration, financial record, or currency activation changed.


## 23. Existing order/allocation SQL guard boundary — 2026-11-07

Inspected the checked-in SQL for migrations `0153_buyer_paid_commission_order_snapshot.sql` and `0154_commission_allocation_order_snapshot_guard.sql`.

### Controls already enforced

- Migration 0153 requires new ordinary-sale order snapshots to carry the exact current policy identifiers, 250 basis points, buyer as payer, 50/20/20/10 split, EGP currency, and internally consistent integer amounts.
- The order commission snapshot fields are immutable after insertion.
- A direct SQL transition to `fulfilled` is blocked unless the complete buyer-paid snapshot is valid.
- Migration 0154 requires a commission allocation for a snapshot-required order to match the accepted order snapshot, including gross amount, commission amount, currency, rate-rule version, and split-rule version.
- The fulfillment guard also blocks a legacy accepted order without a buyer-paid snapshot from being fulfilled through direct SQL.

### Exact boundary — do not overstate the guards

These migrations do **not** yet enforce a currency precision release identity or minor-digit equality. The allocation guard compares currency code and financial amounts, but no `minor_digits` or `precision_release_id` exists in this contract. Nor does this pair of migrations prove tuple equality for reserves, accruals, Association rewards, referral rewards, reclassification, Budget Surplus, or TAHAWY descendants.

### Required extension when authorized

- Preserve 0153 and 0154 unchanged; add forward-only migrations after verifying the branch tip and migration ordering.
- Add the precision tuple as immutable transaction evidence, with server-side resolution and SQL-level parent/child equality guards.
- Extend the 0154 allocation/order equality predicate to include the complete tuple without weakening any current buyer-paid commission condition.
- Add direct-SQL tests for missing tuple, invalid/expired/unapproved release, and each mismatch dimension independently; assert rejected writes leave stock, order state, allocations, and event counts unchanged.
- Add child-family tests for reserves, all accrual/reward types, settlement/reclassification, Surplus and TAHAWY, plus `PRAGMA foreign_key_check` and trigger/index survival after populated upgrades.

**Status:** existing migration guard scope verified from SQL source. Documentation-only audit; no schema, writer, or financial behavior changed.


## 24. Branch-tip migration inventory and ordering constraints — 2026-11-07

Read the actual `migrations/` directory from branch `fix/commission-reserve-terminal-states` at the current branch tip. The directory contains 147 SQL migration files; the highest numbered migrations are 0153 through 0157. The next unused numeric migration slot is therefore 0158, subject to rechecking the branch tip immediately before any future migration is authored.

### Filename ordering findings

- Migration filenames are sorted lexicographically by the populated-upgrade test harness before application.
- Several numeric prefixes are reused by distinct files: 0116 (2 files), 0117 (2), 0118 (3), 0119 (2), 0122 (2), and 0123 (2). Their actual filename suffixes determine lexicographic order in that harness; the numeric prefix alone is not a unique migration identity.
- The sequence moves from 0136 to 0153, leaving 0137–0152 unused at this branch tip. Do not fill a historical gap merely for visual continuity; use the next number after the actual maximum and preserve the established runner behavior.
- Existing migration tests use a numeric-prefix cutoff and lexicographic filename sorting. Any new test that targets a migration boundary must account for every file sharing that prefix, rather than assuming one file per number.

### Implications for the precision-registry plan

1. Do not author a migration using a reused prefix or a backfilled gap. If and when legal and owner gates are satisfied, start from 0158 after a fresh branch-tip inventory.
2. Before splitting the registry rollout across multiple files, ensure each file has a unique, strictly increasing prefix and that intermediate states are safe to deploy independently.
3. Extend the migration harness to assert the complete ordered filename list and to reject duplicate numeric prefixes for future migrations, while retaining compatibility with the already-existing historical duplicates.
4. Add explicit boundary tests around 0153, 0154, 0155, 0156 and 0157; the precision changes must preserve the buyer-paid 250bp snapshot and the current referral-channel rule version guards.
5. The migration count and next-slot observation are branch-specific, not a permanent reservation. Recompute before implementation; do not create or reserve 0158 now.

**Status:** branch-tip migration inventory and filename-order behavior inspected; documentation-only. No migration file, migration runner, schema, or runtime code changed.


## 25. Existing migration-test harness and current-policy boundary audit — 2026-11-07

Inspected `tests/schema.test.ts`, `tests/buyer-paid-commission-order-snapshot-migration.test.ts`, `tests/referral-settlement-populated-upgrade.test.ts`, and `tests/referral-channel-rule-version-migration.test.ts`.

### Existing evidence worth preserving

- The schema suite builds legacy schemas by applying sorted migration files and contains a populated pre-0133 upgrade proving historical allocation facts, trigger/index survival, preview-only restatement conservation, and foreign-key integrity.
- The buyer-paid snapshot suite verifies legacy rows retain NULL/disabled snapshots, legacy fulfillment is blocked, invalid payer/rate/amount/currency snapshots are rejected, and order/allocation consistency is enforced by direct SQLite writes.
- The referral reserve populated-upgrade suite seeds real order/allocation/reserve/Surplus rows before migrations 0121–0123, then proves immutable historical facts, reason-scoped remainder handling, aggregate referral-pool conservation, duplicate-reason rejection, and over-cap rejection.
- The referral-channel suite exercises the V1 historical interpretation and V2 current allocation rule, plus V3 evidence-bound vertical merchant, vertical customer, and horizontal merchant paths. It explicitly excludes a horizontal-customer path from the evidence snapshot.

### Precision-registry coverage still absent

None of these inspected populated-upgrade fixtures carries an authenticated precision release ID or a minor-digit snapshot. Their currency facts are EGP-only. The runtime precision vector is explicitly diagnostic and sourced from the user-provided List One XML; it does not authenticate a SIX/ISO source release or establish legal redistribution rights. The FX freshness tests validate timestamp/source metadata but do not authorize a provider, prove pair coverage, or isolate a production display quote store.

### Required future regression composition

When legal and owner gates are met, add a single end-to-end populated-upgrade suite that seeds all relevant ledger families before the precision migrations and snapshots their original rows. After migration, prove historical business facts remain unchanged and are explicitly legacy-unknown for precision provenance. Then create a separately owner-activated test release and prove the exact tuple flows through product → order → allocation → component accruals/reserves/rewards → settlement/reclassification/Surplus → TAHAWY source and reversal. Add negative direct-SQL tests for every parent-child tuple dimension and assert failed order validation happens before inventory reservation. Keep existing 250bp, referral-channel V2, V3 evidence, reserve conservation, settlement idempotency, and historical restatement assertions in the same CI acceptance gate.

**Status:** existing test coverage and missing precision evidence mapped; documentation-only. No test, runtime code, migration, source registry, or activation changed.


## 26. SQL-level ledger provenance audit — targeted schema verification — 2026-11-07

Re-read the actual table and trigger definitions in migrations 0064, 0068, 0069, 0071, 0072, 0122 and 0123 to verify what the current database enforces, rather than relying only on the earlier conceptual ledger map.

| Ledger family | Existing SQL evidence | Precision-release gap |
|---|---|---|
| `referral_tree_rewards` / `transaction_referral_rewards` | Currency must equal the source allocation; financial facts are immutable; no-delete guards exist. | No minor-digit or release-ID columns/equality checks. |
| `commission_component_accruals` | Order, allocation, currency, split rule, component key and exact TAHAWY amount are checked against the allocation snapshot; facts are immutable. | No precision tuple on accrual rows or allocation source. |
| `budget_surplus_tahawy_entries` | Currency must match allocation; entries are immutable and append-only. | No minor-digit/release identity. |
| `association_reward_tahawy` | Allocation/order/currency/rule and verified same-product eligibility are checked; facts immutable; payout remains fail-closed. | No minor-digit/release identity. |
| `referral_tree_rewards.amount_tahawy` | Added as an immutable exact TAHAWY amount. | No currency precision release attached to this exact entitlement. |
| `tahawy_aggregation_book_entries` | Stores source currency and `source_minor_digits`; reversal must exactly match claim, including those fields and any legacy FX snapshot metadata. | It does not store a precision release ID; current digits alone cannot authenticate the historical source. |
| `commission_referral_settlements` / `commission_reserve_reclassifications` | Settlement/reclassification validates source allocation, reserve, currency, destination, exact component caps and full-pool conservation; immutable/append-only controls exist. | Currency equality is present, but minor digits/release ID are absent from the chain. |

### Additional safeguards for the future design

- A precision release ID must be propagated from the immutable source allocation into every child record; it must never be reconstructed from the current registry during settlement or TAHAWY claim/reversal.
- For TAHAWY rows, preserve the exact source amount/currency/digits and add the source release identity in a forward-only design. The reversal must compare the release identity as well as the existing amount, currency and digits.
- Keep historical FX snapshot columns in old records as immutable historical evidence only. Their existence is not permission to use FX for reports, commission math, settlement, or new TAHAWY aggregation. New product-display quotes remain a separate read-only path.
- Preserve the current currency equality and amount-conservation triggers. New tuple checks are additive and must not weaken existing source, status, eligibility, immutability, or payout gates.

**Status:** targeted migration SQL inspected; current constraints and missing precision provenance recorded. Documentation-only; no schema or financial behavior changed.


## 27. TAHAWY, Association, reserve and FX regression-test audit — 2026-11-07

Inspected the current branch versions of `tests/tahawy-currency-context-reversals.test.ts`, `tests/tahawy-aggregation-context-integrity.test.ts`, `tests/association-tahawy-pool-guard.test.ts`, `tests/commission-reserve-terminal-states.test.ts`, `tests/currency-conversion-writer.test.ts`, `tests/currency-precision-runtime-cases.test.ts`, `tests/currency-minor-units.test.ts`, and `tests/referral-settlement-destinations.test.ts`.

### Verified test boundaries

- TAHAWY currency-context tests prevent a claim in one currency or minor-digit context from offsetting a reversal in another. The context key currently consists of currency plus minor digits; there is no precision release identity.
- The TAHAWY aggregation SQLite integrity suite applies the complete migration set and exercises claim uniqueness, exact reversal matching, source entitlement status changes and terminal-state behavior. The SQL reversal trigger compares amount, currency, minor digits, route, source entitlement and legacy FX metadata, but cannot compare a precision release ID because none is stored.
- Association TAHAWY pool tests exercise exact allocation matching, eligibility, held-only payout gates, equal-share flooring, remainder routing to the separate TAHAWY surplus book, and over-allocation rejection. They do not authenticate source precision.
- Commission reserve terminal-state tests exercise immutable reserve facts, terminal transitions, allocation/currency/gross constraints, and referral settlement/reclassification caps. The fixtures are EGP and do not assert a release/digits tuple.
- FX writer tests cover idempotent persistence and immutable rate/conversion evidence, and reject reporting/settlement purposes. Those tests are not a customer-facing display-quote implementation and must not be extended by repurposing the financial conversion writer.
- Runtime precision tests deliberately compare ICU/Intl observations against a diagnostic vector. They validate the diagnostic tool, not the authenticity, version, licensing, or production activation of a currency registry.
- Referral settlement destination planning tests verify the merchant-only horizontal route, ancestry validation and conservation at the pure-planning layer; the currency is carried as transaction context, without authenticated precision provenance.

### Required additions before foreign-currency commerce

1. Add an immutable precision-release identity to the TAHAWY source-context grouping key. A reversal with the same currency and digits but a different release must not net against the original claim.
2. Extend TAHAWY claim/reversal SQL tests to require exact source release equality, while preserving the existing exact amount/currency/digits/FX-evidence checks and source-status gates.
3. Extend Association and commission reserve fixtures with a test-only, owner-activated precision release only after the real source/licence gates are satisfied; prove both valid propagation and rejection of a single-field mismatch at every child ledger boundary.
4. Keep the diagnostic ICU/Intl vector explicitly non-authoritative. Do not turn its expected values into a production seed or silently fall back to it when a release is absent.
5. Keep FX writer reporting and settlement fail-closed tests. A future display-only quote reader needs its own isolated contract and tests proving it cannot write conversion history, orders, commission ledgers, reserves, reports, or payout state.

**Status:** test suites inspected and missing regression cases documented. Documentation-only; no tests, runtime code, schema, FX provider, or currency activation changed.


## 28. Runtime TAHAWY context helper and current referral-policy migration audit — 2026-11-07

Inspected `src/lib/commerce/tahawy-aggregation.ts` and migrations 0155–0157.

### TAHAWY helper findings

- `summarizeTahawyAggregationByCurrencyContext` validates a three-letter uppercase currency and a 0–4 minor-digit value, then groups by `currency:minorDigits`. It does not accept or group by a precision release ID.
- The helper is explicitly documented as non-FX arithmetic over trusted, already-validated ledger rows; it does not persist, issue, settle, or authorize claims. Keep that boundary. It must not be used as evidence that a currency precision tuple has been authenticated.
- `summarizeTahawyAggregationLedger` groups by route only and must continue to receive an already validated homogeneous input set; it must not be called on mixed currency/release rows without prior source-context partitioning.
- The planned TAHAWY/SWENETR ratio and threshold remain explicitly provisional in source comments. No denomination or issuance behavior is authorized by this audit.

### Referral policy migration findings

- 0155 adds an immutable-per-allocation `referral_channel_rule_version` and retains V1 only as historical interpretation while introducing V2 full-share-to-sole-verified-path behavior.
- 0156 prevents changing that rule version after allocation creation.
- 0157 rejects new allocations that do not explicitly use the current V2 rule.
- Any future precision migration must preserve these constraints and test both legacy V1 read/replay and current V2 new-allocation behavior. Precision provenance must not be conflated with referral-channel policy versioning; they are independent immutable dimensions.

### Required future acceptance case

Extend the TAHAWY context grouping input and output with a precision release identity only when a legally cleared, immutable release is available. Prove that claims and reversals with identical currency and digits but different release IDs remain separate, and that exact release-matched reversals remain valid. Preserve the current non-issuing helper contract and the independent 0155–0157 referral guards.

**Status:** runtime helper and current referral-policy migrations inspected; documentation-only. No runtime code, migration, test, registry, or TAHAWY issuance behavior changed.


## 29. Commission allocation, stockout attribution and populated referral-upgrade test audit — 2026-11-07

Inspected `tests/commission-allocation.test.ts`, `tests/stockout-route-referral-attribution.test.ts`, `src/lib/commerce/commission-allocation.ts`, `src/lib/commerce/stockout-route-referral-attribution.ts`, `tests/referral-settlement-populated-upgrade.test.ts`, and the relevant portions of `tests/tahawy-aggregation-book.test.ts`.

### Commission arithmetic boundary

- The pure commission helper uses integer minor units, computes the approved 250 basis-point gross-sale commission, and apportions the four components with largest-remainder conservation and deterministic tie order.
- Tests cover conservation, safe-integer boundaries, and the 50/20/20/10 component split. These are arithmetic tests, not currency-authority tests: the helper receives an already expressed minor-unit amount and has no authenticated currency precision release input.
- Keep precision resolution outside this pure arithmetic helper. Before a future foreign-currency order reaches it, the order snapshot must already have passed the active precision-release validation and must preserve that tuple through allocation.

### Horizontal stockout attribution boundary

- The attribution helper consumes an ordered journey-hop snapshot, validates contiguous handoffs, canonical product identity and manufacturing year, rejects product/merchant cycles, and emits only each hop's origin merchant as a horizontal referrer.
- The final receiving/executing merchant is intentionally excluded. The helper allows one to four persisted hops (the original route plus up to three reroutes) and accepts only the declared terminal route states.
- Its tests cover prior-referrer attribution, final-merchant exclusion, invalid ordering, cycles, mismatched handoffs and excessive route length. This is pure attribution from supplied journey rows; it does not itself prove that those rows were persisted immutably, that the route was authorized, or that a reward reserve is eligible.
- Preserve the user's merchant-only horizontal policy: no horizontal customer attribution. Keep route persistence, reward eligibility/hold, and eventual settlement as separate controls.

### Populated referral reserve upgrade boundary

- The populated-upgrade test seeds a fulfilled EGP order, its commission allocation, a held referral reserve and an existing Budget Surplus entry before applying migrations 0121–0123.
- It verifies historical reserve/surplus facts survive, reason-scoped remainder entries are bounded, duplicate reasons are rejected, and aggregate referral-pool accounting cannot exceed the allocation.
- The fixture has no minor-digit or precision-release identity. It therefore proves reserve conservation and populated-upgrade compatibility, not full precision provenance across reserve, settlement, reclassification or Surplus.

### TAHAWY aggregation-book boundary

- The populated SQLite suite verifies claims require a fulfilled source order and held source entitlement, beneficiary and exact amount/currency context must match, claim/reversal is immutable and idempotently unique, and reversal must match the original source amount, currency and minor digits.
- Association and referral source fixtures are EGP-based and the aggregation-book row has no precision release ID. Existing exactness is therefore limited to the recorded currency/digits and legacy FX metadata; it cannot distinguish two authenticated precision releases for the same currency and digit count.
- A future release-aware claim must copy the release identity from the immutable source allocation and require exact release equality on reversal. It must not infer a release from current registry data or from Intl/CLDR.

### Required future acceptance additions

1. Add a release-aware commission input contract at the order/allocation boundary, while keeping the arithmetic helper pure and integer-only.
2. Extend horizontal route persistence/attribution tests to prove the immutable hop snapshot is the one used for reserve attribution, and that the final executing merchant and all customers remain excluded from horizontal rewards.
3. Extend populated referral reserve upgrade tests to preserve legacy rows as explicitly unknown precision provenance, then prove a legally cleared and owner-activated release tuple is propagated to reserve, settlement, reclassification and Surplus children.
4. Extend TAHAWY claim/reversal tests so equal currency/digits with different release IDs cannot net, while exact release-matched reversals continue to work.
5. Retain current conservation, route-cycle, source-status, immutable-history, idempotency and 250bp/50-20-20-10 regression assertions unchanged.

**Status:** source and test boundaries inspected; gaps recorded for the authorized precision-registry implementation phase. Documentation-only; no runtime code, test, schema, migration, referral policy, FX provider or currency activation changed.


## 30. FX evidence validators and legacy TAHAWY FX conversion boundary — 2026-11-07

Inspected `fx-source-registry.ts`, `fx-quote-freshness.ts`, `fx-conversion-evidence.ts`, `fx-trusted-conversion-evidence.ts`, their corresponding tests, and `tahawy-fx-conversion.ts` with its test suite.

### What the evidence validators actually establish

- `isApprovedFxSource` checks exact membership in a non-empty server-supplied allowlist and fails closed for malformed registries. It does not authenticate the provider, verify a signed response, or prove that the quote payload originated from the named source.
- `isFxQuoteFresh` validates an explicit timezone-bearing timestamp, configured age and future-skew bounds, and malformed runtime inputs. Freshness does not establish source authenticity, pair coverage, rate correctness, legal reuse rights or commercial redistribution permission.
- `selectFxConversionMethodFromEvidence` checks quote freshness and timestamp alignment for direct, gold-reference and cross-rate paths. The trusted wrapper adds allowlist membership before selection. Both are evidence-selection helpers, not quote ingestion, amount calculation, legal approval, persistence or settlement authorization.
- Existing tests cover malformed metadata, timestamp boundaries, stale/future quotes, source allowlisting, cross-rate leg completeness and effective-time alignment. They do not authenticate a live provider response or establish that any provider is approved for production product-display use.

### TAHAWY FX conversion boundary

- `tahawy-fx-conversion.ts` contains pure BigInt conversion helpers accepting a frozen rate and source/target minor digits. They preserve exact remainders in the exact variant and validate basic currency/digit/rate shape.
- The input has no precision-release identity, and the helper itself does not validate quote provenance, freshness, provider rights, source/target activation or payment authorization. Its tests prove arithmetic only.
- This legacy/internal helper is not an approved implementation of the newly clarified product-display FX requirement. Do not call it from checkout, commission, reserve, settlement, payout, reporting or TAHAWY issuance flows. No production caller or activation was established by this targeted review; its presence alone is not evidence of active use.
- Product-display FX must instead be a separately authorized, read-only quote model: preserve original merchant price as authoritative; attach display-only quote provenance and freshness; calculate only a clearly labelled indicative customer-currency equivalent; and fail back to original price when unsupported or stale. It must have no write path to financial conversion history or transaction/ledger state.

### Required acceptance tests before display activation

1. Test provider-response authentication and source/pair/legal-rights configuration at the ingestion boundary; an allowlisted source label alone must never authenticate a payload.
2. Test the complete display quote record, including source, pair, rate, method, observation/effective time, fetch time, freshness and immutable provenance.
3. Prove that rendering or refreshing a display quote cannot mutate product price, checkout total, order currency, commission snapshot, reserves, accruals, wallets, settlement, Budget Surplus or financial reports.
4. Prove stale, missing, unsupported, malformed and legally unapproved quotes render only the original merchant price.
5. Keep TAHAWY FX conversion outside the product-display architecture unless a separate owner decision and legal/accounting design explicitly authorize a distinct use.

**Status:** pure validator/converter contracts and their test boundaries inspected. Documentation-only; no provider, API, quote ingestion, display UI, financial conversion, TAHAWY conversion or currency activation changed.


## 31. Currency-conversion SQL write boundary — 2026-11-07

Re-read migrations 0018, 0052, 0073 and 0074, plus the current `currency-conversion-writer.ts` and its SQLite idempotency tests.

### Current database behavior

- Migration 0018 creates immutable `exchange_rate_snapshots` and `currency_conversions`. The conversion table permits `reporting`, `comparison` and `settlement` purpose values and enforces snapshot-pair identity, precision range, amount shape, unique logical identity and immutable update/delete behavior.
- Migration 0052 blocks direct SQL inserts with `purpose='settlement'`. The database does not add an equivalent insert guard for `purpose='reporting'` or `purpose='comparison'`.
- Migration 0073 enforces canonical reference identity. Migration 0074 validates optional TAHAWY FX snapshot metadata against the referenced snapshot; neither migration establishes a product-display-only quote boundary.
- The application writer rejects reporting before database access and rejects settlement. It still supports immutable `comparison` writes. Its own comment says no production product-display caller is approved or identified.
- Consequently, the reporting prohibition is currently enforced by the application writer, not by the SQL boundary. A direct SQL writer can still insert a new reporting conversion despite the application-level fail-closed behavior. Comparison-purpose writes are also still technically permitted through the writer and SQL schema.

### Required hardening before display-only FX is considered complete

1. Add a forward-only SQL guard that rejects new `reporting` and `comparison` inserts into the legacy financial `currency_conversions` table, while preserving already stored historical rows and their immutability. Do not rewrite or delete historical records.
2. Keep `settlement` fail-closed. Do not create a new purpose value to represent product-display quotes in this legacy table.
3. Create a separate read-only product-display quote contract and storage/read model only after source rights, provider authenticity, pair coverage, precision provenance and freshness are approved.
4. Extend SQLite tests to prove direct SQL cannot insert any newly prohibited financial/reporting/comparison conversion, that historical rows remain readable and immutable, and that no rejected insert creates downstream financial effects.
5. Update writer tests to prove every legacy financial-purpose write is rejected before database access. Keep historical retry/read behavior explicitly separate from write behavior.

**Status:** direct SQL/application boundary mismatch confirmed from migrations and writer source. This is a documented hardening requirement; no migration or runtime behavior changed in this audit.


## 32. Implemented legacy FX conversion write shutdown — 2026-11-07

Implemented the SQL-level hardening identified in section 31.

### Change

- Added forward-only migration `0158_legacy_currency_conversion_writes_fail_closed.sql`.
- The migration rejects every new `reporting` or `comparison` insert into legacy `currency_conversions`, regardless of whether the insert originates in the application writer or direct SQL.
- Existing rows are not rewritten, deleted or reclassified. Existing immutability triggers remain in force, and historical rows remain queryable.
- The existing independent `settlement` insert guard remains unchanged.
- No new purpose value or product-display quote table was introduced. The product-display quote architecture remains a separate future implementation and is not activated.

### Test changes

- Added `tests/currency-conversion-write-guard-migration.test.ts`. It builds the schema through migration 0157, inserts representative legacy reporting and comparison rows, applies 0158, then verifies both historical rows remain readable and immutable; new direct SQL inserts for both purposes fail; and settlement remains independently blocked.
- Existing conversion-writer and SQL-idempotency suites intentionally run against the pre-0158 schema. They preserve regression coverage of the legacy writer's historical behavior and must not be interpreted as evidence that comparison/reporting writes remain available in the current migrated schema.
- The new migration-specific suite is the current-schema acceptance test for the shutdown boundary.

### Scope and remaining work

- This change blocks the legacy financial conversion table at the database boundary. It does not authenticate any FX provider, approve source licensing, create a product-display quote service, or enable foreign-currency product display.
- The application writer still contains its legacy comparison-purpose implementation. The new SQL trigger is the final persistence barrier on the current schema; an additional application-level early rejection can be considered separately after the legacy writer's regression suite is cleanly split into historical-read and current-write contracts.
- No orders, commission allocations, reserves, accruals, wallets, TAHAWY balances, settlement records or historical FX rows were modified by this migration.

**Status:** migration and migration-specific tests committed. CircleCI verification is pending until the branch check reports a result.


## 33. Application-layer shutdown of legacy FX conversion writes — 2026-11-07

Completed the application-level defense-in-depth follow-up to section 32.

### Change

- `persistCurrencyConversion` now rejects both `reporting` and `comparison` purposes before any database lookup or write.
- The error directs future product-display work to a separate read-only quote model; the legacy financial conversion writer is no longer an implementation path for customer-facing display FX.
- The historical lookup function remains available for immutable legacy records. Existing historical rows and the SQL migration 0158 boundary are unchanged.
- Settlement remains excluded and continues to be blocked independently at the SQL boundary.

### Regression test

- Added a database double whose `prepare()` throws if called, then verified a comparison-purpose write is rejected before database access.
- Existing historical writer/idempotency fixtures remain deliberately pinned to the pre-0158 schema; they test legacy behavior and do not authorize current writes.
- Migration 0158 remains the current-schema direct-SQL guard.

### Status and scope

Application and test changes committed. No FX provider, quote ingestion, display UI, precision registry, currency activation, order, commission, reserve, wallet, TAHAWY or settlement behavior was introduced or changed. CircleCI status must be checked for the resulting branch head before treating this change as verified.


## 34. Current storefront price-display and foreign-currency activation boundary audit — 2026-11-07

Inspected `src/routes/index.tsx`, `src/routes/dashboard.tsx`, `src/lib/api/commerce.functions.ts`, `merchant-listed-price.ts`, and the currency conversion helpers.

### Current product display

- Public `listProducts` returns the stored `price_minor` and `currency` fields unchanged. It does not query FX snapshots, call a conversion helper, or calculate a customer-currency equivalent.
- The public storefront formatter uses native `Intl.NumberFormat` only for EGP. For any other currency it displays the raw minor-unit amount and explicitly labels precision as undocumented. This is not a valid customer-facing foreign-currency display implementation.
- The merchant dashboard uses the same fail-closed presentation for non-EGP values. It does not convert them.
- No isolated display-quote reader, provider ingestion, FX cache, or product-display conversion call was found in the inspected storefront/API paths.

### Current transaction currency gate

- Product creation currently writes `EGP` as the product currency and converts the entered major amount using two decimal places.
- Order placement explicitly rejects products whose currency is not EGP before stock reservation, with a message that commission orders are not activated for that currency until precision is approved.
- The order path preserves the merchant-listed price as gross basis and computes the buyer-paid 250bp commission separately. No FX conversion is part of checkout or commission arithmetic.

### Required work before the owner's display-only FX requirement is considered implemented

1. Complete provider authenticity, source licensing/reuse rights, pair coverage and legal clearance. No provider is currently approved.
2. Complete an authoritative, immutable precision release and owner activation decision before enabling foreign-currency product entry or transaction currency.
3. Design a separate display-only quote record/read model. It must retain source, pair, rate, direct/inverse/cross method, observation/effective timestamp, fetch timestamp, freshness and provenance.
4. Change the storefront formatter to show the original merchant price as authoritative and, only when a valid fresh quote exists, a clearly labelled indicative equivalent in the customer's selected display currency. Unsupported, missing, stale or unapproved quotes must show the original price only.
5. Add tests proving the display quote path cannot modify product price, checkout totals, order currency, commission snapshots, reserves, accruals, wallets, settlement, Budget Surplus or financial reports.

**Status:** storefront and transaction boundaries audited; documentation-only. No UI, FX provider, quote model, product currency, precision registry or foreign-currency activation changed.


## 35. Customer display-currency preference dependency — 2026-11-07

The owner's display requirement is an indicative equivalent in the customer's country currency, not a change to the transaction currency.

- The inspected storefront currently has Arabic/English language selection, but no identified customer display-currency preference or country-to-currency profile field in the product-listing contract.
- Language or locale must not be treated as proof of residence or currency preference. An Arabic interface does not imply EGP, and an English interface does not imply USD.
- Before customer-facing FX display is activated, the product design must define a verified source for the customer's display currency (for example, an explicitly selected profile preference with a clear fallback). Do not infer it from IP geolocation or browser language.
- This preference controls presentation only. It must never overwrite the merchant's listed currency, checkout/order currency, commission currency, ledger currency, settlement or payout currency.
- If no display currency is known, or no approved fresh quote exists, show the original merchant price only.

**Status:** dependency identified and documented. No profile field, geolocation, currency selector, FX lookup or transaction behavior changed. The exact preference/fallback UX remains an architecture decision for the later display feature phase.


## 36. Fail-closed storefront formatting for unapproved foreign-currency prices — 2026-11-07

Implemented a display-safety correction following section 34.

### Change

- Added `format-merchant-listed-price.ts` as the shared formatter for customer storefront product prices and merchant product-price views.
- EGP remains formatted from its active two-decimal minor-unit convention.
- Any non-EGP product price now renders a clear localized “price unavailable until currency precision is approved” message. The raw foreign minor-unit integer is not shown as though it were a major-unit price.
- Invalid/non-positive/unsafe price amounts also fail closed as unavailable.
- The merchant's stored amount and currency are not changed. Historical order amount formatting is unchanged.

### Tests

- Added `tests/format-merchant-listed-price.test.ts` for EGP major-unit formatting, Arabic/English foreign-currency suppression, and malformed amount rejection.
- The formatter is presentation-only and performs no FX lookup or database access.

### Scope

No foreign-currency product creation, checkout, quote conversion, FX provider, customer currency preference, precision registry, order, commission, reserve, wallet or settlement behavior was enabled or changed. CircleCI success is confirmed for the implementation commit and its branch ancestry: https://app.circleci.com/workflow/4640a893-68e0-4ca2-b290-b61461b491f5/job/055c05cf-7c1e-4e19-87ef-62860bdb7f6f.


## 37. Ledger-level precision provenance gap audit — 2026-11-07

Read the current definitions of migrations 0064, 0068, 0069, 0071, 0072, 0074, 0122, 0123, 0153 and 0154. This is a targeted schema-contract audit, not a claim that every migration or runtime writer has been exhaustively reviewed.

### Existing currency and precision facts

- `commission_allocations` is the root for commission currency and integer minor-unit amounts. The current buyer-paid order snapshot migration 0153 hardcodes EGP and its 250bp invariants; migration 0154 binds allocations to the order currency and snapshots. No authoritative precision-release identity is stored.
- `referral_tree_rewards` and `transaction_referral_rewards` store currency and integer `amount_minor`, and migration 0064 requires child reward currency to match the parent allocation. They do not snapshot minor digits or a precision release.
- `commission_component_accruals` and `budget_surplus_tahawy_entries` store TAHAWY text amounts and currency, with exact matching to allocation currency/rule/split values. They do not store source precision digits or a precision release.
- `association_reward_tahawy` stores currency and exact TAHAWY amount, and validates currency/rule/allocation association. It does not store minor digits or a precision release.
- `referral_tree_rewards.amount_tahawy` was added separately in migration 0071; the row still lacks precision-release provenance.
- `tahawy_aggregation_book_entries` is the strongest existing source-context snapshot: it records source amount, source currency, source minor digits, optional FX snapshot identity and metadata, and requires reversals to match the original context. Migration 0074 verifies the referenced FX snapshot metadata. It still does not pin the source minor digits to an immutable approved precision release, so the recorded digit count is a fact supplied by the writer, not independently authenticated registry evidence.
- `commission_referral_settlements` and `commission_reserve_reclassifications` retain currency and exact minor-unit amounts and conserve the referral reserve, but inherit the allocation's currency context and do not independently snapshot precision provenance.

### Consequence

Currency-equality guards and immutable integer amounts protect consistency within the current EGP-only transaction gate; they do not prove that a future foreign-currency amount uses the correct minor-unit scale. Adding a release ID only to the order would be insufficient: every child entitlement and currency-sensitive TAHAWY source/reversal context must be tied to the same immutable precision tuple.

### Required additive contract before any foreign-currency activation

1. Introduce an immutable, licensed precision release and per-currency entry, plus a separate owner-approved activation record. Do not import an unlicensed source or treat current `Intl` results as accounting authority.
2. Add a precision tuple to new transaction roots: `currency_code`, `minor_digits`, and `precision_release_id`. For buyer-paid orders, preserve every 250bp/payer/split invariant in 0153 and preserve allocation/order equality in 0154.
3. Extend each newly created commission allocation, referral reward, component accrual, Association reward, reserve/reclassification and TAHAWY source claim/reversal to carry or provably inherit the exact same tuple. SQL guards must reject mismatched child tuples, not merely mismatched currency codes.
4. Preserve legacy rows with unknown provenance as `legacy_unknown`. Do not backfill precision-release IDs from current `Intl`, CLDR, inferred currency defaults, or today's registry.
5. Add populated-database migration tests for legacy rows, new release snapshots, mismatched child precision, release rotation, exact reversal matching, immutable historical facts and foreign-key integrity.
6. Keep FX quote identity entirely separate from precision release identity. A display quote must never be accepted as proof of accounting precision or alter any ledger.

**Status:** documentation and schema evidence audit only. No schema migration, registry import, release activation, backfill, payout, settlement or transaction-currency change was made.


## 38. Price formatter currency-code validation hardening — 2026-11-07

The shared storefront/merchant price formatter now rejects currency identifiers that are not exactly three uppercase ASCII letters before formatting or displaying them. Invalid identifiers are not echoed into the UI. Regression coverage includes lowercase and markup-shaped input.

This is presentation input validation only; it does not establish that a syntactically valid code is approved for commerce, nor does it enable foreign-currency pricing or FX display.


## 39. Consolidated current-state correction — 2026-11-07

This section supersedes earlier statements in this document that the comparison-purpose writer remains available, that direct SQL reporting/comparison inserts remain possible, or that the storefront still renders raw foreign-currency minor-unit values.

- The application conversion writer rejects both `reporting` and `comparison` before database access.
- Migration 0158 rejects direct SQL inserts for both purposes. Existing historical conversion rows remain immutable/read-only.
- The storefront and merchant dashboard use the shared fail-closed merchant-listed-price formatter. EGP remains on the current two-digit display convention; unapproved non-EGP amounts are suppressed rather than shown as raw minor-unit integers.
- This formatter is not an FX quote path and does not establish ISO currency assignment or financial precision.
- Product creation and order placement remain EGP-only. Migration 0153 retains its EGP-specific order-insert and fulfillment guards; migration 0154 retains order/allocation currency equality.
- The only permitted future FX purpose is an indicative secondary product-price display in an explicitly selected customer display currency. No approved provider, quote cache/read model, ingestion, or customer display-currency preference is implemented.
- A future display quote must not use `currency_conversions`, `exchange_rate_snapshots` financial conversion writers, or TAHAWY FX helpers. It must not affect checkout, order snapshots, commissions, reserves, wallets, reports, settlement or payout.

The older audit sections remain historical evidence of what was found at their respective checkpoints. This consolidated status controls current implementation interpretation. No foreign-currency transaction activation, registry seed, provider integration, historical rewrite or deployment is authorized.


## 40. Follow-up repository audit — precision helper, active EGP gates, and migration inventory — 2026-11-07

Read-only inspection of the active branch after the source/rights comparison confirms:

### Runtime currency precision helper

- `src/lib/commerce/currency-minor-units.ts` implements `getCurrencyMinorDigits` by consulting the executing runtime's `Intl.supportedValuesOf("currency")` and `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`.
- This is runtime ICU/Intl metadata, not a pinned SIX/ISO release, not a project-owned immutable registry, and not an auditable source release. Its comment describing the result as “ISO currency minor-unit metadata” overstates the evidence available to the application.
- The inspected production commerce API file does not import this helper. Its visible direct consumer is the unit test `tests/currency-minor-units.test.ts`, which proves runtime behavior for USD/JPY/KWD and malformed/unsupported inputs, not accounting-source authenticity or release reproducibility.
- Do not use this helper to activate foreign-currency products, orders, commissions, TAHAWY source precision, or ledger entries. Do not interpret passing tests as registry approval.

### Current product/order gates

- `src/lib/api/commerce.functions.ts` validates merchant product price with two digits and writes `currency='EGP'` explicitly. It does not accept a client-supplied currency or precision release.
- The order path validates the stored product currency is exactly EGP before stock reservation and commission calculation. This remains the transaction safety gate.
- TAHAWY aggregation-choice creation separately rejects non-EGP source currency and snapshots `source_minor_digits = 2`. The source precision release identifier is not currently captured; this is a known provenance gap, not permission to infer a registry release.
- The storefront and merchant dashboard both import the shared `formatMerchantListedPrice` helper. EGP is formatted as two-digit major units; non-EGP amounts are suppressed behind an unapproved-precision message. Neither view retrieves an FX quote or converts the amount.

### Migration inventory

The active branch's migrations directory currently contains 148 SQL files. Currency-related lineage includes 0018, 0021, 0022, 0023, 0025, 0050, 0052, 0073, 0153, 0154, and 0158. Existing numbering anomalies and the rule against reusing historical prefixes remain as recorded in Section 24.

- Migration 0050 enforces only three-letter uppercase currency-code shape; it does not provide an allowlist or precision authority.
- Migration 0153 remains the EGP-only buyer-paid 250bp snapshot gate.
- Migration 0154 remains the currency-equality guard between orders and allocations and must be preserved for every future currency.
- Migration 0158 blocks new SQL inserts for retired reporting/comparison FX purposes while preserving historical rows.

### Audit conclusion and next safe action

No production currency registry or foreign-currency activation path is present. The current EGP-only transaction boundary is internally consistent at the inspected application entry points and remains reinforced by migration 0153. The next safe engineering task is to reconcile the precision-helper wording and tests with the documented “presentation metadata only / not accounting authority” boundary, then finish the per-ledger provenance matrix. Do not alter transaction behavior, schema, or historical rows until the licensing and registry contract is approved.

**Evidence status:** source and migration inspection only. No local Bun tests were run in this audit; no production data, migration, or deployment was changed.


## 41. TAHAWY source-ledger precision provenance audit — 2026-11-07

This section records the schema and runtime evidence inspected in the active branch. It does not change the existing no-issuance/no-cash-settlement gates.

### Existing source facts and controls

| Ledger / source | Existing immutable facts and controls | Precision provenance gap |
|---|---|---|
| Commission component accruals (`0068_exact_tahawy_component_accrual_ledger.sql`) | Allocation/order/component, exact TAHAWY decimal text, currency, rule version, status and idempotency; insert must match the allocation snapshot; facts immutable | No minor-digit or precision-release snapshot |
| Association TAHAWY rewards (`0069`, `0076`, `0118`) | Allocation/order/merchant/product, exact amount, currency/rule, eligibility snapshot; fulfilled-order/pool checks; exact aggregate reward-plus-surplus cap using decimal-string arithmetic; payout states fail closed | No minor-digit or release ID; association pool currency is checked, but accounting precision source is not identified |
| Referral-tree TAHAWY rewards (`0071`) | Existing reward identity plus exact TAHAWY amount; amount immutable; linked to the commission allocation and currency | No minor-digit or release ID on the reward row |
| TAHAWY aggregation book (`0072` onward) | Source entitlement identity, exact source amount, source currency, source minor digits (0–4), optional complete FX evidence tuple, immutable claim/reversal, exact source-owner/amount/currency checks, fulfilled-order requirement, held-source reservation, one claim and one reversal, and no payout/issuance | Stores `source_minor_digits` but not `precision_release_id`; runtime currently hardcodes 2 only after the source is proven EGP |
| TAHAWY Budget Surplus | Exact amount, currency and component/reason; allocation currency match; immutable entries; Association pool cap | No minor-digit or release ID |

### Important distinctions

1. The aggregation book's `source_minor_digits` is not a self-authenticating precision source. Its current runtime assignment of 2 is bounded by the explicit EGP-only check; do not generalize it to foreign currencies.
2. The source entitlement tables preserve currency and TAHAWY amounts but do not independently prove which precision release governed the underlying source amount.
3. Commission allocations and orders have existing currency snapshot/equality protections. Those must be extended with a precision-release tuple only through a separately reviewed forward migration; do not weaken migration 0153/0154 or rewrite existing snapshots.
4. The FX columns in the aggregation book are legacy optional evidence fields. Under the current owner decision, FX must not be used to value or aggregate TAHAWY, commissions, reports, wallets, reserves, settlement or payout. New aggregation claims should keep the entire FX tuple NULL. Historical FX evidence, if any, remains immutable and must not be replayed.
5. The exact Association pool-cap triggers are valuable independent controls. Their decimal-string implementation must be preserved; SQLite INTEGER/REAL casts are not safe substitutes for arbitrary-precision TAHAWY values.

### Required forward-only provenance design

Before any foreign-currency transaction activation, a future migration design must decide whether to:
- add a nullable precision-release reference to each newly created transaction/source snapshot and its downstream TAHAWY/accrual children;
- backfill no historical release identity, explicitly marking old rows `legacy_unknown` in a separate auditable classification if needed;
- require new EGP rows to reference an approved EGP precision release once such a release exists;
- enforce equality of `currency_code`, `minor_digits`, and `precision_release_id` from product to order, allocation, component accrual, referral reward, Association reward, TAHAWY aggregation claim/reversal, and relevant surplus entry;
- preserve the exact amount/currency/owner/fulfilled/held/reservation/immutability/pool-cap guards already present.

Do not implement this migration until the SIX/ISO rights question or an alternative rights-cleared source is resolved, the release/activation schema is approved, and the owner confirms the legacy-history treatment. No data migration, source seeding, or activation is authorized by this audit.

**Evidence status:** GitHub source and SQL migration inspection only. No local test execution or production database access was performed.


## 42. Enforce FX-free TAHAWY aggregation claims at the SQL boundary — 2026-11-07

The earlier source-ledger audit found that the aggregation-book schema still permitted a new claim to attach a complete FX snapshot, even though the current owner policy limits FX to indicative product display and excludes TAHAWY valuation/aggregation. Runtime code already rejects non-EGP source entitlements, but the database boundary did not independently reject FX metadata.

### Forward-only guard added

- Added migration `0159_tahawy_aggregation_new_claims_no_fx.sql`.
- New `claim` inserts are rejected if any of the five legacy FX evidence fields is non-NULL: snapshot ID, rule version, rate source, effective timestamp, or context.
- Existing rows are not updated, deleted, or replayed.
- The trigger deliberately does not block `reversal` entries, so a separately validated exact compensating reversal of a historical FX-bearing claim remains possible.
- Existing source-owner, source-amount, source-currency, held-state, fulfilled-order, idempotency, immutability and compensation guards remain in place.

### Regression test change

- Replaced the old test that treated a newly inserted USD/EGP reporting FX snapshot as an acceptable TAHAWY aggregation claim.
- The replacement test checks that both a complete FX tuple and a partial FX context are rejected for new claims, and that no aggregation-book row is inserted.
- This aligns the SQL contract with the owner's current FX-only-for-product-display decision. The test is source evidence until CircleCI reports its result; no local Bun execution is claimed.

**Evidence status:** migration and regression test committed to the active branch. CircleCI [0mverified success for commit `5d5544be28b9c815141881abc84e7e415cd07829`: https://app.circleci.com/workflow/b12ead5d-b901-4ab6-b608-7ec8c570bf62/job/bda2563b-603e-4f2a-9739-10dfb97b5e1a. The migration directory now has 149 SQL files; 0159 is the next forward-only migration after 0158. Historical records remain untouched.


## 43. Runtime currency-format metadata naming hardening — 2026-11-07

The runtime `Intl` helper had no production caller in the inspected commerce API, but its exported name `getCurrencyMinorDigits` could be mistaken for an approved accounting-precision service. The export is now named `getRuntimeCurrencyFractionDigits`, its test suite describes the output as runtime formatting metadata rather than ISO/accounting authority, and the retired conversion writer's import/call sites were updated to the new name so the refactor remains type-consistent. The writer still rejects all new reporting/comparison writes before database access. The helper's fail-closed behavior is unchanged.

This is a naming/scope clarification only. It does not create a registry, enable any currency, or change product/order/commission calculations. Repository source inspection identified the test as the only consumer in the active-branch files reviewed; the CI result for the final rename/test commit is tracked separately.


## 44. Migration 0159 historical-row preservation regression — 2026-11-07

Added a migration-focused regression in `tests/schema.test.ts` using a minimal SQLite fixture with a pre-existing FX-bearing TAHAWY claim.

The test applies migration 0159 after inserting that historical row, then asserts:
- the historical claim remains byte-for-byte equivalent at the selected column/value level;
- a new claim with any FX evidence is rejected;
- a new claim with all FX fields NULL remains permitted;
- a reversal carrying legacy FX context is not blocked by the new-claim-only trigger.

This complements the full `tests/tahawy-aggregation-book.test.ts` suite, which applies the complete ordered migration set and tests complete and partial FX evidence rejection. It specifically covers the forward-only migration's historical preservation boundary.

**Evidence status:** regression committed in `tests/schema.test.ts`. CircleCI passed on the migration-focused test commit `ed1c6d7cf9aa9a4e2f1ad5033719bb38c75226ea` (https://app.circleci.com/workflow/74fea19f-d84f-4e0d-a15e-492712a3d253/job/f64ad013-04e4-41dc-8a11-bd73fa2afae9). The subsequent documentation commit `feed8aed41d623e4c87df52609d47fbeda1bf13f` also passed CircleCI (https://app.circleci.com/workflow/1442fd5e-aeef-4fce-8b37-ea10205e53ac/job/679ac5a8-df16-4a37-920c-8b809073c131). The helper rename and retired-writer import correction passed CircleCI on `47166d9cf94df02de90c0c715446e490d53d9f35` (https://app.circleci.com/workflow/2759536c-4b33-410b-9ee1-11c0daa202a2/job/85b6c5fb-b34d-4cb6-803c-dfd1f8630294). No local Bun test execution is claimed.


## 45. Legacy TAHAWY FX arithmetic helper scope warning — 2026-11-07

A review of `src/lib/commerce/tahawy-fx-conversion.ts` found pure cross-currency TAHAWY arithmetic helpers and a dedicated math test suite. These helpers do not themselves fetch quotes or write ledgers, but their existence can be mistaken for an approved TAHAWY conversion capability.

- Added explicit `@deprecated` policy documentation to the module: TAHAWY FX conversion is not permitted; the only contemplated FX use is indicative product-price display.
- The arithmetic tests remain mathematical regression tests only. They do not approve a production call site, FX source, TAHAWY valuation, or financial conversion.
- The inspected `recordMyTahawyAggregationChoice` runtime path remains EGP-only, hardcodes the current EGP two-digit policy after checking the source, and inserts all FX fields as NULL. Migration 0159 independently blocks any FX-bearing new claim.
- No helper behavior or historical row was changed in this documentation-only deprecation.

**Evidence limitation:** this was a targeted source inspection, not a full repository-wide call-graph proof. Before deleting the helper or treating it as unreachable, a complete import/reference audit is still required.


## 46. Financial-ledger currency precision provenance matrix — 2026-11-07

A focused schema review of migrations 0063, 0064, 0068, 0069, 0071, 0072, 0153 and 0154 confirms the following current-state boundaries:

| Record family | Currency / precision evidence present today | Missing for a future multi-currency release |
| --- | --- | --- |
| `orders` and buyer-paid 250bp snapshot | Order currency plus immutable rate/payer/split/amount snapshots; migration 0153/0154 explicitly require EGP for new ordinary orders | Immutable precision release identity and approved precision-entry identity |
| `commission_allocations` | Currency, gross/commission minor amounts, rule versions and immutable buyer-paid order linkage | Precision release identity; a defensible digits snapshot attached to the same immutable order/allocation tuple |
| `referral_tree_rewards` and `transaction_referral_rewards` | Currency matches allocation; minor-unit amount, attribution and rule snapshots are immutable; TAHAWY extension preserves exact amount | Precision release identity and explicit digits provenance inherited from the allocation |
| `commission_component_accruals` | Exact TAHAWY text amount, currency, rule version, allocation/order linkage and exact allocation-snapshot match | Precision release identity and explicit digits provenance |
| `association_reward_tahawy` | Currency and rule match allocation; exact amount and eligibility snapshot; payout remains blocked | Precision release identity and explicit digits provenance |
| `budget_surplus_entries` / `budget_surplus_tahawy_entries` | Currency must match allocation; minor-unit or exact TAHAWY amount; caps/conservation and immutability guards | Precision release identity and explicit digits provenance |
| `tahawy_aggregation_book_entries` | Source currency and `source_minor_digits` are snapshotted and reversal must match the original claim; migration 0159 blocks FX evidence on new claims | Precision release identity; source precision is a numeric value without an authenticated release reference |

### Interpretation and implementation boundary

1. This is a provenance gap inventory, not evidence that current EGP-only order processing is accepting foreign currencies. The current ordinary-order snapshot gate remains EGP-only.
2. Existing currency equality, immutable amount/rule/attribution snapshots, TAHAWY exactness, Association eligibility, reserve caps, referral conservation and payout fail-closed guards remain required and must be extended rather than replaced.
3. A future approved precision release must be bound at the transaction root (product/order/allocation as applicable) and propagated consistently to every child entitlement, reserve, reward and aggregation claim. Child rows must not independently infer digits from runtime `Intl`, CLDR, a current registry, or the currency code alone.
4. Historical rows without release evidence remain `legacy_unknown`; do not backfill a fabricated release ID or derive historical digits from today's metadata.
5. Do not add release-ID columns, seed a registry, enable foreign-currency orders, or relax the EGP guards until source rights/legal clearance and the owner-approved precision-release contract are complete. A separate migration plan and populated-database tests are required before any schema change.

**Evidence status:** schema/source inspection only; no schema or runtime behavior changed by this section. No claim is made that multi-currency precision provenance is implemented.


## 47. Retired conversion-writer dead-code and regression-test alignment — 2026-11-07

The final write guard in `persistCurrencyConversion` rejected every supported legacy purpose before database access, but the function still contained the former retry/precision/insert implementation after that unconditional rejection. That unreachable block retained a runtime `Intl` precision dependency and obscured the actual fail-closed contract.

- Removed the unreachable legacy write/retry/precision/insert body and its now-unused runtime precision helper import.
- Kept the explicit runtime rejection for reporting, comparison, settlement, and unsupported purposes.
- Preserved `findExistingCurrencyConversionForRetry` as a read-only lookup for historical conversion evidence; it validates the immutable source identity and referenced snapshot pair without creating or updating rows.
- Replaced stale writer tests that expected new comparison writes, retries, or inserts with tests for pre-database rejection and historical read-only lookup behavior.
- SQL-level migration 0158 coverage remains in `tests/currency-conversion-write-guard-migration.test.ts`; this test suite does not bypass the current schema guard to authorize new writes.

**Evidence status:** implementation cleanup commit `298ae6066093be15c4e787281a8135d12a519ae8` passed CircleCI. The focused test rewrite commit `fc6ec161abb5c36c6da8dbca9d8b19d5ced346f3` passed CircleCI. The follow-up fixture-completeness-only commit `c7bed336eed41d4c20bc1c9d9137b7ac1c3b2956` subsequently passed CircleCI (`https://app.circleci.com/workflow/6e1013d2-a547-4a86-b38b-65f744e48c65/job/43a8d6a7-9e1d-4161-bfd5-79774ec71357`). No local Bun execution is claimed.


## 48. Precision-release tuple terminology reconciliation — 2026-11-07

The architecture documents previously used both `currency_definition_release_id` and `precision_release_id` for the same proposed immutable precision-release reference. This was a documentation naming inconsistency, not an existing database column or implemented registry.

**Canonical proposed field name:** `precision_release_id`.

The canonical transaction precision tuple is:

`currency` + `currency_minor_digits` + `precision_release_id`

The older `currency_definition_release_id` wording in `CURRENCY-PRECISION-CONTRACT.md` has been replaced. This is a naming clarification only; no migration, schema column, registry, data backfill, or activation was created. Historical records without an authenticated release remain `legacy_unknown`.


## 49. Repository test-suite stale FX assertion audit — 2026-11-07

A repository-wide scan of the checked-in `tests/*.test.ts` files for the retired writer/service and former runtime precision helper found one stale static assertion in `tests/commerce-security.test.ts`. It still expected the disabled fulfilled-order reporting service to retry historical conversions and resolve source/target digits through the former `getCurrencyMinorDigits` helper.

- Replaced that assertion with the current contract: the service throws immediately and contains no historical retry lookup, runtime precision helper, database query, conversion table, or rate-snapshot access.
- The separate API endpoint test continues to assert no order lookup, no DB acquisition, and no financial conversion writes.
- The writer-specific suite now covers reporting/comparison pre-DB rejection, settlement/unknown-purpose rejection, and read-only historical lookup only.
- The full scan found no other test-file references asserting that the retired reporting service or new comparison/reporting writes remain operational. The runtime precision helper remains tested only as diagnostic metadata.

**Evidence:** commit `6798ced70dec4994c7441ee70fa7e9f74bf811df` passed CircleCI: https://app.circleci.com/workflow/e9ccad1a-c487-4cab-8645-a3ff5354162c/job/03898331-3c4d-4914-9e3f-079e4cfa49d0. No local Bun test execution is claimed.


## 50. TAHAWY aggregation SQL currency gate gap — planned forward-only correction — 2026-11-07

A follow-up review compared the application claim writer with the database claim triggers.

- `recordMyTahawyAggregationChoice` rejects every source currency other than EGP and snapshots `source_minor_digits = 2` after the EGP check.
- Existing SQL trigger `0075` verifies that a claim matches a beneficiary-owned entitlement and its exact currency, while `0119` verifies the source minor amount. Neither independently restricts a new claim to the currently activated EGP/two-digit commerce currency.
- Migration `0159` blocks FX evidence on new claims but does not enforce the EGP/two-digit gate. A direct SQL caller with a matching legacy foreign-currency entitlement could therefore bypass the application-only restriction.

**Implemented:** migration `0160_tahawy_aggregation_new_claims_egp_precision_only.sql` adds a `BEFORE INSERT` trigger limited to `entry_kind='claim'`, requiring `source_currency='EGP'` and `source_minor_digits=2`. Migration 0159 remains unchanged. The new restriction does not apply to reversals and does not rewrite historical claims.

**Regression coverage:** `tests/tahawy-aggregation-book.test.ts` proves a matching USD source claim is rejected, EGP with three digits is rejected, and an exact reversal of a historical USD claim remains possible after 0160. `tests/schema.test.ts` proves a pre-existing USD claim remains unchanged, new USD and EGP/3 claims are blocked, new EGP/2 claims are accepted, and reversals are not blocked.

**Evidence:** CircleCI passed for the migration commit `c826868da1b4b619c5e094313f1aaad1bfbce0ad`, the source-currency mismatch test adjustment `0b29b41d84716d475f841bfed83c6c97e15cba91`, the full-book SQL gate tests `27407d12fafed82a2f5edca2116869d4ea09f4e8`, the populated-schema test `73b66cdcd2f1778b3ad432015184ffc234ea4f39`, and the historical foreign-claim reversal test `fdf30ebb378f1808f4970e5735e7ae7e2d7a5eb7` (https://app.circleci.com/workflow/eae63f04-d982-415d-a46d-8adac0c87b57/job/51b4ece0-004b-46ae-97ad-329e7e73ced5).

This closes the application/SQL policy mismatch and does not authorize foreign-currency commerce, FX valuation, payout, or currency activation. No local Bun test execution is claimed.


## 51. Migration directory inventory refresh after 0160 — 2026-11-07

Recomputed the migration inventory from the current branch rather than carrying forward the earlier 0157 ceiling.

- SQL migration files: **150**
- Highest migration prefix: **0160**
- Existing duplicate prefixes remain: `0116` (2), `0117` (2), `0118` (3), `0119` (2), `0122` (2), `0123` (2).
- Missing prefixes through 0160: `0054` and `0137`–`0152`.
- The migration runner sorts filenames lexicographically. Existing duplicate filenames are distinct and must not be renamed or consolidated as part of this currency work.

Migration 0160 was added as a new unique filename after 0159. Do not backfill missing prefixes, reuse duplicate prefixes, renumber historical migrations, or change migration ordering. This inventory refresh is documentation only.


## 52. EGP-only product and order entry regression assertions — 2026-11-07

Added source-contract regression assertions in `tests/commerce-security.test.ts` for the current transaction boundary:

- Product creation validates the price using the active two-digit EGP scale and hardcodes `currency='EGP'`; the client cannot submit a currency override.
- Order placement checks `product.currency === 'EGP'` before merchant-price calculation, buyer-commission calculation, the stock-claim SQL statement, and the atomic order batch. A foreign-currency product therefore cannot reserve inventory through the normal order API.
- Existing migration 0153/0154 tests continue to enforce the EGP buyer-paid commission snapshot and allocation linkage at SQL level.

**Evidence:** the order-gate regression commit `9c700356943de606882240a33228b329274c8810` passed CircleCI (https://app.circleci.com/workflow/e728a0cd-3311-46ce-bbf4-d9b6e87ae73d/job/22e3af9d-7412-40a6-828a-9bc9e964c078). The additional product-creation assertion was included in test commit `bff1ac9a8d83f3116be6dd591b5365195b5ca8f7`, which also passed CircleCI (https://app.circleci.com/workflow/88ab7a3a-6e66-4018-91a8-4759b4cba9bf/job/6a322723-f87c-4946-a69f-ebeea72d7609).


## 53. Legacy conversion idempotency helpers marked non-production — 2026-11-07

After the retired writer was reduced to a permanent fail-closed boundary, `src/lib/commerce/currency-conversion-idempotency.ts` no longer has an approved production write path. Its former retry and snapshot-validation helpers remain relevant only to historical compatibility tests and are not a product-display quote contract.

Added a module-level deprecation warning: do not use these helpers for new financial conversion, settlement, or storefront display. A future display-only quote path must define its own read-only data contract and must not depend on legacy `currency_conversions` identities or writer validation.

This is a scope/documentation safeguard only; no conversion rows, FX snapshots, order records, or financial behavior changed. The module deprecation commit `f911c864edb4fdcdc11dfb5ea3289a9361554140` passed CircleCI (https://app.circleci.com/workflow/a1f8de4e-14fc-4324-ba5e-c45e5b6b8ab5/job/1ae4f406-41b2-4b23-a165-7c26301d5643).


## 54. Legacy FX helper production-callsite audit — 2026-11-07

Audited the complete current src/lib/commerce/ TypeScript module set (45 files), the commerce server-function entry point, and the application route modules that call commerce APIs. The audit searched for direct references/imports to convertTahawy, convertTahawyExact, the legacy conversion-idempotency helpers, the historical retry lookup, the retired conversion writer, and the fulfilled-order reporting conversion service.

- No production callsite was found for convertTahawy, convertTahawyExact, validateCurrencyConversionWrite, assertCurrencyConversionMatchesSnapshot, findExistingCurrencyConversionForRetry, persistCurrencyConversion, or resolveFulfilledOrderReportingConversion in the audited commerce/API/route source.
- The only references found for the legacy arithmetic and idempotency helpers were their own module definitions and dedicated tests. The retired writer's type-only dependency on the idempotency module does not create a runtime write path.
- findExistingCurrencyConversionForRetry remains a historical read-only lookup and is exercised by its dedicated tests; it is not used by the production commerce API or route modules inspected.
- persistCurrencyConversion remains permanently fail-closed before database access. Its regression tests verify rejection of reporting/comparison and unsupported purposes with a database double that throws if touched.
- The legacy TAHAWY FX arithmetic helpers remain deprecated and test-covered; they were not deleted because removal is unnecessary to close the production boundary and would discard useful compatibility tests.

This is a source-callsite audit, not a claim that every file in the repository, external consumer, deployment, or remote runtime was inspected. No source behavior, database row, migration, provider, or deployment was changed by this audit. The branch head at audit time was 47e60b7446f9b36554241992ff75d28dda09b125; its exact-head CircleCI ci/circleci: verify status was success (https://app.circleci.com/workflow/67beb315-8a63-4869-a507-af8b371fb800/job/4b9e4bee-7df8-4fb5-badf-88204a649718).

## 55. Legacy FX selector deprecation and production-callsite boundary — 2026-11-07

A focused import/reference audit covered all 45 current `src/lib/commerce/*.ts` modules and the commerce server-function entry point plus selected application/server route entry points. No imports or calls to the legacy FX method/evidence/source/freshness selectors were found in the audited production commerce/API/route files. This bounded audit does not claim repository-wide, external-consumer, deployment, or remote-runtime coverage.

The following retained helpers are now explicitly marked `@deprecated` as historical/test-only: `fx-conversion-priority.ts`, `fx-conversion-evidence.ts`, `fx-trusted-conversion-evidence.ts`, `fx-source-registry.ts`, and `fx-quote-freshness.ts`. Their old gold-reference/cross-rate selection behavior has not been approved for current product display or financial use. Source-name allowlisting and freshness checks do not authenticate a provider or establish commercial reuse rights. The separate `tahawy-fx-conversion.ts` module was already deprecated under the current owner policy.

No selector arithmetic or runtime behavior was changed in this pass; no provider, quote ingestion, cache, display preference, product/order capability, financial ledger, migration, or deployment was activated. The deprecation is a guardrail against future accidental reuse, not a replacement implementation. Any future product-display quote path must be separately designed, direct-pair-only by default, rights-cleared for the exact pair, explicitly selected by the customer, and read-only with respect to all financial state.


## 56. CBE preferred source for EGP product-display reference — owner direction — 2026-11-07

The owner selected the Central Bank of Egypt (CBE) as the preferred source for the EGP leg of **indicative product-price display only**. This is a source preference, not authorization to ingest or redistribute CBE data commercially.

- Scope is limited to a customer who explicitly selected EGP as display currency and a CBE-published direct foreign-currency/EGP row. CBE does not thereby supply arbitrary customer-currency pairs.
- Keep CBE **Official Exchange Rates** separate from **Average Client Rate in EGP**. Do not merge series, invent a midpoint, reverse a quote, or derive a cross-rate. Select the quote by display-conversion direction: foreign currency → EGP uses CBE Buy; EGP → foreign currency uses CBE Sell. Determine direction from original product currency to the customer's explicit display currency. Respect source units (including per-100-unit quotations).
- Preserve CBE publication date separately from retrieval time. Treat the table as a daily indicative reference, not a live executable quote or a transaction/settlement rate.
- IMF metadata describes CBE official rates as based on the simple average of the interbank rate, indicative for other entities, and published on the CBE website once per business day around 14:00 Cairo time. This does not establish an API, uptime guarantee, or reuse licence.
- CBE automated ingestion, scraping, caching, and commercial/public display remain blocked pending written permission or qualified legal clearance for the exact use and a verified permitted access method.
- No provider code, ingestion, cache, migration, preference field, display conversion, foreign-currency commerce, or financial behavior was activated. If the direct eligible pair is absent, stale, or not rights-cleared, the UI must display the original price and currency only.

References: CBE rates https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates ; CBE average client rates https://www.cbe.org.eg/en/economic-research/statistics/exchange-rates ; CBE disclaimer https://www.cbe.org.eg/en/disclaimer ; IMF metadata https://dsbb.imf.org/sdds/dqaf-base/country/EGY/category/EXR00 .

This closes the source-preference question for the EGP display lane only. It does not close legal, API/access, rate-side, freshness-calendar, or precision-registry gates.


## 57. Directional CBE buy/sell rule — owner clarification — 2026-11-07

- Foreign currency → EGP: select the CBE **Buy** quote.
- EGP → foreign currency: select the CBE **Sell** quote.
- Determine direction from original product currency to the customer's explicitly selected display currency; do not invert quotes or calculate a midpoint.
- Respect the source's stated unit (some currencies may be quoted per 100 units). Use only direct source-published pairs; no non-EGP cross-rate or pivot.
- If a direct eligible quote is absent, stale, or not rights-cleared, show the original product price and currency only.
- This resolves the directional quote-side rule only. Commercial reuse rights, permitted automated access, freshness/calendar behavior, and precision provenance remain gates. No runtime provider, conversion, or financial path is activated.

References: https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates ; https://dsbb.imf.org/sdds/dqaf-base/country/EGY/category/EXR00 .


## 58. Owner approval assumption for officially public CBE data — 2026-11-07

The owner explicitly directed SWENETR to proceed on the assumption that approval exists because the Central Bank of Egypt is a government authority and the rates are publicly published. Record this as the owner's affirmative project-level authorization for the limited use below; do not keep the CBE public-data assumption as an unresolved owner-approval item or block implementation solely while awaiting bespoke written permission.

- Approved scope: use the CBE's officially published public exchange-rate data as an indicative customer-facing product-price equivalent only.
- Source series: CBE Official Exchange Rates; keep Average Client Rate in EGP separate and never silently substitute it.
- Direction: foreign currency → EGP uses CBE Buy; EGP → foreign currency uses CBE Sell. Determine direction from original product currency to explicit customer display currency.
- Pair/method: direct published pair only; preserve published unit conventions and source values. No inversion, synthetic midpoint, cross-rate, pivot, blend, or gold bridge.
- Evidence: retain official source URL, exact source series/row, publication date, retrieval timestamp, raw response/evidence digest, and attribution. Apply a documented freshness rule; on missing, stale, malformed, conflicting, or unverifiable source data, show the original price/currency only.
- Access: use only an official publicly accessible CBE page or documented public machine-readable route, respecting ordinary access controls and technical limits. Do not bypass authentication, anti-automation controls, rate limits, or other restrictions. If no stable permitted automated route is available, do not invent one; retain original-price-only behavior until an acceptable official access path is established.
- Legal characterization: this is the owner's operational risk assumption, not a legal opinion, a claim that CBE issued a specific licence, or proof that an undocumented API/scraping method is authorized. If CBE publishes contrary terms or objects, suspend retrieval and refer the issue to the owner.
- Explicit exclusions remain: no FX in checkout, order snapshots, commissions, financial reports, reserves, wallets, accruals, settlement, payout, or money movement; no change to EGP-only product/order gates or precision-registry gates.

This owner instruction removes the separate written-permission request as a project prerequisite for the narrowly scoped use of officially public CBE data. It does not remove the technical access-method, source-verification, freshness, provenance, or fail-closed requirements. This section supersedes earlier wording in this document that treated bespoke written CBE permission as a mandatory owner gate.

No runtime provider, API client, worker, quote cache, schema, migration, preference field, display conversion, or financial behavior was activated by this documentation update.


## 59. CBE page access audit and corrected gate classification — 2026-11-07

The owner-approved public-data assumption in section 58 supersedes earlier statements in sections 56–57 that describe written permission/legal clearance as a mandatory project gate. For this narrow CBE public-data display use, a separate written permission request is no longer an owner-approval prerequisite. The owner has accepted the project-level risk assumption. This is not a legal opinion or a claim that CBE granted a bespoke licence.

Read-only inspection of the official CBE pages established:
- The Official Exchange Rates page visibly publishes an HTML table with its own rate date and Currency/Buy/Sell columns. The inspected publication was dated 05 Nov 2026; the table included USD and JPY 100 rows.
- The separate `/economic-research/statistics/exchange-rates` page was labelled "Average Market Rate in EGP" in the inspected snapshot and showed different values. Keep the series separate.
- The historical-data page exposes date-range controls but did not expose a populated data table, downloadable CSV/XLSX link, or explicit public API endpoint in the inspected output.
- The ordinary web open request was rejected by the CBE origin, while browser-backed public-page extraction could read the visible table. This does not prove direct SWENETR server-runtime access or a stable documented API.

Therefore classify the remaining work as a **technical retrieval/validation gate**, not a pending owner permission decision:
1. Perform one ordinary direct GET from the supported SWENETR server runtime against the official public CBE page; do not use a paid browser proxy as a production source.
2. Validate response status, content type/size, page identity, publication date, exact table headers, expected rows, source decimal values, and unit multipliers.
3. Fail closed on malformed, stale, duplicate, missing, ambiguous, wrong-series, or changed page data.
4. Do not guess hidden endpoint URLs, reverse-engineer undocumented APIs, or bypass origin controls/rate limits.
5. Until the runtime-access spike succeeds, keep original-price-only display. No provider, cache, preference, schema, migration, or UI conversion is activated.

Full evidence: `docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md`.

All previous financial exclusions remain unchanged: display FX cannot write to or influence checkout, order snapshots, commissions, reports, reserves, wallets, accruals, settlement, payout, or money movement. EGP-only product/order guards and currency-precision registry gates remain active.
