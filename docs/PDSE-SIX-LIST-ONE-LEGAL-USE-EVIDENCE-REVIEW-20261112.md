# SIX / ISO 4217 List One — Legal and Source-Use Evidence Review

**Review date:** 2026-11-12  
**Status:** Preliminary public-source review only; NOT legal advice or clearance  
**Owner authorization:** D5 source/legal review and fresh official-origin artifact capture authorized on 2026-11-12  
**Operational effect:** None. No source bytes were stored, no dataset was imported, and no currency release was created or activated.

## 1. Executive finding

SIX is confirmed by its current official page as the ISO 4217 Maintenance Agency Secretariat and publishes List One XLS/XML links online and free of charge. ISO's current currency-code page says ISO allows free-of-charge use of currency codes. However, the public terms reviewed do not unambiguously establish that the complete SIX List One XML/XLS dataset may be copied, transformed, stored, redistributed, or used commercially inside a commercial platform.

SIX's published website terms state that the entire website content is copyright-protected and that presentations, brochures, graphics, texts, designs and charts may not be reproduced, reused, or used commercially. The terms do not expressly classify the downloadable List One XML/XLS files or grant a dataset-specific licence. ISO's page separately states free-of-charge use of currency codes but also states that ISO publications/materials are copyright-protected and reproduction requires written permission, subject to an Open Data exception whose applicability to this dataset was not established.

**Conclusion:** retain SIX as the selected factual authority, but do not vendor, seed, transform for distribution, or commercially reuse the complete List One dataset until written clarification is obtained from SIX/ISO or qualified legal counsel. Public availability and zero download price are not sufficient evidence of reuse rights.

## 2. Official-source evidence

### 2.1 SIX authority and availability

Official SIX page:
https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html

Observed on 2026-11-12:
- SIX identifies itself as the official Maintenance Agency for ISO 4217 currency codes and the only recognized authoritative source for currency-code designations.
- SIX says it maintains and updates the code lists and makes them available online and free of charge.
- The page exposes current List One XLS and XML links, as well as List Two and historical List Three files.
- The page lists a 2026-01-01 Bulgaria amendment affecting the current/historical lists.

This supports source authority and free online access, not an unrestricted licence.

### 2.2 SIX terms of use

Official SIX terms:
https://developer.six-group.com/en/services/legal/terms-of-use.html

Observed clauses:
- §Content describes website information as for personal and information purposes and disclaims accuracy/completeness/currentness guarantees.
- §Intellectual property rights says the entire website content is protected by copyright and that listed materials (including texts, designs, charts and graphics) may not be reproduced, reused, or used for commercial purposes.

Unresolved scope question: the terms do not expressly state whether the downloadable List One XML/XLS files are included in the restricted "entire content" or governed by a separate dataset licence. The page's general free-of-charge availability statement does not answer this question.

### 2.3 ISO currency-code use statement and copyright notice

Official ISO currency-code page:
https://www.iso.org/iso-4217-currency-codes.html

Observed on 2026-11-12:
- ISO says it allows free-of-charge use of currency codes from ISO 4217.
- The same page says ISO publications and materials are copyright-protected and that use/reproduction requires written permission, except content made available through ISO Open Data under its applicable terms.
- The reviewed page does not establish whether this particular SIX-maintained List One XML/XLS dataset, its full curated structure, names, numeric codes, minor-unit fields, and update feed are covered by the free-of-charge code-use statement, the ISO Open Data exception, SIX terms, or a separate agreement.

The distinction between use of individual factual codes and reuse of the complete curated dataset must be confirmed, not assumed.

## 3. Official byte-capture attempt

Official SIX XML target:
https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml

On 2026-11-12, the official SIX page's List One XML link was followed. The retrieval interface refused the response because it returned `application/xml` (reported as unsupported content type). No byte-preserving artifact was returned to this workflow.

Therefore, this review has **not** captured:
- exact original bytes;
- byte length or SHA-256;
- response headers (including ETag/Last-Modified);
- authoritative publication/version timestamp embedded in the retrieved file;
- parser validation against the original byte stream.

This failed retrieval must not be represented as a successful download. The existing text-extraction reconnaissance and third-party mirror candidate remain non-authoritative for byte-integrity purposes.

## 4. Required written clarification

A written response from SIX (and, if needed, ISO) or qualified counsel should address the following exact intended uses:

1. Private internal download and retention of original List One XML bytes as an audit/evidence artifact.
2. Parsing and transformation into a minimal internal allowlist containing only factual fields needed for SWENETR: alphabetic code, numeric code, minor-unit digits, classification, and relevant effective/withdrawal data.
3. Internal use of those fields to validate merchant product prices and financial source snapshots in a commercial platform.
4. Display of individual currency codes, names and minor-unit digits to users.
5. Redistribution or exposure of the complete source-derived table, or any substantial part of it, through a public API, application bundle, export, or documentation.
6. Attribution requirements, update cadence, retention/deletion obligations, restrictions on derived datasets, and whether the source must be refreshed under a separate service agreement.

No answer to these questions is presumed by this memo.

## 5. Interim handling policy

Until the rights question is resolved:
- Keep source URL and authority references in documentation only.
- Do not commit or vendor the raw SIX XML/XLS files.
- Do not place a complete SIX-derived currency table in application code, migrations, public API or client bundle.
- Do not create or seed `currency_source_artifacts`, `currency_definition_releases`, or `currency_definitions` rows.
- Do not create EGP/2 or any other release, assign release IDs to existing rows, or activate currencies.
- A privately held candidate may be used only as a controlled parser test fixture after the applicable retention/legal conditions are reviewed; it is not operational authority.
- Preserve the current EGP-only product write behavior and all existing historical snapshots.

## 6. Next actions and exit evidence

| Action | Required evidence | Status |
|---|---|---|
| Obtain dataset-specific reuse clarification from SIX/ISO or qualified counsel | Written response addressing §4 use cases | OPEN |
| Retry official List One XML acquisition via a byte-preserving client/browser route | Exact original bytes plus retrieval URL/time and response metadata | OPEN |
| Compute and record SHA-256 and byte length from exact bytes | Reproducible local digest record | OPEN |
| Parse exact bytes and validate schema, row counts, classifications and EGP row | Parser version, validation report and row-level evidence | OPEN |
| Prepare narrowly scoped internal-source proposal | Exact included/excluded fields, licence basis, retention and update policy | BLOCKED by rights/evidence |
| Submit first release proposal for separate owner decision | Complete evidence packet and explicit release approval | NOT STARTED |

## 7. Decision boundary

This memo is a bounded public-source review, not a legal opinion, licence grant, release approval, or operational implementation. The D5 owner authorization permits continued evidence gathering and obtaining a written review; it does not waive any gate. Currency registry schema, migrations, source import, seed, release creation/activation, currency expansion, production data writes, and financial behavior changes remain unauthorized.


## 8. Official terms recheck — 2026-11-21 (material rights clarification)

This section supersedes the 2026-11-12 public-terms summary where it is incomplete. It does not provide legal clearance.

### 8.1 Current ISO licence agreement

Official ISO End Customer Licence Agreement:
https://www.iso.org/terms-conditions-licence-agreement.html

The currently published page states **Updated on 2026-05-29**. The relevant clauses materially narrow what can safely be inferred from the currency-code page's free-of-charge statement:

- §4 (lines 103–106 in the reviewed page) grants only the selected licence type; permitted use includes internal access/consultation/application, while reproduction, distribution, adaptation, incorporation, digital integration and derivative works are excluded unless separately authorized.
- §5 (lines 123–126) permits use of currency codes subject to the selected licence type, but prohibits posting, publishing, reselling, distributing or otherwise making codes or collections available on the Internet/public platforms beyond that licence.
- §6 (lines 129–149) specifically treats digital integration/embedding/structuring/transformation/operationalization in software, databases, data models, digital platforms and automated systems as requiring additional licence rights.
- §7 (lines 152–173) restricts commercial exploitation and AI/ML-related processing absent separate authorization.

The official ISO currency-code page still says free-of-charge use of ISO currency codes is allowed, while its footer says ISO publications/materials are copyright-protected and use/reproduction requires written permission, and links to the Open Data exception. These statements must be read together with the current licence agreement; they do **not** establish that the full List One XML, a derived structured table, or integration into SWENETR is automatically licensed.

### 8.2 Current SIX terms of use

Official SIX terms page:
https://www.six-group.com/en/services/legal/terms-and-conditions/terms-of-use.html

The current page says its website content is for personal/information purposes, disclaims accuracy/completeness/currentness guarantees, and states that the entire website content is copyright-protected; presentations, brochures, graphics, texts, designs and charts may not be reproduced, reused or used commercially. The page does not expressly classify the separately linked List One XML/XLS download or provide a dataset-specific reuse grant. SIX's official data-standards page continues to identify SIX as the ISO 4217 Maintenance Agency and to offer List One XLS/XML online free of charge. Availability and authority remain established; unrestricted reuse rights do not.

### 8.3 Current conclusion and stricter interim gate

The rights issue is now more concrete, not resolved. In particular, the current ISO agreement expressly names database/software integration and public-platform distribution as uses that may require additional licence rights. It remains uncertain whether and to what extent the agreement's definition of an ISO Publication governs the separately hosted SIX List One download, and how the free-of-charge use of individual code facts interacts with restrictions on the full structured collection. This requires a written dataset-specific answer from SIX/ISO or qualified legal counsel.

Until that answer exists, maintain the existing strict interim policy: no raw dataset vendoring, full-table seed, derived public API/client bundle, commercial redistribution, or registry activation. Do not process the source artifact through AI/ML systems under the ISO publication terms absent express permission. A future implementation should minimize its factual field set and document the legal basis for each field and use; minimization alone is not a substitute for permission.

### 8.4 Updated evidence links

- SIX authority and List One availability: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- SIX current Terms of Use: https://www.six-group.com/en/services/legal/terms-and-conditions/terms-of-use.html
- ISO 4217 code-use statement: https://www.iso.org/iso-4217-currency-codes.html
- ISO End Customer Licence Agreement (updated 2026-05-29): https://www.iso.org/terms-conditions-licence-agreement.html
- Official List One XML target (still rejected by the web retrieval interface as application/xml in this pass): https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml

**Evidence status:** official web pages inspected on 2026-11-21; XML bytes still not captured; no SHA-256 or response metadata exists for the original XML; no legal clearance; no registry release, schema, seed, migration or currency activation.