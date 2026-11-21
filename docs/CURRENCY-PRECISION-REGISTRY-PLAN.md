# Currency Precision Registry — Draft Implementation Plan

**Status:** Owner-authorized source artifact; offline validator, regression tests and pure resolver are implemented. Registry storage, import, activation writer and production wiring remain unimplemented, unseeded and inactive. Exact-head CI status must be checked against the current commit; historical success is not evidence for later commits.  
**Branch:** `docs/execution-control-index-20261120` (PR #77 Draft)  
**Updated:** 2026-11-21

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
3. **SIX Group / ISO 4217 List One:** owner-approved external evidence authority (approved 2026-11-04) for currency codes and minor-unit metadata. SIX is evidence only; SWENETR's immutable, versioned internal registry remains the operational source of truth. The raw artifact is now owner-authorized for repository inclusion and commercial use within SWENETR, with the owner's responsibility statement recorded alongside the exact source bytes. Each release must still be parsed, classified, versioned, reviewed, and separately approved before operational activation.

**Source selection and repository artifact inclusion are approved; no internal registry release or activation is approved.** The exact owner-authorized source snapshot is committed under `data/reference/iso-4217/`. Continue with parser validation, classification, immutable release design, migration impact review, and owner review before any production seed or activation.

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
2. Record the owner's source-artifact inclusion/use authorization (completed 2026-11-21); finalize effective-date semantics, accounting-versus-cash rounding boundaries, and current-vs-historical currency policy before release design.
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

## 8. Remaining decisions and evidence gates

- External evidence authority is selected: SIX Group / ISO 4217 Maintenance Agency Secretariat. This does not authorize treating SIX as runtime authority; the operational source remains an immutable SWENETR registry release.
- The owner-authorized List One artifact is committed byte-for-byte at `data/reference/iso-4217/list-one.xml`; its source URL, embedded publication date, byte length, SHA-256, Git blob identity and owner responsibility statement are recorded in the adjacent README. The owner authorization supersedes the earlier no-vendoring disposition; it is not an independent legal opinion or a SIX-issued licence.
- Complete parser/importer tests and normalized row classification, then prepare an immutable initial-release proposal and EGP row evidence for separate owner review. Existing EGP/2/egp-v1 remains unchanged; do not create egp-v2 or alter existing product/order snapshots by implication.
- The immutable release schema and activation-event proposal is now detailed in `docs/CURRENCY-REGISTRY-IMMUTABLE-RELEASE-SCHEMA-DESIGN-20261121.md`; it is a design artifact only and does not authorize a migration or runtime resolver.
- The 155-migration source inventory and principal runtime writer audit are now recorded in CURRENCY-PRECISION-WRITER-INVENTORY.md. Remaining coverage includes every currency-bearing read model, export/UI formatter, fixture, and less-central writer, plus structured FK/trigger dependency analysis.
- Replace runtime ICU/Intl as precision authority only after the registry contract and complete writer/reader impact review. Runtime metadata may remain diagnostic only; it must never infer legacy historical precision.
- Legacy rows without verifiable provenance remain readable as legacy_unknown; precision-dependent FX/TAHAWY/settlement paths must fail closed until authoritative evidence or audited correction exists.
- No registry migration, seed, backfill, currency activation, FX settlement, TAHAWY claim, payout, or money movement is authorized by this plan update. The artifact validator is offline/read-only and now runs in the CircleCI verify job.


## SIX XML access checkpoint — 2026-11-05

A byte-preserving download attempt from the execution environment failed. A separate official-origin content-extraction request did successfully return the XML documents as decoded text, which is useful for a structural reconnaissance pass but is **not** the original artifact and must not be treated as byte-level evidence.

| Official source | Extracted XML observations | Evidence limitation |
|---|---|---|
| [SIX List One XML](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml) | XML declaration present; root `iso_4217` closed; `ccytbl` / `ccyntry` structure; 280 `ccyntry` opening tags in extracted text; EGP appears as Egyptian Pound, numeric code 818, `ccymnrunts=2`. | Extracted text length was 40,065 characters. This is not a verified byte length. No original-byte SHA-256, response headers, or publication timestamp was captured. |
| [SIX List Three XML](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-three.xml) | XML declaration present; root `iso_4217` closed; `hstrcccytbl` / `hstrcccyntry` structure; 169 `hstrcccyntry` opening tags in extracted text; records include withdrawal-date fields. | Extracted text length was 26,192 characters. This is not a verified byte length. No original-byte SHA-256, response headers, or publication timestamp was captured. |

The counts above are counts of row-opening tags in the returned text extraction, not a signed or independently validated SIX row count. The extraction endpoint did not provide a raw-byte artifact handle. Therefore this checkpoint closes only the **official URL reachability and preliminary structure reconnaissance** subtask; it does not close artifact acquisition, checksum, byte-length, full XML parser validation, licensing/reuse review, EGP release proposal, or owner activation review.

**Next required artifact step:** obtain both files through a byte-preserving download path (for example, direct browser download to a user-accessible file, then upload the original files without opening/resaving them). Compute SHA-256 and byte length locally from those exact bytes, parse the original XML with a real XML parser, record retrieval timestamp and available HTTP metadata, and compare parsed row counts against the extracted-text reconnaissance. Do not seed, vendor, activate, or change EGP/2/egp-v1 based on this text extraction.


## Uploaded List One XML — local integrity and structural validation checkpoint (2026-11-05)

A candidate file named `list-one(1).xml` was found in the user's Library (47,491 bytes; Library upload timestamp 2026-11-05T03:05:14Z) and materialized without text conversion to `/mnt/data/files/list-one(1).xml`. The SHA-256 below is computed over those exact materialized bytes:

- Byte length: `47491`
- SHA-256: `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`
- XML declaration: UTF-8, standalone=yes; CRLF line endings observed in the byte prefix.
- Root: `ISO_4217`; published-date attribute: `2026-09-17`.
- XML parser: Python standard-library `xml.etree.ElementTree`; parse completed without error.
- Parsed `CcyNtry` rows: `280`.
- EGP row: `EGYPT / Egyptian Pound / EGP / 818 / 2`.
- Minor-unit distribution: 224 rows with 2 digits, 31 with 0, 7 with 3, 2 with 4, 13 with `N.A.`, and 3 rows without currency code / numeric code / minor-unit value.
- `IsFund="true"` rows: 10. Rows without a code: 3. Precious-metal codes XAU/XPD/XPT/XAG are present with `N.A.` precision. Additional special-purpose entries (including XTS and XXX) and funds must remain excluded from ordinary commerce-currency activation.
- Repeated currency codes across countries/territories are expected in this country-to-currency list; they are not treated as duplicate currency-definition conflicts without a separate normalization/classification pass.

**Evidence limitation:** this checkpoint proves the byte length, SHA-256, XML well-formedness, parsed row count, and EGP row of the exact user-provided Library file. It does **not** independently prove that these bytes are identical to the official SIX download, because the byte-preserving official-origin download attempt failed and no authenticated response headers/ETag or source-side checksum was captured. Therefore this file is a checksum-identified candidate artifact, not yet a fully authenticated SIX raw-source artifact. Do not close the official-byte acquisition gate, create a registry release, seed currency rows, assign a new release ID, or activate EGP/2 based on this checkpoint alone.

**Next evidence gate:** obtain an independently byte-preserved copy from the official SIX List One endpoint or a trusted user download directly from that endpoint, then compare its SHA-256 and byte length with this candidate. If they match, retain the acquisition metadata and proceed to licensing/reuse review and the separate internal release proposal. If they differ, preserve both hashes and investigate the source version; do not overwrite the candidate.


## Official SIX List One semantic-row comparison — 2026-11-05

A second, stronger comparison was completed against the official SIX List One XML endpoint linked from the SIX Financial Data Standards page. SIX identifies itself on that page as the official Maintenance Agency for ISO 4217 currency codes.

- Official XML URL: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
- Official page: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- Retrieved response metadata from the content-extraction route: Last-Modified `Thu, 05 Nov 2026 18:45:51 GMT`; ETag `"b983-65f8be7a8473c-gzip"`.
- The uploaded `list-one(1).xml` was read from its original Library bytes (47,491 bytes; SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`) and parsed with Python ElementTree.
- The official-origin XML text was independently parsed from the returned XML content. A field-by-field ordered comparison of all 280 records — country/entity name, currency name, alphabetic code, numeric code, and minor-unit value — found **280/280 exact normalized row matches, in the same order, with zero mismatches**.
- EGP matches as `EGYPT / Egyptian Pound / EGP / 818 / 2` in both documents.
- The candidate file's root is `ISO_4217` with `Pblshd="2026-09-17"`; the official endpoint currently returns lower-case `iso_4217` XML without that attribute. The raw byte sequences are therefore not claimed to be identical, and no official raw-byte SHA-256 or official response byte length was obtained. The official endpoint's decoded-text route is sufficient for this normalized row comparison but is not a byte-preserving acquisition.

**Disposition:** the uploaded candidate's complete normalized currency row set now has exact content-level corroboration against the official SIX List One endpoint. This closes the full-row semantic comparison gap for the current endpoint snapshot, but it does **not** close raw-byte acquisition, original-file authenticity, licensing/reuse review, classification/exclusion review, the internal SWENETR registry release proposal, or owner activation approval. Preserve the candidate hash and published-date metadata; do not rewrite the file, seed a registry, create a release, or activate any currency from this comparison alone.


## SIX website terms and commercial reuse review gate — 2026-11-05

The official SIX Terms of Use page was inspected at https://developer.six-group.com/en/services/legal/terms-of-use.html (section “Intellectual property rights”). The published terms state that the entire SIX website content is protected by copyright and that presentations, brochures, flyers, graphics, texts, designs, and charts may not be reproduced or reused, or used for commercial purposes. The same terms describe the site information as provided exclusively for personal and informational use.

The ISO 4217 XML download is linked from the SIX data-standards page and is a data-code artifact, but the inspected Terms of Use do not expressly carve out List One XML or grant a separate commercial redistribution/database-storage licence for it. The exact legal scope of the website-content clause as applied to the downloaded currency-code dataset is therefore unresolved; the page's statement that lists are available free of charge does not itself establish a commercial reuse licence.

**Required gate:** before SWENETR vendors, redistributes, republishes, or uses the SIX-derived row set as a commercial in-product registry, obtain a written licence/permission or a documented legal opinion confirming the permitted use, attribution, update, storage, and redistribution scope. Until then, keep the SIX file as internal audit evidence only; do not commit the full dataset as a vendored runtime registry, seed it into production, or activate a registry release. If commercial reuse is not permitted, evaluate an independently licensed data source or a legally reviewed minimal factual-code implementation without copying protected presentation material.

This is a legal evidence flag, not a conclusion that reuse is definitively prohibited. No legal advice or permission has been obtained, and no data was seeded, published, or activated.


## List One row-to-definition normalization audit — 2026-11-05

A separate classification pass was run over the exact uploaded candidate XML bytes (SHA-256 remains `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`). This is an input-normalization audit, not a release approval.

- 280 country/entity rows contain 277 rows with an alphabetic currency/fund code and 3 rows with no code.
- Those 277 coded rows reduce to 178 unique alphabetic codes; 99 rows are additional country/entity mappings for codes already present.
- Grouping by alphabetic code found **zero metadata conflicts** across currency name, numeric code, minor-unit value, and the `IsFund` flag. This confirms that country/entity rows must be normalized into one release-scoped definition per code, with the many-to-one country/entity mapping retained separately as provenance/coverage evidence.
- Unique-code minor-unit distribution: 139 codes with 2 digits, 17 with 0, 7 with 3, 2 with 4, and 13 with `N.A.`.
- Ten codes are explicitly marked `IsFund="true"`; the 13 `N.A.` entries include fund/special-purpose/commodity-style units (including XDR, XUA, XSU, XBA–XBD, XTS, XXX, XAU, XPD, XPT, XAG). Three country/entity rows have no code at all.
- This leaves 155 coded, non-fund, numeric-minor-unit entries as a *candidate review set only*. That count is not an eligibility decision: business-currency classification, legal use, special monetary/accounting units, and SWENETR's supported-currency policy still require review before any definition can be marked eligible.

**Disposition:** parsed and grouped locally from the uploaded candidate file. No row was imported into application code or a database; no migration, registry seed/release, activation, product/order, or financial behavior changed. The prior raw-byte and commercial-reuse gates remain in force.


## 2026-11-09 — Proposed canonical release identity and lifecycle (design recommendation; not approved for activation)

The release identity must distinguish the immutable source dataset/import decision from an individual currency row and from the time at which SWENETR authorizes operational use. Do not overload one version string or timestamp for all three meanings.

### Recommended relational identity

1. `currency_definition_releases`: one immutable internal release record per reviewed import. Use a generated, stable `release_id` as the primary key (the canonical value later referenced by financial roots). Retain source authority, source artifact URL, source publication identifier/date, retrieval timestamp, exact byte length and SHA-256 when byte-preserving acquisition is available, parser/importer version, normalized content digest, legal-review reference, and owner-review evidence. A human-readable release label is metadata, not the key.
2. `currency_definitions`: one normalized row per `(release_id, currency_code)`, with numeric code, minor-unit exponent (nullable for source `N.A.`), classification, source row references, and any source-supported effective dates. Enforce uniqueness on `(release_id, currency_code)`. Do not use country/entity rows as separate currency definitions: List One repeats codes across entities, so retain those source rows as separate provenance/mapping records if needed.
3. `currency_definition_release_events`: append-only lifecycle evidence for proposal, review, owner approval, activation, suspension and supersession. Each event records actor/process, timestamp, action, reason and referenced evidence. Do not mutate an immutable release row's `status` or `active` flag to represent lifecycle changes.
4. The active release for a given operational purpose is derived from the latest valid owner-authorized activation event under explicit scope rules. Activation must be server-enforced and must not be inferred from a release's existence, publication date or import completion.

### Why a surrogate release ID is preferable

The artifact SHA-256 identifies exact bytes; it is not by itself the business identity of a reviewed SWENETR release. A single artifact may be re-parsed by a corrected importer, or reviewed under a different legal/policy decision, without changing the bytes. Conversely, a source may republish changed bytes under the same publication date. A stable internal `release_id` can point to the exact artifact hash and the exact parser/review decision while allowing those cases to be distinguished. Enforce uniqueness for exact acquisition identity (at minimum source authority + source URL/publication identity + artifact hash + parser/importer version) and make any re-review/re-import decision explicit rather than overwriting a prior release.

### Effective-time separation

- `source_published_at` is the date/time asserted by the source artifact; retain its original granularity and timezone semantics.
- `currency_valid_from` / `currency_valid_to` may be populated only when an authoritative source explicitly supports those per-definition effective boundaries. Do not infer an exponent's historical effective date from a List One publication date or from a withdrawal date in List Three.
- `activated_at` is the SWENETR owner-authorized operational activation instant. It is not a claim about when the currency definition became historically valid.
- For product price edits, the existing prospective-only rule remains: new product price/definition snapshot affects new orders only; existing orders and descendants remain bound to their captured release.

### Canonical field vocabulary

Use `currency_definition_release_id` for the immutable release FK and `currency_minor_digits` for the exponent snapshot across products, orders, allocations, and monetary descendants. For FX/gold pairs use explicit `source_currency_definition_release_id` and `target_currency_definition_release_id`. For TAHAWY source facts use `source_currency_definition_release_id`. Older draft references to `currency_definition_version` should be treated as conceptual shorthand and normalized before any migration is authored; do not introduce both names as parallel persisted columns.

### Explicitly not authorized

This is a proposed schema/lifecycle recommendation only. It does not create or activate a release, settle the unresolved SIX commercial-use question, validate the candidate XML as byte-identical to the official download, alter `EGP / 2 / egp-v1`, or authorize schema/code changes. The current EGP-only product path remains unchanged until all acquisition, licensing, review and owner-activation gates pass.


### Release supersession versus existing product listing eligibility — owner-approved policy

A dataset-level `release_id` introduces a lifecycle question that must be answered before implementation: when a newer registry release is activated, what happens to a product listing that still references an older, previously approved release?

The following are distinct permissions and must not be collapsed into one mutable `active` flag:

- **New definition selection:** may a newly created or prospectively edited product select this release?
- **Existing listing order creation:** may a product already pinned to an older approved release continue accepting new orders under that exact tuple?
- **Historical interpretation:** may old orders and descendants continue to be read/audited under their original release? This must remain yes; supersession never rewrites history.
- **Precision-dependent downstream operations:** may claims, reporting conversions or compensations continue to reference a superseded-but-known release, subject to their own policy and source validity?

A release activation event should therefore carry explicit scope/purpose and should not automatically invalidate prior releases. The final policy must decide whether existing product listings remain orderable under their pinned release until the merchant edits/revalidates them, or whether a reviewed owner-controlled migration of the current listing tuple is required before further orders. In either case, the order must copy the product's current verified tuple atomically and existing orders remain untouched.

**Status: CLOSED by owner approval on 2026-11-09.** The canonical approved rules are recorded below. Do not implement a single global current-release pointer as the sole eligibility test.


## 2026-11-09 — source reuse and license cross-check (official ISO + open-data mirrors)

### Findings

1. **ISO's current public currency-code page expressly says free-of-charge use is allowed for ISO 4217 currency codes.** It also links to SIX as the Maintenance Agency and separately says ISO publications/materials are copyrighted. This supports use of the factual code identifiers, but it does not by itself resolve every right concerning copying/repackaging the complete SIX XML/structured list, nor does it grant a right to reproduce the ISO standard document. Official page: https://www.iso.org/iso-4217-currency-codes.html
2. **SIX terms remain narrower/ambiguous for a bundled dataset.** SIX's terms state website information is for personal/informational use and that website content is protected; they also disclaim guarantees for downloaded data codes. The terms do not expressly state a dataset-specific commercial redistribution grant for List One/List Three. Do not infer one: https://developer.six-group.com/en/services/legal/terms-of-use.html
3. **DataHub's `datasets/currency-codes` is not a clean legal substitute.** DataHub labels its own transformation/selection as PDDL, but expressly says that PDDL does not cover the underlying ISO 4217 lists and that their reuse terms are unclear. Its published CSV is stale (last updated 2026-02-09), so it is unsuitable as the live operational source regardless: https://datahub.io/core/currency-codes
4. **The `freeall/currency-codes` npm package is MIT-licensed as software, but its update script downloads the SIX XML directly.** The repository/package MIT license does not independently grant rights in the underlying SIX dataset. Its sample package data also shows publish date 2024-06-25, so it is not a current registry snapshot: https://github.com/freeall/currency-codes
5. **CLDR data files have a clearer software/data license route.** Unicode says data files under its data directories are generally licensed under Unicode License v3 (SPDX `Unicode-3.0`), subject to file-specific exceptions and preservation of notices. CLDR releases are immutable once published. However, CLDR currency `digits` are based on ISO minor units but may deviate for customary formatting; therefore CLDR is acceptable for locale formatting/cash-rounding metadata and independent diagnostics, not as the ledger's sole accounting-precision authority. Sources: https://www.unicode.org/copyright.html ; https://www.unicode.org/policies/licensing_policy.html ; https://cldr.unicode.org/index/downloads ; https://www.unicode.org/reports/tr35/dev/tr35-numbers.html

### Updated recommendation

Keep SIX/ISO 4217 as the owner-selected factual authority for the currency code and ISO minor-unit fact. Use ISO's explicit free-of-charge code-use statement as evidence for factual code usage, but do not ship a wholesale SIX XML mirror or derived full table until the precise data-reuse position is reviewed. A safer interim implementation candidate is a **small, explicitly reviewed supported-currency allowlist** containing only the factual code + numeric code + ISO minor unit needed for enabled transaction currencies, with source citation, release metadata, internal review, and no SIX branding or copied presentation. This is still subject to a written legal review of the exact intended dataset use and must not be activated automatically.

CLDR may be pinned separately for localized display names/symbols and cash display rules under Unicode License v3, with the license/notice retained. Do not let CLDR `digits`, `cashDigits`, `rounding`, or `cashRounding` silently change the ledger exponent or historical order snapshot. Cash rounding is a separate payment/settlement policy and is not currently approved by this source review.

**Disposition:** source research refined; no legal opinion/permission received, no new source artifact imported, no registry release created, and no data/code/migration/financial state changed. Existing EGP/2/egp-v1 and EGP-only product creation remain untouched.


### Additional precision roots: gold-reference quotes

The currency registry release must also be referenced by `gold_reference_price_snapshots`: those rows persist a currency and `minor_digits`, and `gold_reference_conversions` links source/target quote snapshots. Both legs must retain the exact source-time currency-definition release; quote effective time, gold purity, quote scale and currency exponent are separate dimensions. Same-currency identity and millisecond timestamp protections remain intact. No production gold FX caller was found in the reviewed modules; no gold settlement is authorized.


## Owner decision proposal — superseded currency release and existing listings (2026-11-09)

**Historical proposal — superseded by the owner-approved policy immediately below.**

Recommended behavior separates four scopes:

1. **New product creation / prospective product edit:** only the currently activated release for the product-transaction purpose may be selected. A product edit changes the tuple for future orders only.
2. **Already verified listing pinned to a prior release:** it may continue accepting new orders using its exact pinned release while that release remains valid for existing-listing transactions. Activating a newer release must not silently invalidate the listing or rewrite it. A separate owner-controlled suspension event may block new orders against that old release if a source correction, legal restriction or risk event requires it.
3. **Legacy listing with unknown release provenance:** it remains readable, but cannot create a new precision-dependent order until an authorized prospective edit/revalidation binds it to a reviewed release. Do not infer an EGP release from the code alone.
4. **Historical orders and descendants:** always retain their original tuple for display, audit, compensation and exact replay, even after the release is superseded or suspended for new orders.

This recommendation avoids a global `active_release_id` check that would accidentally invalidate existing listings and is consistent with the prospective-only price/currency rule. It does not approve additional transaction currencies, automatic revalidation, backfill, or registry activation.

**This confirmation gate is closed by the owner approval below.**


## OWNER-APPROVED POLICY — superseded currency releases and existing listings (2026-11-09)

**Status: APPROVED by project owner on 2026-11-09.**

1. An existing verified product listing remains eligible to accept new orders using its exact pinned currency-definition release after a newer release is published or activated.
2. A newer release does not silently rewrite the listing tuple and does not invalidate the listing. It applies to new product creation and authorized prospective product edits.
3. An existing listing may be blocked from creating new orders against its pinned release only through an explicit owner-controlled suspension decision, with immutable actor/reason/effective-time evidence and a fail-closed order-creation guard. No automatic suspension is implied merely by release supersession.
4. A legacy listing whose currency precision/release provenance is unknown remains readable, but cannot create a new precision-dependent order until authorized prospective revalidation binds a verified tuple.
5. Existing orders and every historical descendant retain their exact original currency code, minor digits and definition release identity for display, accounting, replay and audit. Later release changes or listing edits never rewrite them.

This approval settles only the superseded-release eligibility policy. It does not approve automatic source ingestion, a full SIX XML mirror, enabling additional currencies, historical backfill, product-edit endpoint implementation, financial writers, payouts, or deployment.


### Release suspension is a separate lifecycle from supersession

The approved policy requires an explicit owner-controlled suspension record scoped to a specific currency-definition release and transaction purpose. Supersession by a newer release does not block an existing listing. The suspension record must be append-only and preserve authenticated actor/capability version, reason/evidence, effective timestamp, correlation/idempotency and review trail. Listing `active`/`paused` status remains separate. Order eligibility checks the pinned release plus any effective suspension on the first-primary session; no client-provided actor or release status is trusted.


## Supplied ISO 4217 List One candidate artifact — byte-level inspection (2026-11-09)

The project Library contains the user-supplied file `list-one(1).xml` (Library file ID `libfile_4605940866ac81919174bcac5ac7982f`, version 1; uploaded 2026-11-05; 47,491 bytes). It was materialized read-only for inspection; no changes were made to the Library file.

- XML root: `ISO_4217`; publication attribute `Pblshd="2026-09-17"`.
- SHA-256 of exact bytes: `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`.
- Parsed 280 `CcyNtry` entries: 277 with currency code, 3 without a code; 264 entries have numeric `CcyMnrUnts`, while 16 entries have `N.A.` or missing minor-unit value.
- 10 entries carry `CcyNm IsFund="true"`.
- 178 distinct currency codes occur; repeated country/territory rows for a code were consistent in `(CcyNbr, CcyMnrUnts, IsFund)` within this file (no conflicting definition found).
- Spot checks: EGP = numeric code 818, minor units 2; USD = 840/2; JPY = 392/0; KWD = 414/3; OMR = 512/3; EUR = 978/2. XAU/XTS/XXX have `N.A.` minor units and are not ordinary enabled currencies by this evidence.

**Critical provenance limitation:** this is a user-supplied XML snapshot whose internal publication date and bytes were verified, but the file itself does not prove its download URL, acquisition timestamp from SIX, authenticity/signature, or the rights to reproduce/repackage the dataset. The XML header has no checksum/signature. The hash above is an integrity identifier for this exact uploaded file only, not proof of source authenticity or licensing. The 2026-09-17 publication date also does not prove it is the latest list on 2026-11-09.

**Disposition:** usable as a candidate validation/reference artifact for schema and parser tests, not yet approved as an operational registry release. Do not import the full table, create a release ID, enable additional currencies, backfill EGP provenance, or republish the XML until its source URL/acquisition record and data-reuse permission are established. A small factual allowlist still needs explicit legal/use review and owner-approved scope.


### Byte-for-byte corroboration against an independent SIX snapshot mirror — 2026-11-09

The supplied XML was cross-checked against `unitsml/iso4217` repository file `raw/list-one.xml` on `main`. GitHub returned blob SHA-1 `1b8df1bec436592b955286d4e39c72518be9e444`; computing the Git blob object hash from the exact 47,491-byte Library file produced the same SHA-1. Therefore the uploaded file is byte-for-byte identical to that mirror snapshot. The mirror's `scripts/fetch.sh` explicitly fetches `lists/list-one.xml` from SIX's official download host `https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml` (the `iso-currrency` spelling is SIX's published URL path). SIX's own Financial Data Standards page identifies SIX as the official ISO 4217 Maintenance Agency and links List One XML; it says the lists are available online free of charge. Sources: https://github.com/unitsml/iso4217/blob/main/raw/list-one.xml ; https://github.com/unitsml/iso4217/blob/main/scripts/fetch.sh ; https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html

**What this establishes:** exact identity with the snapshot held by an independent public mirror that documents fetching from SIX, and a reproducible official download URL. **What it does not establish:** a SIX digital signature, direct successful retrieval of the XML from SIX during this session, that the 2026-09-17 snapshot is the latest as of 2026-11-09, or permission to mirror/repackage/re-publish the full dataset commercially. The official page's free-of-charge availability is not by itself a dataset redistribution licence. ISO's separate free-use statement for currency codes supports factual code use, but full dataset rights remain a legal-review item.

**Disposition:** source chain is now corroborated strongly enough to use this exact pinned artifact for internal parser/schema test fixtures and to draft a narrowly scoped EGP factual record for review. It is still not an activated production release. Do not import the full dataset, enable additional currencies, create a production release, or publish the XML until legal/use review and owner release-approval controls are complete.


## Proposed immutable release governance event model — design only (2026-11-09)

This is the implementation shape for the approved listing-pinned policy; it is not a migration or an owner approval to activate currencies.

### Immutable records

- `currency_definition_releases`: immutable release identity, source artifact SHA-256, source URI, publisher, publication/effective dates, capture timestamp, parser/schema version, source-use/legal-review reference, and creation evidence. Release metadata cannot be updated or deleted.
- `currency_definitions`: immutable child rows keyed by `(release_id, currency_code)` with numeric code stored as a three-character string, ISO minor-unit exponent as a bounded integer only when numeric in the source, source-row identity, and source flags/classification. Do not coerce `N.A.` to zero. Exclude fund/metal/test/no-currency rows from ordinary transaction eligibility unless separately classified and approved.
- `currency_release_governance_events`: append-only events scoped to a release and purpose, e.g. `release_approved`, `release_activated`, `release_suspended`, `release_reinstated`, `release_superseded`. Each event stores authenticated server-derived actor ID/effective role, capability and policy version, reason code, evidence reference, correlation/idempotency key, effective timestamp and immutable payload digest. A new event records a change; never update/delete an old event.
- `currency_release_active_pointers`: either a derived view or a single-row-per-purpose pointer updated atomically only by an owner-authorized activation workflow. Do not make a product's order eligibility depend on this pointer after product creation.

### State and guard semantics

- **New product / prospective edit:** require the currently activated release for the requested transaction purpose, an approved currency-definition row with numeric ISO minor units, and no release suspension. Client input may select a currency code but cannot supply exponent, release ID, approval state or actor identity as trusted facts.
- **Existing listing:** eligibility uses the listing's exact pinned release and currency row. A later release activation/supersession does not block it. A suspension event effective at order time does block it. Reinstatement, if ever permitted, requires a new explicit owner event and must not erase the suspension history.
- **Order:** read product tuple and effective release-governance state on the same first-primary DB session; include the exact product tuple in stock CAS; insert immutable order tuple in the same batch. Stale tuple, unknown tuple or effective suspension must leave stock/orders/events unchanged.
- **History:** old orders and descendants remain readable/auditable after supersession or suspension. Suspension blocks future order creation only; it does not cancel existing orders or rewrite their money.
- **Purpose separation:** transaction listing eligibility, reporting display metadata, FX source/target currency definitions and gold-reference valuation are separate purposes. An approval for one purpose must not implicitly activate another.

### Mandatory constraints and tests

- Unique `(release_id, currency_code)`; currency code uppercase ASCII alpha-3; numeric code exactly three characters preserving leading zero; exponent 0–4 only when source value is numeric; `N.A.` represented as not applicable, not 0.
- Release event and definition rows are append-only; no update/delete. Activation/suspension writers use authenticated server-side owner capability, not client role/actor fields.
- Exact idempotent event replay returns prior event only for same actor, purpose, release, event type, reason, evidence and full payload. Conflicting replay fails closed.
- Effective suspension query must be deterministic for the order's primary-session timestamp and must distinguish a release superseded from one suspended.
- Test activation of release B while listing A remains orderable; suspend A blocks new order; reinstate A requires a new event; orders already created under A remain unchanged; cross-purpose event does not affect transaction eligibility; unauthorized and ambiguous actors fail closed.

**Unresolved before implementation:** the project owner/legal reviewer must approve exact source-use scope and operational release approval workflow. This model does not decide whether reinstatement is allowed for all reasons, nor whether high-risk suspensions require an additional independent approver. No production schema/code change authorized.


### FX, gold and TAHAWY release binding

Registry release identity must be carried beyond products/orders: exchange-rate snapshots and ordinary conversions need source/target definition release IDs; gold price snapshots need the currency release that defines their `minor_digits`, and gold conversions must preserve both legs; TAHAWY aggregation must pin the source release along with FX snapshot identity. Current writer's runtime `Intl` precision is transitional only and is not historical provenance. Resolve release IDs from trusted server-side immutable evidence, never caller-supplied payload. Keep settlement blocked until separately authorized.


### TAHAWY grouping must include definition release

Current aggregation summary key is `(source_currency, source_minor_digits)`. Extend it to `(source_currency, source_minor_digits, source_currency_definition_release_id)` once registry provenance is implemented. Distinct releases for the same code and exponent are distinct historical contexts. Existing book fixtures and conversion writer tests have no release-ID coverage; see the writer inventory for the exact missing regression cases.


### Decision-status reconciliation — 2026-11-09

The supersession/existing-listing policy in this document is approved, not unresolved: an existing verified listing continues under its pinned release after a newer release activates; only an explicit owner-controlled suspension can block future orders; unknown legacy provenance remains readable but cannot create precision-dependent orders; historical orders and descendants retain their original tuple. The older 'unresolved policy gate' and 'not approved yet' labels above are retained only as historical proposal context and are superseded by the owner-approved section.

This does **not** close the separate P0-A1 source/legal gate. The supplied List One XML is byte-identical to the cited public mirror snapshot and suitable as an internal parser/schema fixture, but direct SIX byte acquisition/latestness and commercial reuse rights remain unproven. No registry release, seed, production allowlist, migration or writer is authorized by the listing-lifecycle decision.


## Runtime precision call-site checkpoint — 2026-11-10

A bounded review of the current application call sites confirms three distinct uses of runtime ICU/Intl precision:

1. `createOrderReportingConversion` resolves source digits from the fulfilled order currency and target digits from the selected FX snapshot currency before calculating the reporting amount.
2. `persistCurrencyConversion` reloads the immutable FX snapshot, resolves both digits again from runtime metadata, and rejects a request whose supplied digit values differ. This protects arithmetic consistency within the current runtime but does not identify the historical currency-definition release used.
3. The TAHAWY aggregation-choice handler resolves the source entitlement currency's digits at claim time and stores that numeric value with the claim. The row does not carry an immutable registry-release identity proving which reviewed definition produced it.

The shared `getCurrencyMinorDigits` helper is intentionally fail-closed when runtime currency metadata is unavailable or the code is unsupported. That is preferable to guessing, but it remains dependent on the deployed runtime's ICU/Intl data and does not satisfy the approved architecture direction for versioned, historically reproducible currency definitions.

The FX evidence/freshness/allowlist helpers are not called by the reviewed reporting handler or shared conversion writer. Their unit tests therefore do not close either the provider-evidence admission gap or the currency-release provenance gap.

**Disposition:** retain the current runtime behavior without implying that it is release-backed. Do not retrofit a release ID, infer one from the currency code, or backfill historical financial rows. The next registry design pass must specify a trusted immutable lookup API and exact release linkage for order/reporting roots and TAHAWY claims, then cover downstream inheritance and legacy-unknown behavior before any migration or writer change.

**Scope:** static call-site audit and documentation only. No schema, runtime precision helper, financial writer, test, currency row, FX conversion, TAHAWY claim, registry seed/release, settlement, payout, deployment, or merge changed. No local Bun or hosted D1 execution claimed.


## UI currency-formatting inventory — 2026-11-10

A targeted search for Intl.NumberFormat in the reviewed branch identified two commerce-facing currency formatters:

- src/routes/index.tsx::money accepts a currency code but divides the supplied minor-unit amount by 100 and fixes maximumFractionDigits: 2.
- src/routes/dashboard.tsx::money has the same fixed divisor and two-digit maximum while accepting the product/order currency. Dashboard price, order-total, and inventory views call this formatter; the home product-card path also supplies the product currency.

These functions are presentation helpers, not financial writers. The currently reviewed product-creation path remains EGP-only, so the fixed two-digit assumption matches that active product-price scope today. However, the formatter signature appears currency-generic while its arithmetic is not: if zero-, three-, or four-digit currencies are later enabled, dividing by 100 and forcing two fraction digits would misrepresent stored minor-unit values. The FX reporting conversion's runtime precision lookup does not automatically correct these independent UI formatters.

**Required before any non-EGP commerce activation:** replace fixed division by 100 with a formatter driven by the exact currency-definition precision context of the displayed record; preserve locale-specific grouping/symbol presentation without changing the stored integer amount. Add UI/formatter tests for EGP (2), JPY-like (0), KWD-like (3), and any approved four-digit currency, including product, order, and dashboard display. Do not enable additional transaction currencies based on this inventory alone.

**Scope:** static UI/source inventory and documentation only. No formatter, UI, currency policy, product/order data, schema, runtime writer, test, registry release, settlement, payout, or deployment changed.


## Official SIX / ISO source-use checkpoint — 2026-11-10

The official-source review is recorded in detail in `CURRENCY-PRECISION-MIGRATION-CONTRACT.md`. The distinction is important:

- SIX confirms its ISO 4217 Maintenance Agency role and free online availability of List One, but its general Terms of Use restrict reproduction/reuse/commercial use of website content without expressly resolving the downloadable XML's scope.
- ISO expressly permits free-of-charge use of ISO currency-code facts; that statement does not clearly grant a blanket right to mirror or redistribute the complete SIX XML or derived full dataset.
- A third-party mirror's own PDDL licence applies to that maintainer's transformation, not automatically to the SIX/ISO source dataset.

**Current disposition:** retain the user-supplied XML privately as an internal parser/schema fixture. Do not vendor the full file, seed the registry, or publish a derived full table. A narrowly scoped factual supported-currency proposal may be prepared for legal review, but no production release or activation follows from this checkpoint. P0-A1 remains open until the exact intended use is reviewed and the initial release is separately approved.


## Official-source page recheck — 2026-11-12

The current official SIX Financial Data Standards page was re-opened during the P0-A1 evidence pass:

- Official page: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- SIX identifies itself as the official ISO 4217 Maintenance Agency/Secretariat and states that it maintains the currency code lists and makes them available online free of charge.
- The page links the current Currency & Funds List One as XLS and XML, and separately links the historical List Three formats. It also displays an amendment effective 2026-01-01 for Bulgaria's EUR/BGN transition, confirming that the page carries dated change context.
- The official List One XML target exposed by the page is `https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml`.

**Acquisition limitation:** the browser retrieval endpoint rejected the XML response because it is `application/xml`, and a direct binary download attempt in the current working environment failed. No official-origin XML bytes were captured in this pass; no SHA-256, response headers, retrieval timestamp tied to those bytes, or byte-for-byte parser comparison is claimed.

**Rights limitation:** SIX's statement that its lists are available online free of charge establishes availability, not by itself a blanket redistribution, mirroring, commercial reuse, or derivative-dataset licence. The ISO page separately states that ISO 4217 currency-code facts may be used free of charge, but that statement does not establish a general right to reproduce the complete SIX XML or its presentation/content. Legal/use review remains open for the exact proposed internal storage, derivation, display and redistribution scope.

**Disposition:** source authority and official download target reconfirmed from the official SIX page; artifact integrity and use-rights gates remain open. Do not vendor, seed, publish, or activate a registry release from this page-only evidence. No code, schema, source artifact, release, currency row, or production data changed.


## Owner-authorized SIX / ISO use-rights evidence review — 2026-11-12

The owner authorized continued legal/use review and a fresh official-origin artifact capture on 2026-11-12. The bounded public-source findings are recorded in `docs/PDSE-SIX-LIST-ONE-LEGAL-USE-EVIDENCE-REVIEW-20261112.md`.

Current evidence confirms SIX's official Maintenance Agency role and free online availability of List One. ISO separately states that ISO 4217 currency codes may be used free of charge. However, SIX's published terms restrict reproduction/reuse/commercial use of website content, and ISO's page also contains copyright/reproduction conditions. Neither reviewed terms page conclusively states whether the complete SIX downloadable XML/XLS dataset and a transformed full table are covered by a reuse grant.

The official XML link was followed on 2026-11-12, but the retrieval interface rejected `application/xml`; no original bytes, SHA-256, byte length or response metadata were captured. Rights and byte evidence therefore remain OPEN. Do not vendor, seed, publish or commercially reuse the full dataset; do not create or activate any registry release. See the evidence review memo for exact questions and exit criteria.


## 2026-11-14 — Current branch reconciliation: precision snapshots versus release provenance

Migrations 0183 and 0184 are now present in the checked-in architecture branch. 0184 adds immutable product/order currency precision snapshots (currently EGP-only); 0183 adds immutable source precision fields to Association minor-unit, Association TAHAWY and Referral Tree reward rows. Fulfillment writes Association source digits from the exact order; the Referral Tree settlement writer writes its source digits from the order joined through the exact allocation. Migrations 0181/0182 enforce Association paired precision and Referral Tree claim/source precision equality. These changes establish source-time exponent evidence, but they do not create or persist `currency_definition_release_id`.

The next design boundary is therefore not “add precision” again: it is to propagate the canonical tuple `(currency, minor_digits, currency_definition_release_id)` through product → order → allocation → every minor-unit/TAHAWY descendant → claim/reversal → read model, with separate source/target release identities for FX and gold. The detailed current-branch lineage map, writer evidence and ordered migration gates are in `docs/SWENETR-CURRENCY-DEFINITION-RELEASE-LINEAGE-20261114.md`. Existing registry source/legal/owner-release gates remain open. Do not seed, mint or activate a release; do not author migrations until the full dependency inventory and release gates are closed.


## 2026-11-21 — updated ISO/SIX reuse-rights gate; registry remains blocked

The current official ISO End Customer Licence Agreement (updated 2026-05-29) was rechecked alongside the current SIX Terms of Use and official SIX List One page. The updated legal/source evidence is recorded in `PDSE-SIX-LIST-ONE-LEGAL-USE-EVIDENCE-REVIEW-20261112.md`, §8.

The key distinction is now explicit: ISO's currency-code page states that use of ISO currency codes is free of charge, but the current licence agreement conditions use on licence type and separately restrict reproduction/distribution/adaptation/digital integration and public availability of code collections absent additional rights. It expressly names databases, structured datasets, software platforms and automated systems as digital-integration examples. SIX confirms authority and free online access to List One, while its general terms restrict reuse/commercial use of website content and do not expressly resolve the separate XML/XLS download.

**Decision status:** no blanket permission is inferred for the full List One file or a full derived registry. The scope of the ISO publication licence in relation to the SIX-hosted List One download, and the boundary between free use of individual factual codes and reuse of a structured collection, remain unresolved. Written dataset-specific clarification from SIX/ISO or qualified legal counsel is required before any vendor/seed/integration/publication decision.

**Next safe actions:**
1. Prepare a narrowly scoped written inquiry that lists exact proposed operations: private byte retention, parser validation, internal database integration, commercial platform use, user display of individual factual fields, and public distribution/API exposure.
2. Request confirmation of whether List One XML/XLS is governed by a separate SIX dataset licence, the ISO End Customer Licence Agreement, or another instrument; ask for permitted storage, transformation, internal integration, public display, redistribution, AI/ML processing and attribution/update obligations.
3. Retry official-origin XML byte capture only through a byte-preserving client that records exact URL, UTC retrieval time, HTTP status, content type, content length, ETag/Last-Modified and SHA-256. The web retrieval interface rejected application/xml on 2026-11-21, so no byte evidence was captured.
4. Keep the release proposal and implementation blocked until both rights and byte-integrity evidence are available. No schema/migration/seed/source-code currency registry work is authorized by this recheck.

This update does not change the existing EGP-only product-write behavior, any stored order/product currency snapshot, runtime formatting, FX writer, financial calculation, architecture boundary, or deployment state.
## 2026-11-21 — direct official List One byte-capture retry

Retried the exact official SIX List One XML target:

`https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml`

- The container's direct download operation failed before creating a file.
- A second direct `curl -L` attempt failed with exit code 6: `Could not resolve host: www.six-group.com`.
- No response headers, HTTP status, content length, ETag/Last-Modified, original bytes, or SHA-256 were obtained. No byte-level evidence is claimed.
- The failed network lookup does not alter the previously established official source URL, legal uncertainty, or source authority assessment.

**Disposition:** the raw-artifact integrity gate remains open. Do not use extracted text, mirrors, or an assumed checksum as a substitute for official-origin bytes. Do not vendor, seed, activate, publish, or integrate the full List One dataset until byte integrity and dataset-specific reuse rights are both resolved. No project code, schema, registry release, or financial data changed.

## 2026-11-21 — user-supplied List One XML artifact inspected

A file named `list-one.xml` was supplied in the project conversation and inspected locally. This is **user-supplied artifact evidence**, not an independently captured or authenticated SIX-origin download.

- XML parser: valid; root element: `ISO_4217`; declared encoding: UTF-8.
- Embedded publication attribute: `Pblshd="2026-09-17"`.
- File size: 47,491 bytes.
- SHA-256 of the exact supplied bytes: `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`.
- Parsed 280 country/territory entries, 277 entries carrying a currency code, 178 distinct currency codes, and 3 entries without a currency code. Repeated codes are expected in country-level rows; do not treat row count as unique currency count.
- EGP entry: Egyptian Pound, numeric code `818`, minor-unit exponent `2`.
- Parsed minor-unit values: `0` (31 rows), `2` (224), `3` (7), `4` (2), `N.A.` (13), and missing (3).

**Integrity disposition:** the local file's bytes and checksum are now known and reproducible, but the checksum has not been matched against a SIX-hosted response or a separately authenticated official checksum. The original failed DNS retrieval remains an independent fact. Record provenance as user-supplied; do not label this a verified official-origin capture or claim chain of custody from SIX.

**Rights disposition:** unchanged. This inspection grants no redistribution, commercial embedding, database seeding, or digital integration rights. The dataset-specific written rights clarification remains outstanding. Do not vendor, seed, activate, publish, or integrate the full dataset until both source authenticity/integrity and reuse-rights gates are closed.

No production code, schema, migration, registry release, currency precision behavior, product/order snapshot, FX behavior, commission calculation, or financial record was changed.


## 2026-11-21 — owner-directed repository inclusion of List One XML

The project owner explicitly directed that the supplied raw `list-one.xml` be added to the SWENETR repository and expressly accepted legal responsibility for that inclusion, stating that the file was downloaded from the specialist official site, offered free of charge, and may be republished, used, and commercially integrated under the applicable intellectual-property law. This is the owner's authorization and responsibility statement, not an independent legal opinion by the implementation team.

The exact raw file is now committed at `data/reference/iso-4217/list-one.xml`. Its size is 47,491 bytes; SHA-256 is `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`; Git blob SHA-1 is `1b8df1bec436592b955286d4e39c72518be9e444`. The Git blob SHA-1 was independently recomputed from the original materialized upload bytes and matches the committed repository blob, proving byte-for-byte preservation. Embedded publication date: 2026-09-17.

This owner authorization supersedes the prior project-level decision not to vendor the raw file. It does not itself authorize a production registry seed, migration, currency-definition release, or runtime activation; those remain separate technical release controls and must preserve immutable order/currency snapshots. No production behavior was changed by adding this artifact.


## 2026-11-21 — owner authorization supersedes the previous no-vendoring disposition

The project owner explicitly instructed that the raw List One XML be committed to the SWENETR repository and accepted legal responsibility for its inclusion, stating that it was downloaded from the specialist official site, made available free of charge, and may be republished, used and commercially integrated under applicable intellectual-property law. The exact file is now committed at `data/reference/iso-4217/list-one.xml`; byte length, SHA-256 and Git blob identity are recorded in the adjacent README and execution index.

This owner direction supersedes the prior project-level instruction not to vendor the raw file. Earlier legal-risk notes in this document are retained as historical review records, not as an active prohibition against the owner's explicit instruction. This project record does not purport to be an independent legal opinion or a separate licence issued by SIX. No further repeated legal-clarification loop is required to retain/use the owner-authorized artifact within this project unless new contradictory evidence appears.

The artifact's inclusion does not close the technical registry gates: XML parser/importer validation, deterministic row classification (ordinary currencies versus funds, precious metals, special-purpose and N.A. rows), duplicate-code normalization, immutable release schema, writer/reader propagation, migration compatibility, and explicit release activation remain to be completed. Existing EGP/2/egp-v1 and historical product/order snapshots remain unchanged. No production registry seed, additional currency enablement, FX settlement, or financial behavior is activated by this artifact commit.


## 2026-11-21 — deterministic source validation added to CI

Added `scripts/validate-iso4217-list-one.py` to the CircleCI verify job with the expected SHA-256 and embedded publication date pinned. The validator now checks XML root/table/row structure, allowed row fields and attributes, calendar-valid publication date, alphabetic and numeric code shapes, uniqueness of each numeric code, repeated-code definition consistency including currency name, fund markers, precision syntax, and the expected EGP 818/2 row. It rejects DTD/entity declarations and oversized artifacts. Candidate classification remains review-only; it does not enable currencies or write a database.

The CI step is intentionally read-only and is executed before lint/typecheck/tests. Exact-head CircleCI evidence must be checked after this commit; until then, do not claim the new step passed. Existing product/order precision snapshots and all financial runtime paths remain unchanged.


## 2026-11-21 — pure release resolver implemented (not yet wired)

Added `src/lib/commerce/currency-definition-registry.ts`, a pure resolver over a trusted server-loaded immutable snapshot. It validates the release/definition/purpose/event records and resolves only the latest purpose-scoped activation whose exact approval event remains current. It rejects unapproved, suspended, retired, deactivated, stale-approval, unsupported and precision-unknown definitions. It has no database adapter, no `Intl` fallback, no seed data and no production call sites. The module is not a substitute for immutable database tables or an authorized activation writer.

Bun tests were added for active release resolution, purpose-scoped supersession, suspension/re-approval, deactivation, fund/N.A. exclusion, zero-digit precision, invalid dates, numeric-code collisions and hostile property getters. Exact-head CircleCI is the required execution evidence. Next implementation gate remains the complete table/writer/read-model dependency inventory and a populated legacy migration fixture before authoring registry DDL.


### Exact-head verification — 2026-11-21

CircleCI `ci/circleci: verify` succeeded on `d6a65bbfcb91f1be3bfe64d83f7dfd784d204b35` at 2026-11-21T04:46:57Z. This verifies the pinned XML validator, its Python regression suite, Bun tests, lint/typecheck, and the repository's configured local migration/build checks on that exact commit. It does not prove hosted/deployed D1 behavior, production registry activation, or external deployment. PR #77 remains open, draft and unmerged.


### Latest resolver regression verification — 2026-11-21

The same-code/same-exponent/different-release grouping regression is included in `tests/currency-definition-registry.test.ts`. CircleCI `ci/circleci: verify` succeeded on exact commit `e141fd4328d4cddc4aa8dcb5b2acc9c3b22d085a` at 2026-11-21T04:48:22Z. No production resolver call site or registry data activation exists.


### Historical release resolver added — 2026-11-21

Added `resolveHistoricalCurrencyDefinition` alongside the active-write resolver. It resolves only from a persisted release ID and requires prior release approval, prior activation for the purpose, exact definition and immutable purpose eligibility. It intentionally ignores current suspension/retirement/deactivation so historical records retain their original interpretation. It is read-only and has no production call sites. Tests cover a retired/deactivated release remaining interpretable while the active resolver correctly rejects new writes.


## 2026-11-21 control-branch reconciliation

The 2026-11-05 access checkpoint below is historical and has been superseded for the List One artifact. The original XML was subsequently supplied by the owner, committed byte-for-byte, and its embedded publication date, byte length, SHA-256, Git blob identity and owner responsibility statement were recorded in `data/reference/iso-4217/README.md`. The owner also explicitly accepted its inclusion and use within SWENETR. Do not treat the old failed-download checkpoint or the unsent clarification email as an open prerequisite for internal repository integration.

This supersession is narrow: it does not represent an independent legal opinion or a SIX-issued licence, and it does not authorize public redistribution of the dataset, an active internal release, new transaction currencies, production seeding, registry activation, or money movement.

The remaining work is technical: finish table/writer/read/trigger coverage, finalize immutable registry schema and event semantics, coordinate complete lineage migration, preserve legacy unknowns, and verify all tests on the exact resulting commit. No production migration or activation has been performed.
