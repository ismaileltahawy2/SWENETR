# ISO 4217 List One — source artifact

The original List One XML snapshot is stored at `list-one.xml` in this directory.

- Source authority: SIX Group, ISO 4217 Maintenance Agency
- Official List One XML endpoint: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
- Embedded source publication date: 2026-09-17
- Artifact byte length: 47,491
- SHA-256: `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`
- Git blob SHA-1: `1b8df1bec436592b955286d4e39c72518be9e444`
- Encoding/line endings: UTF-8; original CRLF line endings preserved

## Owner authorization

On 2026-11-21, the project owner explicitly directed that this raw file be added to the SWENETR repository and accepted legal responsibility for its inclusion. The owner stated that the file was downloaded from the specialist official site, was offered free of charge, and that republication, use and commercial integration are permitted under applicable intellectual-property law. This records the owner's instruction and responsibility statement; it is not an independent legal opinion or a representation that SIX has issued a separate licence to SWENETR.

## Integrity and operational scope

The committed Git blob hash was checked against a Git blob hash recomputed from the original uploaded file bytes; they match, confirming byte-for-byte preservation. The SHA-256 identifies the exact artifact bytes.

This file is source evidence for the future immutable SWENETR currency-definition registry. Its presence does not itself create or activate a registry release, seed production currency definitions, enable additional transaction currencies, change existing EGP product/order snapshots, or authorize FX settlement, payouts, TAHAWY cash settlement, or other money movement. Those are separate technical and owner-controlled release decisions.

Do not edit or normalize this source file. A newer upstream publication must be added as a separate immutable artifact with its own retrieval metadata and checksum.

## Offline validation

Run the repository's inspection-only validator:

```bash
python scripts/validate-iso4217-list-one.py data/reference/iso-4217/list-one.xml --expected-sha256 33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff --expected-publication-date 2026-09-17
```

The validator rejects DTD/entity declarations, malformed XML/rows, duplicate field names, conflicting repeated currency definitions, and an unexpected EGP definition. It reports candidate rows for review while excluding funds, precious-metal/special-purpose codes, N.A. precision, and missing metadata. A candidate is not an enabled transaction currency. The tool performs no database writes or registry activation.

## Deterministic review manifest

The CircleCI verify job runs the offline validator with the pinned source SHA-256 and publication date, and stores the generated `list-one-review-manifest.json` as a build artifact. The manifest is normalized to one row per distinct alphabetic currency code and records numeric code, name, minor digits (NULL for N.A./missing), source classification, source country/territory rows and review-candidate status. It explicitly sets all `eligible_for_commerce` values to false and records that no release, database seed or activation occurred. The generated manifest is a review artifact, not an operational allowlist.
