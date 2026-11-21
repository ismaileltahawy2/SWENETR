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
| Reserves | `commission_reserves` (monetary base table); `commission_referral_reserve_balances` (derived SQL view) | Reserve amount inherits currency/precision through `allocation_id`; the view must project the same parent tuple without storing duplicate facts |
| Surplus | `budget_surplus_entries`, `budget_surplus_tahawy_entries` | Exact allocation tuple; existing bucket caps/conservation retained |
| Referral | `referral_tree_rewards`, `transaction_referral_rewards`, `referral_tree_reward_path_contributions` (monetary aggregate/evidence); `transaction_referral_reward_route_participants` (amount-free route evidence) | Monetary rows match the allocation tuple; route-role rows remain linked to exact reward/settlement/allocation identity without synthetic precision fields |
| Referral settlement | `commission_referral_settlements`, `commission_reserve_reclassifications` (monetary/header records); `commission_referral_settlement_audit_events` (amount-free audit) | Settlement/reclassification must match the allocation tuple; audit events retain immutable settlement/allocation/order/actor linkage and do not need synthetic precision columns |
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


## Database-guard review — TAHAWY claim and source reversal — 2026-11-05 01:03Z

**Scope:** static inspection of `migrations/0072_tahawy_aggregation_book.sql`, `migrations/0079_tahawy_source_reversal_requires_compensation.sql`, and PR migration `migrations/0152_tahawy_aggregation_claim_requires_exact_held_beneficiary.sql`. No migration changed in this review.

### Existing guarantees confirmed

- Migration 0072 makes aggregation entries immutable and non-deletable; claim source identity is unique; one full reversal row may compensate a claim; reversal evidence must match the original claim's account, route, source identity, TAHAWY amount, source amount, currency, minor digits and FX snapshot context.
- Migration 0079 blocks referral cancellation/reversal and Association reversal while a claim lacks its compensating reversal.
- Migration 0152 replaces the permissive claim-source check and requires exact source family, beneficiary/account and `held` source status.

### Precision-provenance gap in the guards

- The aggregation book stores `source_currency` and `source_minor_digits`, but no immutable `source_currency_definition_version` (or release ID).
- The 0072 reversal-match trigger compares `source_currency` and `source_minor_digits`, but cannot compare the missing release ID. Two different definition releases with the same code/exponent are indistinguishable in the book.
- The 0152 held-source trigger validates source identity and status only. It does not verify that the claimed `source_currency`/`source_minor_digits` match the source entitlement's exact order/allocation, and it cannot verify a definition release.
- The 0079 terminal-state guards check presence of a compensating row, while the exact compensation equality is enforced separately by 0072. Any future precision release field must be included in that same immutable equality predicate; otherwise a reversal could change provenance while preserving amount and currency.
- Because the current production source entitlement rows and claims lack a complete immutable precision tuple, the database cannot safely reconstruct one at claim time. This is not a reason to backfill from `Intl` or ISO code defaults.

### Coordinated database requirements

1. Add a nullable release-ID column to the aggregation book only as part of the approved coordinated schema plan; retain NULL as explicitly unknown for historical entries.
2. Add exact precision tuple fields to source entitlement/allocation lineage and validate the claim against the exact source allocation, not merely the reward's status/beneficiary.
3. Extend claim insert guards to reject new precision-dependent claims if any tuple member is absent or inconsistent.
4. Extend reversal-match equality to include the release ID and all tuple members; keep old rows immutable and do not manufacture historical provenance.
5. Preserve 0079's transaction ordering: append exact compensating evidence before terminal source transition in the same transaction.
6. Add migration-level tests for NULL legacy source, mismatched currency, exponent and release, exact reversal, changed-release reversal, held-source identity mismatch, and source terminal transition atomicity.

**Disposition:** database trigger review only. This identifies missing enforcement; it does not authorize altering migrations or handlers. No claims, rewards, reversals, balances, payouts or production schema were changed.


## Financial descendant migration guard audit — 2026-11-05 01:11Z

Static re-read of the exact branch migrations `0063_budget_surplus_unearned_commission.sql`, `0081_budget_surplus_exact_safe_integer.sql`, `0104_budget_surplus_referral_share_conservation.sql`, `0148_referral_tree_path_contributions.sql`, `0150_transaction_referral_target_and_route_roles.sql`, and `0151_commission_rate_250bp_versioned.sql` establishes:

- Budget Surplus entries reference `commission_allocations`, enforce currency-code equality, positive integer/safe-integer amount, bucket/reason compatibility, append-only behavior and per-allocation referral/Association caps. They do not store or compare minor digits or a currency-definition release. The cap triggers use SQLite `SUM(amount_minor)` across rows.
- Referral path contribution rows preserve detailed ancestry and role evidence and require matching held aggregate reward, allocation/order, currency and settlement snapshot. Their own amount is bounded as a safe integer, but no precision exponent or definition release is persisted on the contribution row or checked against its aggregate destination.
- Transaction referral rewards preserve the nullable direct target and have append-only, amount, currency, allocation/order, component-cap and no-payout guards. Their currency identity is code-only; there is no minor-digit or definition-release tuple. The aggregate share caps use SQLite `SUM`.
- Migration 0151 correctly snapshots commission rate (100bp legacy default vs 250bp current) separately from split-rule version and makes the rate fields immutable. This commission-rate version is not a currency-definition release and must not be conflated with it.

**Coordinated requirement:** every amount-bearing financial descendant (including reserves, reclassifications, Budget Surplus, aggregate referral rewards, path contribution evidence, Association rewards, settlement headers and TAHAWY source claims) must inherit one exact currency precision tuple from its source allocation/order, with parent-child equality enforced by database triggers and writer readback. Identity-only route evidence may omit the tuple only while it carries no monetary amount. Existing safe-integer and conservation guards must remain intact, with overflow-safe aggregation designed separately. Legacy rows keep unknown precision/release as NULL; no inferred backfill.

No migration or runtime behavior was changed; no database was migrated and no financial rows were written.
## Referral settlement writer precision-boundary audit — 2026-11-05

Static review of the exact PR #72 head's src/lib/commerce/referral-settlement-writer.ts and referral-settlement-sql.ts confirms:

- The settlement header, reserve reclassification rows, Budget Surplus rows, aggregate Referral rewards, path contribution rows, and transaction-referral rewards persist currency and amount_minor, but the writer payloads and fixed bulk-insert column contract carry neither minor_digits nor a currency-definition release ID.
- The writer checks that the order currency equals the verified attribution currency, and the settlement readback compares currency codes. This is not sufficient to prove that each amount-bearing destination inherited the exact precision definition of the source order/allocation.
- The writer's conservation readback uses SQLite SUM(amount_minor) for aggregate rewards, Budget Surplus, and path contributions, then converts aggregate values with JavaScript Number. The existing per-row safe-integer constraints do not by themselves prove that a multi-row aggregate remains within the safe-integer range. The current equality check can therefore lose exactness at sufficiently large aggregate values.
- The readback checks the reserve's gross/consumed/pending values via Number(...); the same overflow/exactness concern applies to the aggregate values being compared. This must be addressed without weakening reserve conservation or idempotent recovery.
- The fixed bulk-insert contract is closed over its declared columns, so precision provenance cannot be added safely as a writer-only payload tweak. Schema, bulk column allowlists, writer derivation, destination guards, exact readback, and tests must be coordinated.

**Acceptance requirements:** derive one immutable (currency, minor_digits, currency_definition_release) tuple from the source order/allocation; propagate it to every amount-bearing settlement descendant; enforce parent-child tuple equality in database guards; include the tuple in exact readback and retry identity; and replace unsafe aggregate conversion with an overflow-safe exact conservation method. Identity-only route-role evidence may omit the tuple while it contains no monetary amount.

No production writer, migration, schema, test fixture, reserve, reward, surplus row, payout, or financial state was changed by this audit.


## D1 acceptance matrix — settlement precision and partial-reversal boundary — 2026-11-05

This matrix is the minimum test contract for the coordinated implementation. The current PR contains useful settlement Worker/D1 tests and disposable partial-compensation D1 trigger fixtures, but does not yet contain a production currency-tuple propagation migration or production partial-reversal writer. Passing the existing suite must not be reported as passing these future cases.

| Area | Setup / operation | Required result | Evidence boundary |
|---|---|---|---|
| Source tuple | Create a new supported product with one active (currency, minor_digits, release_id) | Product, order, allocation and reserve persist the identical tuple atomically | Actual Worker + disposable D1; real production-shaped migrations |
| Legacy unknown | Place/settle/claim from a historical source with NULL precision or release | Precision-dependent operation fails closed; historical row and amount remain unchanged | Actual Worker endpoint + direct DB readback |
| Release mismatch | Same currency code and exponent but a different release ID on a child | Database guard rejects insert/update; no descendant is written | Direct SQL and Worker writer |
| Settlement descendants | Settle one held referral reserve into reclassification, tree reward, path contribution, transaction reward, surplus and audit rows | Every amount-bearing child has exact source tuple; identity-only route roles remain amount-free; all expected row sets match exact readback | Actual settlement writer endpoint, first-primary D1 session |
| Settlement conservation | Use multiple individually safe rows whose combined total approaches/exceeds JS safe integer range | Exact source reserve = reward + transaction referral + surplus; tree paths = tree aggregate; no SQLite integer overflow, REAL coercion, or JS Number rounding | D1 exact aggregate/readback implementation plus boundary tests |
| Settlement retry | Same allocation submitted twice; simulate commit-then-throw acknowledgement | One durable settlement only; retry returns exact existing result from primary readback | Actual Worker/D1, same allocation and deterministic idempotency |
| Settlement concurrency | Two concurrent same-allocation requests | Exactly one committed settlement; loser reconciles to exact committed result or safe conflict; reserve consumed once | Actual Worker + D1 concurrency harness |
| Partial reversal source gate | Request reversal against one exact reserve/reward/claim source | Source family, source ID, beneficiary, allocation/order linkage, closed eligible state and complete precision tuple all match | Source-specific writer and database guards; direct SQL negative tests |
| Partial reversal cap | Two distinct idempotency keys compete for the same remaining source amount | Cumulative compensation never exceeds immutable source amount; over-cap write is rejected atomically | Actual Worker/D1 concurrent requests, not a serial SQLite-only test |
| Partial reversal replay | Same source/key/same payload, then same source/key/changed payload; repeat same key on another source | Exact replay returns original row; changed payload conflicts; key scope follows the approved source/key contract | Actual API writer + primary readback |
| Partial reversal atomicity | Inject failure after evidence insert is staged but before source terminal transition | Neither evidence nor terminal transition remains committed; retry can reconcile without duplication | Actual Worker/D1 batch/fault injection |
| TAHAWY exact decimal | Use a 256-digit claim cap, exact completion, one-unit over-cap, legacy full reversal collision | Decimal-string arithmetic remains exact; over-cap and mixed legacy/partial models are rejected; legacy 0072/0079 semantics remain unchanged | Real 0072/0079 migrations plus separately versioned disposable bridge; direct SQL |
| Terminal transition | Partial compensation remains below cap, then reaches exact cap | Below cap blocks terminal transition; exact cap permits only the approved transition once; no over-compensation | Source-specific DB guard and atomic Worker operation |

### Test classification and release gates

1. Existing coverage: current settlement tests exercise the production settlement writer through a Worker/D1 harness for selected authorization, concurrency, rollback and lost-ack paths. Current partial-compensation D1 cases exercise disposable rpc_test_* cap and source-lineage triggers only.
2. Not yet proven: settlement tuple propagation, release mismatch enforcement, overflow-safe aggregate conservation, actual partial-reversal API idempotency, concurrent source caps, and append-plus-terminal-transition atomicity.
3. Required before production implementation: approve the coordinated tuple schema and source hierarchy; define source-specific reversal table/key scope; preserve NULL legacy provenance; and implement only after the migration and test design is reviewed.
4. Required before activation: all relevant matrix rows pass against the actual Worker and disposable D1 database using production migrations and writer entry points; exact-head CI is green; finance/legal review and explicit owner approval are recorded.
5. No row in this matrix authorizes payout, reserve release, claim cancellation/reversal, wallet movement, currency activation, production migration, merge, or deployment.

This matrix records acceptance criteria only. No test was run and no production behavior, schema, migration, or financial state changed while adding it.


## Referral settlement writer v2 — coordinated implementation blueprint — 2026-11-05

### 1. Root-of-truth and immutable propagation

The inspected writer currently loads only allocation currency and referral amount, and its expected-settlement object has no precision context. The current commission_allocations row is the sale-level source/cap, so the new writer must resolve the tuple from the immutable order/allocation snapshot—not from request input, runtime Intl, or a live registry lookup during settlement.

The tuple is exactly (currency, minor_digits, currency_definition_release_id). New product/order creation must establish it from an owner-approved supported definition; order placement copies it into the immutable order snapshot; fulfillment copies the exact tuple into the allocation. The settlement writer verifies equality at every parent boundary. Historical product/order/allocation/reserve rows with missing provenance remain NULL/unknown and are not backfilled from current EGP conventions or ICU data. A new settlement from an unknown allocation fails closed; an existing historical settlement may only be replayed under its unchanged legacy readback contract.

### 2. Amount-bearing settlement descendants

The v2 expected payload and fixed bulk-column allowlists must be revised together. Explicit tuple coverage is required on:
- settlement header;
- reserve reclassification rows;
- referral-tree aggregate rewards;
- referral-tree path-contribution amounts;
- transaction-referral aggregate rewards;
- Budget Surplus referral amount rows.

Each destination guard compares the child's full tuple to the immutable allocation/order tuple and makes the tuple immutable after insert. Currency-code-only guards are insufficient. transaction_referral_reward_route_participants and settlement audit events are identity/evidence-only rows with no monetary amount; they should retain exact reward/allocation linkage but must not gain decorative amount or precision columns.

The settlement attribution snapshot and exact readback must include the tuple. Same-allocation retry must compare the persisted tuple and every amount-bearing descendant, not merely the currency code. Preserve the existing legacy v1 settlement identity/replay behavior; use an explicitly versioned v2 writer path for new tuple-bearing allocations, and reject an attempt to settle an unknown legacy allocation rather than silently upgrading its facts.

### 3. Exact conservation without SQLite SUM or JavaScript Number

The current exactReadback does two good things already: it compares exact expected row sets and verifies the reserve after the batch. Its separate aggregate query, however, uses SQLite SUM(amount_minor) and then Number(...). Replace that aggregate query with a bounded exact readback:

1. Select every relevant amount row using CAST(amount_minor AS TEXT) (or an equivalent lossless decimal-text projection), alongside the row identity and full precision tuple.
2. Validate each returned decimal string as a canonical non-negative integer within the per-row schema bound. Do not coerce a database integer through JavaScript Number before validation.
3. Compare the full actual row sets with the expected payloads, including exact amount strings and precision tuple. Enforce expected row counts and reject unexpected extra rows.
4. Sum the verified decimal strings with TypeScript BigInt; compare source reserve gross/consumed/pending and the independent tree-path/tree-reward totals as BigInt values. Never use SQLite SUM, REAL coercion, or Number for financial aggregation.
5. Read reserve amounts as decimal text too, and compare them against the expected source amount. Keep the authoritative-primary readback after both normal batch acknowledgement and commit-then-throw recovery.

The existing per-row safe-integer DB guards remain required. BigInt readback complements those guards; it does not relax the row bound. If a D1 result-size bound requires paging, use a deterministic keyset cursor within a defined readback contract and prove that all pages belong to the same immutable settlement identity. Do not silently truncate evidence.

### 4. Migration and compatibility sequence

- Add nullable precision columns first to the authoritative new-write root (product/order/allocation) and every amount-bearing descendant listed above. Do not populate historical rows.
- Update new product/order and fulfillment writers plus their retry/readback predicates before enabling the v2 settlement writer. A legacy product with no authoritative tuple cannot produce a precision-proven new order by inference; it needs an explicit reviewed revalidation path or remains blocked.
- Add DB guards for parent-child tuple equality, immutability, supported release membership, and exact amount bounds. Reinstall existing financial and no-payout guards after any table rebuild.
- Update settlement expected payloads, bulk allowlists, attribution snapshot, readback, and idempotency compatibility as one coordinated change.
- Keep the existing 50/20/20/10 commission component split and 250bp rate snapshot independent from the currency tuple. Commission rate version 0151 is not a currency-definition release.
- Preserve NULL legacy provenance and existing historical 100bp/1% allocations. No currency activation, backfill, payout, reserve release, reversal, or production deployment is implied.

### 5. Partial-reversal integration remains source-specific

The partial-reversal helper's currency-definition version input must be sourced from the exact immutable source row/allocation tuple. Do not implement a generic polymorphic reversal table. Follow the source-family design: dedicated append-only evidence with a real FK for commission reserve, referral-tree reward, transaction-referral reward, Association minor-unit reward, Association TAHAWY reward, and TAHAWY aggregation claim compensation. Path contributions, reclassifications, allocation caps, and Budget Surplus rows are not separate beneficiary reversal sources.

Minor-unit source reversals remain blocked where the source has NULL precision provenance. TAHAWY-native compensation uses TAHAWY integer strings and must preserve source precision/FX provenance as context; it requires its own exact database-enforcement solution and separately versioned legacy 0072/0079 terminal-state bridge. No source status transition is part of an evidence-only reversal writer.

This blueprint is a design proposal for owner review. It does not authorize a production migration or writer change.


## Product → order → fulfillment allocation: exact writer and guard trace — 2026-11-05

**Scope:** exact-branch inspection of `src/lib/api/commerce.functions.ts` and migrations `0002`, `0005`, `0006`, `0009`, `0061`, `0062`, `0083`, and `0151`. This is source evidence and design clarification only.

### Product creation

- `products` currently stores `price_minor` and `currency`; migration `0002` has no precision exponent or currency-definition release columns.
- `createProduct` validates the major-unit price with exponent literal `2`, converts it again with `majorToMinorUnits(price, 2)`, and inserts literal `EGP`. The request cannot select currency or precision.
- The correct first implementation boundary is therefore server-owned product creation: resolve one supported immutable definition, convert with that definition's exponent, and persist the exact tuple with the product price. Do not accept exponent/release values from the browser. Until a definition registry/release is explicitly approved and active, preserve the current EGP-only behavior; this audit does not authorize activation.

### Order placement and retry semantics

- `placeOrder` reads product price/currency from the database, computes payable unit/total and commission basis, then atomically decrements stock and inserts the order with `unit_price_minor`, `total_minor`, `commission_basis_minor`, and `currency`. The product's precision tuple is absent, so no tuple can currently be propagated.
- The order insert's conditional stock update checks product owner, price, currency and canonical identity against the values previously read. Extend this predicate to the exact product precision tuple so a concurrent product-definition change cannot create an order with a stale or mixed snapshot.
- Migration `0009` enforces total = unit price × quantity and blocks attribution changes after allocation. Migration `0061` requires commission basis to equal the merchant-listed sale total. Migration `0062` freezes the commercial order snapshot from creation (apart from the documented legacy commission-basis initialization). Add all three tuple fields to the immutable snapshot predicate and to the product/order consistency guards.
- The initial and concurrent idempotency reads currently return amount and currency but no precision tuple. The retry must continue returning the original order snapshot even if the product listing later changes; it must never reconstruct the prior order's precision from the current product row or current registry. Add tuple fields to the stored order/readback result and verify them against the original order/allocation where the operation requires financial proof.

### Fulfillment and allocation

- The fulfillment handler reads the accepted order's amount, commission basis and currency, then creates `commission_allocations` and changes the order to fulfilled in one D1 batch. Allocation creation currently copies `order.currency` and `order.commission_basis_minor`, but has no precision exponent or definition release.
- Migration `0005` establishes the allocation as the authoritative sale-level financial snapshot and creates Association reward and commission reserve tables. Its allocation and reserve schemas have no precision tuple. Migration `0034/0035` protect allocation facts; `0083` constrains each allocation amount to an exact safe integer. Extend the immutable field lists and insert guards to cover the tuple.
- Migration `0151` records commission rate basis points and rate version. This is a separate policy dimension and must not be reused as a currency-definition release.
- The same fulfillment batch writes four TAHAWY component-accrual rows, referral reserve, Association minor-unit rewards, Association TAHAWY rewards, Association TAHAWY remainder surplus, Association reserve, and minor-unit Budget Surplus. Every amount-bearing row must carry the exact source-sale tuple or have a database-enforced immutable FK path to a parent that carries it. For a uniform audit/reversal contract, prefer explicit tuple columns on each independent source earning/reserve row; evidence-only rows should inherit through their exact parent FK and should not acquire artificial money fields.
- The allocation insert, order fulfilled transition, all component accruals, reserves, Association rewards, Budget Surplus rows, route fulfillment evidence, and commission audit event are already staged in one atomic D1 batch with readback recovery. Add tuple equality checks to this batch's guards and readback without splitting the transaction or weakening existing route/commission conservation checks.

### Additional schema boundary

The base `commission_reserves` row currently stores allocation FK, bucket, amount, reason and status, but not currency or precision. Its exact allocation FK is a reliable lineage pointer only while the allocation remains immutable and queryable; the partial-reversal contract separately requires each reserve source fact to preserve its own immutable tuple so a reserve reversal can prove source context without runtime inference. Keep reserve currency/exponent/release copied from the allocation at creation and enforce exact equality in the DB.

The current product/order/allocation chain is EGP-only in the creation API, but that does not make the hard-coded exponent a permanent currency authority. Do not silently widen accepted currencies. New tuple-bearing writes require the reviewed supported-definition source, immutable release identity, and negative tests for unknown legacy rows and mismatched releases.

### Required coordinated test cases

1. Create an EGP product using only server-owned definition data; reject a missing or unsupported release and reject client attempts to override currency precision.
2. Create an order and prove product→order equality for currency, exponent and release; mutate the product listing afterward and prove the existing order remains unchanged.
3. Race product price/currency-definition updates against order placement; the conditional stock/order batch must either use one exact product tuple or roll back stock and order together.
4. Retry the same idempotency key after the product listing changes; return the original order and its exact stored tuple, with no second stock decrement.
5. Fulfill an order and prove exact tuple propagation into allocation, component accruals, referral reserve, Association reward/reserve, and both minor-unit and TAHAWY Budget Surplus contexts.
6. Reject allocation/child tuple mismatch, exponent mismatch, release mismatch, and attempts to mutate tuple fields after insert.
7. Preserve existing commission-rate 100bp/250bp version checks independently from currency release checks.
8. Prove fulfillment lost-ack readback compares all tuple-bearing rows and remains atomic under injected failure; no SQL numeric aggregate or JavaScript Number is used for financial conservation.

**Implementation gate:** this trace is now specific enough to draft a coordinated schema/writer/test proposal, but not enough to activate it. The exact definition source and supported-release approval remain prerequisites. No runtime code, migration, fixture, product, order, allocation, reserve, reward, payout, or production data was changed.


### Product listing mutation and API presentation follow-up — 2026-11-05

A full 1,648-line scan of the exact-branch `commerce.functions.ts` plus the merchant dashboard route found no production handler that updates a product's `price_minor` or `currency`; the only product update in that API file pauses/deletes the listing. The dashboard currently creates and deletes products. Therefore the owner rule that future price/currency edits affect new orders only remains a required future behavior contract, not an implemented edit workflow in the inspected API.

When a listing-edit workflow is introduced, it must update price, currency, exponent, and definition release as one validated product tuple. Existing orders must remain unchanged because `orders` already has a commercial snapshot immutability guard. A new order must atomically copy one coherent product tuple; the retry path must return the prior order tuple even after a later listing edit.

The public product list and merchant dashboard currently return/display price and currency without a stored exponent/release. The inspected dashboard formatter uses `Intl.NumberFormat` currency defaults, while the writer inventory separately records fixed-two-digit storefront/merchant formatting and runtime-Intl owner formatting. Before supporting any currency beyond the currently hard-coded EGP path, every product/order response and display consumer must receive the stored precision context; runtime ICU metadata is formatting fallback only for explicitly identified legacy display, never accounting authority.

This follow-up is an API/UI inventory result only. It does not add a product-edit endpoint, change the owner's future-order-only policy, or enable additional currencies.


### Arithmetic-bound correction after database-cap review — 2026-11-05

The earlier v2 blueprint recommended removing every SQLite `SUM` and JavaScript `Number` from settlement conservation. A focused review of migrations `0067`, `0083`, `0103`, `0104`, `0122`, and `0148` narrows that statement:

- Allocation minor-unit amounts are constrained to exact safe integers (maximum 9,007,199,254,740,991) by `0083`.
- Referral-tree and transaction-referral rewards are individually safe-integer bounded and have component caps (`0067`); the aggregate reward/reserve/Surplus caps (`0103`/`0104`) constrain their combined per-allocation total to `commission_allocations.referral_share_minor`.
- Referral reclassification rows are individually bounded and capped against both the source reserve and each allocation component (`0122`). Settlement commit requires the reclassification sum and destination sums to equal that same reserve/allocation cap.
- Referral path rows are individually safe-integer bounded; the `0148` commit guard requires path totals to equal their aggregate rewards, which are themselves inside the referral allocation cap.
- Therefore, for these correctly enforced **single-allocation** totals, the mathematical maximum is at most the safe-integer allocation cap: it is below SQLite's signed 64-bit SUM limit and within JavaScript's exact integer range. A blanket claim that these bounded per-allocation SUM/Number operations necessarily overflow would be inaccurate.

Revised acceptance rule: the settlement writer may retain a bounded per-allocation SQL `SUM` and exact JavaScript number comparison only if every included row family is covered by an enforced source/component cap, every row remains an exact safe integer, and D1 tests prove direct-SQL attempts and concurrent inserts cannot bypass those caps. The readback must reject missing/extra rows and verify the cap source before trusting the aggregate. Prefer decimal-text + BigInt when it simplifies the proof, but it is not a mandatory replacement solely because `SUM` is used.

This correction does **not** apply to unbounded lifetime/dashboard aggregates grouped across allocations, currencies, precision releases, or accounts. Those totals need bounded pagination/exact decimal-text + BigInt aggregation (or another explicitly bounded aggregation contract); they must not be silently cast to JavaScript Number. It also does not solve the separate currency-tuple propagation gap: every sum must first be scoped to one exact immutable currency/exponent/release tuple.

The earlier blueprint's BigInt approach remains a valid stronger design option, but its absolute prohibition on all per-allocation `SUM`/safe-integer `Number` use is superseded by this source-cap qualification. This is a documentation correction only; no SQL, writer, migration, or test was changed.


### Existing SQLite test harness and fixture compatibility inventory — 2026-11-05

A test-source scan found the main compatibility points for a future additive tuple migration:

- `tests/order-placement-stock-claim.test.ts` uses a compact hand-built SQLite schema and independently reproduces the product pre-read / conditional stock decrement. Its stale-snapshot scenarios currently cover owner, price, currency and canonical identity; add exponent and definition-release race cases there.
- `tests/order-fulfillment-idempotency.test.ts` applies all numbered migrations lexically and directly seeds orders/allocations. Its existing historical snapshot and retry tests are the natural place to prove order tuple immutability, allocation propagation and lost-ack replay.
- `tests/commerce-ledger-sqlite.test.ts` applies all migrations and contains broad direct-SQL fixtures for allocation, Association, currency shape, fulfillment and conservation. New-write tuple guards will require current fixtures to provide a valid server-owned test tuple; historical-compatibility cases must deliberately create legacy rows before applying the new migration.
- `tests/referral-settlement-writer-sqlite.test.ts` also applies all migrations and directly creates the order/allocation/reserve/settlement fixture. It must prove exact tuple propagation into settlement headers, reclassifications, rewards, paths and Budget Surplus.
- `tests/migration-historical-backfill.test.ts` explicitly stages migrations and seeds pre-migration rows. Preserve its ability to prove historical NULL provenance remains NULL; do not make a migration backfill old rows merely to satisfy newer insert guards.
- `tests/currency-minor-units.test.ts` currently proves that runtime Intl can report USD/JPY/KWD exponents. Keep it as a metadata helper test only; add independent registry/release tests rather than treating these runtime values as authoritative definitions.

Migration test design must distinguish **legacy rows already present before the tuple migration** from **new rows inserted after it**. Legacy rows may retain NULL/unknown tuple and remain readable under safe legacy paths; new product/order/allocation/financial descendant inserts must require a supported tuple. Existing fixture SQL that intentionally represents old history must seed before the migration boundary. Do not weaken production guards to make fixtures pass.

This inventory is based on source inspection only. No test suite was run and no fixture or migration was changed.


### Currency registry release hard gate — 2026-11-05

The repository's current registry plan records that the owner approved SIX Group / ISO 4217 as the external evidence authority, but explicitly did **not** approve an internal registry release or activation. The exact official List One artifact is still not available in byte-preserving form with checksum, parser validation, and reviewed EGP row evidence. The existing `EGP / 2 / egp-v1` reference is not permission to create or activate a new registry row/release, and the current hard-coded EGP/two-digit product path is not proof that the operational registry has been provisioned.

Accordingly, the product/order/allocation schema and writer proposal may be prepared, but no migration or runtime change may yet:
- seed or create an internal currency registry release;
- assign a new `currency_definition_release_id` to current or new product/order rows by assumption;
- claim that `egp-v1` is an activated database registry row;
- expand supported currencies or replace current EGP-only creation;
- use runtime `Intl`/ICU as a substitute for the missing approved release.

The next release prerequisite is the original SIX artifact bytes, integrity metadata and validated source-row evidence, followed by a separately reviewed internal release proposal and explicit owner activation. Until then, keep the existing EGP-only runtime path unchanged and keep this migration gate closed. This is distinct from the already-approved architecture direction that future monetary roots must retain an immutable precision tuple.


## 2026-11-09 — FX and gold-reference snapshot schema cross-check

Static inspection of migrations `0018_currency_conversion_snapshots.sql` and `0019_gold_reference_fx_fallback.sql`, plus the current `currency-conversion-writer.ts` implementation, adds a specific downstream provenance requirement:

- `exchange_rate_snapshots` freezes the currency pair, rate, source and effective/capture timestamps, but it does not bind either currency to a registry release or minor-unit exponent.
- `currency_conversions` stores source/target digits and immutable amount/rule facts, and its insert trigger verifies the currency pair against the selected rate snapshot. Neither the row nor the trigger proves which immutable currency-definition release supplied those digits.
- The current conversion writer resolves both exponents through runtime `getCurrencyMinorDigits`, compares them to the caller payload, and persists the digits. Its accepted purposes remain reporting/comparison; settlement is rejected by the writer. The retry equality therefore freezes the digits but not their authoritative source version.
- `gold_reference_price_snapshots` stores a currency and `minor_digits`, but no definition-release ID. `gold_reference_conversions` binds to source/target gold snapshots and validates currency pairing plus equal effective time; it cannot establish release provenance beyond those snapshot IDs. The snapshot IDs are valuable rate evidence and must remain immutable, but they are not currency-definition IDs.
- The inspected `commerce.functions.ts` contains the reporting conversion call path; it derives digits at conversion time and uses the order's currency as source. No gold-reference writer/caller was identified in that file during this bounded pass; this is not a repository-wide proof that no other caller exists.

### Required FX/gold extension to the propagation matrix

1. Add source and target currency-definition release references to new exchange-rate snapshots, and validate each currency against the exact release-scoped definition.
2. Add source and target release references to new currency-conversion rows and include them in immutable payload, idempotency equality, insert guards, and exact readback.
3. Add the currency-definition release reference to new gold price snapshots; gold conversion rows must resolve both release identities through their immutable source/target price snapshots and verify the snapshot's currency, digits and release tuple.
4. Preserve legacy rows with missing release IDs as unknown; do not assign current releases to old FX/gold snapshots or conversions.
5. Keep FX purpose restrictions unchanged: this provenance work does not enable settlement conversion, payment, wallet movement or payout.

**Disposition:** schema and writer inspection only. No FX/gold writer, migration, rate snapshot, conversion, registry release, test, or financial state was changed. This cross-check adds FX/gold snapshot provenance to the coordinated Stage 0 inventory; it does not clear the registry/legal/activation gates.


### FX/gold guard-chain refinement — exact migration review

The follow-up migration review confirms the existing protections that must be retained when release provenance is added:

- `0020`/`0026` require valid source/target gold effective instants to represent the same instant; `0021` validates snapshot timestamp chronology; `0027` constrains gold timestamp precision to milliseconds.
- `0022` prevents duplicate logical FX conversion identity; `0023` pins `fx-minor-units-v1`; `0024` pins `fx-gold-reference-v1`; `0025` enforces same-currency gold identity; `0073` canonicalizes conversion reference identity.
- `0052` blocks `purpose='settlement'` directly at the database boundary, consistent with the current writer's reporting/comparison-only contract.
- `0074` requires a TAHAWY claim's FX snapshot to match source currency, rate source and effective timestamp. It does not compare a currency-definition release because neither the FX snapshot nor claim currently stores one.

These controls establish rate identity, arithmetic-rule identity, timestamp integrity, replay protection and settlement prohibition. They must not be mistaken for currency-definition provenance. The future additive tuple check must coexist with all of them and must extend the exact retry/claim equality rather than replace existing predicates.


## 2026-11-09 — reserve balance view and settlement audit evidence classification

A targeted migration cross-check corrects the propagation matrix's object types:

- `commission_referral_reserve_balances` is a SQL **VIEW** created by migration `0123_referral_reserve_net_pool_conservation.sql`, not a base financial table. It derives gross/consumed/pending minor amounts from `commission_reserves` and `commission_reserve_reclassifications`. It must expose precision context by joining the exact `commission_allocations` parent; do not add independent stored precision facts to the view.
- `commission_reserves` remains a base table with `amount_minor` and `allocation_id`, and no currency column. Its unit is inherited through the referenced allocation.
- `commission_referral_settlement_audit_events` is a base append-only audit table created by migration `0143`, but it stores actor/action, settlement/allocation/order IDs and timestamp—not a monetary amount or currency. It needs immutable parent identity linkage, not synthetic money precision columns.

This corrects the earlier matrix row without changing the underlying financial design. Static migration inspection only; no schema, view, writer, test, or financial state changed.


### Matrix refinement — monetary rows versus amount-free audit/route evidence

The propagation matrix now distinguishes monetary descendants from amount-free evidence objects. `commission_referral_settlement_audit_events` and `transaction_referral_reward_route_participants` do not store an amount or currency and must not receive invented minor-unit precision fields. Their integrity requirement is immutable linkage to the exact settlement, allocation, order and reward identities. Conversely, `commission_referral_settlements`, `commission_reserve_reclassifications`, and `referral_tree_reward_path_contributions` carry monetary context or amounts and must preserve the parent tuple and conservation rules.


## 2026-11-09 — TAHAWY release identity is part of the immutable context

The production TAHAWY aggregation implementation currently groups and validates source contexts using currency code plus minor-unit exponent only. A registry-release identity is therefore a required addition to this contract, not an optional display attribute.

### Required contract extension

- Define one immutable currency-definition release identity for every known source precision snapshot. The identity must resolve to reviewed registry metadata and its source artifact provenance; a runtime `Intl` result is not a release identity.
- Preserve pre-existing financial rows whose release cannot be reconstructed as explicitly unknown. A nullable compatibility field may be needed for old rows, but new production writes must fail closed unless their authoritative source allocation supplies a verified release identity.
- Include the release identity in TAHAWY claim source context, exact reversal equality, aggregation grouping/sorting, and FX source/target snapshot and retry equality. Two releases with the same currency code and exponent remain separate contexts.
- Historical unknown claims must remain segregated from known releases and must not be treated as matching a new known-release reversal. Define a reviewed legacy compensation policy before enabling any release-dependent reversal/payout path for such claims.
- Extend acceptance tests without removing current guards for beneficiary, source entitlement, amount, currency, exponent, FX evidence, order fulfillment, terminal source state, and idempotency.

### Schema design decisions still open

The final registry primary-key representation (canonical immutable release ID versus a composite key referencing registry version and artifact hash), effective-interval representation, and treatment of historical unknown TAHAWY claims remain design/legal/financial-policy gates. This contract records the mandatory invariant but does not select a registry implementation or authorize a migration.


### Canonical precision field vocabulary and registry lifecycle recommendation — 2026-11-09

For future migration design, standardize on `currency_minor_digits` and `currency_definition_release_id` as the persisted tuple names. FX/gold source and target sides use `source_currency_definition_release_id` and `target_currency_definition_release_id`; TAHAWY source context uses `source_currency_definition_release_id`. Earlier draft occurrences of `currency_definition_version` describe the same conceptual provenance dimension and must be normalized before implementation; do not create parallel version and release-ID columns.

The registry-plan recommendation is a generated immutable internal `release_id` referencing one reviewed import record, with normalized definitions unique by `(release_id, currency_code)`. Artifact SHA-256 remains source-integrity evidence, not the sole business key. Owner lifecycle decisions should be represented as append-only activation/review events rather than mutable `active` flags on immutable release/definition rows. Source publication time, source-supported currency effective dates, and SWENETR activation time are separate facts and must not be conflated. This recommendation is not yet an approved schema or activation policy.

The owner-authorized activation event must bind the exact release ID and scope, and the server must reject activation without explicit owner authorization. A release merely being imported, parsed, or approved for review does not make it operational. No new release is provisioned or activated by this contract amendment.


### Prospective product edits versus immutable order snapshots — conflict correction

The earlier snapshot draft's instruction to make product precision immutable after a product has orders conflicts with the owner-approved 2026-11-04 prospective-only edit rule. That product-level immutability instruction is superseded. A product represents its current listing state and may receive an authorized future price/currency/definition edit; only orders and their financial descendants are immutable historical snapshots. A later product edit applies to subsequently created orders only.

For implementation, the order-placement CAS must compare product price, currency, exponent and release ID and copy the same tuple atomically into the order. A legacy product with unknown precision must fail closed for new precision-dependent orders until a reviewed prospective product edit/revalidation supplies a verified tuple; do not backfill old orders. Extend the final order commercial-snapshot guard as established by migration 0098 (or add a separate conjunctive guard), preserving its legacy commission-basis initialization exception. Extend the effective allocation immutability guard(s) from 0034/0035 to cover the allocation tuple. Do not add a blanket product immutability trigger after first sale.


### Registry release supersession and existing listing eligibility

Before implementation, define whether activation of a newer registry release affects only new/edited product definitions or also blocks new orders from existing product listings pinned to an older approved release. These are separate permissions from historical read/audit and from downstream claims/conversions/compensations. Historical orders and descendants always retain their captured release regardless of supersession.

Do not implement a single global active-release pointer as the only order-eligibility predicate until this policy is explicit. The product→order CAS must always copy and compare the exact release already attached to the current product listing. Whether that older release remains acceptable for new orders, or requires a prospective product edit/revalidation, remains an owner-policy gate; no behavior is selected here.


### P0-A1 source research addendum — no-cost ISO reference candidate (2026-11-09)

SIX's official Financial Data Standards page identifies SIX as the ISO 4217 Maintenance Agency and states that current and historical currency/fund lists, including the Minor Unit field, are published online free of charge. The page identifies List One (current currency/funds) and List Three (historical currencies/funds), and records the EUR/BGN change effective 2026-01-01. This is the strongest candidate primary source for SWENETR's accounting currency code and ISO minor-unit registry.

- Official SIX source: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- ISO overview: https://www.iso.org/iso-4217-currency-codes.html
- CLDR 49 / currency fractions specification: https://www.unicode.org/reports/tr35/dev/tr35-numbers.html
- CLDR data and license: https://github.com/unicode-org/cldr/blob/main/common/supplemental/supplementalData.xml and https://github.com/unicode-org/cldr/blob/main/LICENSE

CLDR's specification explicitly allows fraction digits to deviate from ISO 4217 for customary practice. Accordingly, CLDR and runtime Intl may support localized display and cross-checks, but must not override the approved financial exponent. Cash rounding, display digits, and ISO accounting minor units remain separate concepts.

The SIX page says the lists are free to access/download; it does not by itself settle automated mirroring, public redistribution, or commercial republishing terms. Before importing the complete list, retain the exact source artifact, effective/publication date, capture timestamp, SHA-256 and source reference, and complete a focused terms review. Do not scrape on a schedule or republish the source dataset by inference.

**Status:** source candidate identified; no file downloaded/imported, no release ID generated, no registry table or ingestion process implemented, and no owner activation decision made. P0-A1 remains open.


## 2026-11-09 — source reuse and license cross-check (official ISO + open-data mirrors)

### Findings

1. **ISO's current public currency-code page expressly says free-of-charge use is allowed for ISO 4217 currency codes.** It also links to SIX as the Maintenance Agency and separately says ISO publications/materials are copyrighted. This supports use of the factual code identifiers, but it does not by itself resolve every right concerning copying/repackaging the complete SIX XML/structured list, nor does it grant a right to reproduce the ISO standard document. Official page: https://www.iso.org/iso-4217-currency-codes.html
2. **SIX terms remain narrower/ambiguous for a bundled dataset.** SIX's terms state website information is for personal/informational use and that website content is protected; they also disclaim guarantees for downloaded data codes. The terms do not expressly state a dataset-specific commercial redistribution grant for List One/List Three. Do not infer one: https://developer.six-group.com/en/services/legal/terms-of-use.html
3. **DataHub's `datasets/currency-codes` is not a clean legal substitute.** DataHub labels its own transformation/selection as PDDL, but expressly says that PDDL does not cover the underlying ISO 4217 lists and that their reuse terms are unclear. Its published CSV is stale (last updated 2026-02-09), so it is unsuitable as the live operational source regardless: https://datahub.io/core/currency-codes
4. **The `freeall/currency-codes` npm package is MIT-licensed as software, but its update script downloads the SIX XML directly.** The repository/package MIT license does not independently grant rights in the underlying SIX dataset. Its sample package data also shows publish date 2024-06-25, so it is not a current registry snapshot: https://github.com/freeall/currency-codes
5. **CLDR data files have a clearer software/data license route.** Unicode says data files under its data directories are generally licensed under Unicode License v3 (SPDX `Unicode-3.0`), subject to file-specific exceptions and preservation of notices. CLDR releases are immutable once published. However, CLDR currency `digits` are based on ISO minor units but may deviate for customary formatting; therefore CLDR is acceptable for locale formatting/cash-rounding metadata and independent diagnostics, not as the ledger's sole accounting-precision authority. Sources: https://www.unicode.org/copyright.html ; https://www.unicode.org/policies/licensing_policy.html ; https://cldr.unicode.org/index/downloads ; https://www.unicode.org/reports/tr35/dev/tr35-numbers.html

### Updated recommendation

Keep SIX/ISO 4217 as the owner-selected factual authority for the currency code and ISO minor-unit fact. Use ISO's explicit free-of-charge code-use statement as evidence for factual code usage, but do not ship a wholesale SIX XML mirror or derived full table until the precise data-reuse position is reviewed. A safer interim implementation candidate is a **small, explicitly reviewed supported-currency allowlist** containing only the factual code + numeric code + ISO minor unit needed for enabled transaction currencies, with source citation, release metadata, internal review, and no SIX branding or copied presentation. This is still subject to a written legal review of the exact intended dataset use and must not be activated automatically.

CLDR may be pinned separately for localized display names/symbols and cash display rules under Unicode License v3, with the license/notice retained. Do not let CLDR `digits`, `cashDigits`, `rounding`, or `cashRounding` silently change the ledger exponent or historical order snapshot. Cash rounding is a separate payment/settlement policy and is not currently approved by this source review.

**Disposition:** source research refined; no legal opinion/permission received, no new source artifact imported, no registry release created, and no data/code/migration/financial state changed. Existing EGP/2/egp-v1 and EGP-only product creation remain untouched.


### Owner-approved release supersession behavior — 2026-11-09

The approved order-eligibility contract is listing-pinned, not globally active-release-only: an existing verified listing can continue creating orders with its stored release until explicitly suspended by an owner-controlled, evidenced decision. New product creation/prospective edits use the active release. Unknown legacy tuples cannot create new precision-dependent orders. Order and descendant historical tuples remain immutable. The suspension evidence schema and exact guard remain to be designed; approval does not authorize implementation of the product edit endpoint or automatic source refresh.


### Listing-pinned release eligibility and first-primary order CAS — 2026-11-09

The order writer contract is now explicit: load product `(currency, currency_minor_digits, currency_definition_release_id)` and release approval/suspension state on the same first-primary session; then include the exact tuple in the stock CAS predicate. A mismatch or effective suspension must fail before stock decrement/order/order-event insertion. Supersession is not suspension. Idempotent replay compares the stored order tuple and returns the original order only on exact request and tuple equality. Product creation uses an approved active release; prospective edit is separately authorized and affects future orders only. Existing listing status active/paused must not be overloaded as a release-suspension flag. Existing order snapshot trigger 0098 must retain its narrow commission-basis initialization exception. Additive nullable migration for legacy rows; no inferred backfill. No implementation/test run yet.


### Test coverage gate — owner-approved currency release lifecycle

Existing stock-claim tests cover stale price/owner/currency code/canonical identity but not minor digits or definition release. Existing order replay tests do not include a precision tuple. Runtime `Intl` unit tests are not registry-release pinning tests. No test covers superseded-release listing eligibility, explicit release suspension, prospective authorized edit, or unknown legacy fail-closed behavior. Required regression matrix is recorded in `CURRENCY-PRECISION-WRITER-INVENTORY.md`. P0-A cannot be marked complete until focused writer/API tests and full migration-chain tests run against clean and populated legacy DBs.


### Supplied List One artifact evidence boundary

A user-supplied XML snapshot was parsed and byte-hashed; metadata and counts are recorded in `CURRENCY-PRECISION-REGISTRY-PLAN.md`. The SHA-256 pins the uploaded bytes only. It does not authenticate the source, establish the retrieval URL/time, prove currency-list currentness, or grant redistribution rights. Use only as a candidate test/reference artifact until provenance and legal review close. Do not treat it as an activated registry release.


### Candidate source chain corroboration

The exact user-supplied List One bytes match the `unitsml/iso4217` mirror's `raw/list-one.xml` Git blob SHA-1. Its fetch script points to the official SIX List One XML download path, and SIX's official page confirms its Maintenance Agency role and publishes the XML link. Record this as independent byte-level corroboration, not a SIX signature/direct retrieval or dataset licence. Use for internal fixture validation; keep production activation and full dataset redistribution gated on legal review.


### Immutable release governance event model — proposed

The detailed design is in `CURRENCY-PRECISION-REGISTRY-PLAN.md`. Core contract: immutable release + per-currency rows; append-only purpose-scoped governance events; new product/edit requires active approved release; existing listing checks its pinned release and effective suspension only; supersession alone does not block; suspension blocks future orders only; history remains immutable. All order tuple/eligibility checks occur on the same first-primary session and inside the stock CAS/insert batch. Explicit actor, capability, reason, evidence and replay checks are mandatory. Design only; no schema/code migration authorized.


### FX and gold conversion release lineage requirement — 2026-11-09

The ordinary FX writer currently stores minor digits but resolves them from runtime `Intl`; exchange-rate snapshots and currency conversion rows have no currency-definition release IDs. The gold quote chain stores `minor_digits` and exact source/target quote snapshot FKs but also lacks definition release IDs. Add source and target release identity to trusted immutable evidence and idempotency equality; do not trust client-provided release IDs. TAHAWY aggregation's FX snapshot consistency trigger must be extended to include source release identity. Settlement remains blocked at DB boundary. Static audit only.


## 2026-11-09 — evidence and owner-policy reconciliation

The later evidence and approval checkpoints supersede the earlier Stage 0 text-extraction-only description where applicable:

- The user-supplied 47,491-byte List One XML candidate was parsed and fingerprinted; its Git blob SHA-1 matches the `unitsml/iso4217` mirror snapshot, whose fetch script points to SIX's official List One URL. This is strong source-lineage corroboration for an internal parser/schema fixture, but not a SIX signature, direct byte-preserving SIX retrieval in this session, proof of latestness on 2026-11-09, or commercial redistribution permission.
- ISO's free-of-charge factual currency-code-use statement does not by itself settle rights to reproduce/repackage the full SIX XML or derived full table. Until legal review confirms the exact intended scope, do not vendor the full dataset, seed a registry, or activate a production release. A narrowly scoped factual EGP record may be prepared for review but must not be operationalized without legal/use review and owner release approval.
- The owner-approved 2026-11-09 listing lifecycle decision closes the prior supersession ambiguity: verified existing listings remain orderable on their pinned release unless an explicit owner-controlled suspension applies; unknown legacy listings remain readable but cannot create precision-dependent orders; history is immutable. See `CURRENCY-PRECISION-REGISTRY-PLAN.md` for the canonical policy.
- Therefore Stage 0 is **partially evidenced, not closed**: candidate artifact fingerprint/parser checks and listing-lifecycle policy are documented; source-use/legal approval and final operational release approval remain open. No schema, writer, migration, currency activation, backfill, financial operation, merge or deployment is authorized.


### Registry-plan naming and legacy-state terminology reconciliation — 2026-11-10

The registry plan's later canonical relational recommendation (2026-11-09) uses:
- `currency_definition_releases` for the immutable internal release identity;
- `currency_definitions` for release-scoped currency rows;
- `currency_definition_release_events` for append-only review/activation/suspension/supersession evidence;
- `currency_definition_release_id` as the persisted financial FK, with `currency_minor_digits` as the exponent snapshot.

The earlier illustrative names in Section 2 (`currency_registry_releases` and `currency_registry_activation_events`) are not an alternate schema proposal and must not be implemented in parallel. `currency_source_artifacts` remains an optional separately normalized evidence table; whether artifact metadata is a separate table or embedded immutable release evidence remains part of final schema review.

The documents also use both `legacy_unverified` (this contract) and `legacy_unknown` (registry plan). They currently describe the same fail-closed condition: historical currency code/amount may be readable, but source-time precision/release is not proven. Select one persisted/API enum label before authoring the migration; do not create two statuses for the same condition. No choice is made by this terminology audit.

This reconciliation is documentation-only. It does not select a final schema, authorize a migration, establish a registry release, change legacy rows, or approve activation.


### Official SIX / ISO terms checkpoint — 2026-11-10

A current public-source review narrows, but does not close, the source-use question:

- SIX's official ISO 4217 standards page identifies SIX as the Maintenance Agency and says it makes the currency lists available online free of charge. Free access is not, by itself, an express commercial reuse or redistribution licence: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- SIX's current website Terms of Use state that the entire website content is protected by copyright and that website content may not be reproduced, reused or used commercially. The text does not expressly clarify whether and to what extent the downloadable List One XML is covered by that general website-content clause: https://developer.six-group.com/en/services/legal/terms-of-use.html
- ISO's official ISO 4217 page expressly says ISO allows free-of-charge use of its country, currency and language codes. This supports use of the factual code values, but does not unambiguously grant a licence to reproduce or redistribute the complete SIX XML file, its full row set, metadata, selection or presentation: https://www.iso.org/iso-4217-currency-codes.html
- A third-party dataset maintainer independently reports that it could not identify a clear licence for the SIX lists and distinguishes its own PDDL conversion from the underlying source data. This is corroborative risk evidence only, not a legal authority: https://github.com/datasets/currency-codes/blob/main/README.md

**Interpretation:** the official sources establish SIX's authority and online availability, and ISO's permission for free-of-charge use of currency-code facts. They do not conclusively settle the rights to bundle, mirror, modify, redistribute or commercially use the full List One XML/derived full table. Do not interpret this review as a legal opinion or as a blanket prohibition on independently using individual factual code values.

**Safest next path:** keep the candidate XML as a private internal parser/schema fixture; prepare only the minimal factual fields required for a narrowly scoped supported-currency proposal; obtain written legal review of the exact fields, storage, transformation, display and redistribution model before shipping or seeding any source-derived dataset. Ask SIX for written clarification if the intended deployment depends on distributing the full source or a derived full table. No source data was copied into application code, no release was created, and no registry or financial behavior was activated.

This checkpoint is source research/documentation only. It does not close P0-A1 or authorize migration, seed, release activation or currency expansion.


## Owner-approved vocabulary reconciliation — 2026-11-12

This addendum records the 2026-11-12 owner decisions and supersedes conflicting terminology/entity-name proposals in earlier sections without altering their historical evidence.

1. **Canonical legacy state:** use `legacy_unknown` as the single persisted/API state wherever source-time precision or release provenance cannot be proven. The earlier `legacy_unverified` label in §§5 and 7 is superseded. Keep reason metadata separate (at minimum: missing precision, missing release identity, invalid source context). Preserve any independently proven partial fields, but do not label the amount fully verified or use it in a complete-context total.
2. **Canonical source artifact entity:** `currency_source_artifacts` is a separate immutable evidence record. A release references this record. The raw bytes remain in a controlled evidence location outside the application repository until legal/use and retention review are complete.
3. **Canonical lifecycle event store:** use `currency_definition_release_events` as the append-only event store, consistent with the governance audit. It records the approved vocabulary: review, approval, activation, suspension, reinstatement, supersession and revocation. The earlier illustrative `currency_registry_activation_events` name is superseded; it must not become a second event store.
4. **Canonical release entity:** use `currency_definition_releases` as the release entity name for future detailed schema design. The earlier illustrative `currency_registry_releases` name is superseded. `currency_definitions` remains the release-scoped definition entity.

The owner approved these as architecture/design decisions only. The exact event payload, purpose taxonomy, suspension scope/effective-time semantics, revocation effect, active-release cardinality, sequence representation, legal-use evidence and final schema remain design gates. No table, migration, seed, release or runtime lookup is authorized here.


## 2026-11-21 — source artifact owner authorization update

The raw List One XML is now committed in the repository following the owner's explicit instruction and acceptance of legal responsibility. The owner states that it was downloaded from the specialist official site, offered free of charge, and that republication/use/commercial integration are permitted under applicable intellectual-property law. The exact file and integrity identifiers are documented in `data/reference/iso-4217/README.md`.

This supersedes the earlier project-level decision not to vendor the artifact. This record is the owner's authorization, not an independent legal opinion. The artifact's availability does not remove the technical controls in this contract: parse and validate the exact XML, classify all entries, define immutable release/activation events, propagate the complete currency tuple through every writer and reader, preserve legacy unknown rows, and test the full migration tail before a production release is considered. No schema or runtime activation is authorized by this addendum alone.
