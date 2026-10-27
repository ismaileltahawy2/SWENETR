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
