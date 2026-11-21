# CLDR 49 currency precision candidate

- Upstream project: Unicode Common Locale Data & Repository (CLDR)
- Release tag: `unicode-org/cldr-json@49.0.0`
- Upstream commit: `a4b67247b446fd51b475991017a2481911210c60`
- Upstream path: `cldr-json/cldr-core/supplemental/currencyData.json`
- Upstream Git blob SHA-1: `3f66e0733c578ddea370fdcd2829263f31b40dfc`
- License: Unicode License v3 (`Unicode-3.0`); see the adjacent `LICENSE` file.

This is a non-operational source candidate. The intended use is limited to `supplemental.currencyData.fractions` precision fields, including the explicit `DEFAULT` entry. The `region` section is retained as part of the upstream artifact for byte-level provenance but is not authority for SWENETR transaction eligibility. ISO 4217 code designation and current/historical classification remain a separate ISO/SIX source concern.

Do not seed, activate or use this file to admit a transaction currency until a byte-level digest verifier, normalized candidate parser, currency-by-currency reconciliation and owner approval/activation gates are implemented and reviewed. Retain this notice and the upstream license with any redistributed copy or derivative documentation.


## Upstream references

- CLDR 49 release note: https://cldr.unicode.org/downloads/cldr-49
- CLDR JSON release tag: https://github.com/unicode-org/cldr-json/tree/49.0.0
- Unicode Terms of Use and Unicode License v3: https://www.unicode.org/copyright.html
- ISO 4217 code-use statement: https://www.iso.org/iso-4217-currency-codes.html
- SIX ISO 4217 Maintenance Agency and current List One links: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html

CLDR is the candidate source for minor-unit precision only. ISO/SIX remains the separate authority for currency-code designation; the SIX full-file redistribution question remains open.


## Important field-semantics correction — CLDR digits are not ISO minor units

CLDR `currencyData.fractions._digits` is retained as CLDR currency-display precision, not as the authoritative stored minor-unit exponent. SWENETR must use ISO 4217 List One `CcyMnrUnts` for the ISO minor-unit exponent. The CLDR values are only a comparison signal for display behavior; they must never overwrite ISO values, define database precision, or grant commerce eligibility.

A read-only cross-source comparison found 15 differences among the ISO ordinary-currency candidates in the pinned source snapshots. These are expected to require explicit review, not silent substitution. The adjacent CI reconciliation report lists each difference and leaves all candidates ineligible. This artifact is therefore a licensed CLDR display-data reference and cross-check only.
