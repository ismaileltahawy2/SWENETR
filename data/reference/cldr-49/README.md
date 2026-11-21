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
