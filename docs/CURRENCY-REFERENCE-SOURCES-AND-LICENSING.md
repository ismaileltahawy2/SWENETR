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

The XML endpoint was confirmed from the official page but the current research connector could not retrieve its `application/xml` response. Therefore no SIX artifact bytes, SHA-256 digest, or complete machine comparison are claimed in this checkpoint. The XML URL is the intended upstream input; it must be downloaded and hashed in a capable build/research environment before generating a canonical comparison artifact.

CLDR 49 is now a published stable release dated 2026-10-22 (not merely a development snapshot). Pin the immutable Git tag `release-49`, not `main`:
- Release index: https://cldr.unicode.org/index/downloads
- Pinned source file: https://github.com/unicode-org/cldr/blob/release-49/common/supplemental/supplementalData.xml
- Pinned source raw file: https://raw.githubusercontent.com/unicode-org/cldr/release-49/common/supplemental/supplementalData.xml
- CLDR 49 release announcement: https://blog.unicode.org/2026/10/unicode-cldr-49-released.html
- Unicode terms: https://www.unicode.org/copyright.html

The CLDR source has both ordinary fraction metadata (`digits`, `rounding`) and optional cash-specific metadata (`cashDigits`, `cashRounding`). These are different concepts. SWENETR's accounting precision comparison must compare the SIX ISO minor-unit field only with CLDR's ordinary `digits`; cash rounding must be reported in a separate column and must never be substituted for accounting minor-unit precision.

The earlier inventory records 15 differences between SIX List One and CLDR 49: AFN, ALL, COP, HUF, IDR, IRR, IQD, KPW, LAK, LBP, MGA, MMK, SOS, SYP, and YER. This is a discrepancy lead from the prior inventory, not a newly reproduced result in this checkpoint. Before it is treated as a verified release comparison, regenerate it from the exact SIX XML artifact and the pinned CLDR 49 tag, record both SHA-256 digests, and test every code including default/fallback handling.

### Retrieval and implementation status

- Official SIX List One XML and XLS links identified: yes.
- CLDR release 49 pinned by stable tag: yes.
- CLDR license and specification references identified: yes.
- SIX artifact retrieved and hashed in this environment: no (XML content type was not supported by the current retrieval path).
- Full deterministic comparison generated from both pinned artifacts: no.
- Currency registry, migration, or financial writer changed: no.
- EGP-only financial guards: unchanged.

Do not fabricate a source digest, label the 15-code discrepancy list as freshly reproduced, or enable a registry release until the exact SIX artifact is available and the comparison is reproducible.
