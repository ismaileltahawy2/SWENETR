# PDSE Retroactive 250bp Migration Crosswalk — 2026-11-11

## Scope

This is a repository-level migration review for the read-only retroactive commission population scanner. It records only facts directly confirmed in the checked-in migration files and the SQLite integration fixture. It is not a production database scan, a statement of paid/unpaid balances, or authorization to create compensating entries.

Reviewed branch: `docs/parallel-development-engine-20261110`.

## Confirmed migration facts

### Budget Surplus — migrations 0063, 0081, 0104, 0121

- Migration 0063 creates `budget_surplus_entries` with allocation FK, bucket (`referral`, `association`, `other`), positive minor-unit amount, currency, reason, unique idempotency key, and creation timestamp.
- Insert-time currency must match the originating commission allocation. Reason/bucket combinations are constrained.
- The original 0063 uniqueness rule is `UNIQUE(allocation_id, bucket_key)`. Migration 0121 rebuilds the table and changes this to `UNIQUE(allocation_id, bucket_key, reason)`; the scanner must therefore retain every reason-specific row, not assume one row per bucket.
- Migration 0121's allowed reasons include referral attribution absence, referral minor-unit remainder, Association no-eligible-merchants, Association fractional remainder, and unclaimed commission share.
- Updates and deletes are blocked; correction must use reviewed compensating entries. This makes original rows immutable evidence.
- Migration 0081 rejects non-integer, non-positive, or JavaScript-unsafe minor-unit amounts on insert.
- Migration 0104 replaces the referral surplus cap so that referral tree rewards, transaction referral rewards, referral reserves, existing referral surplus and the new surplus entry all count against the same allocation referral share.
- Association caps account for Association pool rewards, Association reserves and Association surplus. These are distinct destination families and must be read independently before conservation can be asserted.

### Association TAHAWY — migration 0069

- `association_reward_tahawy` stores decimal-string TAHAWY amounts, allocation/order/merchant/product identity, currency, rule version, eligibility snapshot, status and creation timestamp.
- Its unique key is `(allocation_id, merchant_id)`.
- Insert-time guards require matching v2 allocation facts and verified same-canonical-product Association eligibility.
- Entitlement facts are immutable and rows cannot be deleted.
- Transitions/inserts to `eligible`, `payable` or `paid` are explicitly blocked pending full reconciliation. The scanner must not interpret a held row as a paid entitlement.

### TAHAWY aggregation book — migration 0072

- `tahawy_aggregation_book_entries` is append-only and stores claims and reversals, not currency payouts or issuance.
- Allowed source entitlement types are exactly `association_reward_tahawy` and `referral_tree_reward`. Transaction-referral rewards are not a supported source type in this migration.
- A source entitlement can be claimed once; a claim can have one reversal. A reversal must exactly match the original claim's account, route, entitlement, amount, currency, precision, FX snapshot fields and policy version.
- Amounts are decimal strings. Source minor-unit amount is a separate optional decimal string; do not combine it arithmetically with TAHAWY.
- The migration explicitly supplies no payout, minting, market, conversion or Budget Surplus movement behavior.

### Referral settlement evidence — writer and SQLite integration fixture

- `tests/referral-settlement-writer-sqlite.test.ts` applies every numbered SQL migration in lexical order to an in-memory SQLite database before inserting fixtures. This confirms that the settlement tests exercise the migration chain rather than a hand-built partial schema.
- The fixture inserts a held referral reserve for a fulfilled order, then verifies settlement output using `commission_referral_settlements`, `commission_reserve_reclassifications`, `commission_referral_settlement_audit_events`, `commission_referral_reserve_balances`, `referral_tree_rewards`, `referral_tree_reward_path_contributions`, `transaction_referral_rewards`, `transaction_referral_reward_route_participants` and `budget_surplus_entries`.
- Tests cover same-allocation concurrent attempts, idempotent retry, lost acknowledgement after commit, rollback when the final audit insert fails, and rollback when reward insertion fails.
- The reserve's original row remains `reserved`; consumption is represented by balance/reclassification/settlement evidence. A scanner must not rewrite reserve status to imply that the original reserve row was consumed.
- A committed referral settlement is evidence of internal ledger reclassification and readback consistency. It is not proof of an external bank/payment-provider payout.

## Scanner requirements derived from this review

1. Read all Budget Surplus entries by allocation and preserve row identity, bucket, reason, amount, currency, idempotency key and timestamp. Never collapse multiple reasons into one row.
2. Read Association minor-unit pool rewards, Association reserves and Association surplus independently; reconcile their combined use against the allocation's Association pool.
3. Read Association TAHAWY entitlements and TAHAWY aggregation claims/reversals in separate amount domains. Never convert or add TAHAWY to fiat minor units.
4. Read reserve rows, reserve balance projections, every reclassification, settlement header and audit event as separate evidence families. Treat missing audit or incomplete readback as unresolved.
5. Read tree rewards and their path contributions; read transaction rewards and route-role participants. Verify exact parent/child identity and conservation, not just aggregate sums.
6. Do not treat internal settlement status, a `paid`-looking field, or TAHAWY aggregation choice as proof of an external payment. External provider capture, refunds, chargebacks, withdrawals and bank payout evidence remain separate unresolved source families until their complete schema and lineage are identified.
7. Preserve all original immutable 1% allocation facts. Any future 2.5% delta remains a separate read-only diagnostic until legal, accounting, beneficiary, refund and payout reconciliation gates are independently satisfied.

## Explicitly unresolved

- The base DDL/complete column-and-trigger lineage for reserves, referral rewards, route participants, settlement/reclassification and Association minor-unit rewards has not yet been exhaustively crosswalked in this review.
- The exact production query scope for refund, return, dispute, chargeback, provider capture, payout and withdrawal families is not yet established.
- Historical currency-definition release/precision provenance remains P0-A and cannot be inferred from a current currency code.
- No production D1 query, adapter, financial write, payout, refund or balance mutation was performed.

## Next gate

Complete the base-table and later-trigger migration crosswalk plus a negative inventory of payment/liability families. Only then build an injected read-only adapter with one consistent snapshot boundary, independent keyset pagination for every family, orphan detection, duplicate detection and descendant completeness proofs. Keep it disconnected from write APIs.


## Writer-owned row shapes confirmed from the fixed bulk-insert contract

The settlement SQL helper uses a closed server-owned table/column contract. The following exact fields are emitted by the writer and should be retained in the read-only crosswalk. These are writer insert columns, not a substitute for full DDL or proof that every historical producer used the same shape.

- `referral_tree_rewards`: `id`, `allocation_id`, `order_id`, `beneficiary_user_id`, `child_user_id`, `depth_from_root`, `amount_minor`, `currency`, `rule_version`, `ancestry_snapshot`, `attribution_evidence`, `status`.
- `referral_tree_reward_path_contributions`: `id`, `settlement_id`, `allocation_id`, `order_id`, `aggregate_reward_id`, `beneficiary_user_id`, `path_kind`, `subject_merchant_id`, `subject_path_key`, `child_user_id`, `depth_from_root`, `weight_numerator`, `amount_minor`, `currency`, `rule_version`, `ordered_edge_ids_json`, `ordered_rule_versions_json`, `path_snapshot_json`, `path_identity`, `idempotency_key`.
- `transaction_referral_rewards`: `id`, `allocation_id`, `order_id`, `beneficiary_merchant_id`, `referred_to_merchant_id`, `amount_minor`, `currency`, `rule_version`, `eligibility_snapshot`, `status`.
- `transaction_referral_reward_route_participants`: `id`, `reward_id`, `settlement_id`, `allocation_id`, `order_id`, `beneficiary_merchant_id`, `order_snapshot_id`, `chain_id`, `fulfillment_evidence_id`, `hop_id`, `sequence_no`, `participant_role`, `source_merchant_id`, `receiving_merchant_id`, `rule_version`, `evidence_snapshot_json`, `path_identity`, `idempotency_key`.
- `commission_reserve_reclassifications`: `id`, `settlement_id`, `allocation_id`, `reserve_id`, `component_key`, `destination_kind`, `destination_id`, `amount_minor`, `currency`, `idempotency_key`.
- `budget_surplus_entries`: `id`, `allocation_id`, `bucket_key`, `amount_minor`, `currency`, `reason`, `idempotency_key`.

The attribution snapshot is schema version 2. Its legacy customer-ancestry slot is required to remain empty; merchant registration ancestry is recorded separately. Transaction referral evidence distinguishes receiving merchants from horizontal beneficiaries, and the terminal executor is excluded from the beneficiary cohort unless it independently sourced an earlier hop. This distinction must be preserved when validating old reward rows.

The writer's current readback compares the exact expected row sets for tree rewards, tree paths, transaction rewards, route-role evidence, surplus entries and reserve reclassifications, plus settlement header and audit evidence. A scanner should report each family independently and must not interpret a successful internal readback as payment-provider settlement.


## Negative payment/payout inventory — current repository policy boundary

The current `docs/SWENETR-MASTER-PLAN.md` explicitly states that card/mobile-wallet payment collection, escrow, payouts and real commission settlement are not implemented. It separately keeps payment, commission, shipping and external integrations inactive until verified, and requires reconciliation, legal/accounting, security and owner-approval gates before real-money movement.

This is a confirmed product/repository status boundary, not proof that no unrelated historical data table exists. The code-search review for chargeback, refund-ledger, payout/withdrawal, payment-intent and provider-capture terms did not identify a verified external payment-provider ledger or complete payout schema. Therefore:
- Do not interpret internal `committed` referral settlements or held/eligible/payable status labels as cash movement.
- Treat provider capture, payment collection, bank payout, withdrawal, refund, return, dispute and chargeback evidence as not yet source-mapped.
- The read-only scanner may report these source families as `not_integrated_or_not_verified`; it must not synthesize zero amounts or assume every order is unpaid/paid solely from order status.
- No payment-provider or payout integration should be added as part of this scan task.


## Base DDL and initial payout-gate crosswalk

The following facts were verified directly against the branch's original table-creation migrations, not inferred from later application code.

### Migration 0005 — allocation, Association minor-unit rewards, reserve

- `commission_allocations` is created with one unique allocation per order and immutable financial basis fields: currency, gross, commission, project share, aggregate referral share and Association pool. The original default split is explicitly historical `commission-split-v1-50-40-10`; later migration 0064 adds v2 subcomponents without rewriting old allocation facts.
- `association_pool_rewards` has allocation/order/merchant/product identities, positive-or-zero minor-unit amount, currency, status, eligibility snapshot, creation timestamp and unique `(order_id, merchant_id)`. Its initial statuses include pending, eligible, held, payable, paid, cancelled and reversed. Later migrations harden the ledger as immutable and add pool-cap and eligibility controls.
- `commission_reserves` has allocation, bucket (`referral`, `association`, `rounding`), amount, reason, status and creation timestamp, unique `(allocation_id,bucket_key,reason)`. Initial statuses are reserved/released/reversed; later migrations make source facts and terminal status behavior immutable and add safe-integer and conservation guards.
- `merchant_association_memberships` and canonical product identity tables are eligibility evidence, not payment ledgers. A scanner must not mistake membership or product-verification state for a reward entitlement.

### Migration 0064 — referral reward roots and component snapshots

- The allocation gains separate `referral_tree_share_minor` and `transaction_referral_share_minor` fields plus exact TAHAWY component snapshots. For v2 allocations, the two referral minor-unit components must sum to the aggregate referral share.
- `referral_tree_rewards` records one aggregate reward per `(allocation_id,beneficiary_user_id)`, with order, child, depth, amount, currency, rule version, ancestry snapshot, attribution evidence, status and timestamp.
- `transaction_referral_rewards` records one aggregate reward per `(allocation_id,beneficiary_merchant_id)`, with nullable target after migration 0150, amount, currency, rule version, eligibility snapshot, status and timestamp.
- Both referral reward families default to `held`, have append-only financial facts and prohibit deletion. Currency and allocation consistency are guarded. Later migrations add path/role children, no-replace guards and stricter payout-state blocks.

### Migration 0066 — referral ancestry and payout gates

- `referral_tree_edges` stores parent/child identities, referral-code snapshot, status, verification evidence, rule version and timestamps. Child identity is unique; ancestry facts cannot be rewritten or deleted.
- Referral tree and transaction referral rewards cannot be inserted or updated to `eligible`, `payable` or `paid` under the initial fail-closed payout triggers. Later migrations continue to harden terminal transitions and reconciliation requirements.
- A referral code alone is not ancestry evidence. The verified edge chain and the settlement attribution snapshot must be retained.

### Migration 0122 and later settlement evidence

- `commission_referral_settlements` is unique per allocation, order and reserve, and stores idempotency key, currency, attribution snapshot, preparing/committed status and commit timestamp.
- `commission_reserve_reclassifications` is append-only and records source reserve, settlement, allocation, component, destination kind/identity, amount, currency and idempotency key. It is a classification transfer within the internal ledger, not a bank payment.
- Migration 0143 adds one immutable actor/action audit event per settlement and requires exact actor audit evidence at commit.
- Migration 0148 creates `referral_tree_reward_path_contributions`. These are path-lineage evidence rows attached to an aggregate reward, not separate payout destinations. They preserve customer-vs-merchant path kind, subject, depth, weight, edge/rule snapshots, identity and idempotency facts.
- Migration 0150 rebuilds transaction reward target as nullable and introduces role-specific route participants in the companion migration path. Historical scalar targets are copied as-is; no synthetic route backfill is performed.

## Currency evidence distinction

Migration 0018 creates immutable exchange-rate snapshots and currency conversion records with explicit source/target minor-digit fields. Those fields describe a particular conversion snapshot; they do not establish the historical minor-unit precision for every allocation currency at the time the allocation was created.

Migration 0050 validates only the three-letter uppercase shape of commerce currency codes and explicitly leaves supported-currency precision to the runtime registry. It does not persist an authenticated currency-definition release/version alongside each historical allocation. Therefore P0-A remains open: an FX snapshot or current runtime registry entry cannot be substituted for source-time currency-definition provenance.

## Remaining migration-level checks

- Review every later migration that modifies the reserve balance view, referral reclassification commit guard, Association pool cap and TAHAWY reversal/claim controls before freezing the adapter's exact descendant contract.
- Identify the exact creation and subsequent mutation lineage of `commission_referral_reserve_balances` and any separate Association reserve projection.
- Complete a table-by-table orphan/foreign-key policy matrix, including legacy records that may predate the current triggers.
- This crosswalk is still a repository schema review. It does not prove all historical records satisfy the current guards and does not establish production row counts.


## Reserve-balance projection and Association conservation

Migration 0123 defines `commission_referral_reserve_balances` as a view over every referral reserve. It exposes:
- `gross_minor`: original reserve amount;
- `consumed_minor`: all reserve reclassification rows;
- `pending_minor`: reclassified amount whose exact destination row is not yet present.

This is a projection, not a separate financial source table. For a complete scan, read the underlying `commission_reserves` and `commission_reserve_reclassifications` rows, then independently recompute the view's result and compare it with the view. Do not count the view and its underlying rows as separate money.

Association minor-unit conservation is spread across three distinct destination families:
1. `association_pool_rewards`;
2. `commission_reserves` where `bucket_key='association'`;
3. `budget_surplus_entries` where `bucket_key='association'`.

Migration 0102 explicitly includes all three in the Association cap. Migration 0057 adds the reserve-update cap. Therefore the scanner must calculate the three-way sum per allocation and compare it with `association_pool_minor`. It must not use only the Association reward table.

## Route-chain evidence required for horizontal referral completeness

Migration 0146 introduces six durable route-evidence tables:
- `stockout_route_chains`;
- `stockout_route_hops`;
- `stockout_route_legacy_hop_links`;
- `stockout_route_order_snapshots`;
- `stockout_route_order_snapshot_hops`;
- `stockout_route_order_fulfillment_evidence`.

Migration 0150's `transaction_referral_reward_route_participants` rows are valid only when tied to the exact order snapshot, chain, fulfillment evidence, hop, source merchant, receiving merchant and route snapshot. The table records both `source` and `receiver` roles, with a unique identity per reward/order snapshot/hop/role. Migration 0162 prevents replacement of these route-role evidence identities.

Migration 0155 constrains the horizontal beneficiary cohort to the distinct source merchants in the verified route participants; the terminal executor remains route evidence and is excluded from horizontal reward beneficiaries. Preserve both the full route and the narrower beneficiary cohort.

Important legacy boundary: migration 0146 explicitly does not backfill old product-level route attempts into sequential chains because they do not prove source-to-previous-receiver lineage. A legacy route without an explicit `stockout_route_legacy_hop_links` record cannot be silently promoted to a verified sequential route. It must be marked as missing route-chain proof or unresolved, as appropriate to the source facts.

The complete horizontal attribution scan therefore needs the legacy route table, chain/hop tables, compatibility links, order-specific snapshots and snapshot hops, fulfillment evidence, route participants, transaction reward aggregates, referral settlement snapshot and reserve reclassification. Missing descendants or route evidence must be surfaced as integrity exceptions, not treated as an empty route.

## Revised scan-family inventory

The descendant-family inventory now explicitly includes:
- allocation and order snapshots;
- reserve rows, reserve reclassifications and recomputed reserve-balance view;
- settlement headers and actor audit events;
- vertical referral reward aggregates and every path contribution;
- horizontal referral reward aggregates and both route-role participants per hop;
- legacy stockout routes, sequential route chains/hops, legacy links, order snapshots, snapshot hops and fulfillment evidence;
- Association minor-unit rewards, Association reserves, Association Budget Surplus, and the `other` Budget Surplus partition;
- TAHAWY component accruals, Association TAHAWY rewards, TAHAWY aggregation claims/reversals and TAHAWY Budget Surplus;
- exchange-rate snapshots/conversions only where they are direct evidence for a specific historical conversion—not as a substitute for source-time currency precision.

The inventory still does not prove provider payment capture, external payouts, refunds, returns, disputes or chargebacks. Those remain separate unmapped liability/evidence families.


## Runtime precision provenance check

The checked-in `src/lib/commerce/currency-minor-units.ts` resolves ISO-style minor digits from the runtime's `Intl.supportedValuesOf('currency')` and `Intl.NumberFormat`. It fails closed when runtime metadata is unavailable or unsupported; it does not persist the ICU/Intl data release identity into a commission allocation.

The migration inventory contains FX snapshot/conversion migrations (0018, 0021, 0022, 0023, 0052, 0073 and 0170), but no migration creating an immutable currency-definition release registry or attaching its release ID and minor-digit value to every allocation. Migration 0170 concerns FX timestamp precision only. Migration 0018's source/target minor-digit fields belong to individual FX conversion records and cannot be retroactively treated as the allocation's source-time currency definition.

Accordingly, the analyzer's `currencyProvenance.status='verified'` must only be supplied when an authenticated immutable source-time release record is actually found and linked to the allocation. Runtime recomputation from current ICU data is insufficient. P0-A remains a hard fail-closed classification.

## Snapshot-adapter contract requirements

The repository now has enough table lineage to specify the read-only adapter's evidence boundary, but not enough to claim a production scan. The adapter design must require:
- One database-consistent snapshot identity for allocation roots and all descendants, or a documented D1 read-consistency mechanism that proves equivalent stability.
- An explicit coverage record for every selected allocation in every descendant family, including a zero-row result. An absent query result is not a zero-row proof.
- Independent keyset cursors and expected/scanned counts for every table family; a root allocation cursor cannot prove completeness of child tables.
- Every child row's own primary identity, allocation identity, parent identity and source timestamp, with duplicate and cross-allocation parent detection.
- Left-join/anti-join integrity checks for all required descendants; never use inner joins as the sole population definition because they hide orphaned or missing children.
- Recomputed reserve view parity, Association three-destination cap parity, Referral source-to-destination conservation, and exact path/route participant counts.
- A distinction between source evidence present, source family not integrated, and source family queried with zero matching rows.

Until these conditions can be demonstrated by an adapter and tests, the existing pure analyzer remains a calculation/classification component only. No production D1 access or financial mutation is authorized by this crosswalk.


## Executable descendant-family coverage contract

Added `src/lib/commerce/retroactive-descendant-coverage.ts` and
`tests/retroactive-descendant-coverage.test.ts`.

The pure validator requires one explicit coverage record for each of 31 named
logical families (not 31 physical tables): reserves, reserve-balance view, reclassifications, settlement headers/audits, vertical
rewards/paths, horizontal rewards/route participants, stockout intent and route
lineage, Association minor-unit destinations, TAHAWY claims, component accruals and the separate TAHAWY Budget Surplus ledger, referral and other
Budget Surplus partitions, FX rate snapshots, FX conversion records, legacy gold-reference FX snapshots/conversions, and external payment-liability evidence.

It deliberately separates two outcomes:

- `coverageComplete`: every declared family has an explicit queried result or
  an explicit `not_integrated_or_not_verified` disposition.
- `evidenceReconciliable`: every family was actually queried under the same
  snapshot, with complete counts/cursors and no unresolved or mismatch evidence.

A family marked not integrated is not assigned a zero-row count. Queried rows
must have unique identities/cursors and belong to the selected root allocation
population. Empty results require an explicit one-page zero-row proof. Missing,
duplicate, out-of-scope, count-incomplete, or cursor-discontinuous evidence
throws a fail-closed error. The report always carries
`financialActionAuthorized: false`.


The derived `commission_referral_reserve_balances` view from migration 0150 is a separately covered logical family, so the computed consumed/pending reserve readback is reconciled alongside its source reserve and reclassification rows.

The family-to-physical-schema registry is implemented in `src/lib/commerce/retroactive-descendant-family-map.ts`, with the canonical 31 logical IDs in `retroactive-descendant-family-ids.ts`. It records migration provenance, direct versus parent-join allocation lineage, disjoint bucket projections, and candidate keyset cursors. The validator rejects queried evidence for schema-unverified families, conflicting unverified dispositions for migration-backed families, and missing or altered projection filters. See `docs/PDSE-RETROACTIVE-250BP-DESCENDANT-FAMILY-SCHEMA-MAP-20261111.md` and `docs/PDSE-RETROACTIVE-250BP-KEYSET-CURSOR-AND-LINEAGE-CONTRACT-20261111.md`.


The current registry recognizes migration 0120's actual order-scoped `stockout_route_order_intents` and allocation-bearing `stockout_route_fulfilled_evidence`; these are not the legacy product-level `stockout_referral_routes`. Migration 0018 establishes `exchange_rate_snapshots` and `currency_conversions`. The authenticated reporting writer `createOrderReportingConversion` sets `reference_type='order'` and `reference_id=order.id`, which joins through `orders.id` to `commission_allocations.order_id`; rate snapshots join through `rate_snapshot_id`. Both FX families are now verified allocation-scoped descendants. The remaining unverified family set is legacy gold-reference evidence (no current allocation-linked writer) and external payment liability evidence.

This validator checks the supplied proof object; it does not execute queries,
establish D1 snapshot isolation, verify family-specific parent foreign keys, or
prove that the caller supplied authentic database counts. Those remain adapter
and integration-test obligations. In particular, provider capture, refunds,
returns, disputes, chargebacks, withdrawals and bank payouts remain
`not_integrated_or_not_verified` until their actual schemas and source lineage
are established.


### Runtime-boundary hardening follow-up

The descendant coverage validator now validates untrusted runtime payload shapes
before dereferencing them: root allocation IDs, family arrays, page arrays,
page numbers/cursors, row objects and identity fields, and reason-code arrays.
Malformed adapter payloads return stable fail-closed domain errors rather than
incidental JavaScript `TypeError` exceptions. Tests cover malformed reason
arrays, null row entries, duplicate root IDs, and non-string root IDs.

This remains validation of caller-supplied evidence, not proof that the query
adapter or database generated it truthfully. Database-backed count and snapshot
attestation remain unimplemented.

### Horizontal referral restock epochs and entitlement ledger — migrations 0172–0175

- Migration 0172 creates `product_inventory_restock_events`, an append-only ledger. It records the prior stock, replenishment quantity, resulting stock, merchant, actor, canonical product snapshot, idempotency key, event kind and restock epoch. Its trigger applies stock from the immutable event and rejects forged prior stock, ownership, actor, identity or epoch values.
- Restock epochs are scoped to merchant + canonical product identity, including duplicate listings of that identity. A zero-to-positive transition increments the epoch; replenishment while stock is positive remains in the same epoch. Order cancellation restoration is not an inventory replenishment event.
- Migration 0173 adds nullable `source_restock_epoch` snapshots to stockout hops and legacy route records. New inserts must match the current durable epoch, and a compatibility link must match both snapshots. Existing rows remain NULL; no historical epoch is inferred.
- Migration 0174 creates `stockout_horizontal_entitlements`. A new transaction-referral reward marked as requiring horizontal entitlement proof must resolve to exactly one source hop and atomically append one entitlement row. Database guards cap each merchant + canonical product + restock epoch at three committed entitlements. The ledger is append-only.
- The attribution resolver excludes source merchants already at three entitlements while retaining their route-role evidence. Migration 0175 changes the settlement snapshot guard so beneficiaries must be a unique subset of source merchants rather than every source merchant. If no eligible source remains, the existing settlement plan sends the transaction-referral component to Budget Surplus under `no_referral_attribution`.
- Historical reward rows are not backfilled into the new entitlement ledger because source restock epoch provenance is unavailable. Old route hops without an epoch are non-attributable for new horizontal settlements.
- These are repository schema and application changes only. They do not establish production migration application, production stock state, actual payment, or external liability closure.

- Migration 0176 strengthens the entitlement database boundary: the legacy route must exactly match the hop's source/receiver product and merchant, canonical identity, manufacturing year and restock epoch; its stored fulfilled-sales count must be at least three and no greater than the persisted fulfilled-order count for that source merchant and canonical product.
- Migration 0177 replaces the older 0141 beneficiary-cohort trigger. The earlier trigger required every original and receiving merchant to be a beneficiary, which conflicts with the source-only rule and cap-based subset. The replacement requires a unique beneficiary subset of source merchants, while route participants remain complete audit evidence.
