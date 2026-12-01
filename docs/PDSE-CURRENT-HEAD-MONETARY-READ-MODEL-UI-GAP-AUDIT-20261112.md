# Current-Head Monetary Read-Model and UI Gap Audit — 2026-11-12

**Status:** Static source audit; findings open. No implementation authorization.
**Branch:** `docs/parallel-development-engine-20261110`
**Exact source head inspected:** `52820802378525f6cfada07212257b6fbb5bf53f`
**Evidence type:** GitHub source reads with exact line numbers. No local Bun, local D1, hosted D1, or production test is claimed.

## Executive finding

The product/order numeric precision snapshot is now present in the backend, but current monetary read models and UI still fail to carry or consume the complete persisted amount context. This is a concrete architecture-to-UI synchronization gap, not merely a future multi-currency concern. Do not implement route-local formatters; first freeze one shared DTO/formatter contract that represents known and unknown provenance.

## Confirmed current-head source evidence

### 1. Merchant dashboard sales KPI collapses unlike amounts

File: `src/lib/api/commerce.functions.ts`

- Lines 540–542: merchant stats SQL computes one `salesMinor` with `SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor ELSE 0 END)` and returns a scalar.
- The query does not group by currency or `currency_minor_digits`; the DTO exposes no source context for the sum.
- `src/routes/dashboard.tsx` lines 401–404 renders the scalar as one monetary total.

**Required contract:** replace the scalar with deterministic grouped totals by at least `(currency, currency_minor_digits, provenance_state)`, and later by the full approved release tuple once currency-definition release IDs exist. Never sum unlike currencies or unlike precision contexts. Unknown-provenance rows must not be silently interpreted as known totals.

### 2. Merchant order list ignores persisted order precision

File: `src/routes/dashboard.tsx`

- Lines 21–27: `money()` formats every amount by dividing by 100 and fixes `maximumFractionDigits: 2`.
- Lines 617–623: order rows pass only `total_minor` and `currency`, not `currency_minor_digits` or a provenance state.
- Backend order type at `src/lib/api/commerce.functions.ts` line 28 already declares nullable `currency_minor_digits`, but the display formatter does not consume it.

**Required contract:** the order DTO and shared formatter must preserve the immutable order-time amount/currency/digits tuple. A NULL or otherwise unknown precision must render an explicit unknown-provenance state, not a guessed major-unit amount. Current product metadata must never rewrite an old order's display context.

### 3. Owner Budget Surplus aggregation and presentation omit precision provenance

File: `src/lib/api/commerce.functions.ts`

- Lines 1100–1107: detailed minor entries select amount and currency but omit `currency_minor_digits` and definition release identity; aggregate totals group only by `currency,bucket_key`.
- Lines 1111–1118: TAHAWY entry counts group only by `currency,component_key`, omitting source precision/release context.

File: `src/routes/developer.tsx`

- Lines 49–56: `formatMinor()` resolves digits from runtime `Intl` and scales `amountMinor / 10 ** digits`.
- Lines 295–298 and 329–333 render aggregate and detail rows through this formatter.
- The aggregate row key at lines 295–297 uses only currency and bucket.

**Required contract:** the API must expose the persisted source tuple and provenance state; aggregate identity must include every authoritative grouping dimension; UI must format using persisted source-time digits only. Runtime Intl may localize separators/symbols but must not establish historical scaling. Preserve exact integer serialization and explicit overflow behavior.

### 4. Backend order snapshot is present but not fully surfaced

File: `src/lib/api/commerce.functions.ts`

- Line 28: Order type contains nullable `currency_minor_digits`.
- Lines 355–397: order placement reads and validates product precision.
- Lines 423–424: order insert copies product precision into `orders.currency_minor_digits`.

This proves a numeric snapshot is available in the order write path. It does not prove release provenance, complete descendant propagation, or read-model/UI correctness.

### 5. Public product catalogue and merchant inventory (additional finding)

Exact-head inspection of `listProducts` and the public home route found another consumer omitted from the initial three-surface audit:

- `src/lib/api/commerce.functions.ts`, `listProducts`: SQL projects `price_minor,currency` but omits `currency_minor_digits`, although the backend Product type permits it.
- `src/routes/index.tsx`: local Product type omits precision and `money()` divides by 100 with a two-digit maximum.
- `src/routes/dashboard.tsx`: inventory product rows use the same two-digit formatter; the merchant product query also does not project precision.

This expands the known migration surface to the public catalogue and merchant inventory. It reinforces that a shared contract is required before route-local changes.

The proposed shared DTO, exact amount serialization, provenance handling, aggregate semantics and ordered migration plan are recorded separately in `docs/PDSE-MONETARY-READ-MODEL-CONTRACT-DRAFT-20261112.md`. That document is explicitly a draft, not an approved runtime contract.

## Dependency and implementation order

1. Freeze a shared money-display/read-model DTO contract with explicit `known` vs `unknown` provenance and exact amount serialization.
2. Inventory every API projection and consumer of the affected DTOs, including storefront, merchant dashboard, owner ledger, exports/reports and tests. Do not assume the three routes above are exhaustive.
3. Define safe aggregate semantics for mixed currency, precision, unknown provenance, JS safe-integer limits and SQLite signed-64-bit overflow.
4. Only after currency-definition release governance is approved, extend the tuple with immutable release IDs and migrate all writers/readers in one coordinated lineage.
5. Implement backend read models first, then shared formatter, then route migrations. Keep shared API/formatter contracts frozen before route work.
6. Add focused migrated-DB tests and UI/API assertions after the DTO and source contracts are approved. Do not start with isolated display tests that encode an unapproved contract.

## Acceptance evidence required

- A fulfilled EGP order displays using its stored order exponent.
- Legacy order with NULL precision is visibly unknown and never scaled by a default.
- Product precision changes cannot alter historical order presentation.
- Merchant KPI partitions by full verified monetary context and does not return a mixed-currency scalar.
- Budget Surplus detail and totals retain source context; same currency with differing precision/release does not collapse.
- TAHAWY summaries preserve exact decimal text and partition by the source context; no JS Number or SQLite REAL aggregation.
- Unsafe JS numbers and SQLite integer overflow fail deterministically without writes.
- Owner-only Budget Surplus access and existing disabled payout/settlement boundaries remain intact.
- Storefront, merchant, owner and exports use the same DTO/formatter contract.

## Non-claims and safety boundary

This audit does not claim the complete repository-wide read-model/export inventory is finished. It does not authorize a formatter, API change, migration, registry seed, historical backfill, currency expansion, settlement, payout, production write, merge or deployment. No code or test was changed. This is static source evidence only.


## Precision-snapshot migration reconciliation

Review of `migrations/0183_tahawy_source_currency_precision_snapshot.sql` and `migrations/0184_product_order_currency_precision_snapshot.sql` confirms that numeric precision provenance is already persisted for the supported EGP product/order path. Migration 0184 backfills EGP/2 based on the documented historical writer contract, leaves other currencies unknown, enforces product/order precision immutability and requires the order precision to match the exact product snapshot. `placeOrder` rejects missing precision and includes it in its stock/price CAS and order insert.

Migration 0183 adds nullable source precision to Association/referral reward descendants and deliberately leaves historical rows NULL where creation-time precision was not captured. The read-model remediation must preserve these unknown states. Do not confuse the remaining missing currency-definition release identity with the already-implemented numeric precision snapshot.

The current gaps are therefore projection/consumption gaps, not absence of the entire product/order precision writer contract. No writer/migration change is authorized by this audit.


## Descendant-ledger provenance coverage

The migration review confirms `0183` adds immutable source precision to Association pool rewards, Association TAHAWY rewards and referral-tree rewards. The inspected DDL for `budget_surplus_entries`, `budget_surplus_tahawy_entries` and `transaction_referral_rewards` does not add the same direct source-precision field. Their source tuple must be traced through immutable allocation/order relationships before any read model treats the precision as known. No source-time currency-definition release ID was established in these inspected ledger definitions. Preserve unknown state when the parent chain cannot prove the exact tuple; no schema changes or historical backfill are authorized.


## Immutable parent-chain precision trace — 2026-11-12

The descendant-ledger review now has a more precise result than “no direct precision column means unknown”:

- Migration 0008 requires each commission allocation to match an accepted order by order ID, gross amount and currency.
- Migrations 0034/0035 make allocation identity, order ID, currency and financial facts immutable and prevent deletion.
- Migrations 0030/0062 protect the allocated order's commercial and currency snapshot.
- Migration 0184 makes the order's numeric precision snapshot immutable, with only a one-time NULL-to-product-snapshot fill.
- Budget Surplus entries are allocation-linked, must match allocation currency, and are immutable (0063).
- Transaction referral rewards carry allocation/order identity, match allocation currency and have immutable financial facts (0064).
- Commission component accruals and TAHAWY Budget Surplus entries are allocation/order-linked, currency-matched and immutable (0068).

Consequently, a read model may derive numeric precision from the immutable order chain only when allocation-to-order identity is exact, any descendant order ID agrees, every currency value agrees, and order precision is non-NULL and valid. Missing parent rows, mismatches, or NULL precision remain unknown/fail-closed. For descendants that already have a direct source_minor_digits, prefer that direct source snapshot when present and detect any conflict with the parent chain.

Historical EGP orders may provide a recoverable numeric precision because 0184 backfills EGP/2 under the documented historical writer contract. Historical non-EGP rows with NULL order precision remain unknown. No descendant chain establishes an immutable currency-definition release ID, so release provenance remains unresolved.

The full evidence and proposed migrated-DB test matrix are recorded in docs/PDSE-MONETARY-READ-MODEL-CONTRACT-DRAFT-20261112.md, section 16. This remains a design refinement only; no runtime code, schema, migration or financial data was changed.


## Referral Tree precision persistence correction — CI verified

The Referral Tree settlement writer previously constructed expected `source_minor_digits` from the immutable order and included it in readback comparison, but omitted the field from its fixed bulk-insert contract and insert column list. The correction adds the field to both lists and asserts persisted EGP precision in the SQLite settlement integration test. Combined CircleCI status for exact commit `616c6311adaed2b9748855324128979d398af363` is `success`. This closes the identified write-path omission for newly settled Referral Tree rewards; it does not backfill older rows or establish currency-definition release identity.

## Association precision writer reconciliation — CI/status recheck

The current Association fulfillment path already includes `source_minor_digits` in both `association_pool_rewards` and `association_reward_tahawy` INSERT statements, binding the validated immutable `order.currency_minor_digits`. The TAHAWY claim path also compares the Association TAHAWY source precision against the paired minor-unit reward precision. No duplicate code change was warranted. This is static source evidence, not a new runtime test; historical NULL rows and downstream read-model projection gaps remain open. Exact branch HEAD `0a5f577a31c92a7e36fd9b33c99a1ead2a1dc26e` reports combined CircleCI status `success`.

## Descendant-ledger precision chain and TAHAWY aggregation readback — 2026-11-12

**Source checkpoint:** `ad06c9a088e37f0b17e3ff40047a9d70bee67f2c`. Static inspection only; no runtime source or migration changed.

1. **Transaction referral rewards:** migration 0064 stores allocation ID, order ID and currency, guards currency against the allocation, and freezes those financial identities. Allocation order/currency are immutable under 0034; allocated order currency is immutable under 0030; order precision is snapshotted under 0184. Thus precision is derivable only through a validated child → allocation → exact order chain. The settlement writer itself rejects missing or invalid order precision before creating the child rows.
2. **Live-currency Budget Surplus:** migration 0063 stores allocation ID/currency, checks currency against the allocation, and makes entries immutable/no-delete. It has no direct precision field. Derive precision only from the allocation's immutable order and the order's persisted precision, otherwise mark unknown.
3. **TAHAWY Budget Surplus and component accruals:** migration 0068 ties both ledgers to immutable allocation/order snapshots (component accruals have explicit order ID and an exact allocation snapshot trigger; TAHAWY surplus uses allocation ID and currency). Migration 0165 blocks replacement writes for both. Neither ledger currently carries a source currency-definition release ID. Precision may be derivable through the exact immutable order parent, but release provenance is not.
4. **Blocking TAHAWY read-model mismatch:** migration 0072 stores only `source_currency` and `source_minor_digits` in `tahawy_aggregation_book_entries`; it does not define `source_currency_definition_release_id`. The shared summarizer in `src/lib/commerce/tahawy-aggregation.ts` requires that field and throws if it is absent. The account endpoint at `src/lib/api/commerce.functions.ts` lines 1230–1237 selects/types only the two persisted context fields, then calls the strict summarizer at lines 1241–1245. Consequently the endpoint's currency-context aggregation fails closed for every non-empty row set under the current code/schema contract. No release identity may be fabricated from current currency metadata.

**Next gate:** owner decision on whether this ledger may carry a nullable/unknown release context or must persist an immutable source-definition identity. Until then, do not weaken the summarizer, add a migration, or invent release provenance. This is a P0A-3 evidence finding; P0A-6 read-model contract remains unapproved.

## Referral reserve and reclassification precision lineage — 2026-11-12

Follow-up migration scan confirms that referral reserve lineage is stronger than a mere allocation-ID convention:

- Reserve identity cannot be reassigned after insertion (migration 0033).
- Settlement creation requires exact allocation/order/reserve linkage and currency agreement (migration 0122). The settlement header's only permitted update is preparing → committed; its allocation ID, order ID, currency and attribution facts are immutable, and deletion is blocked (same migration). Migration 0163 adds no-replace protection.
- Reclassification rows carry settlement ID, allocation ID and currency; their insert guard validates the preparing settlement, reserve, allocation and currency relationship. Reclassification facts are immutable/no-delete under 0122; migration 0163 adds no-replace protection.
- Migration 0130 constrains referral reward fact updates to the matching preparing reclassification. Reward financial facts are otherwise immutable.

**Precision disposition:** reclassification and reserve descendants can derive precision through the verified chain child → settlement → allocation → order. This is safe only after checking all exact identities and currency matches, then reading a non-NULL valid `orders.currency_minor_digits`. It does not establish a currency-definition release ID. No code or migration changed.


## TAHAWY aggregation read-path release-context mismatch — 2026-11-12

Exact source trace:

- The pure summarizer requires a non-empty `source_currency_definition_release_id` on every entry.
- The API reader selects only `entry_kind, route_choice, amount_tahawy, source_currency, source_minor_digits` from `tahawy_aggregation_book_entries`; its row type omits release identity.
- Migration 0072 creates that book without a release-identity column. Migration 0182's Referral Tree claim guard verifies amount, source currency and source precision only; it cannot establish a release identity.
- The API passes the selected rows into the strict summarizer and catches validation errors by returning a ledger-verification failure response.

For non-empty ledger results, the current reader therefore cannot provide a required summarizer field and fails closed. This is a confirmed read availability defect. Do not fix it by relaxing the helper or fabricating release IDs. A durable correction requires approved immutable currency-definition release governance and coordinated schema/source/claim/reversal equality changes. Empty ledgers are not affected in the same way.

**Classification:** static source/schema evidence only; no test executed and no runtime/schema/financial change made.


## TAHAWY currency-context test/helper contract mismatch — 2026-11-12

The helper requires a non-empty `source_currency_definition_release_id` before grouping. The focused test file `tests/tahawy-currency-context-reversals.test.ts` omits this field from every fixture, including the nominal success case. Static comparison therefore shows that these tests currently stop at release-identity validation and do not reach their intended reversal-isolation assertions. The test scenarios should be retained but updated only when persisted release identity is approved and supplied by source evidence; arbitrary fixture IDs would mask the unresolved production read path.

**Classification:** static source/test comparison only; tests not executed; no code changed.

## 22. TAHAWY account reader now states its legacy fail-closed boundary explicitly — 2026-11-12

The current account reader's SQL projection and TypeScript row shape omit currency-definition release identity, while `TahawyCurrencyContextEntry` requires it. Migration 0072 confirms that the book schema cannot supply this field. Passing these incomplete rows directly to the summarizer relied on a caught runtime validation error and obscured the invariant.

A narrow read-path correction now checks the fetched row set before invoking the strict helper:
- non-empty legacy book: return the existing ledger-verification error immediately;
- empty book: summarize an empty array and return an empty context list;
- no casts, placeholder IDs, current-ISO inference, schema changes, or financial writes.

This preserves the prior externally visible fail-closed outcome for every non-empty legacy ledger while making the database/type boundary explicit. It is not proof that non-empty aggregation reads are fixed. Unit fixtures for the pure summarizer now provide explicit synthetic release IDs, including a same-currency/same-precision/different-release reversal isolation case; those IDs are test-only and are not valid production registry records.

**Verification:** source diff reviewed; CI status for the new commit had not yet appeared at the time of this note. No local Bun test execution and no hosted D1 validation are claimed.


## 23. Exact-head CI status correction and source-guard refinement — 2026-11-12

The verification note in section 22 was accurate when written: the new commit's CI status had not yet appeared. The branch subsequently advanced to exact HEAD `46eb7f142754bfcc8ccbb0b09f39513cb08e417d`, and GitHub's combined status for that exact commit reports `ci/circleci: verify = success`. This corrects the point-in-time pending note; it does not claim hosted D1 verification, artifact-content inspection, or completion of T0–T6.

A further static re-read of migrations 0075, 0152, 0181, 0182 and 0183 confirms that the TAHAWY claim guards already enforce beneficiary/source identity, held state, source amount, currency and numeric precision; Association additionally matches and reserves its paired minor-unit projection. The unresolved gap is specifically currency-definition release identity: none of these source/claim guards can compare a release ID, and migration 0072 cannot include it in exact reversal equality. This strengthens the source-tuple evidence but does not close release provenance or restore non-empty account-ledger reads.

**Verification boundary:** exact-head CircleCI status only; source/migration review only for the additional guard findings. No local Bun run, hosted D1 test, artifact download/inspection, schema change or financial write is claimed.


## 24. Upstream product/order precision lineage reviewed — 2026-11-12

The current product writer is EGP-only: it validates entered price using two digits, resolves EGP precision through the runtime Intl helper, and persists the resulting precision on the product. Migration 0184 backfills only historically supported EGP rows to precision 2, leaves other currencies NULL, and enforces product/order precision matching and immutability. The order writer then reads that exact product snapshot, rejects unknown precision, includes precision in the stock compare-and-decrement condition, and copies it to the immutable order.

Commission allocation insertion is constrained to the accepted order's exact gross amount and currency, and allocation financial facts are immutable. However, the allocation row itself has no precision or currency-definition release identity. The order is therefore the authoritative precision parent for descendants that can join it exactly; it is not a source of a historical currency-definition release ID. Referral Tree and Association TAHAWY source rows now capture numeric precision through migration 0183, but still have no release identity.

**Audit conclusion:** numeric precision has a defensible EGP product→order lineage and selected descendants preserve it. Release provenance is absent at product/order/allocation and remains absent in the TAHAWY claim/book/reversal/read path. Do not infer release identity from EGP/2 or runtime Intl. This is source review only; no runtime or financial behavior changed.

**Verification:** this documentation update does not constitute test execution. The latest branch commit's CircleCI status must be checked independently; hosted D1 verification remains open.


## 25. FX conversion release-provenance boundary — 2026-11-12

The reporting/comparison conversion writer validates source amount, currency and precision against the fulfilled order's immutable snapshot. The FX rate snapshot itself is immutable and binds currency pair, scaled rate, source/reference and timestamps. The conversion record persists both currencies and numeric precisions, rounding rule and arithmetic-rule version.

However, target precision is still resolved at write time through runtime Intl/ICU metadata, and neither the conversion nor the FX snapshot stores source/target currency-definition release IDs. Existing database guards protect pair matching, timestamps, immutability, idempotency and arithmetic-rule version, but do not supply definition provenance. The writer explicitly rejects settlement purpose; the table's settlement enum is not authorization to settle.

**UI/read-model consequence:** conversion amounts must remain tied to the persisted conversion record and exact source order; do not reformat historical target values using current Intl metadata or treat an FX snapshot ID as a currency-definition release. Future registry adoption must pin both source and target releases and include them in exact replay/readback checks.

**Classification:** static writer/schema review only; no FX or settlement behavior changed and no hosted D1 validation is claimed.
