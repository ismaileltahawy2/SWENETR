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

The last checked branch head was `707b77db96c0c3a069b567377af09d1af278ee34`. GitHub's combined status reports `ci/circleci: verify` as **failure** for CircleCI run [1945](https://circleci.com/gh/ismaileltahawy2/SWENETR/1945). This inventory-only checkpoint does not claim to fix that failure; obtain the exact failing step/log before attempting a code repair.

## Decision gate

**Do not implement a production registry seed or migration until items 1–4 above have evidence.** A conservative, complete inventory is safer than a superficially comprehensive list or an unreviewed precision source.
