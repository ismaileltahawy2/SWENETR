> **Implementation status correction — 2026-12-03:** This document's original 2026-11-05/06 registry requirements are design provenance. The current #218 source now implements an owner-only bulk ISO 4217 import/approval workflow against SIX List One, an immutable version/event/current-registry model, and product create/reprice guards that read active approved definitions and snapshot precision/version. The implementation requires explicit owner authentication, a reason and confirmation phrase; the workflow has not been invoked or verified against a live database in this review, so no active currency count or foreign-currency production availability is claimed. Runtime `Intl` is diagnostic only. The current scope is all eligible numeric-precision transaction-currency rows that pass the parser's fund/special-code exclusions—not every ISO XML row. Historical EGP-only and “no registry exists” checkpoints below are superseded as source-state descriptions. No FX settlement, commission posting, TAHAWY conversion, payout or production deployment is authorized.

# SWENETR Currency Precision Contract — P0-A2 Design

**Status:** Design contract; not an activation authorization.  
**Scope:** Currency minor-unit precision for TAHAWY source records, aggregation claims, and currency conversion arithmetic.  
**Safety invariant:** No cash movement, TAHAWY settlement, SWENETR issuance, conversion, or fee posting is enabled by this document.

## Problem statement

`src/lib/commerce/currency-minor-units.ts` currently resolves digits through the running JavaScript `Intl`/ICU data. Persisting only `source_minor_digits` preserves the number that was observed, but not the policy/data provenance that produced it. A later runtime can resolve a different supported-currency set or precision while old rows remain unchanged. A database range check (0–4) cannot prove that a currency/digit pair is canonical.

## Required contract for new financial source records

1. **Versioned project-owned registry.** Precision used for financial records must come from a project-maintained, versioned registry whose entries are reviewed and testable. Each registry version has an immutable identifier; each entry identifies an uppercase currency code, minor-unit digits, and the policy/source reference used to approve it. Do not label runtime `Intl` output as a reproducible registry version.
2. **Fail closed.** A source currency without an entry in the explicitly active registry version cannot create a new record that depends on its precision. Do not guess two digits or silently fall back to the host runtime.
3. **Snapshot at source creation.** New monetary source records preserve currency code, integer minor amount, resolved digits, and registry version together. Aggregation claims must match those values to their source entitlement, not just match the currency and nominal amount.
4. **Database enforcement.** Use a registry table or another immutable schema representation with unique version/code keys and constrained digits. New records must reference a known version/code pair and match the registry digits. Registry versions and referenced entries must not be mutated in place; publish a new version for corrections.
5. **Runtime independence.** Arithmetic and validation for an already-snapshotted record must use the persisted precision contract, not re-resolve its historical precision from current `Intl` data. Runtime metadata may be used only as a diagnostic comparison, never as the historical authority.
6. **No cross-currency addition.** Keep TAHAWY and source amounts partitioned by currency and precision context. A common-currency valuation requires its own approved, timestamped FX evidence; currency precision is not FX evidence.
7. **No financial activation.** This contract does not establish a canonical SWENETR value or authorize conversion, fee calculation/posting, debit/credit, issuance, redemption, or settlement.

## Existing rows and migration policy

- Do not backfill a historical registry version by guessing the runtime or ICU version.
- Do not rewrite historical source amounts or precision values merely to satisfy a new constraint.
- Preserve existing rows as explicitly **legacy / provenance unknown** until evidence supports a deterministic mapping.
- New writes should require a known registry entry after the registry and migration have been reviewed.
- Existing unknown rows must not be promoted into an operational conversion or settlement path. If read-only reporting is retained, label the provenance gap clearly.
- Migration acceptance must cover both a clean database and a populated pre-migration database. Any backfill must be evidence-based, reversible where possible, and separately reviewed.

## Implementation sequence

1. Inventory every writer and reader of `currency`, `amount_minor`, and `source_minor_digits` across reward accrual, Association pools, referral rewards, conversion snapshots, and TAHAWY aggregation.
2. Choose and record an auditable source for the initial registry; enumerate all currencies actually required by existing code/tests. Do not create a misleading partial registry that appears to support every ISO currency.
3. Add immutable versioned registry schema and reviewed seed data; add constraints/triggers for currency/version/digit agreement.
4. Update source writers to snapshot the active registry version and digits atomically with the amount/currency.
5. Update aggregation claim creation and replay validation to compare the full source precision context; keep client-supplied precision ignored.
6. Add tests for known/unknown currency, wrong digits, unknown version, attempted registry mutation, mismatch between source and claim, duplicate/replay behavior, reversals, and mixed-currency partitioning.
7. Test migration from a clean schema and a populated pre-migration fixture. Preserve legacy unknown provenance rather than fabricating it.
8. Recheck CircleCI on the exact final commit and inspect failures before acceptance.

## Current source and registry state — 2026-12-03

- `src/lib/commerce/currency-minor-units.ts` exports `getRuntimeCurrencyFractionDigits` for runtime ICU/Intl diagnostics only. The helper explicitly denies authority for accounting precision, commerce eligibility, commissions or financial snapshots.
- `src/lib/api/product.functions.ts` contains the owner-only `importAndApproveAllIso4217Currencies` workflow. It fetches the current SIX ISO 4217 List One XML directly from the official source, validates the publication/root/row structure, computes a SHA-256 over the received artifact, and derives a source-release identity from its publication date.
- The import requires the authenticated configured project owner, a non-empty approval reason, and the exact confirmation phrase `اعتماد جميع عملات ISO 4217`. It excludes fund rows and designated non-transaction/special codes, skips rows without a numeric minor-unit value, validates duplicate definitions, and refuses partial/inconsistent imports. It writes immutable currency-definition versions, source-bound registry events/current pointers and withdrawal records in one D1 batch, then reads back and checks the active definitions.
- Product creation and merchant price updates now query the active approved currency registry and snapshot the definition version and minor-unit precision. Public product reads join against the active registry/version. Unsupported, withdrawn or unapproved currencies fail closed.
- **Activation state is not inferred from source presence.** The owner-only status endpoint can report the actual database state, but this source review did not query a live database or invoke the import. Therefore it does not establish that all eligible SIX definitions have already been activated in any deployed environment.
- “All ISO currencies” means all rows eligible under the implemented parser and allow/deny rules, not every XML record. Fund instruments, precious metals/testing/special codes excluded by the implementation, rows marked N.A., and no-code records are not automatically approved as ordinary commerce currencies.
- Existing financial rows must keep their own precision and provenance; do not assign the latest registry release retroactively. New order, commission and TAHAWY writers must inherit the active approved definition bound to the immutable source order.
- SIX is the selected official source in the current owner-gated importer. This code does not authorize FX conversion in financial reporting, commissions, reserves, wallets, TAHAWY, settlement or payout. Product-display FX remains separate and indicative only.


## Diagnostic evidence added — 2026-11-05

A full local parser audit of the retained 2026-09-17 XML found 178 unique codes (165 with numeric minor-unit values and 13 marked N.A.). Node.js 22.16.0 / ICU 77.1 `Intl.supportedValuesOf("currency")` returned 162 codes; 11 source-listed codes were absent from that runtime list (BOV, CHE, CHW, CLF, COU, MXV, USN, UYI, UYW, VED, XAD). Among the 154 numeric-precision codes that passed the runtime support check, 13 returned incorrect digits: AFN, ALL, IRR, IQD, KPW, LAK, LBP, MGA, MMK, RSD, SOS, SYP, YER. The XML contains 280 rows (277 coded, 3 no-code), 10 fund rows, and no conflicting duplicate code mappings. This is an artifact-local Node diagnostic only; Bun and Workerd runtime values are measured separately by the CI diagnostic. SIX source authority is independently verified; the retained file is not yet byte-authenticated against a fresh origin download, and reuse/redistribution terms remain unresolved.

The active code uses runtime precision in the reporting-conversion action, the conversion writer, and TAHAWY aggregation source-claim creation. Product creation is currently EGP-only and hardcodes two digits. Do not infer that all paths are currently exposed to the mismatches; trace the currency values actually reachable in each path. Until the registry source/scope and migration are approved, keep runtime behavior unchanged rather than making an unreviewed partial replacement. Existing financial rows must remain immutable.

## Confirmed writer/read-path additions — 2026-11-05

Verified implementation details:

- Product creation remains EGP-only and converts with `majorToMinorUnits(price, 2)`; no multi-currency product support is implied.
- TAHAWY aggregation claim creation derives source facts from the authenticated user's held reward and fulfilled order, resolves digits through runtime `Intl`, and stores digits without a registry version.
- Aggregation reporting groups only by currency and digits. A future registry version must become part of the context key, while old rows remain `legacy_unknown`.
- The conversion writer resolves source/target digits from runtime metadata at persistence time; retry identity has no registry release field.
- Pure FX/TAHAWY arithmetic accepts explicit digit counts and cannot independently establish their provenance.

These findings do not complete the writer inventory and do not authorize a registry seed or migration.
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

## Pinned Bun and local Workerd precision comparison — 2026-11-05

- CircleCI now installs and asserts exact Bun version `1.4.4` using the version-tag installation form documented by Bun. Official release: https://github.com/oven-sh/bun/releases/tag/bun-v1.4.4; versioned installation guidance: https://bun.com/docs/installation.
- The Worker precision probe uses `wrangler.cloudflare.jsonc` (compatibility date `2026-10-12`, `nodejs_compat`) and the repository-pinned Wrangler `4.151.1`. It runs with `wrangler dev --local`, which executes local Workerd; it is not a production Cloudflare deployment or a measurement of the live account runtime. Cloudflare's local-development documentation describes this local Workerd boundary: https://developers.cloudflare.com/workers/local-development/.
- The diagnostic compares 18 bounded List One test vectors in Bun and local Workerd: the 13 Node/ICU mismatch codes plus EGP, JPY, BHD, CLF, and UYW. It reports runtime versions where exposed, supported currency counts, source-vs-Intl differences, and cross-runtime differences. Mismatches are diagnostic output, not a reason to change the accounting resolver.
- CI stores the report at `test-results/currency-precision-runtime.json` as a job artifact. The latest artifact-producing commit is `d957bd562aedb08fcd6ee130a8ff31091533d920`; its exact CircleCI status is pending at the time of this entry. Earlier exact commit `d3e71fd88123dc748478840052dbc5099b7ccf3b` passed the pinned Bun and diagnostic execution path before artifact persistence was added.
- The CircleCI base image remains `cimg/node:22.14`; this change pins Bun but does not claim a fully digest-pinned container image or an exposed production Workerd/ICU build identifier.

No registry migration/seed, supported-currency expansion, resolver replacement, historical precision backfill, FX settlement, TAHAWY claim/reversal, payout, reserve release, deployment, or financial record mutation was performed.

## Cross-domain source-time precision tuple — 2026-11-05

The earlier TAHAWY-specific contract is extended to the full commerce and financial lineage. A verified new monetary source fact must preserve this tuple atomically:

`currency` + `currency_minor_digits` + `precision_release_id`

The tuple is not interchangeable with commission-rate/split versions, FX quote versions, or TAHAWY conversion rules.

### Immutable registry evidence model

1. **Source artifact:** exact original bytes, source/final URL, UTC retrieval time, available HTTP headers, byte length, SHA-256, parser/importer version, and validation report. A decoded browser/text extraction is not a byte-preserving artifact.
2. **Registry release:** immutable internal release ID linked to one or more reviewed source artifacts, parser/schema version, effective interval, approval evidence, and lifecycle state.
3. **Definition row:** release-scoped currency code, numeric code, canonical name, minor digits, classification (ordinary currency/fund/precious metal/special-purpose/no-currency), source-row locator, and review state. Only explicitly eligible rows may be activated.
4. **Activation event:** append-only owner action with actor, timestamp, selected release, reason, and evidence. Importing a source or publishing a new release never activates it automatically.

A correction creates a new release and activation event; it never mutates an activated release or rewrites existing source facts.

### Propagation and equality rules

- Product creation/edit: server selects an active eligible definition; client cannot provide digits or release ID.
- Order creation: copy the exact product tuple into the immutable order snapshot in the same stock/order transaction. A concurrent product tuple change rejects the order without consuming stock.
- Commission allocation: copy the exact order tuple; preserve the commission rate basis-point/version and split version as separate facts.
- Association, reserves, Budget Surplus, referral rewards/path contributions, referral settlement/reclassification, component accruals, TAHAWY claim/reversal and every amount-bearing descendant: copy the parent's tuple exactly. Child writes fail if parent tuple is missing, inactive, or mismatched.
- FX reporting conversion: bind both source and target tuples to the immutable rate snapshot and conversion identity. Do not enable settlement FX through this precision migration.
- Read models and display: return the tuple and provenance state. Do not infer historical digits from `Intl`, ICU, or a currently active registry. Unknown legacy amounts remain raw/unverified and cannot enter precision-dependent totals, settlement, reversal, collection, or payout.

Any aggregate of monetary amounts must group by the complete context: currency + minor digits + definition release ID + ledger/component/bucket. If the tuple is missing or legacy-unknown, do not aggregate monetary values; counts and row-level raw amounts may still be shown with an explicit warning. A same-currency/same-exponent value from a different release remains a separate context unless a reviewed equivalence rule is approved.

### Coordinated implementation order

1. Close Stage 0 source evidence, exhaustive writer/read-model/schema inventory, license/update policy, and owner/legal/accounting review.
2. Add immutable artifact/release/definition/activation schema only after separate approval; seed and activation are separate operations.
3. Update product and order source writers together, then allocation/fulfillment and exact replay/readback.
4. Add tuple propagation to all financial descendants with parent-child database guards; no mixed rollout where some descendants accept missing tuple data.
5. Update FX, TAHAWY claim/reversal, owner/merchant/customer read models and formatters. Keep all financial movement disabled.
6. Test clean and populated migrations, exact retries, stale parent changes, mismatched child tuples, concurrent stock reservation, rollback, D1/Worker parity, backup/restore and explicit owner activation.

### Current state

This is a design contract only. The active implementation still has no immutable currency-definition release ID on product/order/allocation or financial descendants. Current EGP-only writers and the diagnostic probe do not constitute a registry. The user-supplied List One raw file has a reproducible local hash but has not been independently authenticated byte-for-byte against the SIX origin; licensing/reuse and activation remain separate gates. No schema, seed, backfill, currency expansion, FX settlement, TAHAWY movement, or production deployment is authorized by this document.


## Source authority verification — 2026-11-05

SIX's official Financial Data Standards page independently identifies SIX as the official ISO 4217 Maintenance Agency and links the current List One XML. The official XML endpoint is `https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml`. The endpoint was discoverable from the official page, but the retrieval layer rejected its XML content type, so the user-supplied 2026-09-17 file was not independently byte-matched to a fresh origin response.

This upgrades the source-authority evidence, not the project approval state: redistribution/licensing terms, the exact supported-for-commerce subset, effective-date semantics, and owner approval remain open. No registry seed or runtime resolver replacement is authorized by this verification.


## Full source-artifact parser verification — 2026-11-05

A local non-vendoring inspector, `scripts/inspect-currency-list-one.mjs`, was added. It parses a caller-supplied XML file, validates structural and duplicate-code invariants, and emits summary metadata and runtime comparisons without adding the source dataset to the repository. It was executed against the retained file in Node.js 22.16.0; output counts and mismatch sets are recorded in the Registry Plan. Node smoke assertions passed. The Bun test file `tests/currency-list-one-inspector.test.ts` has been added, but the CI result for the commit is pending at the time of this entry. No registry seed, production resolver change, or financial mutation occurred.


## Owner clarification — financial precision versus display precision — 2026-11-06

The owner clarified that FX is required only for customer-facing indicative product-price display. It is not required for commission calculation, commission/financial reporting, reserves, wallets, settlement or payout. All commission and entitlement amounts remain in the deal currency; financial reports partition totals by currency.

The architecture must keep three concepts distinct:

1. **Financial source precision:** authoritative minor-unit digits and immutable registry provenance for product/deal prices, order snapshots, commission basis and financial ledger amounts. New non-EGP financial writes must remain blocked until a versioned, legally usable currency registry is approved and activated.
2. **FX quote evidence:** a source-attributed rate, pair, direction and timestamps used only to derive a customer-facing indicative equivalent. The FX provider is not the authority for currency minor-unit digits.
3. **Display formatting/rounding:** the number of digits and rounding used to render the indicative equivalent. This is presentation-only and must never be passed into order, commission, reserve, wallet, settlement or payout writers.

Current commerce facts remain: `createProduct` hardcodes EGP and two digits; `placeOrder` rejects non-EGP before inventory reservation; product/order schema stores currency and integer minor amounts but no precision-registry release; the storefront renders non-EGP minor units as unknown precision. These guards must not be bypassed by adding a display quote.

The existing place-of-sale transaction-currency rule remains in force. A customer's selected/home display currency is independent and cannot change the deal currency. See `docs/FOREIGN-CURRENCY-PRODUCT-DISPLAY-ARCHITECTURE.md` for the full contract.

No registry was seeded, no non-EGP financial writer was enabled, no display precision resolver was selected, and no runtime/schema/financial/history change was made by this clarification.


## Owner policy supersession — 2026-11-07

The owner-approved FX boundary recorded in `FX-DISPLAY-ONLY-OWNER-DECISION.md` and `P0-A-FX-SCOPE-BOUNDARY-AND-REGISTRY-RECONCILIATION.md` supersedes any earlier wording in this document that describes reporting/comparison FX as an intended future financial use case.

- New FX retrieval is allowed only as a separately approved, indicative customer-facing product-price display feature.
- No new FX conversion is permitted for financial reporting, commission reporting, settlement, reserves, wallets, accruals or payout. Financial reports remain partitioned by transaction currency.
- The legacy `purpose='reporting'` and `purpose='comparison'` conversion writer paths are retired for new writes. Migration 0158 and the application writer reject both purposes. Historical rows remain immutable/read-only.
- Any future display quote must use an isolated display-only read model/cache, not `currency_conversions`, `exchange_rate_snapshots` financial conversion writers, or TAHAWY FX conversion helpers.
- Source precision and immutable registry provenance remain separate from FX quote evidence. No registry seed, foreign-currency activation, FX provider, or ingestion is approved by this clarification.

Treat older references to reporting/comparison conversion as historical implementation notes, not current requirements or authorization. The remaining registry/licensing and product-display gates are unchanged.


## Current-state correction — 2026-11-07

This section supersedes earlier references in this contract to `getCurrencyMinorDigits`, runtime-derived TAHAWY precision, and new reporting/comparison FX writes.

- The runtime helper export is now `getRuntimeCurrencyFractionDigits`. It reports only executing-runtime Intl formatting metadata; it is not an ISO/accounting precision authority and has no approved commerce use.
- `recordMyTahawyAggregationChoice` no longer calls a runtime precision resolver. It rejects non-EGP source currency and snapshots the current EGP two-digit policy only. The SQL migrations 0159 and 0160 reject FX evidence and non-EGP/non-two-digit precision on new TAHAWY aggregation claims, respectively; historical rows and exact reversals remain preserved.
- The reporting and comparison conversion writer paths are retired for new writes. Application code rejects both purposes before DB access, and migrations 0158/0159/0160 preserve the no-new-financial-FX and EGP-only TAHAWY claim policies. Historical conversion/aggregation records remain immutable.
- The only permitted future FX purpose is a separately approved indicative customer-facing product-price equivalent, isolated from all financial/TAHAWY ledgers. No quote model/provider/ingestion is implemented or approved.
- Current product creation and ordinary order/commission transaction currency remains EGP-only. No registry release or foreign-currency activation exists.

Earlier statements describing runtime Intl as the active TAHAWY precision resolver or reporting/comparison FX as a supported new-write path are historical audit notes, not current behavior or authorization.
