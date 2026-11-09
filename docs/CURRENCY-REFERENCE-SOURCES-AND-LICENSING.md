# Currency Reference Sources and Licensing Review

**Date:** 2026-11-09  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Research / architecture decision record — no currency registry or financial writer activation  
**Scope:** Identify free, trustworthy currency-code and minor-unit references for the future P0-A versioned registry.

## Decision

Do not make a paid dataset or runtime ICU/CLDR metadata the sole accounting authority.

Use a source-separated, fail-closed model:

1. **Currency-code identity and ISO status:** SIX Group's ISO 4217 List One is the primary official maintenance publication. SIX identifies itself as the ISO 4217 Maintenance Agency and says the code lists are available online free of charge. ISO separately states that ISO 4217 currency codes may be used free of charge. Preserve source release/date and the exact source artifact.
2. **Independent precision cross-check:** Unicode CLDR supplemental currency fraction data is a freely available, versioned dataset under the Unicode License (Unicode-3.0). It explicitly says its fraction digits are based on ISO 4217 minor units but may deviate where customary practice provides compelling evidence. Therefore CLDR is an independent comparison and formatting reference, not an automatic override for accounting minor units.
3. **Conflict handling:** If the selected accounting reference and CLDR disagree, mark the currency context as disputed and reject new financial use for that currency until reviewed. Do not silently choose a value, use runtime Intl, or rewrite historical rows.
4. **Runtime behavior:** `Intl.NumberFormat` / ICU may be used for presentation diagnostics only. It must not resolve persisted financial precision.
5. **Licensing:** Record the exact SIX download URL, publication metadata, applicable ISO statement, and any SIX reuse terms before copying or redistributing source files. Free download does not automatically prove unrestricted redistribution. If the SIX artifact's reuse terms are unclear, use only permitted code facts and maintain a provenance/attribution record; do not vendor the file until the terms are confirmed. CLDR data may be vendored subject to its Unicode License and required notices.

## Evidence reviewed

- SIX's official standards page identifies SIX as the sole recognized authoritative source for ISO 4217 code designations and states that its lists are made available online free of charge.
- ISO's ISO 4217 overview states that ISO permits free-of-charge use of its country, currency and language codes.
- Unicode CLDR publishes `common/supplemental/supplementalData.xml`, including `currencyData/fractions/info` records with `iso4217`, `digits`, `rounding`, and optional cash-specific fields.
- Unicode TR35 explains that CLDR `digits` is based on ISO 4217 minor units but may deviate for customary practice; it distinguishes ordinary fraction digits from cash digits/rounding.
- The CLDR repository identifies the Unicode License 3.0 for its data. Pin an actual release/tag or commit; never use a moving `main` branch as a production registry version.

## Candidate source matrix

| Dataset | Free availability | Authority / meaning | SWENETR treatment |
| --- | --- | --- | --- |
| SIX ISO 4217 List One | Official lists stated to be online and free of charge | Official maintenance publication for current ISO 4217 currency/fund/metal code designations and minor-unit fields | Primary candidate for code identity and ISO minor-unit evidence; verify reuse terms before vendoring |
| ISO statement on use of codes | Public ISO page states free-of-charge use of ISO 4217 codes | Permission statement about codes; not a machine-readable precision feed | Licensing support for code facts; not a substitute for versioned source data |
| Unicode CLDR supplemental currency data | Public repository; Unicode License 3.0 | Locale/formatting supplemental data; digits may intentionally differ from ISO minor units | Independent cross-check; never silently overrides accounting precision |
| Runtime ICU / Intl | Present in deployed runtimes, version may vary | Runtime formatting metadata | Diagnostic/presentation only; not an accounting source |
| Third-party CSV mirrors (e.g. DataHub-derived files) | Often public, but provenance and license vary | Derived copies; may have stale snapshots or unclear source-file rights | Not an authority; use only to discover discrepancies, never as canonical source |

## Required registry design (future work; not implemented here)

Each immutable registry release should preserve:
- internal release ID and semantic version;
- upstream source name, exact release/publication date, source URL and artifact digest;
- retrieval timestamp and attribution/license notice;
- currency code, numeric code where applicable, official name, code class/status;
- accounting minor-unit digits as a source-attributed value;
- CLDR release and comparison value, where available;
- conflict status and reviewer/approval record;
- effective dates for code changes where supplied by the source.

New operational records must pin the registry release and the matching currency/digits pair. Unknown, disputed, or absent provenance must fail closed. Historical rows retain their original values and must not be assigned an invented registry release.

## Acceptance gates before implementation

1. Download and archive a specific SIX List One artifact and its accompanying publication metadata; record SHA-256 and retrieval date.
2. Confirm the exact reuse/redistribution terms for that SIX artifact. Do not infer a blanket license from free download.
3. Pin a released CLDR tag/commit and capture its Unicode License 3.0 notice.
4. Build a reproducible comparison report of all codes and minor-unit values, including absent, historical, fund, metal, and special-purpose codes.
5. Explicitly classify conflicts; no automatic override and no silent fallback.
6. Add schema and tests for immutable versions, source digests, currency/digits mismatch, disputed values, legacy unknown provenance, populated upgrades, and replay equality.
7. Keep the current EGP-only product/order/TAHAWY write guards unchanged until the registry is approved and the full migration/test plan passes.
8. Re-check CircleCI on the exact implementation commit. A prior green commit does not prove a later commit.

## Explicit non-goals

This research does not authorize foreign-currency commerce, FX conversion, product-display quotes, commission changes, wallet credits, TAHAWY issuance, settlement, payout, historical backfills, or production deployment.

No application code, schema, historical record, balance, or production data was changed as part of this source review.


## 2026-11-09 source pinning and retrieval checkpoint

The official SIX standards page was inspected directly. It identifies SIX as the ISO 4217 Maintenance Agency, says its currency-code lists are available online free of charge, and exposes the following exact current-list artifacts:

- List One XML: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
- List One XLS: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xlsx
- SIX standards landing page: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html

The XML endpoint was confirmed from the official page. At the time this checkpoint was first written, the retrieval connector could not read its `application/xml` response. That limitation was subsequently resolved when the user supplied the exact SIX List One XML file directly; see the later uploaded-artifact section below for its publication date, byte count, SHA-256, and reproduced 15-code comparison. The full all-currency comparison remains pending.

CLDR 49 is now a published stable release dated 2026-10-22 (not merely a development snapshot). Pin the immutable Git tag `release-49`, not `main`:
- Release index: https://cldr.unicode.org/index/downloads
- Pinned source file: https://github.com/unicode-org/cldr/blob/release-49/common/supplemental/supplementalData.xml
- Pinned source raw file: https://raw.githubusercontent.com/unicode-org/cldr/release-49/common/supplemental/supplementalData.xml
- CLDR 49 release announcement: https://blog.unicode.org/2026/10/unicode-cldr-49-released.html
- Unicode terms: https://www.unicode.org/copyright.html

The CLDR source has both ordinary fraction metadata (`digits`, `rounding`) and optional cash-specific metadata (`cashDigits`, `cashRounding`). These are different concepts. SWENETR's accounting precision comparison must compare the SIX ISO minor-unit field only with CLDR's ordinary `digits`; cash rounding must be reported in a separate column and must never be substituted for accounting minor-unit precision.

The earlier 15-code discrepancy list was subsequently reproduced against the user-supplied SIX XML artifact and pinned CLDR 49 source. See the later uploaded-artifact section for the exact values and evidence boundary. This remains a targeted discrepancy sample, not an exhaustive all-currency release comparison.

### Retrieval and implementation status

- Official SIX List One XML and XLS links identified: yes.
- CLDR release 49 pinned by stable tag: yes.
- CLDR license and specification references identified: yes.
- SIX artifact retrieved and hashed in this environment: yes, subsequently supplied by the user; see the uploaded-artifact section below.
- Full deterministic comparison generated from both pinned artifacts: no.
- Currency registry, migration, or financial writer changed: no.
- EGP-only financial guards: unchanged.

Do not fabricate a source digest or enable a registry release until the full comparison and required review gates are complete.


## 2026-11-09 uploaded SIX artifact: verified discrepancy sample

The user supplied the official-format SIX List One XML artifact for this review. The file declares publication date `2026-09-17`. The exact uploaded bytes were hashed before parsing:

- File: `list-one(1).xml`
- Size: `47,491` bytes
- SHA-256: `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`
- SIX XML publication attribute: `Pblshd="2026-09-17"`
- Parsed records: 280 total country/fund/territory entries, including 277 coded rows and 3 rows without a currency code; 178 distinct alphabetic currency codes. Repeated codes across countries are expected and are not distinct currencies.

The pinned CLDR 49 `release-49` source was retrieved from the exact raw GitHub URL above. A direct field-by-field check of the 15 previously flagged codes is now reproduced from the uploaded SIX bytes and CLDR's ordinary `digits` field:

| Code | SIX List One `CcyMnrUnts` | CLDR 49 `digits` | Result |
| --- | ---: | ---: | --- |
| AFN | 2 | 0 | Disputed |
| ALL | 2 | 0 | Disputed |
| COP | 2 | 0 | Disputed |
| HUF | 2 | 0 | Disputed |
| IDR | 2 | 0 | Disputed |
| IRR | 2 | 0 | Disputed |
| IQD | 3 | 0 | Disputed |
| KPW | 2 | 0 | Disputed |
| LAK | 2 | 0 | Disputed |
| LBP | 2 | 0 | Disputed |
| MGA | 2 | 0 | Disputed |
| MMK | 2 | 0 | Disputed |
| SOS | 2 | 0 | Disputed |
| SYP | 2 | 0 | Disputed |
| YER | 2 | 0 | Disputed |

This verifies the existence of all 15 listed differences for these exact source inputs. It does **not** yet constitute an exhaustive all-currency comparison or a complete machine-generated release report. CLDR's `cashRounding="5"` for HUF is cash-specific and does not change the ordinary `digits="0"` comparison above.

EGP control sample: SIX List One reports `EGP` / numeric code `818` / `CcyMnrUnts=2`. CLDR 49 has no explicit EGP `info` row in `currencyData/fractions`; its `DEFAULT` record supplies `digits=2`. This is consistent as a comparison sample, but does not authorize changing the existing EGP-only application guards.

### Evidence boundary

- The SIX SHA-256 above is calculated from the exact uploaded file bytes; it is not a SIX-published checksum.
- The CLDR source is pinned to the stable `release-49` tag. A separate local byte-for-byte CLDR artifact digest has not been recorded in this review.
- The full 178-code precision comparison is now completed as a source-analysis pass; a reproducible committed report-generator run and deeper code-status/history classification remain pending.
- All 15 conflicts remain fail-closed for future currency-registry use pending a documented accounting-source decision. Do not substitute CLDR values automatically.
- No application code, schema, migrations, historical transaction, wallet, balance, or EGP write guard was changed.


### Reproducible comparison utility added

A source-only comparison utility is now present on this branch:

- Script: `scripts/compare-currency-precision.mjs`
- Test: `tests/currency-precision-source-comparison.test.ts`
- Package command: `bun run compare:currency-precision -- <six-list-one.xml> <cldr-supplementalData.xml> <cldr-release-tag>`

The utility accepts the two source files as external inputs; it does not vendor either upstream dataset. It hashes the exact input bytes, requires an explicit CLDR release/tag, validates duplicate source mappings, compares SIX `CcyMnrUnts` with CLDR ordinary `digits`, applies CLDR `DEFAULT` only when a code has no explicit fraction record, and reports `MATCH`, `DISPUTED`, and `NOT_COMPARABLE` separately. Cash-specific fields are emitted separately. The output is deterministic and deliberately omits a generated timestamp.

The automated test fixtures are synthetic and explicitly labelled as such; they exercise matching, conflicts, default fallback, fund `N.A.`, malformed inputs, missing release metadata, and cash-rounding separation. The utility and tests are committed but have **not** been executed locally in this session. CI status must be checked on the exact final commit before classifying them as tested.


### Full 178-code precision comparison result

A complete comparison pass was subsequently performed across all 178 distinct coded SIX List One entries against the pinned CLDR 49 `currencyData/fractions` section, applying CLDR `DEFAULT` only where no explicit currency record exists. Results:

| Classification | Count |
| --- | ---: |
| Matching ordinary precision | 150 |
| Conflicting ordinary precision | 15 |
| SIX minor unit marked `N.A.` (not comparable) | 13 |
| **Total distinct SIX codes** | **178** |

The 15 disputed codes are: `AFN, ALL, COP, HUF, IDR, IRR, IQD, KPW, LAK, LBP, MGA, MMK, SOS, SYP, YER`. For each, SIX List One has 2 digits except `IQD`, which has 3; CLDR 49's ordinary `digits` is 0 for all 15. HUF's separate `cashRounding=5` does not change its ordinary fraction digits.

The 13 non-comparable SIX entries (because `CcyMnrUnts=N.A.`) are: `XDR, XUA, XSU, XBA, XBB, XBC, XBD, XTS, XXX, XAU, XPD, XPT, XAG`. They must not inherit CLDR's default 2 digits as an accounting precision: the SIX source explicitly says the minor-unit field is not applicable.

Across the 178 unique codes, 61 had an explicit CLDR fractions record (including one `N.A.` entry); the remaining 117 used CLDR `DEFAULT`. This comparison is a precision reconciliation only. It does not decide which source should govern a disputed code, establish current legal-tender status for every code, or authorize use of funds, metals, historical, or special-purpose codes in commerce.

The counts above were computed from the exact user-supplied SIX artifact and the pinned CLDR 49 source in this review. The committed CLI comparison utility is the reproducibility mechanism, but its own automated tests and end-to-end report generation still require a passing CI run on the exact commit.
