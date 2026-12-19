> **ARCHIVED — 2026-12-07.** Historical CLDR presentation metadata audit; retained as reference evidence.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

# P0-A — CLDR 49 presentation currency metadata provenance audit

**Date:** 2026-11-08  
**Disposition:** SOURCE AND RELEASE PROVENANCE VERIFIED FOR EVALUATION; NOT IMPORTED OR ACTIVATED  
**Use boundary:** presentation formatting metadata only; not financial/accounting precision authority.

## 1. Release identity and provenance

- Unicode CLDR 49 official release date: **2026-10-22**.
- Official CLDR source repository tag: `unicode-org/cldr:release-49`.
- Official release commit: `96e54b273d2da4ec6fbad350ba19ff23fa24a588`; GitHub commit verification reports a valid signature.
- Official CLDR JSON repository tag: `unicode-org/cldr-json:49.0.0`, commit `a4b67247b446fd51b475991017a2481911210c60`. This JSON repository commit is **unsigned**; pin the exact file blob below rather than describing the JSON tag itself as signed.
- JSON currency metadata file: `cldr-json/cldr-core/supplemental/currencyData.json`; blob SHA `3f66e0733c578ddea370fdcd2829263f31b40dfc`; embedded metadata reports `_cldrVersion = 49` and `_unicodeVersion = 16.0.0`.
- Corresponding source XML in the signed CLDR release tree: `common/supplemental/supplementalData.xml`; blob SHA `6eb247fa4dfd19465f48d845316c78dff2ee10e5`.
- The official Unicode archive integrity manifest is `https://www.unicode.org/Public/cldr/49/hashes/SHASUM512.txt`. Its entry for `cldr-common-49.zip` is:

```text
c704a2baf9ce4e28f40e242f8b2fbd0123579bb2c56daaaf8a92d72abd02485a1f60095c3cc4fe89eaf2d5c9f5fd07954c2eaee88839f97e18b1ff37cd62e2d8  cldr-common-49.zip
```

This SHA-512 belongs to the official `cldr-common-49.zip` archive. It is **not** the checksum of the JSON file or of the Git repository archive. The JSON file is pinned by its exact repository tag, commit and Git blob SHA.

## 2. Licence evidence and constraints

The pinned `cldr-json/cldr-core/LICENSE` file has blob SHA `b4132054a5d2b95b6f1a4c8b511a211086023e55`. It states that the LDML publication text in that repository is separately protected, while all other content is released under Unicode License V3.

Unicode License V3 permits use, copying, modification, merging, publication, distribution and sale of Data Files/software, provided the copyright and permission notice accompanies every copy or associated documentation. It also provides the files “as is” and disclaims non-infringement of third-party rights.

If CLDR data is ever imported into SWENETR, retain the Unicode copyright/permission notice in the associated documentation and record the exact release, tag, commit, file blob, source URL and import digest. The third-party-rights disclaimer means the licence is not proof that every embedded datum is free of separate third-party rights.

## 3. Narrow data evaluation against the CBE 18-currency coverage

The CLDR 49 `currencyData.fractions` table contains 76 entries, including `DEFAULT`. The following normal `_digits` values were read from the pinned JSON file and compared with the 18 currency codes supported by the CBE Official Exchange Rates parser:

| Currency | CLDR 49 normal digits | Note |
|---|---:|---|
| USD | 2 | Explicit entry |
| EUR | 2 | Explicit entry |
| GBP | 2 | Explicit entry |
| CAD | 2 | Explicit entry |
| DKK | 2 | Explicit entry |
| NOK | 2 | Explicit entry |
| SEK | 2 | Explicit entry |
| CHF | 2 | Explicit entry |
| JPY | 0 | Explicit entry |
| SAR | 2 | Explicit entry |
| KWD | 3 | Explicit entry |
| AED | 2 | Explicit entry |
| AUD | 2 | Explicit entry |
| BHD | 3 | Explicit entry |
| OMR | 3 | Explicit entry |
| QAR | 2 | Explicit entry |
| JOD | 3 | Explicit entry |
| CNY | 2 | Explicit entry |
| EGP | 2 | CLDR `DEFAULT` fallback; no explicit EGP fraction row in this file |

The parser's supported CBE currency set is covered by the CLDR table either through an explicit currency entry or the CLDR default. This is a narrow coverage check, not proof that CLDR is an ISO 4217 authority or that the list is complete for SWENETR's future currency scope.

For ordinary product-price presentation, evaluate only the normal `_digits` field. Do **not** use `_cashDigits` or `_cashRounding` for merchant-listed product amounts; cash rounding is a different display/payment convention. Do not use CLDR's `_rounding` or `_digits` to authorize order arithmetic, commission minor units, reserves, settlement, payout, TAHAWY or immutable financial precision releases.

## 4. Interpretation and implementation boundary

- CLDR is a permissively licensed candidate for localized **presentation formatting metadata**.
- UTS #35 explicitly notes that CLDR currency digits are based on ISO 4217 minor units but may deviate where customary practice supports it. Therefore CLDR is not the canonical financial precision authority.
- Current SWENETR product creation and ordering remain EGP-only. The existing financial precision/commission guards remain unchanged.
- Do not import or seed the 76-entry table, add a precision registry, or expose currency support through the UI on the basis of this audit alone.
- A future display-only formatter must receive a server-validated presentation precision tuple and remain separate from product/order/commission/ledger calculations.
- Original-price-only fallback remains mandatory when the currency's original precision is not approved or the optional display quote is stale, missing or unsupported.

## 5. Verification and non-actions

This audit used the official CLDR 49 release index, official Unicode SHA-512 manifest, the signed CLDR source release commit, the versioned CLDR JSON repository tag and the pinned currency metadata file. No CLDR dataset was copied into the SWENETR repository. No currency registry was seeded, no product formatter was changed, and no schema, order, commission, financial record, provider, cache, customer preference or deployment was activated.

## Official references

- CLDR 49 release note: https://cldr.unicode.org/downloads/cldr-49
- CLDR 49 archive and hashes: https://www.unicode.org/Public/cldr/49/
- SHA-512 manifest: https://www.unicode.org/Public/cldr/49/hashes/SHASUM512.txt
- Signed CLDR source tag: https://github.com/unicode-org/cldr/tree/release-49
- Versioned CLDR JSON tag: https://github.com/unicode-org/cldr-json/tree/49.0.0
- Currency JSON file: https://github.com/unicode-org/cldr-json/blob/49.0.0/cldr-json/cldr-core/supplemental/currencyData.json
- Unicode License V3 / CLDR core notice: https://github.com/unicode-org/cldr-json/blob/49.0.0/cldr-json/cldr-core/LICENSE
- UTS #35 currency fraction semantics: https://www.unicode.org/reports/tr35/tr35-79/tr35-numbers.html


## 2026-11-08 — Isolated EGP-to-foreign display arithmetic primitive

Added `src/lib/commerce/cbe-egp-display-amount.ts` and focused tests. The helper accepts an EGP source amount in minor units, one matching direct CBE currency row, and a separately supplied target presentation-digit count. It uses the CBE **Sell** value for EGP→foreign conversion, preserves the source quote denomination (including JPY per 100), uses `BigInt` throughout, and rounds only the final presentation amount half-up.

The helper is deliberately one-directional because current product creation/order support is EGP-only. It does not implement foreign→EGP original-price precision, foreign-to-foreign pairs, a source fetch, cache, quote persistence, account preference, UI rendering, or any database/financial writer. The target digit count is validated structurally but not authorized by this helper; CLDR 49 remains an unelected presentation candidate and must be separately approved before a caller supplies its digits.

Tests cover direct Sell-side arithmetic, JPY-100 denomination, half-up rounding, zero input, mismatched/identity targets, malformed rate scale, invalid precision, and invalid quote denomination. This is a pure display primitive only; it does not activate converted prices or lift EGP-only commerce gates.

## 2026-11-08 — Owner approval and bounded resolver implementation

The owner approved CLDR 49 only for presentation formatting, with SIX/ISO 4217 remaining the financial/accounting precision authority, and the CBE display quote scope fixed to the exact 18 direct CBE currencies.

The repository now contains a narrow 18-entry presentation resolver pinned to JSON blob `3f66e0733c578ddea370fdcd2829263f31b40dfc`. It uses normal `_digits` only; no cash digits or cash rounding. The CLDR-bound CBE display amount wrapper resolves precision internally and does not accept caller-supplied digits. Unsupported codes fail closed.

This implementation is not a financial precision registry, does not import the full CLDR dataset, and is not connected to a customer-facing preference, API, cache, product route or checkout. SIX-based financial precision and all EGP-only commerce/commission/ledger guards remain unchanged. Exact-head CI verification is pending.


**Verification update — 2026-11-08:** The owner-approved narrow precision resolver and CBE display-result composition passed CircleCI on exact head `f1a05a7e6766fac560f4fe9844a651af8a2ac0cd`: https://app.circleci.com/workflow/472fddc1-5286-4b0d-9cf5-17b6ce76a144/job/0dde59d6-a703-402f-ad33-18bc7cb2a540. This is code/test verification only; no customer-facing activation occurred.
