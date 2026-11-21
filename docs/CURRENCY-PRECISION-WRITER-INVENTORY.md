# Currency Precision — Writer Inventory (P0-A2)

**Status:** IN PROGRESS — initial evidence inventory, not an exhaustive repository-wide proof  
**Branch:** `feat/partial-reversal-on-referral-settlement-stack-20261104`  
**Checkpoint:** 2026-11-09  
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
- `src/lib/commerce/commission-tahawy.ts` contains two separate rate helpers: deprecated `calculateCommissionTahawy` for historical 1% compatibility and `calculateCurrentCommissionTahawy` for the approved 2.5% rate. Both use exact BigInt arithmetic; `splitCommissionTahawy` applies the fixed 50/20/20/10 weights with largest-remainder conservation. The production fulfillment path uses the current 2.5% helper, not the legacy one. The module's amount argument is already a minor-unit integer; it does not identify the currency or validate how the caller selected its precision. The source order currency and amount basis therefore remain essential upstream evidence.
- `src/lib/commerce/merchant-listed-price.ts` accepts integer minor units and quantity, then keeps payable total equal to the merchant-listed gross basis; this aligns with the accepted rule that commission is calculated separately. Currency/precision validation is outside this pure helper.
- `src/lib/commerce/included-price.ts` is explicitly marked legacy/superseded and retained for compatibility tests; current order placement must not be routed back through this included-share experiment.
- The branch's current product creation path stores EGP and supplies 2 digits to `majorToMinorUnits`; this is a local EGP contract, not a general multi-currency precision source.

These observations add evidence about arithmetic boundaries, but they do not establish that the helper modules are all called in production paths or that all money writers/readers have been enumerated. Continue caller tracing through order creation, commission allocation, gold fallback, migrations and tests before designing a registry migration.


## Direct call-site audit — next pass — 2026-10-27

A branch-tree-driven inspection of the commerce modules and focused tests found the following concrete distinction between live server use and standalone arithmetic helpers:

- `majorToMinorUnits` has a live caller in `src/lib/api/commerce.functions.ts:createProduct`: request validation and insert both pass precision `2`, and the insert explicitly writes currency `EGP`. The helper is also directly covered by `tests/major-to-minor-units.test.ts`.
- `calculateCurrentCommissionTahawy` and `splitCommissionTahawy` are directly used in the order/commission server flow (the audited call computes from `order.commission_basis_minor`). The deprecated `calculateCommissionTahawy` 1% helper is not called by the production fulfillment path and remains only for historical compatibility tests. The current calculation consumes integer minor units; currency identity and precision correctness must be established by the order's persisted financial facts and upstream constraints.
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


## Governance reconciliation — approved evidence authority vs operational release — 2026-11-09

The historical candidate wording below predates and is superseded in part by the owner decision recorded in `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md`:

- On 2026-11-04, the project owner approved SIX Group / ISO 4217 Maintenance Agency Secretariat as the external evidence authority for currency codes and ISO minor-unit metadata. SIX is therefore no longer merely an unapproved candidate evidence source.
- On 2026-11-09, the owner-supplied 47,491-byte List One XML artifact was matched byte-for-byte to the independently mirrored `unitsml/iso4217` snapshot, with the mirror's fetch script identifying SIX's official download URL. This corroborates artifact identity and source chain, but is not a SIX signature, direct contemporaneous retrieval proof, latest-version proof, or commercial redistribution licence.
- These approvals do **not** approve bundling/re-publishing the full SIX dataset, importing the full currency table, activating an EGP release, enabling additional currencies, or backfilling historical financial rows. The supplied artifact is currently suitable as a pinned internal parser/schema-test reference only; production provisioning still requires the documented source-use/legal review, exact release proposal and explicit owner activation.
- The Unicode CLDR comparison remains useful for display/localization metadata, but CLDR's documented deviations from ISO minor units mean it must not replace SIX/ISO as the approved financial evidence authority.
- The approved 2026-11-09 superseded-release policy is also controlling: existing verified listings remain eligible on their pinned immutable release unless an explicit owner suspension takes effect; a newer release does not rewrite or automatically invalidate them. Unknown legacy listings remain blocked pending prospective revalidation. See the registry plan for the full approved rules.

This section reconciles evidence-source approval, dataset-use rights, and internal operational activation as three distinct gates. The dated 2026-10-27 research notes below are retained as history, not current approval status.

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

## Exact PR #72 product-to-financial-descendant trace — 2026-11-04

**Scope:** exact branch head `a46c2c8c451cba0336a23c5ab93d838821ab47eb`. This section records source evidence only; it does not authorize a new currency, precision, FX, or settlement capability.

### Root writer and commercial order snapshot

- `createProduct` in `src/lib/api/commerce.functions.ts` validates the submitted major-unit price with `majorToMinorUnits(price, 2)`, then inserts `price_minor` and literal `currency='EGP'`. The `products` schema (migration `0002`) has no minor-digit or registry-release field. Current product creation is therefore EGP-only in application code, but the value `2` is an unversioned writer assumption rather than a persisted source definition.
- `placeOrder` reads the product's `price_minor` and `currency`, computes payable total and commission basis from the listed price, then atomically inserts `orders.unit_price_minor`, `total_minor`, `commission_basis_minor`, and `currency` while decrementing stock. The order schema has no precision/version fields and the product-to-order snapshot carries currency identity and amounts only.
- The idempotent order replay and concurrent readback return/compare order identity, request facts, total, and currency, but cannot compare a precision definition because none is persisted on the product or order.

### Fulfillment allocation and descendants

- `updateOrderStatus(... fulfilled)` reads the accepted order and derives the commission allocation from `commission_basis_minor`, not from a client-supplied amount. The allocation insert snapshots gross amount, currency, commission rate basis points/version, commission split, TAHAWY component amounts and rule versions. It does not snapshot currency minor digits or a currency-definition version.
- Migration `0151_commission_rate_250bp_versioned.sql` adds an immutable commission-rate snapshot (100bp historical default / 250bp new-policy version). This is a commission-rate provenance field, not currency-precision provenance; it must not be treated as a substitute.
- In the same fulfillment batch, component TAHAWY accruals, referral reserve, Association minor-unit rewards, Association TAHAWY rewards, Association TAHAWY remainder surplus, Association minor-unit surplus/reserve, route fulfillment evidence, and the commission event are written or verified. Their rows retain allocation/order identity and/or currency, but no currency-definition release/version. The recovery readback verifies fulfillment, allocation, reserve/reward/surplus conservation, component accrual values, and route evidence; it cannot verify precision provenance that is absent from the source records.
- The new transaction-referral target migration `0150_transaction_referral_target_and_route_roles.sql` changes referral-target nullability and reinstalls financial guards; it is unrelated to currency precision and adds no precision provenance.

### Read paths and conversion writer

- `getOwnerBudgetSurplusLedger` groups minor-unit surplus by currency and bucket, and TAHAWY surplus counts by currency and component. It does not select or group by a persisted source exponent/definition version. TAHAWY amount text remains exact and must not be passed through SQLite numeric SUM.
- `getMyTahawyAggregationLedgerStatus` reads `source_currency` and `source_minor_digits`; the aggregation summarizer groups by currency and exponent only. There is no definition-version field in the claim-book row or response.
- Both TAHAWY source-claim branches resolve the exact entitlement and fulfilled order, but the referral branch does not join its `allocation_id` to `commission_allocations`; the Association branch joins its minor-unit reward/order context but also does not read precision from the allocation. Both then call `getCurrencyMinorDigits(source.currency)` at claim time. The claim insert persists the resulting numeric exponent only.
- TAHAWY claim retry readback selects amount, currency and exponent, but its reuse predicate checks account, route choice and source identity only. It does not compare the current source amount/currency/exponent against the stored claim, and there is no definition-version value to compare.
- `createOrderReportingConversion` derives amount and currency from an authenticated merchant-owned fulfilled order and validates the selected FX snapshot's source currency. It resolves both exponents from the current runtime `Intl` registry. `persistCurrencyConversion` independently resolves the same exponents again, persists the numeric digits and conversion-rule version, and uses exact immutable-row replay validation. The FX conversion schema does not persist the currency-definition versions that justified those digits.
- The conversion writer rejects settlement purpose and remains reporting/comparison only. No settlement conversion, payout, cash movement, or production FX snapshot creator was found in this source path.

### Dependency matrix

| Stage | Current persisted facts | Missing precision provenance | Required next dependency |
|---|---|---|---|
| Product creation | `price_minor`, `currency` | exponent + immutable definition version | reviewed server-owned EGP definition and fail-closed lookup |
| Order placement | unit/total/commission basis + currency | copied source definition/version | immutable product-to-order propagation + replay equality |
| Fulfillment allocation | gross/commission/split/TAHAWY snapshots + currency | allocation precision/version | allocation must bind exact order definition |
| Component / Association / referral / surplus descendants | parent allocation/order identity, amounts, some currency | no authoritative definition link on descendant/read model | inherit through exact immutable allocation and validate joins/readbacks |
| TAHAWY claim book | source amount/currency/exponent | definition version; exact allocation join; full replay equality | source-specific allocation join, versioned claim schema and tests |
| Owner aggregation / Budget Surplus views | currency grouping; TAHAWY decimal strings | definition-aware grouping/context | versioned response/group keys; preserve BigInt/text |
| Reporting FX conversion | rate snapshot, currencies, amounts, numeric digits, rounding/rule version | source/target currency definition versions | owner-approved target precision bound to FX snapshot |

### Implementation gate

1. Keep product creation EGP-only until the owner-approved registry source, version identity, effective-date semantics, and licensing/source evidence are settled. The existing literal EGP/2 behavior is not itself a versioned registry.
2. Define one immutable product currency context, then propagate it through order placement, order replay, fulfillment allocation, and the exact recovery/readback query.
3. Enumerate every allocation-linked descendant and every claim, settlement, surplus, owner, and dashboard reader before selecting whether descendants inherit precision through an immutable allocation FK or need explicit snapshot columns.
4. Only then design additive migrations and populated-history tests. Legacy rows without authoritative provenance must remain explicitly unknown/fail-closed; do not backfill a current definition onto historical amounts.
5. Bind reporting FX source/target definitions to the exact FX snapshot only after an owner-approved provisioning authority and evidence contract exists. Keep settlement disabled.

**Verification boundary:** source trace and schema inspection only. No migration, runtime code, test, financial record, FX snapshot, claim, reserve, payout, or deployment was changed by this audit.

## Follow-up: product and order immutability boundaries — 2026-11-04

The schema guard review adds an important distinction to the writer trace:

- Migration `0050_commerce_currency_code_shape.sql` validates only three-uppercase-letter currency-code shape on product/order inserts and currency updates. It does not establish that the currency is supported by an approved project registry, that its minor digits are correct, or that a registry release is pinned.
- Migration `0013_product_owner_immutable_after_orders.sql` freezes product ownership after order history exists; it does not freeze product price or currency.
- The current `createProduct` handler inserts EGP and converts with two digits. No product-price/currency update statement was found in the inspected `commerce.functions.ts` server functions. This is an observed application-path limitation, not a database invariant: the product schema does not make `price_minor` immutable and the currency update trigger checks code shape only. Any future product edit/import/admin writer must be included in the registry propagation gate.
- Migration `0062_order_snapshot_immutable.sql`, corrected by `0098_order_snapshot_guard_exception.sql`, protects the commercial order snapshot fields including `unit_price_minor`, `total_minor`, `currency`, and `commission_basis_minor`. The sole exception is the legacy initialization from zero commission basis to the existing order total before an allocation exists. This is a strong immutable order boundary, but it freezes no precision/version value because none exists in the order schema.
- Migration `0052_currency_conversion_settlement_fail_closed.sql` blocks direct database inserts with `purpose='settlement'`, in addition to the reporting/comparison-only application writer. Migration `0018`'s table CHECK permits the label, but the later trigger is the operative fail-closed database guard.
- Migration `0151` freezes commission-rate basis points/version; it does not freeze currency metadata.

### Additional gate before product snapshot implementation

The registry design must specify how product currency/precision context behaves under any future price/currency edit, import, or administrative correction. Do not add a mutable registry reference to products and assume that existing orders will follow it: orders must retain their own immutable source-time snapshot. The product write path must validate the selected currency and exact registry release before converting the submitted major-unit amount; order placement must copy the same immutable context atomically; allocation and all descendants must resolve through that order/allocation identity. Legacy product/order rows with no proven release remain unknown, not implicitly assigned to a current registry version.


## Product writer boundary audit — exact PR #72 head — 2026-11-04

- [x] Re-opened `src/lib/api/commerce.functions.ts` at exact PR #72 head `ae1365d1ad03704bf746d115e9eabd7166087054` and enumerated all product/order write statements in that module.
- [x] Product creation is the only product INSERT in the inspected commerce API: `createProduct` inserts `price_minor` using literal EGP and exponent 2 (source line 219). There is no product price/currency edit handler in this module.
- [x] Product UPDATE statements in that module affect only listing lifecycle (`status`/ `deleted_at`, line 225) or inventory stock (order placement line 327 and cancellation restock line 437); neither changes price/currency. No product DELETE statement was found.
- [x] Order placement snapshots the selected product's `price_minor` and `currency` into order fields in the guarded insert (line 328), after comparing the current product price/currency in the stock-claim UPDATE (line 327). This protects the placement race for those fields but still carries no precision-definition version/exponent snapshot.
- [x] Reviewed the merchant dashboard and storefront route source: product price is displayed and product deletion is exposed; no product price/currency edit control or route-level writer was found in those inspected files. The developer route likewise had no direct price/currency write match.
- [ ] This is a bounded application-source audit of the commerce API and principal merchant/storefront/developer routes, not proof that no future/import/external SQL writer exists anywhere. Continue checking all remaining app modules and migration/trigger paths before declaring P0 writer inventory complete.
- [ ] No product/order runtime code or schema was changed. No precision migration, historical backfill, FX provisioning, payout, reserve release, deployment, or merge was performed.


## Database enforcement boundary — exact PR #72 head audit — 2026-11-04

### Product fields

- Migration `0050_commerce_currency_code_shape.sql` installs INSERT/UPDATE guards for product currency and order currency, but validates only a three-character uppercase code. It explicitly delegates supported-currency membership and precision to runtime registry policy; it does not pin a registry version.
- Migration `0055_commerce_money_safe_integer_bounds.sql` bounds product `price_minor` on INSERT/UPDATE to nonnegative SQLite integers within JavaScript's safe-integer ceiling. This is numeric-range validation, not price immutability or currency-scale validation.
- Migration `0013_product_owner_immutable_after_orders.sql` freezes only `owner_id` once order history exists. It does not freeze product `price_minor` or `currency`.
- No product price/currency immutability trigger was found in the inspected migrations. Consequently, direct SQL, a future import/admin writer, or another privileged writer could change those fields even though the currently inspected commerce API exposes no such edit handler. The application-source absence must not be mistaken for a database invariant.

### Order fields

- Migrations `0062_order_snapshot_immutable.sql` and `0098_order_snapshot_guard_exception.sql` protect order commercial snapshot fields including `unit_price_minor`, `total_minor`, and `currency`, with a narrow legacy initialization exception for commission basis. This preserves accepted order facts after placement.
- Migration `0050` still checks order currency code shape only; no precision-definition version is stored or validated.

### Consequence / open gate

- Product listed price/currency are mutable source facts; order price/currency are immutable transaction facts. A future product edit must affect only future orders, never rewrite historical orders or their financial descendants.
- Before adding a product currency-context snapshot, define edit semantics: a price/currency change must atomically select a currently approved currency definition/version, while old product context and all existing order/allocation descendants remain tied to their original version. Do not infer or backfill a version for existing rows.
- This migration review is limited to the cited commerce constraints; complete trigger inventory and all remaining application writer/import paths still need review before declaring the P0 inventory closed.
- No schema or runtime change was made.

## Targeted product/order migration audit — current PR #72 head — 2026-11-04

**Exact head:** `cc6b2cf3d6dbda11263d98d6a327b3462e088b8b`.

The following product/order migrations were reopened from this exact tree: `0002`, `0007`, `0008`, `0009`, `0010`, `0011`, `0012`, `0013`, `0030`, `0050`, `0055`, `0056`, `0060`, `0062`, `0070`, `0098`, `0115`, `0120`, `0146`, and `0147`.

Confirmed boundaries:
- `0002_commerce_core.sql` defines product `price_minor` and `currency`, but no precision exponent or currency-definition release.
- `0007_remove_manual_design_seed_products.sql` deletes only explicitly identified design-test products; it is historical cleanup, not an active product import path.
- `0008`, `0009`, `0011`, `0012`, and `0030` constrain allocation/order consistency, order arithmetic, merchant/product identity, state transitions, and allocated-order attribution. They do not establish product currency precision provenance.
- `0013` freezes product ownership after order history; it does not freeze listed price or currency.
- `0050` enforces uppercase three-letter currency shape for product/order writes, not approved-currency membership or precision.
- `0055` bounds product/order minor-unit integers; `0056` bounds inventory/quantity integers. Neither validates a currency exponent.
- `0062` and `0098` preserve the order commercial snapshot, including unit price, total, and currency, with the documented legacy commission-basis initialization exception.
- `0115` and `0146` update product listing lifecycle state when a stockout route reaches its terminal condition; these are not product price/currency writers.
- `0120`, `0146`, and `0147` add route/order evidence and product-chain constraints, not product price editing or currency precision.

This pass strengthens the earlier bounded schema finding: product price/currency are not protected by a product-level immutable source-context snapshot, while placed order commercial facts are guarded. It does **not** close the full 155-migration trigger inventory or every application/import/administrative writer path. No migration was changed.

**Exact-head CI:** CircleCI `ci/circleci: verify` reports success for `cc6b2cf3d6dbda11263d98d6a327b3462e088b8b` at https://app.circleci.com/workflow/3b33192c-de0e-4f28-99bc-de02037d7380/job/f32859ea-3b4e-4657-8a3f-439a7bc1dd43. This validates the configured workflow on this exact commit only; it does not close the inventory or authorize merge, deployment, settlement, or payout.

## Full migration sweep for product-price/currency writers — PR #72 exact head — 2026-11-04

**Exact reviewed head:** `6f1d4a2852222209e34be9898fdf8679c7749938`. The complete migration set in this tree contains 155 SQL files. This pass reviewed every available migration from the 0050–0151 sequence (including duplicate numeric-prefix files) for product-table writes, price/currency columns, and trigger definitions, in addition to the earlier targeted review of the core 0002/0007–0013/0030/0060/0062/0070/0098/0115/0120/0146/0147 migrations and the historical 0005/0064/0071/0148 checks recorded above.

Findings from the 0050–0151 sweep:
- No migration in the reviewed range adds a product currency-definition version, minor-digit snapshot, or product price/currency immutability rule.
- The only product UPDATE statements found in this migration range are stockout terminal-route listing lifecycle updates in `0115` and `0146`; they pause/hide the origin listing and do not write `price_minor` or `currency`.
- `0050` checks three-letter uppercase currency shape. `0055` checks safe-integer bounds for product/order money. Those checks do not validate the approved currency registry release or exponent.
- `0062` and `0098` protect placed-order commercial snapshot fields. Other financial triggers enforce allocation/order/currency identity, caps, append-only evidence, and terminal-state controls; these controls do not provide a currency precision-version snapshot.
- `0151` versions the commission rate at 250 basis points. It is not a currency-definition version and cannot substitute for one.
- `0052` continues to fail closed for settlement-purpose currency conversions. No FX snapshot provisioning path is established by this migration sweep.

**Conclusion:** the migration-side product price/currency writer/trigger review for the 0050–0151 sequence is complete at this exact head. The separate application-side inventory remains bounded: the inspected commerce API and principal routes show EGP-only product creation with literal precision 2 and no product price/currency edit handler, but a complete scan of every source module, privileged/admin path, external importer, and future integration has not yet been established. Therefore the overall P0 writer inventory remains **open**, and no product mutation guard or currency-version migration should be added until those paths and the owner-approved currency registry/version semantics are settled.

No runtime code, SQL migration, schema, historical row, payout, reserve release, FX provisioning, or live-money flow was changed by this audit.

## Application-side product writer and route inventory — PR #72 exact head — 2026-11-04

**Exact reviewed head:** `c6e129fdab97091e61aaacec92e59e490b6a1bb4`.

The complete `src/routes` set (10 route modules), server entry/configuration modules, both `src/lib/api` modules, and the main commerce API were inspected from this exact tree for server-function declarations, D1 writes, product mutations, and price/currency fields.

Confirmed application write paths in `src/lib/api/commerce.functions.ts`:
- `createProduct` is the product INSERT path found in the inspected application API. It converts the submitted major-unit price with literal exponent `2` and inserts currency `EGP`.
- `deleteMerchantProduct` changes only listing lifecycle fields (`status`, `deleted_at`).
- `placeOrder` reads product `price_minor` and `currency`, then uses them in a guarded stock decrement and inserts immutable order commercial snapshot fields. The stock decrement predicate rechecks the observed price and currency to prevent an order from being placed against a concurrently changed listing.
- `updateOrderStatus` changes product stock only when a pending/accepted order is cancelled; it does not edit product price or currency.
- The stockout route functions create route/notification/evidence rows and read candidate product price/currency; they do not update those product fields.
- `example.functions.ts` contains only a greeting query. The other inspected route/server modules contain no direct D1 product write or separate product price/currency mutation path. The merchant dashboard exposes listing display and deletion, not price/currency editing.

**Bounded conclusion:** no product price/currency edit handler or importer was found in the inspected current application server/API/routes. This does not prove that every component, script, deployment-side administrative path, direct D1 operator, or future integration is incapable of writing those columns. Database enforcement therefore remains necessary; its policy must be designed only after the owner approves the currency registry authority/version/effective-date model and the intended product edit/import semantics.

No product price/currency mutation, migration, schema change, backfill, or financial movement was performed during this audit.

## Runtime currency metadata contract check — 2026-11-04

The exact-branch helper `src/lib/commerce/currency-minor-units.ts` resolves currency membership and exponent from the executing runtime's `Intl.supportedValuesOf("currency")` and `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`. It fails closed when that runtime metadata is unavailable, and bounds exponents to 0–4. This is safer than silently assuming two digits, but it is still runtime/ICU metadata: it is not the project's owner-approved product-currency allowlist, it has no immutable definition-version identifier, and the same historical row could be interpreted by a different runtime/ICU release later.

The separate `fx-source-registry.ts` checks membership in a server-supplied source set; its own contract explicitly does not authenticate the provider or prove quote origin. `fx-quote-freshness.ts` validates timestamp/freshness, not provider authenticity. These helpers must not be treated as a complete FX ingestion/provisioning trust boundary.

**Decision gate:** retain EGP-only product creation and the explicit proposed `EGP / 2 / egp-v1` contract until the owner approves a versioned server-owned definition registry and the deployment process that pins/records its release. Do not use runtime `Intl` as the historical accounting source of truth. No change to helper behavior was made.

## Repository script and test-fixture distinction — 2026-11-04

The root script inventory was checked for separate product import/seed writers. The inspected scripts are verification, adaptation/UI checks, local D1 integration harnesses, and server-function transport checks; no production product import or catalog-ingestion script was identified in that set.

`scripts/test-http-rpc-security.mjs` contains numerous direct product INSERT statements, but they write fixture rows into a fresh disposable **local** D1 database created by the test harness. Its stock updates are also test commands against that local database. These are test setup/actions, not production product writers and not evidence of a deployed import workflow. `scripts/check-adaptation.mjs` asserts current application query/stock-decrement behavior; it is a static verification script, not a data writer.

This narrows the known repository-local writer inventory, but does not cover direct remote D1 access, external tooling outside the repository, or future integrations. No production data or runtime behavior was changed.

## Currency display-consumer confirmation — 2026-11-04

A focused read of the exact-branch merchant/storefront/owner routes confirms the existing EGP presentation assumption:
- `src/routes/dashboard.tsx` and `src/routes/index.tsx` format minor-unit amounts by dividing by 100 and cap the displayed fraction at two digits.
- `src/routes/developer.tsx` resolves display digits through runtime `Intl.NumberFormat`, which is not the immutable accounting source/version required by the snapshot contract.
- The current product writer is EGP-only, so this is consistent with the currently exposed product path. It is not ready for arbitrary product currencies or historical multi-version display.

Before enabling another product currency or a changed definition, storefront, merchant dashboard, and owner views must format from the persisted source exponent/version and handle legacy NULL context explicitly. Display formatting must never reconstruct historical accounting facts from the present runtime registry.

## Financial descendant and claim-writer lineage — exact head `b95ad1c8ef592dc80000e0ef56f1dd041cb8c2c3` — 2026-11-04

Focused source review of the current commerce API confirms the remaining propagation gaps from order placement through fulfillment, TAHAWY aggregation choice, and reporting FX conversion:

1. **Order placement:** `placeOrder` snapshots `unit_price_minor`, `total_minor`, `commission_basis_minor`, and `currency` from the guarded product read. It rechecks the observed product price and currency in the stock-decrement predicate. It does not snapshot a currency minor-digit value or currency-definition release.
2. **Fulfillment allocation:** `updateOrderStatus` derives the commission basis from the accepted order and writes the allocation/commission component amounts and rule versions. The allocation and its financial descendants do not carry an immutable currency-definition version or source exponent. Existing commission-rate versioning is a separate policy dimension.
3. **TAHAWY claim source joins:** the referral-tree claim query joins the reward to its order by `order_id`, but does not join the exact `commission_allocations` row by the reward's `allocation_id`. The Association claim query matches the Association TAHAWY reward to the minor-unit pool by allocation/order/merchant/currency identity, but neither branch obtains precision from an immutable allocation snapshot.
4. **Claim precision and replay:** both claim branches call `getCurrencyMinorDigits(source.currency)` at claim time, then persist `source_minor_digits` without a currency-definition version. On idempotent replay, the existing row is checked for account, route, source type, and source ID; its stored amount/currency/exponent are returned but not compared to current source facts. The race-recovery readback has the same identity-only comparison.
5. **Aggregation read model:** the account aggregation reader groups by `source_currency:source_minor_digits`. It has no definition-version dimension, so two releases for the same currency/exponent cannot be distinguished.
6. **Reporting FX conversion:** the order conversion derives the amount and currency from the merchant-owned fulfilled order, which is correct for source identity, but resolves both currency exponents from runtime `Intl` at conversion time. The conversion writer persists numeric exponents and a conversion-rule version, but not immutable currency-definition release IDs. The writer is explicitly reporting-only; no settlement is performed.

**Required follow-up before schema implementation:** define a single immutable source-context contract for the order/allocation, propagate it to every monetary descendant, make claim joins bind to the exact allocation, include the definition release in aggregation grouping and replay equality, and make reporting conversion use the order's persisted source exponent plus a pinned target definition release. Historical rows without provable provenance must remain explicitly legacy/unresolved; no backfill may infer a release from current `Intl`.

No runtime code or schema was changed by this source audit.

## Precision-related test coverage matrix — 2026-11-04

Reviewed the focused test suites for currency metadata, TAHAWY aggregation, reversal integrity, and conversion persistence.

**Covered today:**
- `currency-minor-units.test.ts` verifies runtime Intl results for USD/JPY/KWD and rejects malformed/unsupported codes. It does not verify a project-owned, pinned definition release.
- `tahawy-aggregation-context-integrity.test.ts` and `tahawy-currency-context-reversals.test.ts` verify exact source amount/currency/exponent preservation and prevent reversals crossing currency or exponent contexts.
- `tahawy-aggregation-book.test.ts` verifies claim/reversal ledger invariants, ownership, status, exact source amount/currency, and immutable original precision metadata.
- `currency-conversion-writer.test.ts` verifies persistence, runtime-precision agreement, idempotency/readback, and rejection of settlement-purpose conversions.
- `currency-conversion-idempotency-sqlite.test.ts` verifies database uniqueness, conflict rejection for changed amounts/currencies/exponents/rules, and immutable conversion/snapshot rows.

**Not yet covered / blocked by the missing contract:**
- A pinned currency-definition version carried from product to order, allocation, every financial descendant, claim, aggregation read model, and conversion.
- Claim endpoint tests proving both referral and Association claims join the exact allocation snapshot and derive precision from it rather than current runtime Intl.
- Claim replay/concurrent-readback tests where the same entitlement identity is returned with altered source amount, currency, exponent, or definition version; current source code's replay predicate does not compare these facts.
- Aggregation grouping and reversal tests for two definition releases sharing the same currency code and exponent.
- Reporting conversion tests that bind source precision to the immutable order snapshot and target precision to a versioned approved registry release.

This is a coverage assessment from the named test files, not a claim that no other test indirectly exercises these cases. Do not add tests that encode a guessed currency-definition authority or version lifecycle before that owner-level contract is approved.

## Historical migration sweep 0001–0049 — exact head `b1eaf1ccb5449c9b3305be1da4e8ced18fb0090c` — 2026-11-04

Reviewed all 49 migration files in the original sequence, in addition to the previously documented complete 0050–0151 sweep. The following are the relevant historical boundaries:

- **0002 — commerce core:** creates `products.price_minor` and `products.currency`, and order amount/currency fields. The product schema itself does not establish a versioned currency definition or immutable product price/currency.
- **0005 — Association and financial ledgers:** creates commission allocations, Association rewards, and commission reserves with currency identity and financial-fact immutability guards. It also adds canonical product identity. These guards protect ledger rows, not the product's mutable price/currency.
- **0007 — design seed cleanup:** deletes only specifically identified design-test products, subject to no dependent order/reward references. This is historical cleanup, not a production product-price writer.
- **0008–0012 — order consistency/state:** validate allocation against the accepted order, preserve allocated order financial basis, enforce quantity × unit-price totals, immutable order attribution, valid order state transitions, and merchant/product ownership consistency.
- **0013 — product owner guard:** makes `products.owner_id` immutable after order history exists. It does not protect `products.price_minor` or `products.currency`.
- **0018–0027 — FX/gold reporting foundations:** create immutable exchange-rate/gold-reference snapshots and conversion records; constrain currency code shape, exponent range, timestamps, identity-rate behavior, conversion idempotency, and rule versions. They store numeric minor-digit values but no project-owned currency-definition release identifier.
- **0028–0029 — commission basis/reversal:** establish and validate the order commission basis and add reserve reversal guards; no product currency precision release is added.
- **0030 — allocated-order immutability:** freezes order product/merchant/quantity/unit-price/total/currency/commission-basis/canonical-product/referral attribution after allocation. This is an order snapshot boundary; it is not a product price/currency immutability rule.
- **0031–0049 — ledger hardening:** add Association reward/reserve/allocation immutability, conservation, identity, terminal-state, reconciliation, amount, split-rule, allocation consistency, and eligibility guards. These protect downstream financial facts and link reward currency to allocation/order currency, but do not add a currency-definition version or product price/currency guard.

**Historical conclusion:** the complete 0001–0049 review does not reveal a product price/currency version field or a database trigger freezing product price/currency after sales. The exact product-owner guard is limited to `owner_id`; the immutable financial boundary is on the accepted order/allocation and downstream ledgers. Currency conversion/gold records have exponent snapshots, but no versioned currency-definition authority. This conclusion is bounded to the repository migration files at the cited head; it does not cover out-of-repository direct database writes.

No migration or runtime code was changed as part of this audit.

## Currency-definition lifecycle — architecture gate (proposal only)

The combined migration and application audit supports the following implementation boundary, but does not authorize schema changes:

1. **Definition registry:** use immutable, project-owned currency-definition releases. Each release identifies ISO currency code, minor-unit exponent, stable release ID, effective interval, approval evidence, and the actor/process that activated it. Runtime `Intl` may validate presentation or cross-check metadata, but must not choose historical accounting precision.
2. **Product listing:** a listing's active price must be interpreted with one explicit definition release. A future price/currency edit should affect only future orders and must not rewrite any accepted order or financial ledger. If product editing is introduced, the edit must create/update the active listing context under a guarded version transition; it must not mutate prior order snapshots.
3. **Order snapshot:** at order placement, copy the listing's exact currency-definition release and exponent alongside the immutable unit price, total, and commission basis. Stock decrement and order insert must use the same observed listing revision/context.
4. **Allocation and descendants:** fulfillment allocation, commission components, reserves, Association rewards, referral rewards, surplus, TAHAWY claims, reversals, and all financial read models must retain the same source definition release. Cross-currency reporting additionally records the separately approved target definition release.
5. **Claim integrity:** claim source queries must resolve the exact allocation referenced by each entitlement. Claim insert, idempotent replay, and race-recovery readback must compare source amount, currency, exponent, definition release, and entitlement identity.
6. **Legacy handling:** existing rows without provable release provenance remain `legacy_unresolved` (or equivalent explicit state). Do not backfill a release merely because current product creation is EGP-only or current runtime Intl reports two digits. Any migration must first establish production data distribution and immutable source evidence.
7. **Activation gate:** adding currencies or changing an exponent requires an owner-approved registry authority, release/effective-date policy, provisioning permissions, audit trail, rollback/forward-correction policy, and test fixtures. No FX provider or remote snapshot creator is implied by this registry.

**Owner governance decisions are resolved (2026-11-04):** the project will own an immutable, versioned currency registry backed by identified official-source evidence; only the project owner may approve and activate a release; product price/currency/definition edits apply to new orders only, while existing orders and descendants retain their original immutable snapshots; legacy rows missing provable precision/release remain visible with an explicit unverified warning and are blocked from precision-dependent claims, conversions, reversals, and compensations. AI/automation may prepare evidence and proposals but cannot approve or activate releases. The exact official dataset/source and evidence package have not yet been selected, and no registry release is provisioned. Therefore these governance decisions do not authorize a registry migration/seed, currency expansion, FX provisioning, or precision snapshot writer.



## 2026-11-04 — Exact currency display-consumer audit at PR #72 head

**Scope:** read-only inspection of `src/routes/index.tsx`, `src/routes/dashboard.tsx`, `src/routes/developer.tsx`, and `src/lib/commerce/currency-minor-units.ts` at the PR #72 branch head. This is a bounded UI-consumer audit, not a claim that every display surface in the repository has been enumerated.

### Confirmed consumers

| Surface | Current behavior | Provenance gap | Required implementation condition |
|---|---|---|---|
| Public storefront — `src/routes/index.tsx` | `money()` formats with `Intl.NumberFormat`, caps fraction digits at 2, and divides every minor-unit amount by 100. Product rows provide `price_minor` and `currency`, but no stored exponent/version. | Assumes all currencies have exponent 2; cannot correctly display a future non-2-digit currency or distinguish historical definition releases. | Public product read model must return the product's immutable exponent and definition release; formatter must divide and format using that exact context. Legacy NULL provenance must show an explicit unverified state rather than infer 2. |
| Merchant workspace — `src/routes/dashboard.tsx` | `money()` formats with `Intl.NumberFormat`, caps fraction digits at 2, and divides every amount by 100. Used for merchant product prices and stockout-route candidate prices. | Same implicit exponent-2 assumption; candidate/product read types do not expose a definition release. | Product and candidate read models must carry the source snapshot; all displayed minor-unit values must use the exact source exponent/version. |
| Owner/developer Budget Surplus — `src/routes/developer.tsx` | `formatMinor()` resolves fraction digits from current runtime `Intl.NumberFormat`, then divides by `10 ** digits`. | Uses mutable runtime metadata instead of the persisted source definition; a later ICU/runtime update could change historical display interpretation. | Owner ledger response must include stored exponent/version per row/context; group and format only within identical currency + exponent + definition release. NULL legacy rows remain visible with the approved warning and are excluded from precision-dependent operations. |
| Runtime helper — `src/lib/commerce/currency-minor-units.ts` | `getCurrencyMinorDigits()` uses runtime `Intl.supportedValuesOf` and `resolvedOptions().maximumFractionDigits`, failing closed if metadata is unavailable or outside 0–4. | It validates runtime metadata but does not identify an owner-approved official source or immutable project release. | Keep it out of the financial source-of-truth role. A future server-side registry resolver must return a verified immutable release and be activated only under the owner-approved governance gate. |

### Read-only conclusion and gates

- Current product creation remains EGP-only, so the hard-coded exponent 2 is consistent with today's narrow product writer but is not a general multi-currency implementation.
- The public storefront and merchant dashboard are not ready to display arbitrary currency precision; the owner/developer ledger is also not historically stable because it resolves precision from runtime metadata.
- Do not patch individual formatters in isolation. The coordinated implementation must extend product/order/allocations and every financial descendant, server read models, grouping keys, and all UI formatters together.
- The owner-approved legacy policy applies to all these surfaces: keep authorized historical records visible, show an explicit unverified-precision/definition warning, and block operations requiring exact provenance. Never silently assume two digits or infer from current Intl/ICU.
- The owner-approved currency governance policy applies to any future registry implementation: documented official source evidence, immutable releases, owner-only approval/activation, and no autonomous AI/automation activation. No particular official dataset/provider has yet been selected.
- No UI code, schema, runtime metadata, currency support, financial data, or conversion behavior was changed by this audit.



## 2026-11-04 — Server read-model and claim/conversion boundary audit

**Scope:** exact source inspection of `listProducts`, `getMerchantDashboard`, `getOwnerBudgetSurplusLedger`, `recordMyTahawyAggregationChoice`, and `createOrderReportingConversion` in `src/lib/api/commerce.functions.ts` at PR #72. No runtime behavior was changed.

### Read-model findings

1. **Public products:** `listProducts` selects `price_minor` and `currency` only. It does not return a stored minor-unit exponent or currency-definition release. The storefront therefore cannot render from source-time precision.
2. **Merchant products:** `getMerchantDashboard` selects product price/currency only. Its order list uses `orders.*`, but the current order schema has no immutable precision/version fields. The merchant dashboard sales statistic sums `orders.total_minor` across all fulfilled orders without grouping by currency. This is consistent only with the current EGP-only product writer; it must be replaced by currency + exponent + definition-release scoped totals before multiple currencies are supported.
3. **Owner minor-unit surplus:** `getOwnerBudgetSurplusLedger` selects amount/currency but not precision/version, and aggregates with `GROUP BY currency,bucket_key`. Future grouping must include the immutable exponent and definition release. This does not permit SQLite SUM for arbitrary-precision TAHAWY text; the existing TAHAWY text path correctly avoids SQL numeric SUM.
4. **Owner TAHAWY surplus:** the current read model returns amount text, currency, and component but omits source precision/version context. Its count grouping is by currency/component. Future read models must preserve the allocation's exact source definition context without converting TAHAWY strings to SQLite numbers.

### Claim and reporting-conversion findings

5. **TAHAWY referral claim:** the source query joins `referral_tree_rewards` to `orders`, but does not join the exact `commission_allocations` row referenced by `allocation_id`. The Association branch joins the minor-unit pool by order/allocation/merchant/currency, but does not select an immutable precision/version snapshot.
6. Both claim branches call `getCurrencyMinorDigits(source.currency)` at claim time. The claim book persists `source_minor_digits`, but no currency-definition release. Initial idempotency lookup and retry readback compare request identity, not all immutable source amount/currency/precision/version facts.
7. **Reporting conversion:** `createOrderReportingConversion` reads a fulfilled merchant-owned order's amount/currency and a stored exchange-rate snapshot, then derives source and target exponents from runtime Intl. It writes only reporting-purpose conversion facts and does not enable settlement. The current order query has no immutable source precision/version; the rate snapshot query does not provide a project-owned target definition release. Keep this path fail-closed for legacy/unverified precision and reporting-only until both sides have approved, immutable context.

### Coordinated acceptance gates

- Extend product, order, allocation, and all descendant source/child records with server-owned currency exponent + definition release, with DB equality and immutability guards.
- Extend public/merchant/owner read models and API types to return stored context; format amounts and aggregate totals only within identical currency + exponent + release groups.
- Include definition release in TAHAWY claim source joins, inserted claim context, retry/replay equality, and aggregation grouping. Reject legacy NULL provenance for claims.
- Derive reporting conversion source precision from the immutable order snapshot and target precision from an approved target definition bound to the rate snapshot. Preserve the reporting/comparison-only restriction.
- Preserve owner-approved legacy visibility with an explicit unverified warning; do not infer missing historical digits/version from runtime metadata.

This remains an evidence inventory and design gate. No migration, code, schema, currency expansion, FX provisioning, claim, reversal, payout, reserve release, or financial movement was implemented.



## 2026-11-04 — Precision-related regression-test coverage audit

**Scope:** inspected the existing PR #72 test sources `tests/tahawy-aggregation-book.test.ts`, `tests/partial-ledger-reversal.test.ts`, and `tests/migration-historical-backfill.test.ts`. This is test-source inspection only; no test was executed in this step.

### Coverage that exists

- The pure partial-reversal helper tests accept a matching currency/exponent/definition-version context and reject mismatched currency, exponent, malformed version, amount-scale changes, cumulative over-reversal, malformed decimal strings, and unsafe input lengths. It also exercises exact TAHAWY integer strings beyond JavaScript's safe integer range.
- TAHAWY aggregation-book tests verify that the claim source exists, is beneficiary-owned, has the exact TAHAWY amount, source minor amount, and currency; reject malformed currency/amount and incomplete FX evidence; enforce exact FX evidence on reversal; and test idempotency-key uniqueness and source terminal-state conditions.
- Historical migration fixtures cover Association membership backfill (0005), preservation of legacy aggregate commission allocations (0064), and preservation of populated legacy referral reward identity/entitlement with a zero compatibility TAHAWY field (0071).

### Coverage gaps relative to the approved currency-definition contract

1. **No persisted definition release exists in current production schema**, so current aggregation-book tests cannot assert exact claim-source release equality or a NULL release fail-closed path.
2. The test named `keeps original currency metadata and exact TAHAWY values immutable` now explicitly attempts to mutate `amount_tahawy`, `source_currency`, and `source_minor_digits`, then reads back the original values. This test-only correction was committed as `ab1fdd59a07a3071ccb86ea5affd1061f9777031` and its CI run passed on exact head `784a33519fc7f62c361b59543c555f41526e4d9b`. The current claim-book schema has no currency-definition-version column, so no release immutability or NULL-release behavior is covered or claimed.
3. Existing source-amount tests prove exact amount/currency matching but do not prove the source precision exponent matches the exact commission allocation, nor that claim insert/replay compares exponent + definition release.
4. Existing claim/reversal FX tests exercise stored rate evidence but do not prove source/target currency-definition releases are tied to the order and rate snapshot respectively.
5. Historical migration tests intentionally preserve old rows and zero compatibility fields, but do not yet cover the approved UI state: legacy monetary rows with unresolved precision remain visible with an explicit warning and are excluded from precision-dependent claims/conversions/reversals.
6. No test currently proves storefront, merchant dashboard, owner-ledger grouping, or formatting use stored exponent + release; nor that merchant totals cannot mix different currency contexts.

### Required tests before implementation can be considered complete

- Add source precision/release immutability tests for claims and all relevant descendant rows once the schema exists.
- Add referral and Association claim tests that join the exact allocation and reject missing/mismatched/NULL exponent or definition release before insert.
- Add retry/replay tests where only source amount, currency, exponent, or definition release differs; every mismatch must reject.
- Add FX source-order and target-rate release mismatch tests while retaining reporting-only purpose.
- Add legacy NULL precision visibility-warning tests and fail-closed operation tests.
- Add read-model grouping/formatter tests for different exponents and definition releases, including prevention of mixed-currency minor-unit totals.
- Preserve the existing BigInt TAHAWY boundary tests and add no SQLite numeric aggregation/cast of arbitrary-precision TAHAWY strings.

**Conclusion:** existing tests provide meaningful coverage for amount, currency, TAHAWY exactness, source ownership, and reversal arithmetic, but they do not yet prove the approved immutable currency-definition provenance end-to-end. Do not claim currency precision/version propagation is tested or implemented until these tests pass against the coordinated schema/writer/read-model implementation.


## 2026-11-04 — Currency governance decision reconciliation and exact claim-allocation gap

**Owner decisions now resolved:** the registry governance, prospective-only product price/currency edits, and legacy unresolved-precision visibility/fail-closed policy are approved and recorded in the currency snapshot contract and execution register. The earlier “Owner decisions still required” wording above has been replaced. The official source dataset/evidence package remains unselected; no registry release or migration is authorized by the governance decisions alone.

**Exact claim-source SQL gap remains open:** at PR #72 head `784a33519fc7f62c361b59543c555f41526e4d9b`, `recordMyTahawyAggregationChoice` reads referral rewards by joining `referral_tree_rewards` directly to `orders`, without resolving the exact `commission_allocations` row referenced by `allocation_id`. The Association branch matches `association_reward_tahawy` to `association_pool_rewards` by order/allocation/merchant/currency, then to `orders`, but also does not verify the exact allocation row in the claim query. Both branches obtain exponent from mutable runtime `Intl`; neither can validate an immutable currency-definition release because the upstream product/order/allocation schemas do not yet persist one.

**Next implementation dependency:** first establish the official-source evidence package and provision an owner-approved immutable registry release; then add precision/release snapshots through product → order → allocation → reward/reserve descendants. Only after those schema facts exist should claim SQL be changed to join the exact allocation and require matching order/allocation/reward currency plus precision/release. Extend initial idempotency, race recovery, and replay checks to compare the full immutable source tuple. Add Worker/D1 tests for missing/mismatched allocation, currency, exponent, release, and concurrent replay. Until then, do not invent an EGP release, backfill legacy rows, or enable precision-dependent claims for unresolved records.

This entry reconciles documentation and records the remaining dependency only. No code, schema, registry release, claim, reversal, payout, reserve release, FX provisioning, deployment, or financial movement changed.


## 2026-11-04 — Official currency precision source research (proposal only)

**Candidate identified for owner review:** the SIX Group ISO 4217 Maintenance Agency publication, specifically its current List One (XLS/XML), with List Three (historical currencies and funds) retained as historical evidence where needed. SIX identifies itself as the official Maintenance Agency for ISO 4217, publishes current and historical lists, and its current list includes a Minor Unit field. The ISO standard describes the minor-unit relationship for currencies and is intended for trade, commerce, and banking. ISO states that use of ISO 4217 codes is free of charge; SIX states that its lists are available online and free of charge.

**Primary evidence reviewed:**
- SIX Financial Data Standards page: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html — official Maintenance Agency role, List One XLS/XML, List Three historical XLS/XML, and Minor Unit field.
- ISO 4217 overview: https://www.iso.org/iso-4217-currency-codes.html — confirms currency codes and minor-unit relationship and identifies SIX Financial Information AG as Maintenance Agency Secretariat.
- ISO 4217 standard page: https://www.iso.org/standard/64758.html — describes the standard's currency/fund/precious-metal scope and its minor-unit relationship.

**Assessment:** SIX List One is the strongest currently identified primary-source candidate for the project's currency-code/minor-unit reference dataset. The internal SWENETR registry must still be the operational source of truth; SIX/ISO is source evidence, not a runtime dependency. Importing must be a controlled owner-approved release process: retain the exact downloaded source artifact, retrieval/publication date, source URL, checksum, selected rows and exclusions, approval actor/time, effective interval, and immutable internal release ID. List One also contains funds and precious-metal codes within ISO 4217's wider scope, so the SWENETR currency eligibility filter must be explicit rather than importing every row blindly. Historical List Three is evidence for historical interpretation, not permission to rewrite existing records.

**Decision status:** proposal only; not owner-approved or activated. No data file was downloaded/imported, no source rows were selected, no EGP/2 release was created, and no registry migration/seed or financial writer was changed. Owner approval is still required before adopting SIX as the official source for SWENETR's first registry release.


## 2026-11-04 — Owner approval: SIX Group / ISO 4217 source authority

**Decision:** the project owner approved SIX Group, in its role as the ISO 4217 Maintenance Agency Secretariat, as SWENETR's official external source for currency-code and minor-unit evidence.

**Primary source references verified on 2026-11-04:**
- SIX Financial Data Standards: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- Official current List One XML: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
- Official current List One XLS: linked as “List One (XLS)” from the SIX Financial Data Standards page.
- Official historical List Three XML/XLS: linked from the same SIX page.
- ISO 4217 overview: https://www.iso.org/iso-4217-currency-codes.html
- ISO standard reference: https://www.iso.org/standard/64758.html

SIX's official page identifies SIX as the ISO 4217 Maintenance Agency, publishes current List One and historical List Three, and states the lists are available online free of charge. List One includes a Minor Unit field. ISO confirms that ISO 4217 describes the minor-unit relationship and identifies SIX Financial Information AG as the Maintenance Agency Secretariat.

**Binding SWENETR controls:**
1. SIX is the approved external source of evidence; SWENETR's internal immutable, versioned registry remains the operational source of truth.
2. A SIX publication/update never mutates an existing SWENETR release or product/order/financial snapshot automatically.
3. Each proposed internal release must retain the exact source artifact, retrieval timestamp, publication/effective date where provided, canonical source URL, cryptographic checksum, parser/importer version, selected rows and exclusions, review/approval evidence, effective interval, and immutable release identifier.
4. The import filter must explicitly distinguish currencies from funds, precious metals, and other ISO 4217 list entries. Presence in List One alone does not automatically make an entry an enabled SWENETR currency.
5. Only the project owner may approve and authorize activation of a registry release or a currency-definition change. Agents and automation may collect, validate, diff, and prepare evidence only.
6. Historical List Three may support historical evidence review; it does not authorize silent backfill or rewriting of legacy financial records.

**Artifact acquisition status:** the official List One XML URL was resolved from the SIX page during this review. The artifact itself has not yet been downloaded, checksum-verified, parsed, or committed as evidence. The attempted retrieval through the available download path failed; therefore no artifact hash, dataset row count, EGP row, or release contents are asserted here.

**Explicit scope boundary:** this source-authority approval does not authorize a registry migration/seed, a first EGP/2 release, currency expansion, changes to the current EGP product writer, FX provider/snapshot provisioning, historical backfill, claim/reversal/payout changes, or any financial movement. Those require a separate evidence review and the applicable explicit owner activation decision. No runtime code, schema, migration, seed, financial record, deployment, or merge was changed by this decision entry.

## 2026-11-04 — SIX List One artifact endpoint verification (metadata only)

Follow-up acquisition check after owner approval:
- Re-fetched the official SIX standards page and confirmed its current List One XLS and XML links are linked directly from the official page.
- The official List One XLS endpoint responded successfully to a content fetch. Response metadata: ETag `W/"17c00-65f6b7aefe918"`; Last-Modified `Wed, 04 Nov 2026 04:04:48 GMT`.
- The fetch interface exposed the XLS payload as a lossy text rendering of binary BIFF data, not as the original byte stream. A separate direct download attempt was unsuccessful. Consequently the exact bytes are not available in the repository workspace and no SHA-256, file size, workbook parse, row count, EGP row, or artifact integrity assertion can be made.
- This supersedes the earlier wording that the source endpoint itself could not be reached: the XLS endpoint was reached and returned metadata/payload, but a verifiable byte-for-byte artifact was not acquired.
- The XML endpoint remains unsupported by the page fetcher as `application/xml`; that is a tooling/content-type limitation, not evidence that SIX's source is invalid.
- No artifact has been committed. No row has been selected, no EGP/2 release or registry row has been created, and no migration/seed or runtime behavior is authorized by this acquisition check.

**Next safe acquisition path:** obtain the original XLS/XML bytes through a binary-preserving download mechanism, then calculate SHA-256 locally, parse with a format-aware parser, validate the workbook/XML schema, record exact source metadata, and produce a reviewed currency-only selection proposal. Do not substitute a third-party mirror or derived dataset for SIX's original artifact.

## 2026-11-04 — Owner-approved SIX authority reconciliation and exact-head checkpoint

This entry resolves the older proposal-only wording above. The later explicit owner decision recorded in the execution register and currency snapshot contract supersedes the earlier statement that SIX was awaiting owner approval:

- **External evidence authority is approved:** SIX Group, acting as ISO 4217 Maintenance Agency Secretariat, is the approved external source for currency-code and minor-unit evidence.
- **Operational authority is not SIX:** SWENETR must maintain its own immutable, versioned registry. SIX publication updates never activate automatically and never rewrite product/order/financial snapshots.
- **Artifact evidence is still incomplete:** the original official List One bytes have not been acquired in a byte-preserving manner, hashed, parsed, schema-validated, or reviewed as a currency-only selection. Therefore no EGP row, registry row, EGP/2 release, migration, or seed is asserted or authorized.
- **Approval boundary:** the source-authority decision does not authorize registry activation, new currencies, EGP definition changes, historical backfill, FX provisioning, or financial writer changes. Those remain separately gated.

Exact PR #72 checkpoint:
- Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`
- Documentation head: `182c534d1b1a9b6699f5dc9a4dca90e97aa2fe78`
- GitHub combined status for this exact SHA: `ci/circleci: verify = success`.
- GitHub Actions workflow runs associated with this SHA: none returned.
- This is a documentation-only checkpoint. No runtime/schema/migration/seed/claim/reversal/payout/reserve/FX/deployment/merge behavior changed.

**Next ordered work:** close the binary-preserving SIX artifact acquisition and complete the remaining exact-branch fixture/reader audit. Then prepare one coordinated proposal covering registry schema, product/order/allocation propagation, immutable guards, financial descendants, replay/readback, display consumers, and Worker/D1 tests. Do not split this into a partial production rollout.


## 2026-11-04 — Exact PR #72 settlement-writer and partial-reversal boundary audit

**Reviewed exact head:** `e72827437e3d6eb7a820ed89aa9dfe6afdd729af`  
**Files inspected:** `src/lib/commerce/referral-settlement-writer.ts`, `src/lib/commerce/referral-settlement-sql.ts`, `src/lib/commerce/partial-ledger-reversal.ts`, `tests/partial-ledger-reversal.test.ts`.  
**Method:** static source inspection through the GitHub repository API; no local Bun/D1 execution was performed.

### Confirmed implementation facts

1. `buildExpectedSettlement` reads the allocation's `currency` and `referral_share_minor`, and compares the currency to verified attribution. It does not select the order/allocation currency exponent or currency-definition release.
2. The settlement header insert persists `currency` but has no precision/version fields.
3. The closed bulk-insert contracts and the writer's exact-readback projections cover:
   - `commission_reserve_reclassifications`
   - `budget_surplus_entries`
   - `referral_tree_rewards`
   - `transaction_referral_rewards`
   - `referral_tree_reward_path_contributions`
   
   Their current inserted field lists carry `amount_minor` and `currency`, but not `currency_minor_digits` or `currency_definition_version`.
4. `transaction_referral_reward_route_participants` contains route/role evidence and no amount column. It does not need its own independent monetary exponent, but it must remain linked to the exact settlement/allocation snapshot.
5. `partial-ledger-reversal.ts` is a pure validator. It requires a currency, source minor digits, and currency-definition version for the original, prior reversals, and candidate; uses BigInt coefficients; and checks cumulative reversal conservation. It performs no authorization, database read, persistence, idempotency serialization, or atomic append.
6. The unit tests cover exact arithmetic and context mismatch rejection. They do not establish a persistent reversal writer, D1 transaction/race behavior, database immutability, or production integration with the referral settlement writer.

### Blocking integration gap

The partial-reversal validator's required provenance tuple is not yet available through the current referral settlement writer's header/monetary child inserts or readback contract. Connecting it directly now would either lack the source definition evidence or tempt a fallback to a mutable lookup. Both are prohibited.

### Required coordinated implementation contract

- Resolve the immutable precision/version tuple from the accepted order snapshot and exact commission allocation; never from caller input, runtime Intl/ICU, or a current registry lookup.
- Include that tuple in the settlement header and every monetary destination/reclassification/path-contribution row, with database guards matching the exact allocation and order.
- Extend the closed SQL allow-list, expected settlement model, deterministic plan, exact readback key projections, retry/replay checks, and conservation assertions in the same change.
- Keep route-role-only evidence linked by settlement/allocation IDs; do not invent an amount field there.
- Add a separate append-only reversal schema and writer only after source lineage is complete. Serialize source read + prior reversal sum + candidate validation + append under a database-enforced idempotency/concurrency boundary. Use exact decimal/integer text and BigInt; no SQLite numeric SUM or JavaScript Number for unbounded TAHAWY values.
- Add Worker/D1 tests for absent/mismatched order or allocation provenance, legacy NULL precision/version, duplicate idempotency, concurrent partial reversals, retry after ambiguous batch outcome, cumulative over-reversal, and immutable/readback integrity.
- Do not enable payout, refund, chargeback, reserve release, or any real-money movement through this work.

**Status:** confirmed static integration gap; no production persistence exists for partial reversals. This is an implementation blocker, not a passing integration test. No runtime/schema/migration/financial state changed by this audit.


## 2026-11-04 — Owner read-model and display precision follow-through

**Reviewed exact head:** `a8be1d35a1c6604f96e01d7af71f3b424c841a22`. Static source inspection only.

### Confirmed read-model/display findings

1. `getOwnerBudgetSurplusLedger` returns minor-unit entries without `currency_minor_digits` or `currency_definition_version`.
2. Its minor-unit totals currently use `GROUP BY currency,bucket_key` and SQLite `SUM(amount_minor)`. This grouping is not safe once one currency has multiple immutable definition releases or precision contexts. The grouped result must include both precision and definition version, and its SQL sum must remain within the schema's proven safe-integer bound. If the source amount domain is widened beyond that bound, replace the SQL aggregation with exact text/BigInt aggregation rather than numeric coercion.
3. The same endpoint's TAHAWY entries/counts omit the source precision/version context. The exact amount text is correctly returned without SQL SUM; preserve that property and extend the grouping identity only.
4. `getMyTahawyAggregationLedgerStatus` reads `source_currency` and `source_minor_digits` but no definition version. `summarizeTahawyAggregationByCurrencyContext` keys contexts as `currency:minorDigits`, so distinct immutable releases with the same currency/exponent would currently collapse into one context. The summary type, validation, key, ordering, and API output must include definition version.
5. The owner UI's `formatMinor` helper derives the exponent from `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits` at render time and divides the stored amount by that derived exponent. This is not a historical financial source of truth. The API must return the stored source exponent/version and the UI must format using the stored exponent; the version should remain available in row details/audit even if not printed in every cell.
6. The owner table row key currently uses only currency + bucket. Once versioned precision contexts are exposed, include the complete context in stable keys and labels so visually identical currency codes do not silently collapse.
7. The server-side owner authorization is fail-closed through `canReadBudgetSurplus(actor.id, SWENETR_OWNER_USER_ID)`. This access guard should be preserved; precision changes must not broaden the endpoint or move owner-only data into public/dashboard APIs.

### Required follow-up

- Extend minor-unit and TAHAWY owner read models with persisted precision/version; group by the complete immutable context.
- Extend the pure TAHAWY grouping helper to partition by currency + minor digits + definition version and add tests proving two releases of the same currency/exponent remain separate.
- Replace UI-time `Intl` exponent inference with the stored row exponent. Keep formatting presentation-only; never use formatted output to calculate or persist amounts.
- Add API/read-model tests for mixed versions, legacy NULL context, malformed context, and owner-only authorization.
- Do not make these changes until the coordinated schema/writer migration can supply the immutable values. Legacy NULL rows must be shown as unresolved/legacy where safe, not silently formatted using current runtime metadata.

**No runtime, UI, schema, migration, registry, ledger, claim, reversal, payout, reserve, FX, or deployment behavior changed in this audit.**


## 2026-11-04 — FX reporting conversion and TAHAWY aggregation API follow-through

**Reviewed exact head:** `a83fd067e2df0c93cef57b3cdfd78c5af35d46f1`. Static source and test inspection only.

### FX reporting conversion

1. `createOrderReportingConversion` derives the amount and source currency from an authenticated merchant's fulfilled order, and resolves source/target minor digits through `getCurrencyMinorDigits` (Intl/ICU runtime metadata).
2. `persistCurrencyConversion` re-reads the immutable rate snapshot and validates arithmetic/retry identity, but also resolves precision through the current runtime metadata. The persisted conversion row stores source/target minor digits and `conversion_rule_version`, but no source/target currency-definition version.
3. The conversion writer explicitly restricts this route to `reporting` and `comparison`; application and database guards block settlement conversions. Preserve that boundary. These findings do not authorize FX settlement or a provider.
4. The existing SQLite Bun tests cover immutable conversion identity, exact retry, concurrency, ambiguous acknowledgement/readback, int64 bounds, snapshot matching, precision mismatch against runtime metadata, and settlement blocking. They do not prove Worker/D1 behavior or historical currency-definition reproducibility.
5. Required future contract: source exponent/version must be loaded from immutable order currency snapshot; target exponent/version must be loaded from the approved immutable target currency-definition release bound to the conversion/rate evidence. Persist both definition versions with each conversion and include them in retry equality, readback, and audit. Never reconstruct a historical exponent from current Intl/ICU.

### TAHAWY aggregation API and pure helper

1. `getMyTahawyAggregationLedgerStatus` selects `source_currency` and `source_minor_digits` only; it does not load a currency-definition version.
2. `summarizeTahawyAggregationByCurrencyContext` keys groups as currency + minor digits. Its tests prove separation of different currencies and different exponents, but not two immutable definition versions with the same currency/exponent.
3. Add required version to the typed ledger entry, validation, grouping key, stable ordering, API output, and test fixtures. Add a regression case with identical currency/exponent and distinct versions; it must yield two contexts and must never aggregate their TAHAWY values.
4. Preserve exact decimal-free TAHAWY strings and BigInt aggregation. Do not add SQL SUM, Number coercion, FX, issuance, threshold activation, or live-currency settlement.

### Implementation dependency

These are source gaps, not isolated formatting defects. Do not patch runtime Intl use or add optional version fields without the coordinated schema and authoritative source writers. New records must capture the approved immutable definition at source creation; legacy NULL/missing context remains unresolved and fail-closed for precision-dependent operations. No code, schema, migration, ledger, FX, claim, reversal, payout, or deployment behavior changed in this audit.


## 2026-11-04 — Product → order → commission allocation source-writer audit

**Reviewed exact head:** `04ca1b7a604c79f00932b568be77a7495fe94cd5`. Static source inspection only.

### Product creation

- `createProduct` validates the submitted major-unit price by calling `majorToMinorUnits(price, 2)`, and persists the product with hard-coded `currency='EGP'`.
- The product insert does not persist `currency_minor_digits` or `currency_definition_version`.
- The API does not accept a client currency, which is consistent with current EGP-only scope; however, the server-side EGP definition is implicit in the conversion call rather than persisted as an immutable snapshot.
- Required after coordinated schema approval: resolve the enabled EGP definition on the server, persist the explicit exponent/version, and keep the client unable to override them. Do not expand currency support as part of this work.

### Order creation

- `placeOrder` reads product `price_minor` and `currency`, calculates the order amount, and atomically inserts the order with the product currency.
- The order insert does not copy product precision/version because neither field exists on the current product row. The order snapshot therefore freezes amount/currency but not the currency definition.
- The stock update's compare-and-swap currently rechecks price, currency, owner, status and canonical product identity. The future writer must also compare the product's precision/version in that same conditional batch and insert those exact values into the order.
- Existing idempotent replay compares request/product/amount/currency facts but must be extended to verify the persisted precision/version snapshot when those columns are introduced.

### Fulfillment / commission allocation

- The fulfillment writer derives the commission from the accepted order and inserts `commission_allocations` with `currency`, gross and component minor amounts, rate metadata and rule version.
- The allocation insert currently omits `currency_minor_digits` and `currency_definition_version`; no order-to-allocation precision equality is possible yet.
- The allocation creation and all component accrual / reserve / reward descendants are in one batch. Once the schema is approved, the exact order snapshot must flow into the allocation and every descendant in that same atomic operation, with DB guards comparing the complete currency/exponent/version tuple to the parent allocation.
- The current fulfillment replay readback checks allocation, component accruals, referral/Association conservation and route evidence; extend the readback to reject missing or mismatched precision/version before treating a replay as fully verified.

### Fixture and migration implications

- Base migration `0002_commerce_core.sql` defines product and order currency columns but no precision/version columns. Later schema evolution is represented by subsequent migrations and must be handled additively; historical migrations must not be rewritten.
- Existing source/fixture guidance in `P0-SCHEMA-TO-UI-INVENTORY.md` and `CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` already specifies the intended propagation order. This checkpoint confirms the current production writer has not implemented that contract.
- Required tests: new product gets server-owned EGP/2/egp-v1; client cannot override; order copies exact product tuple; concurrent product currency/price/precision change causes order batch to fail without stock loss; allocation copies exact order tuple; mismatched/NULL legacy order cannot create a precision-dependent allocation; idempotent replay verifies the tuple; every monetary descendant matches allocation.
- No backfill of legacy products/orders/allocations. No current-registry or Intl inference for historical records.

**No code, schema, migration, ledger, commission, FX, TAHAWY, reversal, payout, or deployment behavior changed in this audit.**


## 2026-11-04 — Migration history and financial fixture coverage audit

**Reviewed exact head:** `43be3bdf26243795e3adf241706a735c8c3c1ce7`. Static inspection of migration and test sources; no tests were executed locally in this checkpoint.

### Migration ordering and historical preservation

- The schema test discovers numbered SQL migrations, sorts filenames lexically, applies them in that order, and explicitly records existing duplicate numeric prefixes (0116, 0117, 0118, 0119, 0122, 0123). The existing historical filenames must remain unchanged; any future additive migration must use a unique full filename and pass the lexical-order assertion.
- The repository currently has migrations through `0151_commission_rate_250bp_versioned.sql`; the migration directory listing contains 155 files. The existing duplicate prefixes make renaming/resequencing historical files unsafe.
- `migration-historical-backfill.test.ts` has focused fixtures for 0005 Association membership backfill, 0064 preservation of legacy aggregate referral allocations, and 0071 legacy referral reward TAHAWY compatibility.
- The 0064 fixture correctly preserves the old aggregate `referral_share_minor` and leaves v2 subcomponents/TAHAWY fields NULL rather than inventing historical split facts.
- The 0071 fixture preserves legacy referral reward identity, ancestry, amount, currency and status while applying its historical compatibility value. This is a distinct legacy behavior and must not be repurposed as currency-precision backfill evidence.

### Current financial fixture gaps for currency-definition snapshots

- Current schema fixtures and SQLite integration fixtures create products with `price_minor` and `currency`, orders with amount fields and `currency`, and allocations with currency plus commission components. They do not carry `currency_minor_digits` or `currency_definition_version`, because those columns are not implemented in the current schema.
- `tahawy-aggregation-context-integrity.test.ts` explicitly tests `source_minor_digits` and reversal equality, but the fixture has no source currency-definition version. It therefore cannot detect two otherwise identical source currency/exponent contexts from different definition releases being merged or treated as interchangeable.
- Referral path contribution and settlement fixtures preserve currency, role, ancestry, allocation identity and conservation, but currently do not test a precision/version tuple inherited from the allocation.
- The broad schema test's fixture helpers directly insert products/orders/allocations using legacy column lists. Once the coordinated migration exists, all current-write fixtures must explicitly supply the approved EGP/2/egp-v1 tuple, while dedicated historical fixtures must intentionally omit it and assert NULL/fail-closed behavior.
- Do not bulk-edit all fixtures to add EGP/2. Doing so would falsely convert legacy test rows into evidence-backed rows. Split fixtures by lifecycle: new authoritative snapshot, historical nullable row, mismatched child row, and same-currency/same-exponent/different-definition-version row.

### Required regression matrix before implementation is considered complete

1. New product writer persists only server-resolved EGP/2/egp-v1; caller-supplied currency or exponent is rejected/ignored by contract.
2. Order writer copies the product tuple atomically with stock reservation; a changed product tuple between read and write rejects the batch without stock loss.
3. Allocation writer copies the exact order tuple and immutable guards reject any mismatch.
4. Every minor-unit child ledger and settlement/reclassification row matches its allocation tuple; a mismatch rolls back the full transaction.
5. TAHAWY source claim captures the exact source definition version; replay and reversal require exact version equality.
6. Aggregation grouping keeps distinct definition versions separate even when currency and exponent match.
7. Existing pre-migration products/orders/allocations/rewards remain NULL; display is warning-only and all precision-dependent financial operations fail closed.
8. Historical 0064/0071 fixtures continue to prove that unrelated historical migrations do not fabricate split, TAHAWY or currency-definition facts.
9. Worker/D1 integration tests cover the actual writer batch, conditional guards, concurrency, retry/readback and rollback; SQLite-only fixtures are not sufficient to claim D1 parity.

**Decision:** the historical migration fixtures provide useful precedent for preserving legacy facts, but they do not establish currency precision provenance. The currency snapshot change must be one coordinated additive migration + writer + trigger + fixture + read-model change. No migration, fixture, schema or runtime code was changed in this audit.


## 2026-11-04 — Merchant dashboard display-path confirmation

**Reviewed exact head:** `5c6b6dc33a1e633dc13bde062aae0e35264ad3e2`.

- `src/routes/dashboard.tsx` has a local `money(minor, currency)` formatter that always divides by 100 and sets `maximumFractionDigits: 2`. It is used for merchant sales totals, product prices, order totals, and scenario calculations.
- Product and order display paths receive currency but not the stored minor-digit exponent or definition version. The dashboard therefore cannot distinguish an authoritative EGP/2 record from a legacy row whose precision provenance is unknown.
- This is a UI/read-model dependency, not a reason to patch the formatter in isolation. The coordinated contract must deliver the exact source tuple to the dashboard, owner ledger, reporting/FX views and all other amount-bearing read models.
- New snapshot-backed values should format from the saved exponent and version context; legacy NULL rows must display an explicit precision-unverified state and must not be silently divided by 100 or presented as a fully interpreted monetary amount in precision-dependent contexts.
- Scenario-only inputs currently model EGP and use 100 as the minor-unit scale. Keep them explicitly labeled as EGP-only until a separately approved multi-currency scenario model exists.
- No dashboard/UI code changed. This remains a documented implementation dependency.


## 2026-11-04 — Financial-descendant ledger schema inventory

**Reviewed exact head:** `645b928a0c546962f9542d23c5cf5beefa873c67`. Read-only migration/schema inspection.

### Minor-unit descendants currently inherit currency only

The following financial descendants persist `currency` and/or minor-unit amounts but do not persist the immutable `currency_minor_digits` + `currency_definition_version` pair:

- `association_pool_rewards` (minor-unit Association entitlement).
- `commission_reserves` and `budget_surplus_entries` (held commission and unearned amount).
- `referral_tree_rewards` and `transaction_referral_rewards` (beneficiary reward records).
- `commission_referral_settlements` and `commission_reserve_reclassifications` (settlement/reclassification evidence).
- `referral_tree_reward_path_contributions` (path-level minor-unit evidence).
- The associated audit/reconciliation records rely on parent identifiers and currency facts, but do not independently preserve the precision-definition identity.

Current DB triggers validate currency equality against the allocation in multiple paths. They do not validate the full tuple because the exponent/version fields are absent. The required future invariant is exact equality to the parent allocation's currency + minor digits + definition version, not a fresh lookup of today's registry.

### TAHAWY-specific descendants

- `commission_component_accruals`, `association_reward_tahawy`, and `budget_surplus_tahawy_entries` store exact TAHAWY decimal-free text amounts and currency, with guards against their allocation snapshot. They do not preserve the currency definition version that gives the source fiat amount its meaning.
- `tahawy_aggregation_book_entries` stores `source_currency` and `source_minor_digits`, and reversal guards compare those fields. It does not store/compare `source_currency_definition_version`. This leaves same-currency/same-exponent releases indistinguishable in claim and reversal provenance.
- Preserve TAHAWY text amounts and BigInt/exact-string arithmetic. The proposed change adds provenance metadata; it must not convert TAHAWY amounts to SQLite SUM or JavaScript Number.

### Rate, component, and historical version boundaries

- Migration `0151_commission_rate_250bp_versioned.sql` snapshots commission rate basis points/version independently from the component split version. Keep that separation; currency definition version is a third independent immutable dimension.
- Migration `0064` introduced referral subcomponents and beneficiary reward ledgers while retaining legacy aggregate referral values. Do not reinterpret its defaulted legacy rows as evidence of an actual new split.
- Migration `0122` adds reserve reclassification and settlement evidence; migration `0148` adds path contribution evidence; migration `0150` rebuilds transaction referral target nullability while preserving historical scalar values. Any precision migration must be additive and preserve these facts, indexes, triggers, and append-only controls.
- Existing exact-safe-integer triggers bound individual minor-unit values. They do not establish currency precision provenance or prove aggregate SUM overflow safety. Keep exact aggregation constraints as a separate requirement.

### Coordinated propagation contract — full descendant set

The future approved schema/writer change must propagate and guard the same immutable tuple through:
1. Product → order → commission allocation.
2. Association reward, commission reserve, budget surplus, referral tree reward, transaction referral reward.
3. Referral settlement, reserve reclassification, referral path contributions, and their audit/reconciliation projections.
4. TAHAWY component accrual, Association TAHAWY entitlement, TAHAWY Budget Surplus, aggregation claim and compensating reversal.
5. FX reporting conversion source/target currency definitions and every relevant retry/readback/audit identity.
6. All owner, merchant, customer, reporting and dashboard read models and formatters.

Every child insert and update/reclassification must either match the parent's exact tuple or be rejected. Legacy NULL or unprovable rows remain visible with an explicit unverified marker but cannot enter any precision-dependent operation. No current registry lookup, SIX update, Intl/ICU inference, or hard-coded EGP/2 may repair historical rows.

**No code, schema, migration, trigger, fixture, ledger, payout, or money movement changed in this inventory pass.**


## 2026-11-04 — Stage 0 SQL-boundary cross-check

**Reviewed exact head:** `0d368b2ba1c84e04f0e555a1e4468b4b23b3be0a`. Read-only inspection of migrations `0018`, `0068`, `0072`, `0122`, `0148`, `0151` and current settlement/TAHAWY modules.

### Confirmed additional implementation constraints

- Migration `0151_commission_rate_250bp_versioned.sql` stores commission rate basis points/version separately from the component split rule. Historical allocations retain the 100bp default; new 250bp allocations use the separately versioned 250bp identity. Currency definition release must be a third independent snapshot dimension. Do not rewrite historical commission-rate defaults or collapse the three version axes.
- `commission_referral_settlements` and `commission_reserve_reclassifications` currently carry currency and amount but no precision digits or currency-definition release. Their source/commit guards compare allocation currency only. Future guards must compare the full immutable allocation tuple at both preparing and committed/reclassification boundaries.
- `referral_tree_reward_path_contributions` is an evidence/lineage child, not a separate payout destination. It carries amount and currency and checks those against aggregate reward/allocation, but has no precision/release tuple. Preserve its identity, ancestry, role, and non-payout semantics while adding tuple equality.
- `tahawy_aggregation_book_entries` currently requires `source_minor_digits` and exact source amount text, and its reversal trigger compares those fields; it does not store a source currency-definition release ID. Add the release ID to both claim and reversal equality, preserving exact TAHAWY text and append-only behavior.
- `exchange_rate_snapshots` and `currency_conversions` currently bind currency codes, digits, rate identity and conversion rule version, but the source/target currency-definition release IDs are absent. Both sides must become part of immutable conversion identity and replay/readback. Existing settlement-purpose fail-closed guards remain unchanged.
- `referral-settlement-writer.ts` constructs expected settlement/readback rows around currency-only attribution today. The future coordinated writer must load the authoritative tuple from the allocation and include it in every expected row and exact readback key; it must not resolve current registry metadata during a retry.
- `tahawy-aggregation.ts` currently groups source contexts by currency plus minor digits. The definition release ID must be added to the context type, grouping key, ordering, and regression tests so same-currency/same-exponent releases remain separate.

### Stage 0 completion blockers still open

1. The SIX source artifact has not been acquired as original bytes and SHA-256 verified; no registry release or EGP activation is authorized.
2. The complete table/writer/read-model/trigger/API inventory still requires a final cross-reference pass against every monetary schema object, not just the primary ledger families reviewed here.
3. The contract's proposed table names must be reconciled against actual migration-created tables before drafting SQL. In particular, do not assume a conceptual reserve-balance projection is a persisted table unless migration evidence confirms it.
4. No coordinated D1/Worker implementation or populated-database migration test has been run for this proposed contract.

**No runtime code, schema, migration, fixtures, financial state, FX behavior, TAHAWY claim, payout, or deployment behavior changed in this checkpoint.**


## 2026-11-04 — Actual migration-name and schema-object reconciliation

Reviewed the recursive Git tree at exact head `8c2ad076e182a0f7e6faae9d39e24b172239b29c`: 155 SQL migration files, with latest numbered migration `0151_commission_rate_250bp_versioned.sql`. Migration filenames are not safely inferable from conceptual table names; several guessed paths used during targeted retrieval did not exist. The authoritative inventory is the actual tree listing.

### Confirmed existing money-bearing objects / migration anchors

- Association pool/rewards: `0005_merchant_association_pool.sql`, `0031`–`0049`, `0057`, `0069_association_reward_tahawy_ledger.sql`, `0076`, `0078`, `0085`, `0101`, `0102`, `0118_association_tahawy_floor_remainder_surplus.sql`, `0122_association_requires_three_fulfilled_sales.sql`.
- Commission allocations/reserves and commission component accruals: `0008`, `0014`–`0017`, `0029`, `0033`–`0047`, `0061), `0064), `0065), `0068_exact_tahawy_component_accrual_ledger.sql`, `0082), `0083), `0090), `0091), `0151_commission_rate_250bp_versioned.sql`.
- Budget Surplus: `0063_budget_surplus_unearned_commission.sql`, `0081_budget_surplus_exact_safe_integer.sql`, `0104_budget_surplus_referral_share_conservation.sql`, `0121_budget_surplus_referral_remainder_reason.sql`.
- Referral-tree / transaction referral: `0064_fixed_commission_components_and_referral_ledgers.sql`, `0066)–`0067), `0071_referral_tree_reward_tahawy.sql`, `0084), `0086)–`0089), `0095)–`0100), `0103), `0122_referral_reserve_reclassification_ledger.sql`, `0123_referral_reserve_net_pool_conservation.sql`, `0130)–`0141), `0143)–`0150`.
- TAHAWY aggregation and source lifecycle: `0072_tahawy_aggregation_book.sql`, `0074)–`0080), `0092), `0094), `0116)–`0119`.
- FX and gold reference: `0018_currency_conversion_snapshots.sql`, `0019_gold_reference_fx_fallback.sql`, `0020)–`0027), `0052_currency_conversion_settlement_fail_closed.sql`, `0073_currency_conversion_canonical_identity.sql`.

### Schema reconciliation findings

1. The contract's conceptual table names must not be mistaken for existing table names. For example, the actual FX objects are `exchange_rate_snapshots` and `currency_conversions`; the actual TAHAWY aggregation table is `tahawy_aggregation_book_entries`; and referral reclassification uses `commission_referral_settlements` and `commission_reserve_reclassifications`.
2. The referral settlement and reclassification tables carry currency/amount but lack the precision + definition-release tuple; guards compare currency against allocation only.
3. `transaction_referral_rewards` has database guards for allocation/order/currency and component caps, but no precision/release tuple. Its route-participant evidence is a separate lineage table and must not become a payout destination.
4. The FX snapshot/conversion pair stores source/target currency and minor digits plus rate/conversion rule versions, but not the source/target currency-definition release IDs.
5. Migration prefix `0122` is duplicated (`0122_association_requires_three_fulfilled_sales.sql` and `0122_referral_reserve_reclassification_ledger.sql`). Preserve both filenames; the schema test's lexical filename order is authoritative. Do not rename or renumber historical migrations.
6. Migration directory gaps are intentional/observed; do not infer missing files from numeric sequence. Every new migration must use a unique filename and be validated against the actual lexical execution order.

### Scope limitation / remaining Stage 0 work

This was a tree-based migration-name reconciliation plus targeted SQL reads, not a complete machine extraction of every CREATE/ALTER/TRIGGER statement across all 155 files. Some early migration files were not fetched in this pass due incorrect guessed filenames; this is not evidence that their tables do not exist. A deterministic full SQL inventory and clean + populated migration execution remain required before the contract is implementation-ready.

**No migration or runtime change was made in this pass.**


## 2026-11-04 — Exact-head full migration-content DDL scan

- Refreshed PR #72 and scanned the exact current head `177f92106c746a9c65ab0c3ccf96bd204358c407`. The recursive Git tree contains 155 SQL migration files; all 155 file contents were retrieved from this exact SHA and scanned for table, index, trigger, ALTER, DROP, and foreign-key declarations.
- This closes the earlier gap that the migration review was based only on tree names and selected SQL reads. It is a full-file retrieval and DDL-pattern scan, but not yet a normalized machine-generated catalog of every column, CHECK expression, trigger body, or dependency edge; do not overstate it as a complete semantic schema parser.
- The foundational commerce objects are created in `0002_commerce_core.sql` and extended by later migrations: `users`, `sessions`, `products`, `orders`, and `order_events`. The Association/commission core in `0005_merchant_association_pool.sql` adds `merchant_association_memberships`, `canonical_product_identities`, `commission_allocations`, `association_pool_rewards`, `commission_reserves`, and identity audit events.
- Money-bearing descendants found in the SQL declarations include `budget_surplus_entries`, `referral_tree_rewards`, `transaction_referral_rewards`, `commission_component_accruals`, `budget_surplus_tahawy_entries`, `association_reward_tahawy`, `tahawy_aggregation_book_entries`, `commission_referral_settlements`, `commission_reserve_reclassifications`, `commission_referral_settlement_audit_events`, `referral_tree_reward_path_contributions`, and `transaction_referral_reward_route_participants`.
- FX/gold objects include `exchange_rate_snapshots`, `currency_conversions`, `gold_reference_price_snapshots`, and `gold_reference_conversions`. The migration scan confirms source/target precision digits and rate/conversion rule versions exist on the FX side, but no currency-definition release ID was found in the previously inspected FX schema.
- Route/order lineage objects include `stockout_referral_routes`, `stockout_route_order_intents`, `stockout_route_fulfilled_evidence`, `stockout_route_chains`, `stockout_route_hops`, `stockout_route_legacy_hop_links`, `stockout_route_order_snapshots`, `stockout_route_order_snapshot_hops`, and `stockout_route_order_fulfillment_evidence`. These are lineage and order-evidence objects; they do not replace the financial allocation or become payout destinations.
- The scan confirms that the migration history relies heavily on triggers for immutable financial facts, currency/allocation consistency, safe-integer bounds, positive amounts, component caps, conservation, idempotency, no-delete rules, payout/release fail-closed behavior, referral reclassification, and TAHAWY source reservation/reversal. Any future precision tuple must be propagated through the relevant INSERT/UPDATE guards and replay/readback paths, not just added as nullable columns.
- The historical migration directory includes gaps and repeated numeric prefixes. In particular, `0122` has two distinct files and lexical filename ordering remains the execution rule. Preserve all historical names; any new migration requires a unique full filename and schema-test validation.
- Next audit step is to turn the retrieved declarations into a normalized table/column/trigger dependency matrix and reconcile it against every TypeScript writer, read model, and formatter. Clean-install and populated-upgrade execution are still outstanding; this scan did not execute migrations.
- No SQL, schema, runtime code, fixtures, registry artifact, financial ledger, claim, reversal, FX snapshot, payout, deployment, or merge changed in this pass. PR #72 remains Draft and unmerged.


## 2026-11-04 — Core financial schema-to-precision dependency matrix

The following matrix is based on direct reads of the named migration contents at exact head `1a0cefdc1cb285d26bfd14cc1c04be2b6b366f6d`. It is a schema/guard cross-reference, not proof that every application writer has been traced.

| Schema object / migration anchor | Persisted monetary context observed | Existing integrity controls | Missing currency-definition provenance |
|---|---|---|---|
| `products`, `orders` — `0002_commerce_core.sql` | Product/order price and currency fields; base currency defaults to EGP. | Core relational structure and order/product indexes; later stock/order writers add conditional checks. | No immutable minor-digit + definition-release snapshot in the original schema. |
| `commission_allocations` — `0005_merchant_association_pool.sql`, later `0064`, `0151` | Currency, gross, commission, project/referral/Association minor amounts, rule version; later rate basis points and rate version. | Component conservation; financial-fact immutability; no-delete and no-payout guards; v2 referral component equality; 0151 commission amount must match its immutable versioned gross-sale rate. | No currency minor-digit + definition-release tuple. Commission rate version and commission split rule version are distinct and must not be conflated with currency-definition version. |
| `association_pool_rewards`, `commission_reserves` — `0005` and subsequent cap migrations | Currency and integer minor amount; reserve bucket/reason/status. | Immutable facts, no-delete, no-payout/no-release guards, allocation-level pool caps and currency matching added in later migrations. | Child rows currently match allocation currency, not a precision/release identity. |
| `budget_surplus_entries` — `0063`, later cap/reason migrations | Currency, positive `amount_minor`, allocation and bucket. | Currency must match allocation; immutable/no-delete; referral and Association/reserve conservation caps. Several guards use SQLite `SUM(amount_minor)`; integer overflow behavior and safe bounds must be explicitly covered in the future migration/runtime design. | No child precision/release tuple; allocation currency-only matching is insufficient. |
| `referral_tree_rewards`, `transaction_referral_rewards` — `0064`, rebuilt at `0150` | Currency, integer amount, rule version and immutable ancestry/eligibility snapshots. | Currency-to-allocation matching; immutable/no-delete; payout guards; amount bounds/caps; allocation/order/reclassification and beneficiary-snapshot checks in later migrations. | No precision/release tuple in reward facts or equality guards. |
| `commission_component_accruals`, `budget_surplus_tahawy_entries` — `0068` | TAHAWY amounts as exact text, currency, component/rule/idempotency context. | Match allocation currency/rule snapshot; immutable/no-delete; payout guards. | No source currency-definition version; do not convert exact TAHAWY text to SQL numeric aggregation. |
| `association_reward_tahawy` — `0069` | TAHAWY amount text, currency, rule version, eligibility snapshot. | Allocation currency/rule match, eligibility, immutable/no-delete, payout guards. | No currency-definition release identity. |
| `tahawy_aggregation_book_entries` — `0072` | Source amount as canonical integer text, source currency, source minor digits (0–4), claim/reversal identity. | Reversal must match claim source amount/currency/digits; immutable/no-delete. | Missing source currency-definition version in both source row and reversal equality tuple. |
| `exchange_rate_snapshots`, `currency_conversions` — `0018` | Source/target currencies; conversion amount integers; source/target minor digits; rate and conversion rule context. | Immutable/no-delete snapshots and conversions; conversion must match its rate snapshot. | No source/target currency-definition release IDs. The two sides require independent version references. |
| `gold_reference_price_snapshots`, `gold_reference_conversions` — `0019` | Currency, minor digits on price snapshots; source/target amounts and currencies on conversion records. | Immutable/no-delete and conversion-to-price-snapshot consistency guards. | No currency-definition release ID on either currency side. Gold price source/version is a separate provenance dimension. |
| `commission_referral_settlements`, `commission_reserve_reclassifications`, path contribution / route participant evidence — later migrations including `0143`, `0148`, `0150` | Currency/amount plus allocation/order/beneficiary/route lineage and audit identity. | Settlement audit commit guards, ancestry/beneficiary snapshots, path contribution conservation, immutable evidence and no-delete controls. | Currency-only checks and amount conservation do not prove a shared precision release; route participant evidence remains lineage, not a payout destination. |

### Consequences for the unified design

1. The precision identity is not merely `currency + minor_digits`. New authoritative source facts require `currency + minor_digits + currency_definition_release_id`; FX requires separate source and target tuples. The release ID must resolve to an immutable approved registry definition.
2. The tuple must be copied atomically from product to order to commission allocation and then to every monetary descendant. Child triggers must compare all tuple members against the authoritative parent, not currency alone.
3. Rule versions are separate axes: commission-rate version, commission-split version, FX conversion-rule version, gold-price source/version, TAHAWY rule version, and currency-definition release version must not be overloaded into one field.
4. Existing historical rows without source evidence remain explicitly unverified. Do not backfill them with EGP/2 or any other assumed precision; do not make them eligible for precision-dependent claims, conversions, reversals, or payouts.
5. Any replacement of SQLite `SUM(amount_minor)` guards/projections must establish safe integer bounds and overflow behavior for the deployed D1/SQLite engine. TAHAWY exact text remains on the BigInt/string path and must not be SQL-SUMmed or coerced to JavaScript `Number`.
6. The schema matrix now identifies the major parent/child groups. Remaining work is application writer/read-model call-graph reconciliation, all trigger-body dependency extraction, and actual clean/populated migration execution. No implementation migration is approved by this inventory.

No runtime code, schema, migration, fixture, financial record, FX snapshot, TAHAWY claim, reserve release, payout, or deployment changed in this pass.


## 2026-11-04 — Application writer, settlement replay, and read-model cross-reference

Reviewed the application sources at exact head `792e614c076ad34de3552582f6e84234b57bdf51`: `commerce.functions.ts`, `referral-settlement-writer.ts`, `referral-settlement-sql.ts`, `tahawy-aggregation.ts`, and `dashboard.tsx`.

### Confirmed writer chain

1. **Product creation — `createProduct`:** validator and insert both call `majorToMinorUnits(price, 2)`; the insert fixes currency to `EGP`. The product row does not persist minor digits or a currency-definition release ID. Client input does not select the currency, but the trusted server constant is not versioned provenance.
2. **Order creation — `placeOrder`:** reads product price/currency, calculates unit and total minor amounts, then batches stock compare-and-swap and order insertion. The CAS rechecks product price, currency, owner, status, stock and canonical identity. It does not recheck a precision/release tuple, and the order insert copies currency without those two provenance fields. The retry readback verifies request identity and returns amount/currency but cannot compare currency-definition provenance.
3. **Fulfillment allocation:** derives the commission from the order's commission basis, computes the fixed component split and TAHAWY component values, and inserts `commission_allocations` with currency, gross/commission/component minor amounts and rule/rate metadata. No currency minor-digit/release tuple is inserted. Fulfillment replay/readback therefore cannot verify that tuple either.
4. **Allocation descendants:** fulfillment writes reserve rows, Association rewards, component TAHAWY accruals, Association TAHAWY rewards, and Budget Surplus entries. Their current insert payloads carry currency where defined, but no currency-definition release ID; the relevant SQL guards compare currency and commission rule context only.
5. **Reporting FX:** `createOrderReportingConversion` resolves source and target digits using `getCurrencyMinorDigits` at request time, then calls the immutable reporting conversion writer. This remains reporting/comparison only; settlement conversion remains blocked. Source precision should eventually come from the immutable order snapshot, while target precision must come from the separately approved target registry release linked to the rate evidence.
6. **TAHAWY aggregation claim:** `recordMyTahawyAggregationChoice` reads the source entitlement from server-side reward tables and derives source digits using runtime `Intl`; it stores source amount/currency/digits but not the source currency-definition release. Idempotent replay checks amount/currency/digits and identity, not the missing release ID. Issuance and live-currency settlement remain explicitly disabled.

### Referral settlement atomic batch and replay

- `referral-settlement-writer.ts` prepares a settlement header, reserve reclassification, Budget Surplus rows, referral-tree rewards, transaction-referral rewards, path-contribution evidence, route-role evidence, and audit event in one D1 batch.
- `referral-settlement-sql.ts` uses a closed server-owned table/column allow-list. The current column lists include currency and amount but omit minor digits and currency-definition release ID for each monetary destination.
- Post-batch readback compares each persisted row against the expected row using explicit key lists. Those lists also omit the missing precision tuple; a future extension must update the INSERT allow-list, expected payload, SELECT projection, row equality keys, and parent/allocation consistency triggers together.
- The current writer verifies reserve conservation and path/reward totals using SQL `SUM(amount_minor)`. A coordinated update must preserve exact conservation and establish safe integer/overflow bounds; do not replace these checks with JavaScript `Number` arithmetic over unbounded values.
- Settlement audit identity and commit guards must remain intact. A currency-provenance mismatch must fail the entire atomic batch, not leave partial reclassification or rewards.

### Read models and display

- `getOwnerBudgetSurplusLedger` selects amount/currency but not precision/release. Its aggregate query groups by `currency,bucket_key`; it must group by the full immutable precision identity before presenting sums. The existing owner authorization guard remains fail-closed.
- `getMyTahawyAggregationLedgerStatus` returns source currency and digits only. `summarizeTahawyAggregationByCurrencyContext` keys contexts as `currency:minorDigits`; two releases with identical currency/exponent would currently collapse into one summary. Add a regression case that keeps those releases separate.
- Merchant dashboard `money(minor,currency)` divides by 100 and formats two fraction digits unconditionally. It currently receives no persisted exponent/release. Do not hotfix this formatter independently; update the read-model and display together. Legacy unknown-provenance rows must show a precision-unverified state instead of a confidently formatted amount in precision-dependent contexts.

### Remaining writer/read-model acceptance gate

Before a migration is authored, enumerate every INSERT/UPDATE and SELECT/readback that touches product/order/allocation/financial-descendant monetary fields, including any owner/admin endpoints not in this focused pass. Then prepare one coordinated patch plan covering:
- schema tuple and immutable registry foreign-key/release identity;
- product validation/insert and order CAS/insert/retry tuple;
- allocation creation and fulfillment replay equality;
- every financial descendant and D1 batch allow-list;
- SQL trigger parent-child equality, cap/conservation and safe-integer rules;
- referral settlement payload, SQL projection and post-batch readback;
- FX source/target provenance and reporting-only gate;
- TAHAWY exact source tuple, reversal equality and version-aware grouping;
- owner/merchant read models and legacy-unverified display;
- SQLite + Worker/D1 clean/populated migration, concurrency, retry, rollback and historical-NULL tests.

This pass is static source inspection only. No application code, SQL migration, schema, fixture, ledger, claim, settlement, reversal, FX, payout, or deployment behavior changed.


## 2026-11-04 — Regression-test coverage and migration-execution boundary

Reviewed `tests/schema.test.ts`, `tests/migration-historical-backfill.test.ts`, `tests/referral-settlement-writer-sqlite.test.ts`, `tests/currency-conversion-writer.test.ts`, `tests/tahawy-aggregation-context-integrity.test.ts`, `tests/tahawy-currency-context-reversals.test.ts`, and `tests/d1-batch-readback.test.ts` at exact head `320ba3671bf1f36b31be551cae91b413bd401ede`.

### Existing coverage confirmed

- `schema.test.ts` reads every numbered migration, sorts filenames lexically, applies them to SQLite, verifies unique filenames and known duplicate numeric prefixes, and exercises a broad set of schema/trigger invariants.
- `migration-historical-backfill.test.ts` explicitly preserves legacy 0064 aggregate referral allocations without fabricating v2 split/TAHAWY values, and preserves legacy 0071 referral reward identity/ancestry/amount/currency/status while adding its historical TAHAWY compatibility field.
- `referral-settlement-writer-sqlite.test.ts` runs the settlement writer through a D1-shaped adapter backed by SQLite. It tests atomic commit, rollback when the final audit insert fails, exact retry, and a simulated lost batch acknowledgement after commit.
- `currency-conversion-writer.test.ts` applies migrations to SQLite and covers exact retry, concurrent retry convergence/conflict, ambiguous acknowledgement/readback, missing snapshot, and fail-closed insert/readback cases.
- `tahawy-aggregation-context-integrity.test.ts` applies the full migration sequence to SQLite and checks source ownership, source entitlement and reversal matching, including source currency/minor-digit and FX snapshot constraints.
- `tahawy-currency-context-reversals.test.ts` checks isolation across currencies and exponent values, but its context key has no currency-definition release ID. It does not test two distinct releases with the same currency and exponent.
- `d1-batch-readback.test.ts` tests the generic batch/readback helper with controlled adapters; it is not a deployed Cloudflare Worker/D1 integration test.

### Missing precision-specific regression cases

1. New product creation binds a server-approved EGP/2/release tuple; client attempts to override currency, digits, or release are rejected/ignored.
2. Product → order tuple propagation is atomic with the stock compare-and-swap; concurrent product currency/precision/release changes reject the order without consuming stock.
3. Order → commission allocation propagation and fulfillment replay verify the exact same tuple.
4. Every descendant (Association, reserves, Budget Surplus, referral rewards, referral settlement/reclassification, path contribution, component accrual and TAHAWY rows) rejects a currency/digits/release mismatch against its allocation/source.
5. Two registry releases for the same currency and same exponent remain distinct in TAHAWY grouping, owner summaries, dashboard read models, FX retries and reversal equality.
6. Historical NULL precision/release remains NULL after populated upgrade, stays readable with an explicit unverified marker, and is rejected by precision-dependent operational paths.
7. FX source and target definitions are independently pinned; reporting-only behavior remains reporting-only and settlement stays blocked.
8. Actual Worker/D1 integration tests cover batch atomicity, conditional guards, concurrency, retry/readback, ambiguous acknowledgement, rollback, integer overflow boundaries and populated production-shaped upgrade. SQLite adapter tests remain useful but are not a substitute.

### CI observation

- Exact head `792e614c076ad34de3552582f6e84234b57bdf51` reported CircleCI failure. The linked job page returned `login_required` through the available read-only page fetch, so the failing step and root cause could not be inspected. No root cause is inferred.
- The subsequent documentation-only head `320ba3671bf1f36b31be551cae91b413bd401ede` reported `ci/circleci: verify = success`. This success applies only to that exact SHA and configured workflow; there were no GitHub Actions workflow runs.
- This audit did not execute the test suite locally or against a real Worker/D1 deployment.

No code, migration, fixture, financial state, or runtime behavior changed in this test-coverage review.


## 2026-11-04 — Merchant and owner read-path audit (exact head `d414a27e117ef221fe27e58a5bedcdc24a6fa475`)

Directly inspected `getMerchantDashboard`, `dashboard.tsx`, `getOwnerBudgetSurplusLedger`, `getMyTahawyAggregationLedgerStatus`, `recordMyTahawyAggregationChoice`, `createOrderReportingConversion`, `currency-conversion-writer.ts`, `currency-conversion-idempotency.ts`, and `tahawy-aggregation.ts`.

### Additional material findings

1. **Merchant dashboard sales aggregation is not currency-scoped.** `getMerchantDashboard` computes one `SUM(orders.total_minor)` over all fulfilled orders for a merchant, without grouping by currency. The dashboard formats this scalar through `money()`, which defaults to EGP and divides by 100. If a merchant has orders in more than one currency, the statistic combines unlike minor units and labels the result as EGP. This must be replaced by per-currency/per-release aggregates in a coordinated read-model change; do not patch only the display label.
2. **Dashboard formatter is hard-coded to exponent 2.** `money(minor,currency)` always divides by 100 and forces two fraction digits. Product, order and stockout candidate rows provide currency but not the saved minor exponent or definition release. Historical unknown-provenance rows cannot safely use this formatter in contexts where exact monetary interpretation matters.
3. **Owner Budget Surplus aggregation is also missing precision identity.** The owner endpoint is correctly protected by `canReadBudgetSurplus(actor.id, SWENETR_OWNER_USER_ID)`; preserve this fail-closed authorization. The minor-unit total query groups only by `currency,bucket_key`, while detail rows return no precision/release fields. TAHAWY owner detail and count rows return exact amount text but likewise omit currency-definition release identity. Never replace exact TAHAWY text with SQL SUM or Number.
4. **TAHAWY account summary and choice writer use runtime precision.** The ledger status SELECT reads `source_currency,source_minor_digits`; the pure summarizer groups on `currency:minorDigits`. The choice writer re-derives digits with `getCurrencyMinorDigits(source.currency)`, then stores them with the source amount. Its idempotent replay compares beneficiary, route, entitlement type/id but does not compare an immutable currency-definition release ID because none is present. Future grouping must split two definition releases even when currency and exponent match.
5. **Reporting FX source precision is not sourced from the order snapshot.** `createOrderReportingConversion` loads order amount/currency and rate snapshot currency pair, then resolves both exponents using runtime `getCurrencyMinorDigits`. `currency-conversion-writer.ts` independently repeats the runtime check; its stored conversion row and retry equality include source/target currencies and digits, rate snapshot, rounding and conversion-rule version, but not independent source/target currency-definition release IDs. Preserve reporting/comparison-only purpose and the settlement block.
6. **Stockout candidate read model returns price and currency only.** The dashboard formats candidate prices through the same exponent-2 formatter. Product price edits and future currency changes must be read as a coherent product snapshot; candidate presentation must consume the same immutable tuple, not infer it from current locale metadata.

### Read-model acceptance requirements

- Merchant sales statistics must be a list/map of aggregates keyed at minimum by currency + minor digits + currency-definition release ID; never one cross-currency scalar.
- Product/order/candidate read models must expose their persisted tuple and a precision-verification state. Display formatters must accept explicit exponent and never default unknown legacy rows to EGP/2.
- Owner Budget Surplus sums must group by currency + exponent + definition release + bucket. Establish SQLite/D1 integer sum overflow limits; if the domain can exceed safe exact integer bounds, aggregate as canonical integer text/BigInt in application code with bounded inputs.
- TAHAWY grouping, choice validation, idempotency equality, and reversal equality must include source definition release identity while preserving exact string/BigInt arithmetic.
- FX source and target definition release IDs must be independently pinned to approved immutable definitions; retry equality/readback and snapshot validation must include both.
- Keep owner-only Budget Surplus authorization, reporting-only FX purpose, settlement fail-closed guards, and the current no-issuance/no-live-currency-settlement TAHAWY state unchanged.

This is a static read-path audit. No code, schema, migration, test fixture, financial ledger, currency conversion, TAHAWY claim, payout, or deployment behavior was changed.


## 2026-11-04 — Public catalogue and owner-console presentation audit (exact head `292366ea6f794251cb121c70c6123e82d7a49f55`)

Inspected the complete route inventory, `listProducts`, `getPublicStats`, public catalogue rendering, stockout candidate reads, `developer.tsx`, owner Budget Surplus formatting, and the FX/gold arithmetic evidence helpers.

### Additional findings

1. **Public product catalogue is a monetary read model without precision provenance.** `listProducts` selects `price_minor,currency` only. The home page `money(minor,currency)` divides by 100 and caps display at two fraction digits. Product cards and order modal therefore assume exponent 2 regardless of currency. The public statistics endpoint exposes only counts (registrations/products/orders/completed) and does not aggregate money; no mixed-currency issue was found in that endpoint.
2. **Owner console formatter uses host Intl metadata, not the project's approved immutable definition.** `developer.tsx::formatMinor` asks `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits` for the exponent and divides by that power of ten. This avoids the fixed EGP/2 assumption for some current currencies but still derives historical interpretation from runtime ICU/Intl metadata, cannot distinguish definition releases with the same exponent, and has no explicit unknown-provenance state. The owner ledger detail and totals also omit saved exponent/release IDs, so the formatter cannot be corrected locally.
3. **Owner Budget Surplus table uses this runtime-derived formatter for both summary totals and individual entries.** Keep the existing owner-only server authorization and audit controls, but change the read contract and formatter together. A missing precision tuple must render as unverified—not be guessed from Intl.
4. **Public stockout candidate list is another product-price consumer.** `listStockoutReferralCandidates` returns `price_minor,currency` without precision provenance; the merchant dashboard renders it with the fixed-two-digit formatter. Candidate price must use the same immutable product tuple as the public catalogue and merchant inventory.
5. **FX arithmetic helpers are explicit about exponent inputs but do not establish their provenance.** `currency-conversion.ts` and `gold-reference-conversion.ts` validate exponent range and perform integer/BigInt arithmetic, while `fx-conversion-evidence.ts` validates timestamped source evidence and conversion priority. These pure helpers do not fetch or authorize rates, which is appropriate; their callers/persisted snapshots must supply independently approved source and target currency-definition release IDs. Gold price-source/version identity remains a separate evidence dimension and must not be conflated with currency-definition release identity.

### Updated consumer inventory

- Public catalogue: `listProducts` → home product cards/order modal → fixed exponent-2 formatter.
- Merchant catalogue/inventory: `getMerchantDashboard` → inventory and order rows → fixed exponent-2 formatter.
- Merchant candidate products: `listStockoutReferralCandidates` → referral selector → fixed exponent-2 formatter.
- Merchant sales KPI: `getMerchantDashboard` → cross-currency `SUM(total_minor)` → fixed exponent-2 EGP formatter.
- Owner Budget Surplus: `getOwnerBudgetSurplusLedger` → `developer.tsx::formatMinor` using runtime Intl exponent; grouping omits exponent/release.
- TAHAWY account: `getMyTahawyAggregationLedgerStatus` and claim writer → runtime `getCurrencyMinorDigits`; grouping omits release ID.
- Reporting FX: order + rate snapshot → runtime exponent lookup → conversion writer; persisted retry identity omits source/target definition releases.
- Public aggregate counters: count-only, no currency amount aggregation identified.

This is a static source review only. No product, order, owner-ledger, FX, TAHAWY, or public catalogue behavior was changed. No migration or financial test execution was performed.


## 2026-11-04 — Focused regression-test cross-check (exact head `58e019439abc59c10cf17a73655755e4b49877bb`)

Reviewed `merchant-dashboard-attribution.test.ts`, `budget-surplus-ledger.test.ts`, `currency-minor-units.test.ts`, `tahawy-currency-context-reversals.test.ts`, `currency-conversion-writer.test.ts`, and `gold-reference-conversion.test.ts`.

### Confirmed existing coverage

- Merchant dashboard tests verify merchant ownership attribution, but the aggregate fixture contains only one currency and asserts a single `salesMinor` scalar. It does not detect cross-currency aggregation or currency-specific formatting.
- Budget Surplus tests cover allocation conservation, currency mismatch, immutable rows, safe-integer rejection, and explicit remainder reasons. They do not cover precision exponent/release identity, grouping by full currency tuple, or SQLite SUM overflow at the aggregate endpoint.
- Currency minor-unit tests intentionally exercise runtime Intl/ISO metadata (USD=2, JPY=0, KWD=3) and malformed/unsupported codes. They do not prove immutable SIX evidence ingestion, release activation approval, or stability when runtime ICU metadata changes.
- TAHAWY reversal tests isolate different currencies and different exponents, and preserve exact matching-context reversals. They do not test two distinct currency-definition releases sharing the same currency and exponent.
- FX writer tests cover idempotency, concurrency, ambiguous acknowledgements, readback, exact arithmetic, source/target currency and exponent checks, snapshot immutability, and settlement-purpose rejection. They currently expect precision to match runtime metadata and have no source/target definition release fields in the stored conversion contract.
- Gold conversion tests cover timestamp alignment, source presence, exponent bounds, rounding, and safe integer behavior. They do not bind the source/target currency definition release IDs independently or prove that gold-source evidence version is distinct from currency definition identity.

### Required regression additions before implementation approval

1. Dashboard fixture with fulfilled orders in at least two currencies and different exponents; assert separate totals, never a combined scalar.
2. Product catalogue, merchant inventory, stockout candidate, order row, and owner ledger formatter tests using explicit saved exponents; unknown legacy precision must display an unverified state without invoking Intl as a historical source.
3. Budget Surplus aggregation tests for identical currency/exponent but different release IDs; ensure totals never merge. Add overflow-safe aggregation tests at the database boundary.
4. TAHAWY claim, replay, reversal, and aggregation tests where two releases share the same code and exponent; cross-release reversal must fail closed.
5. FX tests where source and target each use independently pinned releases; mismatched release must reject insert, replay, and readback even if currency code/exponent match.
6. Runtime metadata drift test: a previously recorded immutable release must remain interpretable when the host Intl/ICU result changes.
7. SIX evidence-package tests for raw artifact byte integrity/hash, parser version, selected/excluded rows, non-currency exclusions, owner review, immutable release ID, and activation gate. These cannot be substituted by testing a normalized XML text extraction.
8. Keep SQLite migration tests and add a genuine Worker/D1 integration layer for production-equivalent transaction/batch, trigger, readback, concurrency, and rollback behavior.

Static test-source inspection only; no test command was run in this audit and no test result is claimed.


## 2026-11-04 — Follow-up source-writer trace (exact head `15cd2e469ac208f41e8abbf543541c9716f6d03b`)

This follow-up re-opened the live source files on the exact PR head after the prior read-model and writer summaries. It is a focused trace of the primary commerce API and route consumers, not a claim that every monetary writer in the repository has now been exhausted.

### Product → order source chain

- `src/lib/api/commerce.functions.ts::listProducts` selects `price_minor,currency` but no saved exponent, definition release, or provenance state.
- `createProduct` writes the literal currency `EGP` and converts the submitted major-unit price using exponent `2`. It does not resolve an approved internal registry release.
- `placeOrder` reads the product's price/currency and its stock compare-and-swap predicate compares owner, price, currency, and canonical product identity. It does not include an exponent/release tuple in the read or compare-and-swap.
- The order insert copies unit price, total, commission basis, and currency, but no precision exponent or definition release. The idempotent existing-order response returns total and currency only; it cannot prove the historical precision tuple.
- These findings reinforce the coordinated snapshot requirement: a product tuple must be selected and pinned before the stock CAS, copied atomically into the order, and included in idempotent replay/readback equality. No isolated writer patch is safe.

### Fulfillment and descendants

- The fulfillment path reads order amount/currency and creates `commission_allocations` with currency and component amounts but no source precision/release tuple. Its existence predicate protects order state and commission basis, not currency-definition identity.
- Association minor-unit rewards and Budget Surplus minor-unit remainders inherit currency from the allocation, but the current insert shapes have no exponent/release fields. TAHAWY companion rows likewise retain currency and exact TAHAWY strings without the source definition release.
- The API's stockout candidate projection selects product price/currency/stock only; it cannot carry a verified product precision context to the referral selector.
- The API's reporting FX path reads order currency and rate-snapshot pair, then calls runtime `getCurrencyMinorDigits` independently for source and target. The conversion writer persists the exponents but not immutable source/target definition release IDs. Reporting-only and settlement-blocked behavior must remain unchanged.

### Additional read-path and presentation risks

- `getMerchantDashboard` calculates `SUM(orders.total_minor)` for fulfilled orders without grouping by currency, then returns one `salesMinor` scalar. The dashboard displays it through a formatter whose default currency is EGP and whose exponent is fixed at two. This is a unit-integrity defect, not merely a formatting issue: unlike minor-unit values can be added before display.
- Merchant inventory and order read models expose price/total plus currency only. The public catalogue route receives price/currency only and uses its own currency formatter without a persisted exponent/release.
- Owner Budget Surplus summary groups by currency and bucket only; detail rows omit exponent/release. The owner console formatter obtains fraction digits from runtime `Intl.NumberFormat`, so it cannot reproduce an old definition release or distinguish same-code/same-exponent releases.
- Dashboard scenario calculators use major-unit input values and multiply by 100 for illustrative projections. These are not authoritative ledger rows, but their display assumptions must be aligned with the selected product definition when the UI is revised; do not treat them as evidence for stored precision.

### Required next Stage 0 closure work

1. Complete a deterministic inventory across all 155 SQL migration files, not just table-name anchors: enumerate every monetary column, trigger, immutability guard, parent-child relationship, and migration that changes its semantics. Preserve duplicate historical migration prefixes.
2. Enumerate every TypeScript writer, read model, retry/replay verifier, API return type, export, dashboard aggregation, and test fixture that reads or writes those columns. The primary commerce API trace above is not yet exhaustive.
3. For each monetary table, classify whether the amount is minor units, exact TAHAWY text, rate/ratio, or a non-monetary count; identify its authoritative parent and the exact source-time tuple it must inherit.
4. Acquire the approved SIX List One original binary artifact byte-for-byte through an allowed, reproducible route; record byte length and SHA-256 locally before parsing. The previously observed normalized XML extraction and HTTP validators alone do not meet this gate.
5. Only after the complete matrix and source evidence are reviewed should the coordinated migration proposal be finalized for owner approval. No schema or writer implementation is authorized by this audit.

Static source inspection only. No tests were executed and no code, schema, migration, fixture, registry release, currency activation, backfill, FX settlement, TAHAWY claim/reversal, payout, or financial movement changed.


## 2026-11-04 — Full migration-path first-pass monetary scan (exact head `0b62f1a6c056329f7a83fbc4ea375a3ad7201959`)

A deterministic recursive Git tree listing returned 155 SQL migration files through `0151`. Each listed migration file was opened in ordered batches and scanned for table/column/trigger definitions and monetary/currency/TAHAWY/rate references. The duplicate historical prefixes `0116`, `0117`, `0118`, `0119`, `0122`, and `0123` are separate files and remain untouched. This is a broad first-pass migration scan; it is not yet a fully normalized SQL AST inventory or proof that every SQL expression and indirect view dependency has been classified.

### Monetary roots and descendants confirmed in the migration history

- **Catalog and order roots:** `products.price_minor,currency`; `orders.unit_price_minor,total_minor,commission_basis_minor,currency`. Existing constraints and immutability guards protect amount arithmetic and source snapshots, but no currency minor-digit + immutable definition-release tuple is present.
- **Commission source:** `commission_allocations` stores gross, commission, project, referral, Association, tree-referral and transaction-referral minor amounts plus currency. Separate commission-rate version and split-rule version controls exist; neither is a currency-definition release.
- **FX evidence:** `exchange_rate_snapshots` stores source/target currency and scaled rate; `gold_reference_price_snapshots` stores currency and scaled minor-unit gold price. Timestamp, identity, rule-version, and conversion idempotency guards exist, but the currency-definition release identity is not pinned independently for both FX legs.
- **Association/reserve/surplus:** `association_pool_rewards`, `commission_reserves`, `budget_surplus_entries`, and their TAHAWY companion books retain currency and amount but no complete immutable precision-release tuple. Existing allocation currency matching, positive/safe-integer bounds, conservation, terminal-state, and fail-closed payout guards must be preserved.
- **Referral and settlement:** `referral_tree_rewards`, `transaction_referral_rewards`, `commission_referral_settlements`, `commission_reserve_reclassifications`, settlement audit events, and `referral_tree_reward_path_contributions` retain amount/currency and route/beneficiary/audit evidence. Settlement attribution JSON explicitly validates currency, but the reviewed guards do not establish a minor exponent + definition release identity.
- **TAHAWY:** `commission_component_accruals`, `association_reward_tahawy`, `budget_surplus_tahawy_entries`, and `tahawy_aggregation_book_entries` preserve exact decimal-free TAHAWY text and source context. The aggregation book has source currency/minor digits and exact source amount, but the reviewed migration path does not add the immutable source currency-definition release ID. Keep TAHAWY arithmetic as exact text/BigInt; do not substitute SQLite SUM or JavaScript Number.
- **Stockout route evidence:** route chains, hops, intents, fulfilled evidence, and notification audit structures are predominantly attribution/operational evidence. They must continue to reference the immutable product/order snapshot and must not independently re-resolve a changed currency definition.
- **Historical safety controls:** the migration history includes safe-integer bounds, immutable financial facts, exact allocation caps/conservation, replay/idempotency, audit-before-commit, and disabled payout/settlement gates. A currency-provenance migration must extend these controls rather than weaken or replace them.

### Migration-level implications

1. Currency provenance is absent at the root product/order pair, so adding fields only to descendant ledgers would not create trustworthy source-time evidence.
2. Existing currency equality guards are necessary but insufficient: equal ISO codes do not prove equal exponent or equal immutable definition release.
3. Settlement snapshots that serialize `currency` must add and validate the complete tuple in a coordinated versioned JSON contract; do not silently reinterpret legacy snapshots.
4. Rate-source version, gold-source snapshot identity, commission-rate version, commission-split version, and currency-definition release are independent dimensions and must remain separate.
5. Existing safe-integer guards do not by themselves prove aggregate SQL `SUM` cannot overflow. Read-model aggregation needs a separately bounded or exact aggregation design.
6. No historical migration file should be rewritten or renamed. Any future additions must follow the repository's lexical migration ordering and preserve duplicate historical numeric prefixes.

### Remaining closure items

- Reconcile this migration scan against a table/column catalogue and all application writer/read-model/replay call sites; verify every descendant and any non-obvious reporting/export projection.
- Extract full SQL statements for all monetary tables, triggers, and views into a structured matrix and validate migration order on both clean and populated databases.
- Obtain the official SIX List One original binary bytes and independently verify byte length/SHA-256 before parsing; no raw-byte evidence is currently available.
- Complete design/legal/accounting review and obtain a separate owner authorization before any registry DDL, seed, release, activation, backfill, or financial writer change.

No migration was changed or executed during this scan. No tests were run. No runtime/schema/fixture/financial behavior changed.


## 2026-11-04 — TypeScript money-helper, settlement, and reversal cross-reference (exact head `1fb2cfa5cbe78baf17a99d98b1f416c8dc4e95a1`)

This pass opened the primary money helpers, commerce API, FX writer/idempotency, referral settlement snapshot/writer, and partial-ledger-reversal validation module. It expands the source trace but is still a focused set of 99 finance-related TypeScript candidates, not an exhaustive parse of all 716 TypeScript/TSX files in the repository.

### Precision authority and conversion helpers

- `currency-minor-units.ts::getCurrencyMinorDigits` explicitly delegates precision to runtime `Intl`/ICU supported-currency data. It is a useful current-runtime validation helper, but cannot serve as historical or approved internal registry authority.
- `major-to-minor-units.ts::majorToMinorUnits` correctly uses decimal-string decomposition and BigInt intermediate arithmetic with half-up rounding and safe-integer bounds. Its caller must supply a trusted exponent; arithmetic correctness does not establish provenance.
- Product creation in `commerce.functions.ts` currently writes currency literal `EGP` and invokes major-to-minor conversion with literal exponent `2`. It does not resolve an owner-approved internal currency-definition release.
- `commission-allocation.ts` uses integer minor units and BigInt for commission arithmetic and largest-remainder conservation. The allocation API receives amounts/currency without a precision-release identity; preserve its exact arithmetic while extending its input context.
- `commission-tahawy.ts` converts minor units to TAHAWY using exact BigInt arithmetic. This helper assumes the minor-unit source amount is already correctly interpreted; it does not validate or carry the source definition release.

### Product/order API and fulfilment lineage

- Product and order TypeScript types expose `price_minor`, `unit_price_minor`, `total_minor`, and `currency`, but no saved `minor_digits`, `currency_definition_release_id`, or explicit unknown-provenance state.
- Product listing selects price/currency only. Product creation hard-codes EGP/2. Order creation reads the product row, calculates total, then its stock compare-and-swap predicate matches price/currency/canonical identity but not exponent/release. The order insert and both idempotent replay readbacks omit the precision tuple.
- Fulfilment allocation, Association reward, commission reserve, Budget Surplus, and TAHAWY companion inserts inherit currency but not the immutable currency-definition release. A complete change must pin the product tuple before stock CAS and copy it atomically through the order and every descendant; idempotency equality/readback must include it.
- The reporting FX endpoint loads a fulfilled order and a rate snapshot, then independently resolves both currency exponents through runtime `getCurrencyMinorDigits`. The FX writer repeats this runtime resolution and rejects a caller exponent that differs from current runtime metadata. The persisted conversion includes source/target exponents, but not independently pinned source/target currency-definition release IDs.
- FX idempotency currently compares currencies, exponents, rate snapshot, amounts, and rounding/rule version. It must additionally compare both definition release IDs; rate-source version and currency-definition release remain separate facts.

### Referral settlement and reversal boundary

- Referral settlement attribution snapshot currently serializes currency and validates minor-unit component conservation, but it has no source minor exponent or currency-definition release. Settlement header and descendant inserts likewise persist currency without the full precision tuple.
- The referral settlement writer's retry/readback path compares immutable settlement snapshots and child rows. A versioned snapshot contract must include the precision tuple and make replay reject a mismatch, without rewriting historical snapshot JSON.
- `partial-ledger-reversal.ts` already validates `currency`, `sourceMinorDigits`, `currencyDefinitionVersion`, and exact amount scale using canonical decimal strings and BigInt. This is an important local validation pattern, but it is currently a pure validation/planning helper, not proof that persisted source ledgers carry these fields or that a reversal writer/schema is implemented.
- Do not treat the reversal helper's `currencyDefinitionVersion` field as equivalent to a completed global currency registry. It is not yet wired into product/order/commission/referral/TAHAWY/FX persistence.
- TAHAWY aggregation grouping currently uses `source_currency:source_minor_digits`; two different immutable definition releases with the same code and exponent therefore collapse into one context. The API reads/writes `source_currency` and `source_minor_digits` only. Add release identity to grouping, idempotency, claim/reversal evidence, and replay equality in one coordinated design.

### Presentation and aggregation consumers

- Public catalogue `money()`, merchant dashboard `money()`, and owner `formatMinor()` derive display precision from fixed two digits or runtime Intl. None accepts an explicit historical release tuple. Unknown legacy provenance must display as unverified and must not be silently formatted using today's runtime metadata.
- Merchant fulfilled-sales dashboard aggregation still returns one scalar across currencies; split by at least currency + exponent + definition release before formatting.
- Owner Budget Surplus SQL summary groups only by currency and bucket; it must group by the full precision tuple. Exact aggregation/overflow behavior needs an explicit bounded or BigInt-safe design, not an assumption that per-row safe-integer checks protect SQL SUM.

### Required tests added to the gap matrix

1. Product creation refuses unapproved/unknown currency release; no hard-coded EGP/2 precision authority.
2. Order stock-CAS and idempotent replay compare the full product precision tuple; old order snapshots remain immutable after product changes.
3. Fulfilment and every commission/Association/reserve/Surplus/TAHAWY descendant inherit exactly the order's tuple.
4. Referral settlement snapshot v2 carries the full tuple; legacy snapshot replay remains version-aware and does not infer missing values.
5. FX source and target release IDs are independent, included in idempotency identity and verified on insert/replay/readback.
6. TAHAWY aggregation separates same currency+exponent across different release IDs and rejects cross-release claim/reversal.
7. Partial reversal persistence/writer tests prove the helper's precision/version checks are backed by immutable database facts.
8. Catalogue, merchant, and owner formatters accept explicit saved exponent/release and show unknown legacy provenance as unverified.
9. Multi-currency merchant dashboard and owner Budget Surplus aggregate tests prove unlike units are never summed.

Static source review only. No tests were executed. No runtime code, schema, migration, fixture, registry release, currency activation, historical backfill, FX settlement, TAHAWY claim/reversal, payout, reserve release, deployment, or money movement changed.


## 2026-11-04 — Normalized source-to-descendant precision tuple matrix

This matrix is the required contract for the next coordinated implementation; it is a design/review artifact, not evidence that these columns or guards exist today.

| Stage | Canonical parent/source | Required immutable tuple | Required equality / readback rule | Current disposition |
|---|---|---|---|---|
| Currency definition | Approved internal registry release | `currency_code + minor_digits + definition_release_id` plus source artifact/provenance | Release immutable; code/digits must match a reviewed row; activation is owner-gated | No registry DDL, seed, or release authorized |
| Product | Registry-resolved definition at product write time | Product currency + exponent + release ID | Product price interpreted only under its saved tuple; edits affect new orders only | Current writer hard-codes EGP/2 and omits tuple |
| Order | Product snapshot at order creation | Copy product tuple with unit price, total, and commission basis | Stock CAS, insert, idempotent retry, and readback compare the full tuple; later product edits cannot rewrite it | Current order writer/readback omits tuple |
| Fulfilment / allocation | Immutable order snapshot | Exact order tuple | Fulfilment retry and allocation creation require exact parent equality | Current allocation lacks tuple |
| Commission descendants | Allocation/order source | Same tuple on each amount-bearing child | Project/referral/transaction-referral components conserve under one source tuple; rate and split versions remain separate | Current descendants lack complete tuple |
| Association / reserve / surplus | Eligible allocation or commission component | Same tuple plus independent ledger/component identity | Parent-child equality; group and sum only by full tuple; bounded/exact aggregation | Current schemas/read models are incomplete |
| Referral settlement | Immutable settlement source snapshot | Tuple per source amount; versioned snapshot format | Settlement retry/readback rejects mismatch; legacy snapshot JSON is not rewritten or inferred | Current attribution validates currency, not full tuple |
| TAHAWY source / claim / reversal | Exact source ledger row | Source currency + source digits + source definition release + exact source amount | Grouping, claim uniqueness, replay, and reversal compare release ID as well as code/digits; retain decimal-free text/BigInt and remainders | Current aggregation groups code+digits only |
| FX reporting / comparison | Fulfilled source order + rate snapshot | Independent source tuple and target tuple, plus rate snapshot/rule version | Idempotency and readback compare both release IDs; settlement remains blocked | Current writer derives digits from runtime Intl |
| Read models / exports / UI | Persisted source/ledger row | Return saved tuple and provenance state | Never infer historical precision from Intl/ICU; unknown legacy values display as unverified; never sum unlike units | Current formatters and some aggregates are unsafe |
| Partial reversal | Persisted original ledger facts | Original tuple + exact amount scale + reversal identity | Validator, persisted writer, transaction guard, retry, and readback must agree; helper alone is insufficient | Pure validation foundation only; persistence writer absent |

### Cross-cutting invariants and closure tests

- Each amount-bearing child must either carry the complete tuple or reference an immutable parent whose tuple is enforced by the database; application-only convention is insufficient.
- Currency code, exponent, definition release, FX rate version, commission-rate version, commission-split version, and rounding-rule version are distinct dimensions. Never overload one version field for another.
- A missing legacy tuple is an explicit unknown state. It remains readable with a warning but cannot enter precision-dependent conversion, FX, TAHAWY claim, settlement, or reversal paths unless independently evidenced and corrected through a separately audited process.
- Required regression fixtures: approved EGP/2 release; unknown legacy tuple; child tuple mismatch; same code + same exponent + different release; product edited after order creation; retry after runtime metadata drift; FX with different source/target releases; multi-currency aggregate isolation and overflow; settlement snapshot v1/v2 compatibility; partial reversal persistence and concurrency.
- Required execution gates: deterministic SQL table/column/trigger extraction; clean and populated migration application; SQLite and Worker/D1 parity; unit/type/lint suites; exact-head CI. No gate is satisfied merely by this matrix.

Status: design-only normalization. No application code, schema, migration, fixture, registry artifact, activation, backfill, financial behavior, payout, deployment, or money movement changed.


## 2026-11-04 — Deterministic SQL object extraction, batch 1 (migrations 0001–0030)

Scope: fetched and inspected the first 30 lexically ordered SQL migration files from the exact PR head. This is a bounded first batch, not the complete 155-file migration inventory. Extraction is based on the migration source text; table definitions, explicit trigger declarations, and visible REFERENCES/ALTER TABLE clauses were recorded where matched. Complex SQL expressions and indirect dependencies still require manual/structured parser review.

### Confirmed monetary table anchors in this batch

| Migration | Table | Confirmed monetary/provenance fields or relation | Finding |
|---|---|---|---|
| 0002 | products | `price_minor`, `currency` | Root product stores amount and currency; no exponent or immutable definition release in this initial schema. |
| 0002 | orders | `unit_price_minor`, `total_minor`, `currency` | Order root stores integer amounts/currency; no precision-definition tuple in this initial schema. |
| 0005 | commission_allocations | `currency`, `gross_minor`, `commission_minor`, `project_share_minor`, `referral_share_minor`, `association_pool_minor`, `rule_version` | Allocation conservation and commission rule version are present; rule version is not currency definition provenance. |
| 0005 | association_pool_rewards | `allocation_id REFERENCES commission_allocations(id)`, `amount_minor`, `currency` | Explicit allocation parent link; child amount/currency does not itself carry the full precision tuple. |
| 0005 | commission_reserves | `allocation_id REFERENCES commission_allocations(id)`, `amount_minor` | Explicit allocation parent link; reserve precision provenance remains dependent on parent/child design. |
| 0018 | exchange_rate_snapshots | `source_currency`, `target_currency`, `rate_scaled`, `rate_scale`, `rate_source` | Rate snapshot identity/source/rate scale are persisted; neither is a currency-definition release. |
| 0018 | currency_conversions | `rate_snapshot_id REFERENCES exchange_rate_snapshots(id)`, source/target amount, currency, `source_minor_digits`, `target_minor_digits` | Conversion stores both exponents and rate snapshot FK, but not independent immutable source/target currency-definition release IDs. |
| 0019 | gold_reference_price_snapshots | `currency`, `minor_digits`, `price_minor_per_gram_scaled`, `price_scale`, `rate_source` | Gold source snapshot stores digits but no currency-definition release identity. |
| 0019 | gold_reference_conversions | source/target gold snapshot FKs and source/target amount/currency | Snapshot provenance exists for gold prices; currency-definition release remains separate and absent in this initial schema. |

### Trigger and integrity evidence

- The batch contains 32 explicit trigger declarations from migrations 0016–0030.
- Relevant guards include commission reserve bucket caps (0016), rounding-reserve allocation requirements (0017), immutable exchange-rate and currency-conversion snapshots plus snapshot matching (0018), immutable gold snapshots/conversions and source/target snapshot matching (0019–0020), timestamp/identity integrity (0021), conversion duplicate identity and snapshot/rate matching (0022), supported conversion rule versions (0023–0024), same-currency identity (0025), effective-instant matching (0026), gold timestamp precision (0027), order commission-basis validation and allocation-to-order financial-basis matching/immutability (0028), reserve reversal guard (0029), and order attribution immutability (0030).
- Explicit FK/ALTER evidence in this batch includes conversion → exchange-rate snapshot, gold conversion → source and target gold snapshots, and the order commission-basis column addition in 0028.
- These controls are important existing protections. The precision registry change must add currency-definition tuple matching without weakening snapshot immutability, rate identity, financial-basis immutability, conservation, reserve caps, or reversal guards.

### Limitations and next batch

- This batch covers only migrations 0001–0030 (30/155 files). Do not present its object/trigger counts as repository-wide totals.
- The extraction is not a full SQL AST, does not prove absence of objects missed by the bounded patterns, and does not validate trigger execution semantics or populated database behavior.
- Continue with migrations 0031–0060, then later batches, preserving lexical order and duplicate historical prefixes. After extraction, reconcile each discovered table/trigger/FK against all writers, readers, retries, and read models; then run clean and populated migration tests only when an authorized execution environment is available.

No migration was changed or executed. No tests were run. No runtime/schema/fixture/financial behavior changed.


## SQL migration inventory — batch 2 (0031–0061; 30 files present)

Baseline: exact PR #72 head `6d7f36e97978f861f468134debaad46d8642f559`. The recursive tree contains 155 SQL migration files overall. This bounded batch covers the actual files from 0031 through 0061; historical prefix 0054 is absent from the tree and was not inferred or fabricated.

### Financial ledger immutability and conservation

- 0031 makes Association reward financial facts immutable and prevents deletion; status transitions remain separate.
- 0032 caps Association rewards plus Association reserves together against the allocation's finite `association_pool_minor`.
- 0033–0037 protect reserve allocation/bucket identity, allocation financial facts and ledger deletion, reserve IDs, and Association reward IDs.
- 0038–0040 protect terminal cancelled/reversed states for Association rewards and reversed reserves.
- 0041 enforces reserve reason-to-bucket consistency; 0042 requires Association reward allocation/order/currency identity to match.
- 0043 enforces the historical database-level 50/40/10 allocation split with deterministic remainder priority. This is a historical rule guard, not evidence that a later proposed commission policy has been activated.
- 0044–0046 block terminal-state creation and unreviewed cancellation/reversal transitions for commission allocations and Association rewards.
- 0047–0048 require positive reserve and Association reward amounts; 0049 adds a database-level Association eligibility guard.
- 0057 preserves the Association pool cap on reserve updates. 0058–0059 close legacy payout-status transition/reopening paths.

### Currency, payout, settlement, and numeric-boundary controls

- 0050 validates only three-uppercase-letter currency-code shape on products, orders, and commission allocations. Its SQL comment explicitly leaves supported currencies and precision to a runtime registry; it does not establish ISO validity, exponent, or immutable definition release identity.
- 0051 and 0053 fail closed on reserve/reward release and allocation/reward payable/paid transitions until reviewed payout controls exist. 0058 extends the payout guard to legacy payable rows; 0059 prevents reopening legacy payable/paid states.
- 0052 blocks direct insertion of settlement-purpose currency conversions until reviewed settlement controls exist.
- 0055 bounds product/order/commission/reward/reserve minor amounts to JavaScript's maximum safe integer. This is an application-representation guard, not arbitrary-precision money support; it does not solve cross-currency exponent semantics and should be reviewed before any BigInt migration design.
- 0056 similarly bounds stock and order quantity to safe integers; these are inventory rather than currency precision fields.
- 0060 adds nullable `orders.idempotency_key` and a partial unique index for non-NULL keys. It does not itself prove request-payload equivalence or replay behavior; those require writer-level checks/tests.
- 0061 requires the commission basis to match the merchant sale total, retaining the zero sentinel for the existing after-insert default. This is a sale-basis invariant, not currency-definition provenance.

### Trigger and schema evidence in this batch

- The inspected files contain 56 explicit trigger declarations across 0031–0059 and 0061. Migration 0060 adds a column and partial unique index but no trigger. The count is limited to this batch and is not a repository-wide total.
- Explicit schema alteration in this batch: 0060 adds `orders.idempotency_key`; its partial unique index applies only when the key is non-NULL. No currency precision/release columns are added in this batch.
- The batch strengthens append-only financial facts, allocation conservation, exact Association attribution/eligibility, and fail-closed payout/settlement controls. These must not be weakened by later precision or reversal work.
- No new complete `(currency_code, minor_digits, definition_release_id)` tuple is introduced for product/order/commission descendants. Currency-code shape validation and safe-integer bounds are not substitutes for the immutable precision lineage contract.

### Extraction limits and next ordered step

- This is bounded source-text inspection of the actual migration files, not a complete SQL AST or database execution. Trigger interactions, trigger ordering, indirect foreign-key effects, and populated-database compatibility still require structured review and clean/populated migration tests.
- Continue with the next actual migration files after 0061, preserving exact filenames and duplicate historical prefixes. Do not assume numeric prefixes are contiguous.
- No migration was changed or executed; no tests were run; no runtime/schema/fixture/financial behavior changed in this inventory step.


## SQL migration inventory — batch 3 (0062–0076; 15 files)

Baseline: exact PR #72 head `38fdb2f91848a107d30f1e79eee0892e6738fb7a`. This batch was fetched from the recursive tree by exact path; the overall tree still contains 155 SQL migrations.

### Commercial snapshots and fixed commission/referral ledgers

- 0062 freezes the order commercial snapshot (product, merchant, quantity, unit price, total, currency, commission basis, canonical product, referral code), with a narrowly permitted legacy commission-basis initialization. It does not add a currency precision-definition tuple.
- 0063 creates an append-only `budget_surplus_entries` ledger with allocation FK, amount/currency, reason/bucket constraints, idempotency, allocation-currency matching, and referral/Association pool caps. It extends existing pool-cap triggers so Budget Surplus entries count against finite component pools. The schema does not by itself prove owner-only read access; access-control/read-model review remains necessary.
- 0064 adds fixed commission v2 component fields and TAHAWY snapshots to `commission_allocations`, preserving the v1 historical allocation facts. It creates separate `referral_tree_rewards` and `transaction_referral_rewards` ledgers with allocation/order/beneficiary evidence, immutable financial facts, no-delete guards, and allocation-currency matching.
- 0065 replaces the legacy split guard with a version-aware rule: v1 50/40/10 remains supported for historical facts, while v2 50/20/20/10 is validated using deterministic largest-remainder allocation. This is a database rule version, not a currency-definition version.
- 0066 creates referral-code and registration ancestry structures, with immutable ancestry evidence and explicit fail-closed payout guards for both referral reward ledgers. The migration states that ancestry must come from authenticated server-side code validation, not an order's arbitrary referral code.
- 0067 caps the two referral reward ledgers independently against their respective v2 component shares and prevents self-beneficiary/identical-merchant referral records.

### TAHAWY and aggregation books

- 0068 creates `commission_component_accruals` with TAHAWY amounts stored as digit-validated decimal TEXT, immutable accrual facts, source allocation snapshot matching, and a separate `budget_surplus_tahawy_entries` ledger. This avoids SQLite signed-64-bit integer limits for the stored TAHAWY values; exact application arithmetic and aggregation behavior still require writer-level proof.
- 0069 creates `association_reward_tahawy` with immutable entitlement/eligibility evidence and payout fail-closed triggers. 0076 later binds each reward to a fulfilled order and its v2 Association pool, using decimal-string length/lexical comparison to avoid integer overflow. The migration explicitly says this is an individual-reward ceiling, not aggregate equal-split reconciliation.
- 0070 adds `orders.customer_user_id` with a user FK, index, customer-role/distinct-merchant guard, and immutable customer identity.
- 0071 adds exact TAHAWY decimal TEXT to referral-tree rewards and makes it immutable.
- 0072 creates the append-only `tahawy_aggregation_book_entries` claim/reversal book. It stores source currency and `source_minor_digits`, source amount, route choice, policy version, optional FX snapshot metadata, idempotency, and a compensating-entry FK. A unique partial index permits only one claim per source entitlement and one reversal per original claim. Reversal must exactly match the original claim's account, route, source identity, TAHAWY amount, source amount/currency/digits, FX evidence, and policy version.
- 0074 verifies the FX snapshot's source currency, rate source, and effective timestamp. It does not independently bind the target currency or an immutable currency-definition release.
- 0075 verifies that a claim references an existing beneficiary-owned Association/referral entitlement with matching TAHAWY amount and source currency; referral source amount, when supplied, must match the minor amount.
- 0073 canonicalizes conversion reference identity by rejecting surrounding whitespace.

### Precision-lineage gaps and trigger/schema evidence

- The inspected files contain 56 explicit trigger declarations across 0062–0076. This is a bounded batch count, not a repository-wide total.
- Explicit ALTER TABLE additions include commission v2 referral subcomponents and TAHAWY snapshot columns (0064), customer account link (0070), and referral-tree TAHAWY amount (0071). New tables include Budget Surplus, referral ledgers/ancestry, TAHAWY component accruals, Association TAHAWY rewards, and TAHAWY aggregation book.
- The aggregation book persists a minor-digit snapshot but still lacks a currency-definition release ID. Commission/referral/Association/TAHAWY descendants in this batch match currency codes to parents, but do not propagate the complete immutable `(currency_code, minor_digits, definition_release_id)` tuple.
- FX snapshot validation in 0074 covers source currency and selected metadata, not full source/target currency-definition provenance. The existing FX snapshot lineage requirements remain in force.
- The exact decimal TEXT pattern is relevant to TAHAWY; it must not be confused with proof that all ordinary money paths, SQLite aggregates, API serializers, or UI formatters are arbitrary-precision safe.
- Existing payout gates remain fail-closed in these migrations. Creating entitlement rows does not authorize payable/paid transitions, live-currency settlement, SWENETR issuance, or money movement.

### Limits and next step

- This remains bounded source-text review, not complete AST/dependency analysis, migration execution, or populated-database verification. It does not prove current runtime writers satisfy the new schema contracts.
- Continue with the next actual migration files after 0076, then reconcile each schema object against every writer, retry path, trigger interaction, read model, and test fixture.
- No migration was changed or executed; no tests were run; no runtime/schema/fixture/financial behavior changed in this inventory step.


## SQL migration inventory — batch 4 (0077–0091; 15 files)

Baseline: exact PR #72 head `56fb107ee209840ecbd4e77f032634e812f18567`. All 15 actual files in this prefix range were fetched from the recursive tree.

### TAHAWY claim/reversal integrity and exact Association aggregation

- 0077 blocks TAHAWY aggregation claims whose source entitlement is already cancelled or reversed.
- 0078 adds an arbitrary-precision aggregate cap for Association TAHAWY rewards. It deliberately avoids SQLite INTEGER/REAL SUM and implements decimal-string addition in a recursive CTE, then compares canonical decimal strings. The guard protects the aggregate held ledger against exceeding the allocation's Association TAHAWY pool; SQL execution/performance and edge-case correctness still require dedicated tests.
- 0079 requires an immutable compensating TAHAWY aggregation reversal before a claimed referral/Association source entitlement can transition to cancelled/reversed.
- 0080 makes terminal referral and Association TAHAWY source statuses immutable.
- 0091 keeps TAHAWY component accruals audit-only by blocking eligible/payable/paid status creation and transitions until reviewed settlement/reconciliation exists.

### Exact integer and ledger-history guards

- 0081–0085 add positive/exact-safe-integer insert guards to Budget Surplus, commission reserves, commission allocations (including v2 referral components), referral reward ledgers, and legacy Association minor-unit rewards.
- These guards explicitly target SQLite REAL coercion and JavaScript safe-integer limits. They reinforce that the current minor-unit money path is still bounded to safe JavaScript integers; they do not provide arbitrary-precision handling for ordinary currency amounts.
- 0086 protects terminal transaction-referral reward and reversed TAHAWY component-accrual statuses.
- 0087–0088 make reversed and rejected referral ancestry edges terminal.
- 0089 adds an explicit immutable guard for `referral_tree_share_minor` and `transaction_referral_share_minor`, because earlier allocation immutability guards did not cover these columns added later. This is evidence that each later-added financial field needs an explicit immutability audit.
- 0090 applies the exact-safe-integer reserve bound to updates as well as inserts.

### Trigger and precision-lineage evidence

- The inspected files contain 19 explicit trigger declarations across 0077–0091. This is a bounded batch count only.
- These migrations add no currency minor-digit or immutable currency-definition release fields. TAHAWY's decimal-text arithmetic and source claim/reversal evidence are separate from the missing currency-definition provenance.
- The exact aggregate Association guard uses decimal-string operations, but does not establish that every TAHAWY aggregate/read model/API serializer uses the same exact arithmetic. Runtime writer/readback and test coverage remain required.
- Existing fail-closed payout/settlement controls remain in force. The presence of exact ledgers or compensating-reversal guards is not authorization to pay, convert, mint, or move money.

### Limits and next step

- This is bounded source-text inspection, not complete SQL AST analysis, migration execution, or populated-database verification. The recursive CTE must be exercised against zero, carry, differing-length, maximum-size, duplicate/replay, and aggregate-boundary cases before reliance.
- Continue with the next actual migration files after 0091; preserve exact historical names and verify each added financial field against immutable guards, writers, read models, and fixtures.
- No migration was changed or executed; no tests were run; no runtime/schema/fixture/financial behavior changed in this inventory step.


## SQL migration inventory — batch 5 (0092–0106; 15 files)

Baseline: exact PR #72 head `11f4def225cdfbf31841c23d5d375096ac9ecffa`; all 15 files in this range were read from the repository tree.

### Idempotency, source status, and referral conservation

- 0092 rejects blank TAHAWY component-accrual and TAHAWY Budget Surplus idempotency keys. 0094 expands this to ASCII whitespace (tabs/newlines and related whitespace), correcting SQLite's default `trim()` behavior.
- 0093 explicitly keeps TAHAWY Association settlement fail-closed for eligible/payable/paid states.
- 0095 requires positive minor-unit referral rewards on insert and update.
- 0096 prevents cycles in referral ancestry, counting held edges as potential ancestry and excluding rejected/reversed edges.
- 0097 requires referral-tree and transaction-referral reward rows to match both allocation order and currency.
- 0098 corrects the order commercial snapshot exception so the legacy commission-basis initialization is allowed only before an allocation exists.
- 0099 adds update-side component caps and exact-safe-integer checks for referral reward amounts; 0100 adds update-side allocation/order/currency matching.
- 0101 adds update-side Association reward pool conservation and exact-safe-integer checks; 0102 amends that cap to include already-recorded Association Budget Surplus.
- 0103 adds aggregate referral-share conservation across referral-tree rewards, transaction-referral rewards, referral reserves, and referral Budget Surplus, on insert and update paths. This closes the gap where separate component caps and aggregate reserves could each pass while collectively exceeding the single aggregate referral share.
- 0104 amends the Budget Surplus referral insert guard to include both referral reward ledgers and reserves, closing the reverse-write path into the same shared pool.
- 0105 replaces collision-prone prefix-derived referral codes for new users with high-entropy random codes and repairs users missed by the legacy collision-prone backfill.

### Owner policy audit schema

- 0106 creates `owner_policy_settings` and append-only `owner_policy_audit_events` for the project-share exception. The initial setting is explicitly disabled. A setting update requires a matching audit event inserted first in the same transaction; audit events cannot be updated or deleted.
- This migration is schema-only: it does not add an endpoint or enable a financial action. It is not evidence that the exception is currently active.

### Trigger and precision-lineage evidence

- The inspected files contain 34 explicit trigger declarations across 0092–0106. This is a bounded batch count only.
- These migrations strengthen idempotency, referral ancestry, order snapshot immutability, insert/update conservation, and owner-policy audit integrity. No currency minor-digit + immutable definition-release tuple is added to product/order/commission/referral/Association/Surplus descendants.
- The aggregate referral-share guards use SQLite integer SUM over minor-unit amounts. Existing safe-integer guards constrain individual stored values, but aggregate overflow/precision and exact execution semantics still require populated-database tests and query-plan review; do not infer BigInt-safe aggregate behavior from per-row checks.
- The order snapshot guard protects the current commercial values including currency, but still lacks the currency exponent and definition-release identity required by the precision lineage contract.

### Limits and next step

- This remains bounded source-text inspection, not a complete SQL AST, migration execution, or populated-database verification. Trigger ordering and the complete cross-table write matrix remain to be reconciled.
- Continue with the next actual migration files after 0106. Preserve historical migration filenames; do not assume numeric prefix continuity.
- No migration was changed or executed; no tests were run; no runtime/schema/fixture/financial behavior changed in this inventory step.


## SQL migration inventory — batch 6 (0107–0121; 20 actual files)

Baseline: exact PR #72 head `fdb147a06b272751b48276e8e6568cccc6dedd97`. The actual tree has 20 files in this numeric range because historical prefixes 0116, 0117, 0118, and 0119 each contain multiple distinct migrations. All actual paths were inspected; no prefix was treated as a unique file number.

### Owner policy audit and stockout route evidence

- 0107 requires an owner-policy audit event to match the setting's current enabled state and version before the audit event can be inserted, complementing the audit-before-setting-update guard from 0106.
- 0108 creates an append-only stockout route record with max three attempts, idempotency, product/merchant/canonical-identity snapshots, zero origin stock, receiving stock, and route-status transition constraints. Its insert guard checks active matching products and zero origin stock.
- 0109 enforces sequential non-repeating receiving merchants; 0110 verifies the persisted canonical identity row; 0111 derives the three fulfilled-sale threshold and manufacturing year from persisted product/order/canonical identity evidence rather than trusting caller-supplied snapshots.
- 0112 permits hiding the original listing only after notification on attempt three; 0113 requires notification of the previous attempt before another reroute.
- 0114 adds durable route-linked notifications. 0115 pauses/hides the original zero-stock listing after the third route is marked hidden. 0116 (stockout recipient guard) requires the receiving account to have merchant role.
- 0117 (stockout notification status guard) requires durable route-linked notifications for both original and receiving merchants before a route can be marked notified. 0118/0119 notification migrations narrow append-only identity/deletion guards to stockout notifications, preserving unrelated notification types' lifecycle.
- 0120 adds append-only route-to-pending-order intent and fulfilled-order/allocation evidence tables. The insert guards bind route, merchant, product, canonical identity, pending/fulfilled order, and commission allocation. These are attribution/evidence records, not permission to release referral payouts.

### TAHAWY source reservation and Association remainder accounting

- 0116 (TAHAWY reservation migration) requires a held source entitlement for aggregation claims and prevents the same claimed source from progressing through the legacy eligible/payable/paid reward workflow. This is a route-choice lock, not a payout or conversion.
- 0117 (fulfilled-order claim guard) requires the aggregation source order to be fulfilled.
- 0118 (Association floor/remainder migration) extends the exact arbitrary-precision decimal-string aggregate cap to include both Association TAHAWY rewards and Association TAHAWY Budget Surplus entries. It installs matching pool guards on both write paths so awards plus remainder cannot exceed the immutable Association component pool.
- 0119 (source-amount migration) requires new aggregation claims to preserve the exact source minor-unit amount and currency. For Association TAHAWY rewards it cross-checks the corresponding legacy `association_pool_rewards` amount; for referral tree rewards it checks the reward's minor amount.
- 0121 rebuilds `budget_surplus_entries` to allow the `referral_minor_unit_remainder` reason and multiple reasons per allocation/bucket. It copies existing rows, swaps the table, then recreates dependent triggers because SQLite validates trigger references during the rebuild. The recreated guards include Association and aggregate referral conservation across reward ledgers, reserves, and Budget Surplus.

### Trigger/schema evidence and precision gaps

- The inspected files contain 49 explicit trigger declarations across these 20 actual files. This count includes the trigger recreation declarations in 0121, not the DROP statements; it is a bounded batch count only.
- 0120 adds two evidence tables with order/allocation FKs and immutable/no-delete controls. 0114 adds notification storage. 0121 rebuilds the existing Budget Surplus table while preserving rows and expands its reason/uniqueness contract.
- None of these migrations adds a complete immutable currency precision tuple to product, order, allocation, route intent, route fulfillment evidence, or TAHAWY aggregation source snapshots. TAHAWY aggregation has source currency and minor digits, but still no currency-definition release ID.
- The route/fulfilled-evidence joins bind order and allocation identity, but the inspected guard does not compare a currency exponent/release tuple. Route financial attribution therefore remains a precision-lineage descendant requiring the planned parent-child contract.
- 0121 contains a substantial trigger teardown/recreation set around a table rebuild. This is a high-risk migration interaction point and must be exercised on both clean and populated databases, including preservation of every existing Budget Surplus row and trigger behavior after the swap.

### Limits and next step

- This remains bounded source-text review, not SQL AST validation, migration execution, or populated-database verification. The table rebuild, duplicate historical prefixes, route state machine, and exact TAHAWY remainder paths require database-level tests.
- Continue with the next actual migration files after 0121. Preserve exact paths and reconcile all recreated trigger bodies against their prior versions and current table definitions.
- No migration was changed or executed; no tests were run; no runtime/schema/fixture/financial behavior changed in this inventory step.


## SQL migration inventory — batch 7 (0122–0136; 16 actual files)

Baseline: exact PR #72 head `0ad2d5b23f4fd204a385e16d1b46d274ef7382ff`. The tree contains 16 actual files in this range. Historical prefixes 0122 and 0123 each have two distinct migrations; prefix 0133 is absent. Exact filenames are retained.

### Association eligibility and stockout route evidence corrections

- 0122 (Association three-sale gate) requires three fulfilled sales of the exact verified canonical product for both legacy minor-unit and TAHAWY Association rewards. The gate is conditional on otherwise valid allocation/order/currency/product/membership context so malformed writes can still be rejected by their specific integrity guards.
- 0123 (stockout real-sales guard) replaces reliance on caller-supplied fulfilled-sales count with persisted fulfilled orders by the original merchant for the exact canonical product identity, and caps the supplied count to the persisted count.
- 0124 separates manufacturing-year validation from sale counting and validates the year against the verified canonical identity. 0125–0128 protect stockout notification audit evidence against deletion, mutation, and reclassification into/out of the stockout audit category.
- 0129 freezes an order's idempotency key after a stockout route intent references that order.

### Referral reserve reclassification and settlement contract

- 0122 (referral reserve reclassification ledger) adds `commission_referral_settlements` and append-only `commission_reserve_reclassifications`. It requires a fulfilled v2 allocation, a full held referral reserve, matching currency, nonblank attribution snapshot/idempotency, and valid per-component destinations. Reclassification rows are capped by both the reserve amount and each fixed referral component.
- Its commit guard requires tree and transaction reclassification totals to equal their exact component shares, total reclassification to equal the held reserve, every destination row to exist and match its held amount/order/currency, and no unmatched referral reward or referral Budget Surplus row. Header/reclassification facts are immutable and append-only.
- 0123 (net pool conservation) creates `commission_referral_reserve_balances` to distinguish gross held reserve, consumed reclassification, and still-pending destination amount. New reward/Surplus writes against a full v2 reserve require an exact preparing reclassification. Aggregate insert/update guards subtract pending reclassification placeholders and add materialized destinations so the same held amount is not double-counted.
- 0130 extends exact reclassification requirements to referral reward updates, not just inserts. 0131 protects v2 reward allocation/order/currency identity while the reserve is held; 0132 strengthens that immutability for all v2 referral rewards even after settlement, preventing reserve status changes from disabling attribution protection.
- 0134 requires a canonical 19-character SQLite commit timestamp. 0135 requires canonical idempotency keys with ASCII whitespace removed/rejected. 0136 validates the attribution snapshot as versioned JSON with source allocation/order/reserve/currency identity, ancestry arrays, transaction-referral arrays, equal array lengths, nonblank canonical string members, and uniqueness of identity arrays.

### Trigger/schema evidence and precision gap

- The inspected files contain 33 explicit trigger declarations across these 16 actual files. This is a bounded batch count only; 0123 also creates a view.
- This batch introduces an important design contract for partial referral reserve reclassification, but the migration comments explicitly say it adds no runtime writer and does not enable payout. The schema/guards are not proof of end-to-end settlement implementation, idempotent transaction behavior, or tested execution.
- The attribution snapshot validates the currency code but does not contain minor digits or an immutable currency-definition release ID. The settlement header and reclassification rows also store currency code only. Thus the referral settlement contract is still missing the full immutable precision tuple and must be coordinated with the currency precision migration design before any execution/activation.
- The net-pool view and conservation triggers use SQLite integer SUM arithmetic for minor-unit values. Individual safe-integer bounds do not prove that aggregate sums cannot overflow; populated database and aggregate-boundary tests remain mandatory.
- Stockout fulfilled evidence and referral settlement attribution remain separate domains. Do not infer that the existence of route evidence automatically authorizes reward settlement or that the current referral attribution snapshot contains every route/role field required by the approved horizontal/vertical referral model without writer/read-model reconciliation.

### Limits and next step

- This is bounded source-text inspection, not complete SQL AST/dependency analysis, migration execution, or populated-database verification. The settlement commit guard, destination matching, view accounting, timestamp/JSON checks, and stockout route transitions need clean/populated DB tests and transaction-level replay tests.
- Continue with the next actual migration files after 0136; preserve duplicate historical prefixes and gaps.
- No migration was changed or executed; no tests were run; no runtime/schema/fixture/financial behavior changed in this inventory step.


## SQL migration inventory — batch 8 (0137–0151; 14 actual files)

Baseline: exact PR #72 head `882f3dc29cc29b7a119c4b6afabee9c5c4a58c32`. The recursive tree contains 14 actual files in this range; prefix 0142 is absent. All 14 files were inspected, including targeted reads of large route/path migrations. This completes bounded source-text coverage of all 155 migration files in the current tree when combined with batches 1–7.

### Referral settlement snapshot and ancestry evidence

- 0137 upgrades the immutable settlement attribution JSON contract to schema version 2 and binds horizontal transaction-referral route participants to persisted stockout fulfillment evidence, order snapshots, exact route/hop/order/allocation IDs, merchant roles, and attempt sequence. It also checks the exact route chain continuity for the current order.
- 0138 requires each referral-tree/transaction-referral beneficiary to exist in the verified settlement ancestry/route snapshot before a reward can be inserted under a held v2 reserve.
- 0139 strengthens the version-2 snapshot by validating customer ancestry edge/user/rule-version sequence against verified referral-tree edges and the order's customer account, in addition to the route evidence checks.
- 0140 makes v2 referral reward IDs immutable so append-only reserve reclassification destinations cannot be orphaned by changing reward primary keys.
- 0141 requires `beneficiaryMerchantIds` to be the exact distinct cohort of original and receiving merchants present in route participants. The existing `merchantIds` array remains a receiving-role compatibility summary.
- 0143 creates an actor/action audit ledger for settlement commit. It binds the actor event to the exact preparing settlement, allocation, order, idempotency key, and canonical commit timestamp; audit rows are immutable and append-only.
- 0144 adds seller/merchant registration ancestry, distinct from the ordering customer's ancestry. 0145 generalizes this to per-route-merchant ancestry, ensuring the snapshot contains the ancestry for every original/receiving merchant participating in the route chain, and ties it to verified edge records.

### Stockout route chains and exact order snapshots

- 0146 introduces immutable `stockout_route_chains` and sequential `stockout_route_hops` (maximum three), with source-to-previous-receiver continuity, verified canonical product/year, source stockout, available receiver stock, merchant identity, idempotency, and append-only evidence.
- It adds explicit compatibility links from legacy product-level routes to authenticated chain hops; it deliberately does not infer/backfill lineage for pre-migration route rows. It also creates immutable per-order route snapshots and ordered child hop rows, plus fulfilled-order/allocation evidence bound to the exact snapshot.
- Route hiding is revised to use chain hop sequence, while preserving the old attempt-based behavior for legacy rows without an explicit hop link.
- 0147 prevents products from participating in parallel chains or revisiting/forking across chains, using a unique root-product index and database guards.

### Referral path contributions and transaction-referral roles

- 0148 initially creates append-only `referral_tree_reward_path_contributions` with path-level lineage. This is the historical schema-introduction record; migration 0153 later establishes customer-referral exclusion, and the current runtime path is merchant-only. Current path rows are not additional payout destinations: the settlement commit guard requires their amounts to sum exactly to each aggregate merchant reward.
- The stored weight numerator is (2^{depth}), consistent with half-weight per lower level. The inspected SQL validates the stored depth/weight relationship and total amount conservation, but does not itself calculate the expected proportional minor-unit amount for every path from all path weights. Exact weighted apportionment therefore still needs writer-level implementation and dedicated deterministic tests.
- 0149 replaces the settlement snapshot guard to accept both legacy route evidence and v2 order-specific sequential-chain evidence without backfilling legacy routes.
- 0150 rebuilds `transaction_referral_rewards` to make the scalar `referred_to_merchant_id` nullable while preserving historical scalar values exactly. The documented target rule is the beneficiary's first direct outgoing receiver; a terminal receiver-only merchant has NULL. It also adds append-only `transaction_referral_reward_route_participants` records for every source/receiver role on every hop. These role rows explain one aggregate reward and are not additional monetary destinations; commit requires the exact complete role-evidence set and the target projection to match the immutable route snapshot.

### Commission rate versioning and critical defaults

- 0151 adds `commission_rate_basis_points` and `commission_rate_version` to allocations and validates that the commission amount matches the immutable gross-sale rate. It supports v1 100bp and v2 250bp, separate from the commission split version (50/40/10 vs 50/20/20/10).
- Critical observation: the new columns' SQL defaults remain 100bp and `commission-rate-v1-100bp`. The migration does not itself switch new allocations to 250bp; the runtime allocation writer must explicitly populate 250bp/v2 for the approved new policy. No writer change or runtime behavior is claimed here.
- The fee check multiplies `gross_minor * basis_points` before division. Although individual minor-unit values have safe-integer bounds, the intermediate product may exceed exact integer ranges; this formula requires overflow/boundary analysis and exact arithmetic tests before it is trusted across maximum values.

### Trigger/schema evidence and precision-lineage gap

- The inspected files contain 70 explicit trigger declarations across these 14 actual files. This is a bounded batch count only.
- New tables in this batch include route chains/hops/legacy links/order snapshots/order snapshot hops/fulfillment evidence, referral tree path contributions, settlement actor audit events, and transaction-referral route participant evidence. 0150 rebuilds the transaction-referral reward table to change target nullability without synthetic backfill.
- The version-2 settlement JSON contains currency code but still no minor digits or immutable currency-definition release ID. Referral settlement/reclassification, path contribution, route snapshot, and reward role records remain without the complete immutable `(currency_code, minor_digits, definition_release_id)` tuple.
- The stockout route and referral evidence model is substantially more complete at the SQL boundary, but these are schema guards only; they do not prove current application writers, retry behavior, path apportionment, or read models are aligned.

### Overall migration source inventory checkpoint

- Combined bounded reads now cover all 155 SQL migration files in the current tree: 0001–0030, 0031–0061, 0062–0076, 0077–0091, 0092–0106, 0107–0121, 0122–0136, and 0137–0151 (with documented gaps and duplicate historical prefixes).
- This is complete file coverage by source-text inspection, not a full SQL AST, dependency graph, schema replay, or clean/populated database migration test. All trigger bodies, table rebuilds, foreign-key dependencies, D1/SQLite behavior, and writer/read-model alignment still require structured validation and test execution.
- No migration was changed or executed; no tests were run; no runtime/schema/fixture/financial behavior changed in this inventory step.


## Runtime writer/read-model audit — current branch source review (2026-11-04)

Baseline: exact PR #72 head `546b8768783110a9d9d1fe280468d4f20335d7e8`. This is a static source review of the current TypeScript implementation and existing tests; no tests were executed in this pass.

### Commission rate and split: runtime writer correction

- `src/lib/commerce/commission-allocation.ts` calculates the current gross-sale fee at 250 basis points using BigInt numerator arithmetic and half-up rounding. It also calculates the 50/20/20/10 split with deterministic largest-remainder conservation.
- `src/lib/api/commerce.functions.ts` fulfillment writer calls `calculateCurrentCommissionFee`, `calculateFixedCommissionComponents`, and the exact TAHAWY calculator, then explicitly inserts `commission_rate_basis_points` and `commission_rate_version` from the fee result. Therefore, the current fulfillment path explicitly writes 250bp/v2; it does not rely on migration 0151's 100bp defaults.
- Correction to the migration-only observation above: 0151's SQL defaults remain 100bp/v1 for omitted/legacy inserts, but the inspected current application writer explicitly populates 250bp/v2. Migration defaults alone do not describe the current runtime writer.
- `tests/commission-basis-invariants.test.ts` contains legacy-default and explicit 250bp/v2 acceptance checks. `tests/commission-allocation.test.ts` and `tests/commission-fixed-split-v2.test.ts` cover deterministic split conservation. These are existing test sources, not evidence that tests passed in this session.
- The SQL rate guard multiplies a safe-integer gross amount by at most 250. Under the current `MAX_SAFE_INTEGER` gross bound, this product is below SQLite's signed 64-bit maximum; the earlier generic intermediate-overflow concern is therefore not established for this bounded schema. Keep explicit boundary tests as a requirement.

### Referral plan and settlement writer alignment

- `src/lib/commerce/referral-settlement-plan.ts` implements the separate 20% registration-tree and 20% transaction-referral pools. The registration-tree pool is merchant-only: `customerTreeShareMinor` is always zero and `customerTreeRewards` is always empty. The full tree component is split equally across active verified merchant ancestry paths; each root-to-leaf merchant chain uses geometric weights 1:2:4:8… with deterministic largest-remainder apportionment. If no eligible merchant ancestry exists, the unassigned tree pool goes to Budget Surplus.
- `src/lib/commerce/referral-distribution.ts` uses BigInt for weighted numerators and exact conservation. Transaction-referral beneficiaries are distinct verified original/receiving merchants and are split equally; indivisible minor-unit remainders are retained for Budget Surplus.
- `src/lib/commerce/referral-tree-path-contributions.ts` materializes independent merchant-only paths under one aggregate beneficiary reward (`pathKind: "merchant"`), validates depth/weight and snapshot membership, and checks path amount totals exactly equal the aggregate reward. The legacy schema-v2 customer ancestry slot must remain empty; the snapshot builder rejects customer registration ancestry. The SQL commit guard enforces path-to-aggregate equality.
- `src/lib/commerce/transaction-referral-target.ts` resolves the direct next merchant from the first outgoing hop and returns NULL for a receiver-only/terminal merchant. It separately emits source/receiver role evidence per exact hop; these rows are explanatory evidence, not extra monetary destinations.
- `src/lib/commerce/referral-settlement-writer.ts` builds the settlement from verified attribution, appends held reward/Surplus destinations and reclassification rows, writes actor audit evidence, commits in a D1 batch, and performs exact readback of header, destinations, path contributions, route roles, reserve balance, and totals. It accepts a server-authenticated merchant actor and does not perform payout or live-money movement.
- Existing tests explicitly assert zero customer-tree share/rewards, that customer ancestry cannot dilute the merchant-only pool, merchant-only multi-path contributions, transaction-referral merchant eligibility, and terminal executor exclusion. The full writer SQLite test still has a narrower set of end-to-end settlement scenarios (unattributed reserve, rollback on audit failure, lost acknowledgement/readback, actor authorization); complete multi-merchant-path plus multi-hop route settlement through the writer remains a separate coverage gap.

### Currency precision: confirmed live-code policy conflict

- Product creation in `src/lib/api/commerce.functions.ts` still hardcodes currency `EGP` and calls `majorToMinorUnits(data.price, 2)`. This is EGP-only creation, not an internal currency registry or a currency-definition release writer.
- Order creation copies the product currency and stores unit/total/commission-basis minor amounts, but does not persist `minor_digits` or an immutable currency-definition release ID. The order snapshot guard protects the existing commercial fields, but the snapshot remains incomplete for the required precision tuple.
- `src/lib/commerce/currency-minor-units.ts` resolves exponent from runtime ICU/Intl `supportedValuesOf('currency')` and `Intl.NumberFormat().resolvedOptions()`. `tests/currency-minor-units.test.ts` explicitly expects USD/JPY/KWD digits from runtime metadata.
- `src/lib/commerce/currency-conversion-writer.ts` and the conversion endpoint in `commerce.functions.ts` use that ICU/Intl helper for source/target precision, then persist the resulting digits on reporting/comparison conversion rows. The writer correctly excludes settlement and performs immutable FX snapshot/readback checks, but ICU/Intl remains the precision authority in this runtime path.
- This conflicts with the approved SIX/internal-registry architecture and the explicit legacy rule: runtime ICU/Intl must not infer missing historical currency precision. SIX is source evidence only; an immutable, owner-approved internal definition release must supply precision. Unknown legacy precision must remain visible with warning and block precision-dependent FX/TAHAWY/settlement until authoritative evidence or audited correction exists.
- The FX conversion record stores source/target minor digits but not independent source/target currency-definition release IDs. Commission allocation and its referral/Association/TAHAWY descendants store currency code but not the complete `(currency_code, minor_digits, definition_release_id)` tuple. The existing order commercial snapshot is immutable but lacks the tuple too.

### Test-source inventory and verification boundary

- Relevant test files exist for currency conversion arithmetic/idempotency/writer, runtime minor-unit metadata, commission split/rate invariants, referral attribution/plan/path contributions, reserve reclassification, transaction-referral roles/target, TAHAWY aggregation, and stockout routes.
- Some migration tests create an in-memory SQLite database and execute all migration files in sorted filename order, but that does not establish that the current CircleCI run passed or that D1/Worker production semantics are proven.
- No test command was run in this pass. The current PR head's CircleCI status is checked separately in the execution register. Static source review must not be reported as tested runtime behavior.

### Ordered remediation gates (design/review only; not implemented here)

1. Replace runtime ICU/Intl precision authority with the immutable internal currency-definition registry sourced from reviewed SIX artifacts; preserve release evidence and owner activation gates.
2. Add the precision tuple at product creation and immutable order snapshot time, then propagate and guard it through allocations, FX conversions, reserves, referral/Association/Surplus, TAHAWY source contexts, settlement/reclassification, and read models.
3. Define explicit legacy unknown-precision handling and audited correction/backfill; do not infer exponents from currency code, ICU, locale, or current registry state.
4. Reconcile the current 250bp writer and 50/20/20/10 split with migration defaults and historical 100bp/v1 rows; retain explicit version fields and immutable snapshots.
5. Run clean and populated SQLite/D1 migration suites, exact-arithmetic boundaries, transaction rollback/retry, and end-to-end multi-path/multi-hop settlement tests only in an authorized environment.

No source code, migration, fixture, or test was changed or executed in this static audit. No currency release, activation, backfill, payout, deployment, or money movement occurred.


## Currency read-model, UI formatter, and owner-ledger audit — 2026-11-05

Baseline: exact PR #72 head `b6067a4360b1a2a9542d6a619c041f29e9f70abb`. Static source review only; no tests were executed.

### Currency-bearing presentation surfaces found

- `src/routes/index.tsx` public catalog and order-confirmation modal call a local `money()` formatter. It uses `Intl.NumberFormat`, hardcodes `maximumFractionDigits: 2`, and divides integer minor units by 100. Current product creation is explicitly EGP-only, so this currently matches the supported product path; it is not a general multi-currency formatter and must not be reused as one when additional currencies are enabled.
- `src/routes/dashboard.tsx` merchant inventory, order list, and stockout receiver candidate selector use a local `money()` formatter with the same hardcoded two digits and division by 100. This is currently consistent with EGP-only product/order creation, but it would mis-scale or mis-display currencies with a different minor-unit exponent if those enter these read models. The formatter has no definition-release input and cannot represent legacy unknown precision.
- `src/routes/developer.tsx` owner-only Budget Surplus ledger uses `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits` to infer digits and divides by `10 ** digits`. It dynamically formats foreign currency buckets, but the precision comes from runtime ICU/Intl rather than an immutable currency-definition release. This is a confirmed read-side continuation of the runtime precision-authority gap.
- The developer page renders TAHAWY amounts as exact decimal strings, which is appropriate; it displays their currency code alongside them. It does not display a live-currency amount derived from TAHAWY.
- The inspected public statistics contain counts only, not financial amounts. No first-party CSV/XLS/PDF financial export route or dedicated export module was found in the 190-file `src/**/*.ts(x)` tree; this is a bounded path/name and source search, not proof that no external export integration exists.

### Owner Budget Surplus aggregation risk

- `getOwnerBudgetSurplusLedger` returns individual `amount_minor` rows typed as JavaScript `number`, and computes grouped totals with SQLite `SUM(amount_minor)`. Per-row safe-integer constraints do not prove that a grouped total remains within SQLite signed 64-bit or JavaScript safe-integer range. The owner UI then formats the returned aggregate as a Number.
- This is a read-model aggregation risk, separate from the TAHAWY path (which correctly avoids SQLite numeric SUM and returns exact decimal text). Before trusting aggregate totals at scale, use bounded exact aggregation (e.g. read each amount as canonical text and sum with BigInt in application code, with explicit signed-64-bit bounds), or a proven database-safe bounded aggregate contract. Do not silently coerce an overflowed SQLite SUM into Number.
- Existing owner-ledger page is owner-gated server-side; the UI gate is not the authorization boundary. Preserve this security property.

### Writer/reader matrix status after this pass

| Domain | Current writer/source | Current reader/consumer | Precision status |
|---|---|---|---|
| Product | EGP literal; price converted with 2 digits | Public catalog + merchant dashboard | EGP-only assumption is internally consistent today; no release ID |
| Order | Copies product currency and minor-unit total | Merchant dashboard order list; order result | Immutable commercial snapshot but no minor digits/release ID |
| Commission / reserve / referral / Association / surplus | Exact integer minor-unit ledgers; currency code | Owner Budget Surplus ledger for surplus; other ledger consumers need further tracing | No complete precision tuple; owner aggregate SUM risk |
| Reporting/comparison FX | Runtime ICU/Intl digits; immutable FX quote snapshot | Conversion result / reporting consumers | Digits persisted, no definition release ID; no settlement conversion |
| TAHAWY aggregation | TAHAWY decimal text with source currency + minor digits | Owner page and account status | Exact TAHAWY text; source definition release ID absent |
| Public statistics | Counts only | Public home page | No currency-bearing fields |
| Financial exports | No first-party export module found in bounded source tree | Not identified | External/connector export consumers remain unverified |

### Ordered actions

1. Keep the supported product transaction currency EGP-only until the internal registry release and owner approval are complete; do not infer readiness for multi-currency checkout from reporting FX support.
2. Replace all financial UI formatters with one precision-aware formatter whose input includes amount minor, currency code, minor digits, and definition release ID/status. For `legacy_unknown`, render the stored integer and warning without attempting major-unit conversion.
3. Rework owner Budget Surplus aggregate totals so SQLite SUM and JavaScript Number cannot silently overflow; add boundary tests for many individually valid entries whose total crosses safe-integer and signed-64-bit boundaries.
4. Propagate the immutable currency tuple through order, allocation, conversion, reserve, referral, Association, Surplus, TAHAWY source context, and all read models before enabling additional currencies.
5. Identify and test any future export/connector consumers as they are introduced; no export module was identified in this bounded first-party source review.

No source code, SQL migration, fixture, test, formatter, or aggregation implementation was changed or executed in this pass. No currency was enabled, no registry release was created/activated, and no backfill, payout, deployment, or money movement occurred.


## Read-model regression-test gap review — 2026-11-05

- `tests/budget-surplus-ledger.test.ts` verifies per-entry positive safe-integer constraints, currency match, allocation conservation, idempotency, immutability, and reserve interaction. It does not exercise the owner API's grouped `SUM(amount_minor)` read model with many valid rows whose aggregate crosses JavaScript safe-integer or SQLite signed-64-bit boundaries.
- `tests/currency-minor-units.test.ts` explicitly asserts USD=2, JPY=0, KWD=3 from runtime ICU/Intl. These tests currently encode the runtime-metadata design, not the approved SIX-evidence/internal-release authority. They must be replaced/rewritten when the internal registry is implemented; do not simply delete the coverage.
- `tests/commission-policy-ui-copy.test.ts` checks the four split labels and absence of the superseded 50/40/10 phrase, but it does not verify currency formatting, amount scaling, minor-digit precision, or legacy-unknown display behavior.
- `tests/tahawy-aggregation-context-integrity.test.ts` confirms source currency and minor digits are preserved and reversal precision must match the original claim. It does not yet assert an immutable currency-definition release ID because no such field exists.
- No UI-level formatter tests were found for the catalog, merchant dashboard, or owner Budget Surplus amount renderers in this bounded test review.

Required test additions before acceptance: (a) exact BigInt aggregate totals at MAX_SAFE_INTEGER and signed-64-bit boundaries plus overflow refusal; (b) formatter fixtures for 0/2/3/4 digits using a supplied approved release, and `legacy_unknown` warning/no major-unit conversion; (c) order-to-descendant tuple equality and immutable release identity across FX/TAHAWY/reversal; (d) migration replay and populated-ledger regression coverage. Tests have not been run in this review.


## Additional downstream context and reversal boundary audit — 2026-11-05

Baseline: exact PR #72 head `b47e5d75a38e17ba071033aa6fd063b4831e0a23`; static source and design-document review only.

### Partial ledger reversal: helper context is not end-to-end provenance

- `src/lib/commerce/partial-ledger-reversal.ts` defines an exact amount context containing `currency`, `sourceMinorDigits`, and `currencyDefinitionVersion`; the pure validator uses BigInt coefficients and rejects context mismatches. This is stronger than the earlier source-table inventory suggested.
- However, this is only a pure validation helper. The current branch tree has no source-specific partial-reversal migration or persistence writer. It therefore does not prove that the original reserve/reward source rows persist an authoritative release ID, or that future reversal rows are loaded from the authoritative source and stored atomically.
- The helper accepts a string named `currencyDefinitionVersion`; the future schema contract should settle the canonical identifier field name and ensure it references an immutable approved registry release, rather than an arbitrary version label supplied by a caller. The writer must load the release ID from the source row, never trust client input.
- Amounts are parsed as exact decimal strings with up to 18 fractional places and up to 256 integer digits; the helper enforces equal amount scale across original, prior reversals, and candidate. This is a high-precision ledger representation, distinct from source currency minor digits. The future writer must define which amount-scale values are valid for each ledger family and prevent a reversal amount from exceeding the original after all prior compensations.
- The existing TAHAWY aggregation reversal remains a separate legacy full-compensation mechanism (migration 0072 unique one-reversal-per-claim; migration 0079 terminal-state guard requires the legacy reversal row). A future partial TAHAWY compensation table must bridge the terminal-state guards deliberately; it cannot be assumed to satisfy them.

### FX and TAHAWY precision context

- `src/lib/commerce/tahawy-fx-conversion.ts` uses BigInt arithmetic and requires explicit source/target minor digits, but its input has no currency-definition release IDs. The helper assumes the caller has already validated a frozen quote; its type does not itself bind the digits to an immutable definition release.
- `src/lib/commerce/gold-reference-conversion.ts` uses BigInt for the ratio but accepts source/target gold price amounts and source/target currencies without source/target currency-definition release IDs or explicit minor-digit inputs. It returns a JavaScript Number after a MAX_SAFE_INTEGER check. Its result is safe-integer bounded, but it still needs an explicit source/target precision provenance contract before becoming a multi-currency path.
- `src/lib/commerce/referral-settlement-snapshot.ts` snapshots currency code and financial amounts for referral settlement attribution but not the currency precision/release tuple. The snapshot is immutable evidence of attribution, not a substitute for a source currency definition snapshot.
- The current referral settlement writer remains reserve reclassification / reward-ledger settlement evidence, not external payout. No live-money transfer is performed by this writer.

### Owner-only Budget Surplus query — exact defect boundary

- The endpoint `getOwnerBudgetSurplusLedger` is server-side owner-gated and returns at most 500 individual entries, but separately requests all grouped totals using SQLite `SUM(amount_minor)` without a bound on the aggregate. SQLite integer SUM can raise integer overflow when the mathematical total exceeds signed 64-bit; if a result is returned within SQLite's range but above JavaScript's safe integer range, the API's declared `number` type cannot preserve every integer exactly.
- The correct remediation is not to cap or truncate the financial ledger. Read canonical integer amounts in a bounded/pageable form, group by currency/bucket in application code using BigInt, explicitly reject or serialize totals that exceed the supported database/API contract, and preserve exact text end-to-end. A query-side SUM replacement must be designed against D1 row limits and pagination consistency.
- Preserve the existing server-side owner authorization and separate TAHAWY text ledger. Do not combine different currencies or TAHAWY with minor-unit amounts.

### Revised ordered completion gates

1. Finish the schema/writer/reader map including referral settlement snapshots, FX/gold conversion, TAHAWY FX, partial reversal helper/schema gap, owner totals, and all UI consumers.
2. Complete the registry-release model and exact tuple contract. Normalize naming to `currency_definition_release_id`; keep commission rate/split/rounding/FX versions independent.
3. Design the Budget Surplus exact aggregate read API (pagination/snapshot consistency, BigInt grouping, exact serialized result) and boundary tests before changing the endpoint.
4. Design source-specific partial reversal tables/writers only after source rows carry immutable precision release IDs; separately bridge TAHAWY legacy full-reversal terminal guards.
5. Only then prepare a single coordinated additive precision migration and request explicit owner authorization. No partial migration, activation, backfill, payout, or deployment is included in this audit.

No code, migration, test, fixture, or database state was changed or executed in this pass.


## API and UI read-model audit — 2026-11-05 (continued)

Baseline: exact PR #72 head `366e318d29e6359d418b87501045cdd443976c92`; bounded review of `src/routes/index.tsx`, `src/routes/dashboard.tsx`, `src/routes/developer.tsx`, and `src/lib/api/commerce.functions.ts`.

### Catalog and merchant money displays

- `listProducts` returns `price_minor` and `currency` only; the product type has no source minor digits or currency-definition release ID. `createProduct` is currently EGP-only and writes `majorToMinorUnits(price, 2)` with literal currency `EGP`. This matches the current product-creation constraint, but it does not create an explicit precision snapshot for later readers.
- Public catalog `src/routes/index.tsx` formats all prices with `maximumFractionDigits: 2` and divides minor amounts by 100. It receives currency as a field, so any future non-EGP currency would be rendered incorrectly for 0-, 3-, or 4-digit currencies. Current compatibility is limited to the present EGP-only product writer; do not describe the display as multi-currency-safe.
- Merchant dashboard `src/routes/dashboard.tsx` uses the same fixed `maximumFractionDigits: 2` and `minor / 100` formatter for inventory, order totals, and stockout receiver prices. Its API read models return amount/currency without the immutable precision tuple. This is also only EGP-compatible under the current creation constraint.
- Merchant dashboard's scenario calculator converts user-entered major EGP values with `Number` and `* 100`. It is explicitly labelled an illustrative decision tool, not persisted financial data; keep it outside the ledger acceptance contract, but do not reuse it for settlement or recorded balances.

### Owner Budget Surplus read contract

- `getOwnerBudgetSurplusLedger` returns up to 500 newest minor-unit entries as JavaScript numbers, while its totals query aggregates all rows using SQLite `SUM(amount_minor)`. The totals type is also `number`; the UI formats them using the running `Intl` exponent. This compounds three separate issues: SQLite signed-64-bit aggregate overflow, JavaScript safe-integer loss, and a precision display that is inferred from current ICU rather than a persisted source tuple.
- The entry list is explicitly limited to 500, while the totals are unbounded over the ledger. The response does not state the page/truncation boundary, and the UI renders the 500-row slice under the same heading as the totals. The redesigned read contract must expose explicit pagination/has-more metadata and exact totals separately; it must not imply the visible 500 entries are the full ledger.
- Keep owner authorization server-side. The separate TAHAWY ledger correctly returns exact decimal-free strings and must remain separate from minor-unit totals.

### TAHAWY and reporting API context

- `getMyTahawyAggregationLedgerStatus` groups exact TAHAWY strings by `source_currency` and `source_minor_digits`, but does not include a currency-definition release ID. The read-side grouping therefore cannot distinguish two definition releases with the same currency code and exponent.
- The TAHAWY claim writer loads source amount/currency from the reward source, then derives `source_minor_digits` by calling `getCurrencyMinorDigits(source.currency)` at claim time. This is still runtime Intl/ICU resolution, not a source-time registry snapshot; the source reward rows themselves do not yet carry the release ID.
- The reporting FX writer similarly resolves source and target minor digits from `getCurrencyMinorDigits` at conversion time and persists digits but no definition release IDs. Reporting purpose remains distinct from settlement and does not authorize payment conversion.

### Required reader-side acceptance fixtures

1. Catalog, merchant inventory, order history, stockout candidate list and owner ledger must receive verified currency tuple + provenance state from API read models.
2. Formatting fixtures must cover 0/2/3/4 digits using an explicit approved definition, including exact minor-unit scaling; no runtime ICU lookup is allowed to determine historic display precision.
3. Legacy records without release ID must be visibly marked unverified and must not be formatted by guessing a major-unit divisor. Keep EGP-only current checkout until the registry-backed migration is accepted.
4. Owner ledger must distinguish a paginated entry window from all-time exact totals; totals are serialized as canonical decimal strings and grouped by currency, bucket, and definition release. TAHAWY exact strings remain a separate dimension.

No UI/API code, migrations, tests, or database state were changed or executed in this pass.


## Financial schema propagation matrix — 2026-11-05

Baseline: abf0a5a921f79fb5c909e08b3c9d737f7bc69b22; static inspection of core schema, commission, FX, gold, TAHAWY, reserve settlement and referral-path migrations. This is a source-schema audit, not a live database inspection.

| Financial record family | Current currency/amount evidence | Immutable precision release ID | Audit result |
|---|---|---|---|
| products / orders (0002) | price_minor, unit_price_minor, total_minor, currency | No | Order snapshot protects commercial facts but lacks minor digits and definition release identity |
| commission_allocations (0005, later rate migration) | currency, gross/commission/component minor amounts, commission rate basis points/version | No | Commission rate version is not a currency definition release |
| association_pool_rewards / commission_reserves (0005) | amount_minor + currency, allocation linkage | No | Currency equality trigger ties to allocation currency only |
| budget_surplus_entries (0063) | amount_minor + currency, allocation linkage | No | Same-currency trigger, no precision release; exact-safe-integer row constraint added later |
| referral_tree_rewards / transaction_referral_rewards (0064) | amount_minor + currency, allocation linkage | No | Same-currency trigger, no precision release |
| exchange_rate_snapshots / currency_conversions (0018+) | currency pair, scaled rate, source/target minor digits on conversion | No | FX snapshot and rule versions are independent of currency definition releases |
| gold_reference_price_snapshots / gold_reference_conversions (0019+) | currency, minor_digits on price snapshots; amounts and snapshot FKs on conversions | No | Trigger checks currencies against gold price snapshots; conversion row has no direct source/target definition release IDs |
| commission_component_accruals / budget_surplus_tahawy_entries (0068) | exact TAHAWY text, currency, split rule version | No | TAHAWY units are exact, but source currency precision provenance remains incomplete |
| tahawy_aggregation_book_entries (0072+) | exact TAHAWY text, source amount text, source currency, source minor digits, FX snapshot FK | No | Reversal trigger matches currency + digits + source amount, not definition release |
| commission_referral_settlements / reclassifications (0122+) | currency and integer minor amounts; immutable attribution snapshots | No | Settlement identity and allocation currency are guarded; precision tuple is absent |
| referral_tree_reward_path_contributions (0148) | amount_minor + currency, path evidence/rule versions | No | Path conservation is guarded, but path rows do not carry precision release identity |

### Important invariant distinction

- Existing immutable IDs and versions for commission rate, commission split, FX calculation, gold conversion, referral rules, and TAHAWY policy are not interchangeable with a currency-definition release ID. The precision migration must add a separate identity and preserve all existing independent policy versions.
- Several tables already enforce per-row safe integer bounds and allocation-level conservation. Those controls reduce specific overflow risks within a single bounded allocation; they do not solve owner-wide cross-allocation aggregate overflow or historical display precision.
- Existing SQL SUM operations inside allocation-level cap/conservation triggers should be reviewed under their existing safe-integer parent caps and invariant ordering. Do not classify them as confirmed overflow defects without proving a reachable state that breaches those caps. The owner-wide Budget Surplus totals query remains a distinct unbounded aggregate risk.
- FX and gold snapshots are immutable evidence of rates/prices, but they do not by themselves prove the currency definition used to interpret each amount. Preserve both rate evidence and currency-definition provenance.
- The existing TAHAWY reversal guard requires exact source context equality but does not include a definition release ID. Any partial-compensation extension must retain its immutable source linkage and explicitly coexist with the current one-reversal/terminal-state rules.

### Next evidence required before schema implementation

1. Enumerate every writer insert and every read query for the table families above, including order creation and fulfilment allocation; confirm whether any hidden default or generated JSON snapshot carries a release ID (current migration schema shows none).
2. Specify one normalized release identity FK and immutable release row contract; decide whether order snapshot copies release ID directly and descendants inherit it from the source order/allocation by FK or copied immutable value. The writer and trigger must enforce the same source identity.
3. Define conversion semantics for source and target release IDs on FX/gold records; same-currency identity conversions must require identical release identity as well as equal digits/amount.
4. Establish legacy provenance policy and audited remediation path. Do not fill missing release IDs using current ICU, locale, current SIX metadata, or a guessed default.
5. Build schema replay and populated-ledger tests before migration execution. No DDL, DML, test run, backfill, or registry activation occurred in this audit.


## Runtime writer trace — 2026-11-05

Inspected current branch source at ffb82472fdf79b7b988df6efab1c6666ad6e1fce; findings below are from the checked-in writer implementations, not inferred from migration names.

| Writer / operation | Current persisted currency context | Precision source / missing provenance | Required correction |
|---|---|---|---|
| Product creation — commerce.functions.ts createProduct | Product price_minor + literal EGP | EGP-only writer calls majorToMinorUnits(price, 2); no release ID | Keep EGP-only until registry-backed product writer is approved; then bind immutable EGP release rather than silently changing current behavior |
| Order placement — commerce.functions.ts placeOrder | Copies product.currency and price/total/commission basis into order snapshot | No minor digits or currency definition release ID copied from product | Read product's approved release ID in the same stock/order conditional transaction and persist it on order; snapshot must not resolve it later |
| Fulfillment commission allocation — commerce.functions.ts fulfillment path | Copies order.currency and writes gross/commission/component minor values and commission rate version | No currency precision or release ID; commission-rate version is a separate policy dimension | Allocation must inherit the order's frozen release ID; reject missing/unverified source for precision-dependent processing |
| TAHAWY component accruals — same fulfillment writer | Exact TAHAWY integer strings + order.currency + commission split rule version | No source currency definition release ID; split rule version is not a currency release | Persist source release ID separately while retaining exact TAHAWY strings and split version |
| Association rewards / Budget Surplus / commission reserves — same fulfillment writer | amount_minor + order/allocation currency | No release ID; DB triggers currently enforce currency equality to allocation, not release equality | Inherit allocation release ID and add DB equality guards; preserve separate TAHAWY surplus |
| Referral settlement writer — referral-settlement-writer.ts | Bulk inserts rewards, paths, reclassifications and surplus with currency + amount_minor | No release ID in settlement header or descendant row payloads; attribution snapshot validates currency text only | Include frozen allocation release ID in settlement evidence and all amount-bearing descendants; DB guards must compare to allocation |
| Currency conversion writer — currency-conversion-writer.ts | Source/target currency, source/target minor digits, amounts, rate snapshot, conversion rule version | Calls getCurrencyMinorDigits at write time; no source/target definition release IDs | Resolve approved immutable releases, not runtime ICU; persist both IDs independently of rate snapshot/rule |
| TAHAWY aggregation claim — commerce.functions.ts claim path | Source amount text, source currency, source_minor_digits, optional FX evidence | Calls getCurrencyMinorDigits(source.currency) at claim time; no source release ID | Inherit source entitlement's original release ID; do not recompute precision when user claims |
| Reporting conversion — commerce.functions.ts reporting path | Source/target minor digits derived during conversion | Runtime metadata resolution; no release IDs | Require verified source and target releases and persist both; reporting conversion must remain non-settlement evidence |

### Additional implementation observations

- The order writer's stock decrement and order insert are in one conditional batch. The precision fix must preserve this atomicity and the existing product-price/currency compare-and-swap predicate; it must not add a separate non-atomic lookup after stock reservation.
- The fulfillment writer currently inserts allocation, exact TAHAWY component accruals, referral hold, association rewards/reserves and Budget Surplus within one fulfillment batch. The new release identity must flow from the already-frozen order row through this batch, not from current currency metadata.
- Referral settlement builds append-only settlement/reclassification/reward/path/role evidence in one atomic batch with readback. Add release identity to its expected payload, persisted columns, source guard, and readback comparison together; do not weaken existing conservation and idempotency checks.
- Referral settlement readback currently converts selected integer fields with Number for equality checks. The source tables enforce safe-integer bounds for these row amounts, so this audit does not classify those conversions as a demonstrated precision defect. Keep exact integer bounds and verify aggregate conservation separately.
- The Budget Surplus owner API still returns the newest 500 rows but computes totals over all rows using SQLite SUM and a JS number result. Its owner-only authorization is present and must remain. This remains a separate aggregate/read-model correction: exact totals, explicit pagination/has_more, and grouping by currency, bucket, and release ID.
- The source inspection found reporting conversion code resolving minor digits from runtime metadata; the current reporting path is not evidence that a settlement/payout is enabled.

### Writer map status

- Confirmed writer sites: product creation, order placement, fulfillment allocation and component accrual, association/reserve/surplus writes, referral settlement bulk writer, currency conversion writer, TAHAWY claim writer, reporting conversion path.
- Not yet exhaustively proven: any additional writer outside these inspected paths, test-only fixture inserts, administrative correction paths, or raw SQL migrations that create financial rows. Complete repository-wide writer inventory is still required before implementation.
- No application code, migration, registry seed, historical backfill, test execution, payout or deployment was performed by this trace.


## Additional reader/aggregate trace — 2026-11-05

Inspected the merchant dashboard query and the corresponding UI formatter at the current PR head `c70718421abe392eb86b2f3386a9a15753e00aa2`.

| Reader | Current behavior | Precision / aggregation issue | Required correction |
|---|---|---|---|
| Merchant dashboard sales KPI — `getMerchantDashboard` | One `SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor ELSE 0 END)` across all fulfilled orders for the merchant; returned as JS `number` in `stats.salesMinor` | Query does not group by currency or definition release. It is currently masked by EGP-only product creation, but would combine unlike minor-unit amounts if multi-currency orders are admitted. The all-time aggregate is also not bounded by the per-order safe-integer check and has SQLite signed-64-bit / JS safe-integer aggregate boundaries. | Return sales totals grouped by currency + immutable definition release; calculate exact totals with bounded/pageable source rows and BigInt, serialize canonical integer strings, and make UI format from the verified tuple. Keep legacy/unverified rows out of precision-dependent sums or expose them separately as unverified. |
| Merchant dashboard money formatter | `money(minor, currency)` formats with `maximumFractionDigits: 2` and divides by 100; used for fulfilled-sales KPI and order totals. | It has no minor-digit or release-ID input. Current behavior is consistent only with the EGP/2 writer. | Replace only after reader tuple propagation; do not infer digits from currency/Intl. |

The core `orders.total_minor` definition in migration 0002 has no explicit upper-bound CHECK. The order writer has row-level safe-integer validation, but this does not establish a safe all-time aggregate bound. This is an aggregate-boundary risk, not evidence that an overflow has already occurred in production. The dashboard query's cross-currency aggregation is a definite future multi-currency correctness blocker, not a current EGP-only mismatch.

No code, migration, tests, database state, registry activation, backfill, payout, merge or deployment changed in this review.


## TAHAWY and owner-ledger reader contract trace — 2026-11-05

A second pass inspected the exact API readers and the claim writer at PR #72 head `4be3f2b0a8126e21724a2442b3b18a6a75e66ea8`:

- `getMyTahawyAggregationLedgerStatus` reads `entry_kind, route_choice, amount_tahawy, source_currency, source_minor_digits` and groups balances by currency context. It does not read or return a currency-definition release ID or a provenance status. Grouping by code + digits is not sufficient to distinguish two immutable definitions/releases that share a code and exponent.
- `recordMyTahawyAggregationChoice` resolves `source_minor_digits` again through `getCurrencyMinorDigits(source.currency)` at claim time, then persists the derived digits with source amount/currency. It does not inherit a release ID from the original reward/order. This confirms a live writer dependency on runtime currency metadata, not merely a display-only formatter issue.
- The owner Budget Surplus reader groups totals by `currency,bucket_key`, not by currency-definition release; amount totals are returned as SQLite SUM numeric values and typed as JS Number. Its 500-row detail list and all-time totals are distinct result windows. The TAHAWY owner-side entries remain decimal-text and are not to be combined with minor-unit amounts.
- Public statistics inspected in the same API module are counts only; they do not aggregate monetary values and are outside the currency-precision sum contract.

The current source inspection found no additional cross-currency financial SUM reader beyond the merchant dashboard scalar and the owner Budget Surplus totals. Allocation-scoped fulfillment and referral-settlement SUMs are conservation checks against a single allocation's frozen pool, not cross-currency reporting totals. Their safety depends on their existing allocation caps/conditional guards; do not rewrite or remove them as part of the read-model fix. No overflow was reproduced.

Required reader/writer acceptance additions: TAHAWY status response must include the source release ID and verified/unverified provenance; claim must inherit that ID from the entitlement source, and reject missing provenance for precision-dependent claims. Owner Budget Surplus totals must group by currency + bucket + release and serialize exact integer strings, with separate pagination metadata for the detail rows.

No application code, migration, test execution, registry activation, backfill, payout, merge or deployment occurred in this trace.


## Exact-head schema and writer reconciliation — 2026-11-05

**Inspected PR head:** `861542d92a17c5f586776d0f6df3b8aa48b5dcb4`. This is a source-level reconciliation against the checked-in API writers and selected migration guards; it is not a complete repository-wide proof.

- `createProduct` still validates and stores major-unit prices using exponent 2 and literal `EGP`. This confirms the current product write boundary remains EGP-only; no generalized currency write path is present in this handler.
- `placeOrder` writes the product's currency and monetary snapshot after a conditional stock decrement. The compare predicate checks product price and currency, but the product/order schema currently has no immutable currency-definition release field to compare or copy. Any future tuple propagation must be added to this same conditional batch and its stale-product predicate.
- `getMerchantDashboard` still returns one fulfilled-sales `SUM(orders.total_minor)` as a JavaScript number. This is a scalar all-time KPI and does not group by currency or release. Current EGP-only creation masks cross-currency mixing, but it remains a hard blocker before admitting additional currencies.
- Fulfillment inserts the allocation and its TAHAWY component accruals in one batch. Migration `0068` confirms the component trigger currently compares allocation/order identity, currency, TAHAWY amount, and split-rule version; it has no currency-definition release comparison. Preserve the independent split-rule version when adding release provenance.
- Migration `0072` confirms TAHAWY aggregation reversals exactly compare source amount, currency, minor digits, FX evidence and policy version, but there is no source currency-definition release ID in the row or equality guard. A future partial-compensation bridge must extend this exact-match contract without weakening the existing one-reversal uniqueness rule.
- Migration `0002` is only the initial commerce schema; later migrations add order and commission fields. Its base `orders.total_minor` definition has no explicit upper-bound CHECK. The current order writer performs row-level safe-integer validation, but this does not prove an all-time aggregate fits SQLite signed 64-bit or JavaScript safe-integer range.

**Disposition:** these observations confirm existing design gates; they do not authorize an isolated code or migration patch. No runtime code, schema, fixture, database, registry state, historical row, payout, deployment, or merge changed in this checkpoint.

## Administrative correction and fixture boundary audit — 2026-11-05

A targeted re-read of historical migration fixtures, TAHAWY claim/reversal tests, and current reversal validation identified an integration gap that must be resolved before persistence work:

- `src/lib/commerce/partial-ledger-reversal.ts` validates exact decimal strings and requires `currencyDefinitionVersion` to match the original earning for each prior/candidate reversal. This is a pure validator only; its own contract explicitly does not persist, authorize, or settle reversals.
- `migrations/0072_tahawy_aggregation_book.sql` persists `source_currency` and `source_minor_digits`, but no `currency_definition_version`. Its reversal trigger therefore compares currency and digits, not the immutable definition version required by the pure validator.
- `tests/tahawy-currency-context-reversals.test.ts` covers different currencies and different minor-digit contexts, but does not cover same currency + same digits + different definition version.
- `tests/tahawy-aggregation-book.test.ts` exercises wrong owner, source amount, currency context, route, duplicate reversal, FX evidence, and immutability. The fixture model currently has no persisted definition-version field to test.
- `tests/migration-historical-backfill.test.ts` proves historical Association membership, legacy aggregate commission allocation, and pre-0071 referral reward compatibility. It does not establish any historical currency precision release; those fixtures must remain legacy/unverified rather than receive an inferred version.
- Migrations `0079` and `0080` require compensating reversals before source cancellation and keep terminal source states immutable. Any partial-reversal design must preserve this ordering and terminal-state protection; do not relax it to enable multiple partial entries.

No separate administrative financial correction writer was proven by this targeted path set. This is not evidence that none exists: owner/admin source inventory remains open. No schema, runtime code, fixture, or test changed in this checkpoint.

## Owner/admin correction and Budget Surplus write-boundary audit — 2026-11-05

Exact-head source review at `9154560d0a8d2b2204dd10bbe07d96e83bad7002` covered the complete `src/lib/api/` path set, the private owner route, Budget Surplus migrations and focused owner/ledger tests:

- `src/lib/api/commerce.functions.ts` is the only application API module in the repository tree. Its owner-facing financial endpoints are `getOwnerBudgetSurplusLedger` and `updateOwnerProjectShareException`; the latter changes only a versioned policy setting and append-only audit record. It does not write or correct monetary ledger entries.
- `src/routes/developer.tsx` consumes those two endpoints. Its private control center displays the Budget Surplus ledger and allows the explicitly confirmed project-share policy toggle; the inspected page contains no financial correction/adjustment writer.
- `canReadBudgetSurplus` fails closed unless the authenticated actor ID exactly matches the configured owner ID. The ledger endpoint applies this check server-side.
- Migration `0063` defines Budget Surplus as an append-only source ledger: entries are allocation-linked, currency-matched, bucket/reason constrained, idempotent, capped against the originating allocation, immutable on UPDATE and blocked on DELETE. Migration `0081` additionally rejects non-integer, non-positive or above-JavaScript-safe-integer entry amounts on INSERT.
- `owner_policy_settings` / `owner_policy_audit_events` (migrations `0106` and `0107`) protect policy changes with actor, version, state-transition, idempotency and immutable-audit checks. These are policy controls, not a general financial adjustment mechanism.
- `tests/budget-surplus-ledger.test.ts` covers currency mismatch, over-allocation, duplicate/idempotency, immutability, deletion rejection, fractional amounts and unsafe integer rejection. `tests/owner-policy-settings.test.ts` covers owner-policy audit and state guards. These tests were inspected, not executed in this audit.
- The owner ledger reader still returns a 500-row detail window without explicit cursor/page metadata and all-time `SUM(amount_minor)` grouped only by currency and bucket as JavaScript Number. The exact-aggregate and release-aware grouping requirement remains open.

**Disposition:** No separate owner/admin financial correction writer was found in the complete application API module list and inspected owner route. This narrows, but does not prove absence across every SQL migration, test fixture, seed/import path or future integration. The approved correction model remains an open design item: preserve original entries and use separately authorized, reason-coded, idempotent compensating entries with immutable actor/evidence lineage; do not add an UPDATE/DELETE escape hatch. No schema, runtime code, test, database state or financial behavior changed. No tests were run.

## Referral reserve reclassification distinction — 2026-11-05

Follow-up migration review refined the owner-correction finding:

- Migration `0122` already defines `commission_reserve_reclassifications`, an append-only, idempotent, allocation-linked record that accounts for reclassifying a held referral reserve into verified referral rewards or a Budget Surplus destination. Its insert guard restricts source settlement/reserve identity, component, currency, destination type, positive safe-integer amount and component/reserve conservation. Settlement commit requires complete destination readback and exact conservation.
- Migration `0143` adds immutable actor/action evidence for the referral settlement commit. Its own comment explicitly distinguishes this record from payout, reward release or reserve mutation.
- The runtime `referral-settlement-writer.ts` builds the reclassification and destination rows from verified attribution, uses the actor identity, writes the batch and verifies exact readback. This is a purpose-specific automated settlement workflow, not a general owner/admin correction endpoint and not an unrestricted Budget Surplus adjustment facility.
- Migration `0121` rebuilds the Budget Surplus table to extend reason constraints, then recreates its immutable-update, no-delete, exact-safe-integer and allocation-conservation triggers. The table rebuild is a schema migration preserving existing rows; it is not an operational correction mechanism.

Therefore, do not conflate (a) referral reserve reclassification, (b) TAHAWY claim/reversal compensation, (c) owner policy audit, and (d) a future manual financial correction workflow. They require distinct source identities, authorization, evidence and conservation contracts. No existing guard was changed and no test was run.

## SQL aggregate overflow cross-check — 2026-11-05

A targeted read of the financial aggregation migrations and the owner ledger reader distinguishes bounded transaction-level sums from unbounded reporting totals:

- Migrations `0063`, `0067`, `0099`, `0103`, `0104`, `0121`, `0122`, `0123`, and `0148` use SQLite `SUM` in allocation/reserve/reward conservation guards. Their predicates scope rows to one `allocation_id` (and, where applicable, one reserve, component, settlement or reward). The resulting amounts are compared to safe-integer allocation shares or reserve amounts. This is materially different from a cross-ledger, all-time reporting sum. Preserve these guards; do not classify them as the same unbounded aggregate defect without a counterexample.
- Migration `0123`'s `commission_referral_reserve_balances` view computes consumed/pending reclassification per reserve; downstream conservation triggers filter the view to one allocation. The referral settlement commit also requires exact reserve, component and destination equality.
- Migration `0148` sums path contributions per settlement/reward and compares the result to the corresponding aggregate reward. It is a scoped equality guard, not a global report.
- TAHAWY is stored as decimal text in migrations `0068`, `0069`, and `0072`; the inspected `0078` Association pool guard uses digit-wise recursive text arithmetic rather than SQLite numeric `SUM`. The owner read endpoint also returns TAHAWY text rows and grouped counts without summing TAHAWY values.
- Confirmed remaining reporting defect: `getOwnerBudgetSurplusLedger` executes all-time `SUM(amount_minor)` grouped by currency and bucket across the entire append-only `budget_surplus_entries` ledger, then types the aggregate as JavaScript `number`. Per-row `amount_minor` is bounded to a safe integer by migration `0081`, but this does not bound an all-time group total to JavaScript's safe-integer range or SQLite's signed-64-bit SUM range. This query can therefore lose exactness or hit SQLite integer overflow as the ledger grows. Grouping by currency/bucket avoids mixing unlike currencies but does not solve precision or missing currency-definition-release grouping.
- The same endpoint returns only the newest 500 minor-unit rows and newest 500 TAHAWY rows, with no cursor/has-more contract. Its grouped totals are all-time, so the detail list is not a complete reconciliation source. TAHAWY rows remain exact strings; their counts are grouped by currency/component.

**Disposition:** Keep allocation-scoped SQL conservation guards. Prioritize a separate owner-reporting remediation design: paginated source rows, exact decimal-string/BigInt aggregation outside SQLite numeric SUM, explicit currency + immutable definition-release grouping, and all-time totals independent of page size. Do not cast monetary values through REAL or JavaScript Number, and do not change the ledger schema in isolation. Static source/migration review only; no tests were run and no code/schema/financial behavior changed.

## Merchant/public/owner money read-model audit — 2026-11-05

Exact-head inspection of `src/lib/api/commerce.functions.ts`, `src/routes/dashboard.tsx`, `src/routes/index.tsx`, and `src/routes/developer.tsx` identifies the following independent reader/display gaps:

1. **Merchant sales analytics mixes currencies.** `getMerchantDashboard` calculates `SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor ELSE 0 END)` over every fulfilled order for that merchant, without grouping by `orders.currency` or immutable currency-definition release. The returned scalar `salesMinor` is displayed by `dashboard.tsx` as `money(data.stats.salesMinor)`, whose default currency is EGP. A merchant with more than one order currency would therefore see unlike minor-unit amounts added together and labeled/formatted as EGP. Current `createProduct` remains EGP-only, but order schema/writers are currency-bearing and this reader is not future-safe; no currency expansion is implied or authorized.
2. **Merchant and public product/order formatting assumes two minor digits.** The `money` helpers in `dashboard.tsx` and `index.tsx` divide every minor amount by 100 and cap display at two fraction digits. They do not receive a precision-release tuple or resolve digits from the approved internal registry. Product creation is currently EGP/2 only, so this is not evidence of a current EGP display defect; it is a confirmed reader contract gap for non-2-digit currencies and historical rows.
3. **Owner Budget Surplus formatting has a different but still incomplete authority.** `developer.tsx` obtains fraction digits from runtime `Intl` and divides the amount by `10 ** digits`. That is more general than hard-coded /100, but still uses runtime ICU metadata rather than an immutable SWENETR release ID and receives the aggregate as JS Number. It cannot safely interpret unknown legacy precision or distinguish two definitions of the same currency code.
4. **Public stats are counts only.** `getPublicStats` returns registrations, products, orders and completed-order counts; it does not expose financial totals. No public monetary aggregate defect was found in this endpoint.
5. **Merchant order list is a bounded latest-50 detail list** and each order carries its own currency, but no precision-definition release field. Per-order currency labeling is therefore not yet enough for authoritative formatting under the planned registry model.

**Required coordinated reader contract:** replace scalar merchant `salesMinor` with exact totals grouped by currency + immutable definition release; preserve each order's original snapshot; pass precision context to formatters; keep legacy unknown-release values visibly unverified and block precision-dependent aggregates. The owner report additionally needs exact BigInt aggregation and explicit pagination as recorded above. Public count metrics remain non-financial.

No runtime/schema/UI/test change was made. These are static exact-head findings; tests were not run.

## FX conversion and TAHAWY precision authority audit — 2026-11-05

Reviewed `currency-minor-units.ts`, `currency-conversion-writer.ts`, `currency-conversion-arithmetic.ts`, `commerce.functions.ts`, `tahawy-aggregation.ts`, and migrations `0018`, `0023`, `0050`, `0052`, `0073`, `0074`.

- **Precision authority is still runtime ICU/Intl.** `getCurrencyMinorDigits` validates code shape/runtime support and reads `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`. This is fail-closed when runtime metadata is unavailable, but it is not the approved immutable SWENETR currency-definition registry and cannot pin the exact source release used by a transaction.
- **FX conversion rows persist digits but not definition identity.** Migration `0018` stores `source_minor_digits` and `target_minor_digits`; it does not store source/target currency-definition release IDs. `persistCurrencyConversion` independently resolves current runtime digits and compares them with caller-supplied digits. Consequently, conversion evidence does not identify the immutable currency metadata release that governed the source and target amounts.
- **Conversion arithmetic itself is exact.** `calculateTargetMinorUnits` uses BigInt rational arithmetic and half-up rounding, with signed-64-bit storage bounds. This arithmetic quality does not cure missing metadata provenance.
- **Settlement remains blocked.** Migration `0052` rejects `purpose='settlement'`; the writer only accepts reporting/comparison. Do not interpret this FX writer as a payout or live-money settlement path.
- **TAHAWY aggregation persists source currency + minor digits, not registry release ID.** The grouping helper keys by `source_currency:source_minor_digits`. This avoids combining unlike recorded digit contexts, but cannot distinguish two approved metadata releases that happen to share the same exponent, nor prove which authority was used.
- Migration `0050` checks uppercase three-letter code shape only; its own comment leaves support and precision to runtime registry. No currency expansion or registry activation was found in this audit.

**Integrated remediation contract:** carry immutable source and target definition-release IDs through product/order snapshots, FX snapshots/conversion rows, TAHAWY source claims and derived financial reports. Validate release/code/exponent tuple equality at write boundaries and preserve historical tuples on retries/readback. Unknown legacy release remains explicitly unknown and blocks precision-dependent conversion/settlement. Keep exact BigInt arithmetic and existing settlement fail-closed guard.

No migration, runtime code, data backfill, registry seed/activation, or tests were changed/run. Static source and migration inspection only.


## Exact-head continuation checkpoint — 2026-11-05

Revalidated the current PR #72 branch source after the previous inventory entries. The exact source file blob identities observed in this pass were:

- `src/lib/api/commerce.functions.ts`: `f361b306ad9ee76a6896b0e648b55aff59560ae7`.
- `src/routes/dashboard.tsx`: `3de64ba40923417231ede1970b0ad43d4eeaae78`.
- `src/routes/developer.tsx`: `ed1f521c1cdc04cc732ac854070569385e1e105b`.
- `src/routes/index.tsx`: `87a8e26ca8d03bc59aad43c8d2c735b5ebdd2337`.

The targeted reread reconfirmed the already-recorded reader findings rather than introducing a new implementation claim: merchant fulfilled-sales is one ungrouped SQL SUM returned as a JavaScript number; the dashboard/public formatters divide by 100; the owner ledger's all-time SQLite SUM is a JavaScript number with a 500-row unpaginated detail window; TAHAWY claims resolve digits from runtime Intl and do not inherit a currency-definition release from the exact allocation. The order reporting conversion uses BigInt arithmetic but resolves both exponents from runtime Intl and persists no definition-release identity. Public statistics remain counts only. Per-allocation conservation SUM guards remain scoped and must be preserved.

**Verification:** CircleCI `ci/circleci: verify` was rechecked on PR #72's exact head `308bb376711fbec2a996f45bfd050ada6f77628a` and reported **success**. No GitHub Actions workflow runs were returned for that SHA. This status applies to that exact SHA only. No tests were run separately in this source reread.

**Disposition:** static source inspection and documentation checkpoint only. No application code, schema, migration, fixture, registry seed/activation, backfill, payout, merge, or deployment changed. Keep PR #72 Draft and unmerged. The next gate remains the integrated immutable currency-definition contract across product → order → allocation → descendants → readers, followed by exact migration/test acceptance; no isolated formatter or aggregate patch is authorized by this checkpoint.


## Order creation atomicity and idempotent precision-context trace — 2026-11-05

A focused read of `placeOrder` in `src/lib/api/commerce.functions.ts` (blob `f361b306ad9ee76a6896b0e648b55aff59560ae7`) establishes the exact boundary that a future precision snapshot must join:

- The writer reads the current product's `price_minor`, `currency`, stock, owner and canonical-product identity, validates the price/stock, and calculates payable/unit/commission-basis amounts with safe-integer checks.
- The stock compare-and-swap and `orders` INSERT execute in the same D1 batch. The order row persists unit/total/commission-basis minor amounts and currency, but the INSERT does not persist a currency-definition release ID or source minor-digit snapshot.
- The creation-event guard and route-snapshot guards force the order/stock/event/route batch to fail closed. Any precision-provenance addition must preserve this atomicity and must not move the snapshot write outside the same transaction boundary.
- Both the early idempotent replay and the concurrent unique-key reconciliation read and compare the existing order's request identity and currency-bearing amount fields, but there is no immutable precision-release tuple to compare or return. Once introduced, retry acceptance must require exact equality with the originally committed tuple and must never resolve a newer registry release for the same request.
- Product price edits already use a compare-and-swap condition in the stock/order batch. The previously approved rule remains: later product price/currency changes apply to new orders only; prior orders keep their source-time financial facts. This audit does not authorize changing that rule or inferring a release for historical rows.

**Required integrated extension:** capture the product's approved immutable currency-definition release and minor digits at the source read; validate the complete code/release/exponent tuple; persist it with the order in the same stock/order/event batch; include it in all early/concurrent idempotency readbacks and immutable order-detail projections; then propagate the identical tuple to allocation, FX, TAHAWY and reports. Legacy orders without evidence remain explicitly unknown and must not receive a guessed release.

**Disposition:** source-level static inspection only. No code, schema, test, registry, historical order, payout, merge or deployment changed. Current product creation remains EGP/2; this is a forward-compatibility and provenance contract gap, not evidence of a present EGP display defect.


## Commission allocation → referral settlement provenance trace — 2026-11-05

A focused static review of the current branch confirmed the following end-to-end boundary:

### Verified source behavior

- Fulfillment computes the current fee from the order's immutable `commission_basis_minor` using integer/BigInt arithmetic, calculates the fixed `50/20/20/10` component split, and writes the commission allocation with the order currency, split rule version, `commission_rate_basis_points`, and `commission_rate_version`. The same fulfillment batch writes component TAHAWY accruals and, when nonzero, a held referral reserve. The historical `1% / 50-40-10` helper remains explicitly deprecated compatibility logic; it must not be used to reinterpret current allocations.
- Referral attribution is resolved from the held reserve and allocation/order relationship, checks the v2 split identifier, fulfilled order, reserve amount, and exact tree + transaction subcomponent conservation. It carries allocation ID, order ID, reserve ID, currency, minor amounts, ancestry and verified route evidence.
- The settlement writer derives destinations server-side, materializes merchant-only path evidence, excludes customer ancestry and caller-supplied amounts/beneficiaries, and inserts the settlement header, reclassifications, held rewards, Budget Surplus rows and actor audit in one D1 batch. It uses a deterministic allocation-derived key, retries through exact primary readback, and verifies the reserve balance is consumed into held destinations without issuing payout.
- The settlement header and all monetary destination rows persist currency code and minor amount. Path snapshots and attribution snapshots also retain currency code. Existing exact readback compares the expected destination rows, idempotency identities, audit and reserve balances.

### Confirmed precision-provenance gap

- The order/allocation/settlement chain has no immutable currency-definition release ID or authoritative minor-digit snapshot. The attribution resolver selects `a.currency` but no precision tuple; the v2 attribution snapshot serializes currency code only; settlement header, referral rewards, path contributions, route-role evidence, reserve reclassifications and referral Budget Surplus rows persist currency but no definition release or exponent.
- The settlement writer's retry/readback therefore proves equality of currency code and amounts against the current allocation-derived expected rows, but cannot prove equality of a currency-definition release that was never captured. A retry is deterministic for the existing amount/currency facts; it is not yet release-aware.
- Rate version and split version are distinct facts. The fulfillment allocation stores both; referral attribution explicitly gates on the v2 split rule, while settlement destinations link back through allocation ID. Do not collapse these two policy version dimensions into one field or overwrite historical versions.
- Existing SQLite aggregate checks in referral settlement are scoped to one allocation's referral reserve and its component destinations. The allocation writer's bounded amount checks and exact conservation remain required. This scoped pattern is not a substitute for the separate owner-wide Budget Surplus pagination/overflow remediation already recorded.

### Integrated extension required before implementation

Propagate the exact immutable tuple `(currency_code, currency_definition_release_id, minor_digits)` from the order snapshot into commission allocation and all four component accruals/reserves, then into referral settlement header, attribution snapshot, referral rewards, path contributions, transaction route-role evidence, reserve reclassifications and Budget Surplus. Enforce exact tuple equality at source eligibility, destination writes, retries and readback. Preserve separate commission-rate and commission-split versions. Legacy unknown precision must remain unknown and block precision-dependent conversion/settlement; do not infer it from currency code or runtime Intl.

**Disposition:** source/migration/test-fixture static inspection only. No runtime code, schema, migration, fixture, registry, backfill, payout, merge or deployment changed. No tests were run during this pass.


## Partial-reversal code-to-persistence boundary — 2026-11-05

The current PR file set and source review establish a strict distinction:

- `src/lib/commerce/partial-ledger-reversal.ts` is a pure validator. It accepts canonical decimal strings, uses BigInt coefficients, and requires original/prior/candidate rows to match currency, source minor digits, and `currencyDefinitionVersion`. It enforces cumulative reversal not exceeding the original earning.
- `tests/partial-ledger-reversal.test.ts` covers pure arithmetic, currency/precision/version mismatch, canonical amount validation, bounded integer length and large exact TAHAWY-style values. These tests were inspected but not executed in this pass.
- PR #72's changed-file inventory contains the pure helper and its unit test, plus the schema design document, but no partial-reversal persistence migration, source-specific reversal table, D1 writer, API endpoint or terminal-state bridge.
- Consequently, the helper's precision-version checks are not yet connected to authoritative database source facts. It must not be described as an operational reversal workflow and cannot authorize reserve/reward status changes, settlement, refund, payout, or money movement.
- The design document already specifies source-specific append-only tables, source-row FKs, DB-enforced cumulative caps, idempotent readback, concurrency/fault-injection tests, and the separate TAHAWY full-reversal compatibility bridge. These remain prerequisites, not implemented behavior.

**Next gate:** finish the immutable source precision tuple design first; then build source-specific writer/migration contracts with exact parent joins and DB guards. Preserve migration 0072/0079 legacy TAHAWY behavior. No generic polymorphic source table, no TypeScript-only trust for direct SQL, and no activation before Worker/D1 concurrency and bypass tests pass.

**Disposition:** static code/file-inventory review only. No reversal persistence or execution was added; no tests were run.


## TAHAWY claim precision-source enforcement gap — 2026-11-05 00:38Z

A source-level recheck of the live branch handler and migrations `0064`, `0069`, `0071`, `0117`, `0119`, and `0152` closes an important distinction between amount linkage and precision provenance:

- `recordMyTahawyAggregationChoice` loads the source reward's amount, currency, status, and source minor amount (for Association, through the linked `association_pool_rewards` row). It requires the authenticated beneficiary, a fulfilled order, and a held TAHAWY source. It then calls `getCurrencyMinorDigits(source.currency)` at claim-choice time and persists that runtime result as `source_minor_digits`.
- Migration `0119` validates the exact source minor amount and currency; `0117` validates the fulfilled source order; `0152` validates exact source family, beneficiary, and `held` status. None can validate source-time currency precision or a registry release because neither source family nor its linked allocation/order currently persists that tuple.
- Referral rewards link to `allocation_id` and `order_id`; Association TAHAWY rewards link to the same allocation/order identity and the source minor amount is read from the matching `association_pool_rewards` projection. These parent links provide the future lineage path, but the parent rows currently lack the approved immutable precision tuple too.
- **Policy/implementation mismatch:** the current handler can still create a TAHAWY aggregation claim for a legacy source whose precision provenance is unknown by resolving the currency through the current runtime `Intl` data. This conflicts with the design contract that precision-dependent TAHAWY claims must fail closed for unknown historical provenance. Do not fix this by assigning a current release to old rows; the handler needs a future coordinated gate after source tuple propagation. This is a confirmed blocker, not a production change authorization.
- The Association source query and the current claim handler require `association_reward_tahawy.status='held'` and join the matching pool row by order, allocation, merchant, and currency. They do not require `association_pool_rewards.status='held'`. The test-only bridge guard now mirrors that existing eligibility boundary; it must not introduce a stricter pool-status condition without a separate business rule.
- The current claim's `source_minor_digits` remains a claim-time runtime observation, not proof of the source sale's original precision. No source precision release ID exists to compare. Legacy claims and source rows must remain explicitly unverified; no backfill or reinterpretation.

**Disposition:** static code/migration review and test-fixture alignment only. No production handler, schema, migration, source status, claim, financial amount, payout, merge, or deployment changed. Registry/source tuple propagation remains a prerequisite before partial-compensation persistence work can be treated as precision-safe.


## 2026-11-05 01:09Z — concrete read-model and owner-ledger source verification

This checkpoint re-opened the current branch implementations in `src/lib/api/commerce.functions.ts`, `src/routes/dashboard.tsx`, `src/routes/developer.tsx`, and `src/lib/commerce/tahawy-aggregation.ts` rather than relying only on prior inventory notes.

### Merchant sales KPI

- `getMerchantDashboard` currently executes one `SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor ELSE 0 END)` across the merchant's orders joined through products. It does not group by order currency or definition release and returns a single JavaScript `number` as `stats.salesMinor`.
- `src/routes/dashboard.tsx` renders this scalar with `money(data.stats.salesMinor)` and the formatter defaults to EGP; it uses the fixed two-decimal/100-minor-unit assumption documented above.
- This is a live read-model correctness defect once the platform permits more than one currency/precision context. The UI must not silently label a cross-currency sum as EGP. The coordinated replacement should return grouped exact totals keyed by currency + minor digits + definition release, plus an explicit legacy-unknown bucket that is not merged into a known context.

### Owner Budget Surplus

- `getOwnerBudgetSurplusLedger` correctly enforces owner-only access and limits detail rows to the latest 500, but the detail projection selects amount/currency without precision digits or definition release.
- Its all-time totals query is `GROUP BY currency,bucket_key` with SQLite `SUM(amount_minor)`, typed as JavaScript `number`. It omits precision/release identity and has no explicit aggregate overflow handling. Per-row safe-integer validation does not prove the sum of an unbounded append-only ledger remains exact.
- `src/routes/developer.tsx` formats each row and total using runtime `Intl.NumberFormat` digits, so the display is not bound to the historical accounting definition.
- The owner view also needs explicit pagination/cursor metadata if the ledger grows beyond the current 500-row detail window; the totals must remain all-time and exact without relying on SQLite integer SUM or JS Number for potentially overflowing aggregates.

### TAHAWY aggregation context

- `summarizeTahawyAggregationByCurrencyContext` keys contexts as `${currency}:${minorDigits}`. Distinct definition releases with identical code and exponent collapse into one context. Its result contract needs the immutable release ID as a third key and should retain a separate unknown-precision context.

### Safety disposition

These defects are documented, not patched. Do not apply an isolated formatter or aggregation fix before the coordinated schema/read-model/writer design is approved; doing so could present inconsistent precision across product, order, allocation and descendant records. No code, schema, migrations, test fixtures, balances or financial records changed in this checkpoint.


## Public storefront and merchant dashboard formatter trace — 2026-11-05

The exact PR #72 branch tree was enumerated at commit `5ae349d669a51859ac43571de24ba5c84dcbb150` (943 tracked files; recursive tree response was not truncated). Focused reads of `src/routes/index.tsx` and `src/routes/dashboard.tsx` confirm two live monetary presentation paths:

- Public storefront `money()` in `src/routes/index.tsx` (around lines 132–138) divides every minor-unit amount by 100 and sets `maximumFractionDigits: 2`, while taking currency from the product response. It is used for catalog cards and the selected-product order modal.
- Merchant dashboard `money()` in `src/routes/dashboard.tsx` (around lines 21–27) does the same fixed `/100` and two-digit formatting for listed product prices and order totals.
- The public route's local `Product` shape currently exposes `price_minor` and `currency`, not the precision exponent or definition-release ID. The dashboard display consumes `price_minor` / `total_minor` and currency in the same manner.
- This is consistent with the current EGP-only product-creation path, but it is not a currency-generic formatter and must not be treated as safe for 0-, 3-, or 4-digit currencies. It also cannot display a verified/legacy-unverified provenance state because that context is not returned.
- The required remediation remains coordinated with product/order read-model tuple propagation: return amount + currency + minor digits + definition release + provenance state; format using the stored exponent (and preserve raw/unverified presentation for legacy rows). Do not patch either UI formatter in isolation or enable additional currencies before the writer/read-model/schema contract is implemented together.

The branch-head check after the preceding documentation commit showed `ci/circleci: verify = pending` for exact SHA `5ae349d669a51859ac43571de24ba5c84dcbb150`; this is not a test pass. This formatter trace is static source inspection only; no tests were run and no runtime/UI/schema/fixture/financial behavior changed.


## Product creation, order snapshot, and downstream precision lineage — 2026-11-05 18:30Z

A focused re-read of the branch source and base commerce migration confirms the following exact write-boundary gaps:

1. **Product creation (createProduct, src/lib/api/commerce.functions.ts):** validation calls majorToMinorUnits(data.price, 2); the insert writes price_minor and hard-codes currency='EGP'. No minor-digit field, currency-definition release ID, or provenance state is stored. This is an EGP-only creation contract, not an approved general-currency writer.
2. **Product schema (migrations/0002_commerce_core.sql):** products contains price_minor and currency, but no immutable precision exponent/release/provenance columns or currency-definition FK.
3. **Order placement (createOrder, same API file):** product read selects price_minor,currency; the stock compare-and-decrement predicate binds those values; the order insert snapshots unit_price_minor,total_minor,currency only. It does not snapshot the product's precision exponent or definition release. Consequently the order snapshot cannot independently prove the monetary unit under which the amount was authored.
4. **Order base schema (migrations/0002_commerce_core.sql):** orders stores unit/total minor amounts and currency only. Existing snapshot-integrity migration 0009 protects quantity/amount consistency and immutable price identity, but cannot protect a missing precision tuple.
5. **Merchant dashboard read model (getMerchantDashboard):** product and order projections return amount and currency without precision/release. The KPI uses a single SUM(total_minor) across every fulfilled order for that merchant, with no currency/precision/release grouping. This can be semantically invalid even before presentation formatting when currencies differ.
6. **TAHAWY claim writer:** recordMyTahawyAggregationChoice resolves sourceMinorDigits from current runtime Intl at claim time and writes that value into tahawy_aggregation_book_entries. This is a claim-time observation, not a source-time immutable fact; it cannot authenticate a legacy order's original precision. The earlier checkpoint documents the related source entitlement join and fail-closed gap.

### Required implementation order (design gate, not authorization to migrate)

A. Approve a versioned currency-definition registry and release identity, with source artifact provenance and classification policy.
B. Define one immutable precision tuple: currency code, minor-unit exponent, definition release ID, provenance state, and source/verification evidence. Specify how unknown legacy tuples are represented without fabricating values.
C. Add product writer/schema constraints first, then order placement must copy the exact product tuple inside the same D1 batch as stock reservation and order insertion. The compare-and-decrement predicate must include the tuple so a concurrent price/definition edit cannot create a mixed snapshot.
D. Propagate the tuple through commission allocations, reserves, referral/Association rewards, Budget Surplus, TAHAWY source claims, FX snapshots/conversions, reversal/compensation records, API read models, exports and owner reports. Child records must be DB-guarded against parent tuple mismatch and immutable after creation.
E. Replace cross-currency scalar dashboard totals with exact groups keyed by the complete tuple; do not sum across currencies/releases. Bound aggregates and preserve exactness without unsafe JS Number or unchecked SQLite SUM.
F. Only after schema/writer propagation, update formatters to use stored exponent and show unknown legacy provenance explicitly. Do not silently apply today's runtime Intl exponent to historical amounts.
G. Add hosted Worker/D1 integration coverage for atomic stock+order writes, direct-SQL bypass attempts, tuple mismatch at every child boundary, same code/exponent across distinct releases, unknown legacy rows, retries, commit-then-lost-ack, and concurrent writers.

**Disposition:** static source and migration inspection only. No runtime code, schema, migration, test fixture, database, order, balance, commission, TAHAWY claim, FX conversion, or deployment was changed. No tests were run. The EGP-only product creation behavior remains as-is; no currency expansion or precision backfill is authorized.


## Commerce server-function boundary sweep — 2026-11-06

A fresh exact-branch read of all 1,648 lines of `src/lib/api/commerce.functions.ts` enumerated **26** exported TanStack server functions. Ten have direct monetary-source, monetary-ledger, or monetary-read-model responsibilities. This is an endpoint-boundary sweep, not acceptance of the complete repository-wide P0-A inventory.

| Server function | Current monetary boundary | Confirmed precision/provenance gap |
|---|---|---|
| `listProducts` | Public product amount/currency read | Returns `price_minor,currency`; no stored exponent, release ID, or provenance state. |
| `createProduct` | Product source writer | Validates using exponent 2 and inserts currency `EGP`; no immutable precision tuple. This remains the current EGP-only contract. |
| `placeOrder` | Order source snapshot + stock CAS + idempotent readback | Reads and guards price/currency/canonical identity, then snapshots unit/total/basis/currency. No exponent/release tuple is copied or compared. |
| `getMerchantDashboard` | Merchant order/product read model | Returns amount/currency without tuple; fulfilled-sales KPI is one `SUM(total_minor)` scalar without currency/release grouping. |
| `updateOrderStatus` | Fulfillment, commission allocation, reserve, Association/referral/TAHAWY descendants | Re-derives commission and creates descendant ledgers with currency but no immutable precision-definition tuple. Existing per-allocation conservation checks must be retained. |
| `createOrderReportingConversion` | Reporting-only FX writer | Derives source amount/currency from a fulfilled order; resolves source/target digits from runtime `Intl`; stores digits/rule version but no immutable currency-definition release IDs. Settlement remains rejected. |
| `getOwnerBudgetSurplusLedger` | Owner-only ledger/read model | Detail rows capped at 500 without explicit pagination metadata; totals use SQLite `SUM(amount_minor)` returned as JS Number and group only by currency/bucket, not release. |
| `getMyTahawyAggregationLedgerStatus` | Account-scoped TAHAWY aggregation read model | Groups by source currency + digits only; no source definition release ID or provenance state. |
| `recordMyTahawyAggregationChoice` | TAHAWY claim writer | Loads held source entitlement and fulfilled order, then resolves digits from current runtime `Intl` at claim time; stores amount/currency/digits without source-time release identity. Issuance/live settlement remain disabled. |
| `listStockoutReferralCandidates` | Merchant route-candidate price read | Returns candidate `price_minor,currency`; no immutable precision tuple is exposed to the candidate-price formatter. |

The other 16 server functions are account/session, merchant directory, public counts, messages, identity review, owner policy audit, stockout route state/notifications, or other non-monetary operations. `getPublicStats` returns counts only. The inspected `src/routes` inventory has no dedicated export route, and the 26-function commerce API has no export endpoint; this does not rule out scripts, package-level adapters, or external integrations outside this bounded surface.

**UI join:** public storefront `index.tsx` and merchant workspace `dashboard.tsx` use fixed `minor / 100` with two fraction digits; owner Budget Surplus `developer.tsx` derives digits from runtime `Intl`. None receives a verified immutable release tuple. The mixed-currency merchant KPI is already semantically invalid before formatting if more than one currency is admitted.

**Disposition:** exact source read only. No application code, schema, migration, export, fixture, financial record, or runtime behavior changed. P0-A task 1 remains **partially complete** until package/Worker/script consumers, all financial tables and migrations, exports/integrations, and the full fixture matrix are reconciled. Do not enable additional currencies or patch these readers/formatters independently.


## 2026-11-06 — server entrypoint, scripts, package, and export boundary sweep

**Scope:** exact PR #72 branch head `c7c6d2a99125cb825790d2d34c7c2e8a24c2c12d`. Read `src/server.ts`, all five root verification/adaptation scripts, and the package directory inventory.

- `src/server.ts` is a generic TanStack server-entry wrapper for error normalization and security headers; it contains no monetary parsing, currency selection, ledger writes, exports, or read models.
- `scripts/check-adaptation.mjs` performs static assertions over `commerce.functions.ts` and product/order/commission boundaries. It is a verification script, not a runtime financial writer.
- `scripts/test-http-rpc-security.mjs` contains many monetary SQL fixtures for HTTP/RPC security scenarios. Those are test data and fixture writes, not production application writers; they must be distinguished from actual runtime source paths.
- `scripts/verify-server-function-transport.mjs` names the commerce server functions exercised through the server-function transport, including order placement, fulfillment, and TAHAWY claim choice; it does not write money independently.
- `scripts/check-ui.mjs` and `scripts/verify-install.mjs` contain no monetary field or currency handling.
- Package directories are `app-landing`, `fnf`, `fnf-react`, and `quanta`; the inspected package source inventory contains landing/UI components and the FNF media/generation client, not a separate commerce ledger or currency writer.
- `src/routes` contains storefront, merchant dashboard, and owner Budget Surplus display surfaces already inventoried. No dedicated CSV/XLSX/export route was found in the inspected route set or the 26-function commerce API. This bounded result does not rule out external integrations or uninspected generated/operational consumers.

**Disposition:** this closes the bounded server-entrypoint/root-script/package/export-route pass only. The repository-wide P0-A matrix is still not complete: every remaining money-bearing module caller, migration/trigger relationship, financial fixture, and all read-model/export consumers must still be reconciled before a coordinated schema change. No code, schema, migration, financial record, or runtime behavior changed.


## 2026-11-06 — structured tail review of migrations 0150–0155

A recursive exact-head tree audit now counts **159 numbered SQL migration files** through 0155. The six known duplicate prefixes remain unchanged: 0116×2, 0117×2, 0118×3, 0119×2, 0122×2, and 0123×2. This is a targeted structured review of the latest six migrations, not a full AST review of all 159 files.

| Migration | Monetary/precision impact | Integrity contract |
|---|---|---|
| 0150 transaction referral target/route roles | Rebuilds the transaction-referral reward target contract and adds append-only route-role evidence; no currency minor-digit or definition-release tuple | Exact beneficiary/target and per-hop role evidence, reserve reclassification and immutable reward facts |
| 0151 commission rate 250bp | Adds commission_rate_basis_points and commission_rate_version; validates commission_minor against gross minor units and the immutable 100bp/250bp rate. This is a rate-version snapshot, **not** currency precision provenance | Rate/version pair must agree; commission amount must match the rounded gross × basis-points formula; rate snapshot immutable |
| 0152 TAHAWY claim source | No new amount/precision columns | TAHAWY claim must resolve to the exact held referral_tree_reward or association_reward_tahawy and exact beneficiary/account; cancelled/reversed/mismatched sources fail |
| 0153 customer referral exclusion | No new amount/precision columns | New settlement snapshots have empty customer ancestry; tree reward beneficiaries must be verified merchant ancestry; path contributions reject customer paths |
| 0154 v2 route snapshot guard update | No new amount/precision columns | Replaces/extends the 0149 snapshot guard to validate exact order/allocation/chain/hop/terminal product+merchant evidence; customer ancestry remains separately rejected by 0153 |
| 0155 terminal executor exclusion | No new amount/precision columns | v2 horizontal beneficiary set must equal the distinct source/original merchants in route participants; rejects terminal executor injection, duplicate/missing/unexpected IDs, and malformed arrays |

**P0-A conclusion:** migration 0151 does not solve currency precision. It snapshots commission rate (100/250 basis points) independently of the component split, while the immutable currency tuple (currency_code, minor_digits, definition_release_id) remains absent from product/order/commission descendants. Migrations 0152–0155 add financial entitlement and evidence guards but no currency precision lineage. The full 159-file monetary-column/trigger/parent-child review remains open.

Exact PR #72 head at this review: e0a30ae5e3e2797f28d8b2797f6b9eb3d1205550; CircleCI ci/circleci: verify = success. No migration was executed against production; no currency registry, precision tuple, activation, or backfill was added.


## 2026-11-06 — remaining commerce-module boundary sweep (18 modules)

The exact branch tree contains 40 TypeScript modules under src/lib/commerce. A second bounded pass read the 18 modules not previously listed by exact path in this inventory.

- Access/identity/transport helpers: budget-surplus-access is an owner-only read gate; canonical-product-identity is specification identity only; d1-batch-readback and fulfillment-batch-recovery are generic idempotent readback/recovery helpers; order-placement-idempotency compares the original request identity and listed-price snapshot but carries no currency exponent/release.
- FX evidence selectors: fx-conversion-evidence, fx-conversion-priority, fx-quote-freshness, and fx-trusted-conversion-evidence validate quote metadata/source approval/freshness and select a conversion path. They do not fetch/authenticate provider responses, calculate monetary conversions, or persist a conversion.
- Referral evidence helpers: referral-ancestry-loader/resolver/ancestry are read-only registration-chain resolution; referral-settlement-atomic-batch provides allocation-scoped batch ordering and readback without payout/reserve-release transition; referral-settlement-attribution reads currency/minor/TAHAWY source facts but no precision-release tuple; transaction-referral-route-roles materializes source/receiver evidence only.
- TAHAWY: tahawy-units defines 100,000,000 TAHAWY per currency minor unit and requires a currency code plus BigInt minor amount, but does not receive minor_digits or definition_release_id. referral-settlement-tahawy consumes the exact TAHAWY pool and merchant path plan; it now rejects non-empty customer ancestry, non-zero customer share, customer rewards, and non-merchant path evidence. This closes a previously stale pure-helper customer branch; exact-head CI covers the regression.
- Product matching: stockout-referral-eligibility explicitly excludes merchant-listed price and sale currency from canonical product specification matching; it is not a price/commission writer.

**Disposition:** no additional production currency writer or export surface was found in these 18 modules. The precision-sensitive gaps remain: TAHAWY denomination is bound to an assumed minor unit without immutable currency precision/release identity; FX selection helpers do not constitute authenticated quote acquisition or settlement; the attribution resolver reads minor/TAHAWY facts without precision lineage. The full repository-wide call-site/read-model/fixture inventory remains open.

Exact PR #72 head at this pass: 6f32103147b6902a90d40cf29999220ba21e0800; CircleCI ci/circleci: verify = success.


## 2026-11-06 — complete route-file monetary display sweep

Read all 12 TypeScript route files in the exact branch tree. The only route-level financial presentation surfaces are the already inventoried storefront/index, merchant dashboard, and owner/developer dashboard. The remaining routes (about, app shell, contact, login, policies, suggestions, robots.txt, sitemap.xml, and root shell) contain no monetary formatting, currency handling, commission, TAHAWY, wallet, or ledger reads. The route files are mostly thin wrappers; no additional export/download route was found. This closes the route-file sweep only; it does not establish absence of component-level or external consumers outside the inspected pages.

Exact PR #72 head at this pass: 609f9681d3196062abe6a0260296fd5781a170ad; CircleCI ci/circleci: verify = success.


## 2026-11-06 — active commission-rate writer verification

Direct read of the current order/commission allocation path confirms:

- The new-order API path calls calculateCurrentCommissionFee and calculateFixedCommissionComponents, persists the resulting 250 basis-point rate and commission-rate version, and uses the 50/20/20/10 component rule.
- calculateCommissionAllocation remains explicitly deprecated and retains 100bp / 50-40-10 behavior for historical compatibility; it is not called by the inspected new-order path. Migration 0151 accepts 100bp and 250bp snapshots and defaults legacy rows to 100bp.
- The user explicitly supplied 2.5% as the new rate. No direct user wording authorizing retroactive recalculation/deletion of historical 1% rows was found in the retrieved decision context. Therefore the old helper and 100bp historical snapshots are not deleted or rewritten in this pass; new orders use the current 250bp path.
- This rate-version snapshot is independent of currency precision provenance: the writer still has no immutable currency minor_digits or definition_release_id input.

Exact PR #72 head at this verification: 55e7e2ffbb669c9dff58193ac638370b53866b9a; CircleCI ci/circleci: verify = success.

## Full SQL migration tree inventory and deterministic fixture ordering — 2026-11-08

**Exact source head inspected:** `f706c7815be78c12c871ffbe767105047e7975b2`.

- Fetched the complete recursive Git tree for this exact branch head (1,078 tree entries; response not truncated) and confirmed 159 SQL migration blobs under `migrations/`, spanning numbered prefixes 0001 through 0155.
- Retrieved all 159 migration blob contents and performed a bounded static inventory of DDL/table references, trigger names, index names, and financial-domain references. The migration families cover: initial commerce/order schema; commission allocations, reserves and Association ledgers; currency-conversion and gold-reference snapshots; payout/terminal-state guards; integer-bound and component-conservation guards; referral-tree and TAHAWY books; stockout route/notification evidence; referral reserve reclassification; and v2 settlement attribution/route-role guards.
- Confirmed duplicate numeric prefixes: `0116` (2 files), `0117` (2), `0118` (3), `0119` (2), `0122` (2), and `0123` (2). Prefixes `0054`, `0133`, and `0142` are absent from this tree. No historical filenames were changed.
- Read the migration-loading loop in `tests/referral-settlement-writer-sqlite.test.ts`: it filters numbered SQL files and applies JavaScript `.sort()` order. Therefore this fixture applies duplicate-prefix files lexicographically by full filename, not by an independent migration registry. This confirms fixture order only; it does not by itself prove the production D1 deployment runner uses the same discovery/order implementation.
- This is a complete **file-content retrieval and structural inventory pass**, not a complete semantic/AST proof of every SQL expression, trigger interaction, foreign-key lineage, or parent-child financial invariant. The earlier bounded direct reviews of 0150–0155 and selected historical migrations remain the deeper semantic evidence. P0-A stays open until the structured table/column/trigger dependency matrix is reconciled against every production writer, read model, export, fixture, and clean/populated D1 migration execution.
- No SQL migration was edited or executed in this pass; no runtime code, schema, fixture, currency registry, order, ledger, balance, payout, reserve release, or production data changed.

**Verification at inspected source head:** CircleCI `ci/circleci: verify` reported **Success** for exact SHA `f706c7815be78c12c871ffbe767105047e7975b2`. This result predates this documentation checkpoint and must not be carried forward to a later documentation commit without a new exact-head status check.


## 2026-11-08 — exact-head FX writer and reversal-context source trace

**Exact PR source head inspected:** `a892cf195aa3c5e6be995e4d73573f358a55fd7c`.

Direct reads of `src/lib/commerce/currency-conversion-writer.ts` and `src/lib/commerce/partial-ledger-reversal.ts` confirm the following concrete boundary:

- `persistCurrencyConversion` resolves source and target minor digits through `getCurrencyMinorDigits` at write time, which delegates to runtime Intl metadata. Its stored-row mapping, SELECT/readback, and INSERT persist currency codes and minor digits but no immutable currency-definition release/version ID.
- The conversion idempotency/readback identity therefore cannot compare a source/target registry-release identity. A later runtime metadata change is not represented in the stored conversion fact.
- The pure partial-ledger-reversal validator requires each original, prior reversal, and candidate to carry an identical non-empty `currencyDefinitionVersion`, alongside currency and source minor digits. It does not read or persist those facts; its module documentation explicitly delegates serialization and persistence to a future database writer.
- This proves a cross-layer contract gap: the reversal validator's versioned context cannot be authoritatively populated from the inspected FX conversion writer's persisted shape. It must not be bridged by assigning a guessed version or by treating current Intl metadata as historical source evidence.
- The existing currency-registry gate remains controlling: SIX source-byte integrity/licensing review and an explicit internal release/activation decision must precede any production schema/writer migration. A coordinated migration must add source/target definition-release identity to conversion snapshots, stored conversion rows, replay equality, and all parent/child financial source tuples; historical rows with unknown provenance remain unverified.

**Disposition:** confirmed static-source finding; no code or schema change is authorized by this inspection. Keep reporting/comparison conversion only, settlement disabled, and partial compensation prototype-only. No currency release, historical backfill, production migration, payout, reserve release, deployment, or money movement occurred.


## 2026-11-08 — order creation and fulfillment tuple propagation trace

**Exact runtime source inspected:** `src/lib/api/commerce.functions.ts` at the current PR branch head used for this review.

The order-placement and fulfillment handlers were read around their actual SQL write boundaries. Findings:

- The in-memory `Product` API type contains `price_minor` and `currency`, but no stored minor-digit or currency-definition-release fields.
- Order placement computes the merchant-listed amount and conditionally decrements stock only while product ID, owner, price, currency, canonical identity, status, and stock still match the pre-read. This correctly protects the currently represented price/currency tuple against a basic stale-read race, but it cannot compare exponent or definition-release identity because those fields are absent from the product type and conditional UPDATE predicate.
- The `orders` INSERT persists unit price, total, commission basis, and currency, but no immutable minor-digit or currency-definition-release ID. Thus the order snapshot is immutable for the currently stored fields, not a complete currency-definition provenance tuple.
- The fulfillment handler creates `commission_allocations` with currency and gross/commission component amounts, but the inspected INSERT does not carry an order-derived minor-digit or definition-release ID. `commission_component_accruals` similarly persist currency and rule version, not the currency-definition release.
- The order reporting-conversion handler resolves both exponents through `getCurrencyMinorDigits` at request time, then writes a conversion without a source-time definition release. The order's stored currency therefore does not prove which historical currency definition supplied its exponent.
- This is an end-to-end lineage break at the product → order → allocation/component accrual → reporting conversion boundaries. It is not safe to patch only the FX writer: the source tuple must be introduced coherently at the product/order root, copied atomically through allocation and every monetary descendant, included in stale-write checks and idempotent replay equality, and read back from authoritative persisted rows.

**Required acceptance tests before any implementation gate can close:**
1. Product listing tuple includes currency code, minor digits, and approved definition-release ID; listing updates change all tuple members atomically and affect only new orders.
2. Order placement's conditional stock claim compares the complete tuple and snapshots it immutably; retry returns the exact original order tuple even after later listing changes.
3. Fulfillment copies the order tuple to allocation, commission component accruals, reserves, Association rewards, referral records, and Budget Surplus records where monetary amounts are stored.
4. Every retry/reconciliation path compares all tuple members; mismatches fail closed and no path substitutes current Intl metadata for missing historical provenance.
5. Reporting/comparison FX records reference both source and target definition releases; settlement remains separately disabled pending its own approval and writer.

This is a static source trace, not a migration execution or test result. No product, order, ledger, schema, runtime code, currency registry, or production data was changed. The SIX artifact and internal registry-release activation gates remain open.


## 2026-11-08 — referral settlement and TAHAWY denomination lineage trace

Direct source inspection of `referral-settlement-writer.ts`, `referral-settlement-attribution.ts`, and `tahawy-units.ts` adds two downstream findings:

- Referral settlement attribution's authoritative source-row shape carries allocation/order/reserve IDs, currency, minor-unit shares, and TAHAWY shares, but no minor-digit or currency-definition-release ID. The settlement writer verifies order/allocation currency equality and exact attribution amounts, then constructs settlement snapshots and destination rows from that incomplete tuple.
- The settlement writer's expected settlement header records currency and attribution JSON; the inspected type does not include a currency precision/release identity. Consequently the settlement readback and child-row equality proof can establish consistency of the currently represented fields, but cannot establish that all amounts use the same immutable currency-definition release.
- `tahawy-units.ts` explicitly defines TAHAWY as 100,000,000 per smallest configured minor unit and accepts only `currency + amountMinor`. It has no precision or definition-release parameter. This is a denomination assumption, not a versioned source-time fact; TAHAWY values cannot be safely compared across a future change in the parent currency's minor-unit definition unless the source release is preserved.
- The owner-only Budget Surplus access helper is fail-closed for visibility, but authorization correctness does not repair missing monetary provenance in the ledger rows. Keep the access guard and treat the tuple lineage as a separate acceptance requirement.

**Consolidated scope of the confirmed static gap:** product/order creation, commission allocation/component accruals, FX reporting conversion, referral attribution/settlement, and TAHAWY denomination all omit some or all of the immutable `currency + minor digits + currency-definition release ID` tuple. A production change must be a coordinated schema-and-writer migration across the full chain, not isolated field additions in one helper.

No production schema, settlement record, reward, reserve, Budget Surplus entry, TAHAWY balance, payout, or runtime behavior was changed. This review is static source evidence only; it does not close hosted D1 transaction/readback acceptance or authorize financial activation.


## 2026-11-08 — migration-level propagation matrix (DDL evidence)

Reviewed the exact branch migration DDL for the root commerce schema, FX snapshots, commission/referral ledgers, TAHAWY books, and referral reserve settlement. This narrows the previous source trace into a table-level migration matrix:

| Record/table | Current monetary identity evidenced in DDL | Missing provenance / required treatment |
|---|---|---|
| `products` | `price_minor`, `currency` | No stored minor digits or definition release; root tuple must be introduced only after registry activation |
| `orders` | `unit_price_minor`, `total_minor`, `currency`, later `commission_basis_minor` | No minor digits or definition release; immutable snapshot trigger currently protects only represented commercial fields |
| `commission_allocations` | `gross_minor`, component minor amounts, `currency`, commission-rate/split versions, TAHAWY strings | No currency minor digits or definition release; rate/split versions are not substitutes |
| `commission_reserves` | allocation/bucket, `amount_minor`, reason/status | No explicit currency tuple; derive/copy from allocation under a strict FK/trigger contract |
| `association_pool_rewards` | allocation/order, `amount_minor`, `currency`, eligibility evidence | Currency is guarded against allocation, but digits/release are absent |
| `referral_tree_rewards`, `transaction_referral_rewards` | allocation/order, `amount_minor`, `currency`, rule and attribution evidence; referral tree later adds `amount_tahawy` | Currency equality exists; digits/release absent |
| `budget_surplus_entries` | allocation, `amount_minor`, `currency`, bucket/reason | Currency equality exists; digits/release absent |
| `commission_component_accruals`, `association_reward_tahawy`, `budget_surplus_tahawy_entries` | `amount_tahawy`, `currency`, allocation/order and rule/source context | Currency equality exists; digits/release absent; TAHAWY source denomination remains dependent on the allocation's missing tuple |
| `tahawy_aggregation_book_entries` | `source_amount_minor`, `source_currency`, `source_minor_digits`, FX evidence | Better than other descendants, but still lacks `source_currency_definition_release_id`; reversal equality currently compares digits but cannot compare the definition release |
| `exchange_rate_snapshots` | source/target currency, scaled rate, source and timestamps | No source/target minor digits or source/target definition-release IDs |
| `currency_conversions` | source/target currency, source/target minor digits, amounts, rounding and conversion-rule versions | Has digits but lacks both source/target definition-release IDs; replay equality also lacks those IDs |
| `commission_referral_settlements`, `commission_reserve_reclassifications`, `commission_referral_settlement_audit_events` | allocation/order/reserve references, amounts, `currency`, attribution/reclassification/audit evidence | No digits/release; source and destination equality guards currently compare currency and amounts only |
| `stockout_route_fulfilled_evidence` and route/order snapshots | order/allocation/product/merchant/route identity | Non-monetary attribution evidence; preserve linkage, but do not add currency columns unless the record itself begins storing a monetary amount |

**Important distinction:** several current triggers already enforce currency-code equality and amount conservation. Those are valuable invariants and must remain intact. They do not establish minor-unit exponent or immutable definition-release equality. The TAHAWY aggregation book's `source_minor_digits` is a partial existing provenance field, not proof of a complete tuple.

**Migration sequencing constraint:** the eventual migration must add nullable provenance for legacy compatibility, enforce complete tuple presence only for new writes after an approved registry release is activated, and use parent-to-child equality checks. Do not backfill legacy rows. Existing records with absent source-time evidence stay explicitly unverified. Any table that stores money but is not in this matrix must be added after a full migration and writer inventory; this pass is targeted DDL evidence, not a claim that every schema object has been semantically audited.

**Evidence files read:** `0002_commerce_core.sql`, `0018_currency_conversion_snapshots.sql`, `0063_budget_surplus_unearned_commission.sql`, `0064_fixed_commission_components_and_referral_ledgers.sql`, `0068_exact_tahawy_component_accrual_ledger.sql`, `0069_association_reward_tahawy_ledger.sql`, `0071_referral_tree_reward_tahawy.sql`, `0072_tahawy_aggregation_book.sql`, `0122_referral_reserve_reclassification_ledger.sql`, `0143_referral_settlement_actor_audit_ledger.sql`, and `0151_commission_rate_250bp_versioned.sql`.

No migration was authored or executed. This is a schema/source audit record only; registry activation, production migration, historical backfill, settlement, payout, and deployment remain prohibited by the existing gates.


## 2026-11-08 — regression-suite placement and missing tuple assertions

Read the six relevant test files on this branch. Existing tests prove important adjacent behavior, but do not yet prove the full precision tuple:

- `tests/order-placement-stock-claim.test.ts` covers stale owner, price, currency, and canonical identity and same-key stock idempotency. Its compact fixture has no precision/release columns; add stale minor-digit and release-ID races when the approved tuple schema exists.
- `tests/order-fulfillment-idempotency.test.ts` covers immutable order commercial snapshots, fulfillment idempotency, and migration replay. Its allocation fixtures currently provide currency and amounts only; extend both initial write and lost-ack readback assertions to include the order's exact tuple.
- `tests/commerce-ledger-sqlite.test.ts` provides broad direct-SQL guards for allocation/order currency consistency, Association, reserves and conservation. Existing wrong-currency tests are not substitutes for wrong-digits/wrong-release tests.
- `tests/referral-settlement-writer-sqlite.test.ts` applies all migrations and exercises referral settlement; its source fixture currently inserts currency and amounts without precision/release fields. Extend settlement header, reclassification, reward/path, surplus and audit readback assertions together.
- `tests/migration-historical-backfill.test.ts` is the compatibility boundary for pre-migration data. It must explicitly prove that legacy rows retain NULL/unknown precision provenance after the new additive migration, while new post-migration rows require a valid approved tuple.
- `tests/currency-minor-units.test.ts` currently tests runtime Intl metadata for USD/JPY/KWD. Retain this as a runtime-metadata helper test only; it must not become the currency registry authority or an acceptance test for historical precision.

**Required test groups for the eventual proposal:** (A) registry artifact/release validation and activation authorization; (B) product/order tuple creation, atomic CAS, immutability and retry; (C) fulfillment/allocation/child propagation with injected failure and lost-ack readback; (D) per-table direct-SQL mismatch/mutation guards; (E) FX source/target release binding and replay conflicts; (F) TAHAWY claim/reversal exact tuple comparison; (G) legacy NULL preservation and unknown-provenance read behavior; (H) full D1 Worker transaction tests in addition to SQLite fixture tests.

No tests were modified or executed in this pass. The exact-head CircleCI check is recorded separately; it must not be interpreted as running any new tuple-specific tests because this commit changes documentation only.


## 2026-11-08 — additional TAHAWY, FX, and commission helper review

Additional exact-head source review found three further contract boundaries:

1. **TAHAWY aggregation remains currency+digits scoped, not release scoped.** `TahawyCurrencyContextEntry` and `summarizeTahawyAggregationByCurrencyContext` group by `source_currency:source_minor_digits`. This correctly prevents mixing unlike currently-known contexts, but two records with the same code/digits and different future definition releases would still be merged. Extend the context key and returned summary with the immutable source definition-release ID only after the registry gate is approved. Legacy entries with unknown release must remain isolated/unknown, never silently grouped with a current release.

2. **TAHAWY FX arithmetic accepts digits but no definition identity.** `ConvertTahawyInput` accepts source/target currency, source/target digits, and a scaled rate. It is pure arithmetic and does not persist or authorize settlement; nevertheless callers cannot prove the source and target exponent definitions used by the quote. The persisted quote/conversion evidence must bind both currency-definition releases, and the arithmetic/writer boundary must reject missing or conflicting provenance for new eligible records. Preserve exact fractional remainder behavior; do not replace it with rounded whole-unit-only conversion.

3. **Commission helper contains historical and current rate surfaces.** `commission-allocation.ts` retains deprecated 1% / 50-40-10 compatibility arithmetic while exposing the current 250bp fee constants. The helper's historical allocation result type and rule version are not proof that the live order writer uses the current owner-approved 2.5% distribution or the full 50/20/20/10 split. Keep rate-version provenance distinct from currency-definition provenance, and audit the exact order/fulfillment writer and migration constraints before changing this helper. Do not rewrite historical rows or reinterpret the deprecated compatibility function.

**TAHAWY acceptance extension:** include same currency + same digits + different release IDs as a rejected cross-context aggregation case; include source/target release mismatch and absent-release tests for TAHAWY FX quote replay; verify legacy unknown-release balances remain separately visible and are not converted/combined by implicit current metadata.

This pass is source inspection and documentation only. No arithmetic helper, writer, migration, ledger, balance, or test was changed or executed.


## 2026-11-08 — exact FX writer, database guard, and regression-boundary audit

**Exact source scope:** `currency-conversion-writer.ts`, `currency-conversion-idempotency.ts`, `currency-minor-units.ts`, migrations 0018, 0022, 0023, 0052, 0073, 0074, and the FX writer/SQLite tests on the current branch head.

### Current writer contract, confirmed

- `persistCurrencyConversion` is intentionally limited to `reporting` and `comparison`; both the TypeScript/API boundary and migration 0052's direct-SQL trigger reject `settlement`. Keep this two-layer block intact.
- The writer loads the referenced immutable `exchange_rate_snapshots` row and verifies the conversion's source/target currencies and arithmetic against the exact snapshot. Migration 0018 also binds the conversion's currency codes to that snapshot.
- The conversion writer resolves source and target minor digits through `getCurrencyMinorDigits`, which uses runtime `Intl.NumberFormat` metadata, and rejects caller-supplied digits that differ. It then persists digits and the arithmetic rule version, but neither the conversion row nor the rate snapshot carries a currency-definition release ID.
- The immutable conversion readback/retry identity compares the stored amounts, currencies, digits, rounding rule, conversion rule version, purpose, reference, and rate snapshot identity. Because release IDs are absent from the schema/payload/readback, two currency-definition releases with the same code and exponent cannot be distinguished by an exact replay.
- Migration 0018 enforces immutable rate/conversion rows, rate-pair currency equality, code shape, digits range, and same-currency identity constraints. Migrations 0022/0023/0073 add duplicate/canonical identity and supported arithmetic-version guards. These guards are useful and must be retained; none establishes currency-definition provenance.
- Migration 0074 checks TAHAWY aggregation FX evidence against source currency, rate source and effective timestamp. It does not bind source/target currency definition releases or target currency precision.

### Existing regression coverage and missing cases

The FX writer tests already cover exact retries, concurrent retry convergence, conflicting payloads, ambiguous insert acknowledgements, missing snapshot, 64-bit amount bounds, unsupported purpose, runtime-metadata mismatch, rate snapshot currency mismatch, same-currency identity, and direct SQL immutability/settlement rejection. The database idempotency suite also checks precision/rounding/rule-version conflicts and FX/gold snapshot immutability.

Still missing for the approved future registry contract:
1. Persist and read back source and target definition-release IDs on both the rate snapshot and conversion.
2. Reject source or target release mismatch even when currency code and minor digits are identical.
3. Include both release IDs in the canonical conversion payload, unique/replay identity, conflict comparison, and audit evidence.
4. Prove exact replay remains stable if a newer registry release becomes active after the original conversion.
5. Keep legacy FX rows with unknown release IDs NULL/unverified; do not infer release IDs from current Intl metadata.
6. For TAHAWY FX, preserve exact fractional remainder behavior while binding the source/target release context to the referenced quote and claim/reversal evidence.

### TAHAWY source-context boundary

The aggregation helper's release-free key is currently `currency:minorDigits`. The SQL aggregation book preserves `source_currency` and `source_minor_digits`, and migration 0074 binds the optional FX snapshot metadata, but the schema has no source definition-release ID. Consequently, same-code/same-digit balances from two distinct future releases would be co-grouped unless the schema, writer, and summary key are upgraded together. The current test suite proves currency and exponent isolation, not release isolation.

**Disposition:** source/static audit and test inventory only. No FX writer, conversion arithmetic, TAHAWY helper, SQL migration, test, quote, ledger row, registry release, or financial behavior was changed or executed. Reporting/comparison only and the settlement fail-closed gate remain unchanged.


## 2026-11-08 — referral settlement execution and partial-reversal production-boundary audit

### Referral settlement execution paths

- The active `settleHeldReferralReserve` writer builds its own expected settlement, uses `executeD1BatchWithReadback`, then verifies the complete persisted row sets and conservation totals through `exactReadback`. It writes held destinations and commits the settlement header; it does not release the reserve, mark rewards payable, or pay recipients.
- The separate `executeReferralSettlementAtomicBatch` module requires a `withSession("first-primary")` interface, checks the canonical allocation-scoped idempotency identity, refuses a non-committed existing header, and requires complete readback after ambiguous acknowledgement. Its interface is stronger and more explicit about first-primary consistency.
- The active writer does **not** call that first-primary module. Its local `Database` type is only `Pick<D1Database, "prepare" | "batch">`; the source contract itself does not enforce that the supplied database/session is first-primary. The shared `executeD1BatchWithReadback` helper explicitly delegates primary-backed consistency to its caller.
- This is an integration/contract gap to resolve before treating the standalone first-primary module as the active settlement guarantee: choose one canonical execution boundary, route the active writer through it (or explicitly prove the caller always passes a first-primary-bound D1 object), and add an integration test that fails if a replica/stale read session is supplied. Do not silently assume the two modules are interchangeable.
- Existing writer SQLite tests cover atomic rollback on final audit failure, same-key exact readback replay, ambiguous lost acknowledgement, actor/ownership rejection, and vertical merchant ancestry. The standalone first-primary batch tests cover command order and non-committed header handling. These are separate suites and do not yet prove that the production-facing writer uses the first-primary path.

### Partial ledger reversal boundary

- `partial-ledger-reversal.ts` remains a pure BigInt validator; it accepts an immutable source tuple including currency, source minor digits, and definition-version string, but has no persistence, authorization, or settlement behavior.
- `partial-ledger-reversal-sqlite-prototype.test.ts` contains an isolated in-test schema and trigger prototype with source-scoped cap, immutable facts, exact idempotency conflict, transaction rollback, and legacy full-reversal separation. It is not a production migration, is not wired to the real TAHAWY source ledger, and does not establish a production writer.
- The prototype's `egp-v1` fixture is test-local only. It is not approval to create or activate a currency registry release or backfill any production row.
- Required before production adoption: identify the real source entitlement table and its lifecycle; define authorization/actor policy; implement one transactionally serialized append writer with canonical source identity, full provenance tuple, cumulative exact cap, idempotency conflict/readback, immutable audit, and failure/ambiguous-ack behavior; prove it against the real D1 schema and legacy terminal-state guards. Keep the existing full-reversal contract distinct.

**Disposition:** source and test inspection only. No code, production migration, test, reserve state, partial reversal, payout, or settlement behavior was changed or executed.


### Correction after call-site trace — first-primary is supplied by current server callers

The prior subsection correctly noted that the writer's local TypeScript interface does not encode first-primary consistency, but its wording could imply the current production call sites fail to provide it. Exact call-site tracing in `src/lib/api/commerce.functions.ts` shows both current entry paths supply a first-primary session:

- `updateOrderStatus` creates `requireDb().withSession("first-primary")` before either fulfillment settlement call.
- `settleMyFulfilledReferralReserve` independently creates `requireDb().withSession("first-primary")` before invoking the writer.
- The active writer's generic `prepare/batch` interface accepts that session object and its readbacks use the same passed object.

Therefore, this is **not evidence of a current call-site replica-read bug**. The narrower residual is API-contract hardening: the exported writer's own type cannot prevent a future caller from passing an ordinary/non-primary D1 binding. Add a branded first-primary session type or centralize execution in the explicit first-primary abstraction when implementation is next authorized, and add a test at the server-function boundary. The standalone `executeReferralSettlementAtomicBatch` remains a separate, currently unused execution abstraction; do not treat it as the path the active writer presently executes.


### Referral reserve/audit adversarial review — actor binding residual

- Migrations 0122/0123 establish a held-reserve source guard, unique settlement identity, append-only reclassification rows, component and gross reserve caps, exact destination reconciliation at commit, and a net-pool view that counts pending reclassifications until destination rows exist.
- Migration 0130 closes reward amount/currency/allocation/order update bypasses while a v2 held reserve exists; migration 0132 separately makes v2 allocation/order/currency attribution immutable across later reserve-state changes.
- Migration 0143 requires a matching actor/action audit row and canonical timestamp before a settlement commit, and makes audit rows append-only. Writer readback verifies the actor ID and timestamp against its expected payload. Existing SQLite tests cover malformed timestamps, missing audit evidence, immutable audit rows, complete accounting conservation, injected final-audit failure rollback, and exact retry.
- **Residual DB-level actor-binding gap:** the 0143 audit-source trigger checks that the actor ID exists through the FK and that settlement/allocation/order/idempotency/status facts match, but it does not itself require `actor_user_id = orders.merchant_id` or `users.role = 'merchant'`. The active application writer checks merchant role and source ownership before constructing the audit row, so this is not evidence that the current server path accepts an unauthorized actor. It is a defense-in-depth/direct-SQL gap in the database audit contract: a direct SQL writer with access to the database could attribute a valid settlement commit to another existing user. Add an adversarial test and a follow-up migration that binds the audit actor to the fulfilled order's owning merchant (and merchant role), without changing payout/release behavior.
- **Audit transaction boundary:** the supported writer inserts the audit row and commits the settlement in one D1 batch; the SQLite writer test proves rollback when the final audit insert fails. The schema alone can still contain an audit row while the settlement remains `preparing` if a direct SQL caller inserts only the audit row outside the atomic writer. Reports must count only audit rows joined to a `committed` settlement with matching timestamp/status, not audit rows alone.
- Disposition: static source/migration/test review only. No production code, migration, tests, financial records, reserve state, or payout behavior changed or executed.


### TAHAWY source-family cross-check — partial-compensation boundary

- The production aggregation book in migration 0072 explicitly supports only `association_reward_tahawy` and `referral_tree_reward` source families. Its legacy full reversal is immutable and source-scoped; migration 0079 requires that evidence before either supported source can become terminal, while migration 0080 prevents reopening terminal source states.
- Migrations 0075/0077/0116/0117/0152 progressively bind claims to an existing beneficiary-owned source, reject terminal or non-held source rows, require a fulfilled order, and enforce exact held beneficiary identity. The isolated partial-compensation bridge prototype tests both supported source families but deliberately does not replace production triggers.
- `commission_component_accruals` is a distinct audit-only source family (migration 0068); it is not an allowed source type in the aggregation book. Migration 0091 blocks eligible/payable/paid states but its status enum still includes `reversed`. No production partial-compensation bridge for component accruals was identified in this targeted review. This must remain an explicit scope question: either keep component accruals immutable/audit-only with reversal prohibited until a reviewed compensation model exists, or design a separate source-family bridge. Do not silently treat the referral/Association aggregation reversal bridge as covering component accruals.
- `budget_surplus_tahawy_entries` is also a separate immutable owner-ledger family, not an aggregation beneficiary source. Do not net it against a beneficiary's partial reversal.
- The prior synthetic partial-reversal prototype remains test-only and its legacy isolation test models (but does not execute) the real production 0072/0079 migration pair.
- Disposition: static cross-family source review. No production migration, test, source row, claim, reversal, accrual, payout, or reserve state was changed or executed.


### Commission-component accrual status transition gap

- Migration 0068 defines `commission_component_accruals.status` as `held | eligible | payable | paid | reversed`; initial status defaults to `held`.
- Migration 0091 rejects `eligible`, `payable`, and `paid` on INSERT/UPDATE. Migration 0086 only makes a row immutable *after* its status is already `reversed`; it does not reject a direct transition from `held` to `reversed`.
- The active fulfillment endpoint inserts exactly four component accruals as `held` and checks their existence/amounts during fulfillment readback. The inspected cancellation branch changes order and commission referral status, restores stock, and writes an order event; it does not update component accrual statuses. No application writer for component-accrual reversal was found in this targeted call-site review.
- Existing test coverage proves payout states are blocked and a pre-seeded reversed component accrual cannot be reopened. It does not prove that an ordinary held component accrual cannot be changed directly to `reversed`.
- **Gap:** direct SQL can attempt `held → reversed` absent a further database guard. That would create a terminal status without a corresponding reviewed compensating entry. This is not evidence of an exposed application endpoint doing so; it is a database defense-in-depth gap.
- Required next step: add a focused SQLite adversarial test demonstrating the current transition, then specify an additive guard that rejects the transition until a separately reviewed component-accrual compensation protocol exists. Do not reuse the referral/Association claim bridge automatically: component accruals are not valid source types in migration 0072.
- Classification: static code/migration/test inspection only. No test executed and no production behavior changed.


### 2026-11-08 — TAHAWY aggregation reversal granularity and source-family boundary

- Re-read migrations 0068/0069/0071/0072/0075/0077/0079/0080/0086/0091/0093 and the current pure aggregation summary helper.
- The production `tahawy_aggregation_book_entries` schema currently models a reversal as a single exact full compensation: `entry_kind='reversal'` requires one `compensates_entry_id`; a partial unique index permits only one reversal per original claim; migration 0072 requires the reversal amount, account, route, source entitlement identity, source amount/currency/precision, FX evidence, and policy version to exactly equal the original claim. This is sound for full reversal but cannot represent multiple partial reversals or a cumulative partial amount. The existing partial-compensation prototype is a separate test-only design and is not wired into this production book.
- Migration 0079 applies the compensation-before-terminal-source-state rule to claimed `referral_tree_rewards` and `association_reward_tahawy`; it does not create a partial reversal protocol. Do not weaken its exact full-compensation guard until a separately reviewed cumulative-cap/serialization design is proven.
- `commission_component_accruals` remains a distinct audit ledger: migration 0068 permits `held|eligible|payable|paid|reversed`; 0091 blocks payout states; 0086 makes already-reversed status terminal. There is no reviewed partial-compensation bridge for this family, and direct SQL can still move a held row to reversed without linked compensation evidence. No application reversal writer was established in this review.
- `budget_surplus_tahawy_entries` is independently append-only and immutable (0068); it is not a beneficiary source and must remain excluded from claim/reversal totals. Association reward TAHAWY (0069), referral-tree TAHAWY (0071), component accruals (0068), and aggregation claims (0072) must not be collapsed into one generic source table without preserving their distinct ownership, eligibility, and reversal semantics.
- `summarizeTahawyAggregationByCurrencyContext` currently partitions by `source_currency:source_minor_digits`; it has no currency-definition release identity. This remains an acknowledged future-registry isolation gap; do not infer provenance or merge same-code/same-digit releases.
- Evidence level: static migration/source inspection only. No tests were run, no migration or production writer was changed, and no financial state was touched. Follow-up acceptance: adversarial D1 tests for exact full reversal, duplicate reversal, partial/multiple reversal rejection under the current contract, source-terminal transition rollback, and a separately designed cumulative partial-reversal ledger before any production enablement.


### 2026-11-08 — Existing partial-compensation legacy-bridge test coverage (scope clarified)

- Located and reviewed `tests/tahawy-partial-compensation-legacy-bridge.test.ts`. It is more than a pure arithmetic sketch: it applies the real migration SQL text for 0072 and 0079 to an in-memory Bun SQLite fixture, then installs explicitly test-only bridge SQL. Its cases cover legacy full-reversal compatibility, full-vs-partial mutual exclusion in either insertion order, cumulative cap and exact completion, one-unit over-cap rejection through direct SQL, exact large decimal arithmetic, idempotent replay before/after cap and terminal transition, claim-scoped keys, transaction rollback, canonical integer format, source family/beneficiary/amount/currency lineage, Association pool lineage, and append-only partial facts.
- This is meaningful SQLite trigger-prototype evidence for the proposed bridge, but it is not a production migration or a complete D1 schema execution: the test fixture creates reduced source tables, installs bridge triggers/views only inside the test, and drops/replaces the real 0079 source-transition triggers in that disposable database. It does not exercise the production API writer, D1 batch/session serialization, production readback/recovery, authorization, or currency-definition release provenance.
- Therefore the correct status is: test-only bridge scenarios are authored in the repository; their execution status for the current head has not been established by this static review. Do not describe them as production integration tests or as approval to replace migration 0079.
- Before production adoption, port the verified invariants into a separately reviewed additive migration and actual D1 integration harness, preserving the existing legacy full-reversal route and testing concurrent distinct-key cap races, same-key conflict/readback, ambiguous acknowledgements, exact source snapshot, and rollback of audit + source transition as one serialized primary-session operation.


### 2026-11-08 — Separate source-context integration harness from partial-bridge harness

- A second file exists and must be distinguished from the test-only partial bridge: `tests/tahawy-claim-source-context.integration.test.ts` applies the actual migrations 0072, 0079, 0116, 0117, 0119, and 0152 against focused source fixtures carrying beneficiary/merchant, order, allocation, amount, currency, and status columns. It covers exact source beneficiary, fulfilled-order, source amount/currency, family mismatch, held-only source, and source-reservation/terminal-state guards. This is stronger source-context migration evidence than the reduced bridge fixture, but it is still a focused in-memory SQLite fixture, not a complete migration replay or D1/Worker concurrency test.
- `tests/tahawy-partial-compensation-legacy-bridge.test.ts` is a different harness: it executes actual 0072 and 0079, then installs a test-only partial-compensation table/view/triggers and replaces the 0079 source terminal guards inside the disposable database. Its partial amount cap, legacy/partial mutual exclusion, replay, and rollback assertions do not run through migrations 0116/0117/0119/0152. The test-only source columns in this bridge are not production schema evidence.
- The audit doc `docs/audits/2026-11-05-tahawy-partial-bridge-harness-gap.md` correctly describes these trust boundaries. Earlier summary wording that could imply the bridge itself applies the source-context migrations is too broad; the two suites provide complementary, not combined, coverage.
- The branch's current exact head `ee26fa918d6edd49570ee8d2f2092b4081387c40` has CircleCI `ci/circleci: verify = success`. This establishes configured CI success for that SHA only; it does not independently identify every test command result or establish production D1 semantics.
- Next test-design step: combine the source-context fixture and partial-bridge invariants in one focused disposable harness that applies 0072/0079/0116/0117/0119/0152 in order, installs the bridge only as explicitly marked prototype SQL, and tests all negative/positive cases against the same realistic source schema. Then add a separate Worker/D1 concurrency and authoritative-primary-readback suite. Do not implement the production bridge until the full precision-release gate and writer authorization/serialization contract are resolved.
- Evidence status: static source/test inspection plus exact-head CI status. No local tests were run during this round; no production schema, writer, financial row, payout, reserve, deployment, or merge changed.


### 2026-11-08 — D1 prototype exists; production-source integration remains open

- Corrected the next-step boundary after inspecting `scripts/test-http-rpc-security.mjs`: the repository already contains a disposable local Wrangler/D1 partial-compensation prototype. It is not accurate to say that all D1 concurrency testing is still absent.
- The `rpc_test_*` harness exercises exact decimal-string cap arithmetic (including 256-digit values), direct-SQL over-cap rejection and readback, source-context joins for Referral and Association fixtures, immutable claim/source/context/partial facts, UPDATE/DELETE/REPLACE rejection, a two-process distinct-key cap race, and claim-scoped idempotency uniqueness. These are local D1 prototype tests using dedicated test tables/triggers, not production ledger tables.
- The separate Bun SQLite source-context suite applies real migrations 0072/0079/0116/0117/0119/0152 to focused realistic source fixtures. The separate legacy bridge suite applies real 0072/0079 and then adds test-only bridge SQL. These are complementary harnesses, not one end-to-end path.
- Remaining P0 integration gaps are narrower and explicit: (1) production-shaped source ledger tables + additive bridge guards in the same D1 database; (2) source terminal transition and partial evidence committed/rolled back atomically; (3) real application writer/API same-key exact replay response and changed-payload conflict; (4) commit-then-lost-ack recovery via first-primary readback; (5) authorization and actor attribution; (6) source-time currency definition release IDs on all source/claim/partial facts; (7) hosted D1 behavior. The current D1 prototype does not close these gaps.
- Current exact branch head before this documentation update: `ae7d312162e165e2fd056e7e3c75770263f2450f`; CircleCI `ci/circleci: verify` = **Success** for that SHA. This status applies only to that exact head; the documentation update requires a fresh exact-head check.
- Evidence level: static inspection of test harness source and exact-head hosted CI status. No tests were manually executed in this review. No production schema, writer, source status, claim, financial balance, payout, reserve release, deployment, or merge changed.


### 2026-11-08 — Atomic D1 writer contract comparison and direct-status guard audit

- Inspected `d1-batch-readback.ts`, `referral-settlement-writer.ts`, `referral-settlement-atomic-batch.ts`, and their SQLite/fake-session tests. The existing referral settlement flow provides a useful pattern, not a drop-in partial-reversal writer.
- Proven referral-settlement pattern: materialize expected immutable facts before writes; deterministic allocation-scoped identity; one ordered atomic D1 batch; first-primary session in the dedicated atomic-batch abstraction; full readback of header, reserve reclassifications, destinations, path/role evidence, audit, reserve and totals; on ambiguous acknowledgement, read back and accept only a fully proven commit. The writer SQLite adapter also injects a lost acknowledgement after commit and verifies recovery; audit-insert failure rolls back the full batch.
- Reuse boundary: `executeD1BatchWithReadback` is only a generic try/catch wrapper and does not itself guarantee primary consistency, full row identity, idempotency, or atomicity. `executeReferralSettlementAtomicBatch` is settlement-specific (fixed phase vocabulary, settlement header and allocation identity) and its injected readback callback is trusted. Neither should be called by a reversal writer without a new source-scoped contract. The current settlement writer's separate preflight reads are safe only where its actual caller supplies the first-primary session; the D1 helper alone does not establish that guarantee.
- Partial-reversal writer must independently enforce: typed source-family lookup; authoritative source facts and all prior reversals read on first-primary; same source status/amount/currency/minor digits/definition version; same-key exact-payload replay versus changed-payload conflict; distinct-key cumulative cap; append-only reversal insert; source state unchanged for partial entries; and complete primary readback of source + all reversal facts + exact cumulative total. For finalization, the append and separately authorized source terminal transition must be in one atomic batch only when cumulative compensation equals the source amount. A partial row by itself must never change source state.
- Direct-SQL status audit: migration 0068's `commission_component_accruals.status` permits held/eligible/payable/paid/reversed; it freezes financial identity columns and blocks deletion but does not require linked compensation before transition to `reversed`. Migration 0086 makes `reversed` terminal after the fact; migration 0091 blocks eligible/payable/paid settlement states. Neither closes the initial held/other -> reversed compensation-evidence gap. Migration 0079 protects `referral_tree_rewards` cancellation/reversal and `association_reward_tahawy` reversal using a legacy full-compensation row; it does not guard `commission_component_accruals`. Keep the direct-SQL gap open; no migration was changed.
- Actor audit: migration 0143 enforces that an audit row belongs to the settlement/order/allocation and is inserted while the settlement is preparing, then requires matching actor/action evidence at commit and makes audit rows immutable. The reviewed source guard does not independently establish that the actor is the order's owning merchant or has merchant role; the application writer checks those conditions. Treat as defense-in-depth/direct-SQL attribution gap, not a demonstrated public endpoint bypass. Do not add a trigger until actor-role and ownership semantics are designed against actual schema and migration order.
- Evidence level: static inspection of production source, migrations, and test definitions. Existing tests described above are repository test coverage, not run in this review. No production changes, financial state transitions, payout, deployment, or merge.


## 2026-11-08 — SIX official List One source discovery (retrieval incomplete)

- Official SIX maintenance-agency page: `https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html`. It identifies SIX as the ISO 4217 Maintenance Agency and states the current/historical currency lists are published online and free of charge. The page links List One XLS and XML.
- Official List One XML URL exposed by the page: `https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml`; XLS URL follows the same path with `list-one.xls`. The page's current amendments section includes the 2026-01-01 Bulgaria EUR/BGN change, confirming the current list is maintained into 2026.
- Retrieval limitation: the research web reader rejects the XML/XLS response MIME types; the container download attempt did not retrieve the bytes. The browser automation fallback could not start because its separate wallet balance was negative; no paid top-up was made. Therefore no original bytes, checksum, parser result, or current EGP row have been captured.
- SIX Amendment 70 (official historical PDF: `https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/amendments/dl_currency_iso_amendment_70.pdf`) states EGP numeric code 818 and minor unit 2, but this is a historical amendment, not a substitute for the current List One row.

**Disposition:** source discovery only. Do not create/activate a currency-definition release, assign release IDs, backfill legacy rows, or change runtime precision. The existing hard gate remains until the original current List One bytes are acquired, checksum and parser validation are recorded, the current EGP row is evidenced, and legal/licensing review plus explicit release activation approval are complete.


### Licensing clarification from ISO (2026-11-08)

ISO's official ISO 4217 page states that ISO permits free-of-charge use of its country, currency, and language codes: `https://www.iso.org/iso-4217-currency-codes.html`. This is positive evidence for using the code values themselves. It does not by itself establish permission to reproduce or redistribute SIX's exact XLS/XML files, the full list layout, entity/fund groupings, or any additional SIX-curated content. SIX's statement that the lists are available free of charge establishes free access, not necessarily an unrestricted reuse license. Keep legal review open for the exact data artifact and intended commercial redistribution/use; do not treat the code-use statement as blanket approval for the raw List One file.


## 2026-11-08 — revalidated archived List One candidate bytes

Recovered the previously uploaded Library artifact `list-one(1).xml` (47,491 bytes; file version 1) and inspected the raw bytes in the working container. Recomputed SHA-256:

`33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`

Parser checks on these exact bytes:
- XML declaration is UTF-8; root element is `ISO_4217`.
- `Pblshd="2026-09-17"`.
- XML parses successfully; 280 `CcyNtry` elements.
- Exactly one EGP row: `EGYPT / Egyptian Pound / EGP / 818 / 2`.

Independent public cross-check: the current SIX maintenance-agency page still identifies SIX as the ISO 4217 Maintenance Agency, lists List One XML as the current currencies/funds source, and describes the 2026 Bulgaria EUR/BGN change. A separate public dataset snapshot also reports a SIX List One publication date of 2026-09-17 and 280 entries. These checks support the candidate's stated publication metadata and EGP facts, but they do **not** prove that the uploaded file is byte-identical to the official SIX download. No cryptographic signature or trusted checksum from SIX was located, and the original official download endpoint still has not been captured directly in this environment.

**Disposition:** raw-byte integrity and parser evidence are now reproducible for the archived candidate; official-source authenticity and commercial reuse permission remain open. Do not activate a currency-definition release, distribute the full list, or assign release IDs. Preserve the calculated hash as evidence for this exact archived file only.


## 2026-11-08 — UI/read-model precision dependency trace

Read-only source review now links the current server projections to their UI consumers:
- Public storefront: `listProducts` exposes `price_minor,currency`; storefront formatter divides by 100 and fixes two fraction digits. Current product creation hardcodes EGP and converts with two digits.
- Merchant dashboard: `getMerchantDashboard` aggregates fulfilled `total_minor` without currency grouping; UI divides by 100 and displays default EGP. Safe only under today's EGP-only write boundary; not valid for mixed-currency expansion.
- Owner Budget Surplus: server handler enforces owner identity and groups minor totals by currency/bucket, but omits stored minor digits and definition release. UI derives digits from current Intl runtime. TAHAWY amounts remain exact decimal strings.
- User TAHAWY aggregation status: grouping currently uses source currency + minor digits, but no immutable definition release ID; issuance and live-currency settlement remain explicitly disabled.

No UI formatter is accounting authority. Do not widen currency support, change precision, or backfill until the immutable tuple is present from product through order/allocation/each monetary descendant and every read model groups/renders by that tuple. Full details and exact source paths are in `docs/P0-SCHEMA-TO-UI-INVENTORY.md`.


## 2026-11-08 — FX snapshot ingestion boundary

A bounded repository-tree and source search found the `exchange_rate_snapshots` schema and immutable read/validation path, plus FX evidence selection/freshness/source-allowlist helpers, but no production API handler, scheduled worker, adapter, migration seed, or application writer that captures and inserts live provider quotes into `exchange_rate_snapshots`. The only reviewed application endpoint, `createOrderReportingConversion`, consumes an already-existing snapshot by ID and creates a reporting conversion; it does not create the snapshot.

Migration 0018 defines immutable snapshot facts (`source_currency`, `target_currency`, scaled rate, source label/reference, effective/captured timestamps) and immutable conversion rows. The source allowlist/freshness helpers explicitly do not authenticate a provider response or prove ingestion provenance. The absence of a discovered production ingestion path means quote evidence cannot currently be treated as operationally refreshed provider data merely because the conversion writer accepts a snapshot row.

**Required before enabling FX ingestion:** define a trusted server-side provider adapter/allowlist; capture raw provider evidence and retrieval time; validate source/target pair, direction, rate scale, effective time and freshness; record immutable source reference/provenance and audit; add idempotent writer with first-primary readback and tests for spoofed, stale, replayed, conflicting and unavailable provider responses. Keep existing reporting/comparison-only conversion boundary and settlement prohibition. No provider integration, snapshot writer, secret, schedule, registry release, or runtime change was added.


## 2026-11-08 — official CBE FX source candidate rechecked

Public-source research was performed for the previously approved preference to use free public government data where possible.

- CBE's official exchange-rates page is `https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates`. The indexed official page exposes a dated table with separate **buy** and **sell** rates and lists currencies such as USD, EUR, GBP, JPY (quoted per 100 JPY), SAR, KWD and others. Direct page retrieval was rejected by the web reader during this pass, so the current live page payload was not independently captured.
- IMF SDDS metadata for Egypt identifies the Central Bank of Egypt as the compiling authority, states that CBE publishes daily official EGP rates against major currencies, provides a CBE historical-data URL, and describes official rates as based on a simple average of interbank rates; it separately describes CBE foreign-exchange-market rates as average client rates for reference/guidance. The metadata also says official rate data are final when first released.
- A machine-readable third-party CBE mirror/API was found, but it is not the source of record and its own access/quota/licensing terms would need separate review. It must not be treated as an official CBE API or substituted for the CBE's own publication.

**Rate semantics remain a required design decision, not an implementation assumption:** preserve the exact published side/type (buy vs sell vs official interbank reference), base/quote direction, unit convention (notably JPY per 100), publication/effective date, capture timestamp, and whether a value is published or derived. Do not silently use midpoint, invert a rate, or cross-rate a pair without recording the transformation and policy version. This supports the user's direction-sensitive conversion rule but does not select a particular CBE rate side for every business scenario.

No production snapshot producer, scraper, third-party API integration, secret, schedule, or FX conversion was added. The source candidate is documented only; a separate adapter design and legal/terms review are still required.


### CBE website copyright/attribution terms reviewed

CBE's official English disclaimer (`https://www.cbe.org.eg/en/disclaimer`, last updated 2026-03-10) says, unless otherwise stated, site text, graphics and information are copyrighted by CBE. It permits users to use information obtained directly from the site, including printing/downloading, short personal-use extracts and hyperlinks; if information is distributed or reproduced, CBE must be clearly cited as the source and the information must be accurate. If data are transformed (examples include seasonal adjustment or calculating average rates), the transformation must be clearly stated. The disclaimer says all rights reserved 2026.

This is stronger and more specific than treating the CBE data as unrestricted open data, but it still needs legal interpretation for automated commercial ingestion, retention, republication of complete tables, derivative/cross rates, and use in financial decision workflows. **Do not infer a blanket commercial API/republication license.** The future adapter should store source attribution and transformation provenance and display CBE attribution where rates are shown; legal review must approve the exact usage model before production ingestion.


## 2026-11-08 — CBE quote ingestion design reference

The design-only ingestion contract is now documented at `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md`. It does not change the current boundary: no trusted provider fetcher or snapshot producer exists, no live quote freshness can be claimed, and no CBE commercial ingestion/republication permission has been established. The proposed evidence relation and pipeline are not migrations or implemented code. Legal/source semantics, currency-definition release approval, and explicit business direction mapping remain prerequisites.


### 2026-11-08 — clarify component-accrual direct-status finding against migration 0156

The earlier note above that migration 0068 permits `commission_component_accruals.status='reversed'` without linked compensation describes the base-table/base-migration behavior, but is not the effective branch-head behavior by itself. Migration 0156 adds a later fail-closed guard that rejects new reversed inserts and first transitions into `reversed`; migration 0086 preserves terminal immutability after a terminal state exists. Therefore the current branch blocks a new component-accrual reversal rather than permitting an unpaired transition. The remaining gap is the absence of a source-family compensation writer/bridge that could safely authorize such a transition; do not interpret the base 0068 constraint as a currently open direct transition path. This is a documentation precision correction based on static migration review; no migration or runtime behavior changed.

## 2026-11-09 — PR #72 branch-head source precision provenance reconciliation

**Evidence head inspected:** PR #72 branch `feat/partial-reversal-on-referral-settlement-stack-20261104`, head `fa8809aa337fb6aaffa99ca3e48a0ae23ecbe8c0`. This is a branch-head follow-up to the earlier 2026-10-27 inventory; the historical checkpoint above is retained rather than rewritten.

### Verified source and writer boundaries

| Source family / root | Current persisted currency evidence | Writer/read-path evidence | Missing provenance / consequence |
|---|---|---|---|
| Product → order | Product and order persist currency and integer minor-unit amounts; product creation in `commerce.functions.ts` remains hard-coded EGP and uses `majorToMinorUnits(price, 2)`. Order insertion copies the product currency and amount snapshot. | `createProduct` and order-placement transaction; order's immutable commercial snapshot is the parent of commission allocation. | No persisted minor-digit + immutable registry-release tuple. Existing EGP/2 behavior is not an activated registry release. Do not widen currency support or relabel historical rows. |
| Commission allocation / component accrual | Allocation and component rows preserve currency and TAHAWY component amounts/rule version; migration 0068 component accrual does not itself establish a currency-definition release. | Fulfillment transaction inserts the four project/referral-tree/transaction-referral/Association component accruals. | No release identity inherited from an immutable order root. Component accrual is a dependent projection and is not an independent reversal source. |
| TAHAWY aggregation claim | Migration 0072 stores `source_amount_minor`, `source_currency`, and `source_minor_digits`; claim uniqueness and source identity are guarded. | `recordMyTahawyAggregationChoice` loads the exact Referral Tree or Association TAHAWY reward and its paired minor-unit amount, then currently calls runtime `getCurrencyMinorDigits(source.currency)` before writing the claim. Migration 0152 enforces exact held source and beneficiary. | Claim captures a digits value but no immutable registry release ID. The digits are resolved at claim time from runtime Intl, not proven to be the source-time definition. A claim/reversal must not substitute current runtime metadata for historical provenance. |
| Referral Tree reward | Migration 0071 adds TAHAWY amount to the existing reward; reward row has currency and amount_minor but no release identity. | Fulfillment/settlement paths create reward facts from allocation and settlement evidence; aggregation choice later references the reward. | Source-time digits/release are not persisted on the reward. A Referral Tree partial-reversal writer must first receive the immutable source tuple through a reviewed additive migration; it cannot infer it from a later claim. |
| Association reward | Migration 0069 stores TAHAWY amount and currency; paired minor-unit projection is `association_pool_rewards`. Migration 0157 keeps terminal transition fail-closed unless paired controls exist. | Fulfillment creates paired Association minor-unit and TAHAWY rows in one batch; aggregation claim resolves the pair by order/allocation/merchant/currency. | Neither side currently proves an immutable currency-definition release. Keep 0157 fail-closed; any future compensation must preserve both projections and one atomic transition/readback. |
| Transaction Referral | Transaction reward persists amount_minor/currency and route/beneficiary evidence; no corresponding TAHAWY claim source family is enabled by migration 0072. | `referral-settlement-writer.ts` persists reward, route-role/path evidence, reserve reclassification, destination and audit/readback in its settlement batch. | Requires a distinct source-family compensation contract. Do not reuse Referral Tree's one-row TAHAWY bridge or infer route contribution from aggregate amount. |
| Budget Surplus / reserve | Currency and minor-unit amounts are stored in separate surplus/reserve facts; TAHAWY surplus has its own ledger. | Fulfillment and referral settlement reconcile reserve, rewards and surplus projections. | These are distinct destinations, not beneficiary entitlements. A source reversal must preserve bucket conservation and cannot silently reverse or merge surplus. |

### Concrete implementation boundary

1. The current EGP-only product/order writer is intentionally unchanged. `getCurrencyMinorDigits` remains a runtime Intl helper used in selected reporting/claim paths; it is not a substitute for an activated immutable registry release.
2. The source tuple required for future financial roots is `(currency, minor_digits, currency_definition_release_id)`. It must be captured at the source write and copied unchanged to descendants. Missing legacy provenance remains explicitly unknown; never backfill by assuming today's EGP definition.
3. Migration 0072's claim snapshot is not sufficient source provenance: it records a runtime-derived digits number without a registry release identity, and the reward source rows themselves do not carry that release identity.
4. Referral Tree is the only currently claimable source family suitable for a first source-specific bridge study, but production reversal remains blocked until its source-time tuple and actor/source-owner authorization are both established.
5. Association remains independently blocked by paired projection and migration 0157. Transaction Referral remains route-evidence dependent. Component accruals, reserves and surplus remain dependent/control projections, not generic reversal roots.

### Required next evidence before a production migration

- Complete an exact writer/read consumer inventory for every currency-bearing table and every insert/update path, including direct SQL test fixtures and historical backfill boundaries.
- Obtain the original SIX List One bytes and integrity evidence, resolve commercial reuse/licensing scope, classify exclusions, and prepare a reviewed internal release proposal. SIX selection is an approved evidence direction only; no registry release or activation exists.
- Preserve existing EGP-only runtime behavior until a separate explicit release activation. No migration may fabricate `egp-v1` as a real activated registry row.
- Define the authenticated actor contract and server-derived source ownership/beneficiary checks separately from settlement authorization.
- Only after those gates, design additive source-time provenance columns and migration-compatible guards, then test legacy NULL behavior versus new-write fail-closed behavior across every affected fixture.

**Disposition:** static branch-head reconciliation only. No production migration, registry row/release, activation, source record, ledger, API writer, payout, reserve release, FX conversion, deployment or merge was changed. No test execution is claimed by this inventory update.


## 2026-11-09 — TAHAWY aggregation claim writer and context-key follow-up (exact inspected head: 04a6e88eb7d31517a313770dd5265956bb074f43)

A focused read of `src/lib/api/commerce.functions.ts` and `src/lib/commerce/tahawy-aggregation.ts` confirms the following additional implementation details:

- `recordMyTahawyAggregationChoice` derives the source reward, beneficiary, amount, currency, and minor-unit amount server-side. It rejects non-owned, malformed, non-fulfilled, or non-held source rewards. The currently enabled route is only the non-issuing `swenetr_threshold` claim; direct live-currency settlement is rejected, and the response keeps issuance and live settlement disabled.
- The writer still derives `source_minor_digits` by calling runtime `getCurrencyMinorDigits(source.currency)` at claim time. The source query does not read source-time digits or a currency-definition release ID from the Referral Tree or Association reward. Therefore the persisted claim digits are a claim-time runtime observation, not proof of the source reward's historical definition.
- The idempotent replay identity is account + route choice + source family + source entitlement ID. On replay it returns the stored amount/currency/digits; it does not reconstruct source-time precision provenance. This is consistent with a claim-choice ledger, but does not close the provenance gap.
- `summarizeTahawyAggregationByCurrencyContext` groups entries by `source_currency:source_minor_digits`. The grouping key has no currency-definition release ID, so two definitions with the same code and exponent would currently be indistinguishable in this summary. No FX is performed, and the API marks the planned denomination as unreconciled, threshold choice false, and issuance/settlement/trading disabled.

### Consequences and required guardrails

1. Do not add release identity only to the claim row and call the source problem solved. The immutable tuple must originate on the reward/source row and be copied unchanged into the claim and every descendant.
2. When release identity is introduced, extend TAHAWY currency-context grouping keys and API result shapes to include it; same currency + same exponent + different release must remain separate contexts.
3. Preserve the current non-issuing and non-settling behavior. No route activation, denomination reconciliation, FX, or historical inference is authorized by this audit.
4. Before any schema work, finish the wider writer/read-model/fixture matrix and close the SIX source-byte/integrity and licensing gates already recorded above.

**Disposition:** static code inspection only. No local tests were run. No schema, migration, writer, endpoint, claim, ledger, balance, payout, reserve release, FX conversion, deployment, or merge changed. The inspected head's CircleCI status was `ci/circleci: verify = success`; that result applies only to SHA `04a6e88eb7d31517a313770dd5265956bb074f43`.


## 2026-11-09 — exact PR-branch writer contract refresh

The current source and migration reads confirm the precision-provenance gap at each financial boundary:

1. **Product writer:** `createProduct` accepts a major-unit price, converts using a hard-coded two digits, and inserts `currency='EGP'`. The product row has no persisted `minor_digits` or currency-definition release ID in the writer contract. This is consistent with the current EGP-only commerce gate, but it is not a versioned currency-definition snapshot.
2. **Order writer:** `placeOrder` reads the product's `price_minor` and `currency`, calculates unit/total/commission-basis minor values, and snapshots those plus currency to `orders`. It does not snapshot minor digits or a currency-definition release ID. Its product/order idempotency checks preserve request/order facts but cannot recreate the absent precision-release provenance.
3. **Commission allocation writer:** fulfillment copies the order currency and gross/commission component minor values into `commission_allocations`, and snapshots the 250bp rate/version. Migration 0151 correctly keeps the commission-rate snapshot distinct from the 50/20/20/10 split-rule version and preserves historical 100bp defaults. It does not add currency precision or definition-release provenance to allocation rows.
4. **TAHAWY aggregation claim writer:** migration 0072 persists `source_currency` and `source_minor_digits`, and its compensating reversal trigger compares those fields. It has no currency-definition release ID. The API claim path still derives digits at claim time using the runtime currency-digit resolver; this is not source-time provenance copied from the immutable entitlement.
5. **Source terminal bridge:** migrations 0079/0080 protect claimed-source compensation and terminal immutability. Migration 0157 blocks Association TAHAWY reversal without paired minor-unit and TAHAWY controls. None of these migrations supplies the missing precision-release identity or a complete production partial-reversal writer.

### Consequence / implementation gate

The pure `validatePartialLedgerReversal` helper expects a `currencyDefinitionVersion` string, but the reviewed product→order→commission→TAHAWY production writer chain does not persist or propagate an approved release identity. The helper is not evidence that production source rows can satisfy this contract. Do not substitute the currency code, current runtime digits, `Intl` output, or an unapproved synthetic version for an immutable release ID.

No schema or application change is authorized by this inventory. Before a production writer can be designed, the project needs a reviewed, licensable currency-definition source artifact and explicit approval of a versioned release identity; then a migration plan must preserve legacy rows as provenance-unknown and propagate the tuple `(currency, minor_digits, currency_definition_release_id)` from source creation into every descendant. Existing historical values must not be rewritten or inferred from current EGP settings.


## 2026-11-09 — exact financial descendant schema and lineage matrix

**Inspected head:** `661919e11280c526847d0722115aab8e78e9b4e9`. Static inspection of migrations `0002`, `0005`, `0063`, `0064`, `0068`, `0069`, `0071`, `0072`, `0122`, `0148`, and `0150`, plus guards `0032`, `0042`, `0062`, `0151`, and `0156`.

### Root lineage

| Record | Persisted money/precision facts | Parent relationship | Provenance conclusion |
|---|---|---|---|
| `products` | `price_minor`, `currency` | Product/listing root | No `minor_digits` or currency-definition release. Current product writer remains EGP + hard-coded 2 digits. |
| `orders` | `unit_price_minor`, `total_minor`, `commission_basis_minor`, `currency` | Product + seller/fulfillment snapshot | Migration 0062 freezes commercial snapshot facts, including currency, but does not freeze precision exponent or definition release. |
| `commission_allocations` | `gross_minor`, `commission_minor`, component minor amounts, `currency`; later rate bps/version | One allocation per order | It is the immediate monetary parent for commission descendants, but has no precision tuple. Commission rate version from 0151 is an independent policy dimension, not currency provenance. |

### Financial descendants and evidence-only children

| Table | Amount/currency schema | Monetary role and required lineage |
|---|---|---|
| `association_pool_rewards` | `amount_minor`, `currency` | Minor-unit Association beneficiary entitlement; must inherit exact allocation tuple. Existing pool-cap and allocation/currency guards remain. |
| `commission_reserves` | `amount_minor`; **no currency column** | Held amount is scoped by `allocation_id`; currency must be resolved only through that exact allocation. Do not add or infer an independent currency fact that can diverge from its parent. |
| `budget_surplus_entries` | `amount_minor`, `currency` | Separate surplus destination, tied to allocation; must match the allocation's complete tuple and preserve its own reason/bucket identity. |
| `referral_tree_rewards` | `amount_minor`, `currency`, plus `amount_tahawy` added by 0071 | Aggregate beneficiary entitlement and only financial target for its multiple path-contribution evidence rows; inherit allocation/order precision tuple. |
| `transaction_referral_rewards` | `amount_minor`, `currency` | Aggregate merchant beneficiary entitlement; route participant rows are evidence only, not separate monetary destinations. |
| `commission_referral_settlements` | `currency`; settlement header, no amount column | Must match allocation and order tuple; it authorizes/reconciles a settlement batch but is not itself a beneficiary amount. |
| `commission_reserve_reclassifications` | `amount_minor`, `currency` | Append-only reserve-to-destination evidence; must match allocation and settlement tuple, and exact destination amount. |
| `referral_tree_reward_path_contributions` | `amount_minor`, `currency` | Monetary attribution evidence whose aggregate must reconcile to its single `referral_tree_rewards` parent. Not a second payout or independent reversal root. |
| `transaction_referral_reward_route_participants` | No amount or currency | Role/hop attribution only. Keep linked to reward/settlement/allocation; do not manufacture an amount or precision column. |
| `commission_component_accruals` | `amount_tahawy` exact digit string, `currency` | Component-level TAHAWY accrual anchor; preserve exact string arithmetic and inherit source currency definition from allocation. Not a beneficiary payout row. |
| `association_reward_tahawy` | `amount_tahawy` exact digit string, `currency` | TAHAWY side of paired Association entitlement; must remain atomically paired with `association_pool_rewards` and use same source tuple. |
| `budget_surplus_tahawy_entries` | `amount_tahawy` exact digit string, `currency` | Separate TAHAWY surplus destination; retain exact string semantics and source allocation lineage. |
| `tahawy_aggregation_book_entries` | `amount_tahawy`, optional `source_amount_minor`, `source_currency`, `source_minor_digits`, optional FX snapshot context | Claim/reversal fact; currently records claim-time runtime digits but no definition-release ID. Must copy the tuple from the original eligible source, not independently resolve it. |
| `exchange_rate_snapshots` / `currency_conversions` | Rate pair and conversion amounts; conversion stores source/target digits | Rate/conversion evidence; both currency-definition releases must be bound to the exact snapshot/conversion. Existing rule/idempotency/settlement guards remain. |
| `gold_reference_price_snapshots` / `gold_reference_conversions` | Gold price snapshot stores currency + minor digits; conversion binds source/target snapshots | Both price snapshots need release identity; conversion inherits and validates each side through its exact snapshot. |

### Cross-table invariants and migration design consequences

1. Product → order → allocation is the authoritative lineage. The tuple `(currency, minor_digits, currency_definition_release_id)` must be captured at product/listing creation for new products, copied to the order's immutable commercial snapshot, and copied to the allocation. If product currency policy later changes, existing product/order snapshots must not be rewritten; future order behavior must be explicitly defined without altering historical facts.
2. Every monetary descendant with its own currency field must match the exact parent allocation tuple. `commission_reserves` is the exception: it has no currency field and must inherit through `allocation_id`; adding duplicate currency/precision facts there is not required unless a separately justified read/query contract demands it.
3. Multi-parent records must prove both links, not just a currency string: settlement header and reserve reclassification must match allocation + order + reserve; path contributions must match aggregate reward + settlement + allocation; TAHAWY Association rows must match both paired ledgers; FX/gold conversion rows must match their exact immutable source/target snapshots.
4. Amount-free route-role evidence and non-monetary attribution records should not receive synthetic precision columns. Their required control is an immutable FK/identity link to the monetary parent and its snapshot.
5. Exact-string TAHAWY values must remain TEXT and be processed with BigInt/exact arithmetic in application code. Do not use SQLite `SUM` on TAHAWY strings or JavaScript `Number` for arbitrary-precision balances.
6. Existing source and child rows with missing precision-release provenance remain `unknown`. No EGP/two-digit or current Intl-derived backfill is permitted. New writes must fail closed until an approved release is provisioned and the exact tuple can be captured.
7. Preserve the existing order snapshot immutability (`0062`), Association pool conservation (`0032`), allocation/currency consistency (`0042`), reserve settlement caps and destination checks (`0122`), path-to-aggregate conservation (`0148`), commission rate snapshot (`0151`), and terminal source fail-closed guards (`0156`/`0157`). Precision provenance is additive; it must not weaken or replace these controls.

**Disposition:** schema/guard inventory only. This entry clarifies the reserve's inherited currency lineage and separates aggregate monetary entitlements from attribution-only route evidence. No schema, migration, writer, read model, registry data, ledger, financial balance, test, payout, reversal, deployment, or merge was changed.


## 2026-11-09 — conversion writer, retry payload, and TAHAWY FX helper recheck

Static inspection of `currency-conversion-writer.ts`, `currency-conversion-idempotency.ts`, `tahawy-aggregation.ts`, `tahawy-fx-conversion.ts`, and `createOrderReportingConversion` in `commerce.functions.ts` adds these exact writer-level findings:

1. `createOrderReportingConversion` reads a fulfilled order's `total_minor` and `currency`, then reads an `exchange_rate_snapshots` row containing only ID, source/target currency, rate and scale. It derives both exponents using `getCurrencyMinorDigits` at conversion time. The order query does not load an immutable source precision tuple, and the FX snapshot query does not load a target currency-definition release.
2. `persistCurrencyConversion` re-reads the FX snapshot pair/rate, independently resolves both exponents again from runtime Intl, rejects a caller precision that differs from runtime metadata, and inserts source/target digits. Its exact readback/retry projection includes amounts, currency codes, digits, rounding rule and arithmetic rule version, but no currency-definition release IDs. Thus it protects replay consistency for the runtime-derived values without proving their authoritative source release.
3. `CurrencyConversionPayload`, `ExistingCurrencyConversion`, and `resolveCurrencyConversionRetry` include both digits in immutable payload equality but have no source/target definition-release fields. Any additive schema rollout must extend the payload, DB read projection, insert, exact readback, and retry equality together; adding columns only to SQL would leave the application replay contract incomplete.
4. `summarizeTahawyAggregationByCurrencyContext` currently keys groups by `${source_currency}:${source_minor_digits}`. It must add release identity to both the key and output shape so same-code/same-digit values from distinct releases cannot be merged.
5. `tahawy-fx-conversion.ts` is a pure arithmetic helper. Its inputs accept source/target digits without definition-release identities; `convertTahawyExact` returns a fractional numerator/denominator that must be carried without loss if ever persisted. The bounded scan of the inspected API module did not identify a production persistence caller for this helper. Do not infer that it is an activated FX workflow or connect it to balances/settlement; any future caller needs immutable source/target release evidence, frozen FX quote evidence, exact remainder persistence, and separate authorization/legal gates.

**Disposition:** exact code-path inspection only. Reporting conversion remains reporting-only; settlement remains blocked by migration 0052. No FX conversion, TAHAWY conversion, persistence, migration, API change, claim, payout, or financial movement was performed. The absence of a caller is limited to the inspected API module and is not a repository-wide negative proof.


## 2026-11-09 — SQLite/D1 test and fixture provenance audit

**Inspected test files at the PR head:** `tests/schema.test.ts`, `tests/migration-historical-backfill.test.ts`, `tests/currency-minor-units.test.ts`, `tests/major-to-minor-units.test.ts`, `tests/currency-conversion-writer.test.ts`, `tests/currency-conversion-idempotency-sqlite.test.ts`, `tests/fx-conversion-evidence.test.ts`, `tests/gold-reference-conversion.test.ts`, `tests/tahawy-aggregation-context-integrity.test.ts`, and `tests/commission-reserve-partial-reversal-sqlite-prototype.test.ts`.

### Confirmed test coverage and its boundary

1. `schema.test.ts` applies every numbered migration to a fresh in-memory SQLite database before exercising direct inserts/updates. Its product/order/allocation fixtures still create currency-bearing records without any currency-definition release or precision snapshot fields; this is expected against the current schema, but it does not validate the proposed provenance contract.
2. `migration-historical-backfill.test.ts` explicitly proves legacy rows survive later migrations, including preserving a legacy aggregate referral allocation rather than inventing v2 subcomponents, and adding legacy `amount_tahawy='0'` where specified. It does not prove a currency precision/registry release for those historical rows. Future precision migration tests must assert old rows remain explicitly unknown/null and are never backfilled from current runtime metadata.
3. `currency-minor-units.test.ts` deliberately delegates precision to runtime `Intl` (`USD=2`, `JPY=0`, `KWD=3`). `major-to-minor-units.test.ts` verifies arithmetic for caller-supplied exponents. Neither test establishes immutable source-time provenance.
4. `currency-conversion-writer.test.ts` and `currency-conversion-idempotency-sqlite.test.ts` exercise real migrations plus SQLite writer/retry guards, but their fixtures insert FX and gold snapshots without definition-release IDs. They cover rate pair, amount, digits, rule version, immutable evidence and replay; they do not yet cover release identity in payload equality, readback, triggers or gold snapshot pairing.
5. `tahawy-aggregation-context-integrity.test.ts` seeds products/orders/allocations and claim rows using currency + `source_minor_digits`; it verifies claim/source context and terminal/reversal behavior but does not assert a source currency-definition release. Its grouping tests therefore need an additional same-code/same-digit/different-release case when the schema contract is implemented.
6. `commission-reserve-partial-reversal-sqlite-prototype.test.ts` has a disposable, hand-written schema with `currency_definition_version` and tests source/reversal tuple matching. This is useful proof of a possible invariant only; it is not a production migration, has no authoritative registry table/FK, and its fixture default `egp-v1` is not evidence of an approved EGP release. Do not cite it as production coverage or copy its placeholder release into live records.
7. `fx-conversion-evidence.test.ts` and `gold-reference-conversion.test.ts` cover quote freshness, source validity, arithmetic, timestamps and malformed input in pure helpers. They do not prove database-level currency-definition provenance.

### Required future test additions, in dependency order

- Registry release ingestion/validation: immutable release identity, source artifact hash, effective date, exact currency code and exponent; reject unknown, duplicate-conflicting, malformed, unreviewed or inactive definitions. Tests must use a reviewed fixture artifact and must not pretend a fabricated fixture is official SIX data.
- Product → order → allocation snapshot propagation: create under release A, activate release B later, prove the existing product/order/allocation retain A and new eligible snapshots use B under the explicitly approved product-price policy.
- Every monetary descendant: DB triggers reject mismatched currency, exponent or release against exact allocation parent; amount-free audit/route evidence remains amount-free.
- FX/gold: release IDs are immutable on snapshots; conversion source/target release IDs must match their exact FX/gold snapshots; idempotent retry with a different release must conflict even when currency code and exponent are identical.
- TAHAWY: claim/reversal context copies the source entitlement's release, not current runtime Intl; aggregation groups include release ID; legacy rows with unknown release fail closed for precision-dependent compensation.
- Migration compatibility: run the complete migration chain on pre-provenance fixtures and assert all legacy source/descendant rows remain readable and unknown, with no guessed default release.
- D1 parity: repeat the SQLite guard scenarios against the supported D1 batch/readback path, including rollback on any parent tuple mismatch and retry races.

**Disposition:** test-source inspection only; none of these new tests was authored or executed in this subtask. No schema, application code, financial data or test file changed.


### Additional order, fulfillment and settlement fixture audit

A second bounded pass inspected `tests/order-placement-stock-claim.test.ts`, `tests/order-fulfillment-idempotency.test.ts`, `tests/order-merchant-consistency.test.ts`, `tests/order-stock-safe-integer-migrations.test.ts`, `tests/included-price-commission-basis-migration.test.ts`, `tests/d1-batch-readback.test.ts`, `tests/tahawy-currency-context-reversals.test.ts`, and `tests/referral-settlement-writer-sqlite.test.ts`.

- `order-placement-stock-claim.test.ts` builds a minimal hand-written SQLite schema with `products.currency` defaulting to `EGP`; it tests stock claim/idempotency mechanics, not production schema or currency-definition provenance. Treat it as an isolated behavior fixture.
- `order-fulfillment-idempotency.test.ts`, `order-merchant-consistency.test.ts`, `order-stock-safe-integer-migrations.test.ts`, and `included-price-commission-basis-migration.test.ts` apply the real migration chain and exercise order/allocation snapshots, fulfillment and numeric guards. Their fixtures carry currency strings/minor amounts but no source precision/release tuple. They will need to be extended rather than replaced so existing idempotency, order consistency, commission basis and safe-integer assertions remain intact.
- `referral-settlement-writer-sqlite.test.ts` uses the real migration chain and a SQLite-backed D1-compatible adapter for the production settlement writer. It currently proves settlement atomicity/readback behavior, not currency release propagation. A future provenance change must extend this writer test with allocation/order tuple match and mismatch cases.
- `d1-batch-readback.test.ts` is a generic batch acknowledgement/reconciliation helper test and contains no currency-specific database fixture. It is not D1 parity coverage for provenance guards.
- `tahawy-currency-context-reversals.test.ts` currently proves isolation by currency + exponent. It needs a case where currency and exponent are equal but definition-release IDs differ, proving that claims and reversals cannot net across releases.
- `referral-settlement-snapshot.test.ts` tests ancestry/route attribution serialization, not a monetary currency snapshot. Do not add precision to this non-monetary snapshot unless a concrete amount-bearing contract is introduced.

**Updated test coverage conclusion:** the repository has substantial SQLite migration-chain tests and selected SQLite-backed writer adapters, but no observed test currently proves the end-to-end product → order → allocation → descendant currency-definition release tuple, nor its D1 trigger/readback parity. The exact fixture list above is a migration acceptance-test backlog, not evidence that production data has already been migrated.


## 2026-11-09 — TAHAWY claims, Association rewards and reserve-settlement fixture audit

Inspected `tests/tahawy-aggregation-book.test.ts`, `tests/tahawy-claim-source-context.integration.test.ts`, `tests/tahawy-partial-compensation-legacy-bridge.test.ts`, `tests/commission-reserve-terminal-states.test.ts`, `tests/referral-reserve-reclassification-migration.test.ts`, `tests/referral-settlement-attribution-sqlite.test.ts`, `tests/referral-settlement-sql.test.ts`, `tests/referral-settlement-tahawy.test.ts`, and `tests/transaction-referral-target-migration.test.ts`.

- The TAHAWY aggregation-book and source-context integration tests apply actual migration SQL and seed claim entries with `source_currency` + `source_minor_digits`. The claim/source guards compare the current source tuple, but the schema and fixtures have no currency-definition release ID. Both Referral Tree and Association TAHAWY source cases are represented; the Association minor/TAHAWY rows are paired in fixtures by allocation/order/merchant context, but no durable explicit pair identifier or exact minor amount snapshot is established by this test coverage.
- `tahawy-partial-compensation-legacy-bridge.test.ts` explicitly checks that legacy reward tables do not have `minor_digits` columns. This is an important anti-drift assertion: do not add guessed digits directly to legacy reward rows. Extend the source/parent contract with an authoritative tuple instead. Its test-only partial bridge must remain clearly separated from production migration behavior.
- `commission-reserve-terminal-states.test.ts` applies the migration chain and exercises real reserve, allocation, FX conversion and settlement constraints. Reserve rows are inserted using `allocation_id` and no duplicated currency/digits; settlement headers carry currency and triggers validate against allocation/order. Future precision tests should preserve this inheritance model and add the immutable release to the authoritative parent linkage, not invent a reserve currency column.
- `referral-reserve-reclassification-migration.test.ts` tests the derived `commission_referral_reserve_balances` view and rejects mismatched settlement currency/order/allocation. The view remains derived and must not become a second independent precision-bearing ledger.
- `referral-settlement-attribution-sqlite.test.ts` tests verified route/ancestry attribution and reserve-linked settlement using real migrations; it verifies currency and allocation context but not precision release identity. `referral-settlement-sql.test.ts` asserts bulk insert column contracts for financial reclassification rows; update its expected contract only when the migration introduces the authoritative release fields.
- `referral-settlement-tahawy.test.ts` is plan/helper-level and does not itself prove persistence provenance. `transaction-referral-target-migration.test.ts` covers target semantics rather than currency provenance.

### New required acceptance cases

1. A TAHAWY claim for an Association or Referral Tree entitlement must copy the exact source allocation's currency definition release; mismatch or unknown release must fail closed.
2. A claim and its reversal with identical currency/exponent but different release IDs must be rejected; same-release exact replay remains idempotent.
3. Association minor and TAHAWY compensation must be paired to the same allocation/source identity with exact snapshot equality and independent cumulative caps; no implicit pair may be inferred from approximate merchant/order coincidence.
4. Reserve balance view must derive its release tuple from allocation joins; reserve reclassification and settlement rows must match the allocation tuple, while amount-free audit evidence remains amount-free.
5. Legacy rows lacking release provenance remain explicitly unknown; no current-runtime fallback or synthetic `minor_digits` column on legacy reward tables.

**Disposition:** static source inspection and documentation only. No tests run or changed, no migrations or production writers changed, and no financial state modified.


## 2026-11-09 — Historical migration and TAHAWY aggregation edge-case audit

Reviewed `tests/migration-historical-backfill.test.ts`, `tests/tahawy-currency-context-reversals.test.ts`, `tests/tahawy-aggregation-context-integrity.test.ts`, and `tests/tahawy-claim-source-context.integration.test.ts` against the migration chain.

### What existing tests actually establish

- `migration-historical-backfill.test.ts` runs migrations incrementally against pre-existing rows. Migration 0064 preserves the legacy aggregate referral share and leaves v2 component splits at zero/null rather than inventing historical subcomponents. Migration 0071 adds `referral_tree_rewards.amount_tahawy` with compatibility value `'0'` while preserving the historical minor entitlement and evidence fields; it does not establish historical TAHAWY value or currency precision provenance. These tests are useful precedent for explicit unknown/compatibility states, not a license to reinterpret `'0'` as a proven historical conversion.
- `tahawy-aggregation-context-integrity.test.ts` applies the full migration chain and tests source beneficiary ownership, exact source minor amount/currency, fulfilled order, source family, held/terminal status, FX snapshot existence and exact reversal matching for minor digits. It has no release identity field or same-code/same-exponent/different-release case.
- `tahawy-claim-source-context.integration.test.ts` applies selected production migrations to a focused source fixture schema. It covers both Referral Tree and Association claim source context, including null/mismatched source minor amount, currency, beneficiary, order state and terminal transitions. It does not prove the entire production schema or source-release provenance because several source tables are intentionally focused fixture definitions.
- `tahawy-currency-context-reversals.test.ts` is a pure helper test: it separates currency and exponent contexts but not release identity. Extend the aggregation grouping key and test contract with release identity when the schema/payload migration is approved; preserve compatibility for explicitly unknown historical release values without merging them with a known release.

### Migration acceptance constraints refined

1. A compatibility `'0'` added to a legacy TAHAWY column is a migration sentinel/default, not evidence that the historical economic entitlement was zero or converted at a known precision. Preserve the original minor entitlement and label the TAHAWY provenance as unknown where appropriate.
2. Historical aggregate commission rows whose v2 subcomponents remain null/zero must not be split retrospectively using current policy percentages.
3. New claims must copy an immutable release identity from the source allocation/entitlement; historical claims with no such identity remain unknown and must not be made eligible for release-dependent compensation by substituting current Intl metadata.
4. Aggregation must distinguish known release A, known release B and unknown legacy context even when currency code and exponent happen to match.
5. Existing exact reversal, beneficiary ownership, order fulfillment, held-source, source-family and FX snapshot guards remain conjunctive predicates; adding release checks must not replace or weaken them.

**Disposition:** migration/test source inspection and documentation only. No tests executed or changed; no schema or production code changed.


### Source-code and migration-trigger review: TAHAWY release-key gap

A focused source review of `src/lib/commerce/tahawy-aggregation.ts` and migrations `0072_tahawy_aggregation_book.sql`, `0074_tahawy_aggregation_fx_snapshot_consistency.sql`, and `0079_tahawy_source_reversal_requires_compensation.sql` confirms the following implementation-level gap:

- `summarizeTahawyAggregationByCurrencyContext` validates currency and exponent, then groups on exactly `${source_currency}:${source_minor_digits}`. Two distinct registry releases with the same currency code and exponent are therefore currently merged into one aggregation context.
- Migration 0072 makes `source_currency` and `source_minor_digits` NOT NULL and its reversal trigger compares currency, digits, amount, source identity, FX metadata and policy version exactly. There is no release identity in the book row or exact reversal predicate.
- Migration 0074 validates FX snapshot ID, source currency, rate source and effective timestamp, but it does not bind a currency-definition release or precision tuple to the FX snapshot.
- Migration 0079 correctly requires a compensating reversal before a claimed Referral Tree or Association TAHAWY source can enter reversed state. This guard must remain intact when release equality is added.

**Migration design constraint:** adding a nullable release-identity column to preserve historical rows as explicitly unknown is a plausible additive compatibility strategy, but it is not sufficient by itself. New production claims must be required to carry a verified release identity from the authoritative source allocation; a new claim must not be allowed to masquerade as a legacy unknown. Reversal equality must compare release identity with null-safe exact semantics, and known/unknown contexts must never net together. The aggregation helper's input/output contract and grouping/sorting key must include release identity (including an explicit unknown bucket only for legacy reporting). FX snapshot/retry equality must independently bind source and target release IDs. All existing 0072/0074/0079 predicates remain required.

**Not yet resolved:** whether the release ID should be a canonical immutable registry-release primary key or a composite `(registry_id, release_version, artifact_hash)` foreign key; whether a currency definition's effective interval must be stored directly in each snapshot or resolved via immutable release membership; and the exact policy for old TAHAWY claims whose release is unknown. These require registry/legal and financial-policy gates before schema implementation.


## 2026-11-09 — Actual local D1 / Worker harness boundary audit

Inspected `scripts/test-d1-local.sh` and `docs/REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md` at the exact PR head.

- `scripts/test-d1-local.sh` is safely pinned to Wrangler local mode, a test-only database name and a zero UUID placeholder. It applies migrations twice, checks the migration ledger, then smoke-checks selected current tables/columns/views/triggers. It does **not** currently assert any currency minor-digit or definition-release schema because those fields/registry tables do not exist yet. It is migration/schema smoke coverage, not source-tuple propagation coverage.
- The built-Worker HTTP/RPC suite uses a disposable local D1 database and verifies actual persisted order/fulfillment/referral-routing behavior. The documented covered cases focus on stockout routing, checkout/fulfillment, authorization, idempotency and race/retry outcomes. They do not exercise a product→order→allocation→monetary-descendant currency-release tuple, TAHAWY release-aware claim/reversal, or FX/gold source/target release binding.
- SQLite migration-chain tests and the local D1 migration smoke script must not be described as equivalent to the actual Worker/D1 tuple integration gate. All three layers have distinct evidentiary roles: pure/helper tests, SQLite migration/writer tests, and built-Worker HTTP/RPC tests with persisted local D1 readback.

### Required Worker/D1 acceptance suite after the coordinated migration is approved

1. Build the real Worker and create a product through RPC using an owner-activated test registry release; assert persisted `currency_minor_digits` and `currency_definition_release_id`.
2. Place an order through RPC while racing a product price/definition update; prove the stock compare-and-swap either captures the complete old tuple or rejects/retries, never a mixed tuple. Verify idempotent replay returns the exact tuple.
3. Fulfill through RPC and read back allocation, reserves, Association, Referral Tree, Transaction Referral, Budget Surplus and component accruals. Assert each amount-bearing descendant inherits the exact allocation tuple; reserve balance view derives it from allocation; amount-free audit/route rows remain amount-free.
4. Attempt direct SQL inserts/updates with missing, wrong-exponent, wrong-release, or same-code/same-exponent/different-release values at each parent/child boundary; assert database triggers reject them and no partial batch writes survive.
5. Exercise referral settlement, TAHAWY claims and exact reversals only where the relevant production writer exists and remains authorized; verify source allocation release identity, exact retry/readback and release mismatch rejection. Do not implement a test-only fake production writer as a substitute.
6. Exercise reporting FX and gold snapshot/conversion source/target release matching, exact retry conflict and settlement-purpose rejection. Provider ingestion remains a separate gate and must not be fabricated inside this suite.
7. Seed pre-migration legacy rows and prove they remain unchanged/visible as unknown; assert new precision-dependent paths reject unknown legacy source context without assigning a current release.
8. Repeat the key migration/trigger/readback cases against the supported local D1 emulator, then require CircleCI success on the exact final commit. Do not call local D1 emulator success hosted/production D1 proof.

**Disposition:** harness-source inspection and test-plan refinement only. No test executed or changed, no D1 database was created or mutated in this pass, and no application/schema/financial state changed.


### Exact TAHAWY claim handler source-chain revalidation

A targeted re-read of `recordMyTahawyAggregationChoice` in `src/lib/api/commerce.functions.ts` confirms the following live writer behavior:

- Referral Tree source lookup joins `referral_tree_rewards` to `orders` by order ID, but does not join the exact `commission_allocations` row. Association lookup pairs `association_reward_tahawy` with `association_pool_rewards` by order/allocation/merchant/currency and joins the order, but likewise does not join the allocation to obtain a verified precision release.
- After source ownership, held status, fulfilled order, amount syntax and currency shape checks, the handler calls `getCurrencyMinorDigits(source.currency)` at claim time and writes that runtime result to `source_minor_digits`. This is not source-time precision provenance and conflicts with the approved legacy-unknown fail-closed policy whenever the original order/allocation has no verified tuple.
- Existing claim replay and concurrent retry checks compare account, route choice, source family and source entitlement ID, then return the stored amount/currency/digits. They do not independently verify a source allocation release tuple because neither the source query nor the claim schema currently carries one.
- The Association join's exact order/allocation/merchant/currency pairing is useful evidence but does not establish a durable pair ID or exact release identity; do not treat it as a substitute for the source allocation's authoritative tuple.

**Required coordinated correction:** resolve both source families through their exact allocation and order; require a verified `(currency, currency_minor_digits, currency_definition_release_id)` tuple from that source; persist `source_currency_definition_release_id`; include it in claim readback, idempotency/replay equality and exact reversal matching. If the source allocation lacks verified provenance, reject the new claim rather than reconstructing it from runtime metadata. Preserve the current no-cash-settlement/no-issuance flags and all beneficiary/held/fulfilled/source-amount guards.

**Disposition:** exact source inspection only. No handler, test, migration or financial row changed.


### Base-schema default and product mutability verification

A direct read of migrations `0002_commerce_core.sql` and `0013_product_owner_immutable_after_orders.sql` confirms:

- `products.currency` and `orders.currency` both currently have `DEFAULT 'EGP'`. This is a legacy schema default, not evidence that a row was created under a verified immutable currency-definition release.
- `0013` freezes only `products.owner_id` after order history exists. It does not freeze product price or currency, consistent with the approved prospective-only product-edit rule.
- After future nullable tuple columns are added for legacy compatibility, a database-level `BEFORE INSERT`/new-write guard is required so direct SQL or alternate writers cannot create a new product/order with the tuple omitted and silently inherit NULL. The order insert must also prove exact equality with the product's current tuple; fulfillment must prove allocation equality with the order.
- Do not remove the historical `DEFAULT 'EGP'` in a way that rewrites legacy semantics without a migration review; instead make the new tuple mandatory for new precision-aware writes while retaining NULL for old rows. The code-shape trigger from 0050 remains a shape check only.

**Disposition:** migration-source inspection only. No migration or test changed.


### Product creation → order placement → fulfillment source audit (exact PR head 2026-11-09)

Re-read the executable handlers and effective migrations at `df470ce7961c7d0f42ff8592fdda2101c2f3b5b1`.

**Product creation (`createProduct`)**
- The validator converts the entered major-unit price using a literal exponent `2`; the INSERT writes `currency='EGP'` as a literal. There is no registry lookup or persisted definition release. This is the current EGP-only path and must remain gated; it is not a verified `EGP / 2 / egp-v1` release snapshot.
- No merchant product price/currency edit handler was found in the reviewed `commerce.functions.ts` surface. Migration `0013` only prevents owner transfer after order history; it does not freeze price/currency. The approved prospective-edit policy remains a future requirement, not a currently implemented edit workflow.

**Order placement (`placeOrder`)**
- The initial product read selects price/currency but not exponent/release. The stock CAS checks price, currency, owner, status, stock and canonical product ID; it does not compare precision/release. The order INSERT copies price/currency under `WHERE changes()=1`, but has no precision/release columns to capture.
- Therefore the future order CAS and INSERT must include both `currency_minor_digits` and `currency_definition_release_id` in the exact same atomic snapshot. If product tuple changes after the initial read, the CAS must fail rather than write a mixed order. The idempotency prior-order lookup/readback and `matchesOrderPlacementRequest` path should return and verify the stored tuple, while retries remain bound to the already-created order (not current product metadata).
- Product edits are prospective only: they may update the current product tuple; they must never rewrite existing order snapshots. The product itself must not be frozen merely because historical orders exist.

**Fulfillment (`commission_allocations` and descendants)**
- Fulfillment reads the order's commission basis/currency and writes `commission_allocations.currency` from the order. It also writes `commission_component_accruals.currency`, Association minor/TAHAWY reward currency and other monetary descendants from the same order/allocation context. No exponent/release is selected or persisted by this chain today.
- Future allocation creation must copy the order's exact tuple and be constrained to it. Every amount-bearing child must inherit/validate the exact allocation tuple; amount-free route/audit evidence remains without synthetic precision fields. Existing atomic batch/readback and idempotency conditions must remain intact.

**Database enforcement gap**
- Migration `0062` introduced the order commercial-snapshot guard; `0098` drops and recreates it as the effective final trigger, preserving the commission-basis-only initialization exception. Both current definitions cover currency but not exponent/release. The future migration must extend the effective 0098 definition and preserve the exception only when all new tuple fields remain unchanged.
- `0006` only requires an allocation before fulfillment; it does not enforce allocation currency/precision equality with the order. The future guard must ensure allocation/order exact tuple equality before fulfillment and reject mismatched child rows.
- Existing `products.currency` and `orders.currency` EGP defaults are legacy defaults, not provenance. Future new writes need explicit verified tuple requirements while historical rows remain unknown; do not infer release from defaults or current runtime metadata.

**Disposition:** static source and migration review only. No code, schema, test or financial row changed; no test executed.


### Product/order DB-test coverage boundary revalidation

Focused test-source review of `tests/order-placement-stock-claim.test.ts`, `tests/order-fulfillment-idempotency.test.ts`, `tests/order-stock-safe-integer-migrations.test.ts`, `tests/migration-historical-backfill.test.ts`, `tests/included-price-commission-basis-migration.test.ts`, and `tests/schema.test.ts`:

- The order-placement stock-claim tests mirror the production stale-snapshot CAS and currently cover stale owner, price, currency and canonical identity. They do not include exponent or definition-release fields, so no same-code/same-exponent/different-release race is tested.
- Fulfillment idempotency tests prove a single allocation and terminal transition under retry, but their fixture schema/writer SQL contains currency only. They do not prove allocation/order precision tuple equality or tuple propagation to descendants.
- Safe-integer migration tests validate numeric bounds, not currency provenance. Historical backfill tests intentionally preserve legacy nullable/absent financial facts and do not reconstruct a currency release; retain that no-guess property.
- The schema suite applies the full migration chain and checks migration naming/order, but its seeded product/order/allocation helper creates rows without a precision release tuple. It is migration-chain evidence, not release-provenance evidence.
- The reviewed test files do not provide direct assertions for the effective `trg_order_commercial_snapshot_immutable` guard's complete commercial-field immutability matrix, nor product prospective price/currency edits preserving historical orders. A future test should assert the product can be edited for new orders while the old order/allocation snapshots remain unchanged; direct mutation of the order's tuple is rejected; and order creation with stale precision release fails atomically with stock unchanged.

**Required additions after registry/schema gates:** extend the existing stale-snapshot matrix with exponent and release changes; add order snapshot trigger tests for both new tuple columns and the commission-basis exception; add fulfillment allocation mismatch tests and descendant inheritance; add prospective product-edit/historical-order immutability tests; seed legacy rows before migration and assert release remains unknown. Run these in the real migration-backed SQLite suite and the built Worker/local D1 suite separately.

**Disposition:** test-source review only. No tests modified or executed.


### API-surface direct writer enumeration — commerce tables

A recursive source scan of every `src/lib/api/*.ts` file at the exact PR head found direct SQL writes to the precision-relevant commerce tables only in `src/lib/api/commerce.functions.ts`:

- `products`: create with literal EGP / exponent 2; soft-delete/status; stock decrement at order placement; stock restoration after order cancellation. No direct product price/currency edit writer exists in the reviewed API directory.
- `orders`: placement insert with price/total/commission-basis/currency snapshot; cancellation/acceptance/fulfillment state transitions. Cancellation restores stock only after the guarded order state transition; it does not rewrite commercial fields.
- `commission_allocations`: fulfillment insert, with currency copied from the accepted order.
- Monetary descendants: `commission_component_accruals`, `commission_reserves`, `association_pool_rewards`, `association_reward_tahawy`, and `budget_surplus_entries` are inserted in the fulfillment batch. Their currency values are copied from order/allocation or selected from the allocation; no exponent/release fields currently exist.

This scan is scoped to `src/lib/api/*.ts`; it does not claim there are no additional writers in `src/lib/commerce`, worker bindings or connector-specific code. Those separate writer families (settlement, TAHAWY claims, FX/gold conversion, partial-reversal prototypes) remain tracked in their own inventory sections. The production API write boundary is concentrated in one commerce handler, so a future tuple rollout must update its create/order/fulfillment batch and exact readback as one coordinated change. Stock-only/cancellation writes must not mutate the product's currency tuple or historical order tuple.

**Disposition:** static SQL enumeration only. No source, schema or financial rows changed; no tests run.


## 2026-11-09 — targeted source-time precision writer audit (P0-A)

**Audited source snapshot:** branch `feat/partial-reversal-on-referral-settlement-stack-20261104`, code head `75456fe9a245c0ba7cf07d336ce4d0e850ffa4e6` (the code head at this audit refresh; subsequent commits in this pass are documentation-only).  
**Method:** read-only inspection of `commerce.functions.ts`, currency helper/writer, selected migrations, and the recursive repository tree. No test command was run.

### Confirmed writer-chain findings

1. **Product creation is hard-coded to EGP / 2 digits.** `createProduct` validates the submitted major-unit price with `majorToMinorUnits(price, 2)`, then inserts `price_minor` and literal `currency='EGP'`. The `products` schema stores currency but no `currency_minor_digits` or `currency_definition_release_id`. This is a working EGP-only writer, not a versioned currency registry integration.
2. **Order placement snapshots currency but not precision provenance.** `placeOrder` reads `price_minor,currency`, uses a stock compare-and-swap that rechecks those fields, then inserts `unit_price_minor,total_minor,commission_basis_minor,currency`. It does not read or persist a product precision/release tuple. The idempotent replay query returns amount/currency only. Order immutability guards protect the current commercial snapshot, but there is no precision/release value in that snapshot to preserve.
3. **Fulfillment and commission allocation inherit currency without its definition.** The fulfillment path creates `commission_allocations` with order currency and gross minor units, then component accruals with currency and TAHAWY amounts. Association pool rewards, referral reserve and Budget Surplus rows likewise use order/allocation currency. The reviewed insert paths do not persist source-time minor digits or definition release IDs on these descendants.
4. **TAHAWY aggregation is partially stronger but incomplete.** `recordMyTahawyAggregationChoice` derives source currency and source amount from a held, fulfilled entitlement, then calls `getCurrencyMinorDigits` and stores `source_minor_digits`. Migration 0072 makes that source context immutable and requires exact claim/reversal matching, but there is no `currency_definition_release_id`; a runtime metadata update can therefore make the same currency/digit pair ambiguous across historical releases.
5. **Reporting conversion uses runtime Intl, not a pinned release.** `createOrderReportingConversion` resolves source and target digits through `getCurrencyMinorDigits`. `persistCurrencyConversion` independently resolves them again, compares caller digits, and persists the digits with conversion rule version. It does not persist currency registry release IDs, so it proves runtime consistency at write time, not durable source-version provenance.
6. **No product price/currency edit writer was found in the reviewed `commerce.functions.ts` API module.** The only product update in that module is stock/status handling. This does not prove no other module exists; the repository-wide writer inventory remains incomplete.

### Schema evidence

- Migration 0002 creates `products.price_minor/currency` and `orders.unit_price_minor/total_minor/currency`; no precision/release fields exist there.
- Migration 0050 validates three-letter uppercase currency-code shape only. Its own comment leaves currency support/precision to runtime metadata.
- Migrations 0008/0009/0062/0098 protect order/commission snapshot consistency and immutability, but their protected fields are currency and amounts, not minor digits or a currency-definition release.
- Migration 0018 stores source/target minor digits in `currency_conversions`, but no currency-definition release identity. Migration 0072 stores `source_minor_digits` for TAHAWY aggregation claims but no definition release.
- Migration 0064 creates the Referral Tree and Transaction Referral monetary facts with currency but no precision/release tuple; the reviewed Association and component accrual writers follow the same pattern.

### P0-A disposition and next work

**Confirmed:** the product → order → commission allocation → reward/reserve/surplus chain lacks an immutable source-time precision/release tuple. Current EGP/2 behavior is hard-coded at product creation; other precision-sensitive flows use runtime Intl metadata without a persisted release identity.

**Do not patch one writer in isolation.** The required next deliverable is a coordinated source-of-truth and schema/writer/read-model contract covering:
- product precision/release selection and authorized prospective product edits;
- order immutable snapshot and exact idempotent replay equality;
- commission allocation, reserve, reward, Association, Budget Surplus, component-accrual and settlement descendant inheritance;
- FX conversion source and target release IDs in persistence and replay identity;
- TAHAWY aggregation source release provenance;
- dashboards, reports, and all formatting/read models;
- legacy rows with unknown provenance remaining readable but ineligible for precision-dependent operations.

The owner-approved rule remains: prospective product changes affect new orders only; historical orders and descendants retain their original snapshot. A legacy product with unknown registry provenance must not create a new precision-dependent order until it is prospectively revalidated with trusted currency/release data.

**Acceptance still open:** exhaustive repository-wide writer/read-model trace; authoritative registry source/release/licensing decision; full schema and populated legacy migration compatibility; stale-release CAS rejection; same-currency/same-exponent/different-release isolation; descendant inheritance; exact replay; complete SQLite migration-chain tests; separate Worker/local-D1 and hosted-D1 evidence. No schema, runtime, migration, product, order, reserve, reward, payout, or financial state changed in this audit.


### Read-model follow-up — 2026-11-09

The targeted UI trace found two additional presentation contracts that must be included in P0-A:

- `src/routes/index.tsx` and `src/routes/dashboard.tsx` format product/order minor amounts by dividing by 100 and forcing at most two fraction digits. They do not receive or use a persisted product/order precision tuple. This is only correct for a two-digit currency and is incompatible with zero-, three-, or four-digit currencies.
- `src/routes/developer.tsx` derives display digits from the current runtime `Intl.NumberFormat` metadata and divides by that exponent. It is better than a fixed /100 assumption, but it still does not use the historical release pinned to the source row; future runtime metadata changes could alter the rendering of historical ledger facts.
- The storefront product type and dashboard product/order render paths currently carry amount and currency but not the source-time precision/release identity.

**Read-model acceptance:** every monetary query must return the exact persisted precision/release tuple for its source row (or an explicit unknown legacy state); every formatter must consume that tuple rather than a hard-coded exponent or current runtime metadata. Unknown legacy precision must be displayed as an explicitly unverified/raw amount or otherwise safely labeled, never silently interpreted as EGP/2.

No UI change or test was made; this is a read-only finding.


### Reversal validator naming reconciliation — 2026-11-09 (superseded by release-ID alignment)

`src/lib/commerce/partial-ledger-reversal.ts` and its unit test now use `currencyDefinitionReleaseId`, aligned with the canonical persisted field `currency_definition_release_id`. This is caller-supplied equality context only. The pure helper does not resolve a registry release, authenticate the caller, or prove that the supplied ID is a real owner-approved/activated release. No production schema or writer persists this field yet. Synthetic SQLite/RPC fixtures using `currency_definition_version` remain isolated test contracts, not production schema proposals. Do not introduce parallel version and release-ID columns.


### API contract and test-coverage reconciliation — 2026-11-09

#### API/read-model DTO gaps

- The shared `Product` and `Order` API row types contain `price_minor` / `total_minor` and `currency`, but no source-time minor-digit or definition-release fields.
- `listProducts` and `getMerchantDashboard` select and return product/order amounts and currency only. Storefront and dashboard formatters therefore cannot recover the exact historical precision from their API payloads.
- `getMyTahawyAggregationLedgerStatus` groups by `source_currency + source_minor_digits`, not by a registry release. Same currency and exponent across two registry releases collapse into one display context.
- `recordMyTahawyAggregationChoice` derives precision from current `Intl` metadata and stores `source_minor_digits`; the idempotency replay comparison checks account, route, entitlement type and entitlement ID, but the persisted row does not pin a registry release.
- `createOrderReportingConversion` reads the immutable order currency and resolves both source and target digits at request time. `persistCurrencyConversion` independently resolves runtime digits again, then stores digits and conversion-rule version only. The conversion row is not bound to the order's historical currency-definition release or the target registry release used at conversion time.
- The current schema has no product-edit endpoint in the reviewed API module. Do not treat this as authorization to add a product currency/price mutation endpoint without a separate ownership, audit, and prospective-effective-date contract.

#### Existing test evidence — what it proves and does not prove

- `currency-minor-units.test.ts` covers representative 0-, 2-, and 3-digit runtime currencies plus invalid codes. It tests the current runtime metadata helper, not release pinning or historical replay.
- `currency-conversion-writer.test.ts` and its SQLite companion cover conversion arithmetic/context, idempotency, immutable records and zero-digit conversion scenarios. Their persisted contract contains digits and conversion-rule version, not currency registry release IDs.
- `tahawy-aggregation-book.test.ts` covers immutable source digits and compensation matching, but the schema's source context has no registry release ID.
- `partial-ledger-reversal.test.ts` and its SQLite prototype use synthetic release/version context fields. The pure helper now uses `currencyDefinitionReleaseId`; the SQLite prototype's `currency_definition_version` remains an isolated fixture and does not establish a production currency registry release.
- These are source/test inspections only. No Bun command or test execution is claimed in this audit.

#### Coordinated implementation gates

| Priority | Required contract | Acceptance evidence |
|---|---|---|
| P0-A1 | Authoritative, versioned currency registry with immutable release IDs, provenance/licensing, supported code and exponent policy | Reviewed source/release artifact; deterministic resolver tests; no dependence on mutable runtime ICU for historical facts |
| P0-A2 | Product tuple + prospective authorized edit contract | DB tuple guards; unknown legacy products fail closed for new precision-dependent orders; edit affects new orders only |
| P0-A3 | Immutable order tuple and exact idempotent replay | Order insert matches product tuple; replay compares amount, currency, digits and release ID; old order snapshots unchanged |
| P0-A4 | Exact tuple inheritance by allocations, component accruals, reserves, Referral Tree, Transaction Referral, Association and Budget Surplus | DB guards plus full fulfillment readback and populated legacy migration tests |
| P0-A5 | FX source/target release identity | Immutable snapshots/conversions bind both releases; conversion replay conflicts on release mismatch |
| P0-A6 | TAHAWY source tuple and aggregation grouping | Claims, compensations and status read models preserve/group by source release as well as currency/digits |
| P0-A7 | All money read models and formatters | API DTOs return persisted tuple; storefront/dashboard/owner ledger/report formatters use it; unknown legacy precision is explicit |
| P0-A8 | Reversal payload/schema alignment | Canonical `currency_definition_release_id` used end-to-end; no parallel `*_version` persistence field |

**Sequencing:** P0-A1 must precede all tuple writers. P0-A2/A3 precede order descendants; P0-A4 follows the order contract; P0-A5 and P0-A6 bind their own source contexts; P0-A7 follows persisted tuple availability. P0-A8 must be reconciled before any reversal persistence work. Referral Tree full-schema terminal regression remains a separate required gate after the P0-A dependency is resolved.

**No implementation authorization inferred:** this audit does not select a paid registry provider, approve commercial redistribution, create a currency edit UI, change the EGP-only product writer, backfill legacy release IDs, or authorize any financial movement.


### P0-A1 authoritative registry source research — 2026-11-09

Read-only source review identifies a viable no-subscription primary candidate:

1. **ISO 4217 List One / List Three published by SIX** — SIX states it is the official ISO 4217 Maintenance Agency, and that current and historical currency/fund lists (including minor unit) are made available online free of charge. The SIX page currently records the EUR/BGN transition effective 2026-01-01. This is the strongest candidate for authoritative currency codes, active/historical classification, and ISO minor-unit digits. Sources:
   - https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
   - https://www.iso.org/iso-4217-currency-codes.html
   - List One XML linked from the SIX page; direct browser retrieval rejected the XML content type, so no local artifact/hash has yet been captured.
2. **Unicode CLDR supplemental currency data** — CLDR 49 specification is dated 2026-10-21 and its data files are generally available under the free/open Unicode License v3 (retain required copyright/permission notices). It is useful for localization/display and independent validation, but its specification explicitly says its fraction digits are based on ISO minor units and may deviate where customary practice justifies it. Therefore CLDR/Intl must not silently override the project's financial ledger exponent. Sources:
   - https://www.unicode.org/reports/tr35/dev/tr35-numbers.html
   - https://github.com/unicode-org/cldr/blob/main/common/supplemental/supplementalData.xml
   - https://github.com/unicode-org/cldr/blob/main/LICENSE
   - https://www.unicode.org/copyright.html

**Recommendation for owner review:** use SIX's ISO 4217 current List One as the authoritative source for active currency code + ISO minor unit, and List Three only for historical-code identity; use CLDR only for localized names/symbols and a diagnostic comparison. Separate accounting precision from cash rounding/display policy. Do not include funds, precious-metal codes, or rows with no numeric minor unit in ordinary merchant product currency selection unless a separate product/denomination policy is approved.

**Ingestion/legal boundary:** the source lists are free to access/download, but this research has not established a blanket right to mirror the complete SIX datasets, automate redistribution, or present a commercial feed as a SIX service. Prefer a pinned, reviewed source artifact with URL, retrieval timestamp, effective date, release identifier, content checksum, and change diff; do not add live scraping, cron ingestion, or public republication before a focused terms review. The CLDR license is more explicit for its data files, subject to preserving notices, but CLDR is not the accounting authority.

**P0-A1 remains open:** no source artifact has been imported, no release ID has been minted, and no product currency enablement is approved. This is a source recommendation, not an adopted implementation or an owner-approved business policy.


### Final source-boundary and stale-CAS precision checks — 2026-11-09

- `src/lib/commerce/fx-source-registry.ts` is an allowlist for quote-provider identifiers. Its own contract says it does not authenticate a provider; it is not a currency-code/minor-unit registry and must not be reused as one.
- Existing order-placement stale-stock tests cover price, currency, owner and canonical product identity, but not a currency minor-digit/release tuple. The production stock CAS likewise compares price/currency/owner/canonical identity only. Future P0-A2/A3 must extend both the CAS predicate and stale-snapshot tests to the exact `(currency_minor_digits, currency_definition_release_id)` pair, asserting no stock decrement and no order/event on mismatch.
- Existing order idempotency tests compare current request identity fields; the stored order identity/schema has no precision/release fields yet. The new tuple must participate in replay equality and readback, not only initial insert.
- The two `numerator / 100n` operations in `commission-allocation.ts` and `commission-tahawy.ts` are percentage apportionment over 100 share-weight points, not conversion from major to minor currency units. They are not currency precision bugs and must remain distinct from `/100` money-formatting defects in storefront/dashboard.

This closes the targeted source-boundary review. Static inspection only; no tests were run and no code/schema/financial state changed.


### Source licensing cross-check — 2026-11-09

ISO's current public page expressly permits free-of-charge use of ISO 4217 currency codes, while separately protecting ISO publications/materials. SIX's terms do not expressly grant commercial redistribution of its complete XML dataset. DataHub's PDDL covers only its own transformation, not the underlying ISO lists; its own page flags the upstream reuse terms as unclear. The `freeall/currency-codes` package is MIT as software but pulls SIX XML, so MIT does not clear the source dataset. CLDR files generally carry Unicode License v3, but CLDR fraction digits may deviate from ISO minor units. Recommended safe route: SIX/ISO remains the factual authority; consider a small reviewed allowlist of factual code/numeric/minor-unit rows for explicitly supported currencies, subject to legal review. CLDR may be used separately for localization/cash-display metadata, never as ledger precision authority. No import, release, activation, or code change made.


### Full commerce API and owner-ledger precision trace — 2026-11-09

This pass inspected the exact PR branch source at `4ad3aebe832dbd0c2f906291568a38925d434a23`.

- `Product` and `Order` API row types carry amount fields and `currency`, but no `currency_minor_digits` or `currency_definition_release_id`.
- `listProducts` and `getMerchantDashboard` select and return product prices/currencies without precision provenance. `placeOrder` reads the product's price/currency, then its stock CAS predicate rechecks owner, price, currency, canonical product identity and stock, but no precision/release tuple. Its idempotent replay returns amount/currency and validates request identity, but has no immutable precision/release tuple to compare.
- `src/routes/index.tsx` and `src/routes/dashboard.tsx` both divide minor amounts by 100 and cap formatted fractions at 2. This misrenders currencies with 0, 3 or 4 ISO minor digits. Do not just replace the divisor with runtime Intl: the correct formatter must receive the exact source-row snapshot tuple.
- `getOwnerBudgetSurplusLedger` returns monetary entries and totals grouped only by currency/bucket. `src/routes/developer.tsx` derives digits from the current runtime Intl for those entries. It has no per-row precision/release input, so historical display can change if runtime metadata changes. TAHAWY rows are rendered as exact integer strings and must remain a distinct unit domain; do not route them through currency minor-unit formatting.
- `persistCurrencyConversion` resolves both currency exponents from current runtime Intl on every write and stores source/target digits plus conversion-rule version. It does not store source/target currency-definition release IDs, and its replay identity cannot distinguish same-code/same-exponent conversions performed under different registry releases.
- `summarizeTahawyAggregationByCurrencyContext` groups by `(source_currency, source_minor_digits)` only. The API's status DTO returns that same pair. It must include source release identity in the grouping key and response so two distinct source releases never collapse into one context.
- Referral Tree / Transaction Referral rewards and reclassification/surplus records preserve currency and amount, but not the source order/allocation precision-release tuple. Add lineage at the root and enforce exact inheritance through each descendant, rather than independently resolving precision in reward writers.

**Required no-regression assertions:** stale product precision/release CAS must reject with no stock decrement, order, or order event; exact idempotent replay must compare precision/release; all descendant inserts must match the source tuple; owner ledger and all public/merchant views must display historical rows from their stored tuple; TAHAWY remains separate; and unknown legacy precision remains visible as unknown, never silently coerced to 2 digits or today's runtime exponent.

This is static source inspection only. No tests were run and no code, schema, migration, product, order, reward, reserve, surplus, payout, or financial state changed.


### Currency-bearing schema lineage and guard coverage — 2026-11-09

A targeted migration trace establishes the current relational path and the exact protection gap:

| Layer | Current tables / lineage | Existing currency guard | Precision/release gap |
|---|---|---|---|
| Commercial roots | `products` → `orders` | Order snapshot triggers protect price/total/currency; migration 0098 preserves the narrow commission-basis initialization exception | Neither root stores a verified minor-digit + release tuple; product defaults to EGP |
| Commission root | `commission_allocations` → `orders` | 0005/0034 immutability; allocation identity tied to order; currency copied | No explicit tuple snapshot; order lineage can be used as parent if exact order match is enforced |
| Association + reserves | `association_pool_rewards` → allocation/order/product; `commission_reserves` → allocation | 0039/0042 and 0063 pool conservation/currency matching | Association reward copies currency only; reserve has no currency field and inherits denomination through allocation |
| Referral descendants | `referral_tree_rewards`, `transaction_referral_rewards` → allocation/order | 0064 currency-matches allocation; 0122/0123 settlement/reclassification conservation | Guards compare code only; no minor digits/release ID; reserve reclassification also carries code only |
| Component/Surplus | `commission_component_accruals`, `budget_surplus_entries`, `budget_surplus_tahawy_entries` → allocation/order | 0063/0068 source currency checks and immutable facts | No precision/release identity; exact source lineage can be inherited via immutable allocation/order if guarded |
| Association TAHAWY | `association_reward_tahawy` → allocation/order/product | 0069/0076 pool and allocation context guards; 0157 paired reversal guard | Currency and TAHAWY amount preserved, but no source currency release/exponent tuple |
| Referral Tree TAHAWY | `referral_tree_rewards.amount_tahawy`; source claim references reward through type/id | 0071/0075/0079/0080 source owner, amount and compensation/terminal protections | Claim source context has digits but no release ID; exact allocation ancestry and release must be included |
| TAHAWY aggregation | `tahawy_aggregation_book_entries` → polymorphic source entitlement | 0072 immutable claim/reversal equality; 0075 source-owner/amount/currency guard; 0074 FX snapshot consistency | `source_currency` + `source_minor_digits` are stored, but no source release; polymorphic source id needs exact release equality |
| FX | `exchange_rate_snapshots` → `currency_conversions` | 0018 immutable snapshots/conversions and currency-pair match; 0022/0023/0073 identity/rule guards | Conversion stores source/target digits but not source/target release IDs; FX snapshot has currency pair but no precision-release identity |
| Reporting / owner read models | product/order/dashboard/owner Budget Surplus queries | Server role checks and amount/currency selection | DTOs aggregate by currency and format using fixed 2 digits or current Intl, not source release |

**Important design consequence:** do not add redundant columns indiscriminately to every descendant. First establish a canonical root tuple on product and order, then make commission allocation an exact child of order; descendants can inherit through immutable allocation/order FKs if their triggers prove the complete parent chain and read models join that same source. Where no durable FK exists (notably polymorphic TAHAWY source references and conversion source/target pairs), store explicit release identity and validate it against the exact source. The reserve itself has no currency column; its allocation FK is its denomination path. Keep this distinction in the migration design.

**Trigger acceptance:** extend currency equality guards to compare the full tuple wherever the tuple is physically stored; for inherited descendants, assert the exact allocation → order → product lineage and tuple equality. Preserve all existing conservation, terminal-state, append-only and 0098 exception behavior. Migration tests must cover clean and populated legacy DBs and verify no old amounts/statuses/ids change.

Static migration inspection only; no migration or test execution was performed.


### Gold-reference FX snapshot provenance — 2026-11-09

Migration 0019 defines `gold_reference_price_snapshots` with `currency` and `minor_digits`; `gold_reference_conversions` links the exact source and target gold-price snapshots and validates their currencies, precision range and aligned effective timestamp. Migrations 0025/0027 add same-currency identity and timestamp precision guards. This is stronger than the ordinary FX conversion snapshot because the gold quote explicitly pins an exponent, but it still does not pin the currency-definition release that justified that exponent. `gold_reference_conversions` must therefore bind source and target release identity through its two snapshot FKs (either explicit immutable IDs on each snapshot, with conversion validation, or a fully proven immutable join). Keep the gold price's `minor_digits` and release distinct from the gold purity/scale and from any physical-gold settlement concept. The pure `convertCurrencyViaGoldReference` helper currently accepts digits but no release IDs; align its future evidence contract with the canonical release ID before enabling any precision-dependent operation. This helper has no direct production caller in the reviewed module inventory.


### Owner approval — existing listing pinned to superseded currency release (2026-11-09)

Approved policy: a verified existing listing remains orderable against its exact pinned release after a newer release becomes active; supersession alone never invalidates it. New product creation/authorized prospective edits select the active release. Blocking an old pinned release requires explicit owner-controlled suspension with immutable actor/reason/effective-time evidence and a fail-closed order guard. Unknown-provenance legacy listings remain readable but cannot create new precision-dependent orders until prospective revalidation. Historical orders and descendants retain their exact original tuple. No automatic ingestion, additional currency activation, backfill, payout or deploy is approved.


### Product creation and order gate implementation contract — 2026-11-09

Exact source trace of `src/lib/api/commerce.functions.ts` at the reviewed branch head:

- `createProduct` accepts a major-unit `price`, validates with `majorToMinorUnits(price, 2)`, and inserts literal `currency='EGP'`; it does not select or persist a currency-definition release or minor-digit tuple. No product-edit handler exists in this API module.
- `listProducts` and `getMerchantDashboard` select product `price_minor` and `currency` only; the shared `Product` type has no precision/release fields.
- `placeOrder` first reads product price/currency/stock and later performs a stock CAS on owner, price, currency and canonical product identity. The CAS does not compare precision/release; the order INSERT stores currency but not the tuple. Idempotent replay reads amount/currency and does not compare the tuple.
- The product `status` currently has active/paused semantics. Do not overload it for currency-release suspension: pausing a listing and suspending an old currency definition are distinct controls with different scope and evidence.

**Required sequence after this approved policy:**
1. Define immutable `currency_definition_releases` and immutable per-currency definition rows; a release must be identified independently of a currency code. Keep source artifact provenance, checksum, retrieval/effective timestamps, reviewer/approval evidence and source-use decision.
2. Define an owner-controlled release-suspension event/record scoped to one release and transaction purpose, append-only, with authenticated actor, effective role/capability version, reason code, evidence reference, correlation/idempotency key, effective timestamp and immutable review trail. No client-supplied actor/role or self-approval.
3. Define product tuple fields and binding: `(currency, currency_minor_digits, currency_definition_release_id)` plus the exact row identity inside the release. Product creation must choose an active approved release. An authorized prospective product edit must create an immutable product-price/currency history event and change only the current product tuple; it must not rewrite orders.
4. Define listing eligibility as: verified tuple exists; release is approved for new-order use; and no explicit effective suspension applies to that release. Supersession alone is not a disqualifier. Existing listing may continue against its pinned release. Legacy unknown provenance fails closed for new orders.
5. `placeOrder` must read the complete product tuple and release eligibility on the same first-primary session. Its stock CAS must compare the full tuple as well as owner, price, currency, canonical identity and stock. If tuple or eligibility changes between read and CAS, reject without decrementing stock, inserting order, or writing order events.
6. Order insert snapshots the exact tuple; idempotency lookup/readback compares it. Existing order snapshot trigger (0098) must be extended while preserving its single commission-basis initialization exception. No replay may silently resolve today's release.
7. Descendants inherit through validated immutable FK ancestry where available; explicit source/target release IDs are required for polymorphic TAHAWY claims, FX conversion pairs and gold-reference quote legs. Read models/formatters consume source tuple, not runtime Intl.

**Migration safety:** additive nullable columns first for legacy compatibility; no fabricated backfill of old rows. New writes require complete tuple. Backfill only when an immutable source artifact and row mapping prove the exact historical definition; otherwise preserve unknown. Build full-chain `createMigratedDatabase()` tests and inspect `sqlite_master` after all migrations. Test populated legacy DBs, not only clean DBs. No implementation is authorized by this design note alone.

Static source/migration inspection only. No tests were executed; no code/schema/financial state changed.


### Test coverage audit for approved listing-pinned precision policy — 2026-11-09

Inspected the existing relevant test sources (`order-placement-stock-claim`, `order-placement-idempotency`, `order-stock-concurrency`, `migration-historical-backfill`, `schema`, and `currency-minor-units`). The current tests provide useful foundations but do **not** cover the approved policy:

- Stock-claim tests prove stale price, owner, currency-code and canonical identity snapshots do not claim stock; they do not mutate/compare `currency_minor_digits` or `currency_definition_release_id`.
- Order idempotency tests compare product/customer/contact/quantity/referral/route identity; no currency tuple exists in the identity type or replay test.
- `currency-minor-units.test.ts` validates `Intl` runtime metadata for USD/JPY/KWD only. It is not a pinned immutable registry-release test and cannot prove historical determinism.
- Schema tests apply all migration files lexically in SQLite and inspect selected triggers, but no release approval/suspension model exists yet. Existing historical-backfill tests do not prove a safe source-evidenced precision backfill.
- No focused API test was found for `createProduct`'s hardcoded EGP/2 behavior, authorized prospective currency edits, pinned superseded-release order eligibility, or owner-controlled release suspension.

**Required regression matrix before P0-A can close:**
1. Product creation binds active approved release and rejects inactive/unapproved release; no client-provided exponent/release can override server data.
2. Prospective edit by non-owner/non-authorized actor rejects; valid edit appends immutable evidence and changes only future listing tuple; historical orders remain unchanged.
3. Existing listing remains orderable after release supersession; explicit effective suspension blocks new orders; suspension after its effective time does not retroactively invalidate orders created earlier.
4. Unknown legacy tuple remains readable but order creation fails closed without stock decrement/order/event.
5. Stale tuple race: change minor digits or release after product pre-read; CAS affects zero rows and batch leaves stock, orders and events unchanged.
6. Idempotency exact replay compares release and digits; changed tuple/request conflicts; replay returns the original snapshot and never current release metadata.
7. Full migration-chain clean DB + populated legacy DB: nullable legacy rows preserved, no inferred EGP provenance, all triggers enumerated after migrations, existing 0098 exception and all financial invariants retained.
8. Descendant lineage, FX source/target and gold legs, TAHAWY polymorphic sources, aggregation grouping and owner/public/merchant formatters all use pinned release identity.

No tests were run in this pass. The list is a source-based coverage gap audit, not a test result.


### User-supplied List One XML byte inspection — 2026-11-09

Inspected Library `list-one(1).xml` v1, 47,491 bytes, XML publication date 2026-09-17, SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`. Parsed 280 entries: 277 with currency code, 264 numeric minor-unit entries, 16 N.A./missing minor-unit entries, 10 fund-marked entries, 178 distinct codes; repeated rows showed no conflicting `(numeric code, minor units, fund flag)` for the same currency code. EGP is 818/2; USD 840/2; JPY 392/0; KWD and OMR 3 digits; EUR 2 digits. The exact bytes are hash-pinned, but source URL, acquisition time, authenticity and dataset reuse rights are not proven. Treat as a candidate artifact only, not a release or activation approval. No data import or source code change.


### Independent source mirror byte match — 2026-11-09

The Library XML's Git blob SHA-1 computed from exact bytes is `1b8df1bec436592b955286d4e39c72518be9e444`, exactly matching `unitsml/iso4217:main/raw/list-one.xml`. That mirror's fetch script downloads the same filename from SIX's official `six-group.com/dam/download/.../list-one.xml` URL. SIX's official standards page identifies itself as ISO 4217 Maintenance Agency and links List One XML. This corroborates the file's source lineage, but is not a SIX signature or direct same-session SIX download; it does not prove latestness on 2026-11-09 or commercial redistribution rights. Internal test/reference use is supportable; production release/whole-dataset mirror remains blocked on legal review and explicit release approval.


### FX conversion writer and gold valuation lineage audit — 2026-11-09

Static review of `src/lib/commerce/currency-conversion-writer.ts`, `currency-conversion-idempotency.ts` and migrations 0018, 0019, 0021–0023, 0052, 0073, 0074:

- `exchange_rate_snapshots` is immutable and pins currency pair, scaled rate, source and effective/captured timestamps. It does **not** pin source/target currency-definition release IDs or minor digits.
- `currency_conversions` is immutable and stores source/target minor digits, amounts, rate snapshot ID, rounding and rule version. It does **not** store source/target definition release IDs. Migration 0018 checks pair identity; migration 0022 prevents duplicate logical identity; 0052 blocks settlement purpose at DB boundary; 0073 enforces canonical reference identity.
- `persistCurrencyConversion` is reporting/comparison-only, but resolves precision through `getCurrencyMinorDigits()` (runtime `Intl`) and compares caller digits to runtime values. A future registry must replace this with exact source/target release-bound definition rows. Do not simply add release IDs from client payload; resolve them from trusted source snapshots or a server-side approved purpose-specific registry context.
- The FX conversion writer performs snapshot read, existing-row read, insert and readback as separate DB calls. Unique identity and exact payload reconciliation protect duplicate races, but the conversion's currency definition release is not part of the idempotency payload. Once release IDs are introduced, both IDs must be included in retry equality and persisted readback.
- `gold_reference_price_snapshots` stores currency + `minor_digits` and immutable quote evidence, but no currency-definition release ID. `gold_reference_conversions` links exact source/target price snapshot IDs and validates same effective timestamp and currency pair; this is strong quote ancestry but cannot prove the currency exponent's registry release. Bind release identity to each gold quote snapshot (or a rigorously immutable referenced definition) before production caller enablement.
- Migration 0074's TAHAWY aggregation FX guard matches source currency, rate source and effective timestamp to its exchange-rate snapshot; it does not prove source definition release. TAHAWY aggregation entries likewise require an explicit source release identity in the future canonical tuple.

**Required tests:** same currency code with two distinct definition releases must not merge; conversion replay with changed source or target release must conflict; release IDs must be inherited from trusted immutable quote/source evidence; gold source/target legs must preserve independent release IDs; TAHAWY aggregation grouping must include release ID; settlement purpose remains rejected in both application and DB.

Static source/migration inspection only; no Bun test execution and no schema/code change in this audit.


### TAHAWY aggregation grouping and FX writer test coverage — 2026-11-09

Additional static inspection of `src/lib/commerce/tahawy-aggregation.ts` and `tests/currency-conversion-writer.test.ts`:

- `summarizeTahawyAggregationByCurrencyContext` currently keys contexts by `${source_currency}:${source_minor_digits}`. Once release identity is available, the key must become `(source_currency, source_minor_digits, source_currency_definition_release_id)` so identical code/digits from distinct approved releases are not merged.
- `tahawy-aggregation-book.test.ts` fixtures persist `source_currency` and `source_minor_digits`, but no source definition release. Existing tests cover ownership, exact source beneficiary, reservation, compensation and source FX snapshot matching; they cannot test release-aware grouping or release changes.
- `currency-conversion-writer.test.ts` covers exact retry, 12-way concurrent exact retry, conflicting payload, ambiguous/lost acknowledgement reconciliation, int64 bounds, runtime precision mismatch, rate-snapshot currency mismatch, and settlement rejection. It has no source/target release-ID assertions, no distinct-release same-code scenario, and no release-aware replay conflict case.

Add the following focused cases after the registry schema exists: (a) two entries with EGP/2 but different releases remain separate aggregation contexts; (b) exact retry with same source/target release IDs reuses; (c) same logical identity with changed source or target release conflicts without changing the winner; (d) release metadata is resolved from trusted snapshot/definition rows, not request payload; (e) a release suspended for new transactions does not invalidate already-recorded reporting conversions or historical aggregation claims.

Static source/test review only. No Bun tests were executed.


### Exact FX/gold/TAHAWY migration guard reconciliation — 2026-11-09

Read the checked-in migrations 0018–0027, 0052, and 0072–0074 on the working branch. This refines the earlier writer audit:

- FX snapshots and conversions are immutable; conversion rows persist minor digits but no currency-definition release IDs.
- Gold price snapshots persist currency + minor digits and immutable quote evidence, but no release ID. Gold conversion rows inherit source/target quote ancestry and enforce currency/effective-instant matching.
- 0020/0026 compare gold timestamps by valid instant; 0021 enforces valid timestamps and capture >= effective; 0027 rejects sub-millisecond gold timestamp precision.
- 0022 rejects duplicate logical FX conversion identity at the DB boundary. Exact retry reuse must remain application read/reconciliation; do not replace with upsert.
- 0023/0024 pin separate FX and gold arithmetic rule versions; 0025 enforces same-currency gold identity; 0052 blocks settlement at DB boundary; 0073 canonicalizes FX reference identity.
- 0074 ties TAHAWY source currency/rate source/exact effective_at text to its FX snapshot but has no release identity. Its exact-text timestamp predicate differs from gold's instant-equivalence rule; preserve it unless a separately reviewed compatibility decision changes it.
- 0072/0079 require immutable TAHAWY claim facts and exact compensating reversal. A future source release ID must be included in claim/reversal equality; legacy rows remain unknown.

Required additive design must preserve all listed guards, bind FX two-leg and gold one-leg release provenance to immutable definitions, extend exact retry/readback equality, and keep settlement disabled. Static migration review only; no tests run and no code/schema/financial state changed.

### TAHAWY source claim and terminal guard cross-check — 2026-11-09

Static review of migrations 0075–0079, 0080, 0116/0117/0119, 0152, 0156/0157/0159 and focused tests confirms: claim source ownership/amount/currency, fulfilled order, exact held beneficiary, source reservation, exact claim compensation, terminal immutability, paired Association projections, and arbitrary-precision Association+Budget Surplus pool cap are guarded. Migration 0159 fixes decimal digit handling and includes existing Budget Surplus rows in the same exact pool cap.

**Open gap:** 0156 rejects direct terminal Referral Tree inserts but does not reject an unclaimed held Referral Tree row's first update to cancelled/reversed. 0079 only requires compensation when a claim exists; 0080 only prevents reopening an already-terminal row. The focused 0156 integration test covers first terminal updates for Transaction Referral and component accrual, but not Referral Tree. Existing context tests exercise cancellation of unclaimed Referral Tree sources. This needs a source-family policy decision (actor, reason/evidence, cancellation vs reversal) before any trigger change; do not add a blanket trigger.

Tests inspected are not executed tests. No Bun tests, migrations, code, or financial state changed.

### P0-A decision/evidence reconciliation — 2026-11-09

- The previously unresolved rule for superseded releases and existing product listings is now owner-approved. Existing verified listings continue under their pinned release until explicit owner-controlled suspension; unknown legacy provenance remains readable but cannot create new precision-dependent orders; historical orders and descendants retain their original tuple. Older unresolved labels in the registry plan are historical and superseded.
- The candidate ISO List One XML is byte-identical to the cited `unitsml/iso4217` mirror snapshot and can serve as an internal parser/schema fixture. This does not prove a SIX signature, direct official byte acquisition/latestness, or commercial reuse rights for the full dataset.
- P0-A1 remains open pending legal/use review and a narrowly scoped owner-approved operational release proposal. No full-table vendoring, production seed, release minting/activation, currency enablement, migration or writer change is authorized.
- The owner-approved listing lifecycle policy closes only that policy question; it does not close the source/legal gate, exhaustive repository inventory, schema compatibility, or P0-A2 through P0-A8 acceptance evidence.


### Canonical release identity and inventory header reconciliation — 2026-11-09

This inventory is maintained against `feat/partial-reversal-on-referral-settlement-stack-20261104`; older branch/checkpoint labels in the original header were stale and are superseded by the current header. The canonical persisted field is `currency_definition_release_id` (TAHAWY source context: `source_currency_definition_release_id`), not `currency_definition_version`. Earlier `*_version` occurrences describe historical draft vocabulary or synthetic test fixtures only; they are not authorization to create parallel columns. The pure partial-reversal validator's synthetic release/version argument must be aligned to the canonical immutable release identity before a production persistence contract is designed. `egp-v1` remains a placeholder in old design/test prose, not an existing or approved production registry release. No production row may be assigned it.


### Partial-reversal precision validator vocabulary cross-check — 2026-11-09

Static read of `src/lib/commerce/partial-ledger-reversal.ts`, `tests/partial-ledger-reversal.test.ts`, and `tests/partial-ledger-reversal-sqlite-prototype.test.ts` confirms a bounded terminology mismatch:

- The pure validator currently accepts `currencyDefinitionVersion` alongside `sourceMinorDigits`; the unit tests use synthetic `egp-v1` / `egp-v2` strings.
- The disposable SQLite prototype defines `currency_definition_version` on its hand-written source/reversal tables and uses the same synthetic labels. It is not built from production migrations and has no authoritative registry FK or approved release artifact.
- The canonical future persisted identity is `currency_definition_release_id` (and `source_currency_definition_release_id` for TAHAWY claim context). The helper's current field name must not be copied into a production API/schema as a parallel version column. A future bounded helper/test refactor should rename the semantic identity to release ID and retain obviously synthetic test values; the SQLite prototype should remain explicitly isolated until replaced by full-chain migration tests.
- No helper, test, schema, migration or production writer was changed in this cross-check. No Bun tests were run. This is static review only.


### TAHAWY source-time precision enforcement gap — 2026-11-09 (targeted code readback)

The current `recordMyTahawyAggregationChoice` implementation was reread at code head `75456fe9a245c0ba7cf07d336ce4d0e850ffa4e6`, including both source-family queries and the claim insert:

- Referral Tree source query reads reward currency and minor-unit amount, then joins the order for status only. It does not join `commission_allocations` or read an immutable order/allocation precision tuple.
- Association source query joins `association_reward_tahawy` to `association_pool_rewards` on order/allocation/merchant/currency and reads the paired minor amount, then joins the order for status only. Neither source side supplies a definition release ID or source-time exponent.
- After beneficiary, amount, currency-shape, fulfilled-order and held-source checks, the handler calls `getCurrencyMinorDigits(source.currency)` at claim time and inserts that runtime-derived exponent into `tahawy_aggregation_book_entries`.
- Migration 0072 stores `source_currency` and `source_minor_digits` as required immutable facts and compares them for exact claim compensation, but has no `source_currency_definition_release_id`. Therefore its existing immutability/reversal trigger protects the claim-time observation, not the source-time definition.
- The claim idempotency replay returns the original stored amount/currency/digits for the same account, route and entitlement identity. This preserves the original claim result; it does not establish that the initial digits were sourced from the order's historical definition.
- Both `issuanceEnabled` and `liveCurrencySettlementEnabled` remain false in this handler. This audit does not describe the claim as a payout or live-currency transfer.

**Policy consequence:** the current claim writer does not yet satisfy the approved source-time precision contract. A future coordinated correction must obtain the exact verified tuple from the source order/allocation lineage, persist its release ID in the claim book, and include it in claim replay, aggregation grouping and reversal equality. If the source lineage has no verified tuple, a new precision-dependent claim must fail closed; runtime Intl must not be used to reconstruct legacy provenance.

**No code/schema change was made for this finding.** Blocking all current claims or changing their behavior is deferred until the source tuple migration and registry activation are designed as one reviewed, forward-only change. Existing claims remain immutable historical facts with their recorded digits explicitly understood as claim-time runtime observations, not verified source-time provenance.



### Final-schema trigger inventory test coverage — 2026-11-09

`tests/schema.test.ts` already applies all numbered migrations in lexical order to a clean in-memory SQLite database. It now additionally enumerates every final `sqlite_master` trigger and asserts unique trigger names, non-empty SQL/table metadata, and parseable timing/event/owning-table identity, including `UPDATE OF` events. This adds a structural inventory regression for the clean-install final schema.

This test is not a populated historical upgrade, semantic proof of every trigger body, Worker/D1 parity test, or hosted concurrency test. `tests/migration-historical-backfill.test.ts` still stages populated fixtures at selected checkpoints (0005, 0064, 0071), not one populated legacy database through the complete migration tail. The full populated-tail preservation and final-trigger semantic audit remain open. No production schema or financial behavior changed; local Bun was not run.


### Populated migration-tail regression fixture — 2026-11-09

The historical migration test now carries one populated legacy Referral Tree fixture (order + commission allocation + held reward) from immediately before migration 0071 through every remaining numbered migration in lexical order. It asserts preservation of core order, allocation and reward identity/amount/currency/rule/status facts after the tail, and confirms the final TAHAWY aggregation table/immutability trigger exist. The separate clean-install schema test enumerates all final SQLite triggers and validates name/table/timing/event/SQL metadata.

This improves evidence beyond selected checkpoint-only fixtures, but it is not exhaustive populated-upgrade coverage for every legacy table/source family, does not semantically prove every trigger, and does not establish Cloudflare D1 behavior. Exact-head CI is required; no local Bun execution is claimed.


### Populated-tail TAHAWY claim compensation test — 2026-11-09

The historical migration-tail fixture now creates a new held Referral Tree entitlement and exact aggregation claim after applying the full migration tail. It checks the 0117 fulfilled-order requirement, 0152 exact held-beneficiary requirement, 0079 compensation-before-source-cancellation rule, 0080 terminal non-reopening, and 0072 exact immutable claim/reversal equality. A deliberately mismatched reversal amount is rejected; the exact reversal permits first cancellation. Claim/reversal source amount, currency and recorded digits are asserted unchanged.

This verifies the current stored claim contract, not source-time precision provenance. The test explicitly does not upgrade claim-time `source_minor_digits` into a verified source-order currency definition; no release ID exists in the current claim schema. It also does not prove server authorization, API retry replay, D1 concurrency, or payout. Local Bun was not run. CircleCI exact-head verification passed for commit `891f68b5721c0a93a64dba670001b0f218058d86`; this does not establish hosted D1 concurrency or source-time currency provenance.


### SIX List One XML artifact integrity and content inspection — 2026-11-09

The previously uploaded Library artifact `list-one(1).xml` was materialized and parsed as raw bytes. The XML parser accepted the document; root metadata is `ISO_4217 Pblshd="2026-09-17"`. The exact uploaded file is 47,491 bytes with SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`.

Deterministic parse results:
- 280 `CcyNtry` records; 277 rows with an alphabetic currency/fund code; 178 distinct alphabetic codes; 10 rows explicitly marked `CcyNm IsFund="true"`.
- Three rows have no currency code and state “No universal currency”; they are not currency definitions.
- Minor-unit values across coded rows: 224 rows at 2, 7 at 3, 31 at 0, 2 at 4, and 13 at `N.A.`. `N.A.` must remain distinct from zero.
- EGP appears once: Egypt / Egyptian Pound / alphabetic `EGP` / numeric `818` / minor unit `2` / not marked as a fund.
- Repeated alphabetic codes across multiple country/territory rows are present and expected; the operational registry must normalize by code while retaining source row/issuing-entity evidence rather than treating each repeated country row as a distinct currency.

SIX's public data-standards page identifies List One XML as its current currency-and-funds list and describes SIX as the ISO 4217 Maintenance Agency; the official XML endpoint is `https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml`. The direct endpoint could not be retrieved in this environment for byte-for-byte comparison (the web reader rejected XML content type and the direct download attempt failed). Therefore the hash is an integrity fingerprint of the uploaded artifact, **not** an independently verified SIX-origin checksum or signature. The published date and structure match the SIX List One snapshot independently indexed as 2026-09-17 / 280 entries, but provenance still requires retaining the download capture context and independently verifying the official response bytes when accessible.

This closes the file-format, parseability, metadata, EGP row, and content-inventory inspection only. It does **not** approve commercial reuse, registry seeding, an EGP release, currency expansion, activation, FX provisioning, or any product/order/claim writer. SIX commercial-use terms and the internal release approval gates remain open. No source artifact was edited and no production data/schema/runtime behavior changed.


### 2026-11-14 — Release-ID gap after precision snapshot migrations 0181–0184

Current branch source reconciliation: 0184 persists and freezes product/order precision; 0183 adds source-time precision to Association and Referral Tree reward families; 0181/0182 enforce exact paired/source precision on TAHAWY claims. Fulfillment writes the Association minor-unit and TAHAWY reward exponent from the exact order; the Referral Tree settlement writer writes its exponent from the order reached through the allocation. However, none of these source-time precision fields carries the canonical `currency_definition_release_id`. The TAHAWY claim book and its reversal equality likewise store currency/digits but no source release ID. FX rate/conversion and gold quote/conversion records have the same missing release-identity problem on their respective currency legs.

Do not mistake the 0183/0184 precision snapshots for a complete registry rollout. They prove an exponent, not which immutable approved definition release supplied it. The ordered full lineage and migration target are documented in `docs/SWENETR-CURRENCY-DEFINITION-RELEASE-LINEAGE-20261114.md`. Static inspection only; production D1 migration state unknown; tests not run.


## 2026-11-21 — superseding owner authorization for the raw List One artifact

The project owner explicitly authorized repository inclusion and accepted legal responsibility for the raw List One XML, stating that it was downloaded from the specialist official site, was available free of charge, and may be republished, used and commercially integrated under applicable intellectual-property law. The exact bytes are committed at `data/reference/iso-4217/list-one.xml`; see the adjacent README for integrity and owner-authorization details.

This supersedes earlier statements in this inventory that prohibited vendoring or required a repeated licensing clarification before retaining the raw artifact. Those earlier entries remain historical evidence of the review sequence and are not active prohibitions. This is an owner authorization record, not an independent legal opinion. The technical registry gate remains open for parsing/classification, immutable release governance, end-to-end currency tuple propagation, migration compatibility, reader/UI adoption and explicit activation. No production seed or new-currency activation has occurred.


## Current superseding status — owner-authorized artifact, validator, resolver and remaining P0 work (2026-11-21)

This section supersedes older open-gate statements in this inventory where they conflict with the owner-directed repository inclusion and later implementation evidence. Earlier dated checkpoints remain historical records of what was known at those times.

### Closed since the earlier inventory checkpoints

- The owner explicitly authorized inclusion/use of the supplied List One XML within SWENETR and accepted legal responsibility for that instruction. The exact raw file is committed at `data/reference/iso-4217/list-one.xml`; byte identity and checksum are recorded in its README. This supersedes the earlier project-level no-vendoring disposition. It is not an independent legal opinion or a SIX-issued licence.
- The offline XML validator and deterministic review-manifest generator are implemented in `scripts/validate-iso4217-list-one.py`; CircleCI runs them with the pinned source SHA/date and stores the candidate-only manifest as an artifact.
- Python regression tests cover repeated country rows, zero versus N.A. precision, fund/metal/special-purpose classification, numeric/alphabetic code collisions, DTD/entity rejection and checksum mismatch.
- A pure TypeScript immutable-release resolver is implemented in `src/lib/commerce/currency-definition-registry.ts`. It binds activation to the exact approval event and requires explicit reactivation after suspension/re-approval. It has no DB adapter, seed data, Intl fallback or production call sites.
- Bun tests prove that same currency/exponent values with different release IDs remain in separate money-group keys.
- CircleCI `ci/circleci: verify` succeeded on exact commit `e141fd4328d4cddc4aa8dcb5b2acc9c3b22d085a` at 2026-11-21T04:48:22Z, including the validator, Python tests, Bun resolver tests, full Bun suite, lint, typecheck and configured local migration/build checks.

### Still open — do not claim registry production readiness

1. Complete the repository-wide semantic table/writer/read-model/trigger inventory and reconcile every remaining currency-bearing table, retry/readback, direct SQL fixture and UI consumer. The inventory remains in progress; earlier bounded file sweeps are not proof of exhaustive semantic coverage.
2. Implement immutable registry storage and append-only review/activation event writers only after the dependency inventory and populated-upgrade fixture are complete. No release row, production seed or activation currently exists.
3. Propagate the release tuple from product → order → allocation → all descendants, FX/gold source and target legs, TAHAWY claims/reversals and read models. Existing 0183/0184 exponent snapshots remain but do not contain release IDs.
4. Complete populated pre-registry migration-tail preservation tests and clean-install migration tests before authoring production DDL. Historical rows remain release-unknown; no inferred backfill.
5. Replace runtime Intl/ICU precision use only as part of the coordinated writer/read-model migration. Current EGP-only product creation and current formatters remain unchanged until explicit activation.
6. Repair currency-sensitive read models as a coordinated change: merchant sales KPI must not aggregate unlike currencies; owner Budget Surplus totals require exact overflow-safe grouping and complete provenance; TAHAWY grouping must include release ID. Do not patch a formatter alone.
7. Separate hosted D1 evidence, Worker integration, production activation and deployment. CircleCI's local D1 checks do not establish hosted D1 state.

No migration, DB schema, currency seed, release ID minting, currency enablement, historical backfill, FX settlement, TAHAWY cash settlement, payout, commission calculation, order lifecycle or production financial behavior changed in this work.


## Direct runtime Intl precision call-site reconciliation — 2026-11-21

A focused current-branch trace of `getCurrencyMinorDigits` found these direct production call sites in the inspected commerce modules:

1. `src/lib/api/commerce.functions.ts:createProduct` — resolves EGP precision through runtime Intl before writing the current EGP-only product price snapshot.
2. `src/lib/api/commerce.functions.ts:updateProduct` — repeats the EGP runtime precision lookup for the current EGP-only product-price update path.
3. `src/lib/api/commerce.functions.ts` reporting/TAHAWY FX path — takes source precision from the immutable order snapshot, but resolves target-currency precision through runtime Intl.
4. `src/lib/commerce/currency-conversion-writer.ts` — takes source precision from the order snapshot and resolves target-currency precision through runtime Intl before persisting the reporting conversion.

The helper itself is `src/lib/commerce/currency-minor-units.ts`; its tests exercise USD/EGP/JPY/KWD and malformed/unsupported codes. This current-path trace does not establish that every possible import in the entire repository has been exhaustively searched, but it identifies the direct product and target-FX precision authorities that must be replaced by purpose-scoped registry resolution in the coordinated migration.

**Required future replacement:** product create/update use `commerce_transaction`; reporting FX target legs use `fx_target_display`; any source leg must inherit the exact order tuple rather than re-resolve current metadata. No code path may use runtime Intl to reconstruct a historical tuple. Preserve the current EGP-only product restriction and keep reporting FX non-settling. No runtime code changed in this audit.


### TAHAWY claim precision source correction — 2026-11-21

A fresh read of `recordMyTahawyAggregationChoice` at exact PR #77 head `ad67ba391c888fb15655a2a49f20a3ec1ffde6ef` corrects an older source-audit statement in this inventory that said the claim writer calls `getCurrencyMinorDigits(source.currency)` at claim time.

Current source behavior:
- The claim writer reads `source_minor_digits` directly from the held Referral Tree reward or paired Association TAHAWY reward.
- It rejects a missing, non-integer, or out-of-range saved exponent before inserting a claim.
- The claim row stores that same source exponent; exact replay/readback compares it with the original source row. The Association path also checks equality with its paired live-currency reward.
- The current handler does not call `getCurrencyMinorDigits` to reconstruct the claim's source exponent. The direct runtime Intl call sites listed above remain product create/update and reporting FX target precision.

This is a meaningful improvement over the older claim-time lookup and should be reflected in any future source map. It does **not** close the currency-definition provenance gap: reward and claim rows still lack an immutable `currency_definition_release_id`, and the source exponent alone cannot distinguish two releases with the same currency code/exponent. The coordinated registry tuple, legacy-unknown behavior, aggregation release key and reversal equality remain open. No runtime change was made in this documentation correction.



## Typed review-candidate adapter — 2026-11-21

Added `src/lib/commerce/currency-definition-candidate.ts` to validate and normalize the pinned offline review manifest into a typed candidate object. This closes the manifest-to-domain-review-candidate boundary without minting an operational release ID or purpose policy. The adapter preserves source precision exactly (including zero, N.A./missing as NULL, and values above the operational precision range), verifies row-count reconciliation and EGP 818/2 provenance, and fails closed on activation claims or malformed source metadata. Tests are in `tests/currency-definition-candidate.test.ts`.

No registry database row, release, purpose eligibility, approval/activation event, seed, migration, product/order writer integration or new currency enablement is created. Exact-head CircleCI remains the verification gate.


### Actual manifest adapter CI evidence — 2026-11-21

The CircleCI job now validates the generated real List One manifest through `parseCurrencyDefinitionReviewCandidate` after the Python source validator emits it. This closes the integration gap between the actual 280-row/178-definition manifest and the typed review-only candidate adapter; it is not limited to synthetic TypeScript fixtures. Unit tests also cover unassigned source rows and reject malformed unassigned-row provenance. Exact commit `737eca6ecf30e06907abe3787c74e01153946d98` passed CircleCI verify at 2026-11-21T05:03:44Z.

Still no registry release ID, database seed, purpose eligibility, approval/activation event, schema migration or production call site.


### Pinned source provenance in candidate integration — 2026-11-21

The CircleCI actual-manifest adapter step additionally pins and checks the exact repository path, SHA-256, byte length and source publication date against the owner-supplied List One artifact. Exact commit `1098720135e9602f8ce4860e320b9999460af14c` passed CircleCI verify at 2026-11-21T05:04:55Z. This confirms provenance continuity from the checked-in XML through the generated review manifest and typed candidate object; it does not create a database release or activation.


### Populated 0183/0184 compatibility fixture — 2026-11-21

Added `tests/test_currency_precision_migration_upgrade.py` and wired it into CircleCI. The fixture applies the actual 0183 and 0184 SQL to a populated pre-0183 SQLite schema. It verifies old amounts, product price, stock, order status/currency/timestamps and reward records survive unchanged; the documented EGP-only precision snapshot is applied; non-EGP and mismatched order precision remain unknown; legacy Association/TAHAWY/Referral Tree precision remains NULL; and precision/currency immutability triggers reject later rewrites. Exact commit `0606523e8017fe54ca226ca2cc4ac00e10d6364b` passed CircleCI at 2026-11-21T05:06:54Z.

Scope limitation: this is a targeted fixture for migrations 0183/0184, not yet a full historical database replay through the complete migration chain. It does not authorize the registry DDL or infer release IDs for legacy records.


### Commission-policy non-interference regression — 2026-11-21

The populated 0183/0184 fixture now asserts that an existing commission allocation's basis, amount, 250bp rate, rate version `commission-rate-v2-250bp`, split version `commission-split-v2-50-20-20-10` and status are unchanged by currency precision migrations. Exact commit `2ad511da4734f26ab74326d0bc072b5a9e844738` passed CircleCI at 2026-11-21T05:08:53Z. This is a regression guard only; the active commission logic itself was not modified.


### Expanded precision migration non-interference fixture — 2026-11-21

The populated 0183/0184 migration fixture now additionally includes existing `exchange_rate_snapshots`, `currency_conversions`, and `tahawy_aggregation_book_entries` records. It asserts exact row preservation for both FX currency legs, both precision exponents, the source rate snapshot, conversion rule, and TAHAWY source amount/currency/exponent. Together with the earlier assertions, this protects product/order price snapshots, Association/Referral reward rows, TAHAWY source claims, and the active 250bp commission allocation from unrelated precision migration changes. Exact commit `11cd672fcfb8938cc678988d9c3b6b39b7ed4df2` passed CircleCI at 2026-11-21T05:11:45Z.
\n\n### Full-tail populated FX/gold/TAHAWY preservation evidence — 2026-11-21

The full populated migration-tail fixture in `tests/migration-historical-backfill.test.ts` now also seeds immutable FX and gold valuation lineage before the 0078 checkpoint: an exchange-rate snapshot, a reporting conversion with source/target precision, paired EGP/USD gold price snapshots, a gold-reference conversion, and a TAHAWY aggregation claim carrying source FX snapshot metadata. The fixture applies every remaining numbered migration through the current tail and asserts these rows remain unchanged. The TAHAWY claim is seeded before 0074 and matches the FX snapshot's source currency, rate source and exact effective timestamp.

Exact commit `b1ae76f097f0fc18ce847a2a5d4a577795f984ff` passed CircleCI verify at 2026-11-21T05:29:18Z. This extends, but does not complete, the exhaustive repository-wide populated-upgrade inventory: other currency-bearing descendants, writers, read models, retries and UI consumers still require reconciliation. No historical release ID is inferred and no production registry behavior is activated.


### Owner Budget Surplus exact aggregation and merchant dashboard currency separation — 2026-11-21

Reconciled two currency-sensitive read-model boundaries. The merchant dashboard already groups fulfilled sales by both currency code and the order's immutable \`currency_minor_digits\`; its UI renders each group independently with the precision-aware formatter. The existing \`tests/merchant-dashboard-queries.test.ts\` asserts this split. It does not combine unlike currencies into one scalar sales total.

The owner-only Budget Surplus read model previously used SQLite \`SUM(e.amount_minor)\`. Each entry is constrained to a JavaScript-safe integer by migration 0081, but the sum of multiple individually safe entries can exceed JavaScript's safe-integer range and be rounded when returned as a JS number. Replaced that aggregate with decimal-text source rows and \`aggregateBudgetSurplusMinorTotals\`, which groups by currency, bucket and minor-unit precision using BigInt. It returns \`amount_minor_exact\` as a decimal string and retains \`amount_minor\` only when the total is a safe JS integer; otherwise the numeric field is NULL. Invalid currency, bucket, precision and non-positive/malformed amount inputs fail closed. TAHAWY totals remain un-summed decimal text and are not mixed with live-currency minor units.

Regression coverage: \`tests/exact-minor-totals.test.ts\` covers currency/bucket/precision separation, totals above Number.MAX_SAFE_INTEGER, and malformed source facts. \`tests/owner-financial-read-model-contract.test.ts\` asserts the API reads exact decimal text and does not use SQLite SUM. Exact commit `d55bd48299e28dfe00a359489a4914db148bbd48` passed CircleCI `ci/circleci: verify` at 2026-11-21T05:39:15Z.


## Control-branch reconciliation — 2026-11-21 (release identity propagation)

A focused source re-check on the current control branch confirms the following distinctions. This addendum supersedes earlier statements in this inventory only where it explicitly identifies a later implementation.

### Closed at pure-helper level; persistence propagation remains open

- `src/lib/commerce/tahawy-aggregation.ts` now requires `source_currency_definition_release_id` on each currency-context entry, validates it as non-empty and trimmed, and groups by the complete tuple `(source_currency, source_minor_digits, source_currency_definition_release_id)`.
- `tests/tahawy-aggregation.test.ts` covers separation of identical currency/exponent contexts across distinct release IDs, and fail-closed behavior for missing or malformed release IDs.
- This closes the pure aggregation-key defect only. It does **not** prove that the production TAHAWY claim ledger persists that field or that its database reader supplies trusted source-time evidence. The migration-backed TAHAWY book currently persists source currency and digits but no definition-release ID; do not treat the helper contract as end-to-end lineage.

### Still open at production boundaries

- `src/lib/commerce/currency-conversion-writer.ts` binds the source currency and precision to the fulfilled order snapshot, but obtains target precision through runtime `getCurrencyMinorDigits()`. Neither source nor target definition-release identity is stored in the conversion payload/readback. `currency-conversion-idempotency.ts` therefore cannot compare those release IDs on retries. Existing reporting/comparison-only purpose restriction and database settlement rejection must remain unchanged.
- `src/lib/commerce/merchant-dashboard-queries.ts` still aggregates sales by `(currency, currency_minor_digits)`; the owner Budget Surplus helper likewise groups by currency/bucket/precision. Both require the full tuple before more than one definition release can be activated for the same currency/exponent.
- Product and order source schemas still do not persist a release ID. The current EGP-only product writer and immutable order precision snapshot are not evidence of a registry-bound release.
- Historical rows without source-time release evidence remain `legacy_unknown`. No active release may be backfilled into products, orders, rewards, FX rows, gold quotes, reserves, surplus entries, claims, or reversals.

### Next implementation gate

Do not add isolated release-ID columns to only the conversion writer, dashboard, or TAHAWY claim reader. First complete the table/trigger/writer/reader dependency inventory and close the authoritative-source licensing/review gate. Then implement the additive product → order → allocation → descendant lineage as a coordinated migration sequence, followed by FX/gold two-leg identity, TAHAWY claim/reversal identity, and full-tuple read models. Preserve existing idempotency, no-replace, terminal-state, exact-readback, and settlement fail-closed controls.

Verification classification for this addendum: static source and test-file inspection only; no local Bun execution, hosted D1 rehearsal, production write, registry activation, financial conversion, claim, reversal, payout, merge, or deployment is claimed.


## Migration-level source-time lineage audit — 2026-11-21

This pass inspected migrations `0018`, `0072`, `0183`, and `0184` directly.

### Confirmed persisted state

- `products.currency_minor_digits` and `orders.currency_minor_digits` are introduced by migration `0184`. The migration backfills EGP to 2 digits under the documented EGP-only product writer contract, snapshots order precision from the exact product, and makes those precision/currency snapshots immutable.
- `association_pool_rewards`, `association_reward_tahawy`, and `referral_tree_rewards` receive nullable `source_minor_digits` in migration `0183`. Existing rows remain NULL; the migration explicitly does not invent source-time precision for them.
- `tahawy_aggregation_book_entries` in migration `0072` stores source currency, source amount, and source precision digits, with exact reversal matching. It does not store a currency-definition release ID.
- `exchange_rate_snapshots` and `currency_conversions` in migration `0018` persist currency pair, rate snapshot, amount, digits, rounding and rule version, but no source/target currency-definition release IDs.
- The current conversion writer confirms the source amount/currency/digits against a fulfilled order snapshot, but resolves target digits at runtime and does not persist either side's release identity. Retry equality likewise omits release identity.

### Important consequence

The missing release ID is not a single-column omission. It spans product price source, order snapshot, reward source, TAHAWY claim/reversal, FX snapshot, conversion payload/retry identity, and read-model grouping. Adding a field to only one table would create a partially authoritative lineage and could make the UI imply stronger provenance than the ledger can prove.

### Safe implementation sequence

1. Select and review the authoritative dataset, release cadence, source licensing, and change-control policy. Until then, no production registry seed or active release.
2. Design immutable registry/release tables and a validated currency-definition binding (release ID + currency code + classification + minor digits).
3. Add nullable source/target release references to product/order and reward/FX/conversion lineage with strict insert-time pair validation for newly sourced records. Keep historical NULLs explicitly unknown and non-convertible.
4. Extend conversion payload, persisted row mapping, and idempotency equality together; do not let retries silently cross release boundaries.
5. Extend TAHAWY claim/reversal source snapshots and exact compensation checks together; never infer a release for existing claims.
6. Extend merchant, owner-surplus, and other monetary read-model grouping to include release identity, retaining separate `legacy_unknown` groups.
7. Validate clean-install and populated-upgrade migration paths, trigger immutability, duplicate/concurrent writer races, exact readback, and full CI on the resulting head.

### Scope and verification boundary

This is a migration/code inspection and architecture inventory, not an implementation of release lineage. No migration was authored in this pass. No authoritative source was selected. No legacy row was backfilled. No conversion, TAHAWY claim/reversal, payout, reserve release, settlement, merge, or deployment was performed. Existing EGP two-digit snapshots remain as they are; no policy or commission rate changed.


## Owner-source authorization reconciliation and expanded writer map — 2026-11-21

### Source artifact decision correction

The project owner's 2026-11-21 instruction is recorded in `data/reference/iso-4217/README.md`: the supplied SIX-hosted List One XML may be retained and integrated within SWENETR under the owner's stated responsibility. The separate licence-clarification document is explicitly superseded as an unsent historical draft. Therefore, do **not** treat sending that draft or obtaining a reply as an engineering prerequisite, and do not reopen that same question without materially contradictory evidence or a new owner request.

This repository record is not an independent legal opinion and does not claim SIX issued a separate licence. Keep the exact source bytes, checksum, publication date and provenance intact. This source authorization does not authorize public redistribution of the full dataset, production registry activation, additional transaction currencies, FX settlement, payout, or other money movement.

### Additional concrete lineage observations

- Product/order precision currently enters referral settlement through the fulfilled order's `currency_minor_digits`; the writer copies it into `referral_tree_rewards.source_minor_digits`. The persisted reward snapshot still has no release ID, so the writer cannot prove the exact currency-definition release of the originating order.
- Referral settlement readback and insert projections enumerate `source_minor_digits` for tree rewards, but not a release identity. This affects both settlement persistence and retry/readback contracts, not only reporting.
- Merchant dashboard product and order queries read `currency_minor_digits`; sales aggregation is keyed by currency plus precision. The exact aggregation helper and result contract must be extended together when release lineage is implemented. Do not merge equal currency/precision values across different releases.
- Currency conversion writer readback and inserts currently persist source/target currency and precision plus rate snapshot and conversion rule version. Source precision is checked against the fulfilled order. Target precision remains sourced from the current runtime resolver. Neither leg has a release ID, and conversion idempotency cannot compare a release pair.
- FX source registry, FX evidence, gold-reference conversion and TAHAWY FX conversion are separate policy/evidence modules. Their release lineage must be traced through their actual snapshot DTOs and SQL persistence before a migration; adding release IDs only to `currency_conversions` would not establish source provenance for the upstream FX/gold legs.
- The current migration inventory includes product/order precision (0184), reward precision (0183), FX/conversion snapshots (0018 and later guards), and TAHAWY source/claim guards (0072 and later migrations). None of the inspected definitions establishes an immutable currency-definition release FK across all those source families.

### Revised gate

The remaining blocker is no longer an unanswered dataset-permission email. The technical gates are: (a) finalize exact immutable registry schema and release-review semantics; (b) complete the SQL writer/readback map for every monetary source family and FX/gold/TAHAWY leg; (c) prove additive migration ordering and legacy NULL behavior; (d) implement all source-to-descendant lineage and exact retry equality as coordinated work; and (e) obtain explicit owner approval for a specific release activation after CI evidence. No active release or new currency enablement is implied by this documentation update.


## Test-evidence gap map — 2026-11-21

The existing tests provide useful precision-snapshot protection, but they do not yet prove currency-definition release lineage:

1. `tests/test_currency_precision_migration_upgrade.py` exercises populated upgrades through migrations 0183/0184. It proves preservation of existing monetary/lifecycle fields, NULL precision for unknown reward history, EGP precision backfill, and product/order precision immutability. It does not yet exercise release IDs because no release columns/schema exist.
2. `tests/currency-conversion-idempotency.test.ts` validates exact rate snapshot, currency pair, amount, precision and conversion-rule retry behavior. It has no source/target definition-release identity assertions.
3. `tests/currency-conversion-writer.test.ts` verifies source amount/currency/precision against the fulfilled order, FX snapshot arithmetic and immutable conversion storage. It does not prove source/target release propagation or reject a retry across release identities.
4. `tests/tahawy-aggregation-context-integrity.test.ts` exercises claim/reversal source, amount, currency, precision and FX evidence equality. It does not bind claims/reversals to a currency-definition release.
5. `tests/referral-settlement-writer-sqlite.test.ts` verifies that referral reward precision is inherited from the order, and settlement snapshot/readback is consistent. It does not yet prove release ID inheritance through allocation, referral rewards and settlement attribution.
6. `tests/merchant-dashboard-queries.test.ts` verifies grouping by currency and precision, including exact large totals. It must be extended so equal code/exponent tuples with different release IDs remain separate, and NULL legacy provenance remains a separate explicit bucket.

### Required additions before lineage migration can be considered complete

- Populated upgrade fixture: every pre-existing monetary row remains byte/value-identical; newly added release fields remain NULL; no synthetic current release is backfilled.
- New product/order writer: require an exact resolver-issued tuple only after explicit purpose activation; verify code, exponent and release are internally consistent.
- Allocation and descendants: prove exact tuple propagation and immutable equality across commission, reserve, Association, referral, transaction referral, agency and Budget Surplus source families.
- FX/gold: test independent source and target release IDs, including same currency/exponent under different releases and exact quote snapshot binding.
- Conversion retry: same request + same rate snapshot + same source/target releases is idempotent; any release mismatch fails closed.
- TAHAWY: claim and reversal preserve exact source release identity and cannot compensate a claim with a different release tuple.
- Read models/exports: grouping keys include release identity; legacy NULL is surfaced as unknown and never merged with verified values.
- Migration chain: clean install, populated upgrade, trigger behavior, race/concurrency, exact readback and complete CI.

These are unimplemented acceptance criteria, not claims of current test coverage. Existing passing tests do not close the release-lineage gap.


## Financial source-family schema audit — 2026-11-21

Direct migration inspection adds the following confirmed schema-level gaps to the release-lineage worklist:

- `referral_tree_rewards` has `source_minor_digits` from migration 0183, but no release identity.
- `transaction_referral_rewards` is created with amount and currency in migration 0064 and rebuilt with route-role evidence in migration 0150. The inspected definitions do not add a precision snapshot or currency-definition release identity to this reward row. Its allocation/order consistency checks prove currency equality, not the minor-unit exponent or release.
- `commission_referral_settlements` and `commission_reserve_reclassifications` in migration 0122 bind currency and amount to the allocation/reserve. The inspected definitions do not persist a currency precision snapshot or release identity on those settlement/reclassification rows.
- `commission_component_accruals` and `budget_surplus_tahawy_entries` in migration 0068 bind currency to the allocation but do not persist a currency minor-unit exponent or release identity.
- `association_reward_tahawy` receives `source_minor_digits` in migration 0183, but no release identity. `association_pool_rewards` likewise receives precision but not release identity.
- `referral_tree_reward_path_contributions` in migration 0148 persists amount and currency and validates against the parent reward; it has no independent precision/release fields. It may inherit through a provable immutable parent relationship, but readback/export must resolve and expose the full parent tuple without silently detaching the path contribution.
- `currency_conversions` and gold-reference conversion records have immutable snapshot identities and currency pairs, but the inspected FX/gold migrations do not establish a currency-definition release FK for each leg.
- No release ID is currently present in the inspected commission allocation, reserve, Budget Surplus, transaction referral, Association, referral settlement, FX, gold, or TAHAWY source schemas.

### Design implication

The migration must not indiscriminately add duplicated fields to every descendant. For each source family, first classify whether the authoritative tuple should be stored directly or inherited through a stable immutable FK. Where a row is independently reportable, replayed, exported, or compensated, its readback contract must expose the exact inherited tuple and its guards must prove that the parent relationship cannot be rewritten.

The currently existing `source_minor_digits` coverage is partial; the complete release migration must account for rows that do not yet persist even the precision exponent, not only append release IDs to existing columns. This finding expands the migration and test scope. It does not authorize a partial schema patch.


## Runtime resolver cutover boundary — 2026-11-21

A direct source inspection confirms the currency registry is still a pure, disconnected resolver:

- `currency-definition-registry.ts` accepts a trusted in-memory snapshot and validates release/definition/purpose/review/activation event consistency. Its module comment explicitly says it is not wired to product/order writers and contains no database access, seed or activation side effect.
- `currency-minor-units.ts` still resolves precision through runtime `Intl.supportedValuesOf("currency")` and `Intl.NumberFormat`. It rejects unsupported codes and exponents outside 0–4, but runtime ICU data is not a pinned SWENETR source release and may vary by runtime version.
- The current currency conversion writer calls `getCurrencyMinorDigits` for target precision. This remains a runtime-derived value, not an activated registry tuple.
- Therefore, the pure registry resolver's tests do not prove operational source-of-truth adoption. The cutover must replace runtime precision resolution only after the immutable registry storage, activation event writer, server authorization, and product/order snapshot propagation are implemented together.
- Keep the current EGP-only product creation contract unchanged during this work. Do not infer that because ISO List One is stored in the repository, all ordinary-currency candidates are enabled for commerce.

### Runtime cutover acceptance tests

1. No product/order writer can accept a caller-supplied release ID or minor exponent as authority.
2. A server resolver returns one exact `(currency, minorDigits, releaseId)` tuple for the requested purpose, or fails closed.
3. A new release activation affects new writes only; previously persisted product/order snapshots remain unchanged.
4. Runtime/ICU version differences cannot change a persisted tuple or alter a conversion retry.
5. A missing/inactive/suspended release, missing purpose policy, fund/metal/special-purpose classification, or NULL/out-of-policy exponent blocks new writes.
6. Existing NULL release lineage remains explicitly unknown; no silent fallback to the active release.


## Commerce API source-writer trace — 2026-11-21

Direct inspection of `src/lib/api/commerce.functions.ts` establishes these active writer boundaries:

- Product creation inserts `currency_minor_digits` and current product pricing is guarded to EGP. The writer still uses the existing EGP precision contract; it does not resolve or persist a registry release ID.
- Order placement reads product currency and precision, checks the precision range, includes both in the stock compare-and-swap predicate, and copies them into the order insert. Its early idempotency readback returns currency and precision but has no release identity.
- Commission allocation creation validates the order's precision snapshot before allocation. The allocation row stores currency and financial amounts, but no explicit precision/release tuple; downstream writers must retain an immutable join to the exact order/allocation.
- Association minor-unit and Association TAHAWY reward inserts copy `order.currency_minor_digits` into `source_minor_digits`. This proves the exponent source but not the currency-definition release.
- Commission component accrual and commission reserve inserts carry allocation linkage and amounts; the inspected writer does not persist an independent precision/release tuple on those rows.
- Association residual Budget Surplus entries persist currency and amount with allocation linkage; they do not persist a release ID. Read models currently join back to the order to obtain precision.
- TAHAWY claim/retry/readback paths load source reward currency and precision, compare the Association paired projections, and persist source currency/digits in the claim book. The claim payload has no release ID, so it cannot distinguish two approved definitions with equal code/exponent.
- Owner Budget Surplus read models join entries back to orders and group by currency, bucket and precision. The key must eventually include release identity, and legacy NULL release context must remain separate.

### Consequence for coordinated migration design

The order is the current precision source for the active commerce path, but it is not yet a release-proven source. A complete migration must make the product/order tuple authoritative first, then either copy or provably inherit it through commission allocation, Association, reserves, referral/transaction referral, Budget Surplus, TAHAWY and every readback. It must not resolve a new active release at fulfillment, settlement, claim, or dashboard-read time for an old order. Existing commission policy and the 2.5% rate are outside this change and remain untouched.


## Read-model and UI formatter trace — 2026-11-21

Direct inspection of the current dashboard and monetary helpers identifies these exact consumer boundaries:

- `exact-minor-totals.ts` aggregates Budget Surplus-style rows using `(currency, bucket_key, currency_minor_digits)` and other monetary totals using `(currency, currency_minor_digits)`. The use of `BigInt` for exact accumulation is correct for integer preservation, but the grouping key is incomplete once more than one definition release exists.
- `merchant-dashboard-queries.ts` returns sales grouped by currency and precision. It must expose release identity and verification state in both SQL grouping and result DTO; changing only the formatter would leave merged totals.
- `dashboard.tsx` keys displayed sales by currency plus precision and formats values with `formatMinorCurrencyExact`. The key and money formatter currently have no release ID. This is a presentation reflection of the upstream aggregation gap, not an independent source of truth.
- `format-minor-currency.ts` accepts an amount, currency and precision and uses `Intl.NumberFormat` for display. It does not resolve or validate an immutable definition release. It should remain a presentation formatter only; callers must provide a verified context or an explicit legacy-unknown display state.
- `orders.tsx` formats order unit price and total from saved currency/precision. Its displayed snapshot currently cannot expose whether the tuple is release-verified because the order schema has no release ID.
- Product/dashboard and order views already show an unavailable/unknown precision message when precision is NULL. The release-aware equivalent must distinguish known precision with unknown release from a fully verified tuple; do not conflate these states.

### Read-model acceptance criteria

1. SQL sums/grouping, TypeScript aggregation helpers, DTO contracts, UI React keys and exports all include the same release identity.
2. Equal currency and precision with different release IDs are separate rows/totals.
3. A NULL release ID is surfaced as `legacy_unknown`, even when code and digits are known; it is never merged with a verified release group.
4. Formatters do not choose precision or release identity. They format only a validated caller-supplied tuple; unknown provenance is labelled rather than silently upgraded.
5. Exact BigInt accumulation, safe-integer output behavior, current locale display, and all existing commission/accounting totals remain unchanged.
