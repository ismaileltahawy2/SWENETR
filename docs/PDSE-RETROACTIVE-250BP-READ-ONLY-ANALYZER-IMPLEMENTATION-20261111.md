# PDSE — Retroactive 250bp Read-Only Analyzer Implementation — 2026-11-11

## Status

A pure deterministic analyzer is implemented. It consumes already-read, typed allocation pages and evidence/provenance classifications. It does not connect to D1/SQLite, execute SQL, scan production data, write financial rows, or expose an API/UI.

## Implementation

- Runtime module: `src/lib/commerce/retroactive-commission-readonly.ts`
- Analyzer: `analyzeRetroactiveCommissionPopulation({ pages, proof })`
- Initial implementation commit: `4ec75c3006943693048e8c3f77b1135862737556`
- Hardening commit: `8ec8f96e4407ca72ea315ff077b0f36895038731`
- Cursor/timestamp hardening commit: `2875289c5cbc3ac217e18c59aa7f5552ffeff567`
- Tests: `tests/retroactive-commission-readonly.test.ts`
- Initial test commit: `c8aa15699898624dcf492053e891def95f8748f2`
- Additional fail-closed test commit: `4411176f7ccc4d8edf5d7e8e098d765481b8e727`

The module:
1. Requires an explicit complete-scan proof, snapshot ID/time, exact expected/scanned row counts, page count, and first/last cursor.
2. Verifies contiguous page numbering and keyset cursor boundaries, strict row cursor monotonicity, unique allocation identity, valid allocation timestamps, and no empty intermediate pages.
3. Uses the existing BigInt-backed 250bp fee helper and largest-remainder 50/20/20/10 component helper; it does not introduce floating-point arithmetic.
4. Includes any rate, rate-version, or split-version mismatch in the candidate population. Fully current rows passed as controls are explicitly excluded.
5. Compares immutable order gross basis and currency to the allocation source.
6. Keeps unknown currency release provenance as `unverifiable`, even when raw minor-unit arithmetic is available. Proven mismatches take precedence; unresolved evidence remains visible as reason codes.
7. Keeps every difference in raw minor units and labels it not payable, not collectible, and not a balance.
8. Returns only classifications/counts and `financialActionAuthorized: false`; it has no persistence or mutation path.

## Test coverage

The dedicated tests cover:
- exact target 250bp arithmetic and four-way component conservation;
- exclusion of fully current allocations and inclusion of split-only mismatches;
- unknown currency release provenance;
- incomplete descendant evidence and currency/gross source mismatches;
- complete multi-page keyset traversal, duplicate allocation IDs, missing pages/count mismatch, invalid timestamps and empty intermediate pages;
- unsafe integer source amounts;
- incomplete snapshot proof;
- mismatch/unverifiable classification precedence.

Exact-commit CircleCI:
- Runtime implementation `4ec75c3...`: success.
- Provenance classification hardening `8ec8f96...`: success.
- Cursor/timestamp hardening `2875289...`: success.
- Initial analyzer tests `c8aa156...`: success.
- Additional fail-closed tests `4411176...`: pending at the time this document was written; refresh the exact head before marking this final test increment green.

## Explicit limitations and next gates

- No authoritative allocation page query or child-evidence SQL adapter is implemented.
- No production or hosted D1 snapshot scan was run.
- The analyzer trusts its typed adapter input for the correctness of descendant-family evidence and currency release resolution; it does not prove that source tables were fully read.
- The P0-A currency-definition release/provenance gap remains open. Historical rows without authenticated source-time precision must remain `unverifiable`.
- Payment collection, refunds, chargebacks, disputes, buyer liability, beneficiary eligibility, Project destination, TAHAWY recipient/disposition, funding and any append-only compensation remain separate unresolved gates.
- No historical amount was calculated from production data, and no ledger, reserve, reward, order, balance, policy state, deployment or public site was changed.

## Next safe sequence

1. Complete the exact source-family schema/query inventory and identify a first-primary snapshot mechanism that can be proven for all pages.
2. Resolve the currency release provenance source or explicitly classify legacy rows as unknown.
3. Build an injected read-only page adapter with deterministic keyset pagination and descendant evidence completeness; keep it disconnected from write APIs.
4. Add query-adapter tests for each child family and stable snapshot/page proof.
5. Review the read-only output and unresolved cohorts before any owner decision on funding or liabilities.
