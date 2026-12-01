# Currency Precision — Financial Read-Model and Presentation Audit

Date: 2026-11-09  
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Reviewed head: `303a3ebd9ce8bcc102de7984d6e8ccc014c84bfa`  
Status: static source trace; activation blockers only

## Executive finding

The current read-model and UI layer is not safe for currency expansion or multiple definition releases. Three distinct defects are present in executable source:

1. Merchant dashboard returns one `salesMinor` scalar by summing every fulfilled order without grouping by currency.
2. Merchant dashboard formats all minor amounts by dividing by 100 and caps precision at two digits.
3. Owner Budget Surplus presentation derives digits from runtime `Intl`, while its API projections and grouping keys omit immutable currency-definition release identity.

These are latent under the current EGP-only product-creation path, but they become incorrect as soon as more than one currency or multiple source-definition releases are admitted. They also demonstrate why adding a registry column only to source tables would be incomplete.

## Exact source evidence

### Merchant dashboard aggregate

File: `src/lib/api/commerce.functions.ts`, `getMerchantDashboard`.

The current stats query calculates:

`SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor ELSE 0 END) AS salesMinor`

It joins every order belonging to the merchant and has no `GROUP BY currency`, precision, or definition release. The API returns this scalar as `stats.salesMinor`.

Required future contract:
- Replace the scalar with grouped totals keyed by `(currency, currency_minor_digits, currency_definition_release_id)`.
- Do not add unlike minor-unit amounts, even when the currency code matches but the definition release differs.
- Use bounded exact integer aggregation and return an explicit per-context result shape.
- Keep any legacy compatibility scalar unavailable or explicitly scoped to one verified context; do not retain a misleading all-currency total.

### Merchant dashboard and product/order display

File: `src/routes/dashboard.tsx`.

The `money` helper currently:
- divides every amount by `100`;
- formats using `Intl.NumberFormat`;
- forces `maximumFractionDigits: 2`.

This ignores both stored historical precision and definition-release provenance. It affects merchant sales, product prices, and order totals shown on this route.

Required future contract:
- Format from the persisted verified exponent and definition release returned by the server.
- For legacy rows with unknown provenance, preserve the raw amount/currency and display the approved unverified warning; do not guess two digits.
- Never use current `Intl` metadata as historical financial authority.
- Product listing edits remain prospective only; old orders keep their own immutable tuple.

### Owner Budget Surplus read model

File: `src/lib/api/commerce.functions.ts`, `getOwnerBudgetSurplusLedger`.

Current minor-unit projection selects amount, currency and bucket only. Its totals query groups by `currency,bucket_key`, summing `amount_minor`. The TAHAWY projection correctly returns exact decimal text without SQLite numeric SUM, but its count grouping is only `currency,component_key`. None of these projections returns precision exponent or definition version.

Required future contract:
- Return the source tuple and provenance state on each minor-unit row and TAHAWY source-context row.
- Group minor-unit totals by `currency,currency_minor_digits,currency_definition_release_id,bucket_key`.
- Group TAHAWY counts by the same source tuple plus component.
- Keep TAHAWY values as exact decimal text/BigInt; never cast them to SQLite numeric or JavaScript Number.
- Preserve owner-only authorization and existing ledger identity/immutability constraints.

### Owner Budget Surplus UI

File: `src/routes/developer.tsx`.

The `formatMinor` helper calls `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits` at display time and divides by `10 ** digits`. Table row identity is `currency + ':' + bucket_key`.

Required future contract:
- The server-provided verified tuple, not runtime `Intl`, controls formatting.
- Row identity must include currency, exponent, definition release, and bucket.
- If the API reports legacy-unverified provenance, show an explicit warning and avoid presenting a precision-dependent interpreted total.
- Keep TAHAWY amounts as text exactly as currently done.

## Activation and rollout constraints

- Current product creation remains EGP-only and uses a literal two-digit conversion. This audit does not authorize widening it.
- No UI-only fix can compensate for missing source-time precision on products, orders, allocations and descendants.
- Read-model changes must land only as part of the coordinated source-tuple migration, after the SIX artifact/legal/evidence and explicit owner activation gates are closed.
- Preserve current order immutability, commission/allocation snapshots, owner-only Budget Surplus access, and all ledger conservation rules.
- Legacy rows without reliable source-time evidence remain visible with an explicit warning and excluded from precision-dependent arithmetic.

## Verification boundary

Static inspection only, against the named branch head. No tests were run in this pass. No application code, migration, query, formatter, product currency support, financial record, claim, conversion, payout, reserve release, deployment, merge, or money movement changed.

The earlier CircleCI success for `303a3ebd9ce8bcc102de7984d6e8ccc014c84bfa` applies only to that exact prior commit; this new documentation commit requires its own exact-head CI check.


### Storefront price display cross-check — 2026-11-08

File: `src/routes/index.tsx`.

The public storefront's `money` helper also divides minor-unit values by 100 and caps `maximumFractionDigits` at 2. It is used for product listing and selected-product price display. This is a separate presentation path from the merchant dashboard, so a future formatter migration must cover both surfaces rather than fixing only the dashboard.

Required contract is identical: server-provided verified exponent and definition release control display; legacy unknown provenance is visibly marked and is not silently rendered using two digits. The current EGP-only product-creation restriction remains unchanged until the registry and coordinated migration are separately approved.

**Additional source check:** the inspected route files `index.tsx`, `dashboard.tsx`, and `developer.tsx` are the confirmed commerce money-formatting surfaces in this pass. This is not yet an exhaustive scan of every generated/export/reporting surface or non-route package.


### Exact PR-branch consumer recheck — 2026-11-09 (inspected parent head `c583135627abbc800a14f93fd82658cf9ae3f70d`)

The current PR branch source was re-read directly for `src/lib/api/commerce.functions.ts`, `src/routes/index.tsx`, `src/routes/dashboard.tsx`, and `src/routes/developer.tsx`. This confirms the following concrete consumer defects and dependencies:

- `listProducts` returns `price_minor` and `currency` only. The public storefront `money` helper divides by 100 and caps display at two fraction digits. Both product cards and the selected-product panel use this helper. The order request path therefore displays a price without any source-time precision/release evidence.
- `getMerchantDashboard` returns a single `salesMinor` aggregate using `SUM(orders.total_minor)` across all fulfilled orders for that merchant, without grouping by currency or definition release. The dashboard then formats the scalar using its helper's default EGP context and divides by 100. This is only interpretable under the existing EGP-only operating restriction; it must not be generalized to multiple currencies.
- The same merchant dashboard helper divides all minor amounts by 100 and fixes the maximum fraction digits at two. It is used for product prices, order totals, and the sales aggregate; the order rows themselves do include currency, but the aggregate does not carry one.
- `getOwnerBudgetSurplusLedger` returns row currency and amount but no precision exponent/release. Its total projection groups by currency and bucket only. The owner UI formats using runtime `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`, divides by `10 ** digits`, and keys rows by currency + bucket. Distinct definition releases with equal currency code would be conflated.
- The owner TAHAWY surplus projection keeps exact decimal strings, which should be preserved; however its source currency context still lacks immutable currency-definition release identity.

### Acceptance conditions for the eventual read-model migration

1. Public product, merchant product/order, merchant aggregate, and owner ledger APIs must return explicit precision provenance state. A verified tuple is `(currency, minor_digits, currency_definition_release_id)`; legacy unknown rows must remain explicitly unknown.
2. Merchant sales must be grouped by the complete tuple and never sum unlike currency contexts. The UI must render one total per verified context, not a default-EGP scalar.
3. Owner Budget Surplus totals and row identities must include the complete tuple plus bucket. A same-code/same-exponent different-release case must remain separate.
4. Storefront and dashboard formatting must use the server-provided tuple; runtime Intl may localize symbols/grouping only, not determine historical scaling.
5. Keep the present EGP-only write gate and avoid widening currencies until a separately approved registry release and coordinated migration exist.

**Disposition:** static exact-branch source inspection only; no tests run in this pass. No API, formatter, query, schema, financial record, claim, payout, reserve, FX, deployment, or merge changed. Parent-head CI success applies only to `c583135627abbc800a14f93fd82658cf9ae3f70d`; the documentation changes require exact-head CI verification.


## 2026-11-09 — Exact API/UI source revalidation

Re-read the current executable files at the reviewed PR head: `src/lib/api/commerce.functions.ts`, `src/routes/dashboard.tsx`, and `src/routes/index.tsx`.

- `getMerchantDashboard` still returns one `stats.salesMinor` value from `SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor ELSE 0 END)` across all merchant orders. Its SQL does not group by currency, exponent or release. The dashboard renders this scalar with a local `money()` helper that divides by 100 and caps display at two fraction digits.
- `listProducts` selects `price_minor` and `currency` only. The public storefront `money()` helper also divides by 100 and caps display at two fraction digits. This is consistent only with the currently enforced EGP-only creation path; it is not a safe generic currency formatter.
- `getOwnerBudgetSurplusLedger` returns minor rows with amount/currency but no exponent/release, and aggregates by `currency,bucket_key`. Its TAHAWY rows remain exact decimal strings and must continue to avoid SQLite numeric SUM; their release provenance is still absent.
- `getMyTahawyAggregationLedgerStatus` selects `source_currency` and `source_minor_digits` only and calls the current currency+exponent grouping helper. The newly documented same-code/same-exponent release collision is therefore present in the API read path, not just in the pure helper.
- The product/order/allocation writer chain remains unmodified; no display or API patch was made. These findings reinforce the coordinated rollout requirement: server projections, aggregation keys, API response types, UI row identity/formatting, and legacy warning behavior must ship with the same reviewed schema/writer migration, not as isolated UI changes.

**Disposition:** exact-branch static source revalidation only. No tests run, no UI/API/code/schema changes, and no financial state changed.


## 2026-11-09 — canonical release identity and consumer-boundary reconciliation

The persisted release identity vocabulary in this audit is now normalized to `currency_definition_release_id`; any earlier `currency_definition_version` wording was draft terminology and must not be interpreted as a second schema field. TAHAWY source-context naming follows `source_currency_definition_release_id`.

The read-model defects remain current and are separate from the product/order/allocation write-path gap: the merchant dashboard still emits an ungrouped `salesMinor` scalar across fulfilled orders and formats amounts with a fixed `/100` assumption; public storefront product prices use the same fixed two-digit helper; owner Budget Surplus minor-unit totals group without immutable release identity; TAHAWY aggregation status groups only by source currency and digits. These findings require one coordinated schema/API/formatter/read-model migration after source/legal and explicit owner activation gates, not a UI-only patch.

The pure commission arithmetic in `commission-tahawy.ts` uses `bigint` and the 100,000,000-TAHAWY-per-minor-unit scale. Its `100n` operations in weighted apportionment are percentage-weight division, not currency scaling; do not flag them as `/100` currency-formatting defects. The referral settlement pure module consumes minor-unit attribution and constructs exact TAHAWY amounts; source precision/release provenance must be carried by the verified allocation/writer boundary, not inferred in this pure distribution helper.

**Disposition:** exact-branch static revalidation only. No API, SQL query, formatter, schema, migration, helper, financial state, payout, reserve release, deployment or merge changed. No Bun tests were run.


## 2026-11-10 — aggregate integer-range boundary

A further exact-source check compared per-row database guards with the live read-model aggregate expressions:

- Migration 0081 rejects an individual Budget Surplus minor-unit row above JavaScript's maximum safe integer. It does not bound the cumulative sum across rows.
- getOwnerBudgetSurplusLedger executes SUM(amount_minor) across all Budget Surplus rows grouped by currency and bucket. The aggregate query has no explicit overflow handling, exact-text projection, or post-aggregate safe-integer assertion before the result is exposed as a JavaScript number.
- getMerchantDashboard similarly uses SUM over fulfilled order total_minor values and returns the result as a number. The current EGP-only product writer limits individual product price to 100,000,000 major units and order rows are safe integers, but the aggregate still has no explicit cumulative bound or exact aggregation contract.
- SQLite integer SUM can raise an integer-overflow error when its signed 64-bit accumulator is exceeded; below that limit, a driver/API number may still be outside JavaScript's exact integer range. The source review does not establish that either aggregate currently reaches those boundaries; this is a design and scale-safety gap, not evidence of corrupted existing totals.

**Required read-model contract:** aggregate monetary totals using exact integer text/BigInt or a rigorously bounded strategy; validate the aggregate before serialization; never silently coerce an out-of-safe-range integer to Number. Keep totals grouped by the complete approved currency-definition tuple and bucket. Add tests for (a) many individually valid rows whose sum exceeds Number.MAX_SAFE_INTEGER, (b) SQLite signed-64-bit SUM overflow, (c) multiple currency/release contexts, and (d) deterministic failure/read-model behavior without partial financial mutation.

**Scope:** static SQL/migration/API inspection only. No query, writer, migration, test, financial row, balance, UI, settlement, payout, deployment, or merge changed. No local Bun or hosted D1 execution claimed.


## 2026-11-10 — read-model regression coverage cross-check

The current focused test files were inspected against the actual API read-model SQL:

- tests/merchant-dashboard-attribution.test.ts reproduces the merchant stats SQL shape and proves cross-merchant attribution filtering, but its fixture has one currency and it asserts one scalar salesMinor. It does not test currency grouping, definition-release grouping, mixed-currency non-addition, or aggregate safe-integer/SQLite overflow behavior.
- tests/budget-surplus-ledger.test.ts applies the full migration set and covers row-level currency match, allocation conservation, idempotency, immutability, fractional values and per-row unsafe amounts. It does not execute getOwnerBudgetSurplusLedger's aggregate SQL or assert its grouping/overflow behavior.
- tests/tahawy-currency-context-reversals.test.ts proves isolation across currency codes and different digit counts. Its grouping input and expected identity do not include currency_definition_release_id, so same-code/same-digit distinct-release isolation is not covered.

**Disposition:** current tests provide meaningful row-level and attribution evidence, but not the read-model guarantees specified in this audit. Add direct SQL/API projection tests only alongside the coordinated release-provenance contract; do not create a second temporary aggregation identity that omits release ID. Include same-code/same-exponent/different-release cases, multi-currency dashboard totals, Budget Surplus exact totals, and deterministic overflow behavior.

**Scope:** test-source inspection only. No tests executed, no test files changed, and no production code/schema/financial state changed.


## 2026-11-10 — API DTO and dashboard currency-context audit

A direct read of the current API handlers and their consuming routes found additional read-model gaps beyond the formatter and aggregate-range issues already recorded:

| Read model | Current projection | Missing precision context / consequence |
|---|---|---|
| Public product list (`listProducts`) | `price_minor`, `currency` | No persisted `currency_minor_digits` or `currency_definition_release_id`; the storefront formatter independently assumes `/100` and two fraction digits. |
| Merchant dashboard products/orders | Product price/currency and `orders.*` | No precision/release tuple in the DTO. The order list formats each total using the same fixed-two-digit helper. |
| Merchant sales KPI (`getMerchantDashboard`) | `SUM(orders.total_minor)` as one `salesMinor` scalar across all fulfilled orders for that merchant | No `GROUP BY currency` and no currency returned with the scalar; dashboard renders it with the formatter's default EGP. If more than one transaction currency becomes possible, this KPI would add unlike units and label the result as EGP. It also inherits the previously recorded aggregate integer-range risk. |
| Owner Budget Surplus rows/totals | Rows return amount/currency; totals group by currency and bucket | Neither projection returns precision digits or definition release ID. Grouping by currency/bucket alone would merge distinct approved releases of the same code; `formatMinor` has no source-record precision argument in this view. |
| TAHAWY aggregation status | Selects `source_currency` and `source_minor_digits`, then groups by currency + digits | The DTO omits `currency_definition_release_id`; same-code/same-digit distinct releases cannot remain separate contexts. |
| TAHAWY claim creation/replay | Loads source entitlement currency and derives digits through runtime `getCurrencyMinorDigits`; retry comparison checks account, route, source family and source ID | The new claim is not inherited from an authoritative source allocation release, and the replay response does not expose/compare a release identity. This is the previously documented source-time provenance gap at the API boundary. |
| Reporting conversion | Order total/currency and FX snapshot source/target codes; digits resolved from runtime `Intl` | No order or FX snapshot currency-definition release IDs are loaded or compared before persisting the reporting conversion. |

**Critical distinction:** the current production product-creation endpoint still hardcodes EGP and two minor digits, so the mixed-currency KPI defect is a latent activation blocker, not evidence that today's EGP-only sales KPI is already summing unlike currencies. Nevertheless, the read model is not safe to reuse unchanged when multi-currency listings are introduced.

**Required coordinated DTO contract:** every monetary read model must return the exact persisted tuple `(currency, currency_minor_digits, currency_definition_release_id)` from its authoritative source. Aggregate endpoints must partition by the full tuple and return a collection of currency-context totals rather than a scalar. The UI must format using the returned record context; it must not infer EGP, use a default currency, or re-resolve historical digits through runtime Intl. Owner Budget Surplus and TAHAWY aggregation views must include release identity in their grouping and row identity. Legacy rows with unknown precision/release must be represented as unknown and excluded from precision-dependent totals rather than silently grouped into a known context.

**Required tests:** (1) merchant with fulfilled EGP and JPY orders receives two separate KPI totals; (2) same code and exponent under distinct release IDs remain separate; (3) owner Budget Surplus groups by full tuple; (4) TAHAWY status returns separate same-code/same-digit releases; (5) unknown legacy tuple is visibly unknown and cannot be rendered as EGP; (6) conversion readback/replay rejects source or target release mismatch; (7) all totals retain exact-integer overflow handling.

**Scope:** static API/route source inspection only. No DTO, query, formatter, runtime code, schema, test, financial row, product/order, currency policy, settlement, payout, or deployment changed. No local Bun or hosted D1 execution claimed.


## Current-branch reconciliation — 2026-11-18

The original findings above were recorded against feature-branch head `303a3ebd9ce8bcc102de7984d6e8ccc014c84bfa` on 2026-11-09. A fresh inspection of `docs/core-architecture-boundary-map-20261114` shows that one specific finding has since been corrected:

- `src/lib/commerce/merchant-dashboard-queries.ts` now returns `salesByCurrency`, grouping fulfilled sales by `currency,currency_minor_digits`. The prior statement that the current helper returns one all-currency `salesMinor` scalar is historical and is **not** the current source state.
- The current dashboard projection still lacks `currency_definition_release_id`; therefore grouping by code + exponent remains incomplete for multiple definition releases.
- `src/routes/dashboard.tsx` still contains a local `money` formatter that divides every minor amount by 100 and sets `maximumFractionDigits: 2`. It does not use the imported `formatMinorCurrency` helper in that formatter. This remains a current presentation gap.
- The dashboard helper's order projection includes customer name, phone and delivery address. It is merchant-ID scoped, but the data-purpose, staff-role and retention contract for these sensitive fields remains open.
- The owner Budget Surplus projection/UI findings from the historical audit must be rechecked against the exact current branch before treating each as still present; this addendum does not reassert them as current.

**Classification:** historical scalar aggregation issue = superseded by current grouped read model; currency release lineage and fixed-two-digit dashboard display = still open; merchant contact/address purpose contract = open. No code or test behavior changed in this reconciliation.


## Corrective current-source UI/DTO verification — 2026-11-18

The preceding reconciliation above contained two overstatements. The current branch was re-opened at the exact source files and corrected as follows:

1. **Persisted monetary display:** `dashboard.tsx` uses `formatMinorCurrency(amount, currency, currency_minor_digits)` for persisted sales totals, product prices and order totals. The local `money(minor, currency = "EGP")` helper that divides by 100 and fixes two digits is used only by the dashboard's local what-if scenario calculator (entered major-unit EGP price/cost are multiplied by 100 before formatting). It is not used to render persisted order/product/sales amounts. Therefore the previous claim that persisted dashboard rows still force two digits is withdrawn.
2. **Actual remaining currency gap:** `merchant-dashboard-queries.ts` groups `salesByCurrency` by `(currency,currency_minor_digits)`, and product/order rows carry those two fields, but no `currency_definition_release_id`. The release-lineage gap is real and remains a forward-compatibility/read-model correctness issue; this is also independently documented in `SWENETR-FINANCIAL-READ-MODEL-CURRENCY-LINEAGE-AUDIT-20261114.md` and `SWENETR-CURRENCY-DEFINITION-RELEASE-LINEAGE-20261114.md`.
3. **Customer data exposure:** the query selects `orders.*`, whose typed projection includes `customer_name`, `customer_phone` and `delivery_address`. The current dashboard UI renders only `customer_name`, quantity and order total; it does not render phone or delivery address. However, because the server function returns the complete read model to the browser, phone and address are still included in the response payload without a visible use in this route. This is a data-minimization concern, not proof of unauthorized cross-merchant access. Confirm whether a separate authorized fulfillment workflow needs those fields before narrowing the DTO; do not remove fields without mapping downstream consumers.
4. **Test evidence:** `tests/merchant-dashboard-queries.test.ts` exists and contains mocked SQL-scope assertions plus an in-memory SQLite execution fixture, including a second merchant's product/order. `tests/format-minor-currency.test.ts` covers recorded currency precision and rejects unknown/invalid precision. These files have not been executed in this work session; their existence is not a passing result.

**Revised classification:** persisted dashboard formatting = currently precision-aware; release ID propagation = open; unnecessary customer phone/address in current dashboard response = probable DTO minimization gap requiring consumer map; local EGP what-if calculator = separate scenario-only behavior. Historical audit text is preserved; this addendum supersedes the inaccurate statements in the immediately preceding reconciliation.
