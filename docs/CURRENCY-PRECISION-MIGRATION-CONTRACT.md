# Currency Precision — Coordinated Migration Contract

**Status:** DESIGN DRAFT — not an implementation authorization  
**Design checkpoint:** 2026-11-04  
**Target workstream:** PR #72, subject to owner approval and repository review  
**Evidence baseline:** `0f19eae9b0fc9ddce8711d6a191e10a4bc4848e0`

## 1. Purpose and hard boundaries

Establish reproducible currency precision provenance for every monetary fact, from product price through order, commission allocation, every financial descendant, FX reporting conversion, TAHAWY claim/reversal, read model, and display.

This contract is a design specification only. It does not:
- select or activate a currency release;
- certify SIX source bytes or create a SHA-256 evidence package;
- backfill historical rows;
- change commission rates or split policy;
- enable settlement FX, payouts, refunds, chargebacks, wallet credit, TAHAWY issuance, SWENETR minting, or live-currency movement;
- authorize a merge or deployment.

Existing product-price edits affect new orders only. Existing orders and descendants retain their source-time financial snapshots. No historical amount may be reinterpreted by current registry data.

## 2. Immutable currency definition model

Separate three concepts:

1. **Source artifact** — original source bytes plus retrieval metadata, source URL, ETag/Last-Modified where supplied, retrieval timestamp, content type, byte length, SHA-256, parser/importer version, and validation report.
2. **Registry release** — immutable, internally reviewed release assembled from a source artifact. It has a unique release ID, source artifact reference, schema/parser version, created/reviewed/approved timestamps, effective interval, and lifecycle state. Activation is a separate owner action and must be append-only/auditable.
3. **Currency definition row** — release-scoped code, numeric code, canonical name, minor-unit digits, inclusion/exclusion classification, source-row identity, and row-level review evidence. A code's definition is unique within a release. Non-currency entries (funds, precious metals, special-purpose codes, N.A. values) must not be eligible for activation as ordinary currencies.

No mutation of an activated release or its currency rows. A correction requires a new release and a new explicit activation decision. A source update must never silently update existing internal definitions or existing financial records.

### Proposed logical entities (names are illustrative)

- `currency_source_artifacts`: immutable evidence metadata and content hash; binary artifact must be acquired and hashed before a release can claim raw-source integrity.
- `currency_registry_releases`: immutable release metadata, source artifact link, parser version, approval evidence, effective interval, and separately recorded activation event.
- `currency_definitions`: release ID, ISO code, numeric code, display name, minor digits, classification/eligibility, source row locator, and review status.
- `currency_registry_activation_events`: append-only owner action recording activation/deactivation, actor, timestamp, selected release, reason, and evidence reference. No automatic activation on import.

The internal registry is the runtime authority only after the release has passed evidence review and explicit activation. SIX Group is the approved external evidence source, not the runtime database and not an automatic update mechanism. The currently observed XML extraction is normalized text, not original bytes; it is insufficient to create a hash-verified artifact or release.

## 3. Canonical source-time precision tuple

Every newly created financial source fact must preserve this tuple atomically:

`currency` + `currency_minor_digits` + `currency_definition_release_id`

The release ID must resolve to exactly one eligible definition for the same currency and digits. Store the tuple as a snapshot on the source record; do not resolve it dynamically during future reads.

For child financial rows, copy the parent's tuple exactly. A child cannot choose a newer definition release merely because the current registry changed. A mismatch or missing parent tuple rejects the operation.

### Source hierarchy

- Product creation: server resolves the selected, active definition and persists the product's current tuple alongside `price_minor`.
- Order creation: copies the exact product tuple into the immutable order snapshot in the same transaction as price, quantity, total, and stock compare-and-swap.
- Commission allocation: copies the exact order tuple in the fulfillment transaction with gross, fee, component amounts, rate basis points/version, split rule version, and TAHAWY snapshots.
- Financial descendants: copy the exact allocation tuple; no independent registry lookup.
- FX reporting conversion: source tuple comes from the referenced immutable order/allocation; target tuple comes from an explicitly approved target definition release evidenced by the rate snapshot. Both tuples participate in conversion identity and replay equality.

## 4. Propagation matrix

| Layer | Records requiring the tuple | Required integrity condition |
|---|---|---|
| Catalog | `products` | New/updated price uses one active, eligible definition; update changes future order terms only |
| Sale | `orders` | Atomic copy of product tuple; allocated order snapshot immutable |
| Commission | `commission_allocations` | Exact copy of order tuple; rate version and split version remain separate |
| Association | `association_pool_rewards`, `association_reward_tahawy` | Exact copy of allocation tuple; eligibility/canonical product guards retained |
| Reserves | `commission_reserves`, `commission_referral_reserve_balances` | Exact allocation tuple; reserve identity and terminal-state guards retained |
| Surplus | `budget_surplus_entries`, `budget_surplus_tahawy_entries` | Exact allocation tuple; existing bucket caps/conservation retained |
| Referral | `referral_tree_rewards`, `transaction_referral_rewards`, `referral_tree_reward_path_contributions` | Exact allocation tuple; beneficiary, ancestry, route, target and role evidence retained |
| Referral settlement | `commission_referral_settlements`, `commission_reserve_reclassifications`, `commission_referral_settlement_audit_events` | Exact allocation tuple; source/destination conservation and audit-before-commit remain enforced |
| TAHAWY | `commission_component_accruals`, `association_reward_tahawy`, `tahawy_aggregation_book_entries` | Source currency tuple retained in addition to exact TAHAWY strings; reversal matches every original field |
| FX | `exchange_rate_snapshots`, `currency_conversions` | Source and target definition release IDs/digits bound to snapshot; settlement purpose remains rejected |
| Read models | Owner, merchant, customer, reporting, dashboard queries | Return tuple and verification state; never infer digits from Intl/ICU |
| UI | Every money formatter/table/chart/export | Format only from a verified tuple; legacy unknown values visibly marked unverified |

The list is a minimum schema target derived from reviewed migrations. Before implementation, run a repository-wide table/column and writer/call-site audit, including less obvious ledger, reconciliation, reporting, audit, and API projection tables. Any additional monetary descendant must be added to this matrix before migration approval.

## 5. Legacy rows and historical compatibility

- Existing rows with absent precision or release ID remain `legacy_unverified`; do not assign EGP/2, `egp-v1`, current SIX values, or current Intl/ICU results without independently verifiable source-time evidence.
- Historical values remain byte-for-byte and amount-for-amount unchanged. No amount recalculation, currency conversion, rate recomputation, or silent rounding.
- A legacy record can remain visible to an authorized reader with an explicit warning that its precision provenance is unverified.
- Any operation requiring interpretation or arithmetic across the uncertain monetary value must fail closed: TAHAWY claims, FX conversion/reporting where precision matters, settlement/reclassification, reversal/compensation, payout, and aggregate totals whose unit cannot be established.
- Historical migrations and fixtures must remain faithful. Do not mass-edit old fixtures to populate the new tuple; create separate fixture classes for verified new rows and unverified legacy rows.
- A future evidence-backed historical correction must be a separately reviewed, append-only correction record with source evidence, actor, reason, and exact scope. It is not part of this migration.

## 6. Database guards and writer transaction requirements

For every child table, add insert/update guards that require:
- parent exists and has a complete verified tuple;
- child currency, digits, and release ID equal parent values exactly;
- parent order/allocation identity, amount bounds, component cap, route/beneficiary evidence, and status rules remain valid;
- immutable financial facts cannot be rewritten or deleted;
- compensating entries exactly reference and match the original tuple and source identity.

For product → order creation, precision tuple copy must be in the same atomic write as stock compare-and-swap. A concurrent product price/currency/definition change must reject the order without consuming stock.

For order → commission allocation, fulfillment must atomically write allocation tuple and exact component accrual snapshots. Replay/readback must compare all fields, including precision release ID.

For referral settlement, preserve the existing preparing → committed protocol, append-only reclassification ledger, actor audit event, conservation checks, route snapshot, ancestry snapshot, role evidence, and idempotency identity. Add tuple comparisons; do not relax existing gates.

For FX, persist both source and target tuples. Include both release IDs in canonical payload equality, duplicate detection, readback, and audit. Do not enable `settlement` purpose; current reporting/comparison allow-list and settlement fail-closed guard remain.

TAHAWY amount strings remain exact decimal-free text and use BigInt/string arithmetic. Do not use SQLite `SUM` or JavaScript `Number` for TAHAWY quantities. Minor-unit aggregation must separately prove integer range and overflow behavior; include release ID in every grouping key.

## 7. Read model and presentation contract

All financial query results must return:
- amount in its stored exact representation;
- currency code;
- minor-unit digits;
- definition release ID;
- provenance status (`verified` / `legacy_unverified` / `invalid`);
- source ledger/reference identity.

No formatter may infer digits from `Intl.NumberFormat`, hard-code 2, or silently default missing fields. A verified record uses the saved exponent and release. An unverified legacy record must show its raw amount/currency with an explicit precision warning and must not be presented as a fully interpreted total in precision-dependent contexts.

Owner/merchant/dashboard aggregation keys include currency + digits + release ID + relevant bucket/component. Never sum across differing releases merely because currency code and exponent match. Keep TAHAWY aggregation exact and segregated by its complete source context.

## 8. Migration sequence — gated, additive, no partial rollout

**Stage 0 — evidence closure (no schema changes).**
- Complete exhaustive inventory of monetary tables, all writers, read models, triggers, retries, API endpoints, and fixtures.
- Confirm the exact source artifact bytes and SHA-256; validate schema, row counts, currency classification, and EGP row evidence.
- Finalize registry lifecycle, source license/update policy, activation authority, and legal/accounting review.

**Stage 1 — registry schema only (after explicit owner approval).**
- Add artifact/release/definition/activation-event structures and strict immutable guards.
- Do not seed/activate currencies in the same step.
- Test clean install, upgrade from populated database, duplicate codes, invalid classification, immutable release, unauthorized activation, and rollback behavior.

**Stage 2 — source tuple writers (after registry release separately reviewed and activated).**
- Update product creation/edit and order creation together.
- Update fulfillment allocation writer and exact retry/readback.
- Add worker/D1 tests for concurrent product edits, stale snapshots, stock conservation, fulfillment replay, and transaction rollback.

**Stage 3 — every financial descendant (single coordinated migration/writer set).**
- Add tuple columns to all descendants in the propagation matrix.
- Update all writer batches, insert/update guards, settlement reclassification, compensation/reversal, idempotency and audit payloads.
- Do not enable a mixed deployment where some descendants accept missing tuple data.
- Add populated migration tests preserving all old values and statuses.

**Stage 4 — FX, TAHAWY and read models.**
- Add source/target release IDs to reporting conversion and rate snapshot contracts as applicable.
- Add TAHAWY source release ID to aggregation claims and exact reversal equality.
- Update owner/merchant/customer/reporting projections and all money formatters.
- Preserve settlement FX, payouts, live currency movement, and SWENETR issuance as disabled.

**Stage 5 — activation review and controlled release.**
- Require exact-head tests, D1/Worker parity, migration dry-run, backup/rollback evidence, audit review, financial/legal review, security review, and explicit owner approval.
- Activation is a separate explicit action; source publication alone never activates a release.
- No public deployment or production migration without explicit owner command.

## 9. Required test matrix

1. Verified EGP definition release with two minor digits; other supported currency examples with 0/3/4 digits from an approved release.
2. Unsupported currency, non-currency ISO entry, excluded code, absent release, inactive release, duplicate code, and currency/digits mismatch.
3. Immutable release/definition and append-only activation audit; unauthorized activation rejected.
4. Product writer rejects client-supplied digits/release overrides; server-selected tuple persisted.
5. Order copies exact product tuple; product edit affects only new orders; concurrent price/currency/release change rejects stale order without stock loss.
6. Allocation copies order tuple; rate version and split version remain independent; replay compares full tuple.
7. Every Association/reserve/surplus/referral/settlement/path child inherits exact allocation tuple; NULL/mismatch rejected.
8. Referral settlement conservation, audit-before-commit, role/ancestry snapshots, retry identity, partial reversal and compensation compare full tuple.
9. TAHAWY component/Association/surplus and aggregation claim/reversal preserve exact strings and source release ID; different releases with same currency/exponent remain separate; no float coercion.
10. FX source/target releases bind to immutable snapshots; exact retry/readback; changed source or target release conflicts; settlement purpose rejected.
11. Legacy rows remain NULL/unverified, visible with warnings, excluded from precision-dependent operations; no fabricated backfill.
12. Read models and UI never use Intl-derived precision or default 2; totals/grouping separate release IDs.
13. SQLite and actual Worker/D1 tests, clean install and populated upgrade, concurrency, rollback, retry after ambiguous acknowledgement, integer bounds, and exact-head CI.

## 10. Approval gates and current decision

The following remain **not approved for implementation**:
- registry DDL/seed/release activation;
- any historical backfill;
- product/order/allocation schema changes;
- financial-descendant schema/writer changes;
- FX source/target version schema changes;
- TAHAWY claim/reversal changes;
- read-model/UI formatter changes.

The next work is to close Stage 0 evidence and writer inventory, then present a single migration plan with exact file list and dependency order for owner review. A green CI status on a documentation commit is not evidence that this design or any future financial migration is implemented or tested.


## Stage 0 evidence checkpoint — SIX XML reconnaissance (2026-11-05)

The official SIX List One and List Three URLs were reachable through an official-origin text extraction. The returned decoded text had an XML declaration and a closed `iso_4217` root for both documents. List One exposed the `ccytbl` / `ccyntry` hierarchy and 280 row-opening tags; its EGP entry was Egyptian Pound / numeric code 818 / `ccymnrunts=2`. List Three exposed the `hstrcccytbl` / `hstrcccyntry` hierarchy, 169 row-opening tags, and historical withdrawal-date fields.

This is reconnaissance evidence only. The extraction did not expose original response bytes or a byte-preserving artifact handle. Character counts from extracted text are not byte lengths; row-opening-tag counts are not yet parser-validated record counts. No SHA-256, response headers, authoritative retrieval timestamp, published-version date, or full schema validation was captured. Therefore **Stage 0 remains open** and no artifact is eligible for vendoring, release creation, seed, or activation.

### Required byte-preserving acquisition acceptance

For each official XML URL independently, retain:

1. Original downloaded bytes without opening and re-saving the file; exact source URL and final URL.
2. UTC retrieval timestamp and available HTTP metadata (`Content-Type`, `Content-Length`, `ETag`, `Last-Modified`, and status); missing headers must be recorded as missing, not inferred.
3. Exact byte length and SHA-256 computed from the retained original bytes.
4. XML parser name/version; successful well-formedness parse; root and expected table/row element names; parser-derived row count; duplicate/empty code checks where applicable; and a report of rows lacking minor-unit digits or classified as funds/precious metals/other.
5. EGP evidence captured from the parsed List One row, cross-checked against the extracted-text reconnaissance only as a sanity check.
6. A separate licensing/reuse assessment before committing or redistributing source data.

The List One and List Three artifacts must be independently identified and hashed; one file's checksum or retrieval metadata must never be reused for the other. A text extraction, browser-rendered preview, or copied XML snippet does not satisfy this gate.

**No implementation authorization follows from this checkpoint.** Registry DDL, source tuple columns, product/order/allocation changes, descendant writers, historical backfill, FX/TAHAWY behavior, currency enablement, merge, deployment, and financial movement remain separately gated as stated above.


## Fulfillment-to-allocation precision lineage checkpoint — 2026-11-05 01:00Z

**Scope:** static inspection of `updateOrderStatus(... fulfilled)` in `src/lib/api/commerce.functions.ts`, `calculateFixedCommissionComponents` in `src/lib/commerce/commission-allocation.ts`, and `executeFulfillmentBatchWithRecovery` in `src/lib/commerce/fulfillment-batch-recovery.ts` at the PR branch. No production code or migration changed.

### Confirmed write sequence

- Fulfillment reads the accepted order's `commission_basis_minor` and `currency`, calculates the current 250bp commission, then applies `calculateFixedCommissionComponents` using largest-remainder apportionment for the four-component `50/20/20/10` split. The split helper conserves the commission amount exactly. Historical `calculateCommissionAllocation` remains a deprecated 100bp / 50-40-10 compatibility helper; it must not be conflated with the current allocation path.
- The `commission_allocations` insert persists currency, gross/commission/component minor amounts, TAHAWY component snapshots, commission rule version, commission rate basis points/version, and order/allocation identity. It does not persist currency minor digits or currency-definition release ID.
- The same fulfillment batch writes the four component TAHAWY accrual rows and the referral reserve; Association rewards/reserves/surplus and route fulfillment evidence are added to the same ordered batch. The amount-bearing rows carry currency and/or allocation identity but no immutable precision tuple.
- Fulfillment recovery performs primary readback of the allocation, four component accruals, referral and Association conservation, and route evidence. It cannot establish a currency-definition fact that the root order/allocation did not persist. A recovered batch must not be described as precision-verified merely because its current financial invariants pass.
- `executeFulfillmentBatchWithRecovery` retries referral settlement only after readback proves the fulfillment evidence complete. Any future tuple must be included in that complete readback predicate before a recovered settlement can proceed.

### Required coordinated write/readback changes after approval

1. Load the exact immutable tuple from the fulfilled order and require it to match the accepted product/order snapshot before calculating or inserting the allocation.
2. Persist the tuple on `commission_allocations`; enforce order/allocation equality and immutability in database guards.
3. Copy the tuple to all amount-bearing fulfillment descendants: component accruals, reserves, Association rewards, Association reserve/surplus, referral reserve and any minor-unit Budget Surplus row. Identity-only route evidence should remain linked to the allocation and need not duplicate monetary precision unless it stores an amount.
4. Add tuple equality to the fulfillment commit sentinel and every primary recovery/replay projection. Missing legacy precision must stop a new precision-dependent allocation; do not infer it from `currency`, `Intl`, or the current ICU version.
5. Keep the commission rate snapshot (`commission_rate_basis_points` / `commission_rate_version`) distinct from the currency definition tuple. They answer different provenance questions and both must remain immutable.
6. Acceptance coverage must execute the actual Worker/D1 fulfillment batch against a populated migration-upgraded database, including mismatched product/order/allocation tuples, NULL legacy precision, all descendant mismatches, rollback at each batch boundary, and lost-acknowledgement recovery. Single-connection SQLite helper tests do not establish hosted D1 concurrency or batch semantics.

**Disposition:** this confirms the first missing link in the executable lineage: product → order → allocation → fulfillment descendants. The four-component split helper's arithmetic is exact, but that does not supply currency precision provenance. No migration, code, financial row, commission allocation, reserve, claim, payout, or deployment was changed in this checkpoint.
