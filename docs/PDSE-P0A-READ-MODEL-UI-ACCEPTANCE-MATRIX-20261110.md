# PDSE P0-A — Read-Model and UI Acceptance Matrix

Date: 2026-11-10
Branch: `docs/parallel-development-engine-20261110`
Status: source-grounded static acceptance matrix; implementation blocked

## Purpose

Connect every confirmed monetary read surface to its authoritative source, current API projection, current presentation behavior, missing currency-provenance tuple, test coverage and release gate. This is a coordination artifact for the eventual single P0-A schema/writer/read-model/UI migration; it is not authorization for an isolated UI or API patch.

The canonical monetary context is:

`(currency, currency_minor_digits, currency_definition_release_id, provenance_state)`

For a verified row, `provenance_state=verified` and all three tuple values must be present and authenticated against the approved immutable release registry. For historical rows without reliable source-time evidence, provenance remains explicitly unknown; never infer digits from current Intl, hard-code EGP/2, or silently treat a same-code row as belonging to a later release.

## Acceptance matrix

| Surface / journey | Current source and API projection | Current presentation / aggregation defect | Required target contract | Existing evidence and missing acceptance tests |
|---|---|---|---|---|
| Public storefront product cards and selected-product panel | `listProducts` in `src/lib/api/commerce.functions.ts` selects `price_minor,currency`; `src/routes/index.tsx` consumes it | `money()` divides by 100 and caps at 2 fraction digits. API has no source-time exponent/release tuple. | Product DTO carries verified tuple + provenance state; formatter scales only with server-verified exponent. Unknown legacy rows show raw amount/currency plus approved warning and are not precision-interpreted. | Static evidence: API and route source. `tests/currency-minor-units.test.ts` tests runtime Intl helper only. Missing: product DTO tuple, release pinning, JPY/KWD precision rendering, legacy-unknown rendering, release supersession/suspension behavior. |
| Customer checkout price / selected product | Same storefront product DTO and `money()` helper; order placement reads product price/currency and snapshots current commercial amounts | Price shown to buyer lacks release provenance; order write snapshots price/currency but not source-time digits or release ID. | Checkout must render the exact product release snapshot that the order CAS accepts. Order confirmation/replay returns the same immutable tuple as the committed order. A concurrent product/release change must fail closed without stock/order side effects. | Existing order tests cover price arithmetic, stock CAS and idempotency, but P0-A test audit found no full tuple snapshot or release-aware retry/readback assertions. |
| Merchant dashboard product inventory | `getMerchantDashboard` product query returns `price_minor,currency`; `src/routes/dashboard.tsx` renders product prices | Shared dashboard `money()` divides by 100 and fixes 2 digits. Product DTO omits exponent/release. | Each product row returns its pinned tuple and provenance state; formatter uses the tuple. Product edits affect new orders only; historical orders remain immutable. | Static source evidence. Missing migrated-DB/API tests for tuple preservation through product edits and rendering of verified/unknown rows. |
| Merchant dashboard order list | `getMerchantDashboard` returns `orders.*`, including `total_minor,currency`; dashboard displays each order | Per-order formatter divides by 100 and fixes 2 digits; order DTO lacks digits/release. | Each order displays its own source-time tuple, never current product metadata. Historical order snapshot remains unchanged after product price/currency/release changes. | Existing order snapshot immutability tests cover current commercial fields, not complete precision-release tuple. Add API DTO, rendering, replay and mutation-isolation assertions. |
| Merchant sales KPI | `getMerchantDashboard` SQL uses one `SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor ELSE 0 END) AS salesMinor` across the merchant's fulfilled orders | No grouping by currency, digits or release; scalar returned without currency and rendered with default EGP. Aggregate has no exact-text/BigInt or explicit safe-range contract. | Replace scalar with a deterministic list of totals grouped by the full verified tuple. Never add unlike units or same-code/different-release amounts. Unknown-provenance rows are excluded from interpreted totals and surfaced separately. Aggregate exactly as integer text/BigInt or use a proven bounded strategy; reject SQLite signed-64-bit overflow and JS unsafe integers deterministically. | `tests/merchant-dashboard-attribution.test.ts` checks attribution SQL shape with one currency and scalar output. Missing mixed currency/release grouping, unknown-row exclusion, >Number.MAX_SAFE_INTEGER and SQLite SUM overflow tests. |
| Owner Budget Surplus entry rows | `getOwnerBudgetSurplusLedger` selects `amount_minor,currency,bucket_key` for minor entries; `src/routes/developer.tsx` renders entries | API omits digits/release; `formatMinor` resolves digits from runtime Intl and divides by (10^{digits}). | Each entry returns full tuple + provenance state; owner UI displays verified source precision and explicitly marks unknown legacy rows without guessing. Preserve owner-only access. | `tests/budget-surplus-ledger.test.ts` covers row-level currency match, conservation, idempotency, immutability and per-row unsafe amounts. Missing DTO tuple and unknown-provenance presentation tests. |
| Owner Budget Surplus aggregate totals | Same API groups `SUM(amount_minor)` by `currency,bucket_key` | Same-code/different-release values collapse. No cumulative safe-integer or SQLite overflow check before returning JS number. | Group by `currency,currency_minor_digits,currency_definition_release_id,bucket_key`; use exact aggregation and deterministic overflow failure. UI row identity includes every grouping field. | Existing ledger tests do not execute the production aggregate SQL or test multi-row overflow, release collision or exact aggregate serialization. |
| Owner TAHAWY Budget Surplus entries/counts | Same API returns `amount_tahawy` as decimal text; counts group by `currency,component_key` | Exact decimal string handling is correct and must be retained, but source context lacks digits/release; counts can merge distinct releases. | Keep TAHAWY as exact decimal text/BigInt; attach source tuple/provenance; group counts by source currency, digits, release and component. Never SQLite numeric SUM or JS Number. | Existing tests cover exact TAHAWY values and ledger guards; missing release-aware source context and same-code/same-digit/different-release tests. |
| TAHAWY aggregation status | `getMyTahawyAggregationLedgerStatus` selects `source_currency,source_minor_digits`; helper groups by currency + digits | DTO omits `source_currency_definition_release_id`; same-code/same-exponent releases collapse. Source digits were resolved from runtime Intl at claim time, not inherited from a versioned source snapshot. | Claim and read model inherit the exact source allocation/order release identity; group by full source tuple. Preserve exact decimal strings and existing planning-only/disabled issuance, settlement and trading flags. | `tests/tahawy-currency-context-reversals.test.ts` separates currencies and digit counts, not release IDs. Missing source-inheritance, release-collision, claim replay mismatch and unknown legacy tests. |
| FX reporting/conversion consumers | Reporting conversion uses order amount/currency plus FX snapshot source/target currencies; current digits are runtime Intl-derived | FX rate snapshot identity does not prove currency-definition release identity for either endpoint. | Preserve and validate independent source and target tuples, plus immutable FX rate snapshot/effective-time evidence. No implicit precision conversion or mixed-context aggregation. | Existing FX tests cover source amount/actor/rate-purpose boundaries; missing source+target release ID validation, replay/readback and precision-release mismatch tests. |
| Owner/developer non-monetary controls | Project-share exception metadata is also returned by the owner API and shown on developer surface | Not a monetary amount and must not be misclassified as a currency-formatted ledger row. | Keep policy metadata and audit history distinct from monetary projections; do not imply it moves funds. | Existing security source-contract tests cover owner gate, confirmation, idempotency and audit metadata. No new monetary formatter is required. |

## Shared formatter and API contract

1. One shared, typed money-display contract must accept an integer-minor amount, currency code, verified minor digits, immutable release ID and provenance state. Do not create per-route copies of the scaling rule.
2. Runtime `Intl.NumberFormat` may localize separators, grouping and symbol presentation only. It must not choose historical scaling or establish release authenticity.
3. Unknown provenance is a first-class state, not a fallback to two digits. The UI must preserve the raw stored integer and currency code, display the approved warning, and avoid presenting a guessed major-unit value.
4. Aggregates are partitioned by the complete tuple. Exact amount serialization is mandatory; unsafe JS numbers and SQLite integer-overflow behavior must fail closed with no financial mutation.
5. Preserve owner-only Budget Surplus authorization, TAHAWY decimal-string precision, order immutability, ledger identity and conservation, and all existing held/no-payout gates.
6. The same API contract must drive storefront, merchant, owner and future export/report surfaces. Do not implement a route-specific formatter before the shared contract is frozen.

## Test and rollout gates

- **R0 — Registry and provenance:** freeze the authoritative release registry, release lifecycle, source/legal evidence and the persisted unknown-legacy representation.
- **R1 — Writers:** product and order writers persist/pin the tuple; order CAS, idempotency, replay and immutable snapshot checks include it.
- **R2 — Descendants:** fulfillment allocation, component accruals, reserves, Association, Referral Tree, Transaction Referral, Budget Surplus, TAHAWY claims and FX preserve the source tuple (FX has separate source and target tuples).
- **R3 — Read models:** implement exact tuple-aware DTOs, grouping and aggregate overflow behavior; do not create a second schema vocabulary.
- **R4 — Presentation:** one shared formatter and explicit unknown state; migrate all confirmed surfaces in a coordinated release.
- **R5 — Tests:** migrated SQLite production-query/writer tests for mixed currency, same-code/same-digits/different-release, legacy unknown, product edits, order replay, exact aggregates, JS safe-integer overflow and SQLite signed-64-bit overflow. Hosted first-primary D1 concurrency/lost-ack/release-suspension proof remains a separate gate; local SQLite and CircleCI do not replace it.
- **R6 — Activation:** source/legal review and explicit owner approval before enabling registry releases or widening currency support. No payout/reserve release is implied by UI acceptance.

## Scope and verification boundary

This matrix is based on static source reads of `listProducts`, `getMerchantDashboard`, `getOwnerBudgetSurplusLedger`, `getMyTahawyAggregationLedgerStatus`, the storefront, merchant dashboard and developer route, plus the existing currency/read-model test inventory. It is not an exhaustive audit of every export, report, generated document or non-route consumer.

Architecture inventory and verification tooling only. The machine-readable lineage schema, validator, and tests were added; no application runtime, financial writer, API behavior, formatter, query, migration, historical row, registry release, financial state, balance, reserve, payout, or UI behavior was changed. No local Bun run or hosted D1 test is claimed. UI and financial implementation remain blocked until the canonical currency provenance contract and shared UI/API surface contracts are frozen.


## 5. Executable source-to-consumer lineage index (2026-11-13)

The static acceptance matrix now has a machine-readable companion:
- `schemas/pdse-p0a-financial-lineage-map.json`
- `scripts/verify-pdse-p0a-financial-lineage-map.mjs`
- `tests/pdse-p0a-financial-lineage-map.test.ts`

The map records eight independently traceable flows: public storefront price, customer checkout/order snapshot, merchant inventory/order list, merchant sales KPI, owner Budget Surplus, TAHAWY aggregation claim/status, authenticated FX reporting conversion, and order-to-commission-allocation/reward-descendant precision inheritance. Each flow links API projections or writers to route consumers and existing test sources, with source line ranges checked against pinned repository files, evidence references, and explicit gaps. Missing or unverified runtime sources are represented as gap nodes with no invented file path or line number.

The impact analyzer now includes only flows intersecting the impacted domain layers and fingerprints the lineage map. The plan verifier reconstructs the projection from the canonical map; dispatch readiness carries the affected flows into human review tasks. CircleCI runs `bun run pdse:verify-p0a-lineage`.

This is a source-to-consumer trace, not a claim that any monetary path is fixed or production-safe. The known defects above remain open: fixed two-digit storefront/dashboard formatting, mixed-currency scalar KPI aggregation, missing release-aware Budget Surplus grouping, and fail-closed legacy TAHAWY status. No schema migration, financial writer change, or UI behavior change is authorized by this map.


## 6. Migration-backed numeric precision lineage (2026-11-13)

The executable P0-A lineage now traces the existing numeric snapshots to their database migrations and populated-database migration evidence:

- Migration `0184_product_order_currency_precision_snapshot.sql`: nullable product/order `currency_minor_digits`, evidence-scoped EGP legacy backfill, exact product-to-order matching, CAS/immutability guards, and fail-closed unknown-currency order creation.
- Migration `0183_tahawy_source_currency_precision_snapshot.sql`: immutable numeric `source_minor_digits` on Association minor-unit rewards, Association TAHAWY rewards, and Referral Tree rewards.
- `tests/migration-historical-backfill.test.ts`: explicit 0184 populated EGP/USD snapshot assertions and a populated Association/TAHAWY migration-tail preservation scenario.

These are numeric precision snapshots, not versioned currency-definition provenance. The migration lineage must not be interpreted as a registry release, an authenticated SIX artifact, or authorization to infer a historical release ID. The source-to-order-to-descendant release tuple remains incomplete; registry/legal/source approval and the immutable release contract remain upstream gates.
