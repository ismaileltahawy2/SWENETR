# SWENETR / PDSE — P0-A Owner Decision Packet

**Date:** 2026-11-12  
**Branch:** `docs/parallel-development-engine-20261110`  
**Status:** Prepared for owner intervention; no decision is assumed by this document.

## Purpose

Consolidate the specific owner decisions that block the next operational implementation slice. The architecture direction—immutable currency-definition provenance propagated from monetary roots through descendants and read models—is already approved. This packet does not reopen that direction and does not authorize code, schema, migration, seed, registry activation, financial writes, merge or deployment.

## Evidence baseline

- Product creation is currently EGP-only. Product/order precision is persisted and immutable where supported, but neither stores `currency_definition_release_id`.
- Commission allocations are immutably linked to orders. Their descendants can recover numeric precision only through an exact validated parent chain; release identity is absent.
- Association and Referral Tree source entitlements now carry immutable nullable precision. Historical NULL remains unknown.
- TAHAWY aggregation claim/replay/readback/reversal/account read lacks release identity. Non-empty legacy account books fail closed.
- Reporting/comparison FX conversion validates source precision against the order, but target precision is runtime Intl-derived; neither endpoint has a persisted currency-definition release ID.
- The shared `MoneyAmountDTO` and grouping/formatting rules remain a draft. The UI surface contract is also draft.
- The official SIX page reconfirms the Maintenance Agency role and current List One XLS/XML links. Official XML bytes were not captured in the latest pass; no current official-origin SHA-256 is available. Free online availability and ISO's free use of code facts do not settle full-file/derived-dataset redistribution rights.
- Current CircleCI status for the branch's latest documentation commit is pending; hosted D1 acceptance is not closed.

## Recommended decisions for owner review

### D1 — Canonical legacy provenance state

**Recommendation:** use one persisted/API value, `legacy_unknown`, for historical rows whose source-time precision or release cannot be proven. Do not retain `legacy_unverified` as a second state for the same meaning. Keep row-level reason metadata separate (for example, missing precision versus missing release) rather than multiplying top-level statuses.

**Owner decision needed:** approve `legacy_unknown` as the single canonical persisted/API state, or specify the preferred single label.

### D2 — Registry artifact evidence storage

**Recommendation:** normalize source artifact metadata into a dedicated immutable `currency_source_artifacts` record referenced by each `currency_definition_releases` row. Store retrieval URL/time, exact byte length, SHA-256, media type, source version/publication context, parser identity/version, and legal-use review reference. Keep raw source bytes outside the application repository until rights and retention are approved; the record may reference a controlled evidence location.

**Owner decision needed:** approve a separate artifact-evidence record, or choose embedded immutable artifact metadata on the release row. This is a schema design choice only; no table is created by this packet.

### D3 — Release lifecycle event semantics

**Recommendation:** keep release facts immutable and record review, approval, activation, suspension, reinstatement, supersession and revocation as append-only events with actor, capability, reason, evidence reference, idempotency key and effective timestamp. Preserve the already approved policy: a listing remains pinned to its release after supersession; only explicit effective suspension blocks future orders; historical orders and descendants never change. Reinstatement must be a new event, not mutation of the prior suspension.

**Owner decision needed:** approve this event vocabulary and event-sourced effective-state model, or identify any missing/forbidden event. Exact concurrency/sequence implementation remains a later technical design gate.

### D4 — Shared monetary read contract

**Recommendation:** approve the current draft's central rules:

- Exact integer minor-unit amounts serialized as base-10 strings; no unsafe JavaScript `Number` conversion or SQLite REAL fallback.
- A known amount carries currency, persisted `minorDigits`, and release ID once available; until then, provenance is explicitly incomplete rather than fabricated.
- Unknown legacy amounts remain separate and visibly unknown; no default two digits and no current-Intl inference for historical formatting.
- Aggregate keys include currency + minorDigits + release ID + ledger bucket where applicable. Distinct releases never net together even when code and precision match.
- TAHAWY remains its own exact decimal-string/BigInt unit domain and is never formatted or summed as live-currency minor units.
- SQLite signed-64-bit aggregate overflow and JavaScript safe-integer overflow fail closed.
- One shared DTO/formatter contract drives API, storefront, merchant dashboard, owner ledger and future exports; no route-specific money scaling.

**Owner decision needed:** approve the shared monetary contract draft as the implementation baseline, or provide corrections before DTO/API/UI work begins.

### D5 — SIX source-use gate

**Recommendation:** retain SIX List One as the factual authority already selected, but do not vendor or seed its complete XML or derived full table until written legal/use review clarifies internal storage, transformation, display, commercial use and redistribution. The official XML must also be captured byte-for-byte from SIX with retrieval metadata and SHA-256 before any release proposal is considered.

**Owner action needed:** authorize obtaining the required legal/use review and a fresh official-origin artifact capture. This is not a request to activate a registry release.

## What remains blocked until these decisions

1. Currency registry schema/migration and trusted lookup implementation.
2. Product/order release-ID propagation and release-aware stock CAS/replay.
3. Allocation/descendant/Association/Referral Tree/TAHAWY/FX release propagation.
4. Shared monetary DTO, API read-model grouping and exact aggregate implementation.
5. Storefront, merchant dashboard and owner UI formatter migration.
6. Consumer-map prerequisite assignments and PDSE contract freeze for FIN/API/UI consumers.

## What can continue without owner intervention

- Read-only source and migration reconciliation.
- Test-matrix preparation and stale-document correction.
- PDSE source-evidence inventory and bounded consumer source review.
- CI status observation for exact commits; no repeated CI run without new source changes.
- Non-financial design exploration kept separate from production source.

## Safety boundary

No decision is implied by the existence of this packet. No registry release, currency row, schema, migration, runtime writer, DTO, UI, historical backfill, FX settlement, TAHAWY issuance, cash conversion, payout, reserve release, production D1 write, merge or deployment has been authorized or performed.