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

## Current evidence and open items

- `getCurrencyMinorDigits` currently uses runtime `Intl` metadata and fails closed for unsupported/malformed codes.
- TAHAWY aggregation claim creation derives precision on the server; clients cannot supply it.
- Migration `0119_tahawy_aggregation_source_amount_required.sql` enforces source amount/currency matching for new claims.
- The current aggregation book persists `source_minor_digits`, but not a registry/policy version that can reproduce its provenance.
- The exact approved initial registry data source and evidence-backed treatment of historical rows remain open. Do not bypass these gates by using an invented ICU version.

## 2026-11-12 implementation checkpoint — partial numeric snapshot only

The repository now contains migration 0183 and source-writer/API changes that preserve `source_minor_digits` on newly created Association minor-unit rewards, Association TAHAWY rewards, and Referral Tree rewards. The exponent is immutable on those source rows; TAHAWY claim validation, replay, and ambiguous retry use the stored exponent. Existing rows remain NULL and fail closed for new precision-dependent claims. These changes passed CircleCI on the exact commits recorded in `docs/DAILY-PROGRESS-REPORT.md`.

The pure TAHAWY aggregation helper now requires and partitions by `source_currency_definition_release_id`, and returns that release identity in each context. This prevents same-code/same-exponent entries from different releases from being combined by the helper. The helper does not resolve IDs; callers must supply them from trusted persisted source evidence.

**This checkpoint does not satisfy the versioned registry contract in this document.** The current source writers still obtain the numeric exponent from runtime `Intl`/ICU and do not persist a release ID. Migration 0183 stores only a number, not the release that justified it. The source-to-order-to-allocation chain remains incomplete, and no persisted read model can yet supply the new helper's release identity. The SIX raw-byte artifact, SHA-256, parser validation, reuse/licensing review, registry schema, reviewed EGP release, and explicit activation remain open. No legacy backfill or financial activation is authorized.

## SIX ISO 4217 source reconnaissance — 2026-11-12 (candidate edition, not activated)

The current SIX Financial Data Standards page identifies SIX as the ISO 4217 Maintenance Agency and describes its current and historical currency lists as available online free of charge. It links List One (current currencies and funds) in XML and List Three (historical currencies and funds) in XML. The page states that the lists change when a currency is created, withdrawn, or altered.

- Official SIX standards page: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- Official List One XML endpoint linked by that page: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
- Official List Three XML endpoint linked by that page: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-three.xml

A secondary public repository, `unitsml/iso4217`, describes `raw/list-one.xml` as a verbatim SIX List One snapshot published `2026-09-17`, and its fetch script points to the same official SIX List One URL above. The fetched mirror text begins with XML root metadata `Pblshd="2026-09-17"`. This is useful source-chain reconnaissance and identifies a candidate edition for byte-level comparison; it is **not** proof that the mirror bytes equal the official endpoint response retrieved on this date.

- Secondary snapshot description: https://github.com/unitsml/iso4217/blob/main/README.adoc
- Secondary fetch script: https://github.com/unitsml/iso4217/blob/main/scripts/fetch.sh
- Secondary raw snapshot: https://github.com/unitsml/iso4217/blob/main/raw/list-one.xml

No official response body was captured as a binary artifact in this work session. No official response headers, exact byte length, SHA-256, or byte-for-byte comparison with the secondary mirror were established. The secondary repository reports its license as `NOASSERTION`; SIX's statement that lists are available free of charge does not, by itself, settle redistribution or derivative-database licensing. Therefore:
- do not seed a production registry from the mirror;
- do not treat `2026-09-17` as an activated SWENETR currency-definition release;
- do not invent a release identity or backfill historical source precision;
- keep legal/reuse review, official-byte capture, parser validation, and explicit owner activation as separate release gates.

This source reconnaissance narrows the acquisition path but does not close the provenance or licensing gate.

### Conversion-record provenance gap — 2026-11-12

A further schema/writer cross-check confirms the same missing release identity exists in the FX conversion ledger:

- Migration `0018_currency_conversion_snapshots.sql` stores `source_minor_digits` and `target_minor_digits` on immutable `currency_conversions` rows, but neither field references a currency-definition release. `exchange_rate_snapshots` stores rate source and timestamps, not the ISO currency-definition edition used for the two exponents.
- `src/lib/commerce/currency-conversion-writer.ts` resolves both exponents from the current runtime `Intl`/ICU metadata and compares them to caller-provided numeric values before writing. This correctly avoids trusting caller precision, but it does not make the metadata edition reproducible.
- Migration `0052_currency_conversion_settlement_fail_closed.sql` blocks settlement-purpose conversion rows, and the current writer accepts only reporting/comparison. No settlement capability is introduced here.

Thus TAHAWY source rows and reporting/comparison conversion rows preserve numeric precision snapshots, but neither yet persists a verified currency-definition release identity. Do not infer a release from the FX rate snapshot ID or conversion-rule version; those identify different evidence domains. A future registry migration must cover both source-entitlement precision and conversion source/target precision, while preserving existing conversion rows as provenance-unknown rather than backfilling from current runtime metadata.

### Product-to-order precision lineage gap — 2026-11-12

The writer inventory identified an earlier point in the price lifecycle that still lacks a precision snapshot:

- `products` stores `price_minor` and `currency`, but no `currency_minor_digits` or currency-definition release ID.
- The current `createProduct` endpoint is EGP-only: it inserts currency `EGP` and calls `majorToMinorUnits(data.price, 2)`. The two-decimal input policy is present in application code, not persisted as product metadata.
- `placeOrder` copies the product's integer price and currency into the order, but `orders` likewise has no minor-unit exponent or definition-release identity. Its immutable monetary snapshot is therefore amount + currency, not amount + currency + precision provenance.
- Association reward creation and Referral Tree settlement currently resolve `getCurrencyMinorDigits(order.currency)` / `getCurrencyMinorDigits(attribution.currency)` at fulfillment/settlement time. Migration 0183 then freezes that observed number on reward rows. This is a source-reward-time snapshot, not proof of the precision used when the product price or order was originally created.
- The current product creation path only writes EGP, but database schemas permit other three-letter currencies. Do not generalize the EGP two-digit application path to non-EGP products or backfill unknown non-EGP rows.

**Numeric product-to-order precision snapshots are now implemented in migration 0184.** The migration adds nullable `currency_minor_digits` to products and orders, backfills existing EGP rows to 2 based on the historical EGP-only product writer, and leaves all other currencies NULL. EGP product creation persists the runtime-resolved numeric exponent; order placement copies the exact product exponent and rechecks it in the stock-reservation predicate. Database triggers preserve the product/order snapshots, reject currency changes after the snapshot, and reject orders whose product has no known precision. Fulfillment's Association reward writer and Referral Tree settlement writer now consume the immutable order precision instead of resolving it again at fulfillment time. Order idempotent replay also requires a valid stored precision.

Migration tests cover populated legacy EGP rows, preservation of legacy USD product/order precision as NULL, new EGP product/order inserts, rejection of a new order for an unregistered USD product, and attempts to mutate precision/currency. The local D1 smoke script checks the new columns and guards. CircleCI `verify` passed on branch head `f7cf17a8a6c8ac9ab08cc2076170d364f7bc55ee`.

This closes the **numeric precision continuity** gap for the current EGP product/order path, but does not satisfy the full versioned registry contract: product creation still obtains EGP digits from runtime `Intl`/ICU, and no currency-definition release ID is persisted. Non-EGP products/orders remain precision-null and fail closed.

The reporting/comparison conversion writer now re-reads its fulfilled order source and requires the requested amount, currency, and source precision to match the immutable order snapshot. It no longer re-resolves the source exponent from current runtime metadata. The target exponent is still resolved from runtime `Intl`/ICU, and neither source nor target definition-release IDs are stored on `currency_conversions`. The registry/release layer and official SIX byte-level provenance remain open.

### Reporting conversion source-boundary checkpoint — 2026-11-12

`createOrderReportingConversion` now reads `orders.currency_minor_digits` from the owned fulfilled order and fails closed if it is missing or invalid. `persistCurrencyConversion` independently re-reads the fulfilled order by reference ID and verifies exact source amount, source currency, and source precision before writing. It currently accepts only `referenceType="order"`; unsupported source-reference types fail closed rather than relying on caller-supplied precision. Target precision is still resolved from runtime `Intl`/ICU and compared with the requested target precision.

The writer tests now use a migrated EGP order as the source and verify rejection of changed source amount, currency, precision, unsupported reference type, and target precision mismatch. CircleCI `verify` passed on commit `35cda6b38c1e4feb447f000c18481ae00e8721a3`. This is source-snapshot binding, not a versioned registry release; no settlement conversion is enabled.

The local Worker/D1 HTTP/RPC suite additionally places a routed order through the real `placeOrder` endpoint and reads back both `orders.currency_minor_digits` and its source `products.currency_minor_digits`; the test requires the exact `2|2` EGP pair. CircleCI `verify` passed with this assertion on `09163536c945524061898dc8bb3ff09caac01e39`.

The legacy order backfill was narrowed after review: an EGP order receives the numeric value `2` only when its linked product is also EGP and that product was backfilled to precision `2`. An EGP order with a missing/mismatched product lineage is not assigned precision by the migration and remains fail-closed. CircleCI `verify` passed on commit `849f57063353479fdc47a6c92dcfb1e8f7b4a9ab`, including the populated legacy USD preservation case.


## 7. PDSE source-to-migration trace checkpoint (2026-11-13)

The source evidence map now pins migrations 0183/0184 and the populated migration test by exact Git blob SHA. The financial lineage validator recognizes an explicit `schema_migration` node type and verifies each referenced file's repository path and source line range.

The seven-flow map now connects:
- product/order precision migration 0184 to the checkout/order writer and its populated EGP/USD migration test;
- TAHAWY source precision migration 0183 to the TAHAWY claim writer and populated migration-tail evidence.

Test classifications remain conservative: the 0184 test directly asserts legacy/new EGP snapshots, unknown USD precision, order rejection, and immutability; the migration-tail test demonstrates preservation through the migration tail but is not treated as a dedicated assertion of every 0183 column. No release IDs are inferred from numeric digits.


## 8. Commission allocation and descendant precision checkpoint (2026-11-13)

The P0-A lineage inventory now follows the validated order precision into fulfillment and the financial descendants. Static source inspection confirms:

- Fulfillment rejects an order without a valid stored `currency_minor_digits` before creating the commission allocation.
- The `commission_allocations` insert persists the currency and monetary components, but does not persist an explicit minor-digit or currency-definition release ID.
- Association minor-unit rewards and Association TAHAWY rewards copy the order's numeric precision into `source_minor_digits`; migration 0183 makes that numeric field immutable.
- Referral Tree reward materialization reads the order's stored numeric precision and writes it to `source_minor_digits`.
- Transaction-referral reward materialization stores amount and currency without an explicit precision/release tuple. Its provenance must remain anchored to the immutable order/allocation rather than a fresh runtime lookup.

This establishes numeric precision inheritance on selected descendants, not complete currency-definition provenance. The remaining allocation/descendant release identity is represented as an explicit gap in the executable lineage map. No allocation schema, reward writer, referral writer, reserve, surplus or settlement behavior was changed.


## Official ISO/SIX source-rights checkpoint — 2026-11-21

A fresh review of the current official pages narrows, but does not fully close, the source-rights question:

- ISO's current ISO 4217 page identifies SIX Financial Information AG as the Maintenance Agency and states that ISO allows free-of-charge use of its currency codes. It also distinguishes ISO publications/materials as copyright-protected. Source: https://www.iso.org/iso-4217-currency-codes.html
- SIX's current standards page identifies itself as the official ISO 4217 Maintenance Agency, describes itself as the authoritative source for currency-code designations, and says List One/List Three are made available online and free of charge. It exposes current List One XML/XLS and historical List Three XML/XLS. Source: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- The DataHub currency-codes dataset explicitly limits its PDDL notice to its maintainers' own selection/formatting and says the underlying ISO 4217 lists' reuse licence remains unclear. It is not a licensing workaround for copying the source lists. Source: https://datahub.io/core/currency-codes

### Rights boundary

The official ISO statement supports free use of ISO currency-code values. It does **not**, by itself, establish that SWENETR may republish or commercially redistribute the complete SIX XML/XLS artifact, or every associated field and derived compilation (including currency names, numeric-code presentation, minor-unit values, entity/territory associations and historical metadata). SIX's free online availability is not stated here as an express commercial redistribution licence. No legal conclusion is made by this technical review.

### Implementation consequence

1. Keep SIX as the authoritative source candidate for the ISO 4217 maintenance record; do not substitute a secondary mirror as the source of truth.
2. Before embedding a full source artifact or derived table in the repository, obtain a clear reuse/redistribution basis for the exact fields and intended commercial use, or document a legally reviewed narrower use of permitted ISO code values with a separately evidenced precision source.
3. Continue to require official-byte capture, exact byte length and SHA-256, parser validation, and a distinct owner review/approval/activation event. The public page's current content is not a substitute for a captured immutable artifact.
4. Do not create an operational release ID, seed/activate the registry, enable additional transaction currencies, or backfill legacy rows from current Intl/ICU output as a result of this source research.

This checkpoint improves the evidence record only. The initial registry's exact field-level source/reuse basis, official artifact bytes and hash, and owner activation remain separate open gates.


## Registry persistence and approval boundary — design refinement (2026-11-21)

The existing pure resolver's input model provides a concrete persistence target. This section refines that target; it does not authorize a migration, seed, activation or writer switch.

### Immutable data families

1. **Release header:** immutable release ID, registry/source key, exact source-artifact SHA-256 and source publication date. The hash identifies captured bytes, not a URL or a claimed publication label.
2. **Release definitions:** one row per `(release_id, currency_code)`, preserving numeric code as three-character text, source currency name, minor digits (nullable only for classifications where precision is not applicable or unavailable), and explicit classification. Enforce the supported 0..4 storage range for precision-bearing commerce currencies without coercing special-purpose, fund or metal rows into ordinary currencies.
3. **Purpose policy:** one row per `(release_id, currency_code, purpose)`; the current pure contract distinguishes `commerce_transaction`, `reporting_display`, `fx_source_display`, and `fx_target_display`. Eligibility is purpose-scoped, not a global “currency supported” boolean.
4. **Release review events:** append-only submitted/approved/rejected/suspended/retired events. Approval must be tied to an authenticated owner-review action and its immutable audit evidence.
5. **Purpose activation events:** append-only activate/deactivate events, each scoped to one purpose and one release. An activation must reference the exact approval event for the same release; a deactivation has no approval-event reference. Re-approval after suspension/rejection requires a new explicit activation event.

The database layer must retain actor ID, timestamp, reason, and idempotency/request identity for every owner review and activation action. Those audit fields are intentionally outside the current pure resolver's minimal value model; a trusted loader may project the validated fields into that resolver only after the DB constraints and authorization evidence have been checked.

### Database invariants required before writer integration

- Unique release IDs; unique currency definitions per release/code; unique purpose policies per release/code/purpose; unique event sequence within each event family.
- Foreign keys must bind definitions and purpose policies to their exact release, and purpose policies to an existing definition. Activation approval references must bind to an approved event for the same release, not merely any approval sequence.
- Release headers, definitions, policies and event ledgers are immutable/append-only. Reject UPDATE, DELETE and SQLite `INSERT OR REPLACE` replacement semantics; corrections require a new release and new events.
- The trusted snapshot loader reads from the authoritative primary database, returns deterministic event ordering, and fails closed on missing, duplicate, malformed, inactive or inconsistent rows. No client-supplied registry snapshot, release ID or precision is authoritative.
- Activation is independent for each purpose. Activating a release for `reporting_display` must not activate it for `commerce_transaction` or either FX direction.

### Required propagation tuple

For every new precision-dependent source record, the invariant is:

`(currency_code, amount_minor, minor_digits, currency_definition_release_id, purpose)`

- Product creation resolves the active `commerce_transaction` release on the server and persists code/digits/release ID atomically.
- Order creation copies the exact product tuple; order replay and stock reservation compare the complete tuple. Product edits affect only new orders and must not rewrite historical order snapshots.
- Commission allocation, Association/referral rewards, reserve reclassification and Budget Surplus entries inherit the order/allocation release ID and digits. No descendant re-resolves historical precision through Intl.
- Reporting/comparison conversion persists independent source and target release IDs, each resolved for its own purpose, in addition to the existing rate snapshot and conversion-rule identity. The settlement-purpose guard remains in force.
- TAHAWY aggregation claims match the exact source release ID, currency and digits of every contributing entitlement; identical code/digits under different releases remain separate groups.
- Read models group live-currency minor-unit values by at least currency, digits and release ID. UI formatting remains presentation-only and must not infer or manufacture a release ID.

### Legacy and rollout boundary

Existing EGP rows with evidence-backed numeric precision from migration 0184 may keep `currency_minor_digits=2` while their release ID remains NULL/provenance-unknown. Existing non-EGP precision-null rows remain unchanged. No migration may infer a release ID from EGP, ISO code, two digits, runtime Intl, ICU version, or an FX rate snapshot. New writer admission must not be switched to a registry release until an exact source artifact, field-level reuse basis, populated registry, owner approval/activation, and complete source-to-descendant migration/test evidence are all present.

This design refinement preserves the current no-settlement-conversion rule and does not alter the 2.5% commission policy or any existing financial allocation.


## Repository candidate artifact provenance audit — 2026-11-21

A repository check found that the candidate XML is already present at `data/reference/iso-4217/list-one.xml`; the earlier statement that no artifact file existed in the repository would be inaccurate. The current evidence is:

- The file was added in commit `c260f15ba3888b2b72d1b28cfae3e0fed329d8bc` with message `data(currency): add supplied ISO 4217 List One XML source`.
- Its current Git blob SHA-1 is `1b8df1bec436592b955286d4e39c72518be9e444`; the decoded text contains 47,475 characters and 47,491 UTF-8 bytes, with XML publication attribute `2026-09-17`.
- At review time, the repository file matched byte-for-byte at the decoded-text level with `unitsml/iso4217`'s `raw/list-one.xml` mirror. This confirms the repository copy's relationship to that secondary mirror, **not** that it is a direct capture of the official SIX response.
- The direct SIX XML endpoint could not be retrieved through the current web reader because it serves `application/xml`; no official response headers, raw-body digest or byte-for-byte comparison were obtained.
- The candidate-parser unit-test fixture uses `artifact_sha256 = "a" repeated 64 times` and byte length 47,491 as test data. No persisted review manifest with a verified digest was found. `parseCurrencyDefinitionReviewCandidate` validates the supplied metadata and normalized rows; it does not open the artifact path or independently hash/parse the XML bytes.

### Correct evidence classification

The repository XML is a **supplied secondary-mirror-matching candidate artifact**. Its Git blob SHA-1 is repository integrity evidence only; it is not the SHA-256 required by a currency-definition release and is not proof of official endpoint origin. Keep the artifact non-operational and do not treat the placeholder test digest as provenance.

### Required next artifact-verification step

Before owner review, add a deterministic artifact-verification step that reads the exact repository file bytes, computes SHA-256 and byte length, verifies the XML publication date and normalized row accounting, and binds the resulting manifest to the exact path and content digest. Separately capture the official SIX response bytes (or obtain an authoritative signed/hash-published artifact) and compare them to the repository copy. If direct official capture remains unavailable, retain the source as an unverified candidate and do not seed or activate the registry. The field-level commercial reuse review remains independent and open.


## CI artifact verification path — 2026-11-21 correction

The repository's current CircleCI workflow already has a stronger artifact-verification path than the earlier review recorded. It runs `scripts/validate-iso4217-list-one.py` against the repository XML with the pinned expected SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff` and publication date `2026-09-17`. The validator reads the exact file bytes, computes SHA-256 and byte length, parses XML with DTD/entity declarations rejected, checks source rows and repeated-code consistency, and writes a review-only manifest. CircleCI then runs the Python validator regression tests and passes the generated manifest through `scripts/test-currency-review-manifest-adapter.ts`, which checks the same artifact path/hash/length/date and EGP numeric code 818/minor exponent 2 before writing a normalized non-operational candidate JSON.

The candidate parser's own unit-test fixture still uses a placeholder digest; that fixture is not the live source-of-truth evidence. The separate CircleCI validator/adapter path performs the real pinned artifact check. The generated manifest and normalized candidate are CI artifacts, not checked-in registry releases or database seed records.

A concrete CI invocation defect was also corrected: the adapter requires both an input manifest and an output candidate path, but CircleCI supplied only the input path. The command now supplies `artifacts/currency/list-one-review-candidate.json` as the second argument and stores that normalized candidate as a separate CI artifact. This fixes the invocation contract without creating a release, seeding the database or activating any currency.

This closes the **repository-byte fingerprint and normalized candidate pipeline** gap. It does not close direct official SIX endpoint provenance, commercial reuse rights, persisted registry tables/loader, owner approval/activation, or writer release-ID propagation.


## Direct official SIX endpoint capture attempt — 2026-11-21

The current SIX Financial Data Standards page identifies SIX as the official ISO 4217 Maintenance Agency, describes its currency-code lists as online and free of charge, and exposes List One in XML and XLS formats. The exact official XML link on that page resolves to:

`https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml`

The ISO 4217 page separately states that ISO allows free-of-charge use of currency codes. These statements establish authority and free online access/code use; neither page, as retrieved, states a field-level commercial redistribution licence for the full List One XML/XLS file or a derived bundled table. The SIX page links the official XML, but its content type is `application/xml`; the web reader rejects that content type, and the current repository/container network path could not retrieve the response bytes. Therefore no official response body, HTTP headers, last-modified metadata or direct official SHA-256 comparison was captured.

The repository artifact's pinned SHA-256 remains valid for the repository bytes and its offline CI validation, but must not be represented as the official SIX response hash. The source-origin and commercial reuse gates remain open until direct bytes or an authoritative published digest can be captured and the intended redistribution rights are confirmed.


## Alternative licensed CLDR display-data reference — Unicode CLDR 49 (2026-11-21)

A narrower source split can reduce dependence on redistributing the full SIX List One XML:

- Keep ISO/SIX as the authority for the ISO 4217 code designations and current/historical classification. ISO explicitly permits free-of-charge use of currency-code values; SIX identifies itself as the official Maintenance Agency and publishes List One online free of charge.
- Retain the stable Unicode CLDR 49 `cldr-core/supplemental/currencyData.json` artifact only as a display-digit comparison reference for `currencyData.fractions` (`_digits`, with the documented `DEFAULT` fallback); it is not the source of SWENETR's stored minor-unit exponent. CLDR 49 was released 2026-10-22 and its release notes state that currency data was updated to the most recent ISO 4217 information. The exact source is the `unicode-org/cldr-json` tag `49.0.0`, path `cldr-json/cldr-core/supplemental/currencyData.json`, Git blob SHA-1 `3f66e0733c578ddea370fdcd2829263f31b40dfc`, 71,167 bytes.
- The matching `cldr-core/LICENSE` at the same tag states that content other than the LDML specification is released under Unicode License v3. That licence expressly permits use, copying, modification, publication, distribution and sale of Data Files, provided the copyright/permission notice accompanies copies or associated documentation. SPDX identifier: `Unicode-3.0`.

### Proposed field-level source allocation (candidate only)

| Registry field | Candidate authority | Use boundary |
| --- | --- | --- |
| ISO currency code | ISO 4217 / SIX Maintenance Agency | Use the code value only; preserve the official current/historical status decision separately |
| Numeric code / official currency name | ISO 4217 / SIX | Do not copy into the product unless the exact field reuse basis is separately cleared |
| Stored minor-unit digits | ISO 4217 List One `CcyMnrUnts` | Use the ISO exponent; CLDR display digits are a separate comparison field and must not override it |
| Purpose eligibility / commerce support | SWENETR owner-approved policy | Never infer from CLDR or ISO membership |

CLDR is a versioned, openly licensed reference dataset, not the ISO 4217 Maintenance Agency. Its `_digits` values are CLDR display metadata, not a defensible replacement for the ISO 4217 minor-unit exponent. CLDR includes historical and special-purpose codes in its fraction data, so the registry must intersect precision values with the separately reviewed ISO/SIX code set and must not activate every CLDR key. The default precision is a source rule, not permission to admit a code for commerce. The project must preserve the exact CLDR 49 artifact bytes/digests and review display-digit differences against ISO 4217 before using CLDR values for any presentation behavior. CLDR does not define the minor-unit exponent for a SWENETR currency-definition release. No seed, activation or transaction-currency admission is authorized by this research.


## CLDR 49 candidate artifact pinned in repository and CI — 2026-11-21

The CLDR 49 source candidate is now retained at `data/reference/cldr-49/currencyData.json`, with its upstream `LICENSE` and a provenance `README.md` adjacent to the artifact. The checked-in file matches upstream tag `unicode-org/cldr-json@49.0.0`, commit `a4b67247b446fd51b475991017a2481911210c60`, Git blob SHA-1 `3f66e0733c578ddea370fdcd2829263f31b40dfc`, 71,167 bytes. Its pinned SHA-256 is `c187138fb1a91508056924caa7e11a63d4d579c2f34176949afa817f7ed63715`. The source metadata identifies CLDR 49 / Unicode 16.0.0. The adjacent license is Unicode License v3 (`Unicode-3.0`); preserve it with any redistributed copy or derivative documentation.

A new offline validator, `scripts/validate-cldr49-currency-data.py`, verifies the exact artifact SHA-256 and byte length, release metadata, duplicate JSON keys, currency-code-shaped fraction keys, and the 0..4 `_digits` values. It emits a review-only precision manifest. It deliberately does not treat `_cashDigits`, `_cashRounding`, or region associations as commerce precision or eligibility. A dedicated Python regression suite covers version/digest/byte-length mismatch, malformed code keys, duplicate JSON keys, missing default precision, out-of-policy digits and the CLDR cash-rounding increment values (which may be 20 or 50 and must not be confused with decimal digits).

CircleCI now runs this validator and its tests, stores `cldr-49-precision-review-manifest.json`, and continues to run the separate ISO List One XML validator and candidate adapter. Both generated manifests remain CI artifacts only. No registry seed, release, owner approval, activation or non-EGP transaction-currency admission is introduced.


## CLDR 49 versus ISO 4217 field-semantics correction — 2026-11-21

The initial CLDR source allocation above is superseded on one critical point: CLDR `currencyData.fractions._digits` must not be used as SWENETR's stored minor-unit exponent. It is a CLDR currency-display precision field. The authoritative ISO 4217 minor-unit exponent remains List One `CcyMnrUnts`. The CLDR artifact is retained because its Unicode License v3 permits redistribution with notice, and its values are useful as a display-behavior cross-check, but CLDR must not override ISO minor-unit values, database precision snapshots, or transaction eligibility.

A deterministic offline comparison was added to CircleCI. It consumes the independently fingerprinted, review-only ISO and CLDR manifests, intersects only ISO rows marked `candidate_for_owner_review`, compares ISO `minor_digits` with CLDR explicit `_digits` (or CLDR `DEFAULT` when no explicit override exists), and emits a non-operational discrepancy report. It does not import CLDR-only codes or activate any currency.

For the pinned ISO List One publication dated 2026-09-17 and CLDR 49 artifact, the comparison covers **155 ISO ordinary-currency candidates**: **140 match** and **15 differ**. The differing codes are AFN, ALL, COP, HUF, IDR, IRR, IQD, KPW, LAK, LBP, MGA, MMK, SOS, SYP and YER. For these codes CLDR display digits are lower than ISO minor-unit exponents (CLDR uses 0 while ISO specifies 2 or 3). This demonstrates why the two fields cannot be substituted for one another.

The CLDR fraction file also contains 19 codes outside the ISO ordinary-currency candidate set in this pinned snapshot; these remain excluded from the crosswalk and cannot be admitted by virtue of CLDR membership. The CI report status is `review_required_mismatches`, while the job remains successful because the mismatches are surfaced as review evidence rather than silently applied or treated as an unexpected validator failure. The report's activation flags remain false.

The CLDR validator manifest now names its values `display_digits` / `default_display_digits` to prevent the prior semantic conflation. ISO manifests retain `minor_digits`. No database migration, registry release, policy activation, or change to the EGP-only commerce writer is authorized by this cross-check.
