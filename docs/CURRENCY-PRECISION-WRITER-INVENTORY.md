> **Current controlling summary (2026-11-07):** use the final controlling-status sections in this inventory, not older path rows that describe reporting/comparison writers or runtime Intl as active. Current new reporting/comparison FX writes are blocked in application code and by migration 0158; historical rows are read-only. TAHAWY new claims are EGP-only/two digits and reject FX evidence through migrations 0159/0160. Runtime Intl metadata is diagnostic/presentation only. Product/order commerce remains EGP-only. Foreign-currency commerce requires a separate approved immutable precision registry and explicit activation; product-display FX requires a separate isolated read-only quote/cache path and is not implemented. No old financial conversion table or TAHAWY helper may be reused for display quotes.

# Currency Precision — Writer Inventory (P0-A2)

**Status:** IN PROGRESS — initial evidence inventory, not an exhaustive repository-wide proof  
**Branch:** `fix/commission-reserve-terminal-states`  
**Checkpoint:** 2026-10-27  
**Purpose:** Identify financial writers and persisted precision context before designing a versioned currency registry. This document does not authorize conversion, payout, issuance, or settlement.

## Non-negotiable safeguards

- Do not infer currency precision from a two-decimal default.
- Do not introduce a partial currency table that appears to be authoritative or complete.
- Do not rewrite historical precision metadata or invent an ICU/CLDR version for old rows.
- Preserve each amount's original currency and integer minor-unit representation; never sum nominal minor amounts across currencies.
- Unknown or unverified precision provenance must fail closed for new operational conversion paths.
- Keep TAHAWY aggregation choices planning-only and all SWENETR issuance/conversion/redemption/settlement disabled until the separate legal, accounting, FX, security, reconciliation, precision, and explicit owner-activation gates are met.

## Confirmed code/schema touchpoints

| Area | Evidence observed | Precision/provenance issue | Required follow-up |
|---|---|---|---|
| Runtime precision helper | `src/lib/commerce/currency-minor-units.ts` exports `getCurrencyMinorDigits`; validates an uppercase three-letter code, calls `Intl.supportedValuesOf("currency")`, and reads `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`; rejects values outside 0–4. | Runtime ICU/Intl data supplies digits, but its exact registry/version provenance is not persisted with the returned integer. | Replace runtime-only authority for financial source records with a project-owned, immutable, versioned registry backed by an explicitly chosen authoritative source. |
| Aggregation book | Migration `0072_tahawy_aggregation_book.sql` stores `source_currency`, `source_minor_digits` (0–4 check), `source_amount_minor`, and optional FX snapshot context. | Digits are bounded, but not tied to an immutable registry version. | Add a migration-compatible registry reference/snapshot for newly created records; do not invent historical versions. |
| Aggregation source reservation | Migrations `0116_tahawy_aggregation_source_reservation.sql` and `0119_tahawy_aggregation_source_amount_required.sql`. | Source claim reservation and amount/currency matching exist; this is not proof of precision-registry provenance. | Preserve current anti-duplicate and exact source-match protections while adding precision-context equality checks. |
| TAHAWY aggregation choice handler | `src/lib/api/commerce.functions.ts`, `recordMyTahawyAggregationChoice`. Existing audit found identity and reward state are server-derived; the source reward must be held and the order fulfilled; duplicate claims are constrained by idempotency/source uniqueness; direct-live-currency choice is rejected. | The handler currently uses the runtime precision helper and records no registry version. It does not credit a wallet or issue/settle funds. | Inventory every source and writer before changing the schema; preserve fail-closed behavior and planning-only status. |
| Commission component accruals | Migration `0068_exact_tahawy_component_accrual_ledger.sql`. | Stores currency and TAHAWY amount with rule version, but the migration evidence reviewed does not establish a shared currency precision registry link. | Identify all insert/update writers and determine whether minor-unit amounts are persisted at this layer or only upstream. |
| Association TAHAWY rewards | Migration `0069_association_reward_tahawy_ledger.sql`. | Stores currency and TAHAWY amount; no precision registry link established by the reviewed migration. | Identify all writers and confirm whether any source minor-unit basis is persisted or derived. |
| Referral-tree rewards | Migration `0071_referral_tree_reward_tahawy.sql`. | Adds TAHAWY amount; current evidence does not establish a precision registry reference. | Identify all writers and the complete source/basis lineage. |
| Conversion arithmetic/writer modules | `src/lib/commerce/currency-conversion-arithmetic.ts`, `currency-conversion-idempotency.ts`, and `currency-conversion-writer.ts` are present in the branch. | Presence alone does not establish that the code is active, reachable, or fully gated; this inventory has not yet traced every call site. | Trace imports/callers, DB writes, currency/amount fields, replay paths, and activation gates before deciding migration scope. |

## Additional confirmed conversion touchpoints

| Area | Evidence observed | Precision/provenance issue | Required follow-up |
|---|---|---|---|
| Pure FX arithmetic | `src/lib/commerce/currency-conversion.ts` accepts source/target precision as explicit arguments and performs integer/BigInt arithmetic with a versioned rounding rule. | The pure arithmetic module validates digits are 0–4 but does not itself prove those digits came from an authoritative registry. This is acceptable only when a trusted boundary resolves and binds precision before invoking it. | Trace all callers and make the registry-resolved precision context explicit at any persisted/financial boundary; retain pure arithmetic tests. |
| Major-to-minor conversion | `src/lib/commerce/major-to-minor-units.ts` accepts a caller-supplied digit count and converts a decimal number representation to integer minor units. | This utility checks range but cannot independently validate currency-to-digits correspondence because it receives no currency code. | Inventory all callers; confirm currency precision is resolved from trusted metadata before conversion and avoid using floating-point major amounts as canonical ledger inputs. |
| Persisted FX conversion writer | `src/lib/commerce/currency-conversion-writer.ts` loads the rate snapshot, derives precision with `getCurrencyMinorDigits`, compares against requested precision, then persists an immutable conversion record. Its API permits only `reporting` or `comparison`; settlement is rejected. | The write boundary validates consistency with current runtime metadata, but it does not store a registry/metadata version. A future runtime metadata update could differ from the provenance used for a historical record. | Add source and target precision-registry version references to new records and validate exact currency/digits/version agreement before insert and replay. Preserve settlement fail-closed guard. |
| FX conversion payload/replay | `src/lib/commerce/currency-conversion-idempotency.ts` includes currency, minor digits, amount, rounding rule, and conversion rule version in immutable retry equality. | Registry version is not currently part of the retry payload, so exact precision-source provenance is not compared on retries. | Extend identity/payload only as part of a coordinated schema+writer+test migration; ensure old records are not assigned invented versions. |
| Tests | `tests/currency-minor-units.test.ts`, `tests/currency-conversion-writer.test.ts`, `tests/currency-conversion-idempotency.test.ts`, and `tests/major-to-minor-units.test.ts` are present. | Existing tests cover arithmetic/runtime metadata and write idempotency, but inventory does not establish that registry provenance or populated migration compatibility is tested. | Add explicit registry-version, mismatched registry/currency/digits, legacy unknown-provenance, concurrency, and populated-upgrade cases when the source is selected. |

## Inventory status and acceptance criteria

This is deliberately a **partial** inventory. Repository-wide code search surfaced incomplete results, so no claim is made that every writer has been found. Before the registry migration is authored:

1. Enumerate every migration/table/trigger and every TypeScript, worker, route, test, and script writer touching currency, `amount_minor`, `source_amount_minor`, `source_minor_digits`, or equivalent monetary basis fields.
2. For each writer, record the source of the currency code, integer amount, precision digits, registry version, rule/configuration version, and transaction/atomicity boundary.
3. Trace reads and downstream consumers as well as writes; identify legacy paths and dead/unreachable code separately.
4. Choose and document an authoritative currency dataset and versioning/licensing/update policy. Do not infer that choice from the runtime currently installed.
5. Design immutable registry rows and source-time precision snapshots. A new source record must reference a valid registry version and matching currency/digits pair.
6. Decide explicitly how legacy rows with unknown provenance remain readable without being promoted into conversion-eligible sources.
7. Add tests for supported currencies with 0/2/3/4 digits, unsupported codes, absent registry versions, mismatched currency/digits, immutable registry versions, legacy unknown provenance, duplicate/concurrent claims, clean install, and populated pre-migration upgrade.
8. Run the relevant unit, type, lint, migration, and CircleCI checks on the exact resulting commit. A green result applies only to that commit and those configured checks.

## Current CI observation

The latest checked branch head before this documentation follow-up was `e7c99d9785db5180c88e0eaf8395a214819aecce`. GitHub's combined status reported `ci/circleci: verify` as **success** for that exact commit. This is not evidence that this later documentation commit or every project feature has passed; re-check status on the resulting head.

## Decision gate

**Do not implement a production registry seed or migration until items 1–4 above have evidence.** A conservative, complete inventory is safer than a superficially comprehensive list or an unreviewed precision source.


## Additional arithmetic and aggregation findings — 2026-10-27

- `src/lib/commerce/tahawy-fx-conversion.ts` exposes both rounded `convertTahawy` and exact `convertTahawyExact`. Both accept caller-supplied source/target currency codes and precision digits, validating code shape and the numeric 0–4 range only. Neither function independently resolves or pins those digits to a versioned registry.
- `convertTahawyExact` returns whole TAHAWY units plus a fractional remainder numerator/denominator; its documentation requires the remainder to be persisted and carried rather than silently discarded. Tests exercise conservation of that exact numerator. Callers and persistence paths for the remainder still need tracing.
- `src/lib/commerce/tahawy-aggregation.ts` groups summaries by `source_currency:source_minor_digits` and explicitly avoids FX aggregation across contexts. The key preserves the digits pair but does not include registry/version provenance; a future registry must avoid silently merging same-code contexts whose historical precision provenance differs.
- `src/lib/commerce/currency-conversion-arithmetic.ts` is a separate pure arithmetic implementation using caller-supplied precision, with half-up rounding. This duplicates some conversion arithmetic responsibilities and needs call-site tracing before any consolidation; do not change rounding semantics without compatibility tests.
- `src/lib/commerce/currency-conversion-idempotency.ts` compares currency, amounts, digits, rounding rule, and conversion rule version on retries, but the immutable payload currently has no currency-registry version field. Adding that field requires coordinated schema, row mapping, migration, and replay tests.
- Reviewed tests include `tests/tahawy-fx-conversion.test.ts`, which covers exact remainder conservation, precision differences, large BigInt values, and rounding behavior. These are arithmetic tests, not proof of registry provenance or safe activation.

These findings are additional evidence only; they do not complete the repository-wide caller/writer inventory and do not authorize a registry migration or financial activation.


## Caller trace — confirmed server call sites (2026-10-27)

- `src/lib/api/commerce.functions.ts` imports `getCurrencyMinorDigits`, `calculateTargetMinorUnits`, and `persistCurrencyConversion`. Its reporting-conversion handler derives the source amount/currency from an authenticated merchant's fulfilled order, validates the selected FX snapshot source currency, resolves both precisions at runtime, computes the target integer amount, and writes a `reporting` conversion with rule version `fx-minor-units-v1`. This path is reporting-only; the precision/version provenance is not stored.
- The same file's `recordMyTahawyAggregationChoice` handler reads the source entitlement's amount/currency/status server-side, requires a fulfilled order and held reward, resolves precision with runtime `Intl`, then persists `source_amount_minor`, `source_currency`, and `source_minor_digits` into `tahawy_aggregation_book_entries`. It rejects `direct_live_currency` choices and returns explicit `issuanceEnabled: false` and `liveCurrencySettlementEnabled: false`. The stored precision still has no registry version.
- Migration `0072_tahawy_aggregation_book.sql` constrains source currency to uppercase three-letter codes and digits to 0–4, and preserves integer minor-unit text. These checks validate shape/range, not whether a currency's digits are correct for a historical source date.
- The aggregation-context integrity tests build a migrated SQLite database and test source claims and context integrity. They do not establish an authoritative registry or versioned precision provenance.

**Scope warning:** this is a confirmed caller trace for these two server handlers, not a complete repository-wide call graph. Continue enumerating all imports and writers before designing schema changes.


## Caller-level evidence added — 2026-10-27

The following call sites were confirmed in `src/lib/api/commerce.functions.ts` at this checkpoint. This is a concrete caller trace, not yet a proof that every repository writer has been enumerated.

| Caller / path | Observed behavior | Precision risk / guardrail |
|---|---|---|
| `createProduct` validator and insert (around lines 147–159) | Product price is accepted as a major-unit JavaScript number; validation and persistence both call `majorToMinorUnits(price, 2)`, and the insert fixes product currency to `EGP`. | The current product writer is explicitly EGP-only and hard-codes two digits at both validation and persistence. Do not generalize this path to arbitrary currencies without deriving currency and precision together from an approved registry. Add/retain tests that validation and persisted conversion use identical precision. |
| Reporting FX conversion handler (around lines 430–480) | Imports `getCurrencyMinorDigits`, `calculateTargetMinorUnits`, and `persistCurrencyConversion`. It validates the rate snapshot, calculates integer target minor units, then writes a conversion with `purpose: "reporting"`. | Source/target precision comes from runtime Intl rather than a persisted registry version. The writer rejects settlement and only supports reporting/comparison. Keep this gate closed; do not interpret a reporting conversion as a payment or wallet movement. |
| TAHAWY aggregation choice handler (around lines 690–845) | Reads account-scoped aggregation entries and source entitlement rows from referral-tree or Association reward tables. It checks beneficiary ownership, source amount/currency shape, held/eligible source status and fulfilled order, then persists source amount/currency/digits with an idempotency key. Response explicitly returns `issuanceEnabled: false` and `liveCurrencySettlementEnabled: false`. | Source precision is resolved at choice time from runtime Intl; no immutable registry/version reference is written. Historical provenance cannot be inferred safely from the stored digits alone. Preserve server-derived entitlement data, source uniqueness, replay handling and disabled issuance/settlement. |
| Owner Budget Surplus reporting (around lines 568–575) | SQL groups `budget_surplus_entries` by `currency,bucket_key` before summing `amount_minor`. | Currency grouping is an important invariant; do not collapse amounts across currency codes or treat a numeric sum across currencies as a common value. |
| TAHAWY aggregation summary (around lines 697–705) | Reads `source_currency` and `source_minor_digits` with ledger entries and calls the currency-context summary helper. | The helper groups by currency and digit count, not registry provenance. Keep distinct contexts separate and do not add cross-currency FX aggregation without a separately approved, persisted conversion context. |

### Arithmetic contracts and unresolved linkage

- `majorToMinorUnits(amount, minorDigits)` converts the decimal representation of a JavaScript number to integer minor units using BigInt arithmetic and half-up midpoint rounding, then rejects results above `Number.MAX_SAFE_INTEGER`. Its API accepts digits but no currency code or registry version; callers can therefore supply a numerically valid but semantically wrong precision.
- `calculateTargetMinorUnits` uses BigInt arithmetic and a fixed rate scale of 100,000,000, validates source/target digit bounds (0–4), applies half-up rounding, and checks SQLite integer bounds. It receives digits, not currency registry identity.
- `convertTahawyExact` returns whole target TAHAWY plus an exact fractional remainder numerator/denominator. Any future caller/persistence must preserve and carry that remainder; storing only the whole-unit result would lose value. The module itself documents this obligation, but repository-wide caller/persistence coverage remains unverified.
- `convertTahawy` provides a rounded whole-unit result. Any operational use must be checked for rounding policy, remainder treatment, trusted FX evidence and activation gates before it can be considered safe.
- `summarizeTahawyAggregationByCurrencyContext` groups on `source_currency:source_minor_digits`; this prevents mixing some different contexts but cannot prove that equal code/digit pairs came from the same authoritative registry version or historical date.

### Next work before any schema migration

1. Enumerate every TypeScript, worker, route, test, script, and migration writer/reader touching currency and minor-unit fields; GitHub's indexed code search returned no results for several exact symbols, so that search cannot be treated as complete evidence.
2. Trace every import/call of `convertTahawy`, `convertTahawyExact`, `majorToMinorUnits`, `calculateTargetMinorUnits`, and `persistCurrencyConversion`, including dead/legacy paths and tests.
3. Select and document an authoritative currency-digit dataset, version identifier, license, update procedure, and historical effective-date policy before defining a schema.
4. Define a non-fabricated legacy state for records whose precision source/version is unknown. New operational records must fail closed when registry identity or currency/digit consistency is missing.
5. Add migration and tests only after the complete writer inventory and registry contract are reviewed. Preserve all existing reservation, idempotency, immutability, currency partitioning, and reporting-only guards.


## Adjacent money and FX contracts checked — 2026-10-27

- `src/lib/commerce/gold-reference-conversion.ts` implements a second-priority gold-reference arithmetic path. It accepts source/target minor digits as caller inputs, checks them only for integer range 0–4, validates positive scaled gold prices, documented rate sources and matching effective timestamps, and uses integer/BigInt ratio arithmetic with a selectable rounding rule. The module states that it does not authorize physical-gold settlement. Its runtime callers and persistence of precision provenance still need a complete trace.
- `src/lib/commerce/fx-source-registry.ts` is an allowlist membership check for FX quote source identifiers. Its own comments explicitly say this does not authenticate a provider or prove quote origin. It is not a currency-code/minor-digit registry and must not be used as evidence that precision is authoritative.
- `src/lib/commerce/commission-tahawy.ts` uses BigInt arithmetic to convert integer minor units to TAHAWY, calculate 1% gross commission and split the exact total across the fixed 50/20/20/10 weights with largest-remainder conservation. This module's amount argument is already a minor-unit integer; it does not identify the currency or validate how the caller selected its precision. The source order currency and amount basis therefore remain essential upstream evidence.
- `src/lib/commerce/merchant-listed-price.ts` accepts integer minor units and quantity, then keeps payable total equal to the merchant-listed gross basis; this aligns with the accepted rule that commission is calculated separately. Currency/precision validation is outside this pure helper.
- `src/lib/commerce/included-price.ts` is explicitly marked legacy/superseded and retained for compatibility tests; current order placement must not be routed back through this included-share experiment.
- The branch's current product creation path stores EGP and supplies 2 digits to `majorToMinorUnits`; this is a local EGP contract, not a general multi-currency precision source.

These observations add evidence about arithmetic boundaries, but they do not establish that the helper modules are all called in production paths or that all money writers/readers have been enumerated. Continue caller tracing through order creation, commission allocation, gold fallback, migrations and tests before designing a registry migration.


## Direct call-site audit — next pass — 2026-10-27

A branch-tree-driven inspection of the commerce modules and focused tests found the following concrete distinction between live server use and standalone arithmetic helpers:

- `majorToMinorUnits` has a live caller in `src/lib/api/commerce.functions.ts:createProduct`: request validation and insert both pass precision `2`, and the insert explicitly writes currency `EGP`. The helper is also directly covered by `tests/major-to-minor-units.test.ts`.
- `calculateCommissionTahawy` and `splitCommissionTahawy` are directly used in the order/commission server flow (the audited call computes from `order.commission_basis_minor`). The calculation consumes integer minor units; currency identity and precision correctness must be established by the order's persisted financial facts and upstream constraints.
- `getCurrencyMinorDigits` and `calculateTargetMinorUnits` are called in the reporting FX handler. `persistCurrencyConversion` is also called there; its writer independently resolves the currency digits at write time. This double resolution is a consistency check, not persisted registry provenance.
- The inspected commerce TypeScript modules contain no direct production call to `convertCurrencyViaGoldReference`, `convertTahawy`, or `convertTahawyExact`. The audited repository references for these helpers are their focused tests (including `tests/gold-reference-conversion.test.ts` and `tests/tahawy-fx-conversion.test.ts`). Treat them as tested standalone arithmetic contracts until a runtime caller is positively located; do not assume that fallback or TAHAWY FX conversion is operational.
- `calculateTargetMinorUnits` also has a focused unit test suite in `tests/currency-conversion-arithmetic.test.ts`; tests establish arithmetic behavior, not registry identity or production reachability.
- `currency-conversion.ts` has its own standalone arithmetic tests. The presence of multiple conversion implementations is a maintenance concern, but consolidation should wait until every import/caller and their differing rate-scale/rounding contracts have been traced.

### Scope limitation

This pass enumerated the current `src/lib/commerce/*.ts` modules plus selected API and focused tests from the branch tree. It has not yet proven completeness across all routes, scripts, test fixtures, migrations, generated code, or future/dead code. No authoritative currency precision registry has been selected, and no schema/runtime change is justified yet. Keep the registry work at evidence-gathering/design stage.


## Financial schema pass — selected canonical migrations — 2026-10-27

Inspected the following migrations directly to separate amount precision from currency provenance:

- `0002_commerce_core.sql`: product `price_minor` and order `unit_price_minor` are integer minor-unit amounts; product/order currency has an EGP default. The product-creation handler currently explicitly stores EGP.
- `0018_currency_conversion_snapshots.sql`: immutable exchange-rate snapshots and immutable conversion records store currency codes, integer source/target minor amounts, source/target digit counts, rounding rule and conversion-rule version. Constraints bind conversion currency pair/rate to the rate snapshot and require same-currency identity. There is no separate immutable currency-precision registry identifier or dataset version.
- `0063_budget_surplus_unearned_commission.sql`: Budget Surplus minor-unit entries retain currency and enforce currency equality with their commission allocation; pool-cap triggers conserve bucket amounts. Do not aggregate nominal amounts across currency codes.
- `0064_fixed_commission_components_and_referral_ledgers.sql`: referral-tree and transaction-referral minor-unit rewards retain currency and are constrained to match the source commission allocation currency. The same migration adds exact TAHAWY component snapshots to allocations.
- `0068_exact_tahawy_component_accrual_ledger.sql`: component-accrual and TAHAWY surplus rows retain currency and immutable TAHAWY text amounts; database guards compare them with immutable allocation snapshots. TAHAWY values are not minor-unit amounts, so they must not be reinterpreted as such.
- `0069_association_reward_tahawy_ledger.sql` and `0071_referral_tree_reward_tahawy.sql`: association/referral TAHAWY entitlement amounts are recorded separately from minor-unit projections and preserve currency context, but do not identify a precision registry version.
- `0072_tahawy_aggregation_book.sql`: source amount, source currency and source minor digits are recorded for claims/reversals, and reversal facts must match the original claim. No currency precision registry version is recorded. This is an append-only claim/compensation book, not a live wallet or settlement ledger.
- `0081`–`0085` enforce exact safe-integer bounds on several minor-unit financial tables; `0118` preserves Association TAHAWY pool conservation using decimal text to avoid signed 64-bit overflow. These bounds/conservation guards are valuable but do not prove historical currency precision provenance.

### Schema conclusion

Existing constraints already protect currency matching, immutable financial facts, idempotency, safe integer bounds, TAHAWY separation and several pool-conservation invariants. The missing evidence is specifically the authoritative origin/version of minor-unit precision for applicable historical and future records—not a reason to weaken existing checks or change ledger arithmetic. A future registry design must be additive, preserve old records without fabricating their provenance, and prove upgrade behavior on a populated database before adoption.


## Migration sequence review: FX, legacy money and settlement gates — 2026-10-27

Reviewed migrations `0019`–`0028` and `0029`–`0061` in targeted batches.

- `0019_gold_reference_fx_fallback.sql` stores gold price snapshots with `currency`, `minor_digits`, scaled price, effective time and source, plus gold-reference conversion records. `0020`, `0025` and `0026` enforce snapshot pairing, effective-time matching and same-currency identity; `0024` pins the conversion-rule version; `0027` constrains timestamp precision. These protect snapshot consistency, but `minor_digits` remains supplied/stored context rather than a foreign key to an authoritative currency precision dataset.
- `0021`–`0023` enforce timestamp/identity and supported conversion rule versions. They version the arithmetic rule, not the source of currency minor-unit digits.
- `0028_included_price_commission_basis.sql` and `0061_commission_basis_matches_merchant_sale_total.sql` constrain the commission basis to the merchant-listed sale total; preserve this current price contract. `included-price.ts` remains legacy only.
- `0030`–`0049` add financial-fact immutability, order/allocation/currency attribution, allocation and pool conservation, eligibility, positive-amount and status guards. These are core financial protections; do not weaken them to accommodate precision metadata.
- `0050_commerce_currency_code_shape.sql` explicitly states that uppercase three-letter code checks validate shape only and that currency support/precision belong to a runtime registry. The current observed helper uses runtime `Intl` metadata, not a persisted versioned registry. This is the clearest documented contract gap found so far.
- `0051`–`0053` fail closed on payout/release and settlement conversion. Preserve these gates. `0055`–`0056` and later `0081`–`0085` enforce safe integer bounds for money/inventory; they do not validate that a code's minor digits were historically correct.
- `0060_order_request_idempotency.sql` adds order idempotency; it does not add precision provenance.

This pass focused on migration behavior and invariants, not a populated-database execution. Migration inventory and upgrade/replay tests remain necessary before any schema proposal.


## Remaining financial-ledger guard review — 2026-10-27

The additional migration batches confirm these invariants across the later ledger evolution:

- `0062` and `0098` preserve order commercial snapshots, with a narrowly scoped compatibility exception for an old zero commission basis being normalized to the order total. Do not broaden that exception.
- `0065` versions commission split rules; `0066`–`0067` and `0086`–`0104` add referral-tree identity, eligibility, cycle, attribution, terminal-state, positive-amount, safe-integer, component-cap and aggregate share/pool conservation guards. Currency matching is checked against the allocation/order, but precision-registry provenance is not added.
- `0073`–`0080` enforce canonical conversion identity, bind optional aggregation FX evidence to the exact currency/rate snapshot metadata, verify ownership and amount/currency of claimed source entitlements, reject terminal source entitlements, cap Association TAHAWY allocations with arbitrary-precision decimal-text arithmetic, and require immutable compensating reversals before source cancellation/reversal.
- `0091` and `0093` explicitly keep commission-component and Association TAHAWY settlement/payout disabled; `0092` and `0094` enforce nonblank idempotency keys. These restrictions remain in force.
- `0106`–`0107` audit owner policy settings; `0108`–`0115` implement stockout reroute sequencing, verified identity, three fulfilled-sale eligibility, notification-before-next-attempt, and hide-after-final-notification rules. These are not currency precision writers, but were included in the migration pass to distinguish nonfinancial schema changes from the money-bearing paths.
- `0116`–`0119` strengthen aggregation source reservation, fulfilled-order requirements, Association floor-remainder surplus conservation, and required source amount. They protect exact entitlement linkage without recording the currency registry version.

### Current inventory coverage statement

Targeted direct reads have now covered the migration ranges `0018`–`0119` in batches with emphasis on money, FX, commission, TAHAWY and settlement controls, plus selected core schema `0002`. This is a broad targeted review, not a machine-verified exhaustive scan of every SQL statement or populated-database migration execution. Before adding registry metadata, still run the complete migration suite against both a clean database and a representative populated database, then add explicit tests for legacy records with unknown precision provenance.


## Route, dashboard and script scan — 2026-10-27

- `src/routes/dashboard.tsx` and `src/routes/index.tsx` format stored minor-unit prices with `Intl.NumberFormat` using the persisted currency code; these are display paths, not amount writers.
- `src/routes/developer.tsx` formats owner-ledger minor amounts using runtime `Intl` currency digits, and displays TAHAWY text amounts separately. Display formatting is not a substitute for persisted precision provenance; any future historical display requirement may need to use the record's approved precision context rather than today's runtime metadata.
- `tests/schema.test.ts` and `tests/commerce-ledger-sqlite.test.ts` exercise schema-level money facts, attribution, and currency matching, but the inspected fixtures largely use EGP and do not establish a registry version for historical records.
- The inspected scripts `check-adaptation.mjs`, `verify-install.mjs`, and `verify-server-function-transport.mjs` do not appear to implement additional currency conversion or minor-unit writers; they validate adaptation, installation, and server transport/security contracts.
- This pass did not find a second route-level money writer. `src/lib/api/commerce.functions.ts` remains the primary confirmed server writer for product prices, order/commission flows, reporting FX and TAHAWY aggregation choices in the inspected files.


## Candidate authoritative currency precision source — research checkpoint — 2026-10-27

**Candidate for review, not yet approved for implementation:** ISO 4217 List One maintained by SIX Financial Information AG.

- ISO describes ISO 4217 as defining alphabetic/numeric currency codes and, where applicable, the decimal relationship for minor units: https://www.iso.org/iso-4217-currency-codes.html
- SIX identifies itself as the official ISO 4217 Maintenance Agency and publishes current and historical lists, including XML/XLS formats, free of charge: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- SIX's current page lists the EUR transition for Bulgaria effective 2026-01-01, illustrating why the dataset must be versioned and updated rather than frozen forever.
- ISO's statement that code use is free of charge does not, by itself, settle all redistribution/licensing conditions for bundling the downloaded dataset inside a commercial application. A source/license review is still required before committing a copied data file.
- ISO 4217 lists also contain funds and precious-metal codes whose minor-unit field may be unavailable/not applicable. The runtime registry must distinguish ordinary supported currencies from funds/commodities and unsupported/non-monetary codes; it must not infer a digit count merely from a valid three-letter shape.
- Proposed design direction for review: vendor a reviewed, versioned snapshot from the official SIX List One; store dataset identity/version and source effective/retrieval metadata; define update cadence and diff review; separately define historical/effective-date policy. Keep historic codes separate from currently supported transaction currencies unless an explicit business rule approves them.
- This is only a candidate-source assessment. No source file has been imported, no licensing conclusion has been assumed, and no migration/runtime behavior has changed.


## Licensing and semantic comparison of registry candidates — 2026-10-27

Further source research identified a possible freely redistributable dataset, but it is not an automatic substitute for the ISO minor-unit rule:

- Unicode CLDR publishes `currencyData/fractions/info` with currency fraction digits, rounding, and sometimes separate cash digits. The official CLDR specification says its `digits` values are based on ISO 4217 minor units **but may deviate** where customary formatting practice provides compelling evidence: https://www.unicode.org/reports/tr35/tr35-numbers.html
- The CLDR data repository states that its data files are available under the Unicode License v3.0, which permits use, modification and redistribution with the required copyright/permission notice: https://github.com/unicode-org/cldr/blob/main/LICENSE
- Therefore CLDR is a promising versioned, license-compatible source for formatting metadata, but the documented deviations mean it must not be silently treated as the accounting/legal minor-unit authority for every currency.
- SIX is the official ISO 4217 maintenance agency and its lists include the ISO minor-unit field, but SIX website terms broadly restrict reproducing or reusing its website content commercially without permission: https://www.six-group.com/en/services/legal/terms-and-conditions/terms-of-use.html. ISO separately says use of ISO currency codes is free of charge; that statement alone does not conclusively settle redistribution of a copied SIX data file.

### Decision options to resolve before implementation

1. **Preferred low-cost safe default for initial scope:** create a small, explicitly supported, reviewed currency registry for currencies SWENETR actually enables for commerce (currently product creation is EGP-only), with source and review evidence per row. Fail closed for unsupported codes. Expand only after the source and accounting semantics for each currency are approved.
2. **Broader formatting metadata:** vendor a pinned CLDR release under Unicode-3.0 for display/formatting metadata, but keep the financial minor-unit policy separate and explicitly document/override any code where CLDR formatting digits are not the accepted accounting denomination.
3. **Full ISO currency coverage:** obtain written clarification/permission or a clearly applicable reuse license for distributing the SIX/ISO-derived dataset, then use versioned List One plus separate treatment for historical codes, funds and precious metals.

No option has been selected as a CORE rule. Until the owner/business policy is settled, do not ship a guessed or silently hybridized registry, and do not widen the current supported-currency surface.


## Migration test strategy evidence — 2026-10-27

- `tests/included-price-commission-basis-migration.test.ts` contains an existing precedent for a populated pre-migration upgrade test: it builds a database only through migrations preceding `0028`, inserts legacy orders, applies the migration, and asserts historical order totals are preserved. This is a useful pattern for future precision metadata migration tests.
- Several money/ledger tests instead construct an empty in-memory SQLite database and apply all migrations in order, then seed test records. They validate clean-schema constraints and application behavior but are not a substitute for a representative populated upgrade test.
- No currency precision registry migration exists yet, so there is no current test covering a registry version, mismatched currency/digit pairs, missing registry provenance on new writes, or explicit legacy-unknown provenance.
- Proposed test order when the source policy is approved: (1) pure registry lookup/version tests; (2) reject unsupported codes and mismatched code/digits; (3) clean migration suite; (4) populated pre-registry upgrade with preserved financial facts and explicit unknown legacy provenance; (5) immutability/idempotent replay/concurrency tests; (6) full CI.


## Migration schema inventory — ledger precision provenance — 2026-10-27

The following migration-level schema facts were checked directly. This is a targeted financial-schema pass, not a claim that every SQL statement or all historical migrations have been exhaustively reviewed.

| Schema area | Persisted money context | Registry provenance gap / invariant |
|---|---|---|
| `products`, `orders` (`0002`) | Integer `price_minor`, `unit_price_minor`, `total_minor`, and order currency; EGP is the schema default and current product-create handler explicitly writes EGP. | The rows do not persist minor-digit exponent or registry version. Keep product/order currency identity and merchant-listed amount basis immutable where guarded by existing order/commission constraints. |
| FX rate snapshots and conversions (`0018`) | Source/target codes, scaled rate, source/target integer amounts, source/target digit counts, rounding rule and conversion-rule version; immutable conversion rows and snapshot consistency triggers. | Precision is recorded, but the dataset/source version that established the digits is not. Preserve snapshot linkage, immutable rows, same-currency identity, idempotency and reporting-only/settlement fail-closed policy. |
| Gold-reference FX snapshots/conversions (`0019` and follow-ups) | Currency-specific gold price snapshots, source/target codes and amounts, quote source and effective-time linkage, with subsequent timestamp/rule guards. | The precision used to interpret quoted minor-unit prices is not tied to an immutable currency registry version. The pure gold conversion helper has not been located on a live server call path in the inspected commerce modules. |
| Commission allocations, reserves, Association pool, referral rewards (`0002`, `0005`, `0006`, `0008`, `0063`–`0067`, later guards) | Integer minor-unit amounts and currency; constraints tie rewards/reserves/surplus to the parent allocation currency and conserve component caps. | These records inherit currency from the order/allocation; they do not independently store the digit count/registry version. Preserve parent-currency consistency and pool conservation; do not backfill precision provenance by guessing. |
| TAHAWY component, Association and referral ledgers (`0064`, `0068`–`0071`) | Integer-like TAHAWY amounts as decimal text plus source/allocation currency, rule versions and immutable source facts. | Currency is preserved as context, but these rows do not store the precision registry version that interpreted the source minor-unit amount. Keep TAHAWY denomination separate from live-currency minor units. |
| TAHAWY aggregation book (`0072` and follow-ups) | TAHAWY amount, source minor amount, source currency/digits, optional FX snapshot/rule version, idempotency key, and source claim/compensation controls. | Strong source-context and replay guards exist, but no immutable currency registry identity is stored. Preserve reservation, source-owner/fulfilled-order guards, compensation requirements and disabled issuance/settlement. |
| Budget Surplus and financial integer bounds (`0063`, `0081`–`0085`, related migrations) | Currency-keyed minor-unit amounts, allocation bucket, and safe-integer bounds; surplus totals must remain partitioned by currency. | Amount bounds and currency shape do not establish semantic currency support or historical digit provenance. Never sum nominal minor units across different currencies. |

### Result of this schema pass

- Migration `0050` explicitly documents that its uppercase three-letter checks validate code shape only; supported currency and precision are a runtime responsibility. This is a useful guardrail statement, not a complete registry implementation.
- The existing schema already stores digit counts in FX conversion and TAHAWY aggregation records, but does not store the authoritative registry version. For other ledger rows, the currency context is inherited through parent financial facts rather than repeated with a digit count.
- A migration that simply adds a non-null registry version to every old record would be unsafe unless it preserves an explicit unknown/legacy state. Do not fabricate historic registry provenance or silently relabel old rows as verified.
- Since current product creation is EGP-only and hard-codes 2 minor digits, the lowest-risk initial scope remains a small reviewed registry for explicitly supported commerce currencies, with fail-closed behavior for unapproved codes. This is a proposed technical scope only; it does not expand currency support or select a CORE policy.
- No database migration, currency-support expansion, or runtime conversion behavior was changed in this pass.


## Route and UI consumer trace — display is not financial authority — 2026-10-27

Targeted review of `src/routes/index.tsx`, `src/routes/dashboard.tsx`, and `src/routes/developer.tsx` found these presentation consumers:

- Storefront `money(...)` in `src/routes/index.tsx` formats product price minor units using `Intl.NumberFormat` with the row's currency code; product prices are rendered through the existing listed-price presentation helper.
- Dashboard `money(...)` in `src/routes/dashboard.tsx` formats product and order minor amounts using the currency code stored on each row.
- Owner/developer `formatMinor(...)` in `src/routes/developer.tsx` obtains fraction digits from runtime `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits` and then formats the amount for display. The owner view also renders TAHAWY ledger text separately from currency minor-unit amounts.
- These are display/read paths, not the authoritative writer or accounting basis. Their reliance on runtime Intl means displayed formatting can vary with runtime ICU data and will throw or misbehave if an unsupported/invalid currency reaches them. Do not replace accounting precision with UI formatting output; validate currency support at the financial write boundary and keep stored source precision provenance explicit.
- This route pass found no additional FX settlement/wallet writer in the inspected UI modules. It is targeted only; it does not establish the absence of other readers in every route or client component.

### Consumer implications

1. Registry integration should separate a pure authoritative accounting lookup from display localization. Locale formatting can continue to use Intl after the stored amount and currency have been validated.
2. UI formatters should eventually handle unsupported currency codes gracefully (e.g. explicit unavailable/invalid state) rather than crashing the page, but that change should be scoped and tested separately from financial schema work.
3. Preserve TAHAWY as a separate denomination in owner UI; never format TAHAWY integer text as live-currency minor units.


## Focused test coverage and remaining gaps — 2026-10-27

Inspected the existing currency precision and arithmetic test files directly:

- `tests/currency-minor-units.test.ts` covers runtime Intl precision for USD (2), JPY (0), and KWD (3), plus malformed and unsupported code rejection. It does not pin an immutable registry release or a historical/effective-date result.
- `tests/currency-conversion.test.ts` exercises different source/target precision, rounding modes, same-currency identity, safe-integer ceilings and invalid precision inputs. These are pure arithmetic tests with caller-supplied digits.
- `tests/currency-conversion-arithmetic.test.ts` similarly exercises integer/BigInt conversion arithmetic and bounds; it does not establish which registry release selected the digits.
- `tests/gold-reference-conversion.test.ts` exercises documented quote evidence, effective-time matching, deterministic rounding and invalid precision, but remains a helper-level test suite until a live runtime caller is established.
- `tests/tahawy-fx-conversion.test.ts` explicitly tests exact fractional carry remainder and conservation across whole units plus remainder. This is strong arithmetic evidence; the missing piece is production caller/persistence reachability, not the math test itself.
- `tests/tahawy-aggregation-context-integrity.test.ts` checks that a reversal cannot change source currency precision and that FX snapshot evidence must match the stored context. This must remain intact in any future registry migration.
- `tests/currency-conversion-writer.test.ts` has broad SQLite tests for exact idempotent retry, concurrent retries/conflicting payloads, immutable results, uncertain insert acknowledgements and fail-closed reconciliation. New registry metadata must be incorporated into equality/replay contracts rather than weakening them.

### Test gaps before registry implementation

1. No test yet asserts a registry release ID/source version on new financial root records, or rejects a currency/digit pair that disagrees with the selected release.
2. No four-digit currency test is present in the runtime Intl helper test; whether four digits are supported must be decided by the approved registry, not assumed from the helper's 0–4 range.
3. There is no populated upgrade test specifically for precision provenance. The existing included-price migration test is a useful pattern but does not cover a registry.
4. UI formatters use Intl and have no identified registry-version dependency; their graceful behavior for a malformed or unsupported stored currency remains a separate presentation concern.
5. Do not add a guessed four-digit test fixture or registry row before the supported-currency/source policy is approved.


## Order-to-ledger lineage check — 2026-10-27

A focused read of migrations `0005`, `0008`, `0028`, `0032`, `0034`, `0051`, and `0052` confirmed these existing financial invariants relevant to any future precision change:

- `commission_allocations` stores the sale currency and gross minor-unit basis; its parent-order consistency guard requires matching order currency and gross basis. The later commission-basis migration makes the immutable commission basis distinct from the customer payable total and requires the allocation to match that basis.
- Once a commission allocation exists, the order's payable total, commission basis and currency cannot be changed by the guarded path. Allocation financial facts are immutable and cannot be deleted; corrections require compensating ledger entries.
- Association rewards and reserves are constrained by the remaining Association pool; component and reserve conservation checks must not be weakened to attach precision metadata.
- Reserve/payout release is fail-closed until reviewed payout controls exist, and migration `0052` blocks settlement-purpose currency conversions at the database layer.
- These checks prove currency identity and amount-basis lineage, but do not prove that a currency's minor-digit exponent was sourced from a versioned registry. Future precision provenance should attach to the root financial snapshot or its immutable parent and be validated through this lineage, not by rewriting or duplicating old ledger facts.

No change to these constraints or any financial runtime behavior was made.

## Focused source-path verification — 2026-11-05

Additional code inspection confirms the following concrete precision boundaries:

- `createProduct` in `src/lib/api/commerce.functions.ts` is currently EGP-only. It validates and persists the listed price using `majorToMinorUnits(price, 2)`; this is a product-policy hardcode, not a reusable currency registry. Do not broaden product currencies as part of the registry task.
- `recordMyTahawyAggregationChoice` derives the source currency and amount from the authenticated beneficiary's held reward and fulfilled order, then resolves `source_minor_digits` through `getCurrencyMinorDigits(source.currency)` before inserting the aggregation claim. The insert stores digits but no registry release/version.
- `getMyTahawyAggregationLedgerStatus` groups balances by currency plus digits only. It does not group by precision provenance. Once registry-versioned records exist, legacy unknown and versioned contexts must remain distinguishable; do not merge them merely because code/digits happen to match.
- `currency-conversion-writer.ts` resolves both source and target digits through runtime `Intl` immediately before persistence. `currency-conversion-idempotency.ts` does not currently include a precision-registry version in the immutable retry payload.
- `tahawy-fx-conversion.ts` and `currency-conversion.ts` are pure arithmetic boundaries that accept explicit digits. Their 0–4 validation proves only numeric shape, not the source of those digits. Keep them pure; validate and bind provenance at the trusted caller/persistence boundary.
- The product path and the FX/TAHAWY paths therefore have different currency scopes. A partial registry must not silently turn the EGP-only product system into multi-currency commerce or imply universal ISO support.

These are confirmed touchpoints, not a completed repository-wide inventory. Remaining writers, readers, schema references, and worker paths must still be enumerated before any registry migration.
## Schema lineage expansion — 2026-11-05

Additional migration-level inspection establishes the current source/derived record lineage:

- `products.price_minor` and `orders.unit_price_minor/total_minor/currency` are created in `0002_commerce_core.sql`; product creation currently writes EGP. These are the commerce source snapshots. Neither schema stores a precision-registry release.
- `commission_allocations` in `0005_merchant_association_pool.sql` stores currency and gross/commission minor amounts but no digits. Its accepted-order consistency guard in `0008_commission_order_consistency.sql` ties the allocation gross/currency to the order snapshot. A future design should inherit the order's precision provenance rather than independently resolving it.
- `association_pool_rewards` and `commission_reserves` reference the allocation. `commission_component_accruals` and `budget_surplus_tahawy_entries` in `0068`, plus `association_reward_tahawy` in `0069`, also reference the allocation/order and preserve currency or TAHAWY facts. Their provenance should follow the immutable root allocation/order relationship; do not invent separate versions at child-ledger level.
- `exchange_rate_snapshots` and `currency_conversions` in `0018` persist currency codes and source/target digits, with immutable snapshot/conversion guards, but no precision registry release ID.
- `gold_reference_price_snapshots` in `0019` persist currency and `minor_digits`; gold reference conversions persist source/target currencies and amounts, with trigger checks against snapshots. The precision provenance of those snapshot digits is not versioned.
- `tahawy_aggregation_book_entries` in `0072` persist source currency and digits and enforce reversal matching, but do not store registry provenance.
- `0050_commerce_currency_code_shape.sql` explicitly says it validates code shape only; supported-currency and precision validation remain in the runtime registry. This confirms that the database currently does not enforce a canonical currency/digit mapping.

Migration design must therefore cover the source roots and preserve inherited lineage across derived ledgers. Avoid redundantly adding independent registry-version columns to every child ledger unless a specific query/retention requirement justifies it. Clean-install and populated-database tests must verify historical rows remain readable as `legacy_unknown` without changing any amount, currency, or existing precision snapshot.
## SIX List One attachment inspection — 2026-11-05

Re-opened the user-supplied Library file `list-one.xml` as original raw bytes (not yet an authenticated upstream download): publication date 2026-09-17; 47,491 bytes; SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`. The hash matches the previously recorded artifact; a fresh direct byte comparison with the SIX origin remains unavailable. XML parsed successfully: 280 rows, 277 with codes, 3 without codes, 178 unique codes, and no duplicate-code precision conflicts. Minor-unit distribution: 31 zero-digit rows, 224 two-digit rows, 7 three-digit rows, 2 four-digit rows, and 13 N.A. rows. Ten coded entries carry the IsFund marker. EGP is listed with numeric code 818 and 2 minor units.

Do not treat this as activation or as an exhaustive commerce currency allowlist. Missing code, N.A., fund, precious-metal, testing, no-currency, bond/accounting and reference entries require explicit classification. The raw XML remains user-supplied evidence and is not committed to the repository pending redistribution clearance. No database or financial write occurred.
## Intl drift finding — 2026-11-05

A local diagnostic comparison (Node.js v22.16.0 / ICU 77.1; not the project's production runtime or CI) compared 264 List One rows / 165 distinct numeric-precision currency codes and found 13 mismatches: AFN, ALL, IRR, IQD, KPW, LAK, LBP, MGA, MMK, RSD, SOS, SYP, YER. List One specifies 2 digits for each except IQD at 3; this runtime's Intl currency formatter returned 0 digits for all 13. This demonstrates version drift risk, not a production-runtime defect. Re-run against the exact Bun and Cloudflare runtimes and add fixed release-based regression tests before replacing the resolver.

## Retry and read-context audit — 2026-11-05

A focused read of the current branch implementation adds two concrete acceptance requirements before registry activation:

- `src/lib/commerce/currency-conversion-writer.ts` resolves source and target digits through the *current* runtime resolver before it reads the existing conversion row. `currency-conversion-idempotency.ts` then requires the requested digits to equal the stored digits. If the runtime's ICU/Intl metadata changes after the original immutable conversion was written, a retry can be rejected even though the original row is valid under its historical precision context. A registry-aware retry must distinguish first-write resolution from replay: first writes bind the active approved release; exact retries load and validate against the persisted release and stored digits, without silently re-resolving the historical record against today's active release.
- `tahawy-aggregation.ts` groups read-side balances by `source_currency:source_minor_digits` only. Once provenance exists, the aggregation context key must include the precision release identity (and preserve an explicit legacy-unknown bucket). Rows from two releases must not be merged merely because the currency code and digit count happen to match; likewise, equal release identity must not be inferred for pre-registry rows.
- `commerce.functions.ts` checks for an existing TAHAWY aggregation idempotency key before resolving precision for a new claim. This is the safer replay ordering to preserve: a replay returns the original recorded digits/context and must not rewrite it using the active release. New claims alone resolve and persist the then-active approved release.

Required deterministic tests before implementation:

1. Persist an FX conversion under release A; change the active release to B with a different precision for a test currency; exact replay of the original identity returns the original immutable row and release A rather than recalculating under B.
2. A new conversion under release B stores B and its digits; a payload that claims B but supplies A's digits is rejected.
3. TAHAWY aggregation rows with identical currency/digits but distinct release IDs remain separate contexts.
4. Legacy rows with no release ID remain isolated as `legacy_unknown`; no test or migration backfills them from current Intl or the current active release.
5. TAHAWY claim idempotency replay returns the original row's provenance; it never updates or re-resolves that row.

No code or schema was changed by this audit note. These are design and test requirements, not claims that registry-aware replay has been implemented.


## Existing test coverage boundary — 2026-11-05

Inspected the current currency precision and retry test files on this branch:

- `tests/currency-minor-units.test.ts` currently covers USD=2, JPY=0, KWD=3, malformed codes, and an unsupported code. It does not include the 13 uploaded-List-One/Node-Intl drift codes, does not pin a registry release, and does not test Bun/Workers runtime parity.
- `tests/currency-conversion-writer.test.ts` covers exact retries, concurrency, conflicting payloads, ambiguous insert acknowledgements, and fail-closed reconciliation. Its retry fixture runs under one unchanged runtime metadata context; it does not simulate an Intl precision change between first write and replay.
- `tests/currency-conversion-idempotency.test.ts` checks source/target digits as part of the immutable payload, but has no registry-release identity because the current payload schema has none.
- `tests/tahawy-aggregation.test.ts` already separates currencies and conflicting digit counts. It does not separate two provenance releases with the same currency/digits, nor does it model a legacy-unknown provenance context.

This is a coverage-gap inventory, not evidence that the existing tests fail. Keep current runtime tests intact as baseline behavior; add release-fixture tests only with the approved registry model. No tests were run during this read-only inspection.


## API and presentation path audit — 2026-11-05

A further read of `src/lib/api/commerce.functions.ts` and the two current route formatters identifies these boundaries:

- The order-to-FX path resolves `sourceMinorDigits` from `order.currency` and `targetMinorDigits` from the selected immutable FX snapshot's target currency at conversion time. The resulting target amount is calculated from the frozen rate snapshot. For a registry rollout, the target precision must be bound to an approved release and the conversion row must persist that release identity. The source side must use the order's historical precision provenance when multi-currency orders are introduced; it must never infer a historical order's precision from a later active release.
- Current product creation explicitly writes `currency='EGP'` and converts the entered price with `majorToMinorUnits(price, 2)`. This is an intentional current EGP-only commerce boundary, not evidence of general multi-currency product support. Do not expand it as part of the precision registry task.
- `src/routes/index.tsx` and `src/routes/dashboard.tsx` both format minor amounts by dividing by 100 and cap display precision at two fractional digits. This matches the current EGP-only product and dashboard scenarios, but is not a generic multi-currency formatter. Before exposing products/orders in other currencies, presentation must receive the same explicit precision context as the stored amount; merely passing a currency code to `Intl.NumberFormat` while dividing by 100 is insufficient for zero-, three-, or four-digit currencies.
- `tahawy-fx-conversion.ts`, `gold-reference-conversion.ts`, and `currency-conversion-arithmetic.ts` are pure arithmetic helpers accepting explicit digit counts. Their validation bounds the digits but does not prove where those digits came from. Provenance and release authorization belong at the server boundary and immutable snapshot/ledger record, not inside arithmetic helpers by inference.

The currently verified commerce path remains EGP-only. These findings are rollout constraints for any future currency expansion; they are not a recommendation to change current price entry, historical order snapshots, or UI formatting in this task. No code or data was changed by this audit note.


## FX writer execution-order finding — 2026-11-05

A line-by-line review of `persistCurrencyConversion` confirms the retry compatibility concern is structural, not merely a missing test:

- The writer reads the referenced exchange-rate snapshot, then calls `getCurrencyMinorDigits` for both currencies and compares those current-runtime values with the request before calling `readExisting`.
- Consequently, the database's immutable conversion row is not consulted until after the active runtime has had an opportunity to reject the retry. An exact retry under a changed ICU/CLDR dataset can therefore fail before the existing immutable row is loaded.
- The writer's uniqueness-race recovery does re-read and compare the winner after an attempted insert, but that does not solve a retry rejected by the earlier runtime-precision check.
- Correct future order: validate request identity and load any existing conversion first; for an existing identity, validate the immutable request/snapshot against the stored row and its recorded precision-release provenance. Only when no row exists should the writer resolve the currently approved precision release and validate a new-write payload. The eventual insert must bind that release identity atomically with the conversion snapshot.

This is a static code-path finding. No code, schema, conversion record, or financial data was changed. It does not establish that production currently runs a mismatched ICU dataset; it identifies a deterministic replay hazard if runtime metadata changes.


## FX API caller replay boundary — 2026-11-05

The order FX server function in `src/lib/api/commerce.functions.ts` independently resolves both source and target precision and calculates the target amount before it calls `persistCurrencyConversion`. Therefore, changing only the lower-level writer to load an existing row before runtime resolution would be insufficient: the API caller can still reject or recalculate an exact retry under current runtime metadata before the writer sees it.

The registry-aware refactor must move the replay decision to the server boundary (or expose a single writer operation that owns it end-to-end): authenticate and authorize the order, locate the immutable conversion identity, and return an exact matching stored record without recomputing precision or target amount. Only a genuinely new conversion may resolve precision from the active approved release, calculate the amount, and atomically persist the release identity. Historical order source precision must come from the order's immutable snapshot when that provenance exists; a missing historical release remains `legacy_unknown` and must not be filled from today's runtime.

This is a static caller/writer interaction finding. No code, schema, conversion row, or financial data was changed. The current EGP-only order creation path remains unchanged.


## Immutable schema and retry-identity audit — 2026-11-05

Reviewed migrations `0018_currency_conversion_snapshots.sql`, `0022_currency_conversion_idempotency_payload.sql`, and `0072_tahawy_aggregation_book.sql` against the current writers:

- FX conversion identity is uniquely constrained by purpose, reference type, reference ID, and rate-snapshot ID. The database rejects a second insert for that identity and makes both the snapshot and conversion immutable. This is a sound persistence boundary, but it does not make an API retry succeed if the caller recomputes precision before reading the existing row.
- The conversion row stores the numeric source/target digit counts and rounding/rule version, but no registry release ID. The immutable values can be replayed as facts, but their authoritative precision dataset cannot currently be identified.
- TAHAWY aggregation entries store source currency, digits, source amount, source entitlement linkage, and an idempotency key; reversal triggers require exact source-context matching. They likewise have no registry release identity. A future additive provenance field must be included in reversal equality checks and read-side grouping, while existing rows remain `legacy_unknown`.
- Neither migration provides a registry table or an FK proving a currency/digit pair against an approved release. Existing digit range checks (0–4) are structural bounds only, not canonical precision validation.

Implementation consequence: do not weaken or replace existing unique/immutable/reversal triggers. Any registry migration must be additive, retain old rows without fabricated provenance, bind new records to an immutable release/code entry, extend the TAHAWY reversal equality contract, and test populated-database migration plus exact replay under a changed active release. No migration or data change was made during this audit.

## Order snapshot and replay boundary — 2026-11-05

A focused trace of the active order-placement path and the historical snapshot migrations confirms the following:

- `migrations/0002_commerce_core.sql` initially defines `products.price_minor`, `products.currency`, and the corresponding `orders.unit_price_minor`, `orders.total_minor`, and `orders.currency`. The order row therefore captures the commercial price and currency at placement; it does not contain a precision-digit field or registry-release identifier.
- The current `placeOrder` handler reads the product's stored integer price/currency, calculates the order total in integer minor units, then inserts the unit amount, total, and currency into `orders` in the same guarded stock/order/event batch. Its idempotency branch returns the already stored order before re-reading the product or recalculating the amount. This preserves the order's original amount/currency on retry, but does not supply missing historical precision provenance.
- Product creation remains EGP-only and converts the entered major amount with an explicit two-digit argument. This supports the current EGP path only; it is not a general multi-currency precision contract.
- `migrations/0009_order_snapshot_integrity.sql` enforces quantity × unit-price arithmetic. `migrations/0062_order_snapshot_immutable.sql`, corrected by `0098_order_snapshot_guard_exception.sql`, protects the order's commercial snapshot including currency. These controls make the existing amount/currency snapshot durable; they do not prove which currency dataset or precision release was used.
- `migrations/0050_commerce_currency_code_shape.sql` validates only a three-letter uppercase code. Its own comment explicitly leaves supported currency and precision responsibility to the runtime currency registry. Code-shape validation is not ISO membership or precision validation.
- The FX reporting conversion handler loads the immutable order amount/currency, then calls `getCurrencyMinorDigits` for the source currency and target currency before calculating the target amount and invoking the persistence writer. The writer's own idempotency check therefore cannot alone make a replay independent of current runtime metadata: the API caller can fail or recalculate before the writer gets a chance to return the existing conversion.
- The TAHAWY aggregation-choice handler has a safer replay ordering in the inspected path: it looks up the idempotency key and validates the stored request/beneficiary before calling `getCurrencyMinorDigits` for a new choice. A matching retry returns the stored source currency and digits without consulting current runtime metadata. Preserve this ordering when adding registry provenance.
- The order snapshot should be the source of truth for historical sale amount/currency. A future precision registry must not retroactively assign today's registry release or today's runtime digits to existing orders. If the historical release cannot be proven, preserve it as `legacy_unknown`; new orders should bind an approved release and matching currency entry at creation.
- Do not add a precision column and then populate old orders from current `Intl`. Any schema addition must be nullable/additive for legacy rows, immutable for newly bound snapshots, and coordinated with every order creation/import/replay path and its tests.

### Acceptance tests required before registry activation

1. Place an order, change the product price/currency afterward, and prove the historical order amount/currency remain unchanged.
2. Replay the same order idempotency key after product edits and prove the exact stored order is returned without recalculation.
3. Replay an existing FX conversion after changing the active precision release/runtime metadata; prove the API returns the exact immutable stored conversion before resolving current precision.
4. Create a new FX conversion and prove both source and target currency/digits/release references are validated and stored atomically.
5. Replay an existing TAHAWY aggregation choice after changing the active release; prove the stored row is returned without runtime precision lookup.
6. Upgrade a populated database with legacy orders/conversions and prove their unknown provenance remains null/legacy rather than being inferred.

## FX retry defect — caller and writer both resolve current precision too early (2026-11-05)

The focused source trace establishes two independent early-resolution points in the reporting conversion path:

1. The API handler authenticates the merchant, loads the fulfilled order and immutable exchange-rate snapshot, then calls `getCurrencyMinorDigits` for both currencies and calculates `targetAmountMinor` before calling `persistCurrencyConversion`. A retry can therefore fail at the API boundary before the persistence writer is reached.
2. `persistCurrencyConversion` itself loads the rate snapshot, resolves both currencies through `getCurrencyMinorDigits`, and compares the supplied digits with current runtime metadata before calling `readExisting`. Even a direct caller that supplies the old immutable digits cannot reach the existing-row lookup when current metadata differs.

The lower-level `validateCurrencyConversionWrite` also calls `assertCurrencyConversionMatchesSnapshot` before `resolveCurrencyConversionRetry`. That ordering is appropriate for a new write, but not for an existing immutable retry whose original precision metadata must be authoritative.

### Required safe separation

- Authenticate and authorize the business reference first, exactly as today.
- Read the existing conversion by its complete logical identity (purpose, reference type, reference ID, and rate snapshot ID) before resolving active runtime precision.
- If a row exists, validate only immutable economic identity available independently of current precision: source amount and source currency from the authorized order snapshot; target currency and rate-snapshot identity from the immutable exchange-rate snapshot; then compare the stored record's complete persisted identity. Return the stored conversion unchanged. If any economic identity differs, fail closed for manual reconciliation; do not calculate a replacement.
- Only when no row exists may the caller resolve the approved active precision, calculate the target amount, and validate the arithmetic against the immutable rate snapshot.
- The writer must repeat the existing-row-first check itself so all callers receive the same protection. Its create path must retain current snapshot arithmetic validation, unique-identity enforcement, insert acknowledgement checks, and winner reconciliation.
- A race between the initial lookup and insert remains governed by the database unique identity. After a conflict, reload the winner and compare the immutable business identity without requiring current runtime precision to match the historical row.
- Do not weaken immutable triggers, uniqueness, or reversal rules. This change is a retry-ordering correction, not permission to rewrite historical FX values or settle money.

### Required regression tests before changing the live path

1. Existing exact conversion is reused when the active runtime precision resolver now throws for one of its currencies.
2. Existing conversion is reused when runtime digits differ from the stored historical digits, provided order amount/currency and rate-snapshot identity still match.
3. Existing conversion is rejected when the authorized order amount/currency or rate-snapshot target currency differs from the stored economic identity.
4. New conversion still fails closed when active precision is unavailable or invalid.
5. New conversion still validates target arithmetic against the immutable rate snapshot and rounding rule.
6. Concurrent creation/retry still converges on one immutable row; a conflicting winner is rejected without mutation.
7. API-level regression proves the handler returns the stored conversion before calling the runtime precision resolver.

## Test seam and implementation gate for API-level FX retry (2026-11-05)

The current test inventory has unit coverage for the pure conversion idempotency helpers and SQLite integration coverage for the persistence writer, including exact retries, conflicting payloads, concurrent writers, immutable-row protection, and ambiguous insert acknowledgements. It does not currently expose a dedicated test for the exported `createOrderReportingConversion` server handler. Therefore the API-level regression in the preceding section cannot be claimed covered by the existing writer tests.

Before changing the API handler, introduce a narrow dependency seam rather than mocking the entire TanStack server runtime: isolate the authenticated-order/rate-snapshot lookup and the existing-conversion-first decision into a server-side commerce service with explicit database and precision-resolver dependencies. Keep authentication/merchant ownership enforcement in the handler, and pass only the verified order and snapshot records into the service. This permits deterministic tests that prove:
- an exact historical conversion returns before the precision resolver is invoked;
- mismatched order amount/currency or FX pair fails closed;
- a missing conversion invokes the approved precision resolver exactly once and then validates arithmetic;
- an existing conversion never causes a write, update, payout, or settlement.

Do not export a production test bypass, accept client-provided historical digits, or weaken merchant ownership checks to make the test easier. The existing writer integration tests remain necessary but are not a substitute for the API service tests. No production code change was made in this audit pass.

## FX historical retry-first implementation update (2026-11-05)

Implemented on the feature branch:
- `findExistingCurrencyConversionForRetry` reads by the full logical identity before runtime precision resolution and compares the stored source amount/currency and target currency with the authenticated business snapshot plus the immutable exchange-rate pair.
- `persistCurrencyConversion` now calls this retry-first lookup before reading current runtime minor-unit metadata. Existing rows are returned unchanged; conflicting business identity fails closed.
- The fulfilled-order reporting API performs the same lookup after verifying the merchant-owned fulfilled order and loading its rate snapshot, but before either `getCurrencyMinorDigits` call.
- SQLite writer tests cover reuse of a stored conversion whose historical precision differs from current runtime metadata, and reject a changed trusted source amount.
- `tests/commerce-security.test.ts` asserts that the actual reporting handler places the retry lookup before both precision lookups and returns the stored target amount for reuse.

Verification boundary: CircleCI passed for the API-ordering test commit `77553803d498f6e2755ccb02595f22475a94dd2e`. The API ordering assertion is a source-level contract test, not a full invocation of the TanStack server function with a mocked D1 database and precision resolver. A dedicated service-level/API execution test remains a follow-up before declaring the entire FX retry path fully covered. No settlement, payout, or historical ledger mutation was introduced.

### Concurrency-race precision-drift correction (2026-11-05)

A second-order race was identified after the initial retry-first implementation: a historical conversion could be inserted by another request between the first lookup and the pre-insert read, or win the unique-key race. If either path used the strict new-row precision validator, a legitimate historical retry could still fail when runtime precision had drifted.

Corrected `persistCurrencyConversion` to:
- perform a second business-identity retry lookup immediately before new-row validation/insertion;
- use the same precision-independent identity check when reconciling a unique-key race winner;
- only validate current precision and arithmetic when no historical row exists.

Added an integration test rejecting a retry whose requested target currency differs from the immutable exchange-rate pair. Existing tests also cover historical precision drift and source-amount conflict.

CircleCI passed for implementation commit `aa292a26c82ea5660c325fa6684efe550eaf6b0c`. The subsequent target-currency test commit `c0d76d687a63d8e6dc2b92a82f9975fd44520fcd` has not yet reported a status at documentation time. The dedicated API execution test remains outstanding; the existing API test is source-ordering coverage only.

### Runtime-tested fulfilled-order reporting service boundary (2026-11-05)

Extracted the post-authorization FX reporting workflow into `src/lib/commerce/fulfilled-order-reporting-conversion.ts`. The API handler remains responsible for authenticating the merchant and loading an order constrained by both merchant ID and `status='fulfilled'`; it passes only the persisted order ID, amount, currency, and requested snapshot ID to the service.

The service loads and validates the exchange-rate snapshot, checks for an immutable historical conversion before resolving current runtime precision, and only calculates/persists a new reporting conversion when no prior row exists. It does not settle or pay funds.

Added SQLite-backed runtime tests for:
- reusing a historical row whose stored precision differs from current runtime metadata, with no duplicate write;
- creating a new conversion from the persisted fulfilled-order amount and the stored rate snapshot;
- source-level API boundary checks confirming authentication/ownership/fulfilled-state constraints remain in the handler and the handler delegates to the tested service.

Commits `0333d8045eca1e02a10a2002076000634bd05d12`, `40963b21654426948065db997656a2ac8a0a6192`, `52e79e26169b7b4b0ba3e36ee712da0efa536334`, `967324b252717f5b74842aaaba5fae5079edc640`, and `32757a0af64f991c82ae05eda826da30e7e67a9d` all report CircleCI success. The documentation update was also rechecked after a transient failure and now reports CircleCI success.

### TAHAWY aggregation precision provenance guard (2026-11-05)

A further audit found that `recordMyTahawyAggregationChoice` was stamping `source_minor_digits` by calling runtime `Intl` metadata at claim time. That value is not a historical order snapshot and must not be presented as authoritative precision provenance.

The claim path now follows the currently enforced product/order creation contract:
- EGP orders use the explicit two-minor-digit contract already enforced by EGP-only product creation.
- Non-EGP source currencies fail closed; no aggregation claim is written until an approved precision-registry release can prove their order-time precision.
- Existing claims and reversals remain immutable. No historical precision is rewritten.
- A source-level security contract test ensures this handler no longer calls `getCurrencyMinorDigits`.

This is a deliberately narrow compatibility guard, not a general multi-currency precision solution. Expanding product/order currency support requires adding immutable precision provenance to the order snapshot and its writers before enabling further currencies.

## Follow-up call-site audit — 2026-11-05

Branch-head evidence reviewed: `8b29e6a16f9ef2a5ba4bf5f58b3c4fac88c91d5e` (`fix/commission-reserve-terminal-states`). The combined CircleCI status for that exact head was **success** at the time of review. This audit note is a documentation update; it does not activate or authorize any financial path.

### Additional verified boundaries

- `recordMyTahawyAggregationChoice` currently accepts only `EGP` source entitlements and binds `source_minor_digits = 2`. This is consistent with the currently supported EGP-only order-creation contract, but is not a general multi-currency precision solution. Other currencies are rejected rather than inferred from `Intl`.
- `summarizeTahawyAggregationByCurrencyContext` groups by the pair `source_currency + source_minor_digits`. It does not distinguish registry release, source dataset, or precision-evidence hash. This is safe only as a provisional display grouping; it must not be treated as a canonical valuation context once multiple precision releases or legacy-unknown records are present.
- `convertCurrencyViaGoldReference` accepts source/target minor digits as caller-provided inputs and validates only their numeric range. The gold quote prices are expressed in those minor units, but the conversion helper itself cannot prove the currency/digit mapping or registry provenance. Callers must not persist or settle its output as a financially authoritative conversion without a trusted, versioned precision context and verified quote evidence.
- `convertTahawyExact` and `convertTahawy` likewise accept caller-provided precision digits. They are arithmetic helpers over an already-validated FX quote, not quote validators or precision authorities. The exact helper preserves a fractional TAHAWY remainder, but that does not supply missing precision provenance.
- The reporting/comparison FX writer's retry-first behavior preserves the precision and converted amount already stored in a matching historical row. For a new conversion, it still resolves precision from runtime `Intl`; this remains a temporary fail-closed limitation, not a registry-backed approval.

### Required gates remain unchanged

1. Do not expand TAHAWY aggregation beyond EGP until source-time precision provenance is available and validated.
2. Do not enable gold-based financial conversion or settlement solely because the arithmetic helper passes its tests.
3. Do not merge TAHAWY balances across contexts that differ by precision-release provenance.
4. Do not backfill registry versions into historical rows using current runtime metadata.
5. A registry migration remains blocked on complete writer/reader inventory, authoritative source/version evidence, licensing review, and explicit owner approval.

### TAHAWY aggregation read-path finding — 2026-11-05

The owner-facing aggregation summary query currently reads only `entry_kind`, `route_choice`, `amount_tahawy`, `source_currency`, and `source_minor_digits`. The ledger schema also stores optional `source_fx_snapshot_id`, `source_fx_rule_version`, `source_fx_rate_source`, `source_fx_effective_at`, and `source_fx_context`, but the current read path does not select or validate those fields.

Current claim creation writes those FX-context columns as NULL, so the present EGP-only claim path does not fabricate an FX context. However, any future writer that populates those columns could have its context silently omitted from the current summary grouping. Therefore:
- The existing summary is valid only for the currently implemented no-FX aggregation claims grouped by currency and minor digits.
- Do not introduce non-NULL FX context into aggregation claims until the reader selects and validates the complete context and the grouping key includes its approved immutable identity.
- Do not interpret this as a defect in historical rows or alter existing ledger entries; this is a forward-compatibility gate.
- A future implementation should use a structured, canonical context identity (including quote snapshot/rule/source/effective instant and approved precision release), not raw JSON string equivalence alone, and should fail closed on incomplete or conflicting context.


## Revalidated writer boundary — 2026-11-05

**Evidence commit inspected:** `b498bb4c1e11063f9f7c3970a4cfae4f6f468476`  
This checkpoint narrows and updates several earlier observations. It is not a claim that the repository-wide inventory is complete.

### Confirmed active call paths

1. **Product creation — EGP-only fixed precision.** `src/lib/api/commerce.functions.ts` validates the major-unit input with `majorToMinorUnits(price, 2)` and writes `currency='EGP'` with the same two-digit conversion. The helper itself accepts caller-supplied digits and does not resolve currency metadata. This is currently constrained to EGP at this server boundary; do not generalize the helper or product writer to arbitrary currencies without an explicit currency-to-precision authority.
2. **TAHAWY aggregation-choice claim — EGP-only fail-closed path.** `recordMyTahawyAggregationChoice` derives entitlement, beneficiary, amount, and currency from server-side rows. It rejects every source currency other than EGP, then stores `source_minor_digits=2`. This handler no longer calls `getCurrencyMinorDigits`; earlier inventory wording that described runtime Intl resolution in this handler is superseded by this checkpoint. The handler records a held-source claim only and explicitly keeps issuance and live-currency settlement disabled.
3. **Fulfilled-order reporting conversion — runtime Intl remains active.** `src/lib/commerce/fulfilled-order-reporting-conversion.ts` loads a rate snapshot, checks that its source currency matches the fulfilled order, resolves source and target digits through `getCurrencyMinorDigits`, computes target minor units, then calls `persistCurrencyConversion`. This is a reporting-only path, not settlement.
4. **Conversion persistence — runtime precision revalidation, no registry version.** `src/lib/commerce/currency-conversion-writer.ts` re-resolves both currencies through `getCurrencyMinorDigits` before a new insert and stores the digits, amount, rate snapshot, rounding rule, and conversion rule version. `currency-conversion-idempotency.ts` includes digits and arithmetic/rule fields in retry equality, but neither payload nor stored row carries a currency-registry release/version. Existing conversion retries reuse the immutable stored digits and target amount after checking source amount/currencies and the rate snapshot pair; they do not rewrite history.

### Confirmed constraints and unresolved points

- `majorToMinorUnits` is a decimal-string/BigInt conversion helper with a caller-supplied digit count. It is not a currency registry and must remain behind a trusted currency boundary.
- `getCurrencyMinorDigits` relies on the deployed runtime's `Intl.supportedValuesOf("currency")` and `Intl.NumberFormat`. No pinned ICU/CLDR release or immutable registry identifier is persisted by the reporting writer.
- The currently confirmed financial-facing server callers in this checkpoint are the EGP-only product writer, EGP-only TAHAWY claim writer, and reporting conversion orchestrator. This is a bounded call-site inspection, not a proof that no other callers or indirect writers exist.
- `tahawy-fx-conversion.ts` accepts caller-supplied source/target digits for pure arithmetic and preserves exact fractional remainders in its exact result. No production writer or activated settlement path was established by this inspection.
- The currency precision registry migration remains blocked. Do not seed a partial registry, infer historical precision provenance, change FX arithmetic, or enable new currency support from this evidence alone.

### Acceptance work still required

- Complete repository-wide import/call graph and database writer inventory, including indirect imports and scripts.
- Record pinned Bun and local Workerd ICU/CLDR metadata from CI, then separately establish whether the deployed Cloudflare runtime reports the same metadata; local Workerd is not proof of production runtime identity.
- Select an authoritative dataset and document source, version, update cadence, licensing/redistribution permission, and effective-date policy.
- Design additive immutable release/entry tables and source-time provenance only after the source decision; preserve legacy rows as `legacy_unknown`.
- Add clean-install and populated pre-migration upgrade tests, writer/read-path compatibility, retry equality, and mismatch/fail-closed tests before any activation.


### Raw-byte revalidation note — 2026-11-05

The same Library artifact was materialized without conversion and re-hashed in the current audit. SHA-256 and byte length match the prior record exactly. XML parsing confirms no conflicting code→numeric-code or code→minor-unit mappings. This closes the retained-file integrity/reproducibility check, but not independent origin authentication, licensing, or activation. The 13 Node v22.16.0 / ICU 77.1 mismatches remain diagnostic-only; Bun and the Cloudflare Worker runtime must be measured separately before any resolver replacement.


### Pinned Bun and local Workerd diagnostic — 2026-11-05

- Added a source-labelled 18-code regression vector extracted from the retained List One XML, including EGP, zero-/three-/four-digit examples, and fund examples. The fixture has unique codes and bounded precision; it is a diagnostic vector, not an activated registry.
- Pinned CircleCI to Bun `1.4.4`; the project lockfile pins Wrangler `4.151.1`. The Cloudflare build branch now runs `bun run test:currency-precision-runtime` after `build:cloudflare` and `check:server-transport`.
- The diagnostic compares the pinned Bun runtime with Wrangler local development / local Workerd, records reported Node/ICU/Workerd versions where exposed, validates exact code coverage, and stores `test-results/currency-precision-runtime.json` as a CircleCI artifact.
- Added unit coverage for the diagnostic vector and collector. CircleCI `ci/circleci: verify` passed for exact commit `578c95f4a9efb88121de8692a44348b7701355c6` ([workflow/job](https://app.circleci.com/workflow/33d1161b-cf30-4b0d-8254-ba76b93058e2/job/51851f68-f1d3-4cd0-bc09-b4deac891264)).
- The job page requires CircleCI login in the available inspection session, so the JSON artifact's measured precision values have not been independently read back here. CI success proves the diagnostic command completed and wrote its artifact; it does not prove that Bun and Workerd match the XML or each other. No mismatch count or runtime precision outcome is asserted.
- This is local Workerd evidence, not deployed Cloudflare production-runtime evidence. The current Intl resolver remains unchanged; no registry release, non-EGP activation, conversion settlement, or historical precision rewrite was performed.


### Historical batch preview currency aggregation correction — 2026-11-05

The owner-only historical 1%→2.5% batch preview previously summed minor-unit amounts across currencies despite marking source precision `legacy_unknown`. This has been corrected: the endpoint now groups eligible record counts by currency, does not produce monetary aggregate totals, and retains per-allocation amounts only. The local Worker RPC security test seeds both EGP and USD historical allocations and checks both groups plus the explicit no-total boundary. A pure helper test and adaptation guard protect this rule.

CircleCI passed on exact commit `00464a278ff5678838d061a5c4dce262650bf6a8`. This is a read-only preview correction; no receivable, collection, beneficiary payout, or historical financial mutation was introduced.


### Financial read-model aggregation and display correction — 2026-11-05

- Merchant dashboard previously summed fulfilled `orders.total_minor` into one scalar without a currency partition. It now reports the count of fulfilled orders instead; individual new EGP buyer-paid snapshots may use the EGP formatter, while legacy or non-EGP order amounts are displayed as raw minor units with an explicit precision warning.
- Public and merchant product price formatters now fail closed for non-EGP currencies by showing raw minor units and a warning rather than dividing by 100 or relying on host `Intl` precision.
- Owner Budget Surplus summary no longer sums `amount_minor`; it reports entry counts by currency/bucket only. Individual amounts are displayed as raw minor units, with a visible warning that historical precision provenance is unverified. `Intl.NumberFormat` was removed from that owner ledger view.
- Added adaptation checks that prevent cross-currency dashboard totals, owner Budget Surplus minor-unit sums, and unverified precision formatting from being reintroduced.
- Exact CircleCI passes: API change `b655e8209553677f7eaa4752454c880818102862`; merchant dashboard change `15ae09402bfdc17a63a67a7a0e1ca667fde18fd2`; public formatter `b734c4a76b4def758fb56b2a3cbe367fa36f3e8c`; owner ledger formatter `b3693a0787976fd2d5ebaa51a8911c2d0538294c`; adaptation guard `7d466311fffcccd9ea130451c1553bb66bb76653`.
- These changes do not add currency precision snapshots or registry release IDs. They prevent unsupported aggregation/formatting until that coordinated migration exists.


### Final read-model guard verification — 2026-11-05

The merchant dashboard, public catalogue, and owner Budget Surplus read paths now fail closed rather than formatting unsupported non-EGP amounts using the runtime's default exponent. The merchant dashboard shows a fulfilled-order count rather than a monetary scalar; legacy order rows and non-EGP product prices render raw minor units with a warning. Budget Surplus summaries are count-only by currency/bucket and detailed entries remain raw minor units. The exact adaptation-guard commit `7d466311fffcccd9ea130451c1553bb66bb76653` passed CircleCI, as did the corresponding API/UI commits `b655e8209553677f7eaa4752454c880818102862`, `b3693a0787976fd2d5ebaa51a8911c2d0538294c`, `15ae09402bfdc17a63a67a7a0e1ca667fde18fd2`, and `b734c4a76b4def758fb56b2a3cbe367fa36f3e8c`.


### Exact minor-unit transport in owner and merchant views — 2026-11-05

- Merchant dashboard order rows now carry `total_minor` as decimal text at the API boundary (`CAST(... AS TEXT)`), avoiding JSON/JavaScript number precision loss for legacy 64-bit integer values. The UI converts only a safe, snapshot-required EGP value for formatting; every other row remains raw text with a precision warning.
- Owner Budget Surplus detail rows likewise return `amount_minor` as decimal text and render it without `Number` or locale conversion. Currency/bucket summaries remain count-only.
- The local Worker/D1 RPC security harness now asserts the legacy USD order's `total_minor` is serialized as text and that no cross-currency `salesMinor` scalar is returned. Exact commit `4dee37423c6f359149eb4ccfef90a1365448cf66` passed CircleCI.


## 2026-11-06 — Source-writer and immutable precision-context trace (P0-A task 2)

**Scope:** branch source inspection of the order/commission writer in `src/lib/api/commerce.functions.ts`, the reporting-conversion orchestrator, and migrations 0063–0072, 0122, 0153 and 0154. This closes several previously open writer questions but is not yet a repository-wide proof.

### Confirmed source writers and stored context

| Source / writer | Persisted fields observed | Precision provenance finding |
|---|---|---|
| New product and order path | Product creation writes `currency='EGP'` and converts price with `majorToMinorUnits(price, 2)`. Migration 0153 requires the new buyer-paid commission snapshot to be EGP and binds gross, fee, buyer payable, seller net and policy versions; migration 0154 binds allocation to that snapshot. | New operational order path is deliberately EGP/2-digit only. The order snapshot has no currency-registry release ID or explicit `minor_digits` column. This is a constrained policy boundary, not a general currency registry. |
| Commission allocation and four TAHAWY component accruals | Fulfillment writer inserts `commission_component_accruals` with allocation/order IDs, component, exact TAHAWY text, currency, commission rule version, held status and idempotency key. Migration 0068 requires a matching immutable allocation snapshot. | The accrual table has no source minor-unit amount, minor digits, or precision-registry version. Currency lineage is through the allocation/order. |
| Association TAHAWY rewards | Fulfillment writer inserts exact TAHAWY amount, currency, rule version, merchant/product/order identity and eligibility snapshot. Migration 0069 validates allocation/order/currency/rule and eligibility. | No source minor-unit amount, minor digits, or registry version is persisted on this reward row; precision lineage is indirect through allocation/order. |
| Registration-tree and horizontal transaction-referral rewards | Referral reclassification writer inserts `amount_minor`, currency, rule version and attribution/eligibility evidence. Migration 0064 enforces currency equality with the allocation and immutable financial facts. Migration 0071 adds exact `amount_tahawy` to registration-tree rewards. | Neither reward table stores `minor_digits` or a precision-registry release. The tree TAHAWY addition also has no precision version. Transaction-referral reward has no TAHAWY amount column in the inspected migration. |
| Minor-unit Budget Surplus | Fulfillment/reclassification writers insert `amount_minor`, currency, bucket/reason and idempotency key. Migration 0063 enforces currency equality with allocation, bucket caps and immutability. | No minor digits or precision-registry version. New-order source lineage is EGP through the allocation; legacy rows must not be retroactively assigned that context without evidence. |
| TAHAWY Budget Surplus | Fulfillment writer inserts exact `amount_tahawy`, currency, component/reason and idempotency key. Migration 0068 ties currency to allocation and makes entries immutable. | No source minor-unit amount, minor digits, or registry release. Currency lineage is indirect through allocation. |
| TAHAWY aggregation claim | `recordMyTahawyAggregationChoice` inserts source amount/currency and `source_minor_digits=2`; current source types are Association and registration-tree rewards. | Explicit EGP-only guard and 2 digits. This is fail-closed and must remain so; no authoritative registry release is attached. |
| Reporting FX conversion | `fulfilled-order-reporting-conversion.ts` resolves source/target digits via `getCurrencyMinorDigits`; `currency-conversion-writer.ts` revalidates them and persists amounts, currencies, digits, rate snapshot, rounding rule and conversion-rule version. | The digits are persisted, but no ICU/CLDR/runtime metadata identity or immutable currency-registry release is stored. Existing retry reuses stored precision and amounts; do not recalculate historical rows. Purpose remains reporting/comparison only; settlement is rejected. |

### Findings and boundaries

1. The new ordinary-commerce path is currently protected by an EGP-only product writer and EGP-only immutable buyer-paid order snapshot. That makes the current 2-digit assumption bounded for newly created orders, but does not establish historical precision provenance for legacy rows or justify multi-currency enablement.
2. The downstream component, Association, referral, and Surplus ledgers preserve currency and immutable lineage, but most do not independently snapshot minor digits or a registry release. Their current source context is inherited through the immutable allocation/order chain.
3. The aggregation book does snapshot `source_minor_digits`, but its writer currently supplies the literal value 2 only after rejecting non-EGP sources. It does not prove the digits from a versioned authority.
4. The only active financial reporting path found using runtime `Intl` precision is the fulfilled-order reporting conversion path. The runtime helper is not an accounting authority and its ICU/CLDR identity is not pinned into the conversion row.
5. No writer inspected here justifies adding precision values to old financial rows by inference. Preserve legacy rows as unknown where source-time provenance is absent.

### Next dependency-ready work

- Complete the repository-wide import/call graph for all currency and amount writers/readers, including indirect modules, tests, scripts and any Worker entrypoints.
- Read back the CI runtime diagnostic artifact to establish the measured pinned Bun/local Workerd result; current CI success alone does not reveal the artifact values. Do not extrapolate local Workerd metadata to deployed Cloudflare.
- Resolve the authoritative dataset, versioning/effective-date policy, classification scope, and dataset-specific redistribution/licensing permission with SIX/ISO or counsel. Until resolved, no vendored registry or production seed.
- After those gates, design an additive immutable precision-context parent/snapshot that can be inherited by downstream ledgers without rewriting existing rows. Define an explicit `legacy_unknown` state and prove populated upgrades before runtime changes.
- Add tests proving EGP order snapshot → allocation → all derived ledgers retain one currency/precision context, plus mixed-context rejection and historical immutability. Do not enable multi-currency order creation or aggregation.

**P0-A task 2 status:** source-to-ledger mapping materially advanced; repository-wide enumeration, CI artifact readback, registry authority/licensing, and immutable source-time precision contract remain OPEN. No source, schema, arithmetic, or financial behavior was changed by this audit.


### Repository-wide TypeScript call-graph pass — 2026-11-06 (continued)

The follow-up pass covered the complete src/ and scripts/ path inventory (202 tracked TypeScript/TSX/JavaScript-module files identified from the recursive branch tree), then inspected the commerce, FX, referral, and TAHAWY modules most likely to own financial writes. This is a targeted source call-graph pass, not a claim that every one of the 202 files was opened individually.

**Application call sites established from src/lib/api/commerce.functions.ts:**

- majorToMinorUnits is used only by createProduct validation and its insert. Both hardcode EGP and two digits; the product row stores price_minor and currency='EGP'.
- resolveFulfilledOrderReportingConversion is the only application API call into the reporting FX conversion service. It is merchant-authenticated and loads an owned fulfilled order before passing the immutable order amount/currency and a selected rate-snapshot ID.
- No direct application call to getCurrencyMinorDigits, calculateTargetMinorUnits, persistCurrencyConversion, or the legacy convertCurrencyViaGoldReference / convertTahawyViaGoldReference helpers was found outside the reporting conversion service/writer chain.
- The gold-reference and TAHAWY FX modules are pure arithmetic/evidence helpers in the inspected source tree; their precision digits are caller-supplied inputs. They do not themselves load authoritative metadata or persist settlement.
- No INSERT writer for exchange_rate_snapshots or currency_conversions was found in commerce.functions.ts; the API reads a pre-existing rate snapshot and writes only a reporting conversion. The source and approval lifecycle of rate snapshots therefore remains a separate unresolved provenance question, not evidence of a currency registry.
- The runtime currency helper is consequently isolated to reporting/comparison conversion. It must not be reused as the source of precision for order placement, commission allocation, referral entitlement, TAHAWY, or cash settlement.

**Precision safety finding:** the checked-in 18-case diagnostic vector records several source/runtime disagreement cases in the existing audit. Since getCurrencyMinorDigits currently returns the runtime ICU/Intl result, a supported code whose runtime digits disagree with the diagnostic source vector can produce an incorrectly scaled reporting amount. This is not a cash-settlement path, but it is still a reporting-integrity risk. The current vector is based on the retained user-supplied List One artifact and has not been byte-authenticated against a fresh SIX origin download or cleared for redistribution. Do not turn the vector into a production registry or hard-coded accounting authority.

**Required disposition:** keep the reporting FX feature explicitly non-settlement; do not widen it or reuse its precision helper in financial ledgers. Before changing behavior, determine whether the owner wants reporting conversions disabled for non-EGP target currencies until a licensed, versioned precision authority is approved. Until that decision and provenance gate are closed, treat cross-currency reporting precision as unverified and never use it to move money.


### FX snapshot source and schema provenance — 2026-11-06

Migration inspection adds an important distinction between the three snapshot families:

| Snapshot family | Schema facts | Source/precision gap |
|---|---|---|
| exchange_rate_snapshots (0018, 0021) | Stores currency pair, scaled rate, rate source/reference, effective/captured timestamps; immutable and pair/identity/timestamp guarded. | Does not store source or target minor digits, precision registry version, provider-authentication result, or approved-source registry version. The inspected application API reads a selected snapshot but does not create it. |
| gold_reference_price_snapshots (0019, 0021) | Stores currency, minor_digits, purity, scaled price, source/reference, effective/captured timestamps; immutable and timestamp guarded. | Digits are stored but not bound to a precision-registry version or source approval evidence. No production application writer was identified in the inspected API. |
| currency_conversions (0018, 0022, 0023, 0073) | Stores source/target amounts, currencies, digits, rounding rule and conversion-rule version; immutable, unique logical identity, snapshot pair and rule/identity guarded. | It records the result's observed precision but not which currency metadata release produced it. The writer recomputes digits from runtime Intl for new rows; exact retries reuse persisted values. |

Migration 0074 requires a TAHAWY aggregation FX snapshot reference to match source currency, source label and effective timestamp, but this validates linkage, not provider authenticity or precision-registry authority. The current aggregation claim writer stores no FX evidence at all for the supported source-choice path; settlement remains disabled.

**Open provenance dependency:** identify the trusted operational process that inserts exchange-rate and gold-reference snapshots, including its server-controlled provider registry, authentication, source response reference/digest, precision metadata source and review/approval path. Schema constraints and non-empty rate_source strings do not establish that process. Do not treat a browser-supplied label or a manually seeded database row as an authenticated market quote.

**Precision implication:** the current FX snapshot cannot independently prove its source/target digits. The conversion writer supplies runtime-resolved digits at conversion time. Gold snapshots carry digits but cannot reproduce why those digits were selected. A future additive design should attach immutable precision-context IDs to both currency legs and gold snapshots, while preserving legacy rows as provenance-unknown; do not retrofit existing snapshots by guessing.


## Newly confirmed runtime precision risk — 2026-11-06

The application helper `src/lib/commerce/currency-minor-units.ts` does not read SIX/ISO List One. It calls `Intl.supportedValuesOf("currency")` and `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`, which reflects the deployed runtime's ICU/CLDR data. The conversion writer uses this helper for both source and target currencies. The fulfilled-order reporting service first blocks non-EGP targets, but still permits a non-EGP source currency to be converted into EGP and resolves that source precision through runtime Intl.

The complete current SIX List One vs CLDR 49 comparison found 15 minor-unit differences (AFN, ALL, COP, HUF, IDR, IRR, IQD, KPW, LAK, LBP, MGA, MMK, SOS, SYP, YER). In each case CLDR's `digits` is 0 while SIX lists 2 or 3. Therefore the helper's comment calling this ISO minor-unit metadata is too strong, and non-EGP source conversions can produce incorrect reporting arithmetic for those currencies if such historical orders are present. No evidence has been gathered that such orders exist in the current database; do not assume either presence or absence.

**Owner decision required before code change:** approve or reject a temporary fail-closed restriction on *new reporting conversions with any non-EGP source currency*, in addition to the already-approved non-EGP target restriction. If approved, the writer should reject `purpose="reporting"` when `sourceCurrency !== "EGP"` before retry lookup, while preserving read-only access to historical conversion rows. This is a reporting safeguard only; it does not rewrite orders, snapshots, or historical conversions. The restriction would defer reporting conversions for any legacy foreign-currency orders until an approved precision registry release is available.

No code was changed in this audit. No historical rows or balances were changed. Comparison-purpose behavior is not included in this proposed reporting-only guard and must be reviewed separately before any use in financial calculations.


### Runtime-version qualification

The 15 mismatches above are measured between the current SIX List One and **CLDR 49**. They do not prove that the currently deployed Bun/Cloudflare ICU build returns those exact 15 CLDR 49 values; the precise runtime ICU/CLDR versions and the helper's actual outputs for those codes have not yet been captured. The confirmed fact is that the application reads runtime Intl data rather than an approved, version-pinned SIX registry, so the output is runtime-dependent and not traceable to an approved registry release. Treat wrong source precision as a credible unresolved risk, not as an observed production miscalculation. No production runtime was queried and no live order data was inspected.
## 2026-11-06 — Resolution of reporting-FX source-side precision risk

This section supersedes the earlier open owner-decision question above about whether to block new reporting conversions with a non-EGP source currency. The owner subsequently clarified that FX is display-only and not required for any financial report or commission workflow. The entire financial reporting conversion write/orchestration path has therefore been retired rather than selectively restricted by source currency:

- `fulfilled-order-reporting-conversion.ts` immediately rejects and performs no database access.
- `currency-conversion-writer.ts` rejects every `purpose="reporting"` write/replay before database access, for all source/target pairs.
- Regression tests prove no database access on both retired paths.
- Historical conversion rows remain immutable and are available only through explicit read-only history access.

The code retirement commit `370a0294292eb9cfd11aafd6a5c040f60a161d14` passed CircleCI. The current branch documentation head `56e920aca0b79228bb1e8224eda83e48344bcc7a` was also verified `ci/circleci: verify` success.

The generic `purpose="comparison"` writer remains a separate technical path and still writes to `currency_conversions`; it is not an approved product-display quote path and must not be used for customer-facing FX display. No production caller was identified. Product display needs its own isolated quote read model and must not persist into financial conversion/commission/order/reserve/wallet/reporting/settlement/payout records.

No foreign-currency product/order support, source precision registry, display quote provider, ingestion, or financial operation was enabled by this resolution.

## Current controlling status — 2026-11-07

This status supersedes older “in progress” dispositions and historical statements in this inventory that describe the reporting conversion handler as an active financial writer or ask whether new reporting conversions should be restricted by source currency.

- The fulfilled-order reporting conversion orchestration is retired and immediately rejects without database access.
- The generic conversion writer rejects every reporting-purpose request before database access. Its remaining comparison-purpose capability persists into `currency_conversions` and is **not** an approved product-display quote interface.
- No production product-display quote caller, provider client, cache, or ingestion path has been approved or identified in the reviewed application paths.
- Runtime `Intl`/ICU precision remains unsuitable as an authoritative accounting registry. The precision-provenance gap across product/order/allocation/child-ledger/TAHAWY records remains open.
- The EGP-only product/order guards remain in force. No foreign-currency order path is enabled.
- Historical conversion rows and financial snapshots remain immutable; no backfill, precision reassignment, or financial conversion was performed.

The current next engineering deliverable is a forward-only, owner-approved registry migration plan with a complete table/writer/reader impact matrix and acceptance tests. Implementation remains blocked on source licensing, registry provenance, and explicit activation approval. For product-price display, design a separate read-only quote/cache path; do not reuse the comparison writer.


## 2026-11-07 — Legacy comparison writer retired; product-display FX remains separate

This entry supersedes the preceding statements that the generic `purpose="comparison"` writer remains an available technical path.

- The application writer now rejects both `reporting` and `comparison` before database access.
- Migration 0158 rejects direct SQL inserts for both purposes in the current schema. Historical conversion rows remain immutable and read-only.
- The current writer tests assert reporting/comparison rejection before database access and preserve read-only lookup coverage for historical rows. SQL-level migration 0158 tests separately prove direct inserts are blocked while pre-existing rows remain readable.
- There is no approved product-display FX quote implementation yet. Do not reactivate the comparison writer or repurpose `currency_conversions`; product display requires an isolated display-only quote model/cache with separately cleared source, freshness and reuse terms.
- All financial-reporting FX language in this inventory is historical. The controlling owner policy permits FX only for indicative customer-facing product-price display and excludes commission/financial reports, reserves, wallets, settlement and payout.


## Current writer-inventory supersession — 2026-11-07

The older inventory entries describing `getCurrencyMinorDigits` as a production precision resolver, TAHAWY FX snapshots on new claims, and reporting/comparison as live conversion purposes are superseded.

- The runtime helper is now `getRuntimeCurrencyFractionDigits`, a diagnostic-only Intl formatting helper. The inspected active-branch commerce API does not import it.
- The current product/order/ordinary-commission path remains EGP-only. Product creation stores EGP using two digits; order placement checks EGP before stock reservation.
- New TAHAWY aggregation claims require a fulfilled, held, beneficiary-owned EGP entitlement, record exactly two EGP minor digits, and carry no FX evidence. Migration 0159 blocks FX evidence; migration 0160 enforces EGP plus two digits at SQL insert level. Both guards apply only to new claims: historical foreign-currency rows are not rewritten, and exact compensating reversals remain possible.
- New reporting/comparison FX conversion writes are blocked by application and SQL guards. Legacy rows are read-only.
- The only future FX capability under consideration is a distinct indicative product-display quote/cache path. It must not write to currency conversions, orders, commissions, reserves, wallets, TAHAWY, reports, settlement or payout.

This section controls current-state interpretation; prior detailed traces remain useful as historical defect/audit evidence, not as a description of active supported writes.


## 2026-11-07 — Controlling current writer and precision status

This entry supersedes earlier writer inventory rows and recommendations wherever they imply an active financial FX conversion path or runtime precision authority.

| Path / capability | Current disposition |
| --- | --- |
| Fulfilled-order reporting conversion service | Retired; immediate fail-closed rejection before database access |
| Currency conversion writer, `reporting` purpose | Retired; rejects before database access |
| Currency conversion writer, `comparison` purpose | Retired; rejects before database access |
| SQL inserts into `currency_conversions` for reporting/comparison | Blocked by migration 0158; historical rows remain unchanged |
| TAHAWY aggregation new claims with FX evidence | Blocked by migration 0159; historical FX-bearing claims and exact reversals preserved |
| TAHAWY aggregation current claim writer | EGP-only; source precision currently fixed at two digits after EGP validation, without a versioned precision release |
| Runtime precision helper | Renamed `getRuntimeCurrencyFractionDigits`; diagnostic/presentation metadata only |
| Customer-facing product-display FX | Not implemented; requires separate display-only quote/cache model, source rights, freshness policy, and customer display-currency preference |
| Foreign-currency product/order commerce | Not enabled; existing EGP gates remain |

Do not interpret older test suites pinned to pre-0158 schemas as proof that current financial conversion writes are permitted. Those tests preserve historical migration/writer behavior and retry compatibility only. Do not repurpose `currency_conversions`, `exchange_rate_snapshots`, or TAHAWY FX arithmetic helpers for storefront display quotes.

No new conversion, registry seed, precision release, foreign-currency activation, historical backfill, or financial mutation is authorized by this inventory. This is a documentation consolidation; no runtime behavior changed.


### Legacy conversion helper disposition — 2026-11-07

`currency-conversion-idempotency.ts` and `tahawy-fx-conversion.ts` are deprecated legacy helpers, not production services or approved product-display components. The former remains for historical compatibility tests; the latter remains for isolated arithmetic regression tests. Do not connect either to a new financial writer, TAHAWY aggregation claim, or storefront display quote path.
