# Draft — ISO 4217 List One Dataset Rights Clarification

**Status:** Internal draft only. Not sent. No external contact initiated.  
**Purpose:** Obtain written, dataset-specific permission guidance before any SWENETR currency-registry import, transformation, integration or publication.  
**Proposed recipients:** ISO copyright office (`copyright@iso.org`, published on the current ISO licence page); SIX via its official contact channel. Do not invent or infer a SIX email address.

## Draft message

**Subject:** Clarification of permitted use of SIX ISO 4217 List One XML/XLS in a commercial software platform

Dear ISO Copyright Team and SIX Data Standards Team,

We are evaluating whether SWENETR, a commercial commerce software platform, may rely on factual currency-definition fields from the current ISO 4217 List One maintained and published by SIX.

The official SIX data-standards page identifies SIX as the ISO 4217 Maintenance Agency and provides List One in XML/XLS form online and free of charge. The ISO currency-code page states that ISO permits free-of-charge use of ISO currency codes. We have also reviewed the current SIX Terms of Use and the ISO End Customer Licence Agreement updated 29 May 2026. Those terms raise questions about reproduction, structured collections, digital/database integration, commercial platform use and public distribution.

Could you please clarify, in writing, whether the current SIX-hosted List One XML/XLS file is governed by a separate SIX dataset licence, the ISO End Customer Licence Agreement, another instrument, or a combination of these terms?

For each proposed use below, please identify whether it is permitted without an additional licence, permitted subject to conditions, or requires a separate licence/permission:

1. Downloading and retaining the original XML privately as an internal source-evidence artifact, including its retrieval timestamp, response headers and SHA-256 digest.
2. Parsing the file internally to validate currency codes, numeric codes, minor-unit digits, currency/fund/metal classification and effective/withdrawal information.
3. Storing only a minimal subset of factual fields in a private database used by SWENETR's internal application services to validate product prices and immutable order snapshots.
4. Using those factual fields in a commercial software service operated for merchants and customers.
5. Displaying an individual currency code, currency name and minor-unit precision in the user interface, without reproducing the full source table.
6. Exposing any subset or full collection through a public API, application bundle, export, downloadable file or public documentation.
7. Retaining prior source versions and derived factual snapshots for audit, transaction immutability and historical reproducibility.
8. Using automated parsers or deterministic software validation. Please distinguish ordinary non-AI parsing from any AI/ML processing, which we will not undertake unless expressly authorized.

Please also clarify attribution requirements, update cadence, whether historical versions may be retained, any field-level restrictions, redistribution limits, audit obligations, and whether the permission differs between individual factual code use and distribution/integration of the structured List One collection.

We are not requesting or planning to reproduce the ISO standard publication itself. We seek clarification about the SIX-hosted List One dataset and the specific factual fields and operations described above. We will not import, publish, redistribute or activate a source-derived registry until the applicable rights and conditions are confirmed.

Thank you for your guidance.

Kind regards,  
SWENETR Project Team

## Evidence references for the sender

- SIX official ISO 4217 data standards page: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- SIX Terms of Use: https://www.six-group.com/en/services/legal/terms-and-conditions/terms-of-use.html
- ISO 4217 currency-code page: https://www.iso.org/iso-4217-currency-codes.html
- ISO End Customer Licence Agreement (updated 2026-05-29): https://www.iso.org/terms-conditions-licence-agreement.html
- SIX List One XML target: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml

## Send gate

This is a prepared draft only. Sending it, accepting licence terms, paying a fee, or making a legal representation requires explicit owner authorization. No response, licence, permission, or clearance is implied by storing this draft in the repository.


## Superseding owner instruction — 2026-11-21

The project owner subsequently directed repository inclusion of the supplied List One XML and explicitly accepted legal responsibility for its inclusion, stating that the file was downloaded from the specialist official site, offered free of charge, and may be republished, used and commercially integrated under applicable intellectual-property law. The exact artifact and owner statement are now recorded in `data/reference/iso-4217/README.md`.

Accordingly, this inquiry remains an **unsent historical draft** and is no longer a prerequisite or blocking gate for retaining or integrating the owner-authorized artifact within SWENETR. Do not send it or reopen the same clarification loop unless the owner explicitly asks to do so or contradictory new evidence materially changes the position. This does not represent an independent legal opinion or a separate licence issued by SIX. Technical review, immutable release controls and explicit owner activation remain separate requirements.
