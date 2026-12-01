# Currency Precision Snapshot Contract (P0-B)

**Status:** design contract / not implemented  
**Reviewed branch:** `feat/partial-reversal-on-referral-settlement-stack-20261104`  
**Source checkpoint:** `766c8be08129cd5f97d98d0e7930e732b5b00af3`  
**Date:** 2026-11-03

## 1. Verified current path

1. `createProduct` in `src/lib/api/commerce.functions.ts` accepts a major-unit price, validates it using `majorToMinorUnits(price, 2)`, then inserts `price_minor` with currency hard-coded to `EGP`. The writer therefore currently assumes EGP precision = 2, but does not persist a separate precision snapshot.
2. `placeOrder` reads `price_minor` and `currency` from the selected product, calculates integer minor-unit amounts, and inserts `unit_price_minor`, `total_minor`, `commission_basis_minor`, and `currency` into `orders`. It does not insert a currency precision field.
3. `orders` commercial fields are protected by migration `0062_order_snapshot_immutable.sql`; this guard currently does not include currency precision because no such column exists.
4. Fulfillment reads the accepted order's `commission_basis_minor` and `currency`, then inserts `commission_allocations`; the allocation snapshots the 250bp rate/version and commission component amounts but not currency precision.
5. Minor-unit reserve/reward rows copy currency from the allocation but do not copy precision. The affected families are `commission_reserves`, `referral_tree_rewards`, `transaction_referral_rewards`, and `association_pool_rewards`.
6. TAHAWY source reward rows (`association_reward_tahawy`, `referral_tree_rewards` TAHAWY-related evidence where applicable) store exact TAHAWY integer text and currency but do not independently establish the original sale's minor-unit exponent.
7. `currency_conversions` stores `source_minor_digits` and `target_minor_digits` for a specific FX conversion, but those values are conversion context, not a substitute for the original order's source-currency precision snapshot.

## 2. Contract for new records

- The commercial price's currency and precision must be established at product creation from a versioned, server-controlled currency definition, never from client-supplied precision. Existing listings retain their pinned definition for new orders across release supersession; only an explicit, audited owner suspension blocks new orders on that release.
- For the currently implemented product writer, the only accepted currency is hard-coded `EGP`; its current two-digit assumption must become an explicit persisted snapshot rather than an implicit constant. This describes the present code, not an activated registry release.
- The order must copy the product's immutable currency + precision snapshot in the same insert that records the commercial price. The order must not look up a mutable currency registry later to reconstruct historical precision.
- The commission allocation must copy the exact order snapshot. Every minor-unit reserve/reward source row must copy the allocation snapshot and be database-checked against it.
- Currency precision is an integer exponent in the supported range 0–4, but a valid range alone does not establish correctness. The authoritative currency definition/version must also be traceable.
- All new financial writers must fail closed if the source snapshot is absent, malformed, or inconsistent. No fallback to caller input, current exchange-rate metadata, or a mutable lookup is allowed.
- Historical products/orders/allocations without reliable source precision remain legacy/unverifiable for partial-reversal purposes. Do not backfill by assuming 2 digits merely because the present product writer uses EGP.

## 3. Ordered schema and writer rollout

1. Add a versioned server-side currency definition for supported product currencies; initially retain EGP-only behavior unless the owner explicitly approves broader product currency support. New products must use the active approved release. Existing listings continue using their pinned release for new orders unless the owner explicitly suspends that release for transaction use; superseding a release alone does not invalidate those listings. A legacy listing with unknown provenance remains readable but cannot create precision-dependent new orders.
2. Add nullable precision + definition-version snapshots to products and orders. Nullable preserves historical rows; new product/order writer paths must always populate them.
3. Extend the order commercial-snapshot immutability trigger to cover both precision and definition version; add product precision immutability after the product has orders.
4. Extend `commission_allocations` with the order's precision snapshot and guard allocation inserts against the exact accepted order snapshot.
5. Extend all four minor-unit source families (reserve, referral-tree reward, transaction-referral reward, Association reward) with precision snapshots and allocation-match guards. Enumerate every writer before applying NOT NULL semantics to new rows.
6. Update all test fixtures and migration smoke tests. Add negative tests for missing precision, mismatched exponent/version, attempts to mutate product/order/allocation precision, and historical rows remaining nullable/fail-closed.
7. Only after steps 1–6 pass on the exact PR head may partial-reversal evidence/writers resume.

## 4. Non-goals and safety

- This contract does not enable FX, live-currency settlement, payout, reserve release, refund, chargeback, or TAHAWY issuance.
- It does not rewrite historical orders, allocations, reserves, or rewards.
- It does not authorize converting all products to arbitrary currencies.
- Existing 1% / 50-40-10 helper remains deprecated historical compatibility; new orders continue using the separately versioned 250bp / 50-20-20-10 policy.
- No production database or live money path is changed by this design document.


## 5. Expanded downstream writer inventory

A second exact-branch scan identified additional financial amount-bearing rows that must be included in the propagation matrix; the first pass's list was not exhaustive:

- `budget_surplus_entries`: minor-unit amount + currency; inserted from the fulfillment path for Association remainder and by the referral settlement writer through bulk JSON inserts.
- `commission_reserve_reclassifications`: minor-unit amount + currency; inserted in the same atomic settlement batch. It is immutable evidence connecting the held reserve to a reward/surplus destination.
- `referral_tree_reward_path_contributions`: minor-unit path contribution + currency; inserted as child evidence for aggregate tree rewards. It is not a separate payout destination, but its amount must remain tied to the same allocation context.
- `referral_tree_rewards` and `transaction_referral_rewards`: inserted by `src/lib/commerce/referral-settlement-writer.ts` using the shared `addBulk` helper and `json_each(?)`, not by direct SQL statements in the API handler.
- `transaction_referral_reward_route_participants`: no amount column; it is route-role evidence and needs no independent monetary precision field, but its identity must remain tied to the settlement and reward.
- `commission_referral_settlements`: stores currency but no amount; its currency must continue to match the allocation/reserve. It is a settlement header, not a monetary destination.
- `commission_component_accruals` and `association_reward_tahawy`: TAHAWY integer-text facts. Their currency is source context, but the original sale minor-unit exponent must be inherited/traceable through the allocation and order snapshot, not reconstructed from TAHAWY values.

The full propagation matrix therefore includes: `orders` → `commission_allocations` → `commission_reserves`, `association_pool_rewards`, `referral_tree_rewards`, `transaction_referral_rewards`, `budget_surplus_entries`, `commission_reserve_reclassifications`, and `referral_tree_reward_path_contributions`. The two TAHAWY reward/accrual families must reference the same allocation source context. Child evidence rows must be database-checked against the parent snapshot; they are not independent source-of-truth rows.


## Additive schema contract decision — 2026-11-03 21:32 UTC

This section fixes the proposed column contract for implementation review; it does not itself change runtime behavior or database schema.

### Canonical source fields

Use two nullable, legacy-compatible columns on each monetary source row:

- `currency_minor_digits INTEGER`: integer exponent, constrained to 0–4.
- `currency_definition_release_id TEXT`: non-empty, server-issued immutable version identifier.

The field names deliberately distinguish the source's monetary exponent from TAHAWY aggregation's existing `source_minor_digits` claim-context field. For a newly created EGP product, the server resolves the one supported definition `EGP / 2 / egp-v1`; clients cannot submit or override either field. Do not accept arbitrary currency/exponent pairs. No new currency is enabled until its definition and tests are explicitly added.

### Required propagation order

1. `products`: persist the server-resolved currency definition when a product is created. Legacy rows may remain NULL.
2. `orders`: copy both values from the selected product within the same atomic conditional order/stock write. Order immutability trigger must freeze currency, exponent and definition version together.
3. `commission_allocations`: copy the exact order values in the fulfillment batch. Allocation's existing immutable financial-facts trigger must include both new fields.
4. Minor-unit descendants: add both fields to `commission_reserves`, `association_pool_rewards`, `budget_surplus_entries`, `referral_tree_rewards`, `transaction_referral_rewards`, `commission_reserve_reclassifications`, and `referral_tree_reward_path_contributions`. Insert guards compare both fields to the linked allocation; for path contributions also compare to the aggregate reward.
5. TAHAWY descendants: add the same source definition context to `commission_component_accruals`, `budget_surplus_tahawy_entries`, `association_reward_tahawy`, and referral-tree TAHAWY reward rows. `tahawy_aggregation_book_entries` retains its existing `source_minor_digits` column for claim snapshots and adds `source_currency_definition_release_id`; claim values must be selected from the exact source allocation, not the runtime registry.
6. Settlement header: `commission_referral_settlements` should carry the allocation's precision/version snapshot too, so every reclassification and settlement readback is traceable to one exact source context.

### Guard semantics

- New monetary product/order/allocation writes require both fields to be non-NULL and internally valid; legacy rows remain NULL and are not backfilled.
- For a new order, product and order currency, exponent and version must match exactly.
- For a new allocation, order and allocation currency, exponent and version must match exactly.
- For every child financial row, its allocation and its own currency, exponent and version must match exactly. Do not rely on currency-only guards.
- Existing immutable fact triggers must be replaced additively with equivalent guards extended to the new fields; do not drop existing financial caps, conservation checks, append-only rules or payout gates.
- A legacy source with NULL precision/version is not eligible for a precision-dependent TAHAWY claim or partial reversal. Reject before inserting a claim/reversal; do not reconstruct the missing value from `getCurrencyMinorDigits` or the present-day ISO registry.
- All aggregate queries and display grouping that combine minor-unit rows must group by currency + exponent + definition version. TAHAWY grouping must add the definition version to its existing currency + source_minor_digits context.

### Version identifier and storage policy

No production currency-definition release is currently established by this contract. `EGP / 2 / egp-v1` is a historical synthetic fixture/placeholder only and must never be treated as a provisioned or activated release. Production release identity must use the canonical `currency_definition_release_id` selected from an approved immutable registry release. Release identifiers are immutable and are not reused for a changed definition. A future definition change creates a new release; it never updates existing product/order/allocation/ledger snapshots. The first migration should only establish the columns and guards; it must not introduce a generic FX engine or enable any new currency.

### Migration/test acceptance gate

The additive migration is acceptable only when the schema harness can apply it in lexical order and tests prove: (a) server-owned EGP snapshot creation; (b) product→order→allocation exact propagation; (c) rejection of NULL or mismatched values for new financial writes; (d) immutability of every snapshot field; (e) equality across every minor-unit and TAHAWY descendant; (f) legacy NULL rows remain readable but fail closed for claims/reversals; (g) fulfillment and referral-settlement batches roll back completely on injected failure; and (h) owner/dashboard formatting and aggregation use stored context. No test may convert TAHAWY arbitrary-precision text through SQLite numeric casts or JavaScript Number.

## Production read/write provenance audit — 2026-11-04

**Status:** source inspection only; no runtime code, schema, or financial behavior changed.

### Confirmed P0 reader/writer gaps

| Path | Current source read | Current precision handling | Required correction |
|---|---|---|---|
| `recordMyTahawyAggregationChoice` — referral-tree claim | Reads `referral_tree_rewards` joined to `orders`; the query does not join the exact `commission_allocations` row. | Calls `getCurrencyMinorDigits(source.currency)` at claim time, then inserts that result into `tahawy_aggregation_book_entries.source_minor_digits`. | Join the entitlement to its exact allocation and read the stored allocation exponent + definition version. Reject missing, malformed, or inconsistent snapshots before claim insertion. |
| `recordMyTahawyAggregationChoice` — Association claim | Joins `association_reward_tahawy`, `association_pool_rewards`, and `orders` using order/allocation/merchant/currency identity. | The selected source still omits allocation precision/version and derives digits from the mutable runtime currency registry. | Join the exact allocation and validate both the Association source row and allocation context. |
| TAHAWY claim idempotency/readback | Existing and retry reads return source currency and `source_minor_digits`. | No `source_currency_definition_release_id` is selected or compared. | Include the version in initial lookup, retry readback, replay equality, response context, and inserted claim row. |
| `getMyTahawyAggregationLedgerStatus` | Reads `source_currency` and `source_minor_digits` from the claim book. | `summarizeTahawyAggregationByCurrencyContext` groups by `currency:minorDigits`. | Add the immutable definition version to the row type, validation, grouping key, sort, and returned context. |
| `getOwnerBudgetSurplusLedger` — minor units | Reads amount, currency, bucket and identity only from `budget_surplus_entries`. | Totals group by `currency,bucket_key`; precision/version are not selected. | Read stored precision/version and group totals by `currency,currency_minor_digits,currency_definition_release_id,bucket_key`. |
| `getOwnerBudgetSurplusLedger` — TAHAWY | Reads amount text, currency, component and identity from `budget_surplus_tahawy_entries`. | Counts group by `currency,component_key`; source precision/version are not selected. TAHAWY amount text is correctly not SQL-SUMmed. | Return and group source context by `currency,currency_minor_digits,currency_definition_release_id,component_key`; preserve exact text arithmetic. |
| `createOrderReportingConversion` | Reads fulfilled order amount/currency and an exchange-rate snapshot. | Resolves both source and target digits using `getCurrencyMinorDigits` at request time. | Source digits/version must come from the immutable order snapshot. Target precision/version must be an immutable, server-owned snapshot associated with the exact rate/target definition. |
| `persistCurrencyConversion` | Re-reads the rate snapshot, then persists the supplied conversion facts. | Re-resolves both exponents from current runtime metadata and rejects differences; conversion rows preserve digits but not currency-definition versions. | Validate against the saved source-order and target/rate definition snapshots; persist both definition versions. Keep the writer reporting/comparison-only. |

### Settlement writer readback gap

The referral settlement writer's exact readback currently selects currency and amount fields for reclassifications, tree rewards, path contributions, transaction rewards, and Budget Surplus, but does not select or compare source precision/version. The settlement header readback similarly checks currency but not precision/version. Once the additive schema lands, the readback contract must compare every destination row and the header to the exact allocation snapshot; otherwise a successful batch acknowledgement could still conceal a mismatched child context.

### Implementation ordering and gates

1. Establish the canonical server-owned `EGP / 2 / egp-v1` definition and product → order → allocation snapshots.
2. Extend immutable triggers and every minor-unit/TAHAWY descendant writer, including the referral settlement batch and its exact readback.
3. Extend TAHAWY claim-book schema and all claim/replay/reversal readers and writers. A claim must resolve through the exact allocation, never through current currency metadata.
4. Extend Budget Surplus owner reads and every grouping key with the stored definition version.
5. Define and persist target-currency precision/version on the exact exchange-rate snapshot; keep FX reporting/comparison isolated from settlement.
6. Add populated historical fixtures and negative tests for legacy NULL, mismatched exponent/version, idempotent replay, atomic rollback, and display grouping.

**No migration should be authored yet.** The product/order/allocation snapshot writer inventory and all production descendants still need a complete exact-branch trace, including Association fulfillment writers, component accrual writers, reversal readers, and every owner/dashboard consumer. Historical rows with missing source context remain readable where safe but must fail closed for precision-dependent claims or reversals; never backfill a version by assumption.

### Product → order → allocation source-chain trace — 2026-11-04

The exact branch source confirms the missing snapshot begins before the previously documented claim/read-model gaps:

- `createProduct` validates and converts the submitted major-unit price with `majorToMinorUnits(price, 2)`, then inserts `price_minor` and hard-coded `currency='EGP'`. It does not persist a currency exponent or definition version.
- `placeOrder` reads product `price_minor` and `currency`, conditionally decrements stock, and inserts `unit_price_minor`, `total_minor`, `commission_basis_minor`, and `currency` in the same D1 batch. It does not copy precision/version because the product has no such snapshot.
- The fulfillment path inserts `commission_allocations` from the accepted order's currency and `commission_basis_minor`, with commission-rate and rule-version snapshots, but no currency precision/version. The order status transition and allocation creation are guarded in the same batch.
- The same fulfillment batch writes `commission_component_accruals`, referral reserve rows, Association minor-unit rewards, Association TAHAWY rewards, and Association TAHAWY Budget Surplus. These rows are linked to `allocation_id`, but their current insert column lists do not carry the source precision/version.
- Association minor-unit Budget Surplus is derived from the allocation's `association_pool_minor` and currency; the writer currently copies currency only. Association TAHAWY reward and remainder rows copy the order currency and allocation identity but no original-sale precision/version.

This confirms that the fix must start at product creation and propagate atomically through order placement and fulfillment. Adding precision only to the claim book or downstream settlement writer would preserve an incomplete provenance chain and would not be accepted.

### Exact read-model and conversion checks — 2026-11-04

The follow-up read confirmed these concrete implementation details:

- `summarizeTahawyAggregationByCurrencyContext` currently validates currency and exponent, then uses only `currency:minorDigits` as its map key. Two definitions with the same currency code and exponent would be silently combined. Its returned context also has no definition-version field.
- `getMyTahawyAggregationLedgerStatus` selects only `source_currency` and `source_minor_digits`; the response does not expose or verify a definition version. The SWENETR issuance/settlement switches remain explicitly disabled, so this is a provenance/read-model defect, not evidence of live issuance.
- `getOwnerBudgetSurplusLedger` returns the latest 500 minor-unit rows and groups lifetime totals by `currency,bucket_key`. Its TAHAWY view returns decimal text without SQLite SUM (correct for arbitrary precision), but its count grouping is only `currency,component_key`. Neither query selects a stored source exponent/version. Owner-only authorization remains fail-closed.
- `createOrderReportingConversion` derives source amount/currency from the authenticated merchant's fulfilled order and validates the exact exchange-rate snapshot's source currency. However, it obtains source and target exponents from `getCurrencyMinorDigits` at request time. It then delegates to `persistCurrencyConversion`, which independently re-resolves both exponents from the same current registry and stores only the numeric exponents, not their definition versions.
- The conversion writer is deliberately restricted to `reporting` and `comparison`; it rejects `settlement`. That boundary must remain intact. A target-currency precision/version snapshot must be bound to the exact exchange-rate snapshot before the reporting path is upgraded.
- The authenticated TAHAWY claim path rejects unfulfilled orders and rewards not in `held` state, and it rejects direct-live-currency choice. Those safety gates must be preserved while replacing runtime-registry precision with allocation-sourced immutable precision/version.

### Reversal validator alignment

The pure partial-reversal validator now treats currency definition version as part of the immutable source context, alongside currency code and source minor digits. The corresponding tests cover candidate-version mismatch, malformed original version, and prior-reversal version drift. This is validation-only: there is still no append-only reversal evidence table, database writer, transactional source lock, or integration with reserve/reward state transitions. It does not authorize refunds, chargebacks, releases, or payouts.

### Remaining audit boundary

This source pass has not yet proved every owner/dashboard reader, every non-API FX snapshot creator, or every reversal consumer across the full repository. The next audit must enumerate those paths from the exact PR branch before any migration is drafted. The migration gate remains closed.


### Repository-wide source consumer sweep — 2026-11-04

The exact PR #71 branch tree was enumerated and 55 TypeScript/TSX files under `src/lib/` plus the storefront, merchant dashboard, and owner/developer routes were fetched and scanned for currency precision, FX snapshot, ledger, Budget Surplus, TAHAWY aggregation, and reversal references.

- No production `INSERT`/update creator for `exchange_rate_snapshots` was found in those 55 source files. The only production source references found are reads: the authenticated order-reporting API reads a selected snapshot, and `persistCurrencyConversion` reads it again. Snapshot provisioning/administration therefore remains outside the inspected application source and must be identified before a versioned target-precision contract can be implemented end-to-end.
- No production database writer or source-specific partial-reversal persistence path was found in the scanned source. `partial-ledger-reversal.ts` remains a pure validator. TAHAWY aggregation has a read-side ledger summarizer for rows whose `entry_kind` is claim/reversal, but this is not a general reserve/reward reversal workflow. Do not infer that partial reversals are operationally enabled.
- Presentation consumers found in the scanned routes: storefront and merchant dashboard format minor amounts by dividing by 100 and cap display precision at two digits; the owner/developer route derives display digits from runtime `Intl`. These are presentation paths, not accounting authority. Before enabling non-EGP product/order currencies, replace fixed-100 formatting with the stored source exponent and provide a graceful invalid/legacy-context state; owner formatting must not be mistaken for the accounting registry.
- The owner Budget Surplus backend remains the only inspected source projection for the dedicated minor-unit and TAHAWY surplus ledgers; its missing persisted precision/version fields and grouping dimensions remain as listed above. TAHAWY amount strings must remain exact text/BigInt and must not pass through SQLite numeric aggregation or JavaScript Number.

**Boundary:** this is a bounded scan of 55 application source files on the named PR branch, not a claim about external provisioning, generated code, production data, or connected services. No tests were executed and no runtime/schema/financial behavior changed.


### FX snapshot provisioning audit — 2026-11-04

A focused follow-up checked the schema and test setup after the application-source sweep:

- `migrations/0018_currency_conversion_snapshots.sql` creates `exchange_rate_snapshots`, its pair/time index, immutable update/delete triggers, and the conversion-to-snapshot currency-pair guard. It does not seed a production rate or define an application-facing snapshot provisioning workflow.
- Later inspected FX migrations (including `0073_currency_conversion_canonical_identity.sql` and `0074_tahawy_aggregation_fx_snapshot_consistency.sql`) add identity/evidence guards; they do not create exchange-rate snapshots.
- `tests/currency-conversion-writer.test.ts` explicitly inserts USD/EGP and USD identity snapshots as test fixtures before exercising the conversion writer. Those fixtures are not production provisioning evidence.
- The exact-branch application source scan found the reporting handler and persistence writer only reading `exchange_rate_snapshots`; no production insert/creator was found in the scanned 55 application files.

**Conclusion:** the reporting conversion path is code-present and guarded, but the repository evidence inspected so far does not establish how trusted FX snapshots are populated in a deployed environment. Do not add a guessed public/admin writer. Before considering this path operational, identify the owner-approved quote source, authorized capture actor/service, quote validation/freshness policy, audit evidence, and isolated D1 integration tests. Settlement remains blocked independently.



### Exact TAHAWY claim endpoint trace — 2026-11-04

A line-level trace of `src/lib/api/commerce.functions.ts` confirms the claim-side provenance defect and a separate replay-contract gap:

- Referral claim source query (around lines 1092–1095) joins `referral_tree_rewards` to `orders`, but not to the exact `commission_allocations` row referenced by the reward's `allocation_id`.
- Association claim source query (around lines 1097–1099) joins the Association TAHAWY reward to its minor-unit pool row and order using allocation/order/merchant/currency identity, but does not join that allocation to read a persisted precision definition.
- Both paths obtain `sourceMinorDigits` by calling `getCurrencyMinorDigits(source.currency)` at claim time. This is mutable runtime metadata, not an immutable snapshot of the source sale.
- Initial idempotency lookup and concurrent retry readback select account, route, source identity, TAHAWY amount, source currency, numeric exponent, and key, but no currency-definition version. The replay equality predicate compares account, route, and source identity; it does not compare the persisted amount/currency/exponent to the current source facts.
- The claim INSERT persists `source_minor_digits` but has no definition-version column to persist. The database's append-only and source-eligibility guards remain useful; they do not supply the missing precision provenance.
- The read-only aggregation status endpoint selects currency and exponent and delegates to `summarizeTahawyAggregationByCurrencyContext`, whose grouping key is currently `currency:minorDigits`. A future versioned definition must be part of the type, validation, grouping key, deterministic sort, response, and replay comparison—not merely an extra display field.

The order-reporting conversion endpoint independently confirms the FX side of the same issue: it selects source order amount/currency and rate snapshot identity/rate, but obtains both source and target exponents from the runtime currency registry. Its writer persists numeric exponents but not source/target definition versions. The existing purpose restriction to `reporting` must remain; this audit does not authorize settlement conversions.

**Required implementation sequence remains unchanged:** first establish the server-owned immutable definition at product creation; propagate it through order placement and fulfillment allocation; then extend every reward/accrual/surplus/settlement descendant and exact batch readback; only after that extend TAHAWY claims, idempotency/replay, ledger summaries, and owner views. Target FX precision must be bound to an owner-approved rate-snapshot provisioning contract. Legacy NULL provenance remains fail-closed.

No schema, runtime code, claim behavior, FX provisioning, financial state, or payout behavior was changed by this source trace.

## Implementation-boundary review — exact product/order/fulfillment writers — 2026-11-04

This follow-up inspected the current production SQL statements and schema definitions on the active PR #72 head. It narrows the migration design but does not authorize or apply it.

### Product creation boundary

- `migrations/0002_commerce_core.sql` defines `products.price_minor` and `products.currency`; there are no precision or currency-definition columns.
- `src/lib/api/commerce.functions.ts` `createProduct` validates the submitted major-unit price using literal exponent `2`, converts again using `2`, and inserts literal `EGP`.
- `migrations/0013_product_owner_immutable_after_orders.sql` freezes only `owner_id` after order history exists. It does not freeze price/currency/precision as one listing snapshot.
- Safe rollout implication: keep EGP-only creation, resolve a server-owned immutable definition identifier and exponent in the handler, persist both on the product insert, and add database validation that the exact definition exists and matches `EGP/2`. Do not let the request validator accept either value.

### Atomic order placement boundary

The current `placeOrder` path first reads product price/currency, then batches a conditional stock decrement and an `INSERT INTO orders ... SELECT ... WHERE changes()=1`. The decrement rechecks the observed product price and currency, which is an important concurrency guard. The order insert currently copies currency only.

A future snapshot migration must:
1. Select product exponent/version with price/currency.
2. Recheck all four observed facts (price, currency, exponent, definition version) in the conditional stock decrement.
3. Copy currency/exponent/version into the order in the same batch and make the order insert depend on the successful stock decrement.
4. Extend the order commercial immutability guard while preserving its narrowly scoped legacy commission-basis initialization exception.
5. Reject a newly placed order against a legacy product whose precision/version is NULL; do not infer it from runtime Intl.

### Fulfillment allocation and descendants

The fulfillment writer inserts `commission_allocations` from the accepted order's `commission_basis_minor` and `currency`, then performs the fulfillment transition and descendant writes in one batch/recovery flow. The allocation INSERT currently does not copy precision/version. Migration `0034` freezes allocation financial facts but does not include future precision fields.

The migration must extend allocation insert predicates and immutable facts to compare the exact order precision/version. It must then propagate the same values to every allocation descendant listed in the propagation matrix, including the bulk referral settlement writer's closed table/column allow-list. The readback/recovery predicates must verify precision/version, not only amount and currency. No partial rollout that adds fields to the order but leaves descendants without equality checks is acceptable.

### TAHAWY claim and read-model boundary

The current claim handler obtains precision from runtime `getCurrencyMinorDigits`; its referral query does not join the exact allocation, and its Association query does not select the allocation precision. Claim idempotency and retry readback omit definition version and do not compare all stored source facts. A compatible implementation must derive the source context through the exact allocation, persist the version in the claim book, and include it in replay equality and response data. Existing issuance and live-currency settlement disabled flags remain unchanged.

### FX/reporting boundary

Migration `0018` creates immutable FX snapshots and reporting conversion rows, but no production snapshot provisioning path was found in the inspected application source. The reporting conversion writer reads an existing rate snapshot and currently resolves precision from runtime metadata. No registry/FX provisioning implementation can be completed safely until an owner-approved source, authorized capture actor, validation/freshness rules, and audit evidence are specified. Reporting/comparison-only purpose restrictions remain mandatory.

### Owner-controlled currency-definition authority and activation

The project owner approved the following authority boundary on 2026-11-04:

- SWENETR maintains an internal, versioned, immutable currency-definition registry. Each supported currency/exponent definition must be backed by an identified, documented official source; the source evidence, approval record, effective interval, and immutable release/version are retained with the definition.
- The registry is the project's operational source of truth. Runtime Intl/ICU metadata may be used for presentation or validation assistance, but it must never silently define or revise financial currency precision.
- Only the project owner may approve and authorize activation of a new currency-definition release or a change to an existing currency's future definition. The activating server-side process must enforce that explicit approval and record the authorized actor/process and audit evidence.
- AI agents and automated workflows may research, validate, prepare a proposed release, and report discrepancies. They must not independently approve, alter, or activate a currency definition or expand supported currencies.
- Definition releases are immutable. A changed exponent or policy requires a new approved release; existing product/order/allocation/ledger snapshots remain bound to their original release.
- No specific external dataset/provider is selected by this approval. The exact official source and evidence format must be documented before the first registry release is provisioned.

This approval establishes the governance principle only. It does not authorize adding currencies, changing EGP's current EGP / 2 / egp-v1 definition, provisioning FX snapshots, or implementing a registry migration/seed/runtime activation path. Those remain subject to a separately reviewed, coordinated implementation and Worker/D1 tests.


## Owner decision — prospective-only product price/currency edits — 2026-11-04

The project owner explicitly approved the prospective-only model:

- A product price or currency/definition change applies only to orders created after the change becomes effective.
- Every existing order retains its original immutable financial snapshot: listed price/amount, currency, minor-unit exponent, and the exact currency-definition release/version captured when the order was created.
- Existing allocations, commission calculations, referral/Association entitlements, claims, reporting facts, and other financial descendants must continue to derive from that original order snapshot. A later product edit must never rewrite historical order or financial facts.
- The product listing's current values may advance for future orders, but order history remains immutable.

This resolves owner decision 2 in the implementation-boundary review. It does **not** approve a currency registry authority/activation process, adding currencies, changing currency exponents, or any FX provisioning. It also does not resolve the separate policy for displaying or restricting legacy rows whose precision/version is NULL. Those remain explicit gates.

Implementation is still not authorized by this decision alone: the complete migration, writer propagation, immutable guards, replay/readback, legacy behavior, and Worker/D1 test plan must be reviewed as one coordinated change. No runtime/schema/financial behavior was changed by recording this decision.


## Owner decision — legacy financial rows with unverified precision — 2026-11-04

The project owner approved the following fail-closed treatment for historical records whose currency minor-unit exponent or currency-definition release/version is NULL, missing, or cannot be established from reliable historical evidence:

- Keep the historical order/record visible to its authorized user and relevant administrative views.
- Display an explicit warning that historical currency precision/definition is unverified; do not silently infer an exponent from current runtime Intl/ICU metadata or assume two decimal places.
- Block the affected legacy source from financial operations that require verified precision provenance, including TAHAWY claims, FX/reporting conversions that depend on that precision, and reversals/compensations whose exact amount interpretation cannot be proven.
- Do not invent, backfill, or silently normalize historical precision/version. Any future remediation requires separate evidence-backed review and an auditable correction path.

This resolves the legacy NULL display/eligibility policy gate only. It does not approve a currency-definition authority/activation process, add currencies, change exponents, provision FX snapshots, or authorize a partial migration/runtime rollout. Implementation remains coordinated across schema, writers, descendants, claims, replay/readback, display consumers, and Worker/D1 tests.


## 2026-11-04 — Approved external evidence authority: SIX Group / ISO 4217

The project owner approved SIX Group, in its role as the ISO 4217 Maintenance Agency Secretariat, as SWENETR's official external evidence source for currency codes and minor-unit metadata.

Official references:
- SIX Financial Data Standards and current/historical list index: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- Current List One XML: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
- ISO 4217 overview: https://www.iso.org/iso-4217-currency-codes.html
- ISO 4217 standard reference: https://www.iso.org/standard/64758.html

SIX is an evidence authority only. SWENETR's own immutable, versioned registry remains the operational source of truth. No source update may automatically change an existing internal release, a product listing, an order snapshot, or any financial descendant. Every proposed release must preserve the exact source artifact and its retrieval/publication metadata, URL, cryptographic checksum, parser/importer version, selected rows and exclusions, owner approval evidence, effective interval, and immutable release ID. The import process must explicitly exclude non-currency entries such as funds and precious metals unless separately authorized.

The owner approval selects the external source, not a specific currency release. The official List One XML URL has been resolved, but the source artifact has not yet been successfully downloaded, checksum-verified, or parsed. Therefore no EGP row, dataset count, checksum, registry row, EGP/2 release, migration, or seed is asserted or authorized. A separate evidence review and owner activation decision remain mandatory before provisioning.

No runtime, schema, migration, seed, historical backfill, FX provisioning, claim/reversal/payout behavior, or financial movement is authorized by this source-selection decision.

## 2026-11-04 — SIX List One artifact acquisition status update

The official SIX standards page was fetched again and its current List One XLS/XML download links were extracted directly from the page. The List One XLS endpoint returned response metadata (ETag `W/"17c00-65f6b7aefe918"`; Last-Modified `Wed, 04 Nov 2026 04:04:48 GMT`), but the available content-fetch interface represented the binary workbook as lossy text rather than exposing original bytes. A separate direct binary download attempt failed. The XML endpoint was not accepted by the page-fetch interface because it serves `application/xml`.

Accordingly, the exact official artifact is not yet acquired in a byte-preserving form. No checksum, byte length, parsed dataset, row count, selected EGP row, registry entry, or currency-definition release is asserted. This is a retrieval limitation only; SIX remains the owner-approved authority. The next evidence step is to obtain original bytes through a binary-preserving route, hash and parse them locally, validate schema and currency-vs-fund/precious-metal classification, and submit a reviewed proposal. No third-party mirror may replace the official artifact.

No registry migration/seed, EGP/2 release, product/order writer, historical backfill, FX provisioning, claim/reversal/payout behavior, or financial movement is authorized by this acquisition status.

## 2026-11-04 — Official SIX List One XML content extraction (not byte acquisition)

A second retrieval route successfully fetched the official XML endpoint through a content-extraction service:

- Canonical URL: `https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml`
- Final URL: unchanged.
- Response Last-Modified: `Wed, 04 Nov 2026 04:00:42 GMT`.
- Response ETag: `"b983-65f6b6c3f4208-gzip"`.
- The extracted XML text contains the row sequence: `EGYPT / Egyptian Pound / EGP / 818 / 2`.
- The same extracted List One text contains entries with `N.A.` minor units and explicitly non-currency designations (for example, testing/no-currency codes and precious metals). This confirms the import filter must not treat every listed code as an enabled transactional currency.

**Evidence limitation:** the service returned a normalized text extraction, not the original XML byte stream. The response does not expose original bytes or a verifiable content digest. The ETag is server response metadata, not a SHA-256 checksum and not proof of the extracted text's byte identity. The XML source's encoding/whitespace/element structure cannot be validated from the flattened extraction. This is therefore stronger source-content evidence than the prior failed content-type route, but it does not close the byte-preserving artifact gate.

**Permitted conclusion:** the official source currently presents EGP with numeric code 818 and minor unit 2 in the extracted view. This is research evidence only. It does not create an internal SWENETR registry row or `egp-v2`, does not independently validate the existing `egp-v1` release, and does not authorize any migration, seed, currency activation, historical backfill, or runtime writer change.

**Next evidence step:** obtain the exact original XML response bytes from an origin-preserving download path; preserve headers and retrieval timestamp; compute SHA-256 locally; parse with an XML parser; validate schema and selected/excluded rows against the raw artifact; then submit the evidence package for separate owner review/activation. Do not substitute this normalized extraction for the raw source artifact.


## Exact referral-settlement writer review — 2026-11-05 00:57Z

**Scope:** static inspection of `src/lib/commerce/referral-settlement-writer.ts` and `src/lib/commerce/referral-settlement-sql.ts` at the reviewed PR branch. No code or schema changed in this review.

### Confirmed writer facts

- `buildExpectedSettlement` loads verified referral attribution, then independently reads the fulfilled order and allocation currency/referral share. Its source query selects `a.currency` and `a.referral_share_minor`; it does not select or validate `currency_minor_digits` or `currency_definition_release_id` because those fields are not yet present in the production schema.
- The expected settlement header stores allocation/order/reserve identity, idempotency key, currency, and attribution snapshot. It has no source precision tuple.
- The writer materializes these amount-bearing destinations from the same allocation context: `commission_reserve_reclassifications`, `referral_tree_rewards`, `referral_tree_reward_path_contributions`, `transaction_referral_rewards`, and referral-bucket `budget_surplus_entries`. Each currently carries `amount_minor` and `currency`, but not a precision exponent or definition release.
- The `commission_referral_settlements` header carries currency but no monetary amount; nevertheless its currency must be bound to the exact allocation tuple once that tuple exists.
- `transaction_referral_reward_route_participants` has no amount column. It should remain identity/role evidence linked to its reward and settlement; it does not need duplicate precision columns unless its schema later gains a monetary amount.
- `exactReadback` selects and compares amount/currency and identity fields for the header and each destination family. It currently cannot compare exponent/release ID. Once tuple columns are introduced, merely adding them to inserts is insufficient: every SELECT projection, expected row, `sameRows` key list, header equality check, and retry/readback identity must include both values.
- `referral-settlement-sql.ts` owns the bulk insert column allow-list for the destination families. The coordinated change must update that allow-list and its serialized row objects together; a partial update can silently omit tuple fields from bulk inserts.

### Required atomic propagation contract

When implementation is approved, the writer must obtain the immutable tuple only from the exact `commission_allocations` row already verified against the fulfilled order. It must carry `(currency, currency_minor_digits, currency_definition_release_id)` unchanged into the settlement header, reserve reclassifications, tree rewards, tree path contributions, transaction rewards, and referral Budget Surplus entries. All child writes must be guarded against the same allocation; route-role evidence remains linked by reward/settlement identity. The D1 batch must preserve its current all-or-nothing settlement header, destination, reserve-consumption and audit behavior. Retry/readback must compare the complete tuple, not just currency and amount.

### Missing acceptance cases now explicit

1. A valid allocation tuple is copied unchanged to all five amount-bearing destination families and the settlement header.
2. Each destination family independently rejects NULL precision, NULL definition version, wrong exponent, wrong definition version, and a tuple that differs from the parent allocation.
3. A settlement header with a mismatched tuple is rejected even when all child rows match.
4. An exact retry with the same tuple succeeds through primary readback; a retry with a changed release ID or exponent conflicts.
5. Injected failure after any destination insert rolls back the header, all destination rows, reserve consumption, and audit together.
6. A legacy allocation with unknown precision cannot start a new precision-dependent referral settlement; historical rows remain unchanged and are not assigned a guessed tuple.
7. The test must exercise the actual Worker/D1 writer and database guards. Pure helper tests or isolated trigger fixtures alone do not prove the production batch path.

**Disposition:** this closes a source-review detail, not implementation. No migration, handler, settlement, payout, or financial record changed. Existing local D1 tuple prototypes do not yet prove referral-settlement tuple propagation or hosted D1 concurrency. The registry/source tuple approval gates remain in force.


## Focused source-chain confirmation — product, attribution, TAHAWY, owner ledger and FX — 2026-11-05 00:58Z

The following exact-branch source reads confirm that the documented gaps remain in executable paths, not only in the design inventory:

| Executable path | Confirmed current behavior | Required future gate |
|---|---|---|
| `createProduct` (`src/lib/api/commerce.functions.ts`) | Validates major-unit price with `majorToMinorUnits(price, 2)` and inserts currency literal `EGP`; no stored exponent or definition release is written. | Resolve a server-owned immutable definition and persist its tuple with the product price. |
| `placeOrder` | Product lookup selects price/currency but no precision tuple; order idempotent retry projection likewise returns amount/currency only. | Copy the exact product tuple in the stock/order atomic write; include it in retry equality and response provenance. |
| `loadVerifiedReferralSettlementAttribution` | Source query selects allocation currency and commission components, reserve currency/amount and order identities, but no exponent/release. | Resolve and validate the exact order/allocation/reserve tuple before attribution can be considered verified. |
| `recordMyTahawyAggregationChoice` | Existing claim replay selects source currency and `source_minor_digits`; Referral source query joins reward to order but not exact allocation; Association query joins reward/pool/order but then resolves precision from current runtime metadata. | Resolve both source families through their exact allocation; reject missing source-time precision; persist and compare immutable release ID in claims and replay. |
| `getOwnerBudgetSurplusLedger` | Minor-unit rows and totals group by currency/bucket only; TAHAWY rows/counts group by currency/component. TAHAWY amounts remain exact text, but source definition provenance is not selected. | Include exponent/release in returned rows and grouping keys; retain exact TAHAWY string arithmetic and add bounded integer checks for minor-unit totals. |
| `createOrderReportingConversion` | Loads order currency and rate currencies, then obtains source/target digits from `getCurrencyMinorDigits` at request time. | Source tuple must come from immutable order; target tuple must be bound to a versioned target definition/rate snapshot; conversion persistence/readback must compare both release IDs. |

These checks are consistent with the existing ordered Stage 0–5 migration contract. They do not justify an isolated handler patch: product/order/allocation, all descendants, retry/readback, legacy fail-closed behavior and read models must be changed as one coordinated, reviewed set. In particular, the current TAHAWY claim-time runtime precision lookup is a confirmed fail-closed policy mismatch for legacy sources, but no handler was changed in this pass.

**Disposition:** exact-branch static source inspection only. No tests were run during this focused read. No application code, migration, database schema, financial record, claim, conversion, payout, merge, or deployment changed.


## TAHAWY aggregation context and merchant dashboard read-model audit — 2026-11-05 01:01Z

**Scope:** exact-branch static inspection of `getMyTahawyAggregationLedgerStatus`, `getMerchantDashboard`, and their aggregation helper call sites in `src/lib/api/commerce.functions.ts`. No read-model code or schema changed.

### TAHAWY aggregation

- `getMyTahawyAggregationLedgerStatus` selects `entry_kind`, route choice, TAHAWY text amount, `source_currency`, and `source_minor_digits`, then calls `summarizeTahawyAggregationByCurrencyContext`.
- This correctly avoids adding TAHAWY balances across different source currencies and exposes `planningOnly=true`, `swenetrDenominationReconciled=false`, `choiceThresholdReached=false`, `issuanceEnabled=false`, and `liveCurrencySettlementEnabled=false`.
- The grouping identity is currently currency plus minor digits. It must become `(currency, currency_minor_digits, currency_definition_release_id)` so two distinct approved definition releases with the same code and exponent cannot be merged. The query, row type, summarizer context, sorting, API response, and tests must all carry the release ID.

### Merchant dashboard aggregate

- `getMerchantDashboard` currently calculates `salesMinor` using `SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor ELSE 0 END)` over every fulfilled order for the merchant, without grouping or filtering by currency.
- This is only interpretable while all orders share one currency and one precision definition. As soon as multi-currency or multiple definition releases are enabled, the returned single `salesMinor` can add unlike minor units and become a false financial total.
- Before any currency expansion, replace the scalar with grouped totals keyed by `(currency, currency_minor_digits, currency_definition_release_id)` and keep arithmetic bounded/exact. Do not silently convert all groups to a display currency without a separately versioned FX snapshot and explicit reporting purpose.

### Acceptance requirements

1. TAHAWY aggregation separates equal currency/exponent rows with different definition releases; malformed or missing release fails closed for precision-dependent threshold computation.
2. Merchant dashboard returns distinct grouped sales totals per complete precision tuple; test mixed currencies, same code with different releases, empty groups, and totals near signed 64-bit limits.
3. UI/API consumers must not expect the old scalar `salesMinor` to remain a meaningful cross-currency total; any compatibility field must be explicitly scoped to one verified tuple.
4. These are activation blockers, not a request to enable additional currencies now. Existing EGP-only product creation remains unchanged until registry evidence and separate approval gates are complete.

**Disposition:** source inspection only. No tests were run in this pass; no code, migration, database, ledger, TAHAWY threshold, FX conversion, or deployment behavior changed.


## Existing test-suite precision coverage audit — 2026-11-05 01:04Z

**Scope:** static inspection of `tests/tahawy-claim-source-context.integration.test.ts`, `tests/tahawy-aggregation-book.test.ts`, `tests/tahawy-partial-compensation-legacy-bridge.test.ts`, and `tests/referral-settlement-sql.test.ts`. No test command was executed and no test file changed.

### Coverage that already exists

- Claim/source-context integration tests exercise held-source status, exact beneficiary/account checks, reserved-source transitions and compensation-before-terminal-state behavior.
- Aggregation-book tests exercise immutable entries, exact reversal matching, source claim uniqueness and currency/minor-digit fields.
- Partial-compensation bridge tests exercise source amount and currency mismatches, claim-scoped append-only evidence and selected precision checks using test-only fixture columns.
- Referral settlement SQL tests enforce a strict table/ordered-column allow-list, rejecting unknown, missing, extra and reordered columns.

### Gaps that remain untested

- No `currency_definition_release_id` occurrence was found in these four test files; tests do not distinguish two releases sharing the same currency code and exponent.
- Claim source-context integration checks held status and beneficiary, but do not prove a claim's currency/exponent/release matches the exact originating allocation.
- The partial-compensation bridge's fixture precision fields are test-only and cannot prove that production source rows or actual Worker/D1 writes carry an immutable tuple.
- The settlement SQL allow-list currently has no tuple columns to assert; its strictness does not prove precision provenance.
- Existing single-connection SQLite tests do not prove hosted D1 concurrency, transaction batch atomicity, or commit-then-throw recovery with a complete precision tuple.

### Next acceptance-test design

Build one actual Worker/D1 integration fixture with a versioned product definition, product/order/allocation tuple, four fulfillment accruals, referral/Association reserves, settlement destinations, TAHAWY claim and reversal. Assert exact tuple propagation end-to-end; then mutate one tuple member independently at each boundary and require fail-closed behavior. Include two valid releases with the same code/exponent to prove release identity is not collapsed. Exercise idempotent retry and lost acknowledgement on the same D1 path, and preserve all existing append-only/compensation invariants. Keep the current isolated tests as unit-level checks, not substitutes for this integration gate.

**Disposition:** static test-source audit only. No tests were run. No code, schema, fixtures, balances, claims, payouts or deployments changed.


## FX conversion writer and retry identity audit — 2026-11-05 01:05Z

**Scope:** static inspection of `src/lib/commerce/currency-conversion-writer.ts`, `src/lib/commerce/currency-conversion-idempotency.ts`, and `src/lib/commerce/gold-reference-conversion.ts`. No FX code, schema, rate snapshot or conversion row changed.

### Direct FX reporting/comparison writer

- `persistCurrencyConversion` correctly rejects `purpose='settlement'`; its scope is reporting/comparison only. It uses BigInt and checks signed-64-bit storable bounds for amount values, reads the referenced rate snapshot, and verifies source/target currency pair identity.
- Before persistence, it independently calls `getCurrencyMinorDigits` for source and target and rejects caller digits that differ from current runtime ICU/Intl metadata. This is not immutable currency-definition evidence and may not reproduce the definition used when an old order or quote was created.
- `exchange_rate_snapshots` readback selects source/target currency and scaled rate/scale, but no source/target currency-definition release IDs. `currency_conversions` persists source/target digits and conversion-rule version, but no source/target definition release IDs.
- Retry equality is otherwise appropriately strict for amounts, currencies, digits, rate snapshot, rounding rule and conversion-rule version. It cannot detect a change in currency-definition release where code/digits remain equal.

### Gold-reference helper

- `convertCurrencyViaGoldReference` takes source/target minor digits as inputs and validates their range, but its input model contains no source/target definition release IDs. The helper proves arithmetic consistency for supplied values, not the historical authority of those digits.
- Gold-price snapshots and gold conversions must retain their own gold-source/effective-time evidence separately from currency-definition release identity; these are distinct provenance dimensions.

### Required future contract

1. Resolve source currency tuple from the immutable source order/product/allocation, not from runtime metadata at conversion time.
2. Resolve target tuple from an approved immutable registry release tied to the target quote/reporting context.
3. Extend rate snapshots and conversion rows with source/target release identity (or a reviewed immutable FK that proves each side), and include those identities in writer payload, row mapping, exact readback, retry equality and database guards.
4. Keep `purpose='settlement'` prohibited in this reporting/comparison writer. This review does not authorize FX settlement or wallet conversion.
5. Extend gold-reference price/conversion lineage with the same two currency-definition identities without conflating them with gold-price source, scale, or effective timestamp.
6. Test same-code/same-exponent but different-release retries as conflicts; test unknown legacy source precision fails closed; retain BigInt arithmetic and signed-64-bit checks.

**Disposition:** static FX source review only. No tests were run. No code, schema, rate snapshot, conversion, settlement, payout or live-currency movement changed.


## FX database and test enforcement checkpoint — 2026-11-05 01:06Z

A second read of `migrations/0018_currency_conversion_snapshots.sql`, `migrations/0019_gold_reference_fx_fallback.sql`, `tests/currency-conversion-writer.test.ts`, `tests/currency-conversion-idempotency.test.ts`, and `tests/gold-reference-conversion.test.ts` confirms:

- Direct FX rate snapshots retain currency pair, rate, scale, source and effective/capture timestamps, but no currency minor digits or definition releases. The direct conversion trigger enforces only source/target currency-pair equality against the rate snapshot; the writer separately checks digit values against current runtime Intl metadata.
- Gold-price snapshots retain `minor_digits` and source/effective evidence. Gold conversion guards enforce source/target currency-to-snapshot pairing and equal effective timestamps, but no currency definition release exists on either snapshot or conversion.
- Existing direct FX tests cover exact retry, concurrent retry convergence in the in-memory SQLite adapter, conflicting amount/digit retries, commit-acknowledgement recovery and reporting/comparison purpose restrictions. They do not cover a changed definition release because the payload/schema has no such field.
- Existing gold-reference tests cover deterministic arithmetic, timestamps, rate-source validation and digit range. They do not prove digit authority or release identity; the pure helper only receives caller-supplied digits.

**Database acceptance gap:** future release-aware guards must compare both source and target definition identities to the corresponding rate/gold snapshots, not merely trust the writer. For direct FX, either extend immutable exchange-rate snapshots with the reviewed currency tuple on both sides or add explicit immutable references that resolve to those tuples. For gold FX, preserve separate gold-price source/effective-time identity while binding each price snapshot to the relevant currency-definition release. Tests must prove a same-code/same-digit but different-release payload is rejected at the database boundary and on retry.

This remains a reporting/comparison evidence design. No settlement conversion, payout, wallet transfer or live FX activation is permitted by this review.


## 2026-11-09 — Correction: product definition is prospective, order snapshot is immutable

A conflict was identified between the earlier rollout step saying to add "product precision immutability after the product has orders" and the owner-approved prospective-only product edit decision recorded below (2026-11-04). The earlier product-immutability instruction is **superseded** and must not be implemented.

### Correct rule

- A product row represents the merchant's current listing price/currency/definition tuple. An authorized product edit may change that current tuple for orders created after the edit becomes effective.
- Every order captures the exact product tuple and commercial amount at order creation. Once created, the order tuple is immutable; later product edits must not update existing orders, allocations, rewards, claims, conversions or other descendants.
- The order-placement stock compare-and-swap must recheck price, currency, exponent and release ID together. The order insert copies the same four facts atomically; if any changed between read and write, the order attempt must fail/retry rather than create a mixed snapshot.
- A legacy product with missing/unverified precision must not be silently assigned today's definition. It cannot create a new precision-dependent order until a separately reviewed product edit/revalidation establishes an approved current tuple. This is prospective activation of the current listing, not a backfill of historical orders.
- Do not add a trigger that prevents future product price/currency/definition edits merely because the product has prior orders. If an audit trail for product edits is required, append edit events; do not mutate historical orders.

### Trigger-chain implementation note

Migration `0098_order_snapshot_guard_exception.sql` drops and recreates the commercial snapshot trigger originally introduced by `0062`; therefore a future migration must extend the **effective final guard** (or add a separate conjunctive trigger) to include `currency_minor_digits` and `currency_definition_release_id`, while preserving the narrowly scoped legacy commission-basis initialization exception. Allocation immutability is protected by both `0034` and `0035`; the future migration must ensure the new tuple is immutable under the effective allocation guard(s), without dropping existing amount, identity, idempotency or no-delete controls.

This correction resolves the design-document conflict only. No schema or product/order writer was changed.


### Registry provisioning gate correction — EGP / 2 / egp-v1 is not an activated release

The earlier sentence naming `EGP / 2 / egp-v1` as the initial server definition and the earlier rollout step saying to establish it are conceptual draft references only. They must not be interpreted as evidence that an internal registry row or operational release currently exists, or as authorization to create/activate one. The migration contract and registry plan control: SIX raw-byte acquisition/authenticity and commercial-use review remain open, and a separate internal release proposal plus explicit owner activation are required. The present EGP-only writer's literal exponent 2 is not registry provenance.

Accordingly, implementation ordering is corrected to: close source-artifact/legal evidence; prepare the immutable registry proposal and canonical release-ID lifecycle; obtain explicit owner approval/activation; only then implement the coordinated product-current-tuple → immutable order → allocation → descendants/read-model migration. Until those gates pass, do not assign `egp-v1` or any new release ID to product/order/financial rows, and do not replace the current EGP-only behavior with an unprovisioned registry lookup.

This addendum also confirms that persisted field vocabulary is `currency_minor_digits` plus `currency_definition_release_id`; earlier `currency_definition_version` references in this document are superseded draft terminology and must be normalized before any migration.


## Canonical field-name reconciliation — 2026-11-09

All persisted currency-definition identity fields in this contract use the canonical immutable release identity name `currency_definition_release_id` (and `source_currency_definition_release_id` for TAHAWY source context). Earlier draft references to a generic `*_version` identifier are superseded terminology, not an alternate column proposal. The synthetic `egp-v1` label remains a historical/test placeholder only; no production EGP release is currently provisioned or activated. The runtime product writer remains EGP-only with a literal exponent 2 and has no persisted release provenance. Do not add a registry lookup or write a release ID until source-use/legal evidence and explicit owner activation are complete.
