> **Current source-state correction — 2026-12-03:** This is a retained historical registry proposal, not the current implementation plan. PR #218 now contains an owner-only bulk ISO 4217 import/approval workflow in `src/lib/api/product.functions.ts::importAndApproveAllIso4217Currencies`, a versioned currency-definition/current-registry/event model, an owner status read, and product create/reprice guards that require an active approved definition and snapshot its precision/version. The importer fetches SIX List One directly, hashes the exact response, validates the publication and entries, excludes funds and designated non-transaction/special codes, skips N.A./missing precision rows, and refuses incomplete or conflicting inputs. Execution requires the configured owner, a reason and the exact phrase `اعتماد جميع عملات ISO 4217`. The importer is implemented in source; **this review did not invoke it or inspect a live registry**, so no active currency count or foreign-currency availability is claimed. The old EGP-only/no-registry/no-import statements below are dated historical checkpoints, not current source-state descriptions. Keep FX display separate and indicative; this workflow does not authorize financial FX, TAHAWY conversion, collection, settlement, payout or deployment.

# Currency Precision Registry — Historical Draft Implementation Plan

**Original proposal date:** 2026-10-27  
**Current review:** 2026-12-03  
**Status:** Historical design proposal. The current owner-gated importer and product registry consumers are described in the controlling source-state notice above and the implementation section at the end. Live database activation is not verified.

## 1. Purpose

Replace implicit runtime-only currency precision assumptions with explicit, versioned evidence for financial records, while preserving current commerce behavior and every existing ledger, idempotency, immutability, conservation, and fail-closed settlement guard.

This plan addresses the gap documented by migration `0050_commerce_currency_code_shape.sql`: code-shape validation is not proof that a currency is supported or that its minor-unit precision is correct.

## 2. Constraints that must not change

- Merchant-listed price remains the customer's payable price; commission is computed separately from the immutable gross sale basis.
- Product creation remains EGP-only unless an explicit policy approves additional transaction currencies.
- Reporting FX remains reporting/comparison only. It must not create wallet credits, payouts, live-currency settlement, or payment obligations.
- SWENETR issuance/conversion/redemption and TAHAWY cash settlement remain disabled pending the required legal, accounting, reconciliation, security, and owner-activation gates.
- TAHAWY values remain distinct from live-currency minor-unit amounts and must not be reinterpreted or combined across currency contexts.
- Existing financial facts remain immutable; corrections use reviewed compensating records.
- No production publish or public access is part of this work.

## 3. Source options

1. **Initial supported-currency allowlist (lowest-cost/safest scope):** only explicitly reviewed currencies are enabled for a given use. Current product creation is EGP-only. Unsupported currencies fail closed.
2. **Unicode CLDR:** pinned releases and its Unicode-3.0 data license are attractive for display metadata. However, CLDR says formatting fraction digits may deviate from ISO minor units; do not use its values as an unqualified accounting authority.
3. **ISO 4217 List One from SIX (recommended technical source):** SIX's official standards page identifies SIX as the ISO 4217 Maintenance Agency and publishes the current List One in XML and XLS. The official XML endpoint is `https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml`. SIX states that the code lists are made available online and free of charge. This establishes source authority and access, but does not by itself settle redistribution, bundling, or derivative-dataset licensing terms for a vendored project registry.

**Source authority is verified; project adoption is not approved.** The remaining owner/legal gate is scope and permitted reuse/licensing. Until that gate is resolved, do not vendor data or create a production registry seed.

## 4. Proposed data model — subject to full impact review

- An immutable registry-release record: internal release ID, source name, source version/date, retrieval timestamp, content hash, parser/version, and review/approval metadata.
- Immutable per-release currency rows: uppercase code, minor digits when applicable, classification (transaction currency vs fund/precious metal/other), supported-for-commerce flag, and any effective-date/status fields supported by the selected source.
- Financial root records that create or reinterpret a minor-unit amount should retain the exact registry release/precision provenance used. Candidate roots include product price, order commercial snapshot, FX/gold rate snapshots, currency conversion, and TAHAWY aggregation source context.
- Derived commission/referral/Association/Surplus ledgers should inherit or validate the originating order/allocation currency context rather than independently guessing digits.
- Do not duplicate a registry version into every table if a stable immutable parent/source record already provides a provable relationship. Establish lineage before choosing exact columns and foreign keys.

This is not a final schema. Table coverage, nullable legacy fields, SQLite trigger semantics, and compatibility with every current writer must be established before implementation.

## 5. Legacy records

- Never infer historical precision provenance from the currency code alone or assign today's registry release as if it were the historical source.
- Preserve existing amounts and facts. Represent legacy records without verifiable provenance explicitly as `legacy_unknown` (or an equivalent reviewed state) and keep them readable/auditable.
- New records must fail closed when their currency is unsupported or when the registry release and currency/digits do not match.
- Any remediation of legacy provenance must be evidence-backed, append-only/auditable, and must not rewrite historical financial facts.

## 6. Rollout gates

1. Complete the source/import/write/read/consumer inventory, including every currency-bearing table, server function, route, test fixture, and migration.
2. Approve source scope, licensing, effective-date semantics, rounding semantics, and current-vs-historical currency policy.
3. Define registry lookup API and immutable release contract; keep it pure and testable.
4. Add unit tests for EGP (2 digits), JPY-like zero-digit, KWD-like three-digit, four-digit precision if supported, funds/precious-metal codes, unsupported codes, missing version, and code/digits mismatch.
5. Add migration tests on a clean database and a populated pre-registry database. Assert old order totals, commission basis, ledger amounts, idempotency keys, and statuses remain unchanged; legacy rows receive explicit unknown provenance rather than fabricated versions.
6. Add tests for immutable registry releases, replay/idempotency, concurrency, source-owner linkage, reversals/compensation, and fail-closed reporting/settlement.
7. Run `bun run test`, `bun run check:adapted`, lint/build checks used by the repository, then verify CircleCI on the exact final commit.
8. Only after the above gates pass, propose the additive schema/runtime change for review. Do not deploy, merge, or enable new currency/settlement behavior without explicit authorization.

## 7. Current evidence

- Live product creation uses `majorToMinorUnits(price, 2)` and stores `EGP`.
- Reporting FX resolves precision through runtime `Intl`, computes integer target minor units, and persists a reporting-purpose conversion. The writer also resolves digits at persistence time.
- Currency conversion snapshots store source/target currency codes, digit counts, rounding rule and arithmetic-rule version, but no immutable precision-registry release.
- TAHAWY aggregation claims store source currency/digits and exact source amount linkage, but no precision-registry release.
- No direct production caller was found in the inspected commerce modules for `convertCurrencyViaGoldReference`, `convertTahawy`, or `convertTahawyExact`; their focused tests prove arithmetic contracts, not operational reachability.
- Existing migration guards for currency matching, financial immutability, exact integer bounds, ledger conservation, idempotency, and disabled settlement must be preserved.

## 8. Historical decision checkpoint — superseded by the owner-gated importer

The following was the unresolved state recorded in the 2026-10-27 draft: choose accounting precision rather than CLDR display digits, resolve SIX source handling, and select a supported-currency scope. The current code implements a direct SIX List One import path with an explicit configured-owner approval action and filters non-transaction entries. This implementation state does not, by itself, establish that the import has been run, that all eligible rows are active in a particular database, or that every licensing question has been independently resolved. Use the dated source import contract and owner status endpoint for current review; do not follow the old EGP-only implementation recommendation as if it were still the active code.


## 9. Supplied ISO_4217 XML candidate — structural audit (2026-11-05)

A user-supplied file named `list-one.xml` was parsed locally as an input candidate. The root element is `ISO_4217` with `Pblshd="2026-09-17"`; it contains 280 `CcyNtry` records. This confirms the document's declared format/date, not its publisher, authenticity, update channel, or redistribution rights.

### Parsed results

- 280 country/area or special-purpose records.
- 178 distinct non-empty three-letter currency/instrument codes.
- 165 distinct codes have a numeric minor-unit value: 139 with 2 digits, 17 with 0 digits, 7 with 3 digits, and 2 with 4 digits.
- 13 distinct codes have `CcyMnrUnts="N.A."`; these are not equivalent to zero digits and must not be enabled as ordinary transaction currencies by this field alone.
- 3 records have no currency code and describe areas with no universal currency.
- Repeated codes across country/area records were grouped; no conflicting currency-name / numeric-code / minor-unit tuples were found among repeated codes in this file.
- The dataset includes non-ordinary entries such as funds/accounting units, precious metals, testing codes, and the no-currency code. A valid ISO-shaped code is therefore not sufficient evidence that a code is eligible for commerce, pricing, FX, or settlement.

### Provenance and safety boundary

- Local input SHA-256: `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`.
- The file is evidence for analysis only. It has **not** been copied into the repository, seeded into a database, or treated as an approved production registry.
- The XML itself does not establish publisher identity, licensing/redistribution permission, effective-date semantics, correction policy, or an authoritative update process. These remain approval gates.
- Do not infer that all 178 codes are fiat/transaction currencies. A reviewed classification and per-use allowlist are still required.
- Existing product creation remains EGP-only. This audit does not enable additional product currencies, reporting conversions, wallet movement, TAHAWY settlement, SWENETR issuance, or any financial operation.
- The next safe step is to reconcile this candidate against the exact currently used currency set and the current runtime helper, while separately resolving provenance/licensing and approving the initial supported-currency scope. Only then may a registry seed/schema proposal be prepared.


## 10. Official-source and reuse review — 2026-11-05

Official source pages were checked after the XML structural audit:

- SIX identifies itself as the ISO 4217 Maintenance Agency and says it maintains the code lists and makes List One XML/XLS available online free of charge: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- ISO's ISO 4217 page says ISO allows free-of-charge use of its country, currency, and language codes: https://www.iso.org/iso-4217-currency-codes.html
- However, ISO's currently published Terms and Conditions / End Customer Licence Agreement describe restrictions on posting, publishing, reselling, distributing, or otherwise making codes and collections available through public platforms, and describe additional licensing for some digital integrations: https://www.iso.org/terms-conditions-licence-agreement.html

These pages do not provide a sufficiently unambiguous, dataset-specific permission determination for embedding the complete SIX List One XML or a derived 178-code collection in a public commercial platform. “Free of charge” access/use must not be treated as an open-data licence or as automatic permission to republish the source collection. Keep the source XML out of the repository and public product until the intended use (internal/private storage, transformed registry, and public runtime use) is confirmed with SIX/ISO or counsel. This is a licensing/provenance gate, not a reason to stop the technical audit.

## 11. Runtime comparison finding — Node.js 22.16.0 diagnostic

A local comparison used the XML's distinct non-empty codes against Node.js 22.16.0 `Intl.supportedValuesOf("currency")` and `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`:

- Runtime supported list: 162 codes; XML distinct non-empty codes: 178; overlap: 156.
- 13 overlapping codes with numeric XML minor units differed from Node's resolved fraction digits. Examples: AFN 2 vs 0, ALL 2 vs 0, IQD 3 vs 0, IRR 2 vs 0, LBP 2 vs 0, SYP 2 vs 0, YER 2 vs 0.
- Six codes appeared in the runtime list but not in this XML candidate; several XML-only entries are funds, indexed units, or non-transaction instruments. This further supports explicit classification rather than treating all runtime-supported codes as transaction currencies.

This is a diagnostic on Node.js only. It does not establish Bun or CircleCI behavior, nor does it authorize a code change. The runtime helper is used by the reporting-conversion action, conversion writer, and TAHAWY source-claim path. Current product creation is still EGP-only and uses two digits. Keep behavior unchanged until the supported use-cases, authoritative data source, licensing, immutable registry model, and historical migration plan are approved.


## 12. Repository call-site audit — 2026-11-05

The branch source was inspected after the supplied XML audit. This section records concrete call-site evidence; it is not an approval to enable multi-currency commerce.

### Confirmed current behavior

- `src/lib/commerce/currency-minor-units.ts` validates uppercase three-letter code shape, then uses `Intl.supportedValuesOf("currency")` and `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits` as the source of precision. It rejects missing runtime metadata, unsupported codes, and values outside 0–4 digits. It does not read the supplied ISO XML or pin a data release.
- `src/lib/commerce/currency-conversion-writer.ts` independently resolves source and target precision through that runtime helper and rejects a payload whose digit counts differ. Its API is restricted to `reporting` and `comparison`; settlement is explicitly rejected. It verifies the referenced rate snapshot and preserves immutable/idempotent writes.
- `src/lib/api/commerce.functions.ts` creates products with currency literal `EGP` and converts entered price with `majorToMinorUnits(data.price, 2)`. The validator also assumes two digits. This confirms product creation remains EGP-only in the inspected branch.
- The public storefront formatter in `src/routes/index.tsx` and merchant dashboard formatter in `src/routes/dashboard.tsx` both divide stored minor units by 100 and set `maximumFractionDigits: 2`. These are correct only under the present EGP/two-digit product-creation constraint; they are not generic multi-currency formatters.
- Migration `0050_commerce_currency_code_shape.sql` enforces only uppercase three-letter currency-code shape on products, orders, and commission allocations. It does not validate that a code is supported, classify the code, or verify precision.

### Consequences and required safeguards

1. Do not change the two-digit product path until product currency policy explicitly expands beyond EGP and the registry/source gates are resolved.
2. Do not treat the runtime `Intl` helper as an accounting authority. A future registry adapter must be explicit, version-pinned, and independent of host ICU/CLDR updates.
3. The reporting/comparison writer must receive the exact immutable precision-release provenance used to calculate its amounts; it must continue rejecting settlement.
4. UI money formatters must consume an explicit currency context (minor digits and amount semantics) rather than divide by 100 or hardcode two display digits. This is a future compatibility requirement, not a current behavior change.
5. Inventory and test every reader/writer for currency-bearing amounts before selecting schema columns. In particular, check storefront, dashboard, order snapshots, commission allocations, Association/Surplus ledgers, FX reporting, and TAHAWY source claims.
6. The current design must preserve existing EGP order and ledger values byte-for-byte / integer-for-integer. No migration should rewrite amounts or retroactively assign a precision release to legacy rows.

### Verification status

- Read-only inspection completed for the helper, conversion arithmetic/writer, commerce product/order path, storefront/dashboard formatters, and migration 0050.
- The combined GitHub status for inspected commit `5fc316ca80eec539a3a59c37047f6916a1680c9a` reports `ci/circleci: verify = success`. This is evidence for that exact commit only; it does not validate a future change or the local Bun test suite.
- No runtime source, schema, product currency, financial record, or settlement behavior was modified by this audit.


## 13. Currency precision test inventory — 2026-11-05

Read-only inspection of the existing tests confirms meaningful coverage already exists:

- `tests/currency-minor-units.test.ts`: checks USD=2, JPY=0, KWD=3, malformed code rejection, and unsupported-code rejection.
- `tests/major-to-minor-units.test.ts`: checks decimal midpoint behavior, zero- and three-digit amounts, exponent notation, invalid inputs, and JavaScript safe-integer boundaries.
- `tests/currency-conversion-arithmetic.test.ts`: checks exact BigInt conversion across different source/target precision, half-up ties, below/above-half behavior, zero amounts, invalid precision/rates, and SQLite signed-64-bit boundaries.
- `tests/currency-conversion-writer.test.ts`: checks immutable/idempotent writes, concurrent retries, conflicting payloads, ambiguous insert acknowledgements, snapshot validation, caller-supplied precision mismatch, and explicit settlement blocking.

### Coverage gaps confirmed by inspection

1. No inspected precision test asserts a four-minor-digit ISO currency (for example, CLF if included and supported by the chosen authoritative registry). This remains an untested behavior, not a claim that the current helper necessarily resolves that code.
2. Tests currently assert runtime `Intl` outcomes, not a pinned ISO 4217 release. They therefore cannot detect a host ICU/CLDR data change that alters a result while the test still passes on that host.
3. No test currently checks the storefront/dashboard display conversion against currencies with 0, 3, or 4 minor digits. Both UI formatters still divide by 100 and hardcode two maximum fraction digits.
4. No test establishes an explicit classification boundary between transactional currencies and other ISO 4217 codes such as funds, precious-metal codes, or units of account.
5. No local Bun test execution was performed in this read-only review. Source inspection is not a passing test run.

### Next safe test additions (before enabling multi-currency product entry)

- Add a four-digit currency fixture only after the selected registry source confirms its code and precision for the pinned release.
- Add registry-release and provenance assertions so host runtime metadata cannot silently redefine accounting precision.
- Add formatter tests for 0/2/3/4 digits using explicit minor-unit context.
- Add classification tests that reject non-transaction instruments from product pricing while preserving any separate reporting use-cases.
- Add historical-order snapshot tests proving a later registry release cannot change existing order or ledger amounts.

### CI status refresh

The GitHub combined status for documentation commit `568ccff04076aeb73742140f4c0e8c7cf4497f5f` currently reports `ci/circleci: verify = success`. This supersedes the earlier transient failure response for the same commit. CircleCI's detailed run page requires login in the available read path, so the job log and individual step output remain unverified.


## 14. Historical order precision snapshot — schema design proposal (not implemented)

Migration review confirms that `orders` currently freezes `currency`, `unit_price_minor`, `total_minor`, and commission basis, but does not persist the currency minor-digit exponent or a registry-release identifier. By contrast, `currency_conversions` already stores source/target minor digits, but does not identify a pinned currency-registry release.

This is safe for the present EGP-only product creation path (which writes two digits), but it is insufficient evidence for a future multi-currency order history.

### Proposed additive model

1. Introduce an immutable registry-release record containing release identifier, authority/source, publication date, retrieval timestamp, source-file checksum, licensing/redistribution status, and parser/schema version. Do not make a mutable "current ISO version" pointer the only evidence.
2. Store currency definitions per release using a composite identity (release ID + alphabetic code), with numeric code, minor-unit digits as nullable metadata, and an explicit classification/status. A null minor-unit exponent must remain distinct from zero.
3. Separate ISO source membership from SWENETR transactional eligibility. Codes for funds, precious metals, units of account, and other non-transaction instruments must not become product currencies solely because a source lists them.
4. For each new order, persist an immutable currency-context snapshot (either explicit order columns or a one-to-one snapshot table) containing currency code, minor-unit digits, registry release ID, and classification/rule version used at order creation.
5. For each product, any future multi-currency price must be bound to an explicit precision context at write time. Product edits apply to new orders only; existing order snapshots and all dependent financial ledgers remain unchanged.
6. FX conversion records should reference the exact source and target registry contexts/releases used, in addition to their already stored digit counts and immutable rate snapshot.
7. New schema guards should require a valid context for newly created non-legacy orders while leaving historical rows untouched. Do not backfill a guessed release or digit count into old financial records.
8. Keep existing EGP product entry and display behavior unchanged until the new registry, legal source, transactional currency allowlist, and UI conversion contract are approved and tested.

### Legacy compatibility rule

Historical orders with no registry-context record remain explicitly classified as legacy snapshots. Their stored integer amounts and currency codes remain authoritative. Any legacy EGP two-digit interpretation is a compatibility rule grounded in the existing EGP-only product writer, not a retroactive claim that the old order was created under a newly selected ISO release.

### Implementation gate

This proposal is architecture-only. It does not create a migration, alter an order, enable a new currency, change commission arithmetic, or authorize settlement. Before implementation, require a reviewed source/license decision, finalized currency eligibility policy, schema migration plan, and tests for both new versioned orders and unmodified legacy orders.


## 15. Financial-ledger precision lineage audit — 2026-11-05

Read-only source inspection traced the current commission fulfillment writer and the relevant ledger migrations. This section records schema and call-site evidence; it does not enable new currencies, alter historical amounts, or authorize settlement.

### Confirmed commission and ledger behavior

- Migration `0064_fixed_commission_components_and_referral_ledgers.sql` adds separate referral-tree and transaction-referral minor-unit components and dedicated reward tables. Both reward tables store `amount_minor` and `currency`, and database guards require the reward currency to match its commission allocation.
- Migration `0065_versioned_commission_split_guard.sql` preserves the legacy `commission-split-v1-50-40-10` rule and validates the newer `commission-split-v2-50-20-20-10` rule using deterministic remainder allocation. Do not rewrite old allocation rows under the newer rule.
- Migration `0068_exact_tahawy_component_accrual_ledger.sql` stores TAHAWY component amounts as decimal text, separately from live-currency minor-unit amounts. It binds each accrual to the allocation's immutable TAHAWY snapshot and stores a currency code, but no minor-digit or registry-release provenance on the accrual row.
- Migration `0072_tahawy_aggregation_book.sql` stores source currency, `source_minor_digits`, source amount, and optional FX snapshot/rule/context. It is append-only and uses compensating reversals. It intentionally does not perform payout, minting, market conversion, or Budget Surplus movement.
- Migrations `0081`–`0085` enforce exact positive safe-integer boundaries on the existing minor-unit ledgers. These are JavaScript safe-integer constraints, not a currency precision registry.
- Migrations `0122` and `0123` implement append-only referral reserve reclassification and net-pool conservation. They ensure the held referral reserve is fully accounted for across tree rewards, transaction-referral rewards, and referral Budget Surplus. The reclassification rows store amount and currency but no minor-digit or registry-release identifier.

### Fulfillment writer evidence

In `src/lib/api/commerce.functions.ts` (branch source inspected on 2026-11-05):

- The fulfillment transaction creates a commission allocation from the order's frozen `currency` and `commission_basis_minor`, and persists the four TAHAWY component snapshots.
- It writes the four component accrual rows and reserves the aggregate referral share for review.
- Association cash rewards, Association TAHAWY rewards, and Association Budget Surplus entries are created from the allocation's currency and its precomputed integer amounts. Remaining Association value may be reserved for review or routed to Budget Surplus according to the eligibility/reconciliation path.
- The fulfillment guard checks that referral reserves plus referral surplus equal the referral allocation; Association rewards plus Association reserve plus Association surplus equal the Association pool; and exactly four TAHAWY component accruals match their allocation snapshots.
- The same source file reads TAHAWY aggregation claims with source currency and source minor digits and validates those digits as an integer in the supported 0–4 range before grouping/processing.
- The current inspected product/order path remains EGP/two-digit at creation. The above ledger structures do not by themselves establish multi-currency product support.

### Precision-lineage gaps and required design constraints

1. Commission allocations, commission reserves, Association cash rewards, referral rewards, Budget Surplus cash entries, and referral reserve reclassification rows carry currency codes and integer minor-unit amounts, but the inspected schemas do not attach an immutable precision-registry release or explicit minor-digit snapshot to each monetary root/derived row.
2. TAHAWY component accruals are exact decimal-text units, not live-currency minor units. Their association with a currency is source context only; do not apply currency minor digits to the TAHAWY integer itself.
3. TAHAWY aggregation records do retain source minor digits and source FX evidence, but no immutable registry-release identifier. The digits must not be treated as self-authenticating evidence of which authoritative currency definition was used.
4. The order's frozen currency and amount facts must remain unchanged. A future registry integration should link new allocation and ledger records to the originating order/allocation precision context, rather than independently resolving digits at each downstream write.
5. Preserve the existing exact-integer, pool-conservation, immutable-fact, idempotency, terminal-state, and fail-closed settlement guards. Any future schema change must prove that reserve reclassification remains atomic and that reward/surplus totals cannot exceed their source allocation.
6. No new multi-currency pricing, payout, live-currency settlement, TAHAWY redemption, or SWENETR issuance is authorized by this audit.

### Verification boundary

- Read-only inspection only; no migration, runtime code, ledger row, or financial behavior was changed.
- No local Bun test suite was run in this audit.
- The previously checked CircleCI success for commit `875ab48d7938c391b9fb5fedf3dea3fd57cce7da` verifies that documentation commit only. It is not a test result for this new audit text until the resulting commit's CI status is checked.
- Next required review: complete the reader/writer inventory for Association reward and Budget Surplus access paths, commission reserve lifecycle, and TAHAWY aggregation/reversal before designing a single shared precision-provenance contract.


## 16. Commission-rate and precision-path reconciliation — 2026-11-05

This is a source-code audit, not a policy change.

### Confirmed current implementation

- `src/lib/commerce/commission-allocation.ts` declares `COMMISSION_RATE_BASIS_POINTS = 100` over a 10,000 denominator: the current cash commission helper therefore calculates **1.00%** of eligible gross sale value, rounds to the nearest minor unit with ties upward, then distributes that rounded amount under its legacy 50/40/10 helper.
- The same module's newer `calculateFixedCommissionComponents` applies the 50/20/20/10 component split to a supplied commission amount. It does not choose the gross commission rate.
- `src/lib/commerce/commission-tahawy.ts` declares `COMMISSION_RATE_BASIS_POINTS_TAHAWY = 1,000,000`, i.e. 1% at the documented TAHAWY scale. The fulfillment writer calculates the cash allocation and the TAHAWY allocation separately from the same order gross basis.
- `src/lib/api/commerce.functions.ts` fulfillment path uses `calculateCommissionAllocation(order.commission_basis_minor)`, then applies the 50/20/20/10 split to that cash result; separately it calls `calculateCommissionTahawy(BigInt(order.commission_basis_minor))` and writes four immutable component accruals.
- The order-creation path inspected in this source still creates products/orders in EGP and converts product major units with a hard-coded two-digit precision. This is not yet a multi-currency input path.
- Cash referral/Association/reserve/surplus amounts are minor-unit integers; TAHAWY amounts are stored as canonical decimal integer text and calculated with BigInt. The current fulfillment guard verifies component accrual presence and amount equality, referral reserve accounting, and Association reward/reserve/surplus conservation.

### Material policy discrepancy — do not silently resolve

The previously recorded business-policy proposal specifies a 2.5% gross-sale commission with a 50/20/20/10 split, while the inspected implementation still computes 1% in both the cash commission helper and TAHAWY commission helper. The available decision history does not contain a sufficiently explicit final replacement rate after the later request to change the total commission. Consequently:

- Treat **1% as the verified code behavior**, not as confirmation that 1% remains the approved business policy.
- Treat **2.5% as a previously proposed/recorded policy value**, not as authorization to edit the implementation now.
- Do not change either constant, database rule version, historical allocation, or TAHAWY accrual until the final gross-sale rate is explicitly confirmed and a new immutable commission rule version is specified.
- Any future rate change must update the cash and TAHAWY calculations consistently and preserve the old rule version for existing orders.

### Precision and rounding risks to cover before a multi-currency rollout

1. The cash helper uses BigInt for its multiplication and division intermediates, but returns JavaScript numbers. Its input and output are guarded as safe integers; this remains an intentional boundary that must be preserved or replaced with a fully BigInt API before raising supported monetary limits.
2. The cash commission is rounded to a whole minor unit, whereas the TAHAWY commission path retains the fractional minor-unit equivalent. This is a deliberate difference in representation; it must be specified in the future accounting contract so that the cash ledger, TAHAWY ledger, and any later settlement/remainder ledger are reconciled without double-counting.
3. The current commission rate is applied to `commission_basis_minor`; the order and allocation currency are preserved. No evidence in this path proves that the amount is normalized to a universal currency, and none should be introduced implicitly.
4. A 0-, 3-, or 4-digit currency cannot safely use the current product-entry hard-coded two-digit conversion or display assumptions. The currency precision registry and order snapshot must become the sole versioned source before any such currency is enabled.
5. The fixed 50/20/20/10 split is applied to the cash commission amount after cash rounding, while the TAHAWY split is applied to the exact TAHAWY amount. Their minor-unit outcomes may therefore differ by fractional units; settlement must reconcile this explicitly rather than forcing TAHAWY figures to mimic rounded cash shares.

### Required next gate

The next implementation gate is blocked on one business-policy clarification: the final gross-sale commission rate (1%, 2.5%, or another explicitly stated value). No code or schema write is authorized by this audit. After the rate is confirmed, prepare a versioned policy specification and test matrix covering cash-vs-TAHAWY reconciliation, rounding boundaries, zero/three/four minor digits, legacy order immutability, and reserve conservation.


## 17. Owner confirmation — 2.5% commission policy and implementation delta — 2026-11-05

The project owner explicitly confirmed **2.5%** as the final gross-sale commission rate in the conversation dated 2026-11-05. This section supersedes the unresolved-rate question in Section 16. It records an approved policy decision; it does not claim that the code has been updated.

### Approved policy parameters

- Total commission rate: **2.5% (250 basis points / 10,000)** of eligible gross sale value.
- Split of the commission amount: **50% project, 20% referral tree, 20% transaction referral, 10% Association**.
- Equivalent rates against eligible gross sale value: **1.25%, 0.50%, 0.50%, and 0.25%**, respectively. These sum to 2.5%.
- The merchant-listed product price remains separate from commission; the buyer-pays-commission policy remains the applicable charging choice. Do not silently add commission into or rewrite the merchant's listed price.
- The implementation currently derives the commission basis from the order's frozen `commission_basis_minor`. The precise business definition of eligible gross sale value (including treatment of delivery, taxes, discounts, refunds, and partial fulfillment) must remain explicit in the commission contract; do not change that basis by inference in this documentation update.
- The 50/20/20/10 component split is already represented by `commission-split-v2-50-20-20-10` in the inspected code. That split version does not encode the gross commission rate and is not sufficient on its own to identify the approved 2.5% rule.

### Verified implementation delta — not yet implemented

- `src/lib/commerce/commission-allocation.ts` still declares `COMMISSION_RATE_BASIS_POINTS = 100` (1%) and its legacy helper carries the 50/40/10 rule identifier. The fulfillment path uses its calculated cash commission total, then applies the separate fixed 50/20/20/10 component split.
- `src/lib/commerce/commission-tahawy.ts` still declares `COMMISSION_RATE_BASIS_POINTS_TAHAWY = 1_000_000n`, which represents 1% at the existing 100,000,000-TAHAWY-per-minor-unit scale. The fulfillment path therefore still accrues TAHAWY at 1%, not the newly approved 2.5%.
- The required exact TAHAWY rate factor for 2.5% at the current scale is mathematically 2,500,000 TAHAWY per one source minor unit. This is a design target only; no constant was changed.
- A new immutable commission rule identifier must encode both the gross rate and component split (for example, a versioned 250-basis-point / 50-20-20-10 rule). A corresponding TAHAWY rule identifier must be versioned in lockstep. The example naming is not yet a code contract.
- Existing 1% calculations and legacy 50/40/10 allocations must remain readable and unchanged. The new 2.5% rule applies prospectively only after its implementation, migration compatibility, tests, and activation are explicitly completed. Do not recalculate existing orders, allocations, reserves, rewards, surplus entries, or TAHAWY accruals.

### Required implementation and verification sequence

1. Add a new immutable rate-and-split rule version; do not mutate the meaning of existing rule-version strings.
2. Update cash and TAHAWY commission calculations together, retaining integer/BigInt arithmetic, explicit rounding, safe-integer/storage bounds, and exact component conservation.
3. Define and test the commission basis contract, including the treatment of discounts, delivery, taxes, refunds, cancellations, and partial fulfillment before changing any basis calculation.
4. Add tests proving 2.5% cash calculations at ordinary and boundary values, half-up rounding, all four component shares, and conservation of every minor unit.
5. Add tests proving TAHAWY calculates exactly 2.5% without floating-point arithmetic and conserves all four component amounts, including fractional minor-unit equivalents.
6. Add cross-ledger reconciliation tests proving the cash commission and TAHAWY commission represent the same 2.5% policy while preserving their distinct precision/rounding semantics. Any cash-vs-TAHAWY remainder must be accounted for once only and must not be double-counted in Budget Surplus.
7. Preserve referral reserve reclassification and Association reward/reserve/surplus conservation under the new commission amount; verify idempotent retries and terminal-state guards.
8. Keep old allocations and historical order snapshots immutable. New policy version applies only to newly eligible orders after explicit activation.
9. Run the repository's prescribed Bun test, adapted checks, lint/build, and CircleCI verification against the exact implementation commit. No such tests were run as part of this documentation-only update.

### Scope boundary

This owner confirmation resolves the gross commission percentage only. It does not approve multi-currency product entry, a SIX/ISO data redistribution licence, a new currency registry, FX settlement, wallet payout, TAHAWY redemption, SWENETR issuance, or changes to historical financial records. Those remain separate approval and implementation gates.

### Verification status

- Source and test files were inspected read-only after the owner's 2.5% confirmation.
- The code still implements 1% in both cash and TAHAWY paths at the inspected branch head.
- No runtime code, migration, database row, or financial behavior was changed by this section.
- No local Bun tests were run.


## 18. Commission basis and ledger lifecycle follow-up — 2026-11-05

### Current commission basis

- `src/lib/commerce/merchant-listed-price.ts` defines the current commission basis as merchant-listed unit price multiplied by quantity. The same integer total is returned as customer payable total and commission basis; commission is not added to the listed price.
- Multiplication uses BigInt and rejects totals outside the safe-integer range. Fulfillment calculates commission from the order's frozen `commission_basis_minor`.
- This helper has no delivery, tax, discount, refund, or partial-fulfillment inputs. The evidenced current basis is therefore listed price × quantity. Do not add other checkout components to the 2.5% basis without a separately specified policy.

### TAHAWY aggregation controls

- Migration `0072_tahawy_aggregation_book.sql` records claims and compensating reversals with unique idempotency keys, source entitlement identity, source currency, minor digits, and source amount. A reversal must exactly match its original claim's amount and source context; only one reversal is allowed per claim.
- The book rejects updates and deletes. Corrections use compensating entries.
- Migrations `0116_tahawy_aggregation_source_reservation.sql` and `0117_tahawy_claim_requires_fulfilled_order.sql` prevent double release and require a fulfilled source order.
- Migration `0119_tahawy_aggregation_source_amount_required.sql` requires exact source amount and currency linkage. It does not pin a currency-registry release.
- The aggregation helper uses BigInt, nets reversals, rejects negative balances, and groups by currency plus minor digits without FX. It currently has no registry-release dimension in its grouping key.
- `tests/tahawy-aggregation.test.ts` covers exact arithmetic, threshold boundaries, reversal netting, negative-net rejection, currency partitioning, and malformed contexts. Tests were inspected, not executed.

### Association and surplus controls

- The fulfillment writer rechecks Association eligibility at insertion: verified canonical identity, active membership/listing, seller exclusion, and at least three fulfilled sales.
- Cash Association pool conservation is checked across actual rewards, held reserves, and cash Budget Surplus.
- Association TAHAWY shares use floor division; the fractional remainder is routed to the separate TAHAWY Budget Surplus ledger only when the expected reward rows exist. Otherwise it remains held for review.
- Cash Budget Surplus and TAHAWY Budget Surplus are separate units and ledgers. They must not be combined.
- Migration `0068_exact_tahawy_component_accrual_ledger.sql` makes TAHAWY accrual and surplus facts immutable and prevents deletion. Component accruals must match allocation snapshots.
- Migration `0118_tahawy_floor_remainder_surplus.sql` handles the TAHAWY Association floor remainder; this branch has other migrations with the same numeric prefix.

### Referral reserve and FX controls

- Migrations `0122_referral_reserve_reclassification_ledger.sql` and `0123_referral_reserve_net_pool_conservation.sql` use immutable/idempotent reclassification records. The settlement guard requires the original reserve to be fully represented by referral-tree rewards, transaction-referral rewards, and referral Budget Surplus; aggregate caps prevent over-allocation.
- These monetary rows carry amount and currency but not a precision-release identifier. Future precision provenance should be inherited from the originating order/allocation.
- The currency-conversion writer permits reporting/comparison only, validates a referenced rate snapshot and caller digits against runtime `Intl`, and reuses only exact immutable retries. It rejects settlement and does not provide payout or wallet transfer. Its precision source is not pinned to a registry release.

### Design gates for the approved 2.5% rule

1. Keep the evidenced listed-price × quantity basis unless separately changed by policy.
2. Add a distinct immutable gross-rate version; do not overload the existing 50/20/20/10 split version.
3. Store the rate version on the allocation and carry it into TAHAWY accruals. Review migration constraints that currently accept a specific split version.
4. Update cash and TAHAWY calculations together; preserve old 1% allocations and legacy 50/40/10 history without recalculation.
5. Add tests for 2.5% cash rounding, exact TAHAWY arithmetic, four-way conservation, idempotent retries, reserve reclassification, Association rewards/surplus, and old-row compatibility.
6. Keep multi-currency pricing, FX settlement, payout, redemption, and SWENETR issuance disabled.

### Verification status

Read-only source, migration, and test inspection only. No runtime code, migration, or financial record was changed by this section. No local Bun tests were run.


## 19. 2.5% rule-version compatibility design — 2026-11-05

### Critical schema finding

The current `commission_allocations.rule_version` is the **component-split version**, not the gross commission-rate version:

- `commission-split-v1-50-40-10` identifies the historical 50/40/10 split.
- `commission-split-v2-50-20-20-10` identifies the current four-component split.
- `commission-allocation.ts` still computes the gross cash commission at 100 basis points (1%).
- `commission-tahawy.ts` still computes TAHAWY at 1%, with its own TAHAWY rule-version string.
- Migration `0065_versioned_commission_split_guard.sql` rejects allocation rows whose split version is not one of the two explicitly supported values.
- Migration `0068_exact_tahawy_component_accrual_ledger.sql` requires each TAHAWY component accrual's `rule_version` to equal the allocation's split `rule_version`.

Therefore, changing `rule_version` to a combined 2.5%-plus-split label would break the existing database contract and would conflate two independent policy dimensions. Do not do that.

### Recommended additive model (design only)

Add an independent immutable gross-rate version to the allocation, for example:

- `commission_rate_rule_version = 'commission-rate-v2-250bp'` for the new 2.5% rule.
- Keep `rule_version = 'commission-split-v2-50-20-20-10'` as the split identity.
- Keep `tahawy_rule_version` as the existing TAHAWY split identity for backwards compatibility, and add a distinct TAHAWY rate-version field if the schema needs to prove the rate calculation independently.
- New allocation inserts must persist both rate and split identities. Old rows receive no inferred historical rate-version backfill; NULL/legacy representation must remain explicitly distinguishable from the new version.
- Add append-only / immutable guards for the new version fields. New migrations must preserve old triggers and accept both legacy and newly approved rate versions without changing old-row meaning.
- Extend TAHAWY component accrual provenance to match both the allocation's split version and rate version. Keep the existing split equality guard intact.

The exact field names and migration sequence must be checked against the complete current table definition and all insert fixtures before implementation. The labels above are proposed identifiers, not activated runtime contracts.

### Exact arithmetic target

For eligible gross sale amount `G` in minor units:

- Cash commission: round-half-up(`G × 250 / 10,000`) minor units.
- TAHAWY commission: `BigInt(G) × 2,500,000` TAHAWY units, using the current scale of 100,000,000 TAHAWY per minor unit.
- Both calculations must use the same frozen order basis and the same rate-version identity.
- Split each result independently using the existing 50/20/20/10 largest-remainder apportionment. Cash minor-unit rounding and TAHAWY fractional precision are intentionally different; do not force their component amounts to be identical after rounding.
- Prove that cash component totals equal the rounded cash commission, and TAHAWY component totals equal the exact TAHAWY commission. Keep fractional TAHAWY remainders in their designated ledger; do not silently route the cash-vs-TAHAWY difference into cash Budget Surplus.

### Implementation dependency order

1. Inspect the complete `commission_allocations` table definition, all triggers, all insert statements, and test fixtures; identify every location that assumes `rule_version` means both split and rate.
2. Add the independent rate-version field and immutable database guards in an additive migration.
3. Add pure 2.5% cash and TAHAWY calculation helpers with explicit version constants; retain the 1% helpers for historical compatibility where existing tests/rows require them.
4. Update the fulfillment writer to choose the new rule only for newly fulfilled orders, persist both identities, and atomically write the four cash/TAHAWY components and referral reserve.
5. Extend component-accrual schema guards to compare both identities without loosening existing immutable amount/currency checks.
6. Add migration-level SQLite tests for accepted new rows, rejected mismatched versions, immutable facts, legacy-row compatibility, and idempotent duplicate writes.
7. Add property/boundary tests for 2.5% half-up rounding and BigInt TAHAWY; test zero/one-minor-unit boundaries, half ties, maximum safe integer, and storage overflow.
8. Add end-to-end conservation tests across cash allocation, referral reserve/reclassification, Association rewards, both Budget Surplus ledgers, and TAHAWY accrual/aggregation.
9. Only after all tests and CI pass may a separate activation step make 2.5% the active rule for new orders. The policy approval alone does not activate unverified code.

### Current state

This is a design-only finding. No source code, migration, database, or historical financial row was changed. The 2.5% policy is approved; its implementation and activation remain pending.


## 20. Foundational schema blocker and migration compatibility audit — 2026-11-05

### Blocking constraint discovered

The original `commission_allocations` table in `migrations/0005_merchant_association_pool.sql` contains this table-level constraint:

```sql
CHECK (commission_minor = CAST((gross_minor + 50) / 100 AS INTEGER))
```

That constraint hard-codes the legacy 1% half-up calculation. A new allocation whose commission is correctly calculated at 2.5% will be rejected by SQLite even if the application helper and later versioned triggers are updated. This is a hard schema blocker, not merely a test gap.

The same migration also defines a three-part conservation check for the original project/referral/Association split. Later additive columns and the version-aware trigger support the four-way split, but the original total-conservation check remains useful and should be preserved.

### Other relevant database contracts

- `migrations/0008_commission_order_consistency.sql` requires a commission allocation to match an accepted order's gross total and currency.
- `migrations/0061_commission_basis_matches_merchant_sale_total.sql` requires a new order's `commission_basis_minor` to equal its merchant-listed sale total.
- `migrations/0065_versioned_commission_split_guard.sql` recognizes only the existing v1 50/40/10 and v2 50/20/20/10 split versions.
- `migrations/0068_exact_tahawy_component_accrual_ledger.sql` requires TAHAWY accruals to carry the current split version and match the immutable component snapshot.
- The allocation insert currently occurs in the fulfillment transaction in `src/lib/api/commerce.functions.ts`; the cash total is calculated by the 1% helper and the TAHAWY total by the separate 1% BigInt helper before the same atomic batch writes allocation, accruals, and fulfillment status.
- `tests/commission-allocation.test.ts` and `tests/commission-tahawy.test.ts` explicitly assert the current 1% behavior. They must remain as historical/helper regression tests or be refactored into explicit versioned 1% tests; do not simply overwrite expected results and lose legacy coverage.
- The available settlement-writer fixture also inserts an allocation using the existing split identity. It must be updated to include the new rate-version field only if/when the schema requires it, while continuing to cover legacy compatibility.

### Migration strategy decision

A simple `ALTER TABLE ADD COLUMN` is insufficient because SQLite cannot drop or rewrite the existing table-level 1% CHECK constraint in place. The implementation migration must therefore use a reviewed SQLite table-rebuild strategy, or an equivalent supported schema migration mechanism, to replace the hard-coded rate check with a version-aware constraint while preserving:

1. All existing allocation rows, IDs, idempotency keys, statuses, timestamps, monetary values, split identities, and foreign-key relationships exactly.
2. Existing immutable, no-delete, split, order-match, reserve, Association, referral, and terminal-state triggers and indexes.
3. Historical 1% rows and legacy split versions without recalculation or inferred backfill.
4. A new 2.5% rate version that can be inserted only with the matching approved rate calculation.
5. A fail-closed rule that rejects unknown rate-version identifiers and rejects a rate/split mismatch.
6. Safe rollback planning that does not require deleting or rewriting any financial fact.

Before writing that migration, build a complete dependency inventory of every trigger/index/foreign key that references `commission_allocations`, and run a migration rehearsal against a copy of the full SQLite schema with representative legacy rows. Verify row-for-row equality before and after the rebuild, foreign-key integrity, trigger recreation, and rejection/acceptance cases for both rate versions.

### Implementation status

This audit found a migration blocker that was not captured in Section 19. No code or migration was changed. The 2.5% rate remains approved but not implemented or activated. The next safe step is a full SQLite schema dependency inventory and a migration rehearsal; do not alter the live/shared database or historical rows.


## 21. Allocation dependency inventory — reserve and reward guardrails — 2026-11-05

The follow-up inspection confirms that the commission allocation table is a central parent ledger. Its rebuild migration cannot be treated as a local table change.

### Downstream contracts that read allocation amounts

- `migrations/0057_association_reserve_pool_cap_update.sql` caps Association reserves against the allocation's Association pool after subtracting rewards, existing reserves, and Budget Surplus.
- `migrations/0063_budget_surplus_unearned_commission.sql` ties surplus currency to the allocation and caps referral/Association surplus against the corresponding allocation pools. It also creates immutable/no-delete guards for cash Budget Surplus.
- `migrations/0083_commission_allocation_exact_safe_integers.sql` validates all cash allocation amount fields as exact safe integers at insert.
- `migrations/0089_commission_referral_components_immutable.sql` prevents rewriting the tree and transaction referral components.
- `migrations/0103_referral_rewards_share_pool_conservation.sql` caps both referral reward types and referral reserves/surplus against the allocation's aggregate referral share.
- `migrations/0104_budget_surplus_referral_share_conservation.sql` adds the corresponding referral Budget Surplus cap.
- `migrations/0122_referral_reserve_reclassification_ledger.sql` requires a fulfilled v2 allocation and its full held referral reserve before a reclassification settlement can be committed. It also verifies destination identity and amount.
- `migrations/0123_referral_reserve_net_pool_conservation.sql` requires exact reserve reclassification evidence for held referral rewards/surplus and enforces aggregate referral-pool conservation across destination rows.

### Implication for the 2.5% migration

These guards are amount-agnostic: if the new commission amount and component shares are correct, their pool caps should continue to operate without changing their business meaning. However, the rebuild must preserve the exact table and column names, row identities, foreign keys, and trigger semantics. Do not rewrite these guards to hard-code 2.5%; they should continue to enforce conservation against the immutable per-allocation pool values.

The migration rehearsal must exercise at least these scenarios for both the legacy and new rate versions:

1. Insert allocation, verify gross and commission-rate constraint.
2. Reserve Association pool, insert Association reward and/or surplus, and reject any total above the Association allocation.
3. Hold referral pool, reclassify to tree rewards, transaction-referral rewards, and/or referral Budget Surplus, and reject any total above the aggregate referral allocation.
4. Reject a referral destination that lacks exact reserve-reclassification evidence.
5. Reject duplicate idempotency keys and conflicting duplicate allocation attempts.
6. Preserve terminal-state, immutable-fact, and no-delete protections.
7. Verify every downstream row still references the same allocation ID after a schema rebuild.

### Status

The reserve/reward dependency inventory above is based on direct migration inspection. It is not yet a complete inventory of every trigger, index, foreign key, or application query referencing `commission_allocations`; that broader inventory remains a required pre-implementation gate. No runtime or schema changes were made.


## 22. Owner directive: supersede the 1% commission rate — 2026-11-05

The owner has now explicitly directed that all procedures, approvals, and calculations associated with the 1% commission rate be cancelled and replaced by the approved 2.5% rate.

### Effective policy direction

- The sole active commission-rate policy for new eligible sales is 2.5% of eligible gross sale value (250 basis points).
- The 1% rate is not an allowed fallback, default, active calculation path, or policy option for new sales.
- The approved split remains 50% project, 20% referral tree, 20% transaction referral, and 10% Association. The corresponding shares of gross sale value are 1.25%, 0.50%, 0.50%, and 0.25%.
- Buyer-pays-commission and the separation of commission from the merchant-listed price remain in force.
- Application, SQL constraints, test expectations, TAHAWY accrual, component allocations, reserve calculations, and audit evidence must all use the same 2.5% rate for new sales. No subsystem may silently calculate 1%.
- The rate identity must be separate from the split identity. Proposed rate identifier: `commission-rate-v2-250bp`; split identifier remains `commission-split-v2-50-20-20-10`.
- Remove the 1% path from active application behavior rather than retaining it as a runtime fallback. Legacy data must never be interpreted as a reason to calculate new sales at 1%.

### Implementation consequences

1. Replace the fixed 1% formula in cash commission calculation and the independent TAHAWY calculation with exact 2.5% arithmetic.
2. Replace the hard-coded 1% table CHECK in `migrations/0005_merchant_association_pool.sql` by a reviewed version-aware schema migration. New rows must accept only the approved 250-basis-point rate identity and matching arithmetic; unknown/1% rate identities must fail closed for new inserts.
3. Add immutable rate provenance to each allocation and carry sufficient provenance into TAHAWY accrual evidence to prove the same 2.5% rate was used.
4. Update every allocation writer, fixture, test, reconciliation, and CI expectation. Keep tests that prove legacy rows are preserved, but do not keep tests that authorize 1% as a valid new-sale policy.
5. Preserve all amount-conservation, exact-integer, reserve-cap, immutable-fact, and no-payout guards.
6. Rehearse the SQLite migration against a complete schema copy and representative data before any deployment. Do not alter a shared/live database during rehearsal.
7. No production/shared database migration, payout, settlement, or financial-row rewrite is authorized by this documentation update alone.

### Historical-record scope — explicit confirmation required

This directive unambiguously removes 1% from future policy and new-sale calculations. It does not, by itself, specify whether completed historical orders and their immutable financial snapshots are to be recalculated or rewritten. Existing architecture records require historical financial facts to remain immutable. Do not recalculate, delete, or overwrite historical orders, allocations, rewards, TAHAWY accruals, reserves, or audit entries unless the owner explicitly confirms that historical accounting should also be changed and a lawful, auditable compensating/restatement process is designed.

### Status

Policy direction recorded. No source code, migration, database, payout, or historical ledger row has yet been changed. The 2.5% rate remains not implemented and not activated until the migration, code, tests, and CI verification are complete.

## Superseding implementation update — 2026-11-05

The historical implementation-status notes above predate the owner's 2.5% rate decision and migration 0133. They are retained as dated evidence, not as current commission instructions.

- Cash gross-fee calculation now uses 250 basis points through `calculateCommissionMinor`; the TAHAWY gross-fee calculation uses the exact 2.5% BigInt scale.
- New fulfillment allocations explicitly persist `commission-rate-v2-250bp`, independently of `commission-split-v2-50-20-20-10`.
- Migration `0133_versioned_commission_rate_rebuild.sql` replaces the old 1% table CHECK with versioned rate arithmetic while preserving existing 1% allocations as immutable historical source facts.
- The active v2 split is rejected by the database unless paired with the 250bp rate identity.
- Exact-head CircleCI `ci/circleci: verify` succeeded on commit `262e9acc3dd63fb044803c3fc5d1457c63f5e2a1`, including the configured full test suite and local D1 migration smoke test. This is evidence for that SHA only.
- The retroactive restatement ledger is design-only in `docs/COMMISSION-RATE-RETROACTIVE-RESTATEMENT-DESIGN.md`. No historical financial amounts, buyer receivables, collected cash, or beneficiary balances have been adjusted.

**Currency precision remains a separate unresolved P0 gate:** `currency-minor-units.ts` still uses runtime `Intl` metadata; the project-owned immutable currency registry, registry-version snapshot on new financial source records, and evidence-based treatment of historical precision provenance have not been implemented. The commission-rate migration does not authorize currency expansion, conversion, settlement, or any precision backfill.

## Confirmed writer details — 2026-11-05

The focused inspection adds these verified details to the draft plan:

1. Product creation is EGP-only and uses an explicit two-digit conversion through `majorToMinorUnits(price, 2)`. This remains a policy-specific path; it must not be generalized to arbitrary currencies as a side effect of registry work.
2. TAHAWY aggregation choice derives its source reward and order server-side, calls runtime `getCurrencyMinorDigits`, and stores the result in `tahawy_aggregation_book_entries.source_minor_digits`. The schema and writer currently have no precision-registry version.
3. Aggregation reporting groups on `source_currency:source_minor_digits` only. Future registry-aware grouping must preserve the registry/provenance dimension and keep `legacy_unknown` separate.
4. The FX conversion writer resolves source and target precision at write time using runtime metadata. The immutable retry payload currently compares digits but has no registry release identity.
5. Pure FX and TAHAWY arithmetic functions accept caller-provided digits. They remain safe as arithmetic primitives only when a trusted boundary binds those values to a verified precision context.

No registry seed, migration, or runtime switch is authorized by these findings. Source approval/licensing and full writer inventory remain blocking gates.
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
## Additive migration boundary proposal — design only, 2026-11-05

The following is a schema strategy for review; it is not an accepted registry source, migration, or activation:

### Registry release tables
- `currency_precision_registry_releases`: immutable release identity, source name/version/date, retrieval timestamp, canonical content hash, parser version, license/redistribution review state, and approval evidence. The active release pointer should be a separate controlled setting/event, not an editable field on an immutable release.
- `currency_precision_registry_entries`: composite key of release ID and currency code, digits 0–4, classification, and explicitly reviewed usage scope (for example transaction currency vs reference-only). Foreign-key to the immutable release; update/delete blocked after publication.
- A release must not be marked active merely because it was imported. Source licensing, source version, parsing, review, and owner approval must be represented distinctly.

### Root-record binding
- New `products` and `orders` should persist the registry release ID and digits used for their currency. Order values must be copied from the product/source snapshot at order creation; later registry activation must not rewrite existing product/order financial facts.
- `currency_conversions` should persist source and target registry release IDs alongside the existing digits. The exact retry payload must include both release IDs.
- `gold_reference_price_snapshots` should persist the release ID that validates its currency/digits. Gold conversions must continue to match their immutable source and target price snapshots.
- `tahawy_aggregation_book_entries` should persist the source precision release identity and enforce it against the source entitlement/order/allocation lineage. Reversal rows must exactly match the original claim's provenance.
- `commission_allocations`, association rewards, reserves, component accruals, and referral/Association child ledgers should inherit precision provenance from the immutable order/allocation root. Add duplicate columns only if a concrete query or retention requirement needs a denormalized snapshot; otherwise enforce lineage by triggers/joins.

### Legacy compatibility and rollout
- Leave every existing row's amounts, currencies, digits, and status untouched. Existing rows without provable registry lineage remain null/explicitly `legacy_unknown`; do not backfill by reading today's `Intl` or by inferring from a currency code.
- Use additive nullable columns first. New-write triggers should require a known, published release and exact code/digits match once all affected writers have been upgraded. Existing rows remain readable, but unknown rows must fail closed for operations requiring verified precision.
- Do not add the enforcement triggers until all writers, replay paths, batch writers, tests, and migrations have been inventoried and updated together. Otherwise the migration can strand existing legitimate writes.
- Do not rebuild historical tables or disable foreign keys merely to add registry metadata. Check D1/SQLite trigger and FK behavior against the actual migration runner before choosing any table rebuild.
- Migration tests must cover clean install, populated pre-registry database, old-row immutability/readability, new known-currency writes, unsupported code, wrong digits, unknown release, attempted release/entry mutation, idempotent retries with changed release IDs, reversals, and FK integrity.

### Unresolved source decision
The schema shape does not select the data source. SIX ISO 4217 List One remains a candidate requiring licensing/redistribution clarification. The previously inspected XML comparison is diagnostic evidence only. Until the source and supported-currency scope are approved, do not seed a registry or activate any new write guard.
## Official ISO 4217 source review — 2026-11-05

Reviewed the official SIX Financial Data Standards page and ISO's currency-code page:

- SIX identifies itself as the official Maintenance Agency for ISO 4217 and makes current List One available in XML and XLS formats online and free of charge: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- ISO states that use of ISO 4217 currency codes is free of charge: https://www.iso.org/iso-4217-currency-codes.html
- SIX List One contains current currency and fund codes; it is not a pure list of consumer transaction currencies. A seed parser must classify rows and must not automatically enable every code for product checkout, FX reporting, or settlement.
- The public pages establish source authority and free access/use of the codes, but do not by themselves provide a blanket redistribution license for mirroring the complete raw XML file. Prefer storing source URL, publication/effective date, retrieval timestamp, hash, and only the reviewed fields needed by SWENETR; do not vendor the full XML until its redistribution terms are clear.
- ISO 4217 minor-unit digits describe the standard minor-unit relationship, not a payment provider's acceptance policy, merchant pricing permission, or SWENETR's approved currency scope. Those remain separate controls.

Result: SIX List One is the strongest candidate for the precision data source, subject to a limited-scope seed and classification review. This review does not activate it or authorize a new currency for commerce/settlement.
## Uploaded SIX List One XML — structural validation, 2026-11-05

An uploaded file named `list-one.xml` was retrieved as its original raw bytes from the user's persistent ChatGPT Library and parsed locally. This validates the retained file and XML structure; it does not cryptographically authenticate that SIX served these exact bytes because an independent byte-for-byte origin download remains unavailable.

### Exact artifact facts
- Root element: `ISO_4217`; publication attribute: `Pblshd="2026-09-17"`.
- File size: 47,491 bytes.
- SHA-256: `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`.
- XML parser: Python standard-library ElementTree; parse completed successfully with no malformed XML.
- Total `CcyNtry` records: 280; records with a currency code: 277; records without a currency code: 3.
- Unique currency codes: 178; duplicate country rows have no conflicting currency-code→numeric-code or currency-code→minor-unit mappings.
- Minor-unit values among coded records: `0` = 31 rows, `2` = 224 rows, `3` = 7 rows, `4` = 2 rows, `N.A.` = 13 rows.
- Ten coded rows are marked `IsFund="true"`. The three no-code rows are Antarctica, Palestine, and South Georgia/South Sandwich Islands, each labelled “No universal currency”. The 13 `N.A.` codes include funds/accounting units (XDR, XUA, XSU, XBA–XBD), testing/no-currency codes (XTS, XXX), and precious metals (XAU, XAG, XPD, XPT).
- Unique-code precision distribution: 17 codes at 0 digits, 139 at 2, 7 at 3, 2 at 4, and 13 `N.A.`. EGP appears as Egyptian Pound, numeric code 818, minor units 2.

### Parser and seed constraints
- Parse the currency code, numeric code, currency name, country/territory label, minor-unit value, and `IsFund` marker independently. Preserve source-row multiplicity in the raw validation report, but normalize registry entries by code only after proving all rows for that code agree on precision.
- A missing code is not a currency entry. `N.A.` is not a numeric digit count and must never be coerced to zero or enabled for ordinary money arithmetic.
- Do not enable all 178 unique codes for commerce. Classify active transaction currencies separately from funds, precious metals, test/no-currency codes, bond units, SDR/accounting units, and other reference-only entries.
- Keep the XML as user-supplied source evidence; do not commit or redistribute the raw XML until redistribution permission is established. Store its hash and publication date in provenance.
- A production seed still requires the exact source terms/redistribution decision, reviewed currency scope, parser implementation/tests, deterministic generated seed, immutable release identity, and clean-install/populated-database migration tests.

### Gate status
This is structural validation of the uploaded copy, not proof of official-source authenticity, licensing clearance, registry activation, or authorization to expand checkout/FX/settlement currency support. No registry rows or financial data were written.
## Source-use and redistribution boundary — 2026-11-05

Official SIX ISO 4217 page review confirms SIX is the ISO 4217 Maintenance Agency and makes current List One (XML/XLS) available online and free of charge. This establishes authority and access, but the page does not expressly grant permission to mirror or redistribute the complete XML dataset inside a third-party product.

The separate SIX Exfeed Market Data Licensing Agreement contains prior-permission and licensed-redistribution provisions for Information Products under that agreement. Its applicability to the public ISO 4217 List One service is not established by the reviewed page and must not be treated as a definitive license ruling for List One. Record the legal question as unresolved and seek written clarification from SIX if SWENETR will redistribute a copied dataset or expose a raw list endpoint.

Recommended interim design: keep only the minimum reviewed attributes needed for internal precision validation; retain source URL, publication date, retrieval timestamp, parser version and SHA-256; do not expose or redistribute the raw source file; and keep the supported-currency allowlist as a separate SWENETR policy decision.
## Runtime metadata drift diagnostic — 2026-11-05

Compared all coded List One rows with numeric minor units against a local diagnostic runtime (Node.js v22.16.0, ICU 77.1). This is not the production Bun/Cloudflare runtime and is not a CI test; it is evidence that a runtime Intl lookup can disagree with a dated authoritative release.

- Compared 264 source rows representing 165 distinct codes with numeric minor units.
- Found 13 distinct code mismatches: AFN, ALL, IRR, IQD, KPW, LAK, LBP, MGA, MMK, RSD, SOS, SYP, and YER.
- For these codes the uploaded List One specifies 2 digits except IQD (3), while this runtime's Intl currency formatter resolved 0 digits.
- No source code in this list failed to construct an Intl formatter in this diagnostic.

Conclusion: runtime `Intl.NumberFormat().resolvedOptions().maximumFractionDigits` is not a suitable source of record for immutable financial precision. The current resolver may silently encode ICU version drift into persisted conversion/ledger snapshots. A future registry must bind an explicit source release and must not auto-correct old rows. Before changing the active resolver, reproduce this comparison against the exact Bun and Cloudflare/Workers runtime versions used by the project, and add deterministic regression tests for these 13 codes. This diagnostic does not justify a blanket override until upstream source authenticity and the intended ISO List One interpretation are approved.
## Exact runtime verification prerequisites — 2026-11-05

CircleCI configuration currently uses `cimg/node:22.14` and installs Bun via the floating `https://bun.sh/install` script without pinning a Bun release. The Cloudflare Worker bundle is built through the Cloudflare Vite plugin, but the workflow does not record the resolved workerd/ICU currency metadata version as a test artifact.

Therefore the local Node.js v22.16.0 / ICU 77.1 mismatch diagnostic cannot be represented as a verified CI/runtime result. Before switching away from Intl or activating a registry, pin the Bun toolchain (and record `bun --version` and runtime ICU metadata where available), capture the Cloudflare build/runtime compatibility target, and add a CI test that compares the approved dated release to the actual server runtime for the regression currency set. Do not add a new pin opportunistically in this audit pass; it changes the CI toolchain and should be isolated with a deliberate CI review.

## Immutable replay semantics across registry releases — 2026-11-05

The current conversion writer resolves runtime precision before reading an existing immutable conversion. This creates a release-drift replay hazard: a conversion written under one ICU/Intl precision result may fail exact retry after a runtime upgrade changes that result. The registry implementation must therefore separate the first-write path from replay. A first write resolves the active, approved release and stores its release identity with source/target digits. A replay first loads the immutable record by logical identity, then verifies the caller's immutable economic inputs against that record's stored release and precision; it must not substitute the currently active release or rewrite the historical row.

TAHAWY aggregation already checks for an existing idempotency key before resolving digits for a new claim. Preserve that ordering when adding provenance: replay must return the original stored release context, while only a new claim resolves the active release. Its read-side currency grouping must expand from currency+digits to currency+digits+release identity, with a separate `legacy_unknown` context for pre-registry rows.

This requirement is additive design only. Do not alter the writer, schema, or historical rows until the approved release model, migration strategy, exact runtime behavior, and deterministic replay tests are ready.


## Cloudflare runtime configuration cross-check — 2026-11-05

The branch contains two distinct Wrangler configurations:

- `wrangler.jsonc` (local/build placeholder) declares compatibility date `2025-05-01`.
- `wrangler.cloudflare.jsonc` (the config passed to the Cloudflare Vite plugin for the Worker build) declares compatibility date `2026-10-12`, with `nodejs_compat` enabled.

CircleCI's Cloudflare build step is enabled on `fix/commission-reserve-terminal-states`, but it does not currently emit a currency-precision/ICU metadata report. A Workers compatibility date is a runtime compatibility setting; it is not, by itself, proof that the Workerd/ICU/CLDR currency data is pinned to a particular List One release. Therefore the runtime gate must record which Wrangler config was actually used, its compatibility date, Bun version, Worker runtime build/metadata evidence where exposed, and the observed digits for the regression currency set. Do not assume the local placeholder config describes the actual Worker bundle, and do not treat the compatibility date as a currency dataset version.

This cross-check is documentation-only. No Wrangler config, CI toolchain, Worker deployment, or runtime behavior was changed.


## Raw Library artifact revalidation — 2026-11-05

The retained Library copy was re-opened as raw bytes in the current audit. It remains exactly 47,491 bytes with SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`, matching the earlier recorded digest. A second direct fetch of the SIX XML endpoint was unsuccessful in this environment (the raw download path failed and the page-fetch path rejected `application/xml`), so no origin-byte comparison is claimed.

Additional parser checks on the retained bytes:
- Every repeated currency code maps to one numeric code and one minor-unit value; no conflicting duplicate mappings were found.
- Row-level counts remain 280 total, 277 coded and 3 no-code; unique-code counts and precision distribution are recorded above.
- Node.js `v22.16.0` / ICU `77.1` comparison reproduced 13 mismatches among 156 codes supported by that runtime: AFN, ALL, IRR, IQD, KPW, LAK, LBP, MGA, MMK, RSD, SOS, SYP, YER. The XML specifies 2 digits for each except IQD (3); Node Intl returned 0 for all 13.
- The runtime diagnostic is not Bun CI or Cloudflare Workers evidence. The original bytes remain user-supplied provenance evidence, not an independently authenticated SIX download or a redistributable dataset.

No raw XML was committed, no registry row/release was created, no currency was activated, and no product/order/financial record was changed.

## Pinned Bun and local Workerd precision comparison — 2026-11-05

- CircleCI now installs and asserts exact Bun version `1.4.4` using the version-tag installation form documented by Bun. Official release: https://github.com/oven-sh/bun/releases/tag/bun-v1.4.4; versioned installation guidance: https://bun.com/docs/installation.
- The Worker precision probe uses `wrangler.cloudflare.jsonc` (compatibility date `2026-10-12`, `nodejs_compat`) and the repository-pinned Wrangler `4.151.1`. It runs with `wrangler dev --local`, which executes local Workerd; it is not a production Cloudflare deployment or a measurement of the live account runtime. Cloudflare's local-development documentation describes this local Workerd boundary: https://developers.cloudflare.com/workers/local-development/.
- The diagnostic compares 18 bounded List One test vectors in Bun and local Workerd: the 13 Node/ICU mismatch codes plus EGP, JPY, BHD, CLF, and UYW. It reports runtime versions where exposed, supported currency counts, source-vs-Intl differences, and cross-runtime differences. Mismatches are diagnostic output, not a reason to change the accounting resolver.
- CI stores the report at `test-results/currency-precision-runtime.json` as a job artifact. The artifact-producing commit `d957bd562aedb08fcd6ee130a8ff31091533d920` passed exact-head CircleCI `ci/circleci: verify`; the job stored `test-results/currency-precision-runtime.json` as a CircleCI artifact. The artifact payload was not retrievable through the available read path in this audit, so no Bun/Workerd precision values are asserted here. Earlier exact commit `d3e71fd88123dc748478840052dbc5099b7ccf3b` passed the pinned Bun and diagnostic execution path before artifact persistence was added.
- The CircleCI base image remains `cimg/node:22.14`; this change pins Bun but does not claim a fully digest-pinned container image or an exposed production Workerd/ICU build identifier.

No registry migration/seed, supported-currency expansion, resolver replacement, historical precision backfill, FX settlement, TAHAWY claim/reversal, payout, reserve release, deployment, or financial record mutation was performed.


## Pinned-runtime precision diagnostic added — 2026-11-05

The retained List One source vector is now exercised in CI without treating the vector as an approved registry. CircleCI pins Bun `1.4.4` and runs a local Wrangler/Workerd probe (Wrangler `4.151.1`) on the active Cloudflare branch. The probe compares 18 source-labelled currency cases, validates complete unique code coverage, emits version metadata where available, and stores its JSON report at `test-results/currency-precision-runtime.json`.

The regression-vector unit test and the diagnostic pipeline passed CircleCI on `578c95f4a9efb88121de8692a44348b7701355c6`. The CircleCI job's report artifact is not readable through the current connected inspection session because the job page requires login. Therefore this note records successful execution only; it does not assert the measured Bun/Workerd precision values, their agreement with the source, or production runtime parity.

This work does not authorize registry seeding, currency activation, FX settlement, or historical precision backfill.


## Official ISO 4217 source verification — 2026-11-05

The SIX Financial Data Standards page was independently inspected at:
`https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html`

It explicitly identifies SIX as the official ISO 4217 Maintenance Agency and links the current List One XML to:
`https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml`

The XML endpoint was reached through the official page, but the web retrieval layer rejected its `application/xml` content type. Therefore the retained user-supplied 2026-09-17 XML has not been byte-compared against a fresh origin download. The official page says the code lists are available online and free of charge; that statement is not treated as a blanket license for bundling/redistribution or derivative publication.

**Decision status:** SIX is now the verified authoritative technical source candidate. This is not yet an owner-approved registry source, redistribution license, supported-currency policy, or activation. The safe next implementation step remains a local, non-production parser/validator and full-dataset QA against a newly retrievable official artifact; do not seed or activate until reuse terms and scope are resolved.


## SIX website-use terms review — 2026-11-05

SIX's published Website Terms of Use were inspected at:
`https://www.six-group.com/en/services/legal/terms-and-conditions/terms-of-use.html`

The terms state that website information is provided for personal and informational use; the website content is protected by copyright; and reproduction, reuse, or commercial use of its content is restricted. This means the fact that SIX makes List One available online and free of charge must not be interpreted as blanket permission to vendor, bundle, redistribute, or commercially reuse its XML/XLS data.

A separate SIX Exfeed market-data licensing agreement also contains prior-permission requirements for redistribution of covered information. Its scope is not assumed to govern List One automatically; it is evidence that the applicable product-specific terms must be identified rather than generalized.

**Disposition:** do not commit the XML, extracted full currency table, or a generated registry seed. Before a project-owned bundled registry can be created, obtain a clear applicable licence/permission or document a legally reviewed basis for using only independently stated standard facts. The technical source is authoritative; the reuse permission remains unresolved. This is an explicit legal/owner gate, not an implementation blocker for non-redistributive local validation tooling.


## Full List One parser audit — 2026-11-05


A non-vendoring local inspector was added at `scripts/inspect-currency-list-one.mjs`. It accepts a caller-supplied XML path, validates List One row structure and code/number/minor-unit shapes, rejects conflicting duplicate mappings, and emits only a summary plus SHA-256/runtime comparison; it does not copy the XML into the repository.

The retained 2026-09-17 artifact was parsed locally with Node.js 22.16.0 / ICU 77.1:
- 47,491 bytes; SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`.
- 280 rows: 277 coded and 3 no-code; 178 unique codes and 99 repeated country rows. No conflicting duplicate code→numeric-code/minor-unit/fund mappings were found.
- 10 fund rows; 13 unique codes have minor unit `N.A.`. The numeric precision distribution across the remaining 165 codes is 17 at 0 digits, 139 at 2, 7 at 3, and 2 at 4.
- Node's `Intl.supportedValuesOf("currency")` reports 162 codes. Eleven coded List One entries are absent from that runtime supported list: BOV, CHE, CHW, CLF, COU, MXV, USN, UYI, UYW, VED, XAD. For the 154 source-listed numeric-precision codes that pass that runtime support check, 13 precision mismatches are observed: AFN, ALL, IRR, IQD, KPW, LAK, LBP, MGA, MMK, RSD, SOS, SYP, YER. The helper currently fails closed for the 11 unsupported entries, but returns the mismatched runtime digits for the 13 listed codes.
- The inspector's Node smoke assertions passed against the actual retained file. The synthetic unit test commit `f39a216ecb8592e494aab88bbb702b20388b2ca0` passed CircleCI; the subsequent parser hardening commit `fe5de6a9772a31e78c17aae0335a0b60f0d7b49c` also passed exact-head CircleCI. This parser result remains a Node 22.16.0 / ICU 77.1 artifact audit, not a Bun/Workerd full-dataset measurement.

This is an artifact-local diagnostic only. The source file remains user-supplied, not byte-authenticated against a fresh SIX origin response, and not approved for bundling/redistribution. No data rows were committed, no registry was seeded, and no runtime resolver or financial record was changed.


## 14. Official licensing rereview — 2026-11-06

A fresh check of the current official pages confirms that the technical authority and the right to redistribute/integrate the dataset are separate questions:

- SIX's current standards page identifies SIX as the ISO 4217 Maintenance Agency and says it maintains the code lists and makes List One XML/XLS available online free of charge: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- ISO's current End Customer Licence Agreement page (updated 2026-05-29) says use of ISO Publication content is licensed, and that use of codes/collections is limited by the selected licence type; it also says codes or collections may not be posted, published, resold, distributed, or otherwise made available on the Internet/public platforms without the appropriate rights. The agreement separately lists digital integration/embedding/structuring/operationalization in software, databases, rules engines, and digital platforms as activities requiring additional licence rights: https://www.iso.org/terms-conditions-licence-agreement.html
- ISO's public ISO 4217 overview says free-of-charge use of its country, currency and language codes is allowed: https://www.iso.org/iso-4217-currency-codes.html

These statements are not a sufficiently clear, dataset-specific permission ruling for SWENETR's intended use of the SIX List One source or a derived currency-precision registry in a commercial digital platform. In particular, "free of charge" access/use must not be interpreted as a blanket redistribution, database integration, or public-platform licence. It is also not safe to assume the ISO End Customer Licence Agreement governs the SIX-hosted List One download identically without written clarification.

**Decision:** keep SIX List One as the technically authoritative candidate, but keep the project adoption/licensing gate OPEN. Before copying, transforming, seeding, bundling, or serving the complete list or a derived collection, obtain written confirmation from SIX/ISO or qualified counsel covering internal storage, derived precision rows, public runtime use, redistribution, update access, and any required licence/fees. Do not put the supplied XML or a derived full dataset into the repository or public product.


## Unicode CLDR 49 evaluation — NOT suitable for financial minor-unit registry — 2026-11-06

The ISO/SIX licensing gate remains open. A lower-cost, versioned alternative was evaluated: **Unicode CLDR 49**. The subsequent comparison below rejects it as a financial minor-unit source.

- Unicode's release page lists CLDR 49 dated 2026-10-22 and states that each published release is stable and immutable. Pin the exact release tag/version; never consume the moving `main` branch as production metadata.
- The CLDR supplemental currency data model explicitly defines per-currency `iso4217`, `digits`, `rounding`, optional `cashDigits`, and `cashRounding` fields, plus a `DEFAULT` fraction rule. Its validity data distinguishes regular, deprecated, and unknown currency identifiers.
- The CLDR repository license separates the LDML specification text from the data files. The specification text has separate copyright/use restrictions; the data files are released under Unicode License V3 / SPDX `Unicode-3.0`, which grants commercial use, modification and redistribution subject to carrying the copyright and permission notice with copies or associated documentation. Do not copy the specification text into the product. Keep the complete license notice with any adopted data.
- CLDR is not the ISO 4217 Maintenance Agency. Its currency fraction data is an internationalization/formatting data set, not by itself proof of jurisdiction-specific accounting, cash, payment-provider, or settlement precision. Treat it as a strong, openly licensed **candidate baseline** for the precision registry, not as automatic legal/accounting authority.
- Before adoption, compare CLDR 49 currency codes and fraction rules against the legally usable SIX/ISO source or an independently authoritative approved list, document divergences and exceptions, test EGP/JPY/KWD/CLF and cash-vs-accounting precision, and pin a cryptographic digest of the exact release file.
- The precision registry should retain the distinction between standard `digits` and cash-specific `cashDigits`; do not silently use cash rounding for online digital commerce or vice versa.

**Initial disposition (superseded by the comparison below):** CLDR 49 was added to the evaluation shortlist. No dataset was copied into the repository and no runtime behavior changed.

References:
- CLDR release/download index: https://cldr.unicode.org/index/downloads
- CLDR 49 supplemental currency data: https://github.com/unicode-org/cldr/blob/release-49/common/supplemental/supplementalData.xml
- CLDR 49 currency validity data: https://github.com/unicode-org/cldr/blob/release-49/common/validity/currency.xml
- CLDR license: https://github.com/unicode-org/cldr/blob/release-49/LICENSE
- UTS #35 currency precision data model: https://www.unicode.org/reports/tr35/tr35-numbers.html


## CLDR 49 vs complete SIX List One — evaluation result — 2026-11-06

The initial CLDR candidate assessment was completed against the current public SIX List One XML, retrieved from the SIX-maintained ISO 4217 source for internal comparison only. This was not a redistribution or repository import.

### Completeness of the previously supplied XML

The two Library copies `list-one.xml` and `list-one(1).xml` are byte-for-byte identical. Both stop at **North Macedonia**, before the remaining alphabetical entries. Each contains 143 `CcyNtry` rows, only 141 rows with a currency code, and 94 unique currency codes. They are truncated extracts, not complete List One releases. Do not use them as a full currency registry or as a current official snapshot.

### Current SIX List One comparison

The current SIX XML response contains 276 country/fund rows and 177 unique currency codes. Twelve codes have `N.A.` minor units (XDR, XUA, XSU, XBA, XBB, XBC, XBD, XTS, XXX, XAU, XPD, XPT); 165 have numeric minor-unit values. No conflicting minor-unit values were found for repeated currency codes in the current list.

CLDR 49's supplemental currency fractions contain 76 explicit fraction records plus a DEFAULT rule of 2 digits. Comparing the complete SIX List One numeric minor units with CLDR's explicit-or-default `digits` values produced **15 mismatches**:

| Currency code | SIX List One minor units | CLDR 49 digits |
|---|---:|---:|
| AFN | 2 | 0 |
| ALL | 2 | 0 |
| COP | 2 | 0 |
| HUF | 2 | 0 |
| IDR | 2 | 0 |
| IRR | 2 | 0 |
| IQD | 3 | 0 |
| KPW | 2 | 0 |
| LAK | 2 | 0 |
| LBP | 2 | 0 |
| MGA | 2 | 0 |
| MMK | 2 | 0 |
| SOS | 2 | 0 |
| SYP | 2 | 0 |
| YER | 2 | 0 |

All 153 CLDR regular currency codes appear in the SIX list, but CLDR's validity file omits five SIX entries: CLF, XBA, XBB, XBC and XBD. CLF has four minor units in SIX and a four-digit fraction entry in CLDR, but is absent from CLDR's currency validity classification. The comparison confirms that CLDR's `digits` is not a safe substitute for ISO 4217 minor-unit metadata: it would collapse 15 currencies to zero fractional digits where the current SIX List One states two or three.

**Final disposition:** reject CLDR 49 as the source of SWENETR's financial minor-unit registry. It may still be used for locale/display formatting where its own semantics apply, but it must not determine order-price storage, commission arithmetic, FX conversion precision, ledger minor units, or settlement precision. Keep SIX as the authoritative ISO 4217 source candidate, with the existing licensing/redistribution gate OPEN. Do not import the full SIX file or derived full dataset into the repository until usage rights are clarified. Preserve the EGP-only reporting guard and all historical snapshots.

Source locations:
- Current SIX List One XML: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
- SIX maintenance-agency and current List One page: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- CLDR 49 fractions: https://github.com/unicode-org/cldr/blob/release-49/common/supplemental/supplementalData.xml
- CLDR 49 currency validity: https://github.com/unicode-org/cldr/blob/release-49/common/validity/currency.xml

This was a source-comparison analysis only. No SIX or CLDR dataset was written to SWENETR, no registry was seeded, no code or migration changed, and no production behavior was altered.


## Owner decision gate — non-EGP source precision in EGP reporting — 2026-11-06

The existing guard blocks non-EGP **targets**, but the reporting service can still convert a non-EGP source order into EGP. The source minor digits are currently obtained from runtime Intl/ICU (CLDR), not from SIX List One. Current SIX-vs-CLDR comparison found 15 minor-unit mismatches. Before enabling any reporting conversion from a foreign-currency source, the owner must decide whether to add a temporary fail-closed `sourceCurrency === "EGP"` requirement for new reporting writes. The proposed guard must run before historical retry lookup and must not remove read-only access to old conversion rows. No code change is authorized by this note.


### Runtime-version qualification

The 15 mismatches above are measured between the current SIX List One and **CLDR 49**. They do not prove that the currently deployed Bun/Cloudflare ICU build returns those exact 15 CLDR 49 values; the precise runtime ICU/CLDR versions and the helper's actual outputs for those codes have not yet been captured. The confirmed fact is that the application reads runtime Intl data rather than an approved, version-pinned SIX registry, so the output is runtime-dependent and not traceable to an approved registry release. Treat wrong source precision as a credible unresolved risk, not as an observed production miscalculation. No production runtime was queried and no live order data was inspected.


## 2026-11-06 — Source-to-writer precision boundary audit

A focused source review of the current branch confirms the following implementation boundaries:

- `src/lib/commerce/currency-minor-units.ts` accepts only uppercase three-letter codes present in runtime `Intl.supportedValuesOf("currency")`, then reads `maximumFractionDigits`. The result is bounded to 0–4, but neither the runtime data release nor an approved ISO registry release is bound to the result.
- The current product creation validator in `src/lib/api/commerce.functions.ts` calls `majorToMinorUnits(price, 2)`; the inspected product creation path is therefore EGP/two-decimal oriented, not a complete multi-currency product-entry implementation. Migration `0050` validates currency-code shape, not supported-currency membership or precision.
- `resolveFulfilledOrderReportingConversion` first validates the rate snapshot against the order currency, then applies the temporary non-EGP-target restriction, then performs a read-only immutable retry lookup. Only when no prior conversion exists does it resolve runtime source/target digits and calculate a new amount. This preserves historical stored digits on replay.
- `persistCurrencyConversion` similarly performs its immutable logical-identity retry lookup before resolving runtime digits for a new write. Historical retries therefore retain their stored precision; new reporting/comparison writes still depend on runtime `Intl`. Reporting targets other than EGP are blocked. Comparison writes remain a separate purpose and were not changed by the temporary reporting restriction.
- The reporting restriction is asymmetric: a new reporting conversion with a non-EGP source and EGP target is still eligible to reach the new-write precision resolver. This is the unresolved source-side exposure identified for owner decision; it is not evidence that a production conversion has already been miscalculated.
- `recordMyTahawyAggregationChoice` currently permits only EGP and stores `source_minor_digits=2`; non-EGP claims fail closed. This is a narrow current guard, not a general precision registry.
- The exact FX arithmetic helpers use integer/BigInt arithmetic after receiving source and target digit counts. They cannot establish whether caller-supplied precision is authoritative; that trust decision belongs at the persistence boundary.
- Commission/order roots and derived ledgers still lack a complete inherited precision-release lineage. Existing historical records must remain `legacy_unknown` where provenance is absent; never assign the current registry release retroactively.

### Required implementation sequence (design only; no activation)

1. Obtain a legally reviewed, owner-approved basis for the minimal SIX/ISO precision facts used internally. Do not bundle or redistribute the raw List One file or a generated full registry until the applicable rights are clear.
2. Define a versioned internal precision contract: immutable release ID, canonical digest, source/retrieval evidence, parser version, license review status, approval record, currency code, minor digits, currency classification, and explicit usage scope.
3. Separate first-write resolution from historical replay. First writes must resolve a currently approved release and persist its release identity; retries must use the stored historical release/digits and compare immutable economic inputs without consulting today's active release.
4. Bind new product/order roots to the approved precision context. Keep existing EGP rows and all historic rows unchanged; represent unknown historic provenance explicitly.
5. Inherit the order/allocation precision lineage into conversion and downstream financial ledgers. Avoid independently re-resolving child-ledger precision.
6. Add tests for 0/2/3/4-digit currencies only from a legally usable approved release, unsupported/fund/reference-only codes, release rotation, historical replay across a simulated runtime change, source-side reporting guard (if approved), target-side guard, and no-write assertions.
7. Only after the above passes, consider widening product/order currency entry or lifting temporary reporting restrictions. Settlement remains a separate authorization and quote-evidence system.

### Owner approval remains required

No source-side non-EGP reporting block has been implemented in this audit. The existing non-EGP target restriction remains unchanged. No registry has been seeded or activated, no historical precision was backfilled, and no application/schema/financial data changed.


## 2026-11-06 — Exact FX writer retry payload enforcement

A further idempotency review found that the service-level historical lookup correctly preserves stored precision before consulting current runtime metadata, but the generic write API could return that row before comparing the caller's claimed target amount, precision, rounding rule, and conversion-rule version. The same early-return gap existed in the post-snapshot race recheck and after a competing insert acknowledgement.

The writer now distinguishes the two contracts:

- The read-only reporting service lookup remains identity/business-snapshot based so a historical conversion can be returned without recalculating it under today's runtime precision.
- A caller attempting a write/retry must match the full immutable stored payload through `resolveCurrencyConversionRetry`, including target amount, source/target digits, rounding rule, and conversion-rule version.
- This exact-payload check is applied to the initial retry lookup, the pre-insert race recheck, and the post-conflict winner lookup.
- New writes still resolve current runtime precision and validate arithmetic against the immutable rate snapshot. This change does not approve runtime `Intl` as the long-term financial registry.

Regression coverage was added for changed target amount, precision, rounding rule, and conversion-rule version while asserting the original row remains the only row and remains unchanged. Existing historical replay coverage continues to verify that a stored three-digit source precision is reused without consulting current runtime precision.

Implementation commit `fc745a20177b2ab96c0368ffa078944d4498493b` passed exact-head CircleCI `ci/circleci: verify`: https://app.circleci.com/workflow/bf9832c7-b358-47dd-afc7-53604ad39bae/job/4d7b935f-6585-4b0d-8ef1-0577b8ca56df.

No schema, historical conversion, financial balance, settlement, payout, provider configuration, or deployment changed.


## 2026-11-06 — Commerce source-to-call-site map

The broader `src/lib/commerce` and API/UI call-site pass classified the currently visible precision consumers:

| Area | Current behavior | Classification / gate |
|---|---|---|
| `createProduct` in `commerce.functions.ts` | Converts entered major price with `majorToMinorUnits(price, 2)` and writes currency `EGP` | Financial source writer; explicitly EGP-only today |
| `currency-minor-units.ts` | Uses runtime `Intl.supportedValuesOf` and `NumberFormat` | New FX write precision resolver; not a pinned financial registry |
| `fulfilled-order-reporting-conversion.ts` | Uses runtime digits only after immutable historical retry lookup; new target must be EGP | Reporting writer; target guard active, non-EGP source remains an open decision |
| `currency-conversion-writer.ts` | Validates new writes against runtime digits; exact retry payload equality is now enforced on initial, race-recheck, and conflict-winner paths | Immutable reporting/comparison writer; no settlement |
| `currency-conversion-arithmetic.ts`, `currency-conversion.ts`, `gold-reference-conversion.ts`, `tahawy-fx-conversion.ts` | Accept caller-supplied digit counts and perform bounded integer arithmetic | Pure arithmetic helpers; precision authenticity must be enforced by trusted callers |
| `recordMyTahawyAggregationChoice` in `commerce.functions.ts` | EGP-only; stores two digits; rejects non-EGP | Fail-closed aggregation writer; not a general registry implementation |
| `tahawy-aggregation.ts` | Groups ledger entries by currency plus stored digits | Reader/aggregation; must retain precision provenance dimension and keep unknown legacy data separate |
| `dashboard.tsx` | Formats EGP for display with two digits; renders non-EGP values as raw minor units with an explicit unknown-precision warning | Presentation only; not a financial arithmetic source |
| `major-to-minor-units.ts` | Converts a major-unit number using caller-provided digits | Generic arithmetic helper; current product API supplies 2 explicitly |

No other direct `getCurrencyMinorDigits` call was found in the inspected commerce/API/UI paths. This is a repository-source inspection, not proof about external operational jobs or uninspected deployments. Pure arithmetic helpers are not independently authoritative for currency support or precision.

The current production-safety boundary remains: EGP product/order creation only; non-EGP reporting targets blocked; non-EGP TAHAWY aggregation choices rejected; no settlement FX writer. No precision registry or currency expansion is activated.


## 2026-11-06 — FX immutable schema and retry-boundary audit

Read-only inspection of `migrations/0018_currency_conversion_snapshots.sql`, `src/lib/commerce/currency-conversion-idempotency.ts`, `src/lib/commerce/currency-conversion-writer.ts`, and the focused writer tests confirms:

- `currency_conversions` stores the source/target amounts and currencies, source/target minor digits, rounding rule, conversion-rule version, rate snapshot ID, purpose, and business reference. The composite unique key is `(purpose, reference_type, reference_id, rate_snapshot_id)`.
- Database constraints bound amount signs, currency-code shape, precision to 0–4, rounding to the supported three labels, same-currency identity behavior, and snapshot currency-pair identity.
- Database triggers make both exchange-rate snapshots and conversion rows immutable and non-deletable. The snapshot-match trigger checks currency-pair linkage; it does not independently recompute the target amount or authenticate the precision digits.
- The application writer is therefore the arithmetic trust boundary for new writes: it checks the immutable rate snapshot, exact integer arithmetic/rounding, runtime precision, and supported conversion-rule version before insertion. Do not describe the SQL trigger alone as proving arithmetic correctness or precision authority.
- Exact retry comparison covers all immutable payload fields: purpose/reference/snapshot identity, source amount/currency, target amount/currency, source/target digits, rounding rule, and conversion-rule version. It is enforced at the initial retry, pre-insert race recheck, and post-conflict winner read.
- Focused tests cover changed target amount, source precision, rounding rule, and conversion-rule version while asserting the original row remains unchanged and unique. Existing replay coverage confirms a historical stored precision is reused without consulting current runtime precision.
- The database schema still has no precision-registry release ID or authenticated source provenance. The `conversion_rule_version` is an arithmetic algorithm version, not a currency-data release.

### Audit conclusion

No migration change is justified by this review alone: the existing amount/currency/digit/rule fields are immutable, and the application validates new-write arithmetic. The remaining gap is provenance, not a missing immutable conversion payload column. A future registry migration must add source/target precision-release lineage and must keep registry validation distinct from arithmetic-rule versioning. Historical rows remain unchanged and must not receive a fabricated release ID.

This was a source inspection only. No local Bun test run, schema migration, financial-data change, settlement, payout, provider ingestion, or deployment is claimed.


## Owner clarification — accounting currency versus display FX — 2026-11-06

The owner clarified that exchange rates are not needed for commission or financial reports. Commissions and all related entitlements are calculated, recorded and paid in the currency of the underlying deal. Financial reports must keep totals separated by currency rather than convert or aggregate unlike currencies.

FX is required only for customer-facing product display: show an indicative equivalent of a foreign-currency product's original listed price in the customer's selected display/home currency. This is presentation data only, not a new product price, payable amount, order currency, settlement quote or financial conversion. The original product amount and currency remain canonical through checkout.

A future display-rate path must be isolated from financial conversion writers/ledgers, preserve source and observation timestamp, label the converted value approximate, and fail back to the original price when a rate is missing or stale. Display rounding must not be used for financial arithmetic. No provider or ingestion route is production-approved by this decision. The prior reporting-conversion guard remains unchanged until the caller audit establishes whether any runtime code still invokes it; no source-side guard or financial behavior is authorized by this clarification.


## Owner scope correction — FX display-only and deal-currency precision — 2026-11-06

The owner has clarified that FX is needed only for a customer-facing indicative equivalent of a product/deal price in the customer's selected/home display currency. FX is not needed for commission calculation, commission/financial reporting, reserve accounting, wallet accounting, settlement or payout. All commission entitlements remain in the underlying deal currency, and financial reports must preserve separate totals per currency.

This supersedes the earlier open question about blocking non-EGP-source → EGP-target **financial reporting** conversions: the fulfilled-order reporting conversion API is now disabled and cannot create new reporting conversion rows. Historical conversion records remain immutable/readable. Do not interpret this as approval to remove generic comparison conversion support; audit its actual callers separately before any change.

The versioned precision registry remains necessary for any newly enabled non-EGP **financial source amount** (product/deal price, order snapshot, commission basis, ledger accrual). It is distinct from the FX rate provider. Customer display currency is a separate preference and its presentation rounding must not be reused for financial arithmetic. The current product/order path remains EGP-only until the registry, provenance schema, and writer changes are approved and tested.

Repository inspection found no customer display-currency preference in the inspected storefront/API and no country or preferred-currency columns in the initial `users` table. The UI currently formats EGP with two digits and displays non-EGP raw minor units with unknown precision. A separate explicit preference/profile model is therefore required before display quotes can be personalized. Do not infer settlement currency from IP or UI locale.

The approved architecture is in `docs/FOREIGN-CURRENCY-PRODUCT-DISPLAY-ARCHITECTURE.md`. No registry seed, currency expansion, display quote path, provider ingestion, or runtime/schema/financial change was made by this clarification.


## Owner policy supersession — 2026-11-07

The owner-approved FX boundary recorded in `FX-DISPLAY-ONLY-OWNER-DECISION.md` and `P0-A-FX-SCOPE-BOUNDARY-AND-REGISTRY-RECONCILIATION.md` supersedes any earlier wording in this document that describes reporting/comparison FX as an intended future financial use case.

- New FX retrieval is allowed only as a separately approved, indicative customer-facing product-price display feature.
- No new FX conversion is permitted for financial reporting, commission reporting, settlement, reserves, wallets, accruals or payout. Financial reports remain partitioned by transaction currency.
- The legacy `purpose='reporting'` and `purpose='comparison'` conversion writer paths are retired for new writes. Migration 0158 and the application writer reject both purposes. Historical rows remain immutable/read-only.
- Any future display quote must use an isolated display-only read model/cache, not `currency_conversions`, `exchange_rate_snapshots` financial conversion writers, or TAHAWY FX conversion helpers.
- Source precision and immutable registry provenance remain separate from FX quote evidence. No registry seed, foreign-currency activation, FX provider, or ingestion is approved by this clarification.

Treat older references to reporting/comparison conversion as historical implementation notes, not current requirements or authorization. The remaining registry/licensing and product-display gates are unchanged.


## Controlling owner-policy correction — 2026-11-07

This section supersedes the earlier proposal wording in Sections 2, 6 and 7 that described reporting/comparison FX as an intended use or an available writer.

- FX has one permitted future purpose: indicative customer-facing product-price display in an explicitly selected display currency.
- FX is not permitted for commission/financial reporting, reserve, wallet, accrual, settlement or payout calculations. Financial reports retain per-currency totals without conversion.
- New `reporting` and `comparison` writes to the legacy `currency_conversions` table are retired at both application and SQL boundaries (0158). Historical rows remain immutable/read-only.
- The versioned precision registry is for financial source amounts and transaction currency eligibility, not for FX quote rates. It must remain separate from display rounding.
- Any future display quote requires an isolated display-only read model/cache and cannot use the legacy conversion writer, `exchange_rate_snapshots` financial conversion path, or TAHAWY FX helpers.
- No provider, quote ingestion, registry seed, currency expansion or foreign-currency transaction activation is authorized by this correction.

Earlier source/code findings in this plan are retained as historical audit evidence. Treat any statement that reporting/comparison writes remain supported as superseded by the current implementation and policy records.



## Official ISO/SIX reuse-rights reassessment — 2026-11-07

A current review of the official publisher/maintenance-agency pages distinguishes source authority and free access from permission to redistribute or embed the dataset.

### Evidence reviewed

- SIX identifies itself as the official ISO 4217 Maintenance Agency and states that current and historical currency-code lists are made available online free of charge. Its page links List One XML/XLS. This establishes authoritative origin and download availability, but the reviewed page does not itself grant an explicit licence for copying the structured list into a public commercial application. Source: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- ISO's current End Customer Licence Agreement says the licence grant is limited to the selected licence type. Its codes clause says codes and collections may not be posted, published, resold, distributed, or otherwise made available on the Internet or a publicly available platform except as authorized. Its digital-integration clause identifies embedding, encoding, structuring, transformation, or operationalization in software, databases, data models, rules engines and digital platforms as acts requiring additional licence rights. Source: https://www.iso.org/terms-conditions-licence-agreement.html
- ISO's public ISO 4217 information page separately states that ISO allows free-of-charge use of country, currency and language codes. That general statement must not be read in isolation from the current End Customer Licence Agreement, whose selected licence type and additional rights govern publication and digital integration. Source: https://www.iso.org/iso-4217-currency-codes.html
- The third-party DataHub currency-codes dataset explicitly says its PDDL applies to its own selection/formatting and not to the underlying ISO 4217 lists, whose reuse terms it describes as unclear. This is corroborating secondary evidence only, not a legal authority or a licence grant. Source: https://datahub.io/core/currency-codes

### Project conclusion

1. SIX remains the preferred authoritative technical source for ISO 4217 maintenance data; this conclusion is separate from permission to use or redistribute the data.
2. No current evidence reviewed here establishes that SWENETR may bundle the full List One dataset, publish a derived full currency registry, or expose that collection through a public API/application under the existing free-download access alone.
3. Do not copy, vendor, seed, transform into a distributable derivative, or publish the SIX/ISO list in the repository or product until written confirmation or a suitable licence explicitly covers SWENETR's intended commercial software/database integration and third-party platform exposure.
4. A third-party mirror or package generated from SIX/ISO data does not solve the underlying rights question unless its licence clearly covers the source data and the intended use; a repository-level permissive licence on the wrapper/format is not proof that source-data rights are cleared.
5. The next permissible action is a rights clarification request to SIX/ISO (or an authorized distributor) describing the exact intended use: internal processing, storage of code/digit metadata, inclusion in a commercial application, customer-facing display, public API exposure, redistribution of a derived collection, update automation, and attribution requirements. Obtain written confirmation and retain it with the source-release evidence.
6. Until that evidence and owner/legal approval exist, keep the registry design and diagnostic tools documentation-only, keep the supported transaction currency at EGP, and do not import or activate any foreign-currency precision entry.

### Decision state

**Source authority:** confirmed for SIX as ISO 4217 Maintenance Agency.  
**Free access to current lists:** confirmed on SIX's page.  
**Commercial software/database integration and public redistribution rights:** unresolved; current ISO licence text indicates additional rights may be required.  
**SWENETR licence clearance / registry seed / activation:** not approved.

This assessment is a conservative engineering/legal-risk boundary, not legal advice and not a definitive determination that every use of individual currency codes is prohibited. The exact licence scope must be confirmed with the rights holder or qualified counsel before implementation.


## Alternative precision-data source assessment — 2026-11-07

### Candidate comparison

| Candidate | Authority / licence evidence | Appropriate use | Decision |
|---|---|---|---|
| SIX-maintained ISO 4217 List One | Authoritative maintenance source; free download is confirmed, but software/database embedding and redistribution rights remain unresolved under the current ISO licence language | Canonical ISO code/status/minor-unit source after rights clearance | Preferred technical source; blocked pending written reuse clearance |
| Unicode CLDR | Unicode publishes CLDR under Unicode License v3; CLDR explicitly serves locale formatting and its fraction-digit metadata may differ from ISO accounting minor units | Currency names, symbols, locale display formatting; non-authoritative presentation metadata | Permitted candidate for presentation only; never substitute for accounting precision |
| Owner-curated minimal allowlist | No third-party bulk dataset required if entries are independently reviewed and recorded with evidence; requires disciplined source citations and legal review for each entry | Small initial supported-currency set | Safest interim architecture, but keep EGP-only until any additional entry has its own evidence and explicit owner activation |
| Runtime Intl/ICU | Runtime-dependent version and data; not a pinned, independently auditable release | Formatting only | Rejected as financial precision authority |

CLDR source: https://cldr.unicode.org/ and Unicode data licence: https://www.unicode.org/license.txt. SIX source and ISO licence evidence are recorded above. ISO 4217 itself includes funds and precious metals, so a syntactically valid code must never imply transaction eligibility.

### Recommended implementation strategy

1. Keep EGP as the only active transaction currency; preserve the current two-digit EGP contract and all existing order/commission guards.
2. Do not import the full SIX list while commercial integration rights are unresolved.
3. If the owner later needs a second transaction currency before a SIX licence is secured, prepare a narrowly scoped, manually reviewed entry with independently documented authoritative evidence, legal clearance, effective date, minor digits, and explicit owner activation. Do not infer entries from CLDR or runtime Intl.
4. Keep display metadata (localized names/symbols) in a separate presentation layer, where CLDR may be used under its own licence and attribution/notice requirements.
5. Require each registry release to retain its source URI, source publication/version, exact retrieved artifact hash where legally retained, parser version, licence evidence, reviewer, and approval. If the source cannot legally be retained, store a rights-cleared reference/evidence record rather than a prohibited copy.
6. No registry migration or seed is justified until the source-rights path, exact transaction-currency scope, and owner activation contract are approved.

**Recommendation:** use SIX as the preferred long-term ISO authority only after rights clearance; use CLDR strictly for display metadata; retain an EGP-only allowlist now. No alternative reviewed provides a defensible basis to silently enable all foreign currencies.


## Current-state supersession — 2026-11-07

This section supersedes older inventory notes in this plan that say the TAHAWY writer calls `getCurrencyMinorDigits` or that the reporting conversion writer remains an available path.

- The helper was renamed `getRuntimeCurrencyFractionDigits`; it is diagnostic runtime formatting metadata only. It is not imported by the current commerce API and cannot authorize transaction precision.
- TAHAWY aggregation is explicitly EGP-only, with exactly two digits after a server-side EGP check. Migration 0159 blocks FX evidence on new claims, and migration 0160 independently enforces EGP plus two digits at SQL insert level. Both guards are limited to new claims; historical foreign-currency rows remain unchanged and exact compensating reversals remain possible.
- Reporting/comparison FX writers are fail-closed for new writes; no new FX may enter financial or TAHAWY ledgers.
- Foreign-currency product-price equivalents remain a separate unimplemented display-only capability. Source rights, provider approval, freshness rules, and display-currency preference are unresolved.
- No precision registry table, release, activation, seed, or foreign-currency commerce path exists.

Keep the earlier call-site and retry-ordering details as historical evidence only. They do not describe current authorization or runtime reachability.


## 2026-11-07 — Current implementation boundary and supersession clarification

This entry is the controlling current-state summary for implementation planning and supersedes older action lists and inventory statements in this plan wherever they imply that reporting/comparison FX writes remain available, that runtime `Intl` digits are a production resolver, or that TAHAWY may use FX evidence on new claims.

- The fulfilled-order reporting conversion service rejects immediately without database access.
- The application currency-conversion writer rejects both `reporting` and `comparison` before database access; migration 0158 rejects direct SQL inserts for both purposes. Existing conversion rows are historical/read-only.
- Migration 0159 rejects FX evidence on new TAHAWY aggregation claims. Historical FX-bearing claims remain untouched and exact reversals remain permitted.
- `recordMyTahawyAggregationChoice` is EGP-only and records the current two-digit EGP source policy after its currency check. This is not a general registry.
- The runtime helper is named `getRuntimeCurrencyFractionDigits`; it is presentation/diagnostic metadata only, not an ISO/accounting authority. Do not use it to validate product/order currency precision, commission arithmetic, child ledgers, or historical records.
- No precision release registry, source import, activation record, foreign-currency commerce, product-display quote model, quote provider, or customer display-currency preference is implemented or approved.
- Future FX remains limited to indicative customer-facing product-price display. It must be isolated from all financial conversion and ledger tables. No financial reports or commissions are converted; report totals remain partitioned by transaction currency.

The older detailed sections remain as historical audit evidence. Their proposed reporting test cases, source/target restrictions, and writer inventories must not be read as current authorization. Current gates are: legal/source reuse clearance; immutable precision release design; owner-approved currency activation; isolated display quote architecture; then independent tests. Until all gates close, preserve EGP-only transaction writes and original merchant-price display behavior.

**Evidence:** migrations 0158/0159, application writer guards, EGP-only aggregation writer, current source inspection, and CI-verified commits recorded in the P0-A reconciliation document. This section is a documentation clarification only; no schema or runtime behavior changed.


## Current source implementation and owner action boundary — 2026-12-03

1. **Source and release:** `product.functions.ts` fetches the SIX List One XML endpoint directly, validates `ISO_4217 Pblshd` and the currency table, hashes the exact response, and binds each version to `SIX-LIST-ONE-<publication-date>`, source URI, source hash and evidence reference.
2. **Eligible row rules:** the parser requires a valid three-letter code, numeric code, currency name and country; skips fund entries and a fixed set of non-transaction/special codes; accepts numeric minor-unit digits 0–4; skips N.A./missing precision; deduplicates exact definitions and rejects conflicting definitions or suspiciously incomplete source lists.
3. **Owner authorization:** only the configured owner can submit the bulk import, and the request must include an approval reason and exact confirmation phrase `اعتماد جميع عملات ISO 4217`. This is an explicit owner action; do not call the endpoint or assume consent from the presence of the UI control.
4. **Persistence:** imported definitions are stored as immutable approved versions, with source-bound activated/superseded/withdrawn events and the current active pointer. The write batch is followed by read-back checks for every imported definition and the total active count. Product definitions are rebound only where currency and precision match.
5. **Commerce consumption:** product creation and explicit merchant re-pricing read only an active approved currency definition, calculate integer minor amounts using its persisted precision, and snapshot definition ID/precision. Public product listing filters out products whose currency definition is not active/current.
6. **Status evidence:** `getOwnerCurrencyDefinitionStatus` returns approved, pending, withdrawn and stale-product counts to the configured owner. The current source review has not queried a connected live database or invoked the importer. Therefore the active count, whether the owner has executed the approval, and actual environment availability remain **unverified**.
7. **Scope limit:** “all ISO currencies” in the control means all eligible ordinary transaction-currency entries accepted by this parser—not funds, precious metals, test/no-currency codes, N.A. entries, or every XML record indiscriminately. Existing transaction records remain bound to their historical precision evidence; no retroactive precision rewrite is permitted.
8. **Financial isolation:** this currency registry is not an FX provider and is not authority for FX settlement, financial reporting conversion, TAHAWY conversion, SWENETR issuance, reserve movement, collection, payout or settlement. Customer-facing price display remains a separate, indicative CBE USD↔EGP feature.

The old recommended implementation sequence and EGP-only inventory notes remain useful as dated design history. They must not be copied into current source comments or treated as an instruction to remove the implemented registry path. Conversely, source presence does not prove live activation, runtime D1 acceptance or production readiness.
