# Currency Registry — Immutable Release Schema Design

Date: 2026-11-21  
Branch: `docs/execution-control-index-20261120`  
Status: detailed additive schema proposal; no migration or runtime activation authorized by this document.

## 1. Design objective

Introduce a reproducible, versioned source of currency-definition facts without changing existing commerce or financial behavior until a separately approved release is activated. The accounting context remains the immutable tuple:

`(currency_code, currency_minor_digits, currency_definition_release_id)`

A code and exponent alone are insufficient because the same pair can occur in more than one reviewed release. A parsed file, imported release, or reviewed row is not automatically active.

## 2. Existing-state constraints

- Migration 0184 already adds `products.currency_minor_digits` and `orders.currency_minor_digits`, backfills the current EGP-only legacy path, and enforces product/order precision matching and immutability.
- Migration 0183 adds source exponent snapshots to Association minor-unit rewards, Association TAHAWY rewards and Referral Tree rewards. Migrations 0181/0182 preserve paired/source exponent equality.
- Those migrations do not add a release ID. Do not add a second exponent migration or weaken their guards.
- Current product creation remains EGP-only and still relies on its current two-digit writer contract. It must not be silently converted to a made-up release ID.
- Historical products, orders, allocations, claims, FX snapshots, gold quotes, reserves and descendants without a source-time release remain legacy-unknown. No current-release backfill.
- Commission policy is independent of currency-definition release identity. The sole active commission policy remains 2.5% of gross sale value with its approved 50/20/20/10 allocation. Currency work must not alter that logic.

## 3. Proposed immutable tables

Names below are proposals, not checked-in schema.

### 3.1 `currency_definition_releases`

One immutable header per reviewed source snapshot.

Required fields:
- `id TEXT PRIMARY KEY`: generated internal immutable release identity; never derived from display labels or reused.
- `registry_key TEXT NOT NULL`: e.g. `ISO4217_LIST_ONE`.
- `source_published_on TEXT NOT NULL`: date stated by source, distinct from retrieval and activation timestamps.
- `source_artifact_path TEXT NOT NULL`: repository-relative immutable artifact path.
- `source_artifact_sha256 TEXT NOT NULL`: 64 lowercase hex characters.
- `source_artifact_byte_length INTEGER NOT NULL CHECK (> 0)`.
- `parser_name TEXT NOT NULL`, `parser_version TEXT NOT NULL`.
- `normalization_version TEXT NOT NULL`: pins deterministic row interpretation.
- `created_at TEXT NOT NULL`: repository/database creation time, not source effective time.

The release row must not carry a mutable `active`, `enabled`, or `current` flag. A release header cannot be updated or deleted after insertion.

### 3.2 `currency_definitions`

One canonical definition per alphabetic code within a release.

Required fields:
- `release_id TEXT NOT NULL REFERENCES currency_definition_releases(id)`.
- `currency_code TEXT NOT NULL CHECK (currency_code GLOB '[A-Z][A-Z][A-Z]')`.
- `numeric_code TEXT NOT NULL CHECK (numeric_code GLOB '[0-9][0-9][0-9]')`.
- `currency_name TEXT NOT NULL`.
- `minor_digits INTEGER NULL CHECK (minor_digits IS NULL OR minor_digits BETWEEN 0 AND 4)`.
- `classification TEXT NOT NULL`: `ordinary_currency`, `fund`, `precious_metal`, `special_purpose`, `non_currency`, `precision_not_applicable`, or `precision_missing`.
- `source_row_count INTEGER NOT NULL CHECK (source_row_count > 0)`: number of source country/territory rows normalized into this code.
- `source_country_names_json TEXT NOT NULL`: deterministic sorted unique source names for traceability.

Primary/unique key: `(release_id, currency_code)`. Also enforce unique `(release_id, numeric_code)` unless a source-version review documents a justified exception. Release ID and all definition fields are immutable.

Important: `N.A.` and missing minor-unit values map to SQL NULL with different classification values. They must never be coerced to zero. A currency with zero minor digits is stored as integer 0 and remains distinguishable from NULL.

### 3.3 `currency_definition_purpose_policies`

Purpose-specific eligibility is separate from source classification.

Fields:
- `release_id`, `currency_code`, `purpose`.
- `eligibility` constrained to `eligible` or `excluded`.
- `reason_code` and `review_evidence_ref`.
- immutable creation metadata.

Primary key: `(release_id, currency_code, purpose)`. Purposes are a closed server-side enum, initially distinguishing at least `commerce_transaction`, `reporting_display`, `fx_source_display`, and `fx_target_display`. This table does not itself activate the release. A currency can be valid source data and still be excluded from a given SWENETR purpose.

No all-currency auto-enable. The first operational transaction allowlist remains explicitly reviewed and owner-approved; current product creation remains EGP-only until activation is separately authorized.

## 4. Append-only review and activation events

Use append-only event tables rather than mutable status columns.

### 4.1 `currency_definition_release_events`

- `event_id INTEGER PRIMARY KEY AUTOINCREMENT` to provide database ordering.
- `release_id` foreign key.
- `event_type`: `submitted`, `review_approved`, `review_rejected`, `suspended`, `retired`.
- `actor_user_id`, `reason_code`, `evidence_ref`, `idempotency_key`, `created_at`.
- unique idempotency key; no update/delete.

A release is review-approved only if the latest valid review event says so. Event insertion must validate actor authorization server-side; client-supplied actor IDs are never authoritative.

### 4.2 `currency_definition_activation_events`

- `event_id INTEGER PRIMARY KEY AUTOINCREMENT`.
- `purpose`: closed server-side enum.
- `release_id` foreign key.
- `action`: `activate` or `deactivate`.
- `approval_event_id INTEGER NULL REFERENCES currency_definition_release_events(event_id)`: required for `activate`, NULL for `deactivate`; binds activation to the exact approval evidence that existed when the event was written.
- `actor_user_id`, `reason_code`, `evidence_ref`, `idempotency_key`, `created_at`.
- unique idempotency key; no update/delete.

The current active release for a purpose is derived from the latest event for that purpose, and is valid only if it is an `activate` event and the referenced release has a valid review approval. The activation must reference the exact latest `review_approved` event for that release. If a release is suspended and later re-approved, its old activation event remains stale; a new explicit activation event is required. The event writer must serialize activation per purpose, reject stale expected-sequence values (CAS), reject unapproved releases, bind the exact approval event, and atomically append the event. A later release supersedes the prior active release for new writes only. Existing products/orders keep their pinned tuple.

Suspension/retirement must be represented as an event and affect new writes only; it must not invalidate historical tuple interpretation or rewrite old records. Whether an explicit deactivate event is required before a new activation is a release-policy decision to finalize before migration.

## 5. Resolver contract

The server-only resolver accepts a purpose and currency code; it does not accept a client-supplied release ID as authority.

It must:
1. Read the latest activation event for the requested purpose.
2. Require action `activate`, a valid approved release, and a non-suspended/non-retired state under the event policy.
3. Load the exact `(release_id, currency_code)` definition and purpose policy.
4. Require `classification = ordinary_currency`, `eligibility = eligible`, and a non-NULL exponent in the supported storage range.
5. Return the exact three-field tuple plus source provenance; otherwise fail closed.
6. Never fall back to `Intl`, ICU, hard-coded 2, the latest imported file, or a client-supplied release ID.

Historical read paths do not call the active resolver. They read the tuple stored on the original source or return explicit `legacy_unknown` context.

## 6. Migration order — do not collapse into one migration

1. **Registry schema only:** create immutable release, definition, purpose-policy, review-event and activation-event tables/triggers. No seed and no active event.
2. **Root tuple:** add nullable release IDs to product and order, extend 0184's current guards additively, and make new writes require a complete active tuple only after activation. Preserve legacy NULL rows.
3. **Allocation and descendants:** extend fulfillment/referral/Association/Transaction Referral/reserve/Surplus lineage; prefer exact immutable FK ancestry where provable, duplicate fields only where required for readback and trigger enforcement.
4. **FX and gold:** add separate source/target release identities to each immutable quote/conversion leg and exact retry payload.
5. **TAHAWY:** add source release to claims and source-family reversal equality; preserve arbitrary-precision TAHAWY units separately.
6. **Read models:** add release to every monetary grouping key, owner/merchant reports, exports and UI formatter context. Unknown legacy contexts remain explicit and cannot merge with verified values.
7. **Historical upgrade proof:** populated pre-registry fixtures and clean-install migration chain; assert every existing amount, currency, precision snapshot, status, timestamp, idempotency key and source link remains unchanged.
8. **Activation review:** only after all above, submit one exact release ID + purpose scope + tested SHA for explicit owner authorization. No merge/deploy/public enablement by implication.

## 7. Mandatory invariants

- Product → order → allocation → every descendant preserves one exact source tuple.
- Equal currency/exponent but different release IDs never merge in aggregate or replay equality.
- FX source and target releases are independent and never collapsed.
- Association paired minor/TAHAWY projections retain identical source tuple.
- TAHAWY claims and reversals inherit release identity from trusted source ancestry, not request payload.
- Existing immutable order snapshots and commission basis remain unchanged.
- Legacy NULL release IDs remain legacy-unknown; never backfill from current metadata.
- No currency-definition migration changes the 2.5% commission policy or the order lifecycle.
- Reporting FX remains display/comparison only; no settlement, payout, wallet credit, TAHAWY conversion or money movement is introduced.
- No migration weakens no-replace, append-only, conservation, idempotency, stock compare-and-swap, or terminal-state guards.

## 8. Current implementation status

- Raw source artifact and owner authorization are recorded in `data/reference/iso-4217/`.
- Offline validator is implemented and wired into CircleCI with pinned artifact hash/date; exact-head CI must pass before treating CI validation as proven.
- Current runtime registry resolver, registry tables, seed, release review/activation writer, and release-ID propagation are **not implemented**.
- No schema or production behavior is changed by this design document.


## 9A. Persistent event identity adapter contract — 2026-11-21

The pure resolver uses the neutral in-memory field name `sequence` for event identity. When the proposed SQLite schema is implemented, the storage adapter must map `currency_definition_release_events.event_id` to `releaseEvents[].sequence`, and `currency_definition_activation_events.event_id` to `activationEvents[].sequence`. The persisted `approval_event_id` foreign key must map directly to `activationEvents[].approvalEventSequence` and resolve to the exact release-event primary key.

These are identity mappings, not independently generated per-table counters, array positions, timestamps, or inferred ordering. The adapter must preserve the database primary-key values exactly, enforce the foreign key, and load complete event rows in a consistent read transaction. The resolver's latest-event ordering is valid only when these mapped IDs retain the database event ordering semantics specified by the schema. If the storage design changes to opaque IDs or another ordering mechanism, update the resolver contract before implementing the adapter; do not silently renumber events.

## 9. Pure resolver implementation checkpoint — 2026-11-21

The proposed server-loaded snapshot contract is implemented as a pure TypeScript resolver in `src/lib/commerce/currency-definition-registry.ts`. It validates release metadata, immutable definitions, purpose policies, review events and purpose-scoped activation events; requires the activation to reference the exact review-approval event; and requires a fresh activation after any later suspension/re-approval. It rejects stale/deactivated/unapproved releases, unsupported classifications, NULL precision, duplicate definitions, duplicate numeric mappings and malformed source dates. It has no database access, no `Intl` fallback, no seed data and no production call sites; product/order behavior is unchanged.

Activation rows now carry an `approvalEventSequence` reference to the exact release `review_approved` event (required for activate, NULL for deactivate). The resolver also checks that the referenced approval is still the latest release event; this prevents a prior activation from becoming effective again merely because a suspended release was re-approved later.

The module is a pure domain primitive only. It is not a registry storage adapter or activation writer. Bun tests are added separately and must pass in exact-head CircleCI before the module is considered verified.


### Exact-head verification — 2026-11-21

The resolver, validator, Python validator tests, CircleCI wiring, schema design and project index are included in commit `d6a65bbfcb91f1be3bfe64d83f7dfd784d204b35`. CircleCI `ci/circleci: verify` reports **success** on that exact SHA (2026-11-21T04:46:57Z). This is repository CI evidence only; no hosted D1 or production activation is claimed.


### Release-isolation test confirmation — 2026-11-21

The pure resolver regression suite now explicitly verifies that identical currency/exponent values from different release IDs remain separate under the existing money-group key. CircleCI verify succeeded on `e141fd4328d4cddc4aa8dcb5b2acc9c3b22d085a`. This is a pure contract test; it does not activate a registry or change production readers.


### Historical resolver boundary

The pure resolver module also exposes `resolveHistoricalCurrencyDefinition` for a persisted source tuple. It requires the exact release ID, a prior approval event, a prior activation event for the requested purpose, the exact immutable definition and an eligible purpose policy. It deliberately ignores the current activation pointer and current suspension/retirement state so superseded definitions continue to interpret existing records. It is read-only and must only receive release IDs loaded from trusted persisted source rows; it is not an authority for new writes.


## 10. Review-manifest candidate adapter — 2026-11-21

Added `src/lib/commerce/currency-definition-candidate.ts` with `parseCurrencyDefinitionReviewCandidate`. It validates the offline validator's manifest contract and normalizes the source fields into a typed review candidate. The candidate contains source artifact hash/length/publication date, normalization version, canonical code/name/numeric code, source precision, source classification, and row/country provenance.

The adapter deliberately does not return a registry release, a purpose policy, a release event, or an activation event. It has no DB dependency or production call site. It preserves zero precision distinctly from NULL, preserves out-of-policy source exponents without coercing them into the operational 0–4 range, and rejects any manifest that claims activation, seeding, release creation, count drift, duplicate codes, duplicate numeric mappings, malformed EGP provenance, invalid paths or accessor-backed properties.

Regression tests are in `tests/currency-definition-candidate.test.ts`. This closes the offline manifest-to-typed-review-candidate boundary only; it does not close registry storage, owner review, activation writer, migration, seed or production integration.


### Actual generated-manifest integration test — 2026-11-21

CircleCI now executes `scripts/test-currency-review-manifest-adapter.ts` immediately after generating and validating the actual pinned XML review manifest. This tests the real 178-definition manifest, including the 280 source-row reconciliation, against the typed candidate adapter. Unit fixtures additionally cover unassigned rows and malformed unassigned-row evidence. The adapter preserves source precision above four as a non-operational review fact and never emits an activation or purpose-eligibility decision.

The adapter, integration command and regression suite passed CircleCI `ci/circleci: verify` on exact commit `737eca6ecf30e06907abe3787c74e01153946d98` at 2026-11-21T05:03:44Z. No registry database rows, schema, activation or product/order behavior changed.


### Pinned-source manifest adapter verification — 2026-11-21

The actual-manifest integration script now asserts the exact repository-relative artifact path, SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`, byte length 47,491 and publication date 2026-09-17 before accepting the candidate. CircleCI verify succeeded on exact commit `1098720135e9602f8ce4860e320b9999460af14c` at 2026-11-21T05:04:55Z.


## 11. Populated precision-snapshot migration fixture — 2026-11-21

Added `tests/test_currency_precision_migration_upgrade.py`, a bounded populated pre-0183 fixture that executes the actual checked-in migrations 0183 and 0184 against legacy products, orders, Association minor/TAHAWY rewards and Referral Tree rewards. It asserts preservation of all pre-existing amount, currency, status, timestamp, product and stock fields; only the documented EGP precision snapshots are backfilled to 2. Non-EGP and mismatched order precision remain NULL; existing reward source precision remains NULL; new snapshots are immutable; unsupported non-EGP precision writes and orders lacking a source precision are rejected.

CircleCI runs this fixture with Python unittest discovery. Exact commit `0606523e8017fe54ca226ca2cc4ac00e10d6364b` passed `ci/circleci: verify` at 2026-11-21T05:06:54Z. This is a focused 0183/0184 populated migration contract test, not yet the complete all-migrations pre-registry upgrade fixture or hosted D1 evidence.


### Commission snapshot preservation added to populated upgrade fixture — 2026-11-21

The 0183/0184 populated migration fixture now also includes a pre-existing commission allocation snapshot and asserts that its gross commission basis, commission amount, 250-basis-point rate, `commission-rate-v2-250bp` rate version, `commission-split-v2-50-20-20-10` rule version and status remain byte-for-byte/value-for-value unchanged across the precision migrations. Exact commit `2ad511da4734f26ab74326d0bc072b5a9e844738` passed CircleCI verify at 2026-11-21T05:08:53Z. This guards the required separation between currency precision work and the sole active 2.5% commission policy.


### FX and TAHAWY aggregation snapshot preservation — 2026-11-21

The populated 0183/0184 fixture now also carries an existing immutable exchange-rate snapshot, a reporting conversion with both currency exponents and a TAHAWY aggregation claim with source amount/currency/precision. It asserts that all these rows remain unchanged across the precision migrations, alongside the product/order/reward and 250bp commission snapshots. Exact commit `11cd672fcfb8938cc678988d9c3b6b39b7ed4df2` passed CircleCI verify at 2026-11-21T05:11:45Z. The test is intentionally a preservation guard: it does not rewrite FX or aggregation precision, add release IDs, or authorize settlement.
\n\n### Full populated migration-tail FX/gold/TAHAWY lineage fixture — 2026-11-21

Extended the existing full migration-tail fixture in `tests/migration-historical-backfill.test.ts` (populated before migration 0078, then applied through the latest numbered migration) with an immutable EGP→USD exchange-rate snapshot, a reporting currency conversion, paired EGP/USD gold-reference price snapshots, a gold-reference conversion, and a TAHAWY aggregation claim carrying the exact FX snapshot metadata. Assertions verify the currency pair, both minor-unit exponents, rate snapshot identity, conversion rule versions, gold quote precision/effective instant, and claim FX source tuple survive the complete migration tail. The claim is seeded before migration 0074 and its source FX metadata matches the existing snapshot exactly.

Exact commit `b1ae76f097f0fc18ce847a2a5d4a577795f984ff` passed CircleCI verify at 2026-11-21T05:29:18Z. This materially expands populated-upgrade evidence across product/order, commission allocation, Association and Referral reward, TAHAWY claim, FX and gold lineage. It remains a curated fixture for selected financial source families, not proof that every currency-bearing table or production writer has been covered. Legacy source release IDs remain unknown; no registry schema, seed or activation was introduced.
