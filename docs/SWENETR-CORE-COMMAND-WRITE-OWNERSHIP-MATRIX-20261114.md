# SWENETR — Core Command Write Ownership Matrix

**Document ID:** SWN-ARCH-CORE-013  
**Version:** 0.1.0  
**Date:** 2026-11-14  
**Status:** Partial statement-level source trace; not runtime acceptance or implementation authorization  
**Parent:** `SWENETR-CORE-BOUNDARY-RECONCILIATION-20261114.md`  
**Inspected baseline:** `a2d6d21fb47e77c2b69f2cb691b139d57bcd5b6c`

## 1. Purpose and scope

This matrix traces the five core commands selected as the first modular-monolith boundary review:
- `placeOrder`
- `updateOrderStatus`
- `createProduct`
- `replenishMerchantProductStock`
- `createStockoutReferral`

It records the current application write path, logical aggregate owner, database enforcement, readback/recovery behavior, and relevant checked-in test sources. It does not redesign the commands or authorize a runtime refactor.

**Important:** A test file listed below is present in the repository; this document does not claim that it ran or passed. Migration references identify inspected source contracts, not a claim that every migration was applied to a live or hosted database.

## 2. Aggregate ownership vocabulary

| Aggregate / context | Authoritative facts in this trace |
|---|---|
| Product Listing — Product & Catalog | Seller-owned listing identity, listing status, description/category, price snapshot and product-to-canonical-identity link |
| Canonical Product Identity — Product & Catalog | Canonical specification key and reviewer-controlled verification status |
| Inventory Position — Inventory & Availability | Current available stock and the durable replenishment/restock-epoch history; current schema still stores stock on `products` |
| Order — Order Management | Order identity, immutable sale snapshot, lifecycle state, customer/order audit events |
| Route Chain / Hop — Route & Fulfillment | Root route, sequential merchant/product hops, active attempt facts and append-only order route snapshots |
| Attribution & Commission — Attribution & Commission | Eligibility evidence, commission allocation and component attribution facts |
| Ledger / Reserve — Financial Ledger & Settlement | Held liabilities, source-family postings, reserve settlement and compensation evidence |
| Notification — Experience / Messaging | Actor-targeted notification facts; notifications do not create route or financial authority |

A database foreign key or a batched write does not transfer aggregate ownership. The application service may coordinate a transaction while each fact remains owned by its domain.

## 3. Command trace

### 3.1 `placeOrder`

**Primary context:** Order Management application service coordinating Inventory & Availability and, optionally, Route & Fulfillment.

**Identity and preconditions**
- Uses a `first-primary` D1 session.
- Resolves the current session; only a customer-role session is bound to `customer_user_id`. The current path also permits an order without a customer account identity.
- Requires a UUID idempotency key. It reads an existing order by key before rate limiting or inventory mutation and compares the canonical request attributes before treating it as a replay.
- Derives seller, price, currency, precision, canonical identity and stock from the persisted product row; client values do not set these facts.
- A supplied stockout route must resolve to a valid route intent for the exact receiving product/merchant and verified canonical identity.

**Write set and ownership**

| Statement / write target | Logical owner | Database / transaction guard |
|---|---|---|
| Conditional `UPDATE products SET stock=stock-?` | Inventory & Availability | Requires active non-deleted listing, sufficient stock, exact owner, price/currency/precision/canonical snapshot; included in the D1 batch |
| `INSERT orders` | Order Management | Conditional on the preceding stock update; order/product seller consistency trigger; total arithmetic trigger; precision snapshot trigger; status/immutability guards |
| `INSERT order_events(created)` | Order Management | Conditional on the order existing; exact creation event is required for success |
| Optional `INSERT stockout_route_order_intents` | Route & Fulfillment | Trigger requires exact pending order, route, receiving seller/product, canonical identity and idempotency match |
| Optional `INSERT stockout_route_order_snapshots` | Route & Fulfillment, immutable order-linked evidence | Snapshot must bind to the exact order and route chain |
| Optional `INSERT stockout_route_order_snapshot_hops` | Route & Fulfillment | Copies the exact ordered hop prefix for the order snapshot |
| `order_creation_guard` / `route_snapshot_guard` sentinel inserts | Transaction integrity guard, not a business aggregate | NOT NULL/constraint failure forces batch rollback if required rows or complete route evidence are missing |

**Transaction and recovery**
- Stock decrement, order insert, created event and optional route evidence are submitted in one D1 batch.
- A rejected batch acknowledgement is not assumed to mean rollback. The handler reads back the exact order ID and creation event, then checks request identity and complete route snapshot. If readback is unavailable, it returns an uncertain result and instructs the caller not to blindly resubmit.
- A concurrent request winning the unique idempotency key is reconciled against the same request payload.

**Relevant migration contracts**
- `0009_order_snapshot_integrity.sql`: order total equals quantity × unit price; allocated attribution cannot be rewritten.
- `0010_order_state_machine.sql`: pending → accepted/cancelled; accepted → fulfilled/cancelled; fulfilled/cancelled terminal.
- `0011_order_merchant_product_consistency.sql`: order merchant must match product owner.
- `0060_order_request_idempotency.sql`: unique partial index on non-null order idempotency key.
- `0120_stockout_route_order_evidence.sql`: route intent and fulfilled evidence are immutable and bound to the exact order.
- `0146_stockout_route_chains_and_order_snapshots.sql` and `0147_stockout_route_product_chain_exclusivity.sql`: ordered route chains/hops and product-chain exclusivity.
- `0184_product_order_currency_precision_snapshot.sql`: product/order precision is pinned and order precision must match the exact product snapshot.

**Relevant test sources**
- `tests/order-placement-idempotency.test.ts`
- `tests/order-placement-stock-claim.test.ts`
- `tests/order-stock-concurrency.test.ts`
- `tests/d1-batch-readback.test.ts`
- `tests/stockout-route-storefront-contract.test.ts`
- `tests/stockout-referral-routes-migration.test.ts`

**Architecture conclusion:** this is a multi-context atomic application transaction. Keep it coordinated in the modular monolith until an alternative reservation/commit protocol proves the same atomicity, idempotency and readback properties. Do not split it into independent HTTP calls.

### 3.2 `updateOrderStatus`

**Primary context:** Order Management command coordinator. It currently spans Inventory, Route & Fulfillment, Attribution & Commission, and Financial Ledger.

**Identity and preconditions**
- Uses a `first-primary` D1 session and requires an authenticated merchant.
- Every order lookup/update is scoped to `orders.merchant_id = authenticated merchant ID`.
- Server enforces the state machine; the UI is not the authority.
- Cancellation and fulfillment retries are reconciled against exact persisted event/allocation/route evidence.

**Transition-specific writes**

| Transition | Observed write targets | Logical owners | Transaction guard / recovery |
|---|---|---|---|
| Pending → accepted | `orders`, `order_events` | Order Management | Conditional state update, actor-owned accepted event, guard row forces rollback if exact event/state is absent |
| Pending/accepted → cancelled | `orders`, `products`, `order_events` | Order Management + Inventory & Availability | One batch changes order state, restores product stock once, writes actor-owned cancellation event and guard; replay/readback prevents a second stock restoration |
| Accepted → fulfilled | `orders`, `order_events`, `commission_allocations`, `commission_component_accruals`, `commission_reserves`, `association_pool_rewards`, `association_reward_tahawy`, `budget_surplus_tahawy_entries`, `budget_surplus_entries`, and route fulfillment evidence tables | Order Management + Attribution & Commission + Financial Ledger + Route & Fulfillment | Conditional allocation before terminal fulfillment; current policy and exact order snapshot; evidence/guard rows; batch recovery and exact primary readback |
| Fulfilled replay | Read-only verification plus possible held referral-reserve settlement through `settleHeldReferralReserve` | Financial Ledger & Settlement | Requires exact allocation, four component accruals, conservation and route evidence before accepting replay; settlement remains held/non-payout |

The fulfillment function also delegates held referral reserve processing to the separate settlement writer. That writer has its own attribution snapshot, destination, idempotency and ledger constraints; it must not be merged into the Order aggregate during extraction.

**Relevant migration contracts**
- `0010_order_state_machine.sql` and `0012_allocated_order_cannot_be_cancelled.sql`: lifecycle and post-allocation cancellation boundary.
- `0034_commission_allocation_financial_facts_immutable.sql`, `0046_commission_allocation_reconciliation_guard.sql`, `0064_fixed_commission_components_and_referral_ledgers.sql`, `0065_versioned_commission_split_guard.sql`, `0151_commission_rate_250bp_versioned.sql`, and `0171_commission_allocation_current_policy_admission.sql`: allocation and current policy integrity.
- `0120_stockout_route_order_evidence.sql`, `0146_stockout_route_chains_and_order_snapshots.sql`, and later route-evidence guards: route/order/fulfillment linkage.
- Referral/Association/TAHAWY and reserve migrations provide family-specific immutable, conservation and terminal-state constraints; these require their own detailed writer crosswalk before any financial extraction.

**Relevant test sources**
- `tests/order-fulfillment-idempotency.test.ts`
- `tests/fulfillment-batch-recovery.test.ts`
- `tests/d1-batch-readback.test.ts`
- `tests/commerce-ledger-sqlite.test.ts`
- `tests/commission-allocation-current-policy-admission.test.ts`
- `tests/association-fulfillment-stock-contract.test.ts`
- `tests/referral-settlement-writer-sqlite.test.ts`
- `tests/stockout-route-storefront-contract.test.ts`

**Architecture conclusion:** Order Management owns the lifecycle, not all downstream facts. Keep this handler as an application coordinator until a complete statement-level financial writer map and transaction/recovery contract are available. Never move a subset of its writes without preserving the existing all-or-reconciled result.

### 3.3 `createProduct`

**Primary context:** Product & Catalog, coordinating Canonical Product Identity.

**Identity and preconditions**
- Uses a `first-primary` session and requires the merchant role.
- Seller identity is derived from the authenticated user.
- If brand and model are supplied, the command builds a canonical specification key, inserts/reuses the canonical identity, reads its ID, and links the new listing.
- Listing price is converted to minor units under the current EGP/two-digit writer path; initial stock is written on the product row.

**Write set**
1. Conditional canonical identity insert/reuse in `canonical_product_identities`.
2. Read canonical identity by unique canonical key.
3. Insert merchant-owned row in `products` with listing fields, price, EGP precision, initial stock and optional canonical identity.

**Ownership and integrity**
- Canonical specification and verification status belong to Product & Catalog's canonical identity record.
- Seller offer, listing state, price and canonical identity link belong to Product Listing.
- Stock is logically Inventory & Availability, although it is physically stored on `products`.
- Canonical identity review is a separate reviewer-only operation; creating a listing does not make the identity verified.

**Open transaction question**
The identity insert and product insert are separate D1 statements in the current handler, not one explicit batch. A listing insert failure after identity creation can leave a canonical identity row without the new listing. The current schema may intentionally permit reusable canonical identities, so this is not classified as a confirmed defect. The owner/lifecycle contract must decide whether unreferenced identities are valid durable catalog facts or should be created atomically with the first listing. Do not silently change this behavior.

**Relevant test sources**
- `tests/canonical-product-identity.test.ts`
- `tests/merchant-product-primary-write.test.ts`
- `tests/order-merchant-consistency.test.ts`

**Architecture conclusion:** preserve the distinction between canonical identity, merchant listing and inventory. Define canonical identity lifecycle/ownership before introducing a separate catalog service or table migration.

### 3.4 `replenishMerchantProductStock`

**Primary context:** Inventory & Availability.

**Identity and preconditions**
- Uses a `first-primary` session and requires merchant role.
- The product ID is scoped to `products.owner_id = authenticated merchant ID`.
- Requires a bounded positive quantity and UUID idempotency key.
- Same-key replay is accepted only when product, merchant and quantity match.

**Write set**
- The handler executes one shared SQL statement from `src/lib/commerce/restock-event-sql.ts`: an `INSERT ... SELECT` into `product_inventory_restock_events`.
- The insert snapshots prior stock, quantity, resulting stock, event kind, restock epoch and idempotency key.
- The database's `AFTER INSERT` trigger updates `products.stock`; the handler itself does not issue a direct stock UPDATE.
- The handler reads the event back after success, and reconciles by idempotency key after an ambiguous write acknowledgement.

**Relevant migration contract**
- `0172_product_inventory_restock_events.sql`: validates merchant/product/current-stock/actor/epoch, applies resulting stock, and makes replenishment events append-only.
- `0173_stockout_route_restock_epoch_snapshot.sql`: requires route evidence to bind to the current durable source restock epoch.
- `0174_stockout_horizontal_entitlement_epoch_cap.sql` and subsequent horizontal entitlement guards: bind future route rewards to the exact restock epoch and cap entitlements.

**Relevant test sources**
- `tests/product-inventory-restock-events.test.ts`
- `tests/merchant-inventory-restock-ui.test.ts`
- `tests/stockout-referral-routes-migration.test.ts`

**Architecture conclusion:** this is the strongest current example of an Inventory-owned command with append-only event evidence and database-owned stock application. Preserve the event insert as the authoritative write path; do not replace it with a direct stock update.

### 3.5 `createStockoutReferral`

**Primary context:** Route & Fulfillment, coordinating Inventory availability and merchant notifications.

**Identity and preconditions**
- Uses a `first-primary` session and requires merchant role.
- Origin listing must belong to the actor, be active, not deleted, have zero stock, have a verified canonical identity, and meet the persisted fulfilled-sales threshold.
- Receiver must be another merchant, own an active non-deleted matching canonical listing, have positive stock and meet the same prior-sales threshold.
- Subsequent hops must continue from the exact previous receiving product and merchant. The chain is capped at three hops.
- A same-key replay must match origin/receiver/chain and have both durable notifications plus the expected route status.

**Write set**

| Statement / table | Logical owner | Enforcement |
|---|---|---|
| Optional `INSERT stockout_route_chains` | Route & Fulfillment | Root merchant/product and verified canonical identity trigger; immutable chain |
| `INSERT stockout_route_hops` | Route & Fulfillment | Exact parent hop, sequential order, source/receiver ownership, stockout/availability, verified identity and restock-epoch triggers |
| `INSERT stockout_referral_routes` | Route & Fulfillment (legacy compatibility evidence) | Unique attempt/idempotency, exact identity, three-sales, merchant receiver, notification sequence and immutable status guards |
| `INSERT stockout_route_legacy_hop_links` | Route & Fulfillment | Binds the legacy route row to the exact normalized chain/hop |
| Two `INSERT user_notifications` | Experience / Messaging | Durable origin and receiving merchant notifications are required before route status may become notified |
| `UPDATE stockout_referral_routes` to `restock_notified` | Route & Fulfillment | Trigger requires exactly both route-linked notifications |
| Third-hop `UPDATE stockout_referral_routes` to `listing_hidden` | Route & Fulfillment; listing effect in Product & Catalog | Trigger permits hiding only after notification on attempt three; after-update trigger pauses/deletes the root listing |
| Route commit guard notification | Transaction integrity guard | Forces the D1 batch to fail unless route status, notifications and final listing state are complete |

**Transaction and recovery**
- Chain (when new), hop, legacy route, link, both notifications and route-status changes are submitted in one D1 batch.
- `executeD1BatchWithReadback` reconciles an ambiguous acknowledgement by the exact idempotency key.
- The handler verifies each required batch result and/or exact readback before returning success.
- The final third-hop listing hide is a database-trigger side effect; it is not a separate uncoordinated UI write.

**Relevant migration contracts**
- `0108_stockout_referral_routes.sql` through `0117_stockout_route_notification_status_guard.sql`: legacy route eligibility, status and notification invariants.
- `0120_stockout_route_order_evidence.sql`: order intent and fulfilled route evidence.
- `0146_stockout_route_chains_and_order_snapshots.sql` and `0147_stockout_route_product_chain_exclusivity.sql`: normalized chain/hop and order snapshot model.
- `0172_product_inventory_restock_events.sql` and `0173_stockout_route_restock_epoch_snapshot.sql`: durable restock epochs.
- `0202_stockout_route_hop_requires_three_fulfilled_sales.sql`: database-level three-sale threshold for both source and receiving merchants.

**Relevant test sources**
- `tests/stockout-referral-routes-migration.test.ts`
- `tests/stockout-referral-eligibility.test.ts`
- `tests/stockout-route-queries.test.ts`
- `tests/stockout-route-storefront-contract.test.ts`
- `tests/product-inventory-restock-events.test.ts`

**Architecture conclusion:** Route & Fulfillment is a distinct context with an intentional compatibility bridge between the legacy route row and normalized chain/hop model. Keep the link exact and append-only. Do not create direct route writes from UI, notifications or agents.

## 4. Consolidated current write ownership findings

1. **All current product-stock mutations identified in these five command paths** are:
   - initial stock on product listing creation;
   - conditional decrement during order placement;
   - one-time restoration during order cancellation;
   - trigger-applied increment from a durable merchant restock event.
   This is a scoped finding from the five inspected commands, not a claim that every repository writer has been searched.
2. The physical `products.stock` field is a cross-context coupling point. Inventory is the logical owner, but Product Listing and Order Management currently write it during creation, reservation and cancellation coordination.
3. The order and fulfillment command is the largest cross-context coordinator. It must be decomposed only after the full financial writer, reserve, route-evidence and compensation matrix is complete.
4. The stockout route model has both legacy route records and normalized chain/hop records. The compatibility link is part of the integrity contract, not disposable duplication.
5. Product identity creation is currently a separate statement from listing creation. Whether orphan/reusable canonical identity rows are valid remains a lifecycle decision, not a confirmed bug.
6. Existing order events are transactional order history/audit facts, not a generic platform outbox.

## 5. Remaining gaps before implementation extraction

- Complete the financial statement-level matrix inside `updateOrderStatus`, including all helper-delegated settlement SQL, every reserve destination and exact rollback/recovery test.
- Trace every stock writer outside these five commands and every trigger that mutates `products.stock`.
- Map canonical identity table creation, unique-key rules, verification event lifecycle and deletion/retention policy to its owning context.
- Reconcile all order/route/fulfillment triggers and migration ordering against the actual clean local D1 migration ledger; static inspection is not D1 acceptance.
- Confirm the exact test commands and exact-HEAD CI execution evidence before marking any path tested.

## 6. Non-authorization

This matrix authorizes no code extraction, schema change, migration, policy change, financial writer change, ledger write, payout, supplier write path, integration activation, deployment, merge or public release.

**Next safe action:** finish the delegated financial-writer and all-stock-writer trace, then choose the public-read extraction candidate from the parent boundary reconciliation. Keep order placement, fulfillment, cancellation, restock and route command semantics unchanged until their owning contracts are reviewed.


## 7. Fulfillment financial sub-transaction — delegated writer trace

A second static pass inspected the fulfillment allocation statements and the delegated `settleHeldReferralReserve` implementation. This extends §3.2 without changing any financial policy.

### 7.1 Initial fulfillment allocation transaction

The accepted → fulfilled batch creates the allocation while the order is still accepted, then inserts the four TAHAWY component accrual rows, transitions the order to fulfilled, and writes route fulfillment evidence where route snapshots exist. The same batch may also create:
- the held referral reserve for the combined registration/transaction referral pool;
- Association live-currency reward rows for eligible distinct merchants;
- Association held reserve for any unallocated/ambiguous portion;
- Association TAHAWY reward rows and the separate TAHAWY Budget Surplus remainder/no-eligible rows;
- live-currency Budget Surplus entries for clearly unearned Association portions;
- the exact `commission_allocated` order event and a fulfillment guard row.

The guard verifies the order is fulfilled, exactly one commission event exists, four component accruals match the allocation, referral reserve/reward/surplus totals conserve the referral share, Association reward/reserve/surplus totals conserve the Association pool, and any route evidence matches the immutable order route snapshot. The batch recovery helper reads back this complete evidence before treating an ambiguous result as committed.

### 7.2 Held referral reserve settlement transaction

The helper `src/lib/commerce/referral-settlement-writer.ts` is a separate Financial Ledger / Attribution settlement writer. It accepts only the authenticated merchant actor and allocation ID; it derives all amounts, beneficiaries, ancestry, route participants, snapshots and currency from persisted evidence.

Its atomic batch writes, in fixed phases:
1. `commission_referral_settlements` header in `preparing` state;
2. `commission_reserve_reclassifications` mapping each held component to its exact destination;
3. held `budget_surplus_entries` for no-attribution/remainder destinations;
4. held `referral_tree_rewards`;
5. held `transaction_referral_rewards`;
6. `referral_tree_reward_path_contributions`;
7. `transaction_referral_reward_route_participants`;
8. `commission_referral_settlement_audit_events`;
9. settlement header transition to `committed`.

The `transaction_referral_rewards` insert can cause the database to append a matching `stockout_horizontal_entitlements` row through the after-insert trigger. The settlement commit guard independently requires the exact entitlement evidence for every horizontal reward. The `commission_referral_reserve_balances` view computes gross, consumed and pending values from the reserve and reclassification/destination evidence.

**Critical distinction:** this operation reclassifies the held reserve into held reward/surplus destinations and records a committed accounting settlement. It does not pay a recipient, release a payout, call a payment provider, or move live currency externally. The current schema's payout path remains separately disabled/gated.

### 7.3 Delegated settlement integrity evidence

- `0122_referral_reserve_reclassification_ledger.sql`: settlement header, append-only reclassification ledger, exact source and destination checks, and full reserve/component conservation at commit.
- `0123_referral_reserve_net_pool_conservation.sql`: reserve balance view and exact reclassification requirements before destination rows.
- `0174_stockout_horizontal_entitlement_epoch_cap.sql` through `0178_horizontal_entitlement_required_for_settlement_commit.sql`: trigger-generated horizontal entitlement, source-only beneficiary constraints, exact route/restock-epoch/sales evidence, three-entitlement cap, and commit-time entitlement completeness.
- `tests/referral-settlement-writer-sqlite.test.ts`
- `tests/referral-settlement-atomic-batch.test.ts`
- `tests/referral-settlement-horizontal-entitlement-contract.test.ts`
- `tests/referral-settlement-attribution-sqlite.test.ts`
- `tests/commerce-ledger-sqlite.test.ts`

### 7.4 Ownership conclusion

Order Management emits the fulfilled-order fact and coordinates the allocation transaction. Attribution & Commission derives eligibility and destination amounts. Financial Ledger owns reserve reclassification and immutable accounting destinations. Route & Fulfillment supplies the immutable hop/order fulfillment evidence. Inventory restock epochs are inputs to horizontal entitlement validation. No one of these contexts should absorb the others' authoritative facts.

This source trace is more complete than the initial §3.2 summary, but a full test-to-statement mapping and all remaining source-family reversal/compensation writers are still open.


## 7. Delegated referral settlement writer — expanded financial boundary

The fulfillment coordinator delegates the held referral-reserve conversion to `settleHeldReferralReserve` in `src/lib/commerce/referral-settlement-writer.ts`. This writer is a distinct Financial Ledger & Settlement application service, not an Order aggregate method.

### 7.1 Preconditions and authority

- Receives only the authenticated merchant actor and allocation ID from the server-side caller; it does not accept caller-supplied amounts, beneficiaries, currency, attribution snapshot, destination or reserve status.
- Rebuilds the expected settlement from verified persisted attribution using `loadVerifiedReferralSettlementAttribution`, route-role evidence and the current commission split version.
- Reads the current settlement header by allocation ID before writing. Existing header is accepted only when the stable idempotency key and complete exact readback both match.
- A concurrent horizontal entitlement cap can invalidate an attribution snapshot. Only after a primary read confirms that no settlement header committed does it rebuild attribution once; an ambiguous result never triggers a blind rebuild.

### 7.2 Ordered write set

| Batch phase | Table(s) | Logical owner | Meaning |
|---|---|---|---|
| Header | `commission_referral_settlements` | Financial Ledger & Settlement | Stable allocation-derived settlement identity, reserve, order, currency and immutable attribution snapshot; starts as preparing |
| Reserve reclassification | `commission_reserve_reclassifications` | Financial Ledger & Settlement | Moves the held referral reserve into explicit held destinations; not a payout |
| Unattributed destination | `budget_surplus_entries` (referral bucket only) | Budget Surplus ledger | Records the referral share with no eligible beneficiary |
| Vertical destination | `referral_tree_rewards` | Referral Attribution subledger | Immutable beneficiary/depth/amount/currency/ancestry evidence |
| Horizontal destination | `transaction_referral_rewards` | Transaction Referral subledger | Immutable merchant beneficiary and referred-to merchant evidence |
| Vertical path evidence | `referral_tree_reward_path_contributions` | Referral Attribution evidence | Records each exact ancestry/path contribution supporting aggregate tree rewards |
| Horizontal route evidence | `transaction_referral_reward_route_participants` | Route & Fulfillment evidence, linked to Financial Ledger | Binds merchant reward to exact order snapshot, chain, fulfillment evidence, hop and participant role |
| Audit | `commission_referral_settlement_audit_events` | Financial Ledger audit | Append-only preparing → committed actor event |
| Commit | `commission_referral_settlements` | Financial Ledger & Settlement | Final conditional transition to committed; commit timestamp is taken from its audit event |

The writer builds bulk INSERT statements from a closed server-owned table/column allowlist. It caps the JSON payload at 1.8 MB, checks the expected affected-row count for every statement, and uses a primary-session exact readback before reporting success.

### 7.3 Exact readback and conservation

The readback checks the settlement header and attribution snapshot, reserve identity/status and gross/consumed/pending amounts, exact destination rows, path and route-role evidence, horizontal entitlement rows, audit event, and the total accounted referral share. It also verifies that vertical path contributions equal the aggregate vertical reward total.

If the primary readback is unavailable, the result is unverified. If any expected evidence is missing or inconsistent, the writer does not claim success. A complete readback after an ambiguous batch is treated as committed/replayed. No payout or reserve release is performed by this writer; destination records remain held.

### 7.4 Ownership consequence

The settlement writer owns reserve reclassification and destination posting. It consumes attribution and route evidence but does not own order fulfillment, stock, route progression or merchant notifications. The order handler may coordinate the call after fulfillment, but must not absorb these ledgers into Order Management.

Before any extraction, the remaining ledger work must enumerate the schema triggers and no-replace constraints for each destination family, plus the separate TAHAWY claim/reversal lifecycle. The helper's existence is not proof that every downstream ledger is fully reconciled.

## 8. Expanded inventory write ownership findings

The inspected product-core server module exposes these stock-changing statements in the five-command scope:
- Product creation writes initial stock on the merchant listing row.
- Order placement conditionally decrements stock in the same D1 batch as order and event creation.
- Order cancellation restores stock in the same D1 batch as the cancellation state and actor event.
- Merchant replenishment inserts an immutable restock event; the migration trigger applies the increment to `products.stock`.
- Product pause/deletion changes listing availability only; it does not directly mutate quantity.

No additional `UPDATE products` or `SET stock = stock ± quantity` statement was found in the inspected `commerce.functions.ts` source. This is not a repository-wide proof that no other writer exists; the complete source/migration search remains open because the broad source sweep could not be completed in this pass.

The physical stock column remains a coupling point shared by Product Listing creation, Order reservation/cancellation and Inventory restock. A future Inventory aggregate must own all quantity changes through explicit commands/events, but migration must wait until every writer and trigger is inventoried and the existing order atomicity is preserved.

## 9. Additional financial integrity boundaries

- Referral settlement is not the same operation as commission allocation: allocation is created during fulfillment; held referral reserve is later reclassified into destination ledgers.
- `commission_reserve_reclassifications` are accounting destination evidence, not cash movement.
- Budget Surplus receives only the no-eligible-referral share through the referral settlement writer; it remains separate from TAHAWY.
- TAHAWY aggregation choice is a separate account-owned claim workflow. The server checks a held eligible source entitlement and exact source/claim readback; the current endpoint explicitly returns `issuanceEnabled: false` and `liveCurrencySettlementEnabled: false`. It is not a currency conversion or cash payout.
- Reporting FX conversion is a separate reporting-purpose conversion tied to an owned fulfilled order and an exchange-rate snapshot; it does not settle the order or commission.
- Owner project-share exception changes use a separate versioned owner-policy setting and append-only audit event; they are not part of the per-order referral settlement transaction.

These are separate bounded contexts even though their facts are coordinated by the fulfillment or owner server entrypoints. No financial rule, rate, destination or settlement state is changed by this architecture trace.


## 10. Canonical product identity lifecycle — source-backed but incomplete

The current server module exposes two identity lifecycle writes:

1. **Identity admission during merchant listing creation:** when brand and model are present, the server derives the conservative exact key with `createCanonicalProductKey`, inserts a canonical identity with `verification_status='unverified'` if the key does not exist, reads back the identity ID, then creates the merchant product listing with that ID. Missing brand/model leaves the listing's canonical identity null. This is not verification and does not make the listing eligible for verified-route or Association paths.
2. **Privileged identity review:** the owner/admin-gated review handler loads the current identity status, conditionally updates the identity only from that observed prior status, and inserts a corresponding `canonical_product_identity_events` actor event in the same D1 batch. A deliberate invalid fallback insert causes the batch to fail if the exact expected event was not written. Review statuses are `unverified`, `verified`, `held`, and `rejected`; `verified_at` is set only for verified status.

Verified identity is consumed by stockout route insertion (0110), normalized route-chain/hop checks (0146), Association eligibility and order fulfillment attribution. Identity review is therefore a governance decision with downstream commerce consequences, not a merchant-editable product field.

### 10.1 What remains unproven

- **Superseded finding:** the originating DDL was located in `migrations/0005_merchant_association_pool.sql`. It creates both identity and review-event tables, nullable product/order references and indexes; review-event UPDATE/DELETE are blocked. The identity row/key itself has no immutability/version trigger in that originating migration. The migration/trigger history is still not exhaustively inventoried.
- The review handler's exact authorization source, role/owner identity configuration, audit retention and allowed transition graph need a dedicated source+test trace.
- The identity helper's exact key is deterministic over normalized brand, model, year, variant, capacity, memory, color, condition, region version and barcode; this is not a persisted version history or a category-specific specification schema.
- A product listing can exist with a null or unverified identity. Current source does not establish a universal listing-verification gate.
- Identity changes must not silently rewrite historical orders, route snapshots, Association eligibility snapshots or attribution evidence.

Before extracting Product Identity from Product & Catalog, locate and map its table DDL, all status/identity triggers, review event constraints, every writer, and tests for duplicate-key admission, concurrent admission, reviewer authorization, stale-status review, invalid transition, batch rollback and immutable historical consumers.

## 11. Inventory quantity write ownership — expanded source trace

The dedicated inventory quantity dossier is [SWENETR-INVENTORY-QUANTITY-WRITE-OWNERSHIP-20261114.md](./SWENETR-INVENTORY-QUANTITY-WRITE-OWNERSHIP-20261114.md). It distinguishes four quantity paths: listing initialization, order reservation decrement, one-time cancellation restoration and explicit merchant replenishment via immutable event + trigger. It also distinguishes listing pause/hide from quantity mutation and cancellation restoration from physical replenishment.

The source trace confirms that `commerce.functions.ts` contains two direct stock UPDATE statements (order decrement and cancellation restore); replenishment is applied by the AFTER INSERT trigger on `product_inventory_restock_events`. This is limited to the inspected API file, not an exhaustive repository-wide absence claim. Test sources are mapped in the dossier; no local tests were run.


## 12. Financial pool and TAHAWY claim-book boundaries — source reconciliation

### 12.1 Shared referral and separate Association ceilings

The fulfillment writer builds its allocation and downstream records in one coordinated batch, then validates the committed state by exact readback. Its guard requires the referral allocation to reconcile across pending referral reserve balances, Referral Tree rewards, Transaction Referral rewards and referral Budget Surplus to exactly `referral_share_minor`; the Association allocation separately reconciles Association pool rewards, Association reserves and Association Budget Surplus to exactly `association_pool_minor`. It also requires the expected four commission component accruals and the relevant route fulfillment evidence when a routed order is present.

Database triggers independently enforce the upper-bound side: migrations 0103/0104 protect the common referral share; 0101/0102 protect the separate Association pool on Association reward updates, including already-posted Association surplus. Migrations 0097/0100 bind referral rewards to their exact allocation/order/currency. The aggregate equality in fulfillment readback and the insert/update upper-bound triggers are complementary controls: one validates complete allocation reconciliation at the command boundary, the other prevents an individual write from exceeding its bucket.

### 12.2 TAHAWY claim writer

The account-owned TAHAWY aggregation handler in `commerce.functions.ts` reads the exact held source entitlement and beneficiary, checks fulfilled-order state and (for Association) its paired minor-unit projection, inserts a claim row with source amount/currency/precision and idempotency key, then performs exact saved-claim readback/replay checks. Migration 0072 enforces unique source claims, exact linked reversal context and append-only storage. The handler and schema both keep issuance/live-currency settlement disabled; this remains a claim/route-choice record, not a payout.

### 12.3 Scope and evidence status

This is source and migration inspection, not an executed integration test. It does not prove every destination writer or every failure/retry branch, and does not authorize extraction of the fulfillment coordinator or financial writers. Existing tests were not run in this session. Production D1 migration state remains unknown.


## 13. Held referral reserve settlement writer — runtime and database contract

The runtime writer is src/lib/commerce/referral-settlement-writer.ts, imported and called by src/lib/api/commerce.functions.ts. It is not implemented inside the large API module: that module exposes the merchant-facing server-function entrypoint settleMyFulfilledReferralReserve and invokes the same writer after fulfillment. The entrypoint opens a first-primary D1 session, resolves the authenticated actor server-side, requires the merchant role, and accepts only an allocation ID. Amounts, beneficiaries, currency, route facts, snapshots and destinations are derived by the writer from primary database evidence.

The writer's source gate requires a fulfilled order, a matching v2 allocation, the full held referral reserve, consistent currency and attribution, and verified route/ancestry inputs. It constructs stable IDs and idempotency keys, an immutable attribution snapshot, per-beneficiary reward rows, path-contribution evidence, route-role evidence, horizontal restock-epoch entitlement rows, surplus rows and reserve-reclassification rows. It does not accept caller-supplied amounts or destinations.

The atomic D1 batch is ordered: (1) preparing settlement header, (2) append-only reserve reclassification facts, (3) referral Budget Surplus destination rows, (4) Referral Tree rewards, (5) Transaction Referral rewards, (6) tree path contributions, (7) route participant evidence, (8) actor audit event, and (9) settlement commit. The batch is executed through executeD1BatchWithReadback; the writer then verifies exact row sets, audit actor/time, reserve gross/consumed/pending balances, aggregate referral-share conservation, and tree path/reward equality. An ambiguous outcome is never blindly rebuilt: a confirmed primary read proving no header exists is required before one bounded retry; otherwise it returns an unverified/pending result.

The reserve remains in reserved status after successful settlement. Reclassification consumes the held amount and creates held destinations; it is not payout, reserve release, or a beneficiary status promotion. A failed/unverified settlement leaves the referral share pending/held while the already-confirmed order fulfillment and commission allocation remain intact; the API exposes settlementPending so the order is not misreported as failed.

Database migrations 0122/0123 define the settlement header, reserve reclassification ledger, exact component and destination guards, net reserve balance view, and conservation protections. 0130 carries exact reclassification requirements through reward updates; 0134 enforces canonical commit timestamps; 0143 requires matching append-only actor audit evidence; 0163 blocks replacement of settlement/reclassification identities; 0178 requires the exact horizontal restock-epoch entitlement before commit; 0179 blocks status-only reward reversal; 0180 keeps Referral Tree payout disabled. The code and schema therefore establish a narrow settlement-to-held-destination workflow, not a general settlement or payout service.

Ownership boundary: Referral Settlement coordinates verified attribution and the atomic conversion of one held referral allocation into immutable held destination evidence. Referral Tree and Transaction Referral own their reward facts; Budget Surplus owns its referral destination rows; the reclassification ledger owns the source-to-destination bridge; the audit ledger owns actor evidence. The settlement coordinator does not own payout, live-currency movement, TAHAWY claim processing, or the Association pool.


## 14. Commission allocation, Association and TAHAWY claim writers

The source allocation writer is the merchant fulfillment handler in src/lib/api/commerce.functions.ts. It calculates the current fee through calculateCurrentCommissionFee and the four component amounts through calculateFixedCommissionComponents, then inserts commission_allocations while the order is still accepted. In the same D1 batch it inserts exactly four commission_component_accruals (project, referral_tree, transaction_referral, association), moves the order to fulfilled, writes route fulfillment evidence where applicable, and records commission/order audit evidence. The final fulfillment guard checks the exact four component accruals and conservation of both the referral and Association minor-unit pools against reward rows, pending reserve balances and the appropriate Budget Surplus bucket.

The referral minor-unit component is initially held in a commission_reserves row with bucket_key referral and reason held_for_review. The two referral mechanisms are not allocated to beneficiaries at this point; their later attribution and held destinations are handled by the separate referral settlement writer described in section 13. Association is handled during the fulfillment batch: candidate merchants are discovered from verified canonical product identity and active membership, then rechecked at the SQL write boundary for membership, active/nondeleted/in-stock listing, exact canonical identity and three fulfilled sales. Association reward rows are inserted as held. Unresolved eligibility or a count mismatch remains in a dedicated Association reserve; proven unearned or fractional minor-unit remainder is written to the Association Budget Surplus bucket. Its independent conservation equation is checked before the batch can be accepted.

TAHAWY component accruals are written in the same fulfillment batch as the allocation and order transition, with held status and idempotency keys. Association TAHAWY reward rows and TAHAWY Budget Surplus rows are also written in this batch, using integer-string arithmetic, equal floor division and a separate exact remainder entry. Association TAHAWY entitlement is paired with its minor-unit Association reward; the later claim path requires both rows held, matching source currency and matching minor-digit precision.

The TAHAWY claim writer is a separate server-function path in commerce.functions.ts. It resolves the actor, accepts only supported source entitlement kinds (Referral Tree reward or Association TAHAWY reward), checks beneficiary ownership, fulfilled order, held source state, and Association paired-row state/precision, then appends a claim to tahawy_aggregation_book_entries. It stores exact TAHAWY amount plus source minor amount, currency, precision and idempotency key. On insert conflict it reads back and validates the exact existing claim; after a new insert it performs exact primary readback. The endpoint explicitly returns issuanceEnabled=false and liveCurrencySettlementEnabled=false. Migration 0072 makes the claim book append-only and constrains source-linked claim/reversal evidence; migrations 0079 and 0157 require exact claim compensation and paired Association controls before the corresponding source can enter reversed state.

Currency conversion persistence is a separate reporting/comparison writer (currency-conversion-writer.ts); it is not a commission, reserve, reward or TAHAWY settlement writer. The source-level type includes a settlement purpose value, so its call sites and database guards must remain part of the future audit before anyone interprets that enum/type as an enabled live settlement capability. Existing project policy and inspected call sites describe conversion as reporting/comparison only; do not infer live currency movement from the existence of a conversion snapshot.

Legacy compatibility caveat: commission-allocation.ts still exports calculateCommissionAllocation and 1% / 50-40-10 constants, explicitly marked deprecated/historical; its own tests intentionally exercise that legacy helper. The active fulfillment path observed here uses the 2.5% current fee and fixed 50/20/20/10 component helper. A repository-wide caller proof that no other production path invokes the deprecated helper has not yet been completed. Do not remove or silently rewrite it until all callers and persisted historical rule versions are reconciled.


## 15. FX valuation writer and reversal-prototype boundary

The only production call site located for persistCurrencyConversion in commerce.functions.ts supplies purpose=reporting, referenceType=order, and an already fulfilled order snapshot. The writer's public TypeScript input is restricted to reporting/comparison and its runtime guard rejects settlement even for JavaScript/bypassed-type callers. Migration 0052 independently rejects every currency_conversions INSERT with purpose=settlement; migration 0018 also makes conversion and rate snapshot rows immutable, while 0073/0168 protect canonical identity and no-replace semantics. Therefore the schema enum's settlement member is a reserved vocabulary value, not an enabled route. Conversion records are immutable valuations, not transfers or balance movements.

Reversal evidence requires an important distinction: partial-ledger-reversal.ts is pure arithmetic. The tests partial-ledger-reversal-sqlite-prototype.test.ts and commission-reserve-partial-reversal-sqlite-prototype.test.ts build disposable in-memory schemas to explore append-only partial compensation, caps and idempotency; they do not apply production migrations or invoke a production writer. tahawy-partial-compensation-legacy-bridge.test.ts explicitly labels its extra partial-compensation tables/triggers as test-only bridge SQL layered after production 0072/0079/0157. These prototypes are useful design/test evidence but are not a deployable or existing production compensation ledger. Existing production TAHAWY reversal remains the exact legacy full-compensation contract, with Association paired controls; generic partial compensation is not established.


## 16. Legacy commission compatibility and TAHAWY choice read-path constraints

The current fulfillment API imports only calculateCurrentCommissionFee, calculateFixedCommissionComponents and distributeAssociationPool from commission-allocation.ts. It does not import or call calculateCommissionAllocation. The legacy helper and its 100bp/50-40-10 constants remain exported and are exercised by historical arithmetic tests; those tests are not production allocation callers. Migration 0171 enforces current rate 250bp, rate version commission-rate-v2-250bp and split version commission-split-v2-50-20-20-10 for every new commission_allocations INSERT. Its migration test explicitly creates a historical v1 row before applying the rate/admission migrations, then verifies that historical row survives while post-admission legacy INSERT and INSERT OR REPLACE attempts fail. This proves historical compatibility without authorizing new legacy allocations. The current API caller is confirmed; a full repository-wide production import/call graph has not yet been exhausted, so do not delete the helper yet.

TAHAWY choice is also narrower than its input type suggests. recordMyTahawyAggregationChoice accepts routeChoice values swenetr_threshold and direct_live_currency at validation, but explicitly rejects direct_live_currency before writing. A successful swenetr_threshold request only appends an immutable claim/choice evidence row; it does not change the source reward, release TAHAWY, issue SWENETR or move live currency. The account summary path currently fails closed when the aggregation book is non-empty because migration 0072 does not persist a trusted currency-definition release ID required by the newer currency-context summarizer. Empty-book reporting is safe; populated-book aggregate display remains blocked pending a versioned currency-definition evidence design or an explicitly compatible trusted snapshot.


## 17. Currency-definition release provenance across financial write descendants

Migrations 0183/0184 establish immutable source-time precision snapshots for product/order and Association/Referral Tree reward sources; migrations 0181/0182 require exact paired/source precision when a TAHAWY claim is inserted. The current fulfillment writer passes `order.currency_minor_digits` into Association minor-unit and TAHAWY reward inserts. The held-referral settlement writer derives `source_minor_digits` from the exact order joined through the allocation. This is a meaningful precision-lineage improvement, but the tuple is incomplete: no product/order/allocation/reward/claim row yet persists `currency_definition_release_id`, and TAHAWY claim/reversal equality has no release identity. FX and gold also lack independent source/target release IDs. Therefore do not describe current source digits as registry-verified provenance.

The required canonical tuple is `(currency, currency_minor_digits, currency_definition_release_id)`. It must flow from approved immutable registry release → product → order → allocation → all minor-unit descendants and TAHAWY source claims/reversals → read models. FX and gold require two independently bound currency legs. Full ordering, legacy handling, read-model grouping, and regression matrix are in `docs/SWENETR-CURRENCY-DEFINITION-RELEASE-LINEAGE-20261114.md`. No migration should be authored until registry source/legal/owner gates and full dependency inventory are closed.

## 18. Budget Surplus linked-correction RPCs — PR #78 G-03 extension (2026-11-20)

**Inspection ref:** `feat/budget-surplus-linked-corrections-20261120`, rechecked against PR #78 head `3a173d77ce3bbc2c0c8582ff1ff0b404105a987c`. This section extends the baseline inventory; it does not change the five original core-command traces or claim runtime acceptance.

### 18.1 Six-export actor/resource/data-purpose matrix

| Export / method | Actor and authorization observed | Resource and data purpose | Write / transaction / readback | Evidence state and residual gap |
|---|---|---|---|---|
| `getMyBudgetSurplusCorrectionSources` — GET | Resolves the session using `currentUser`; returns an empty list unless actor exists and role is `merchant`. SQL scopes rows to `orders.merchant_id = actor.id` and fulfilled orders. | Reads the merchant's own Budget Surplus source entries, allocation ID, bucket, amount, currency, order precision, reason and timestamp. No customer name, phone or delivery address is selected. | Read-only query; excludes entries with an existing correction entry or pending/approved request; newest-first, capped at 100. No mutation or idempotency key. | **CODED / source-inspected.** Ownership and purpose are explicit in the query. Confirm that merchant-facing disclosure of bucket, amount and reason is intended; evidence references and correction-history visibility are separate concerns. No executed endpoint authorization test or runtime acceptance is claimed. |
| `getBudgetSurplusCorrectionWorklist` — GET | No actor/session resolution or authorization branch in this handler. | Intended accounting worklist, but currently returns a fixed disabled response and no worklist data. | No database read or write. | **BLOCKED / fail-closed.** Do not expose a worklist until service-principal authentication, grant scope, tenant/resource filtering and auditor/executor separation are enforced at the RPC boundary. |
| `requestBudgetSurplusCorrectionServer` — POST | Resolves the authenticated session; helper rejects unauthenticated actors and any role other than `merchant`. Helper joins source entry → allocation → order and requires source merchant ID to equal actor ID and order status to be `fulfilled`. | Caller supplies original entry ID, reason code/text, 1–20 evidence-reference strings and UUID idempotency key. Amount, currency and allocation are re-derived from the persisted source entry; caller cannot set financial values. | Helper checks idempotency key against the complete request payload, inserts one request row, and on insert error reads back by key to distinguish exact replay from conflict/unverified outcome. Migration 0209 source trigger independently checks source/allocation/order linkage, exact amount/currency and requester ownership. | **CODED / source-inspected.** Evidence references are stored as caller-supplied strings; no resolver, content digest, access-control check or durable evidence-retention contract was found in this endpoint/helper trace. Treat them as unverified references, not proof. Request insertion is a single statement rather than a multi-statement batch. |
| `decideBudgetSurplusCorrectionServer` — POST | Resolves session and reads `SWENETR_OWNER_USER_ID`; helper requires actor ID to equal the configured owner through `canReadBudgetSurplus`. Helper rejects requester self-approval. No role check beyond configured identity was observed. | Reads one correction request and its approval; records owner approve/reject decision and reason. | Approval insert plus conditional pending→decision request update are sent in one D1 batch. Exact persisted approval/request pair is read back after success or ambiguous batch acknowledgement; retries must match approver, decision, reason and idempotency key. Migration 0209 independently guards distinct requester/approver and immutable approval evidence. | **CODED / source-inspected.** Confirm owner-ID secret provisioning/rotation and operational recovery policy. The endpoint is owner-bound, but its identity source is an environment binding, not a persisted owner credential/delegation record. |
| `executeBudgetSurplusCorrectionServer` — POST | Public RPC currently returns `execution_disabled` unconditionally; it does not resolve actor or invoke the helper. | Intended execution of an approved request into an exact linked reversal entry. | No public write occurs. The separate helper supports configured-executor identity, re-reads approved request/source facts, rejects requester/approver role collision, derives every financial field from D1, checks exact idempotent replay and inserts one correction entry. Migration 0209 enforces approved request, exact original amount/currency/bucket/allocation and distinct executor. | **BLOCKED at RPC / helper source-inspected only.** The helper's configured-executor parameter is not proof of authenticated service-principal identity. No RPC may be enabled until a verified principal resolver and persisted, revocable, resource-scoped delegation are wired into this boundary. |
| `auditBudgetSurplusCorrectionServer` — POST | Public RPC currently returns `execution_disabled` unconditionally; it does not resolve actor or invoke the helper. | Intended independent verification/exception decision for one correction entry. | No public write occurs. The separate helper supports configured-auditor identity, reads requester/approver/executor identities, rejects collisions, derives next audit sequence, and inserts immutable audit evidence; it reads back by idempotency key after an insert error. Migration 0209 enforces auditor separation and append-only sequence/evidence. | **BLOCKED at RPC / helper source-inspected only.** A configured user ID is not sufficient proof of an authenticated auditor principal or revocable grant. Keep disabled until identity/delegation and concurrency-safe sequence behavior are verified at the database boundary. |

### 18.2 Shared database and financial invariants

Migration `0209_budget_surplus_linked_correction_ledger.sql` defines four append-only evidence stages (request, approval, correction entry and audit), 13 triggers, and the `budget_surplus_effective_entries` view. The inspected trigger inventory includes source matching, no-replace/update/delete guards, approval separation, correction-entry approval/amount/role guards, and audit separation/immutability. The effective view offsets the original entry only when the latest audit is `verified`; an `exception` does not reduce the original effective balance. The original Budget Surplus entry remains immutable.

The correction helper module is `src/lib/commerce/budget-surplus-correction-workflow.ts`. It contains request, owner-decision, execution and audit helper functions. The public RPC state must not be conflated with helper availability: execution and audit helpers have code, but their public server-function exports are deliberately disabled. The worklist is also disabled.

### 18.3 Test-source mapping and verification boundary

The PR adds `tests/budget-surplus-correction-ledger.test.ts` and `tests/ai-service-principal-delegation-foundation.test.ts`. The correction test source covers exact full-amount linked reversal, effective-balance transition only after verified audit, original-entry immutability, source ownership, self-approval, role separation, rejected requests, idempotent request/approval/execution/audit flows, lost approval-batch acknowledgement and duplicate pending-request prevention. These are checked-in test definitions only; this trace does not claim they were executed.

PR #78 also adds migration `0210_ai_service_principal_delegation_foundation.sql`. Its schema is not, by itself, a credential verifier, authenticated principal resolver, owner-grant RPC, dispatcher, lease or executable capability. The current correction RPCs have not been wired to that identity foundation. No evidence in this trace establishes live migration replay, D1 concurrency behavior, endpoint-level auth tests, build/typecheck, CI success or production acceptance.

### 18.4 G-03 disposition

All six additional exports are now represented in this actor/resource/data-purpose matrix. This closes the **inventory omission** identified in the execution-control index; it does **not** close G-03 authorization or runtime acceptance. Remaining work is: (1) resolve the owner-binding provisioning, rotation and revocation lifecycle (the helper's exact-match behavior is now traced in section 18.5); (2) define and validate evidence-reference provenance/access/retention; (3) connect execution/audit only to authenticated, revocable, scoped service principals; (4) test endpoint-level denial and positive paths plus concurrent idempotent retries against a supported D1 environment; and (5) finish the baseline 38-export/helper/DTO/migration review. No handler, schema, financial behavior, merge or activation is authorized by this documentation update.

### 18.5 Owner access helper and delegation-foundation boundary

The helper `src/lib/commerce/budget-surplus-access.ts` implements `canReadBudgetSurplus` as a fail-closed exact string comparison: both actor ID and configured owner ID must be non-empty strings after trimming, and the trimmed values must match. It does not independently resolve a session, check a role, authenticate a credential, persist an owner assignment, or provide rotation/revocation history. Its safety therefore depends on the caller supplying the already-authenticated actor ID and a correctly protected `SWENETR_OWNER_USER_ID` binding. The merchant source-read and request paths do not use this owner helper; they use session role plus source-order ownership.

Migration `0210_ai_service_principal_delegation_foundation.sql` persists service-principal identities/status, digest-only credential records, credential revocations, immutable task-bound delegation grants and grant revocations, plus active-principal/credential/grant views. The migration comments and schema do not implement secret presentation, digest verification, request-to-principal resolution, signature/MAC verification, owner grant issuance, dispatcher/lease issuance or capability execution. A digest column and active-credential view are not authentication. The current six correction exports do not consume these records. This confirms the fail-closed decision for the execution, audit and worklist RPCs; do not wire them merely by assigning configured user IDs or inserting service-principal rows.


### 18.6 Moving feature-head checkpoint

The six endpoint bodies were re-fetched from the feature branch and all six exports were present at source-review snapshot `3a173d77ce3bbc2c0c8582ff1ff0b404105a987c`. The PR head subsequently advanced to `13b798e2ab7b632a55c4426d963042b64925c2fc` while this documentation pass was in progress. Therefore section 18 is a source-level trace of the reviewed snapshot, not a claim that every intervening commit through the latest moving head was diff-reviewed. Before integration, re-fetch the six handlers, workflow helper, migrations and tests at the then-current PR head and reconcile any delta. The latest observed CircleCI status for `13b798e2ab7b632a55c4426d963042b64925c2fc` is `pending`; no GitHub Actions workflow runs were returned. No test/build/runtime success is claimed.

## 19. Baseline G-03 actor/resource trace — account, public reads, catalog and order entry

**Baseline ref:** `docs/core-architecture-boundary-map-20261114`, `src/lib/api/commerce.functions.ts`. This pass traces the first 13 exports in declaration order (account/session, public catalog/route/directory, product creation/restock/soft-delete and customer order placement/history). It is a partial baseline pass, not closure of all 38 exports.

| Export | Actor / authorization | Resource and purpose | Write/read behavior | Residual G-03 evidence |
|---|---|---|---|---|
| `registerAccount` | Public POST; no existing actor. Validates name/email/password/role and rate-limits by edge IP. | Creates user, session and optional registration-code ancestry edge. | User + 30-day session + optional referral edge are batched; cookie is HttpOnly, Secure, SameSite=Lax. | Caller chooses `customer`, `merchant` or `supplier` at registration. No separate merchant/supplier verification or approval gate appears in this handler. Confirm whether self-selected privileged commercial roles are an approved onboarding policy. Referral-code ancestry insertion is not role-filtered here; downstream reward eligibility must enforce the approved vertical-referral policy and must not grant customer referral commission contrary to the current business rules. |
| `loginAccount` | Public POST; validates email/password; requires edge IP and applies IP-wide plus IP/account rate limits. | Reads credential record; creates a new session on success. | PBKDF2-SHA256 password derivation (100,000 iterations); dummy derivation for unknown email; clears only per-account limiter; inserts random 30-day session and sets cookie. | No explicit prior-session revocation, credential rotation event or MFA/step-up evidence in this handler. Determine whether these are required for merchant/supplier or owner operations; do not infer they are absent platform-wide. |
| `logoutAccount` | POST; accepts the session cookie if present; no separate authenticated-user branch. | Deletes only the session identified by supplied cookie and expires browser cookie. | Single-row session delete; idempotent when no token is present. | No explicit CSRF/origin token check is visible in this handler. SameSite=Lax is present; confirm the framework's server-action request protections and test cross-site POST behavior before classifying CSRF exposure. |
| `getAccount` | GET; resolves current session; unauthenticated result is `user: null`. | Returns the caller's own ID, full name, email and role. | Read-only session lookup; no caller-supplied user ID. | Confirm all UI consumers treat this as self-profile data and do not broaden it through an adapter. |
| `listProducts` | Public GET. | Public active product-offer projection. | Read-only query; active, non-deleted listings only; 60-row cap; selects listing ID/title/description/category/price/currency/precision/stock/status/created time. | Public exposure of exact stock and merchant prices is a product-policy choice; no seller account/contact identifiers are selected. |
| `listPublicStockoutRouteOptions` | Public GET. | Public route-choice projection for valid stockout handoffs. | Read-only query; validates legacy route↔chain/hop linkage, sequential prefix, receiving listing ownership/status/stock, merchant role and verified canonical identity; returns route ID, receiving product ID, origin title/name and attempt number, capped at 300. | Public route IDs are intentionally not authorization tokens. `findValidStockoutRouteIntent` revalidates route facts at order placement. Confirm route metadata disclosure is acceptable; no phone/email/address is selected. |
| `createProduct` | Authenticated merchant only; seller ID derived from session. | Creates seller-owned product listing and optional reusable canonical identity. | Canonical identity insert/reuse and read are separate statements; product insert snapshots EGP price precision and initial stock. | Identity creation can remain without a listing if later product insert fails; documented as lifecycle question, not a confirmed defect. Initial stock is a Product API write into the physically shared `products.stock` field; Inventory remains logical owner. |
| `replenishMerchantProductStock` | Authenticated merchant only; event SQL requires exact product owner = actor. | Appends replenishment/restock-epoch event. | Single `INSERT ... SELECT` into restock-event ledger; trigger applies stock increase. Same-key replay requires exact product/merchant/quantity; ambiguous acknowledgement is read back by idempotency key and event ID. | No direct stock update in handler. Preserve the event as the only explicit restock-epoch start path; cancellation restoration is a separate order transition. |
| `deleteMerchantProduct` | Authenticated merchant only; update scoped by product ID + owner ID. | Soft-deletes/pauses own listing. | Single conditional update of status and deleted timestamp; no physical delete. | Confirm downstream retention, order-history display and restore policy; this endpoint does not delete canonical identity or historical order snapshots. |
| `listPublicMerchants` | Public GET. | Public merchant directory summary. | Read-only aggregation returns merchant display name and active listing count only; merchants with no active listing excluded; capped at 100. | No account ID, email or phone returned. Display-name publication is a public profile policy decision. |
| `placeOrder` | Public POST; optional session is resolved, but only customer-role session is bound as `customer_user_id`. Anonymous orders are currently permitted. | Creates pending order and reserves inventory; optional route intent/snapshot binds exact stockout route. | Derives seller/price/currency/precision/identity/stock from product; validates route and canonical identity; decrements stock + inserts order + created event + route snapshots in one D1 batch; exact request-key readback reconciles ambiguous commit. | Customer contact fields are supplied by caller and stored in order; this trace must be paired with retention/access-purpose rules and downstream merchant-only order access. Anonymous order ownership means a guest has no customer-history principal in this path; verify guest retrieval/support policy. Referral code is accepted on order, but this handler alone does not establish commission eligibility. |
| `getMyCustomerOrders` | Authenticated customer role only; otherwise empty list. | Reads only orders whose `customer_user_id` equals authenticated actor ID. | Read-only SQL; returns product/merchant display names, quantity, price/total/currency/precision/status/time; capped at 100. | Query repeats ownership in SQL. No customer phone/address/email returned in this read model. |
| `getMyCustomerOrderTimeline` | Authenticated customer role only; otherwise empty list. | Reads one order's customer-visible lifecycle timeline. | Read-only SQL scopes by customer user ID + order ID and restricts event types to created/accepted/fulfilled/cancelled; capped at 20. | Internal guard, commission, referral and free-text notes are excluded. This is the appropriate projection boundary; preserve it in future API adapters. |

### 19.1 Cross-cutting G-03 findings from this pass

1. Session resolution is cookie-based: `currentUser` joins `sessions` to `users` and requires an unexpired session. The browser cookie is HttpOnly, Secure and SameSite=Lax. This is a source-level observation, not a complete session-security audit.
2. Registration accepts caller-selected commercial roles and optional referral code. Merchant/supplier verification and referral reward role eligibility must be traced in the owning onboarding and commission paths before declaring this safe or unsafe.
3. Customer order contact details are written by public order placement. This pass did not inspect the merchant order/dashboard projections or the complete contact-data purpose/retention policy; keep that G-03 item open.
4. Public read models are intentionally narrow and read-only. The route-option query explicitly treats route IDs as untrusted selectors and revalidates them before order creation.
5. Restock authority is event-ledger based and owner-scoped; the trigger, not the request handler, applies the stock increment. This is distinct from initial listing stock and cancellation stock restoration.

### 19.2 Disposition

**Source-inspected:** 13 of 38 baseline exports in declaration order. **Not yet closed:** merchant order/dashboard reads, merchant/customer contact-data purposes and retention, merchant/supplier onboarding verification, owner and AI task operations, all financial/TAHAWY/referral writers, notification access, and the remaining baseline exports/helpers/DTOs/migrations. No tests were run in this trace; no endpoint authorization test, D1 replay, CI or runtime acceptance is claimed.

## 20. Baseline G-03 actor/resource trace — AI read bridge and supplier prepare proposal

**Baseline ref:** `docs/core-architecture-boundary-map-20261114`, `src/lib/api/commerce.functions.ts` lines 524–1064, plus the capability registry, task authorization, session task factory and merchant order read model.

| Export | Actor / authorization | Resource and purpose | Write/read behavior | Residual G-03 evidence |
|---|---|---|---|---|
| `readAiCommerceResource` | Authenticated human session only. Strict validator accepts a registered read capability, UUID request ID and order ID only for timeline capabilities. Customer/merchant timeline paths pre-check the order against the corresponding authenticated ownership column. Task factory derives principal, tenant, mode, resource and capability from server session + static registry; `authorizeAiTask` repeats human identity, tenant, time-window, role, resource-owner and capability checks. | Public catalog, public merchant directory, public platform stats, own customer orders/timeline, own merchant orders/timeline or own merchant inventory. | Read adapter only. Persists AI task run/state/result evidence; it does not mutate commerce resources. Output is projected through typed AI read projections. Exact idempotency conflict handling replays only stored immutable results; it does not dispatch the read adapter again. Failure path attempts to reject unfinished task when no result is persisted. | The static registry marks all capabilities `executionEnabled:false`; only read capabilities pass validator. Confirm endpoint-level tests for every role/capability/resource mismatch and recovery state. Audit whether public-stat and public-directory projections remain data-minimized as fields evolve. |
| `prepareAiSupplierWorkspace` | Authenticated human session; requires supplier role. Factory binds supplier workspace resource and tenant to actor ID. Authorization requires prepare-only effect and same-tenant ownership. | Profile-only supplier workspace proposal; account ID/name/email/role, readiness marker, one allowed action (review account profile), explicit blocked commercial actions and blockers. | Persists task run, state transitions and a `needs_input` task result. No supplier offer, inventory, order, price or commercial-term mutation. Response explicitly says `persisted:false` for supplier workspace/domain state and `requiresHumanApproval:true`. Exact request replay returns stored proposal without re-running adapter. | The proposal contains the authenticated supplier's own email. Ensure UI renders it only to the same supplier and does not treat it as an approved supplier profile. Supplier verification/onboarding evidence and approval remain unimplemented blockers. Task/audit persistence is still a database write even though the supplier workspace proposal is not persisted as a domain object. |

### 20.1 Supporting policy and ownership evidence

- `src/lib/ai/capability-registry.ts`: initial capability set is read/prepare-only; every entry has `executionEnabled:false`. Public catalog, merchant directory and platform stats are low-risk public reads. Customer and merchant order capabilities are role-specific same-tenant reads. Supplier workspace is material-risk prepare-only and supplier-role-only.
- `src/lib/ai/task-authorization.ts`: requires authenticated human principal matching actor ID and tenant; agent principals are denied pending separately verified delegation identity. It enforces short task windows (maximum 15 minutes), role/capability/resource checks and resource-owner resolution.
- `src/lib/ai/server-task-factory.ts`: derives task envelope from trusted session role and registered capability; browser input does not supply a resource scope or mode.
- `src/lib/commerce/merchant-order-queries.ts`: merchant order projection is SQL-scoped by `orders.merchant_id`; it intentionally excludes customer name, phone and delivery address. This is a critical privacy boundary and should remain in place for both direct and AI-mediated merchant reads.
- `src/lib/commerce/customer-order-queries.ts`: customer orders and timelines are independently scoped by `customer_user_id`; timeline selects only customer-visible lifecycle event types and excludes internal notes/guard/commission events.

### 20.2 Source-level caveats

1. The read bridge writes task-run, state-event and task-result records. “Read-only” describes commerce-domain effects, not absence of all database writes.
2. The public capability scope is public, but each task envelope still carries the authenticated actor as tenant/principal for audit and idempotency isolation.
3. The supplier workspace result is a preparation proposal, not a supplier onboarding approval or commercial capability. Do not convert its `needs_input` result into an active supplier status.
4. No code in these two handlers consumes service-principal credentials or grants; agent-principal requests remain rejected by the human-session authorization boundary.

### 20.3 Disposition

**Source-inspected:** 15 of 38 baseline exports in declaration order. Sections 19–20 cover 15 exports and selected helpers, not all supporting modules or migration invariants. Remaining baseline exports start with merchant dashboard and order-status commands, followed by owner/financial/TAHAWY/stockout/notification/AI task operations. No tests, build, migration replay, D1 concurrency or runtime acceptance are claimed.

## 21. Baseline G-03 actor/resource trace — merchant dashboard, order lifecycle, FX reporting, identity review and public messages

**Baseline ref:** `docs/core-architecture-boundary-map-20261114`, `src/lib/api/commerce.functions.ts` lines 1065–1610 and supporting merchant dashboard / FX writer modules.

| Export | Actor / authorization | Resource and purpose | Write/read behavior | Residual G-03 evidence |
|---|---|---|---|---|
| `getMerchantDashboard` | Authenticated merchant only; returns empty dashboard for other actors. All read-model queries receive authenticated merchant ID. | Own products, own orders, merchant stats and sales totals by currency. | Read-only. Product query filters `owner_id`; order query filters `orders.merchant_id`; stats and sales group by the same merchant ID. | **Data-minimization concern:** dashboard order query uses `SELECT orders.*` and therefore returns customer name, phone, delivery address and every current/future order column to the owning merchant. Merchant ownership is enforced, but the DTO is broader than the separate `listMerchantOrders` projection, which deliberately excludes contact details. Confirm the minimum fields needed by the merchant UI and replace wildcard projection only through a separately reviewed implementation change. |
| `updateOrderStatus` | Authenticated merchant only; every order read/write is scoped by `order_id + merchant_id`. State machine is enforced server-side. | Accept, fulfill or cancel one merchant-owned order; fulfillment coordinates allocation, four component accruals, Association/referral reserves and route evidence; cancellation restores stock and appends audit event. | Accept/cancel use atomic D1 batches with guards. Fulfillment creates allocation while accepted, then transitions order and writes financial/route evidence in a batch with readback/recovery. A committed referral reserve is reclassified into held reward/surplus destinations; no payout is performed. | Already traced in §§3.2 and 7. Preserve those invariants. Contact data is not returned by this mutation response, but fulfillment reads order data under merchant ownership. Full helper/statement/trigger/compensation/test mapping remains open. |
| `createOrderReportingConversion` | Authenticated merchant; source order must be fulfilled and owned by actor (`orders.id + merchant_id`). Client supplies only order ID and rate snapshot ID. | Creates immutable reporting-only FX conversion for the owned order. Amount/currency/precision are re-derived from order snapshot; rate pair and target precision are validated against stored rate snapshot and currency precision helper. | Delegates to `persistCurrencyConversion`, which permits only reporting/comparison, rechecks fulfilled order amount/currency/precision, validates snapshot pair and integer bounds, inserts immutable conversion, then reads back exact row; unique conflict is reused only for exact payload match. Settlement purpose is explicitly rejected. | The API uses `purpose:'reporting'`. The helper's order recheck is by order ID/status and relies on the caller's merchant ownership check; keep helper documented as requiring an already-authorized reference. FX source provenance/licensing and rate-snapshot creation authority are separate G-06 gates. |
| `reviewCanonicalProductIdentity` | Authenticated session plus exact match to protected `SWENETR_ADMIN_USER_ID`; no separate role predicate is present. Fails closed if binding absent. | Changes canonical identity status to verified/held/rejected with reviewer note and actor evidence. | Conditional status update + append-only identity event + sentinel guard in one D1 batch. Event binds actor, prior/new status and note. | Admin binding provisioning/rotation/revocation and the authority to configure it remain open. Exact ID match is not an independent credential/delegation system. Confirm whether owner/admin role must also be checked or whether protected binding is the complete policy. |
| `submitPublicMessage` | Public POST; no authenticated actor required. Requires edge IP and limits to five messages per 15-minute window per IP key. | Stores contact/suggestion kind, optional name/email, subject and message. | Single insert into `public_messages`; returns short reference token. | Publicly submitted personal data and free text require spam controls, staff/agent read authorization, retention/deletion policy and purpose limitation. This trace did not inspect who can read/process the inbox or whether content is exposed to AI. |

### 21.1 Supporting read and writer boundaries

- `getMerchantDashboardReadModel` is merchant-scoped in each query, but its orders projection is broader than the separate merchant-order query. Scope authorization and field minimization are distinct controls; satisfying the first does not satisfy the second.
- `listMerchantOrders` selects a limited order summary and intentionally omits customer contact/delivery fields. `listMerchantOrderTimeline` returns only lifecycle event type/time and excludes internal notes.
- `persistCurrencyConversion` is a reporting/comparison writer, not a settlement writer. It independently checks the source fulfilled order amount/currency/precision and the immutable rate snapshot; its documented caller contract still requires prior authorization of the business reference.
- Canonical identity review is a privileged reviewer action, not an automatic consequence of listing creation. The identity status event is append-only and paired with the status update.
- Public message submission is a data-ingestion endpoint, not an authorization path for reading or processing the inbox.

### 21.2 Disposition

**Source-inspected:** 20 of 38 baseline exports in declaration order. The first 20 exports include the five core command paths and selected delegated writers already detailed above. Remaining baseline exports include public statistics, owner Budget Surplus and project-share operations, TAHAWY aggregation, stockout referral management, notifications, reserve settlement, AI task approvals/results/audit and recent-task reads. Customer contact-data purpose/retention, dashboard wildcard minimization, public-message inbox access, owner/admin binding lifecycle and complete financial helper/trigger mapping remain open. No tests or runtime acceptance are claimed.

## 22. Baseline G-03 actor/resource trace — public stats, owner Budget Surplus and TAHAWY aggregation

**Baseline ref:** `docs/core-architecture-boundary-map-20261114`, `src/lib/api/commerce.functions.ts` lines 1611–2034.

| Export | Actor / authorization | Resource and purpose | Write/read behavior | Residual G-03 evidence |
|---|---|---|---|---|
| `getPublicStats` | Public GET. | Aggregate registrations, active products, total orders and fulfilled orders. | Read-only aggregate query; no user/order/product-level records are returned. | Confirm counter publication is an approved product policy; aggregation itself excludes PII. |
| `getOwnerBudgetSurplusLedger` | Authenticated session + exact match against protected `SWENETR_OWNER_USER_ID`; fails closed when unset. | Owner-only live-currency Budget Surplus entries/totals, exact-string TAHAWY entries/counts, project-share exception setting and latest audit events. | Read-only; bounded recent entries (500), totals grouped by currency/bucket/precision; TAHAWY decimal values are returned as strings, not SQLite numeric sums. | Exact owner binding lifecycle/provisioning/rotation/revocation remains open. This read model includes idempotency keys and reasons; confirm owner UI is the only consumer and protect operational exports. |
| `updateOwnerProjectShareException` | Authenticated session + exact owner binding; requires explicit confirmation phrase, reason length ≥10, UUID idempotency key and rate limit. | Toggles project-share exception policy metadata. | Replays exact prior audit decision; versioned setting update and append-only audit event are batched with a sentinel; reads back final enabled/version. Does not move funds. | Verify owner binding lifecycle and policy semantics. A no-op request returns without a new audit event; confirm that is the intended audit policy. This endpoint changes policy metadata, not ledger balances. |
| `getMyTahawyAggregationLedgerStatus` | Any authenticated human account; rows are filtered by `account_user_id=actor.id`. | Reads own TAHAWY aggregation book. | Read-only; if any historical entries exist, fails closed because migration 0072 does not carry a trusted currency-definition release ID. Empty book returns planning-only values and hard-coded disabled issuance/settlement/trading flags. | No role check is present. Confirm whether every account role may view its own aggregation ledger; no monetary balance is returned for non-empty legacy books. |
| `recordMyTahawyAggregationChoice` | Any authenticated human account; source entitlement must identify actor as beneficiary and be held against a fulfilled order. | Records an append-only claim for own Association or referral-tree TAHAWY entitlement. | Rejects `direct_live_currency` before writing; only `swenetr_threshold` can be recorded. Derives amount/currency/precision from persisted source; requires paired Association live reward to remain held; checks exact replay and source claim; issuance/settlement remain disabled. | **Defense-in-depth gap:** this handler checks beneficiary ownership but does not check actor role. The settlement attribution helper does independently load registration ancestry only for seller/route merchants, queries users for each referrer, and rejects any ancestry containing a non-merchant role; customer ancestry is explicitly excluded. Thus the current referral reward creation path is merchant-only by source evidence, but the claim endpoint should still add/verify a merchant-role gate and negative tests. Association source rows are merchant-keyed. Do not enable direct-live conversion here. |

### 22.1 Financial and authority boundaries

- Budget Surplus owner reads and project-share policy changes use the same configured owner ID helper. This is a narrow owner check, not service-principal authentication or a full owner credential lifecycle.
- The project-share endpoint records policy metadata and audit evidence only. It does not post ledger entries, release reserves or move money.
- TAHAWY aggregation claims reference already-existing held entitlements; they do not mint TAHAWY, issue SWENETR units, convert currency or settle a live wallet.
- Non-empty legacy aggregation books deliberately fail closed until currency-definition provenance can be verified. The provisional threshold arithmetic is marked planning-only and cannot unlock a user choice.

### 22.2 Disposition

**Source-inspected:** 25 of 38 baseline exports in declaration order. The baseline tranche now covers exports 1–25. Open items include the role gate for TAHAWY claims, owner binding lifecycle, the remaining 13 baseline exports (stockout referrals, notifications, reserve settlement, AI task approvals/results/audit/recent-task reads), plus complete helper/DTO/migration/test evidence. No tests or runtime acceptance are claimed.

## 23. Baseline G-03 actor/resource trace — stockout routing, notifications and reserve settlement

**Baseline ref:** `docs/core-architecture-boundary-map-20261114`, `src/lib/api/commerce.functions.ts` lines 2035–2542 and `src/lib/commerce/referral-settlement-writer.ts`.

| Export | Actor / authorization | Resource and purpose | Write/read behavior | Residual G-03 evidence |
|---|---|---|---|---|
| `createStockoutReferral` | Authenticated merchant; source listing must belong to actor, be active/non-deleted, stock zero, canonical identity verified, and have ≥3 fulfilled sales. Receiver must be a different merchant with active matching verified product, positive stock and ≥3 fulfilled sales. | Appends one route hop in an immutable chain; supports only next hop from exact previous receiver; max three hops. | New chain (if first), hop, legacy route, legacy↔normalized link, two actor-targeted notifications, route status and commit guard are one D1 batch. Exact idempotency readback checks origin, receiver, chain sequence, status, two notifications and final listing hide on third hop. | Existing route records and database triggers must be tested against current max-three policy and same-product chain constraints. Endpoint trusts session merchant ID, not caller actor ID. No route mutation should be exposed to UI/AI outside this command. |
| `listStockoutReferralCandidates` | Merchant role required; otherwise empty candidates. Source listing query is scoped by product ID + actor owner. | Lists only eligible receiving merchant products matching verified canonical identity, sales threshold, stock, no repeated merchant in route and valid chain continuation. | Read-only; validates origin and optional chain before candidate query; capped at 100. | Public/UI result is a candidate projection only; `createStockoutReferral` independently revalidates every condition. |
| `listMyStockoutReferrals` | Merchant role required; otherwise empty routes. | Reads routes where actor is origin merchant, receiving merchant or root merchant of linked chain. | Read-only SQL repeats actor ID in all three relationship predicates; capped at 100. Returns merchant/product display names, route state and chain direction. | Verify whether root chain owner visibility is consistent with the approved participant disclosure policy; no contact details are selected. |
| `listMyNotifications` | Any authenticated account; unauthenticated result is empty. | Reads caller's notifications only. | Read-only query filters `user_id=actor.id`; returns notification kind, route ID, title/message, created/read timestamps; capped at 100. | Notification message content is stored text; keep route and personal data exposure limited to recipient. |
| `markMyNotificationRead` | Any authenticated account; update is scoped by notification ID + `user_id=actor.id`. | Marks own notification read. | Single idempotent update using `COALESCE(read_at, now)`; reports no-op as not found/not owned. | No role elevation or cross-user mutation observed. |
| `settleMyFulfilledReferralReserve` | Authenticated merchant role; accepts only allocation ID. Helper independently requires merchant role and verifies allocation's order is fulfilled and `orders.merchant_id=actor.id`. | Converts one verified held referral reserve into immutable held referral-tree rewards, transaction-referral rewards, route-role/entitlement evidence, Budget Surplus remainder entries and reserve reclassification evidence. | Derives all amounts/beneficiaries/route/currency from verified persisted attribution; stable allocation-derived IDs/key; atomic batch; exact full-ledger readback checks rows, reserve balance, totals and audit. | This is accounting reclassification, not payout or external money movement. Concurrency/three-entitlement-cap and source eligibility need D1 integration evidence. Keep settlement endpoint merchant-scoped and never accept caller-supplied amounts or beneficiaries. |

### 23.1 Supporting route, notification and settlement invariants

- Route creation requires prior sales thresholds on both source and receiving merchants, verified canonical identity, exact chain continuation, no alternate root chain and max-three hop/attempt constraints. Database triggers provide independent guards beyond handler checks.
- Route notifications are part of the route-creation batch. The status transition is not considered complete unless both origin and receiver notifications exist; the third hop also requires the origin listing to be paused/hidden.
- Public route options and candidate lists are read models, not authority. The create command re-reads source/receiver/chain state and the order-placement path revalidates a submitted route before inventory reservation.
- Notification read/write operations are recipient-scoped by authenticated user ID.
- Referral reserve settlement helper independently checks merchant role and merchant ownership of the fulfilled order. It uses persisted attribution snapshots, ancestry, route participant evidence and exact source amount/currency; it never trusts client financial values.
- The settlement writer verifies the full expected destination/reclassification set, horizontal entitlement evidence, route participant evidence, immutable audit and reserve balance before reporting committed. A committed settlement means held accounting destinations only; payout remains separate.

### 23.2 Disposition

**Source-inspected:** 31 of 38 baseline exports in declaration order. Remaining seven exports are the AI human-approval and task-history/audit operations: `approveAiTask`, `listMyAiTaskRuns`, `listMyAiTaskStateEvents`, `getMyAiTaskResult`, `listPendingAiTaskApprovals`, `getAiTaskAudit` and `listRecentAiTasks`. Role-level TAHAWY entitlement eligibility, owner/admin binding lifecycle, public-message inbox authorization/retention, dashboard wildcard minimization, and the full DTO/migration/test crosswalk remain open. No tests or D1 runtime acceptance are claimed.

## 24. Baseline G-03 actor/resource trace — AI approval and task-owner history

**Baseline ref:** `docs/core-architecture-boundary-map-20261114`, `src/lib/api/commerce.functions.ts` lines 2543–2910, plus approval, state-event, manifest and result contracts.

| Export | Actor / authorization | Resource and purpose | Write/read behavior | Residual G-03 evidence |
|---|---|---|---|---|
| `approveAiTask` | Authenticated session must exactly match protected `SWENETR_ADMIN_USER_ID`; requester cannot approve own task. Client-supplied approval scope is checked against persisted task envelope and manifest. | Records one human approval for a single-resource task/action manifest. | Loads persisted task envelope; requires exact approval ref, policy version and resource; verifies manifest tenant/requester/resource/policy; bounds approval expiry within task expiry; delegates to `recordTaskHumanApproval`, which requires task state `awaiting_approval`, revalidates manifest digest and task-bound approval, then inserts immutable approval record. | Current capability registry is read/prepare-only with every capability `executionEnabled:false`; action manifest validation returns proposal-only and requires an execute capability. Therefore this approval endpoint is not evidence that any action can currently dispatch. Admin binding lifecycle remains open. |
| `listMyAiTaskRuns` | Any authenticated human; query is scoped by `principal_kind='human'`, `principal_id=actor.id` and `tenant_id=actor.id`. | Lists caller's own recent AI task status/intent/mode/result status. | Read-only, capped at 25; returns a minimized summary, not envelope or result payload. | Scope is repeated in SQL. Confirm UI does not infer dispatchability from task state alone. |
| `listMyAiTaskStateEvents` | Any authenticated human; helper receives actor ID as both principal and tenant. | Reads transition history for one task owned by actor. | Read-only helper joins task to event ledger, repeats tenant/principal ownership, caps at 50 and omits actor IDs from returned projection. | Event ledger remains authoritative; helper output is intentionally a bounded, non-sensitive summary. |
| `getMyAiTaskResult` | Any authenticated human; query scopes task ID + tenant + human principal. | Reads only the result for a completed/failed/rejected task owned by actor. | Validates persisted envelope, principal/tenant/task IDs, strict result schema and capability-shaped output; projects only allowed fields. Failed/rejected states cannot expose data output. | Keep output schemas synchronized with read projections; validation proves schema/scope, not truth of external evidence. |
| `listPendingAiTaskApprovals` | Authenticated session must match protected admin binding. | Lists pending execute-mode tasks with manifests awaiting human approval. | Read-only; validates task envelope and manifest digest/command/capability binding, then returns approval eligibility plus proposed payload/resource/expiry. | With current registry, no execute capability is enabled, so queue entries should remain non-eligible. Proposed payload may contain sensitive data; keep this admin-only projection and minimize fields before UI display. |
| `getAiTaskAudit` | Authenticated session must match protected admin binding. | Reads one task's complete audit trail: envelope, events, approval, manifest payload/digest, consumption, execution plan and result. | Read-only; queries each ledger by task ID after admin check; manifest and plan are returned with `dispatchable:false`. | This is a high-sensitivity cross-tenant view, including requester/resource/payload/result data. Protect the admin binding, log access, restrict export, and review retention. No task-tenant restriction is intended for the configured global auditor. |
| `listRecentAiTasks` | Authenticated session must match protected admin binding. | Global recent task index across tenants. | Read-only; capped at 100; returns task/tenant/principal/mode/state, approval status, plan existence and result status after validating task envelopes. | High-sensitivity global metadata; keep admin-only and ensure UI never treats a plan/result as dispatch permission. |

### 24.1 Supporting AI governance contracts

- `recordTaskHumanApproval` requires an authenticated approver ID supplied by the server, task state `awaiting_approval`, exact persisted task envelope, valid manifest digest, matching approval scope and task-bound approval window. Approval insertion is immutable and unique.
- `validateAiActionManifest` canonicalizes the payload, verifies digest, binds task/tenant/requester/policy/resource/capability, checks command schema and risk/resource binding, and returns `dispatchable:false` even on accepted proposals.
- `evaluateTaskBoundHumanApproval` is pure preflight only; it does not consume or persist approval and is not replay protection by itself.
- `listOwnedAiTaskStateEvents` repeats human principal/tenant ownership in SQL and removes actor identifiers from the user-facing projection.
- `projectOwnedAiTaskResultReadback` only exposes completed read or needs-input prepare results in succeeded state; failed/rejected outputs are suppressed.
- `validateAiTaskResult` enforces strict capability-shaped output contracts and `sideEffectsPerformed:false`; it does not prove the underlying evidence is true.
- The current authorization path explicitly rejects agent principals until a separate verified delegation identity exists. The PR #78 delegation schema alone does not change this baseline behavior.

### 24.2 Disposition — baseline export inventory

**All 38 of 38 baseline server exports have now been source-inspected at least once** across sections 19–24, and the six additional PR #78 correction exports are inventoried in section 18. This closes the baseline **export inventory/source-trace count only**. It does not close G-03: helper-level call chains, owner/admin binding lifecycle, customer contact data purposes/retention, public-message inbox authorization, merchant dashboard wildcard minimization, TAHAWY role eligibility, DTO projection synchronization, full migration/trigger mapping and endpoint-level positive/negative tests remain open.

No tests were run as part of this source trace. No build, typecheck, migration replay, hosted D1 concurrency test, exact-HEAD CI success or runtime acceptance is claimed. Do not mark G-03 complete solely because all 38 export declarations have been visited.


## 25. Cross-cutting helper closure — referral-role provenance and privileged bindings

This pass inspected `src/lib/bindings.server.ts`, `referral-ancestry-loader.ts`, `referral-ancestry-resolver.ts` and `referral-settlement-attribution.ts` against the G-03 findings above.

### 25.1 Referral-tree role enforcement

- Registration ancestry is stored as a verified edge by `registerAccount` when a valid registration code is supplied. The registration handler does not gate the edge by role.
- The settlement attribution resolver does **not** load customer ancestry. It resolves only merchant subject accounts: the seller merchant and merchants in verified transaction-route participants.
- For each resolved merchant ancestry, `resolveMerchantAncestries` queries the role of every upstream referrer and fails closed unless every referrer is a `merchant`.
- The tree distribution function receives only this verified root-to-leaf merchant list; it does not independently resolve identities or write rewards.
- Therefore the current settlement creation path is merchant-only by source-level call chain, despite the absence of a role predicate at registration-edge creation. The claim endpoint `recordMyTahawyAggregationChoice` should still enforce merchant role explicitly as defense in depth and have a customer-denial test; do not describe the present source as proving a customer reward can be created.

### 25.2 Privileged binding contract

`src/lib/bindings.server.ts` declares `SWENETR_ADMIN_USER_ID` and `SWENETR_OWNER_USER_ID` as server-only Worker environment bindings. The API handlers compare the authenticated session actor ID to these configured values; they do not accept privileged IDs from browser input. The source declaration does not establish who provisioned the Worker secret, how it is rotated, whether changes are dual-approved, how revocation is audited, or whether admin and owner identities are intentionally separate. Keep owner/admin lifecycle as an operational security gate, not a missing code declaration.

### 25.3 Public-message inbox boundary

In the baseline 38-export API module, `submitPublicMessage` is the observed public-message writer. It is IP-rate-limited and stores bounded contact/suggestion fields. No public-message read export exists among the 38 server functions. This is not proof that no other server route or external operator path can read the table; search the complete route/worker/connector surface and define the authorized inbox processor, purpose, retention and deletion controls before making the inbox an AI-readable resource.

### 25.4 Merchant dashboard data minimization

The direct merchant dashboard is merchant-owner-scoped, but the query uses `SELECT orders.*`, exposing all order columns to that merchant. The separate merchant order read model is narrower and omits customer contact data. This is a projection-minimization issue, not an observed cross-merchant IDOR. Before changing the query, map exact UI field consumers and preserve only fields needed for merchant order fulfilment and support.

### 25.5 Disposition

The 38 baseline exports and six PR #78 correction exports have source-level inventories. G-03 remains open for the helper/route/worker/connector sweep, privileged binding operations, contact-data purpose/retention, dashboard DTO minimization, explicit role-defense tests, migration/trigger crosswalk and exact runtime evidence. No source handler or migration was changed in this review.

## 25. G-03 helper-level trace — referral settlement eligibility, merchant-only ancestry and held reserve writer

**Baseline ref:** `docs/core-architecture-boundary-map-20261114`, `referral-settlement-attribution.ts`, `referral-ancestry-loader.ts`, `referral-distribution.ts`, `transaction-referral-target.ts`, `referral-settlement-writer.ts`, and `tests/referral-settlement-writer-sqlite.test.ts`.

### 25.1 Attribution and beneficiary authority

1. `loadVerifiedReferralSettlementAttribution` accepts only an allocation ID. It independently resolves one fulfilled order/allocation and one reserved referral reserve with the expected v2 split and exact amount conservation. Caller-supplied beneficiary IDs, amounts and currency are not accepted.
2. Customer ancestry is deliberately not loaded. Vertical ancestry is loaded only for merchant subjects (seller and route participants); every resolved ancestor ID is looked up in `users` and must have role `merchant`. Invalid, duplicate, unverified, cyclic, over-depth or unreadable ancestry fails closed.
3. The vertical distributor receives the verified root-to-leaf merchant path and uses geometric weights 1, 2, 4 … with largest-remainder conservation. No horizontal customer referral path exists in this resolver.
4. Horizontal participants are derived only from immutable fulfilled stockout route snapshots. The chain must be contiguous, complete, canonical-product/year consistent and bounded to three hops. Each source merchant must have at least three actual fulfilled sales, and a durable entitlement count below three in the same restock epoch. The terminal/executing merchant remains evidence but is excluded from the beneficiary set unless it was a source on an earlier hop.
5. `settleHeldReferralReserve` independently requires a server-authenticated merchant actor and verifies that the allocation's fulfilled order belongs to that actor. It creates held reward rows, path/route-role evidence, horizontal entitlement counters, Budget Surplus remainder, reserve reclassification and immutable audit evidence in one D1 batch. It accepts no client amount, beneficiary, currency or payout status.
6. Exact readback verifies every destination set, route evidence, audit, reserve consumed/pending/gross balances and total conservation. A confirmed pre-commit rollback permits one attribution rebuild; an ambiguous commit never rebuilds blindly. Same-allocation replay is stable and exact.

### 25.2 Test source evidence (not execution evidence)

`tests/referral-settlement-writer-sqlite.test.ts` includes cases for:
- held no-attribution reserve to Budget Surplus and exact same-key replay;
- pre-commit failure/retry, lost acknowledgement after commit, concurrent same-allocation attempts;
- rollback on audit/reward insert failure;
- non-merchant and non-owning actor rejection;
- merchant ancestry reward allocation while customer ancestry is ignored;
- held-only status, payout-disabled triggers, reversal compensation boundary and conservation.

The test creates an in-memory Bun SQLite database and replays every migration file in numeric order before fixtures. This is strong test-source coverage for the helper path, but the file was **not executed in this work session**; do not report the assertions as passing. The fixture proves one merchant ancestor and explicit customer exclusion, not every possible mixed/deep/invalid chain or all concurrent cross-allocation entitlement races.

### 25.3 Remaining authority questions

- `SWENETR_OWNER_USER_ID` and `SWENETR_ADMIN_USER_ID` are protected Worker bindings and fail closed when absent. The repository source inspected here does not establish their provisioning, rotation, break-glass, revocation, MFA/step-up or approval lifecycle. Exact account-ID binding is a gate, not a complete owner/admin identity program.
- `public_messages` is written by the public form. Repository search at this baseline found no corresponding inbox SELECT/read endpoint; the master plan records that admin inbox/review, retention and deletion are not implemented. Treat messages as unreviewed intake; do not expose them to AI or staff tooling until a dedicated least-privilege read workflow and retention policy exist.
- `getMerchantDashboardReadModel` still has a broad `orders.*` projection, while the dedicated merchant-order read model omits customer contact/address. This remains a field-minimization issue even though merchant ownership is scoped.
- The TAHAWY aggregation-choice endpoint's lack of an independent actor-role check is a defense-in-depth gap to close at claim time. Settlement attribution prevents customer referral-tree ancestry from becoming a reward, but this does not replace explicit merchant-role checks for Association and referral claim APIs.

### 25.4 Disposition

Helper trace now covers the referral reserve's source, merchant-only ancestry, route evidence, deterministic allocation, held ledger writer and exact readback contract. It does not close all G-03 helper paths or G-07/G-08 financial migration/trigger evidence. Tests are present but unexecuted. No live D1, concurrency, migration replay, build or CI acceptance is claimed.

## 26. G-03 owner/admin binding helper — exact identity comparison boundary

**Baseline ref:** `src/lib/commerce/budget-surplus-access.ts`, `src/lib/bindings.server.ts`, and the owner/admin server handlers.

- `canReadBudgetSurplus(actorUserId, configuredOwnerUserId)` fails closed unless both values are non-empty strings after trimming, then compares exact IDs. It contains no role fallback, client-controlled permission, wildcard or default owner.
- `bindings.server.ts` declares `SWENETR_OWNER_USER_ID` and `SWENETR_ADMIN_USER_ID` as Worker environment bindings, with comments requiring protected server configuration. The owner Budget Surplus GET and project-share mutation call the helper; AI approval, pending approval and global AI audit endpoints compare the authenticated session ID with the protected admin binding.
- The handler-level identity source is the authenticated session resolved from the server cookie, not a caller-supplied user ID. Unset binding denies access.

**Boundary:** exact session-ID equality is a minimal fail-closed allowlist. The inspected source does not define how the secret is initially provisioned, who may change it, how changes are reviewed, how compromise/revocation is handled, whether step-up/MFA is required, or how emergency access is audited. These are operational identity lifecycle controls and remain open; do not describe the current helper as a full owner/admin security program.

## 27. G-04 product and inventory authority — initial source trace

**Baseline ref:** `commerce.functions.ts` product commands and `catalog-queries.ts`, `merchant-inventory-queries.ts`, `canonical-product-identity.ts`, `restock-event-sql.ts`, `merchant-listed-price.ts`.

| Operation | Authority and source of truth | Evidence and residual gap |
|---|---|---|
| Public catalog | Read-only projection from active, non-deleted products; fields are explicit, capped at 60. | No seller account/contact identifiers. Exact stock and listed price are public; confirm that is intentional product policy. |
| Merchant inventory | Read-only query requires non-empty merchant ID and repeats `owner_id=?`; explicit minimal projection, capped at 50. | Excludes orders, customer data, verification internals and dashboard aggregates. Preserve this narrower read model for AI and UI consumers. |
| Product creation | Authenticated merchant role; owner ID comes from session. Price is converted to EGP minor units using currency precision helper; initial stock is bounded to 1,000,000. | Canonical identity is created/reused only when both brand and model are present, initially `unverified`; listing insert is a separate statement after identity work. A failed listing insert can leave an unreferenced identity; no transaction/readback guard is visible in this handler. No automatic identity verification. |
| Canonical identity key | Deterministic NFKC/trim/whitespace/case normalization for specification text; barcode preserves leading zeros and punctuation, normalizing only Unicode and outer whitespace. Missing/different specs intentionally do not match. | Conservative exact-key design reduces false-positive product matches. Verification status is a separate privileged lifecycle; no fuzzy similarity path is used here. |
| Restock | Authenticated merchant role; event insert scopes exact product ID + owner ID, active/non-deleted status and stock cap. Event key binds product, merchant and quantity; replay returns the persisted event. | The event SQL records previous/add/resulting stock, event kind and merchant+canonical-product restock epoch. A database trigger applies stock increment; the handler reads back the exact event. Trigger definition and full migration order still need explicit review. |
| Soft delete | Authenticated merchant; conditional update scoped by product ID + owner ID; sets paused and deleted timestamp. | No physical delete. Existing order snapshots and canonical identity remain. Restore/retention lifecycle remains to be traced. |
| Order placement / stock reservation | Public POST, optional authenticated customer binding; derives seller, price, currency precision, canonical identity and stock from product row; verifies product active/non-deleted/owned by merchant. | One D1 batch conditionally decrements stock, inserts order and created event, and optionally stores route intent/snapshot. Sentinel guards force rollback if expected order/event/route evidence is incomplete. Stable idempotency key and exact readback prevent duplicate stock reservation. Payment is not active in this request-only flow. |

### 27.1 Ownership boundary and G-04/G-05 handoff

- Product listing and inventory read models are separate; public listing is not a command authority.
- The merchant API is the only explicit restock-event insertion path observed in this source trace. Cancellation stock restoration is a distinct order lifecycle path and must not be treated as a restock epoch.
- Product stock is still physically stored on `products.stock`; Inventory is a logical domain authority, not a separate physical aggregate/table in this baseline.
- Order placement is the first cross-domain write: product stock reservation, order creation, lifecycle event and optional route snapshot must commit/reconcile together.
- The order placement validator currently permits anonymous and non-customer sessions; only a customer-role session is linked as `customer_user_id`. Guest order retrieval/support and non-customer session behavior remain policy questions.
- Product identity create/reuse and product listing insert are separate operations. Decide whether orphan canonical identities are acceptable lifecycle records or whether a later transaction/outbox/cleanup contract is required.

### 27.2 Disposition

**G-04 initial source trace:** public catalog, merchant inventory, create/restock/soft-delete and canonical identity source inspected. **Not closed:** trigger/migration crosswalk, product identity review lifecycle, failed-create orphan handling, restore/retention, price/currency snapshot update policy, and inventory-vs-product physical ownership decision.

**G-05 initial source trace:** order placement and reservation path source-inspected. **Not closed:** full status transition helper/trigger map, cancellation/fulfillment cross-domain evidence, contact-data access purpose/retention, and migration/replay/concurrency tests. No tests or runtime acceptance are claimed.

## 28. G-05 order lifecycle transitions — accept, cancel, fulfill and held settlement (2026-11-20)

**Source ref:** PR #78 head `1a2e537499435313fd7619257d9b9c687771878e`; `src/lib/api/commerce.functions.ts`, `fulfillment-batch-recovery.ts`, `order-placement-idempotency.ts`, and `referral-settlement-writer.ts`. This is a source trace, not runtime acceptance.

### 28.1 State transition authority

| Transition | Preconditions and writer | Durable evidence / recovery | Residual risk |
|---|---|---|---|
| pending → accepted | Authenticated merchant session; order must belong to that merchant and still be `pending`. Conditional status update is followed by one `accepted` event. A sentinel insert forces batch failure unless exactly one event by the same actor and the expected state exist. | D1 batch groups state and event writes. | The catch path returns a rollback-style failure without primary readback. A lost acknowledgement after commit is therefore not distinguished from a pre-commit failure. Acceptance needs the same ambiguous-commit reconciliation discipline used by cancellation and fulfillment. |
| pending/accepted → cancelled | Authenticated owning merchant; only `pending` or `accepted` can be cancelled. Referral commission status is cancelled when a referral code exists. Stock is restored from the persisted order quantity only after the order update succeeds; one cancellation event is inserted and a sentinel enforces exact state/event/actor evidence. | Prior cancellation replay requires status `cancelled`, exactly one cancellation event and exact actor ownership. `executeD1BatchWithReadback` reconciles the first-primary state after an ambiguous batch result; it does not blindly restore stock twice. | The stock mutation is a direct `products.stock` update, not a restock event. Its relationship to stock constraints/triggers and inventory audit policy still needs migration-level review. |
| accepted → fulfilled | Authenticated owning merchant; fulfillment rejects every state except `accepted`. It derives the commission basis, currency and precision from the stored order snapshot; computes the approved 2.5% commission and four component shares; inserts one allocation before the conditional status update. | The same batch creates four held component-accrual rows and route-fulfillment evidence where applicable. Sentinel/readback logic checks allocation, transition, event, route and accounting conservation. On ambiguous acknowledgement, `executeFulfillmentBatchWithRecovery` reads complete evidence on the primary and retries only held referral settlement when required. | The exact migration/trigger constraints governing legal state edges, allocation uniqueness and stock/order consistency are not yet cross-walked. No payout is performed. |

### 28.2 Fulfillment accounting and replay boundary

- The handler calculates commission from the persisted `commission_basis_minor` and stored currency precision; client input contains only order ID and requested state.
- One allocation is keyed to the order and captures gross basis, commission amount/rate version, currency, component split and TAHAWY rule snapshot. Four component accruals are expected: project, referral tree, transaction referral and Association; all are created as `held`.
- Referral and Association destinations are checked for exact minor-unit conservation against their allocation shares. Stockout route intents and immutable route snapshots require corresponding fulfillment evidence bound to the same order/allocation and terminal merchant/product.
- A repeated fulfilled request is not accepted from the order status alone. It requires one matching commission event, four matching component accruals, conserved referral and Association destinations, and complete route evidence where a route was recorded.
- Referral settlement is a separate held-ledger operation. Its writer derives attribution from the fulfilled order and reserve, requires the authenticated merchant to own the order, verifies destination/readback conservation and records rewards as held. The source does not authorize cash payout or reserve release.

### 28.3 Lifecycle disposition

**Source-inspected:** merchant ownership and state guards for acceptance/cancellation/fulfillment; cancellation stock restoration and exact-event replay; fulfillment allocation/accrual/route evidence; ambiguous-commit recovery for cancellation and fulfillment; held referral settlement boundary.

**Open:** acceptance lost-acknowledgement readback; migration/trigger crosswalk for order status, stock, allocation uniqueness and event cardinality; explicit stock-restoration audit/epoch policy; full cancellation/fulfillment failure-injection and concurrent transition tests; customer-contact purpose/retention; exact-head test/build/CI evidence.

**State:** G-05 lifecycle source trace ADVANCED, NOT CLOSED. Source tests and helper contracts are not proof of execution. No tests, build, D1 migration replay, runtime acceptance, payout, merge or deployment are claimed.

## 29. PR #78 correction ledger and AI workload identity migrations — guard/source trace (2026-11-20)

**Source ref:** PR #78 head `1a2e537499435313fd7619257d9b9c687771878e`; migrations `0209_budget_surplus_linked_correction_ledger.sql` and `0210_ai_service_principal_delegation_foundation.sql`, plus their server workflow/authentication helpers. This is source inspection only.

### 29.1 Budget Surplus correction ledger (0209)

- Four append-only tables persist requests, owner decisions, linked correction entries and sequential independent audits. A partial unique index permits only one open (`pending/approved`) correction per original source entry.
- Request insertion is bound to an existing Budget Surplus entry and its allocation/order. Database guards require exact source amount, currency and allocation, a fulfilled order, and the requester to be the owning merchant.
- Approval is limited to a pending request and a different user from the requester. The request may transition only from pending to the matching approval decision; approval evidence itself is immutable.
- A correction entry is accepted only after an approved request and exact source/allocation/bucket/amount/currency/reason match. Executor must differ from requester and approver. Correction rows cannot be updated or deleted.
- Audit sequence must increment exactly by one; auditor must differ from requester, approver and executor. Audit rows are append-only.
- `budget_surplus_effective_entries` adds a negative full-amount linked entry only when the latest audit is `verified`. A latest `exception` contributes no reversal, leaving the original amount effective. The original ledger row is never mutated.

**Important boundary:** the new effective-entry view is not, by itself, proof that every existing Budget Surplus read model or balance calculation has been switched to it. No balance-facing integration or financial activation is claimed. Evidence references are persisted as opaque strings; this migration does not establish that referenced files are authentic, immutable or independently retrievable.

### 29.2 AI workload identity and delegation foundation (0210)

- Six append-only persistence tables cover service principals, status history, credential digests, credential revocations, V2 delegation grants and grant revocations; three views expose active principals, credentials and grants.
- Credential rows store SHA-256 digests, not bearer secrets. The server verifier parses the current request's Bearer header, hashes the token, and checks validity window, latest principal status and credential revocation on every request.
- Database guards enforce immutable workload identity, sequenced status events, terminal principal revocation, active-principal credential issuance, exact parent/child task binding, child scope non-expansion, parent-chain constraints and immutable/revocable grants. Active-grant projection also checks task versions/states, expiry, ancestor revocation and principal status.
- The verifier returns a workload identity; it does not issue credentials, provision/revoke principals, create trusted delegation grants, dispatch tasks or enable a capability. Those operational and orchestration paths remain absent or disabled in the inspected PR.

### 29.3 Endpoint enablement and disposition

- The merchant correction-request endpoint is role-gated and derives amount/currency from the source entry. The owner decision endpoint uses exact configured owner binding and separates requester from approver.
- Worklist, execution and audit server endpoints deliberately return fail-closed disabled responses because the current runtime does not yet authenticate a dedicated accounting executor/auditor with a persisted delegation grant. Do not replace these identities with ordinary merchant/admin accounts.
- The pure execution/audit helpers and database schema are not evidence of an enabled runtime path. The effective view is not yet proven wired into the production balance reader.

**State:** migration guard/source trace ADVANCED; correction request/approval paths source-inspected; execution/audit RPCs DISABLED; AI service-principal authentication primitive PRESENT but issuance/provisioning/delegation/dispatch INCOMPLETE; tests authored but NOT EXECUTED; D1 migration replay and exact-head CI NOT VERIFIED. No correction execution, balance adjustment, payout, merge or deployment is claimed.

## 30. G-05 acceptance lost-acknowledgement recovery — implementation tranche (2026-11-20)

**Source ref:** this branch's current source after the acceptance recovery change; `commerce.functions.ts`, `order-placement-idempotency.ts`, and `order-placement-idempotency.test.ts`.

### 30.1 Implemented

- Added `OrderAcceptanceReadbackEvidence` and `isCompleteOrderAcceptanceReadback`. Acceptance is considered durable only when the order is `accepted`, exactly one `accepted` event exists, and that event belongs to the authenticated owning merchant.
- The acceptance endpoint now reads the first-primary order/event evidence before replaying an already accepted order. Missing, duplicate or foreign-actor audit evidence fails closed.
- Acceptance now uses `executeD1BatchWithReadback`. If the D1 batch rejects after a possible commit, the handler reads the order and exact actor-bound event from the same first-primary session; it reports replay success only when the complete evidence predicate passes.
- A successful batch with zero state changes also performs an evidence readback to reconcile a competing request. The endpoint does not repeat a state mutation or create a second acceptance event on replay.
- Added predicate tests for complete and incomplete evidence, plus helper-level scenarios for lost acknowledgement after commit, failure before commit and unavailable primary readback.

### 30.2 Migration and database boundary crosswalk

- Baseline `0002_commerce_core.sql` constrains the order status vocabulary to `pending/accepted/fulfilled/cancelled`, but that CHECK constraint alone does not enforce legal transition edges or require an audit event for each transition.
- The server handler enforces merchant ownership and pairs acceptance/cancellation/fulfillment with guarded audit writes. In addition, migration `0010_order_state_machine.sql` installs `trg_order_status_transition_guard`, which enforces `pending → accepted/cancelled` and `accepted → fulfilled/cancelled` at the database boundary; fulfilled and cancelled are terminal. Migration `0011` enforces merchant/product ownership consistency on order insert/update, and `0012` prevents cancellation after a commission allocation exists.
- Cancellation stock restoration remains an update to `products.stock` in the same D1 batch as cancellation; baseline products constrain stock to nonnegative values. It is not represented as a dedicated stock movement/restock event in the inspected baseline migration. Treat stock movement auditability and migration-level concurrency guarantees as open.
- The 0116 stockout-recipient trigger validates merchant ownership of a receiving product; it is not an order status or stock restoration trigger.

### 30.3 Verification boundary

**Implemented in source and committed:** acceptance replay predicate, primary-backed lost-ack readback, pre-existing accepted-order evidence check, concurrent zero-change readback, and helper-level regression cases.

**Not verified:** Bun test execution, TypeScript check, build, SQLite/D1 integration against migrations, race/failure-injection at handler/database boundary, or CircleCI/GitHub Actions success. The helper-level tests are authored only; no pass is claimed.

**G-05 state:** acceptance recovery gap addressed in source; G-05 remains OPEN pending runtime evidence and the remaining migration/trigger, stock audit, cancellation/fulfillment concurrency and contact-data controls.

## 31. G-04/G-05 migration and inventory event crosswalk — corrected database evidence (2026-11-20)

**Source ref:** branch `docs/execution-control-index-20261120`; migrations `0010`, `0011`, `0012`, `0172`, `0173`, `0174`, `0178`; `restock-event-sql.ts`; `replenishMerchantProductStock`; `product-inventory-restock-events.test.ts`.

### 31.1 Order state and cancellation guards

- Migration `0002` supplies the order status vocabulary and core order/event tables.
- Migration `0010` adds `trg_order_status_transition_guard`: only pending→accepted/cancelled and accepted→fulfilled/cancelled are permitted; fulfilled and cancelled are terminal.
- Migration `0011` binds the order merchant to the current product owner on insert and on product/merchant updates.
- Migration `0012` blocks cancellation once a commission allocation exists. The server handler's cancellation stock restore is therefore bounded to pre-allocation orders by the DB guard.
- The cancellation stock restore remains intentionally separate from the merchant restock ledger: migration `0172` explicitly states cancellation restores do not create replenishment events or advance a restock epoch. This preserves the distinction between reversing an order reservation and a merchant's explicit restock action.

### 31.2 Durable restock event and route epoch guards

- Migration `0172` creates append-only `product_inventory_restock_events`, validates actor=merchant=product owner, current prior stock, canonical product identity and next epoch, then applies resulting stock through an AFTER INSERT trigger. The unique idempotency key and immutable/no-delete triggers prevent replay or rewriting.
- Migration `0173` binds new legacy route and route-hop snapshots to the exact current durable source restock epoch; historical NULL epochs are not reconstructed.
- Migration `0174` creates horizontal entitlement records and DB guards enforcing a maximum of three committed entitlements per merchant/canonical product/restock epoch, based on immutable route and fulfillment evidence.
- Migration `0178` adds a second settlement-commit guard: horizontal transaction-referral rewards cannot move a referral settlement to committed without the exact matching entitlement, route-hop, order snapshot and fulfillment evidence.

### 31.3 Application-path correction

- The restock API uses the canonical insert SQL; the DB trigger performs the stock increment, and the handler checks the immutable event and returns its restock epoch.
- The handler previously allowed an exception from the recovery readback itself (or the post-write verification read) to escape without a controlled fail-closed response. The handler now catches both readback failures and explicitly instructs the caller not to retry until the product ledger is checked. A matching durable event remains the only condition for reporting a replay as successful.
- The existing SQLite integration test source loads the migration set and covers first/restock epochs, duplicate canonical listings, stale-stock races, idempotency, immutability, reservation/cancellation not advancing epochs, and rollback when stock restoration is suppressed.

**State:** order transition graph and core inventory/restock/route entitlement DB guards SOURCE-INSPECTED; application readback failure handling UPDATED. SQLite integration tests are present but NOT EXECUTED in this session; migration replay against target D1, Bun tests, typecheck/build and exact-head CI remain unverified. G-04/G-05 remain OPEN pending runtime evidence and residual product/order data lifecycle controls.


## 32. G-04 merchant product creation — atomic identity/product write and readback (2026-11-20)

**Source ref:** `docs/execution-control-index-20261120`; `src/lib/api/commerce.functions.ts:createProduct`; `tests/merchant-product-primary-write.test.ts`.

- Prior behavior wrote a new canonical identity separately from its product. A later product insert failure could therefore leave an identity with no product reference.
- The create path now batches the optional canonical identity insert and product insert together. The product INSERT resolves the identity ID by canonical key within the same batch; the product is not inserted against an absent supplied identity.
- The handler then performs a first-primary readback and compares the generated ID, merchant owner, product text, category, minor-unit price, EGP currency precision, stock and exact canonical identity ID. It reports success only after this comparison.
- An ambiguous batch error is reconciled by the generated product ID. A failed or incomplete readback returns a controlled fail-closed response and tells the merchant to inspect the product list before retrying.
- The existing merchant primary-write test now asserts the atomic batch, identity subquery, exact identity readback and localized retry warning.

**Verification boundary:** implementation and static test assertions are committed to the working PR branch. The test has NOT been run; no typecheck, build, D1 runtime test, migration replay or CI success is claimed. Product update/restore/retention, canonical identity lifecycle and order-history snapshot controls remain open; G-04 remains OPEN.


## 33. G-04 product soft-delete and missing lifecycle operations (2026-11-20)

**Source ref:** `src/lib/api/commerce.functions.ts:deleteMerchantProduct`; `src/lib/commerce/catalog-queries.ts`; `src/lib/commerce/merchant-inventory-queries.ts`; migration `0013_product_owner_immutable_after_orders.sql`.

- Merchant deletion is a soft delete scoped by both product ID and authenticated owner ID. It pauses the product and stamps `deleted_at`; it does not physically delete the row.
- Public catalog and merchant inventory projections exclude soft-deleted rows.
- No product update or restore server function was located in the inspected API module. This does not rule out another write path elsewhere in the repository.
- Migration 0013 prevents owner changes after orders exist; it is not a deletion-retention or restore guard.
- A restore operation must not implicitly re-enable stockout routes, bypass canonical identity review, or change the order history. Any future product price/currency edit must be new-order-only; existing order price, currency and minor-unit precision snapshots remain immutable.

**State:** soft-delete source trace COMPLETE for the inspected handler/read models; restore/update authority, retention/deletion policy and associated DB guards NOT ESTABLISHED. No restore implementation is added until these rules are designed. G-04 remains OPEN.


## 34. G-04 merchant product edit authority and snapshot boundary (2026-11-20)

**Source ref:** `src/lib/api/commerce.functions.ts:updateMerchantProduct`; `tests/merchant-product-primary-write.test.ts`; migrations `0062`, `0098`, `0184`.

- Added a merchant-only update command using a first-primary session. Its writable surface is deliberately limited to title, description, category and the current EGP price.
- The SQL predicate requires the product ID, authenticated owner and `deleted_at IS NULL`; it cannot restore a deleted row or modify another merchant's product.
- Currency code and minor-unit precision are read-only in this command. Canonical identity, inventory stock, status and deletion state are also excluded; stock remains owned by the restock/order inventory paths.
- Exact primary readback gates success on owner, non-deleted state, all requested fields, minor-unit price, EGP and its two-digit precision. Ambiguous write acknowledgements are not treated as failure or success until readback resolves the requested state.
- Migrations 0062/0098 freeze the order's commercial snapshot, while 0184 binds order currency precision to the product snapshot and prevents rewriting order product/currency precision. Updating the product's current price therefore applies to future orders only.

**Verification:** source and static regression assertions committed; Bun test, typecheck, build, D1 integration and exact-head CI NOT VERIFIED. Restore/retention and canonical identity lifecycle remain open; G-04 remains OPEN.


## 35. G-04 dashboard integration for current product offer edits (2026-11-20)

- `src/routes/dashboard.tsx` now imports and invokes `updateMerchantProduct` from each merchant inventory row through a bounded edit form.
- The UI edits only title, category, description and price; it displays an explicit notice that existing order price/currency snapshots are not changed. Currency, canonical identity, stock and deletion/restore are not exposed as editable form fields.
- On confirmed server success, the editor closes and the dashboard refreshes. Failed or ambiguous responses retain the user's ability to inspect the current product state.
- `merchant-inventory-restock-ui.test.ts` now includes static assertions for the edit form and API connection.

**Verification:** source wiring and test assertions inspected after commit; test execution, browser interaction, typecheck, build and CI remain NOT VERIFIED.


## 36. G-04 verified merchant product soft deletion and retention boundary (2026-11-20)

**Source ref:** `src/lib/api/commerce.functions.ts:deleteMerchantProduct`; `tests/merchant-product-primary-write.test.ts`; migrations `0108`, `0146`, `0147`.

- Deletion remains a soft delete: the product row is preserved, status becomes paused, and `deleted_at` is populated. The handler uses a first-primary session and authenticates ownership before mutation.
- The handler now reconciles ambiguous write acknowledgement by reading the same product/owner back from first-primary. Success requires the exact product ID and owner, paused status and non-null deletion timestamp. Failed or mismatching readback fails closed.
- Static regression assertions cover the owner preflight, mutation and exact readback. The test is authored but NOT EXECUTED.
- Stockout route chains, hops, route/order snapshots and associated evidence are append-only and reference product rows. Soft delete does not physically erase these records, but the inspected schema does not define a route cancellation/closure state for a deleted product. A product deletion can therefore affect route continuation, and must not be treated as an instruction to erase or rewrite route history.

**Not authorized/implemented:** hard deletion, product restore, route cancellation, automatic route rewrite, or retention expiry. Define these invariants before adding those operations. G-04 remains OPEN.


## 37. G-04 canonical identity review — exact audit readback after lost acknowledgement (2026-11-20)

**Source ref:** `src/lib/api/commerce.functions.ts:reviewCanonicalProductIdentity`; `tests/canonical-product-identity.test.ts`.

- The existing review command remains restricted to the protected configured admin identity and executes on first-primary.
- A D1 batch exception is now treated as ambiguous. The handler reconciles the outcome by querying the identity and its exact append-only review event from first-primary.
- Success requires the same identity ID, requested current verification status, compatible verified timestamp, and exactly one event matching generated event ID, identity ID, actor, previous state, new state and exact note.
- If readback is unavailable or the state/event pair is not exact, the command does not claim success and instructs the reviewer to inspect the audit log before retrying.
- A static regression assertion covers the event matching and ambiguous-acknowledgement branch. Test NOT EXECUTED.

**Still open:** identity merge/deduplication, orphan lifecycle, event retention, reviewer provisioning/rotation and database runtime failure-injection remain unverified. G-04 remains OPEN.


## 38. G-04 canonical identity lifecycle guards and orphan inventory (2026-11-20)

**Source ref:** `migrations/0211_canonical_product_identity_lifecycle_guards.sql`; `tests/canonical-product-identity-lifecycle.test.ts`.

- The database rejects in-place edits to the canonical specification and key; corrections must create a distinct identity record.
- A referenced identity cannot be physically deleted when products, orders or immutable review events point to it.
- A read-only lifecycle view reports reference counts and distinguishes historical-order, active-listing, reviewed-but-unreferenced and fully unreferenced identity rows.
- Duplicate canonical keys remain rejected by the existing unique constraint. No automatic fuzzy matching, merge, reference rewrite or orphan deletion was introduced.

**Verification:** static regression assertions authored, NOT EXECUTED. Migration replay and trigger behavior on SQLite/D1 NOT VERIFIED; no test/build/typecheck or exact-head CI success claimed. G-04 remains OPEN.


## 39. Protected canonical identity lifecycle inventory (2026-11-20)

**Source ref:** `src/lib/api/commerce.functions.ts:getCanonicalProductIdentityLifecycle`; `tests/canonical-product-identity-lifecycle-api.test.ts`.

- Read-only GET endpoint; requires the configured reviewer identity binding and uses first-primary.
- Bounded to 250 rows, prioritizes unreferenced identities, and includes product/order/review-event reference counts plus aggregate lifecycle totals.
- Does not return customer contact/address or order-level records. No identity mutation, merge, reassignment or deletion is possible through this endpoint.
- Read errors fail closed. Static tests authored, NOT EXECUTED.

**Boundary:** inventory is not authorization to merge or delete. G-04 remains OPEN.


## 40. Suspected duplicate identity evidence submission (2026-11-20)

**Source ref:** `migrations/0212_canonical_identity_duplicate_candidate_evidence.sql`; `src/lib/api/commerce.functions.ts:submitCanonicalIdentityDuplicateCandidate`; `tests/canonical-identity-duplicate-candidate.test.ts`.

- Reviewer-only, first-primary endpoint; both IDs must exist and differ.
- Stores an immutable, deterministically ordered pair and reviewer-supplied reason; one candidate per pair.
- Database update/delete are blocked. No product/order/identity reference or verification state is modified.
- Existing evidence is never overwritten; the API verifies exact readback and fails closed.

**Verification:** static tests authored, NOT EXECUTED. Candidate status is suspicion only, not a confirmed duplicate. No merge or reassignment operation exists. G-04 remains OPEN.


## 41. Independent adjudication evidence for suspected duplicate identities (2026-11-20)

**Source ref:** `migrations/0213_canonical_identity_duplicate_independent_adjudication.sql`; `tests/canonical-identity-duplicate-adjudication.test.ts`.

- Allowed outcomes: confirmed duplicate, not duplicate, insufficient evidence.
- Database enforces that the reviewer differs from the original submitter; evidence is immutable and append-only.
- A read-only queue view returns the latest adjudication while preserving prior evidence.
- No identity merge, product/order reassignment, route rewrite, or historical snapshot mutation is permitted by this layer.

**Not enabled:** no adjudication API/UI. A single configured administrator is not a valid independent-review model. Multi-reviewer authorization and lifecycle remain a prerequisite. Test authored, NOT EXECUTED; migration runtime NOT VERIFIED. G-04 remains OPEN.


## 42. Independent reviewer authorization and adjudication API

**Source ref:** `migrations/0214_canonical_identity_reviewer_authorization.sql`; `src/lib/api/commerce.functions.ts:setCanonicalIdentityReviewerAuthorization`; `src/lib/api/commerce.functions.ts:adjudicateCanonicalProductIdentityDuplicate`; `tests/canonical-identity-reviewer-authorization.test.ts`.

- Owner-admin only: append reviewer grant/revoke; self-grant prohibited.
- Active authority is derived from the latest append event using row insertion order, not coarse timestamps.
- DB trigger requires an active grant at adjudication insert; submitter cannot adjudicate own candidate.
- Decisions and rationales are append-only and read back; no product/order/identity merge or reassignment.

**Verification:** static tests authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending. Reviewer provisioning is explicit; G-04 remains OPEN.


## 43. Duplicate identity impact inventory read model

**Source ref:** `migrations/0215_canonical_identity_duplicate_impact_inventory.sql`; `src/lib/api/commerce.functions.ts:getCanonicalProductIdentityDuplicateImpactQueue`; `tests/canonical-identity-duplicate-impact-inventory.test.ts`.

- Read-only impact counts for products/orders on both identity sides, canonical keys, verification state, lifecycle, and latest adjudication.
- Owner-admin or active independent reviewers only; bounded to 100 rows.
- Excludes customer name, phone, address, and email fields.
- No identity merge, product/order reassignment, route rewrite, commission rewrite, or historical snapshot mutation.

**Verification:** test authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending. G-04 remains OPEN.


## 44. Duplicate case disposition governance

**Source ref:** `migrations/0216_canonical_identity_duplicate_disposition_governance.sql`; `recordCanonicalIdentityDuplicateDisposition`; `tests/canonical-identity-duplicate-disposition.test.ts`.

- Append-only dispositions: close without change, request more evidence, or refer for a separately reviewed migration.
- Must reference the exact latest adjudication and be entered by an active reviewer distinct from submitter and adjudicator.
- The separate-migration referral is permitted only when latest adjudication is `duplicate_confirmed`.
- First-primary exact readback reconciles ambiguous insert acknowledgements.
- No merge, key rewrite, product/order/route/commission reassignment, or historical snapshot mutation is performed.

**Verification:** test authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending. G-04 remains OPEN.


## 45. Unified duplicate-case workflow projection

The duplicate impact queue now includes the latest separate disposition and aggregate counts for pending adjudication, pending disposition, and separate-migration referrals. It remains first-primary, reviewer-authorized, bounded to 100 rows, and excludes customer contact/address PII. Read model only; no mutation of identity or commerce records. Test authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending.


## 46. Duplicate disposition idempotency

A unique index enforces one immutable disposition per adjudication. API retries resolve through exact first-primary readback; identical retries are idempotent, while conflicting payloads cannot overwrite the original record. Changed disposition requires a new adjudication. Test authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending.


## 47. Duplicate-review write-path reconciliation

Candidate submission, reviewer authorization, and independent adjudication now reconcile ambiguous insert acknowledgements by exact first-primary readback. Existing immutable evidence is never overwritten; mismatched or unconfirmed records fail closed. Static assertions added; tests NOT EXECUTED; migration runtime NOT VERIFIED; CI pending.


## 48. Latest-adjudication disposition scope

Case-state projection now exposes a disposition only when its `adjudication_id` equals the latest adjudication for that candidate. A fresh adjudication cannot inherit stale closure/referral status. Static test added, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending.


## 49. Confirmed duplicate listing admission boundary

Migration `0219` blocks NEW product insertion and identity reassignment to either side of a pair whose latest adjudication is `duplicate_confirmed`. Existing listings, orders, routes, commission entries, and snapshots are not rewritten or disabled. Admin impact queue reports the admission state for both identities. This is not a merge and has no automatic release. Test authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending.


### 49.1 Migration-chain integration coverage

`tests/schema.test.ts` now includes a real SQLite migration-chain scenario for confirmed duplicate hold, preservation of pre-existing offers, and release after a later independent `not_duplicate` adjudication. Authored, NOT EXECUTED.


## 50. Confirmed duplicate stockout route admission

Migration `0220` blocks new legacy stockout route attempts, normalized route chains, and route hops for identities under a confirmed-duplicate hold. Historical route and order snapshots remain unchanged. Test authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending.


## 51. Duplicate identity financial exposure read model

Migration `0221` adds a read-only aggregate view per candidate identity side. It reports order/allocation/gross/commission counts and live-currency Association pool/reward/reserve/surplus totals, plus the unaccounted minor-unit difference. TAHAWY is represented by record counts only to preserve exact decimal text. The admin queue exposes both sides. PII excluded; no financial mutation or historical rewrite. Test authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending. G-07 remains OPEN.


### 49.2 Product creation admission precheck

The merchant create-product command now performs a first-primary duplicate-admission precheck and fails closed with a specific response; the database trigger remains the race-safe enforcement boundary. Test authored, NOT EXECUTED.


## 52. Association financial hold for confirmed duplicate identities

Latest independent duplicate adjudication now blocks new live-currency and TAHAWY Association rewards and blocks Association Budget Surplus entries for affected orders. Fulfillment candidate discovery is suppressed and the full Association component remains held for review. TAHAWY no-eligible surplus uses the schema-supported `confirmed_unearned` reason and is suppressed when identity review is required. Existing ledger rows are unchanged. Tests authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending. G-04/G-07 remain OPEN.


### 52.1 Insufficient evidence remains financially held

The Association financial hold applies to `duplicate_confirmed` and `insufficient_evidence`; only a latest `not_duplicate` outcome clears the adjudication hold. Identity must also remain `verified`. Listing admission and Association financial eligibility both block unadjudicated candidates, `duplicate_confirmed`, and `insufficient_evidence`; only a latest `not_duplicate` outcome clears either hold. Existing listings remain unchanged.


- Pending-evidence gate: the candidate record itself holds new listings, new stockout routes, Association rewards, and both Association surplus ledgers before any adjudication exists. Only a latest independent `not_duplicate` result releases that candidate-specific hold; existing listings, orders, rewards, and financial facts are not rewritten.


- Identity-integrity refinement: database-level Association surplus guards also reject orders with a missing canonical identity or an identity whose verification status is not `verified`. A verified identity with no unresolved duplicate candidate can still route genuinely unearned Association value to Budget Surplus. The TAHAWY no-eligible branch uses the existing schema-supported `confirmed_unearned` reason.


- Association reward guard alignment: both the live-currency reward ledger and TAHAWY reward ledger now reject a missing canonical identity, a non-`verified` identity, an unadjudicated duplicate candidate, or a latest `duplicate_confirmed` / `insufficient_evidence` outcome. The fulfillment SQL predicates were aligned with the same unresolved-outcome policy; database triggers remain the final write boundary. Existing reward rows remain immutable and payout remains disabled.


## 2026-11-21 — Product creation transaction and replay evidence refresh

This addendum supersedes the earlier createProduct retry/readback description where it states that exact replay compares current listing fields.

- The current `createProduct` command authenticates and performs identity creation (when a canonical key exists) plus merchant listing insertion in one first-primary D1 batch. These are separate SQL statements in one atomic batch, not separate commits. The product row stores a merchant-scoped idempotency key and a fingerprint of the complete normalized original creation payload.
- A replay now validates the authenticated merchant, immutable original payload fingerprint, and exact canonical identity binding. It deliberately does not compare mutable current title/description/category/price/stock/status/deletion state. Therefore later edits, sales, restocks and soft deletion do not rewrite the original creation request identity.
- Migration `0235_product_creation_receipt_immutability.sql` enforces key/fingerprint pair completeness on insert, validates the fingerprint length used by the application, and prevents either receipt field from being changed. Legacy rows retain NULL/NULL. The migration does not make listing fields immutable.
- Regression coverage is in `tests/merchant-product-creation-idempotency.test.ts`, `tests/merchant-product-primary-write.test.ts`, and `tests/schema.test.ts`. It covers exact payload replay, changed payload, wrong merchant, canonical identity mismatch, missing legacy receipt, mutable listing/stock fields, receipt mutation rejection and legacy NULL compatibility.
- Exact code/test head `6d2a2966edf0988ed8e90acfc35335889286d046` reports CircleCI `ci/circleci: verify = success`, including full Bun tests, local D1 migration smoke, lint, typecheck and build. This is configured CI/SQLite evidence; no local Bun, hosted D1 or browser end-to-end run is claimed.
- This closes the narrow createProduct retry identity defect and the createProduct identity/listing atomic-batch clarification. It does not close the full G-04 inventory writer/read ownership map, canonical identity adjudication lifecycle, inventory aggregate separation, or all product/route concurrency acceptance. No production data or financial facts changed.
