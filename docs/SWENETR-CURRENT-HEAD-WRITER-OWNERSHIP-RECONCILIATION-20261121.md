# SWENETR — Current-Head Writer Ownership Reconciliation (2026-11-21)

**Branch:** `docs/execution-control-index-20261120`  
**Reviewed head:** `d754bd87973369bf2c8ef3ea95c67d5f924a16b1`  
**Status:** Incremental static source reconciliation; not exhaustive and not runtime-verified  
**Purpose:** Reconcile the older writer/trigger dossiers against the current branch head and establish a precise next gate for table ownership and read/write extraction.

## 1. Evidence boundary

This pass directly fetched the following current-head files from GitHub:

- `src/lib/api/commerce.functions.ts` — blob `07bf497d50ce585fd26f5fa4baf5b52198598e23`, 4,064 lines.
- `src/lib/commerce/referral-settlement-writer.ts` — blob `82f77707c9b0ddcb144f5fc6691efd93a8f15353`, 716 lines.
- `src/lib/commerce/currency-conversion-writer.ts` — blob `f199ea7f06e27138404683de1ee4e34187f6bdfb`, 235 lines.
- `src/lib/commerce/tahawy-aggregation.ts` — blob `ed8cc71417755224d4cb9d980da84e97a3e1283a`, 165 lines.
- `schemas/swenetr-core-entity-aggregate-catalog-v1.json` — blob `482c20673ab7d2aaaead6d9fe25b17b5d21f6702`.
- `schemas/swenetr-core-source-reconciliation-v1.json` — blob `790190416a841ca119abd671d0bfcc885b68849d`.
- `schemas/swenetr-financial-writer-source-trace-v1.json` — current-head static trace.

The prior Pass 5 writer/trigger dossier is dated 2026-11-14 and identifies a different branch snapshot (`a7c59239...`). Its findings are historical source-review evidence, not automatically re-proven on this head. This addendum directly re-confirms only the source locations and DML summarized below. Migration names are confirmed from the current-head migration directory listing; trigger bodies have not all been re-read in this pass.

No runtime test, build, hosted D1 inspection, schema migration, data change, financial write, or production action was performed.

## 2. Current-head write ownership slices

| Write slice | Current source owner | Direct DML landmarks | Context owner in target catalog | Boundary / status |
|---|---|---|---|---|
| Registration and sessions | `commerce.functions.ts` | users/sessions/referral edges: lines 139–148; login/session: 176–184 | Identity & Access; Attribution & Commission | Current account role model remains distinct from target business membership. |
| Product listing and canonical identity | `commerce.functions.ts` | canonical identity + product creation: 280–281; product mutation: 379–383; pause/delete: 535–538; review status + event: 1912–1918 | Product & Catalog; Merchant & Business Workspace | Product listing, canonical identity and inventory are separate logical facts despite current product-row coupling. |
| Order placement | `commerce.functions.ts` | stock decrement + order + event + route snapshot: 640–667 | Order Management; Inventory & Availability; Route & Fulfillment | Ordered D1 batch is a cross-context transaction boundary. Do not extract its statements independently. |
| Acceptance/cancellation | `commerce.functions.ts` | acceptance: 1766–1770; cancellation + conditional stock restore + event: 1362–1365 | Order Management; Inventory & Availability | Cancellation restoration is not a merchant restock event and must not increment restock epoch. |
| Fulfillment/allocation | `commerce.functions.ts` | allocation and order transition: 1528–1529; route fulfillment evidence: 1530–1531; component accrual: 1550; reserve: 1561; Association/Surplus: 1568–1608; commission event/guard: 1611–1618 | Order Management; Attribution & Commission; Financial Ledger & Settlement; TAHAWY & Association; Route & Fulfillment | This is the most sensitive cross-context D1 batch. Preserve exact ordering, conservation, guards and primary readback. |
| Referral reserve settlement | `referral-settlement-writer.ts` | settlement header: 540; audit event: 587; commit transition: 597; public writer entry: 612 | Financial Ledger & Settlement; Attribution & Commission | Separate held-destination reclassification workflow; not payout, bank transfer or live-wallet release. |
| Stockout route creation | `commerce.functions.ts` | chain/hop/legacy route: 2620–2647; notifications: 2650–2653; route state transitions: 2656, 2663 | Route & Fulfillment | The route workflow is distinct from registration referral ancestry. Trigger-enforced constraints still require full migration-body reconciliation. |
| TAHAWY aggregation claim | `commerce.functions.ts` | claim insert: 2328 | TAHAWY & Association | Claim/choice evidence only; does not authorize cash conversion, issuance or payout. |
| Reporting FX | `currency-conversion-writer.ts` | writer entry: 103; conversion insert: 181 | Pricing & Currency | Immutable valuation/read-model evidence; target precision still depends on runtime currency precision helper until release lineage is wired end-to-end. |
| Read-model families | Dedicated query modules listed in the 2026-11-18 delegated-boundary review | Not re-scanned in this pass | Owning context per aggregate catalog | Treat as query owners only; do not infer write authority from read access. |

## 3. Target ownership reconciliation

The current aggregate catalog assigns these logical owners:

- Identity/session and business membership authorization: **Identity & Access**.
- Business entity and merchant workspace: **Merchant & Business Workspace**.
- Canonical product identity and listing: **Product & Catalog**.
- Inventory position and stock reservation: **Inventory & Availability**.
- Order, order event and immutable commercial snapshot: **Order Management**.
- Route chain, hop and fulfillment evidence: **Route & Fulfillment**.
- Currency release, price snapshot and FX quote: **Pricing & Currency**.
- Registration and transaction attribution, policy version and allocation: **Attribution & Commission**.
- Ledger posting, reserve and settlement: **Financial Ledger & Settlement**.
- TAHAWY entry, aggregation claim and Association cohort: **TAHAWY & Association**.

These are target logical ownership assignments, not proof that each context already has an isolated runtime module or exclusive physical table writer. Current source still composes multiple context-owned facts inside `commerce.functions.ts`.

## 4. Migration families visible at current head

The current migration directory includes distinct families for:

- Order lifecycle and commission invariants: `0010_order_state_machine.sql`, `0014_commission_reserve_terminal_states.sql`, `0043_commission_allocation_split_rule.sql`, `0061_commission_basis_matches_merchant_sale_total.sql`, `0151_commission_rate_250bp_versioned.sql`, `0171_commission_allocation_current_policy_admission.sql`.
- Referral and reserve settlement: `0064_fixed_commission_components_and_referral_ledgers.sql`, `0122_referral_reserve_reclassification_ledger.sql`, `0134_referral_settlement_canonical_commit_timestamp.sql`, `0146_stockout_route_chains_and_order_snapshots.sql`, `0148_referral_tree_path_contributions.sql`, `0150_transaction_referral_target_and_route_roles.sql`, `0163_referral_settlement_ledger_no_replace.sql`.
- Stockout/restock/entitlement: `0108_stockout_referral_routes.sql`, `0117_stockout_route_notification_status_guard.sql`, `0172_product_inventory_restock_events.sql`, `0173_stockout_route_restock_epoch_snapshot.sql`, `0174_stockout_horizontal_entitlement_epoch_cap.sql`, `0202_stockout_route_hop_requires_three_fulfilled_sales.sql`, `0221_stockout_route_chain_membership_restock_epochs.sql`, `0222_stockout_route_attempts_scoped_to_restock_epoch.sql`.
- Currency precision and TAHAWY source context: `0183_tahawy_source_currency_precision_snapshot.sql`, `0184_product_order_currency_precision_snapshot.sql`, alongside earlier conversion/TAHAWY migrations.
- Canonical identity governance: `0211_canonical_product_identity_lifecycle_guards.sql` through the `0230` duplicate-review/disposition family.

**Important:** numeric migration prefixes are not unique. For example, 0116, 0117, 0118, 0122, 0123, 0180 and 0221/0222 each have multiple filenames. Always cite full migration filenames. Directory order is not proof of production application order.

## 5. Reconciliation findings and non-findings

1. The target aggregate catalog and source reconciliation remain explicitly partial. They do not establish one authoritative physical table per logical aggregate.
2. The financial writer trace records the active 250-basis-point policy and 50/20/20/10 split. This pass makes no commission-policy change and does not authorize historical ledger mutation.
3. The current fulfillment composition root writes across order, allocation, reserve, Association and route evidence in a coordinated batch. Any modularization must preserve this transaction boundary or prove an equivalent atomic/recovery contract.
4. The held referral settlement writer is a later workflow. It must remain distinct from payout and from order fulfillment.
5. The reporting FX writer is not a settlement writer. Its target precision provenance remains an open currency-release integration gap.
6. The migration list confirms the existence of relevant migration files, not their trigger semantics, applied production state, or successful execution on a live D1 database.
7. The previous Pass 5 dossier's 244-source-file/213-migration inventory must not be represented as a current-head exhaustive count without repeating that inventory.

## 6. Next ordered work — no extraction yet

**P0-A — Table/trigger ownership closure**
- Enumerate every table created or altered across the full current migration chain.
- For each table, record logical aggregate, owning bounded context, authoritative writer(s), read-model consumers, append-only/immutability policy, and migration evidence.
- Enumerate every trigger by full migration filename, including trigger replacement/drop history; record its DML side effects and transaction assumptions.
- Identify shared physical tables (especially `products`, `orders`, `order_events`, and financial evidence families) and explicitly mark cross-context write coordination.

**P0-B — Statement-to-command and test trace**
- Map every DML statement in `commerce.functions.ts` and delegated SQL helper to command, aggregate, owner context, transaction/batch index, guards and readback.
- Link each invariant to a test file and distinguish test existence from exact-head executed success.
- Close all source aliases/re-exports and indirect SQL-builder references before claiming writer closure.

**P0-C — Currency lineage**
- Continue source currency-definition release ID from product and order snapshots through allocation, each financial family, FX, TAHAWY, and read models.
- Preserve legacy rows as explicitly unknown; do not infer release identity from currency code or minor digits.
- Do not replace runtime precision lookup until immutable release storage, activation writer, authorization and propagation are complete together.

**P1 — Query extraction candidate**
- Only after P0-A/P0-B, select one read-only, non-financial query slice with explicit owner, authorization, DTO parity and behavior-equivalence tests.
- Keep `commerce.functions.ts` as compatibility composition root until the slice is proven equivalent.

## 7. Explicit non-authorization

This addendum authorizes no schema migration, table ownership transfer, trigger change, data backfill, writer extraction, API/route change, commission adjustment, settlement/payout, currency activation, AI dispatch, merge, deployment or public release. PR #77 remains Draft and unmerged.


## 8. Trigger-side-effect spot check — current-head migration bodies

The following migration bodies were directly fetched and scanned for DDL/DML landmarks in this pass. This is a targeted trigger review, not a complete trigger closure.

| Full migration filename | Tables / trigger family | Side effect or invariant visible in the fetched body | Owning logical context(s) |
|---|---|---|---|
| `0172_product_inventory_restock_events.sql` | `product_inventory_restock_events`; validation, apply, immutable/no-delete triggers | AFTER INSERT applies the recorded resulting stock to `products`; the event row is guarded and append-only. This is a cross-table Inventory event → product quantity effect. | Inventory & Availability; Product & Catalog |
| `0173_stockout_route_restock_epoch_snapshot.sql` | `stockout_route_hops`, `stockout_referral_routes`, legacy-hop link | Insert guards bind route evidence to the source merchant/product's restock epoch. | Route & Fulfillment; Inventory & Availability |
| `0174_stockout_horizontal_entitlement_epoch_cap.sql` | `stockout_horizontal_entitlements`, `transaction_referral_rewards` | Reward insert can create the matching entitlement record; cap and immutable/no-delete controls are separate triggers. This is a financial-attribution evidence insert causing a route-eligibility ledger side effect. | Attribution & Commission; Route & Fulfillment |
| `0183_tahawy_source_currency_precision_snapshot.sql` | Association pool, Association TAHAWY, referral-tree reward rows | Precision snapshot fields are protected against later update; this migration does not add currency release identity. | TAHAWY & Association; Attribution & Commission |
| `0184_product_order_currency_precision_snapshot.sql` | `products`, `orders` | Existing product/order rows are backfilled; insert guards validate precision and order/product consistency; precision and currency/product snapshot fields are immutable. No currency-definition release ID is introduced. | Product & Catalog; Order Management; Pricing & Currency |
| `0151_commission_rate_250bp_versioned.sql` | `commission_allocations` | Allocation rate/version snapshot must match the versioned fee and is immutable. This is a policy-evidence guard, not a new commission computation path. | Attribution & Commission |
| `0122_referral_reserve_reclassification_ledger.sql` | Settlement header and reserve reclassification rows | Validates reserve reclassification source/destination and guards the preparing→committed transition against required settlement evidence; settlement facts are immutable and no-delete. | Financial Ledger & Settlement; Attribution & Commission |
| `0146_stockout_route_chains_and_order_snapshots.sql` | Route chain/hop/link, order snapshots, snapshot hops, fulfillment evidence | Insert guards validate route chain and order snapshot linkage; route/fulfillment evidence is append-only. Final route status can hide the origin product through a trigger side effect. | Route & Fulfillment; Order Management; Product & Catalog |
| `0211_canonical_product_identity_lifecycle_guards.sql` | `canonical_product_identities` | Core specification fields are immutable after identity creation; referenced canonical identities cannot be deleted. | Product & Catalog |

### Trigger-ownership consequences

1. A table's application writer is not necessarily its only physical state mutator. The restock event table's insert trigger changes `products.stock`; route status changes can hide a product; transaction-referral reward insertion can create a horizontal entitlement.
2. These cross-table trigger effects must be included in the command's transaction and recovery contract. They cannot be discovered by scanning application DML alone.
3. Currency precision immutability and currency-definition lineage are different controls. Migrations 0183/0184 protect digits/snapshot fields but do not pin an immutable currency release ID.
4. The 250bp rate snapshot guard preserves policy evidence. It does not authorize changing the user's current commission policy, and no commission policy or ledger was modified by this pass.
5. The current-head migration filenames contain duplicate numeric prefixes; migration references must always use the full filename.

**Remaining closure:** enumerate every trigger definition/replacement/drop across all migration files, then map each trigger's read/write tables and effects to its initiating command and tests. The nine files above are a deliberate high-risk sample, not a claim that other trigger families are absent.


## 9. Expanded migration-trigger evidence sample

A second current-head pass fetched 19 additional migration files directly. The source catalog contains **29 aggregates across 14 named owners**: 20 marked `partially_present` and 9 marked `target_architecture`. This is a target ownership catalog, not proof of 29 isolated runtime aggregates. The catalog itself keeps implementation authorization false.

### Directly confirmed trigger families

| Migration | Confirmed trigger family / table | Ownership significance |
|---|---|---|
| `0010_order_state_machine.sql` | `trg_order_status_transition_guard` on order lifecycle | Order Management owns state-transition semantics. |
| `0011_order_merchant_product_consistency.sql` | insert/update merchant-product consistency triggers | Order Management depends on Product & Catalog identity/ownership invariants. |
| `0034_commission_allocation_financial_facts_immutable.sql` | allocation financial-fact immutability and no-delete | Attribution & Commission facts are append-only; corrections need compensating evidence. |
| `0049_association_reward_eligibility_database_guard.sql` | Association eligibility insert guard | TAHAWY & Association admission is database-enforced, not merely a service calculation. |
| `0064_fixed_commission_components_and_referral_ledgers.sql` | fixed component and reward immutability/currency-match guards | Attribution and financial component conservation span multiple ledger families. |
| `0066_referral_tree_foundation_and_payout_gates.sql` | referral code/edge immutability and payout-disabled guards | Identity/Attribution evidence is separate from a payout authorization. |
| `0108_stockout_referral_routes.sql` | stockout route verified-state, immutable and no-delete guards | Route & Fulfillment evidence is append-only. |
| `0123_referral_reserve_net_pool_conservation.sql` | referral tree, transaction referral and Budget Surplus aggregate caps; several trigger replacements | Financial conservation spans reserves, both referral ledgers and surplus. Replacement history must be tracked. |
| `0138_referral_reward_beneficiary_snapshot_guard.sql` | beneficiary must be present in frozen attribution snapshot | Settlement beneficiary cannot be selected independently of source attribution evidence. |
| `0148_referral_tree_path_contributions.sql` | path contribution source/immutability and settlement commit guard; replaces a beneficiary trigger | Vertical ancestry path evidence and settlement commit are coupled. |
| `0150_transaction_referral_target_and_route_roles.sql` | rebuilds `transaction_referral_rewards` to permit nullable terminal target, then reinstalls extensive trigger controls and route participant evidence | A migration can replace a table and its trigger set while preserving historical values; current trigger inventory must track DROP + recreate, not only final CREATE statements. |
| `0164_financial_ledgers_no_replace.sql` | INSERT OR REPLACE guards across allocation, Association, reserves, Budget Surplus, TAHAWY, audit and referral rewards | Append-only guarantees must include SQLite REPLACE semantics, not just UPDATE/DELETE. |
| `0175_horizontal_referral_beneficiary_cap_subset.sql` | settlement beneficiaries limited to the permitted horizontal source cohort | Horizontal attribution constraints are settlement-level. |
| `0178_horizontal_entitlement_required_for_settlement_commit.sql` | settlement cannot transition preparing→committed unless every horizontal reward has exact entitlement + route snapshot/evidence match | Commit authorization is a cross-context proof check, not a UI or writer-only condition. |
| `0202_stockout_route_hop_requires_three_fulfilled_sales.sql` | route-hop insert requires the three-fulfilled-sales threshold | Merchant eligibility is enforced at route evidence creation. |
| `0234_tahawy_aggregation_claim_merchant_only.sql` | TAHAWY aggregation claim merchant-only guard | Claim authorization is restricted to merchant accounts. |

### Important trigger and migration observations

- `0164_financial_ledgers_no_replace.sql` explicitly protects against SQLite `INSERT OR REPLACE` when recursive triggers are disabled. Therefore, a table's no-update/no-delete triggers alone do not establish append-only semantics.
- `0174_stockout_horizontal_entitlement_epoch_cap.sql` creates an entitlement record in an AFTER INSERT trigger on `transaction_referral_rewards`. This means the transaction-referral reward insert is also the physical trigger point for the entitlement ledger; both records must succeed or fail within the same database transaction.
- `0178_horizontal_entitlement_required_for_settlement_commit.sql` independently rechecks exact route, restock epoch, snapshot, fulfillment evidence and participant snapshot before settlement commit. It is a second-line invariant, not a substitute for the AFTER INSERT entitlement writer.
- `0150_transaction_referral_target_and_route_roles.sql` temporarily drops cross-table guards and a view before rebuilding the reward table, copies existing values without synthetic backfill, then reinstalls trigger controls. Any future migration touching these tables must preserve the full trigger/view dependency set and migration rollback/recovery assumptions.
- `0123`, `0148`, and `0150` contain explicit trigger drops/replacements. A current schema inventory that scans only `CREATE TRIGGER` will overcount obsolete definitions and miss the final effective trigger set unless ordered replacement history is reconciled.

### Scope and confidence

This was a **targeted 19-file sample**, not an exhaustive read of all 213 migration files. The 213-file count is recorded in the source reconciliation snapshot dated 2026-11-14; the current directory listing was consulted, but a complete current-head fetch of every migration was not completed in this pass. The previous attempt to fetch all migration contents exceeded the connector's per-execution tool-call limit and made no repository changes. No claim is made that all tables, triggers, replacements, or dropped objects are inventoried.

## 10. Next execution slice

Proceed with a bounded table family rather than a repository-wide extraction:

1. Close the **order + inventory + route** table family first, including all restock, route snapshot, fulfillment evidence, order state and stock side-effect triggers.
2. Then close the **financial referral settlement** family, including every trigger replacement from migrations 0122–0178 and no-replace controls.
3. Build an effective-trigger register by replaying migration order with full filename identity, tracking CREATE, DROP, table rebuild, view drop/recreate and trigger replacement.
4. Only after that, map each initiating application command to its final effective trigger set and existing tests.

This ordering minimizes the risk of extracting a writer while hidden trigger side effects still mutate another context's tables.


## 11. Order / inventory / route slice — statement-to-trigger-to-test trace

This bounded slice was inspected at current head, including the shared restock SQL helper and relevant test sources.

### Inventory replenishment command

- Application SQL source: `src/lib/commerce/restock-event-sql.ts`, blob `bd6bb26a4b0ecf4d15dafbe12afa4e07a33a093c`.
- It inserts `product_inventory_restock_events` from a merchant-owned active product row, snapshots previous stock, quantity and resulting stock, and calculates epoch from the maximum event for the same merchant + canonical product identity.
- Migration `0172_product_inventory_restock_events.sql` validates current stock, owner/actor, canonical identity and next epoch before insert.
- Its AFTER INSERT trigger applies `resulting_stock` to `products.stock`; immutable/no-delete triggers protect the event.
- A zero→positive replenishment starts the next epoch. A positive→higher-positive replenishment stays within the current epoch. Cancellation restoration is intentionally not a replenishment event and must not increment the epoch.
- Owning contexts: Inventory & Availability owns replenishment event/epoch and stock mutation semantics; Product & Catalog owns product listing identity; Route & Fulfillment consumes the epoch as route eligibility evidence.

### Order placement and cancellation

- Primary application composition: `src/lib/api/commerce.functions.ts` lines 640–667 (conditional stock decrement, order insert, creation event, route intent/snapshot/hops, guard evidence).
- Cancellation composition: same file lines 1362–1365 (guarded order transition, stock restore only when the state transition succeeds, exact audit event and guard).
- Migration `0010_order_state_machine.sql` guards legal order transitions; `0011_order_merchant_product_consistency.sql` guards merchant/product relationship.
- Existing test sources:
  - `tests/order-placement-idempotency.test.ts`: exact request identity, creation evidence, routed snapshot completeness, replay after ambiguous acknowledgement, cancellation/acceptance audit readback.
  - `tests/order-stock-concurrency.test.ts`: conditional stock claim behavior and final-unit protection.
  - `tests/product-inventory-restock-events.test.ts`: explicit restock epochs, stale snapshots, idempotency, cancellation exclusion, reservation/cancellation concurrency, and atomic order creation/cancellation batch behavior.

### Test-to-invariant status

| Invariant | Test evidence present in source | Execution claim |
|---|---|---|
| Replenishment starts epoch only from zero | `product-inventory-restock-events.test.ts` cases for first and later zero→positive transitions | Test source inspected; not separately executed in this review. |
| Positive stock addition does not advance epoch | Same test file's positive-stock case | Test source inspected; not separately executed in this review. |
| Caller cannot forge previous stock or skip epoch | Same test file's stale/forged snapshot case | Test source inspected; not separately executed in this review. |
| Restock event append-only and idempotent | Same test file's update/delete and idempotency-key cases | Test source inspected; not separately executed in this review. |
| Reservation/cancellation do not create restock epochs | Same test file's explicit cancellation-exclusion case | Test source inspected; not separately executed in this review. |
| Order creation stock/order/event commit is atomic | Same test file's success and forced-event-failure rollback cases | Test source inspected; not separately executed in this review. |
| Cancellation restores stock once and rolls back if restoration suppressed | Same test file's duplicate transition and suppressed-trigger rollback cases | Test source inspected; not separately executed in this review. |
| Exact idempotent replay requires full creation evidence | `order-placement-idempotency.test.ts` cases for missing event, missing route hops, ambiguous duplicate events and lost acknowledgement | Test source inspected; not separately executed in this review. |

### Boundary conclusion

The inventory writer is already a narrow helper, but it is not an isolated bounded context: the database trigger mutates the product row and route eligibility depends on the resulting epoch. Order placement and cancellation remain coordinated cross-context batches. The tests cover important failure cases in source, but this pass did not run them. No extraction is authorized or proposed yet.


## 12. Financial referral settlement — writer-to-ledger-to-trigger-to-test trace

This pass directly inspected the current-head settlement writer, SQL builder, atomic-batch helper and SQLite test sources.

### Command and physical write sequence

The public writer entry is `settleHeldReferralReserve` in `src/lib/commerce/referral-settlement-writer.ts` (current source blob previously recorded as `82f77707c9b0ddcb144f5fc6691efd93a8f15353`). It accepts a server-authenticated merchant actor and allocation ID; it does not accept caller-supplied amount, beneficiary, currency, attribution snapshot or status.

The expected-settlement builder derives and validates the destination facts from primary-session source records. The writer then constructs one ordered D1 batch:

1. Insert `commission_referral_settlements` in `preparing`.
2. Insert `commission_reserve_reclassifications`.
3. Insert `budget_surplus_entries` for the derived surplus destination.
4. Insert `referral_tree_rewards`.
5. Insert `transaction_referral_rewards`.
6. Insert `referral_tree_reward_path_contributions`.
7. Insert `transaction_referral_reward_route_participants`.
8. Insert the `commission_referral_settlement_audit_events` commit audit.
9. Update the settlement header from `preparing` to `committed`, taking `committed_at` from the audit timestamp.

Bulk insert SQL is generated only for an allowlisted table/column map by `src/lib/commerce/referral-settlement-sql.ts`. The writer checks exact readback of the header, reclassifications, tree rewards, path contributions, transaction rewards, horizontal entitlements, route roles, surplus, audit, reserve balances and conservation totals. It uses a stable allocation-derived idempotency key; an ambiguous batch acknowledgement is not accepted as success without full primary readback. A confirmed pre-commit race can rebuild attribution once; an unverified outcome remains held/unverified.

### Owning contexts and trigger side effects

| Physical family | Logical owner | Writer / trigger responsibility |
|---|---|---|
| `commission_referral_settlements`, `commission_reserve_reclassifications`, settlement audit | Financial Ledger & Settlement | Settlement writer coordinates preparing header, reserve reclassification, audit and commit state. |
| `referral_tree_rewards`, `referral_tree_reward_path_contributions` | Attribution & Commission | Stores vertical beneficiary reward and exact ancestry/path contributions; path contribution evidence is guarded against source mismatch and immutable. |
| `transaction_referral_rewards`, `transaction_referral_reward_route_participants` | Attribution & Commission, with Route & Fulfillment evidence | Stores horizontal merchant beneficiary and exact route participant roles. |
| `stockout_horizontal_entitlements` | Route & Fulfillment (consumed by Attribution & Commission) | AFTER INSERT on transaction reward creates the durable entitlement; settlement commit guard revalidates the exact evidence. |
| `budget_surplus_entries` | Financial Ledger & Settlement | Receives the explicitly derived unallocated/rounding/eligibility residual; not a generic overflow bucket without a reason. |
| `commission_reserves` and reserve balance projection | Financial Ledger & Settlement | Source held reserve is consumed/reclassified under conservation checks; settlement is not payout. |

### Relevant database guards

- `0122_referral_reserve_reclassification_ledger.sql`: reserve reclassification validity, settlement commit gate, immutable settlement facts and append-only audit.
- `0123_referral_reserve_net_pool_conservation.sql`: aggregate referral-pool conservation across reserve, tree rewards, transaction rewards and Budget Surplus.
- `0138_referral_reward_beneficiary_snapshot_guard.sql`: beneficiaries must be present in frozen attribution evidence.
- `0148_referral_tree_path_contributions.sql`: vertical path contribution source/immutability and commit consistency.
- `0150_transaction_referral_target_and_route_roles.sql`: nullable terminal receiver target, exact route participant roles and reinstalled reward constraints.
- `0164_financial_ledgers_no_replace.sql`: protects financial facts from INSERT OR REPLACE.
- `0174_stockout_horizontal_entitlement_epoch_cap.sql`: reward insert generates horizontal entitlement and enforces three-per-merchant/product/restock-epoch cap.
- `0175_horizontal_referral_beneficiary_cap_subset.sql`: horizontal settlement beneficiaries must belong to permitted source cohort.
- `0178_horizontal_entitlement_required_for_settlement_commit.sql`: settlement cannot commit without exact entitlement proof.
- `0202_stockout_route_hop_requires_three_fulfilled_sales.sql`: source hop requires qualifying prior fulfilled sales.

### Test source mapping

- `tests/referral-settlement-writer-sqlite.test.ts` contains source cases for atomic destination settlement, same-key replay, pre-commit race rebuild, concurrent same-allocation attempts, rollback on final audit failure, lost acknowledgement readback, actor/ownership rejection, reward-insert rollback, merchant-only ancestry, 53-beneficiary acceptance and 54-beneficiary rejection.
- `tests/referral-settlement-atomic-batch.test.ts` contains cases for guarded write order, first-primary/one-batch/readback, exact replay, conflicting identity, preparing-state replay rejection, ambiguous acknowledgement and retryable held state.
- These test sources were inspected but were **not executed by this review**. CircleCI result for the latest documentation commit is still pending at the time of this check.

### Boundary conclusion

The settlement writer is a single coordinated financial command spanning multiple bounded contexts and several database-generated evidence rows. It must not be split into independent writes or interpreted as a cash payout. A future extraction must preserve the ordered atomic batch, exact readback contract, trigger-generated entitlement, no-replace protections, reserve conservation and retry/recovery semantics as one behaviorally equivalent unit.


## 13. Approved vertical referral split — implementation alignment check

The current-head implementation was checked against the approved two-stage vertical allocation rule (equal first-stage split across distinct route source merchants, then independent 1:2:4:8… registration ancestry allocation per merchant).

**Source implementation found:**
- `src/lib/commerce/referral-settlement-plan.ts` blob `edae15ecdf364c0a3fe197106acbe77804fecbf9` explicitly splits the vertical 20% across distinct verified route source merchants before evaluating each merchant's ancestry.
- `src/lib/commerce/referral-settlement-writer.ts` supplies distinct `originalMerchantId` route sources as `verifiedVerticalMerchantIds`; with no stockout route, it supplies only the fulfilled seller.
- The terminal executor is not included unless it independently appears as a source merchant on an earlier hop.
- Empty ancestry is retained in the verified merchant cohort; that merchant's equal first-stage slice is sent to `no_referral_attribution` surplus, not redistributed to another merchant.
- The vertical cohort is passed independently from `verifiedEligibleMerchantIds`, which controls horizontal reward beneficiaries and the horizontal entitlement cap.
- `referral-distribution.ts` uses geometric weights `1,2,4,8...` from root to leaf with deterministic largest-remainder allocation. This is consistent with the approved root-to-down weighting.

**Regression-test source found:**
- `tests/referral-settlement-plan.test.ts` includes:
  - `vertical pool is split across route source merchants before each independent ancestry`;
  - `the same referrer remains independently attributable across multiple merchant ancestry paths`;
  - `vertical pool excludes the terminal executor and splits only across distinct route sources`;
  - no ancestry → Budget Surplus;
  - customer ancestry exclusion;
  - seller-only ancestry receives the full vertical pool.
- The route-source split test uses three route sources, one with no ancestry; it expects equal first-stage slices, the missing ancestry slice to remain in no-attribution surplus, and the geometric distribution to run independently for the other merchants.
- The terminal-executor test uses an empty horizontal-eligible cohort while still allocating the vertical pool to source merchants. This provides source-level evidence that the horizontal three-entitlement eligibility list is not reused as the vertical cohort.

**Assessment:** Source and test definitions are aligned with the approved rule. This is a static source/test review only; the tests were not executed in this pass, and no claim is made that the latest branch CI has verified this implementation. No code change was required for this specific decision in this pass.


## 14. Currency / FX read-side writer boundary

The current-head FX writer and tests were rechecked as part of the ownership review.

- `src/lib/commerce/currency-conversion-writer.ts` persists immutable conversions only for `reporting` or `comparison`; it rejects `settlement` at runtime and currently requires a fulfilled order as the source snapshot.
- The writer verifies source amount, source currency and source minor digits against the fulfilled order row; it verifies the stored exchange-rate snapshot pair; it validates idempotent retries by exact immutable identity and re-reads after ambiguous insert acknowledgement.
- Source precision comes from the order snapshot. Target precision still comes from `getCurrencyMinorDigits` in `src/lib/commerce/currency-minor-units.ts`, which derives metadata from runtime `Intl.supportedValuesOf("currency")` / `Intl.NumberFormat`.
- `src/lib/commerce/format-minor-currency.ts` is a presentation formatter; it must not become the authority for source precision or currency release identity.
- Relevant test source exists in `tests/currency-conversion-writer.test.ts` and `tests/currency-conversion-idempotency-sqlite.test.ts`: exact retry, concurrent conflict, lost acknowledgement/readback, source precision mismatch, target precision mismatch, immutable rate snapshot, reporting-vs-settlement purpose, and no-replace behavior.
- These tests were not executed in this review. The source shows strong immutability/idempotency boundaries, but does not close the missing `currency_release_id` lineage from product/order to allocation, reward, reserve, FX and TAHAWY/read-model rows.

**Decision boundary:** keep this FX writer reporting/comparison-only. Do not enable settlement conversion, do not infer release identity from ISO currency code or minor digits, and do not replace runtime target precision until immutable release storage, activation authorization/writer, and end-to-end lineage propagation are implemented and verified together.


## 15. Current-head migration inventory refresh and effective-trigger history

A fresh GitHub directory listing at this branch head returned **241 SQL migration files** in `migrations/`. This supersedes the older 213-file count recorded in the 2026-11-14 source-reconciliation snapshot for purposes of current directory inventory. The 241 count is a file-list count, not proof that all 241 migrations have been applied to any deployed database.

A targeted second/third migration-body scan reviewed the order-state, early commission/Association immutability, stockout route, referral reserve, settlement snapshot, route-chain, and append-only families. It identified multiple generations of trigger replacement rather than one static trigger set.

### Replacement history directly confirmed

| Trigger family | Migration history | Reconciliation implication |
|---|---|---|
| `trg_order_status_transition_guard` | `0010_order_state_machine.sql` | Order state transition guard is an explicit lifecycle boundary. |
| `trg_association_pool_rewards_financial_facts_immutable` and `trg_association_pool_rewards_no_delete` | `0031_association_reward_ledger_immutable.sql` | Association ledger facts are protected from mutation/deletion. |
| `trg_association_reward_pool_cap`, `trg_association_reserve_pool_cap` | `0032_association_pool_conservation.sql` | Association pool and reserve caps are separate insert-side constraints. |
| `trg_referral_tree_reward_aggregate_share_cap_insert`, `trg_transaction_referral_reward_aggregate_share_cap_insert`, update variants | created in `0103_referral_rewards_share_pool_conservation.sql`; dropped/replaced in `0123_referral_reserve_net_pool_conservation.sql` | Earlier caps were replaced by net-pool conservation/reclassification guards. Do not count both generations as simultaneously effective. |
| `trg_budget_surplus_referral_cap` | created in `0104_budget_surplus_referral_share_conservation.sql`; dropped/replaced in `0123_referral_reserve_net_pool_conservation.sql` | Surplus cap semantics must be read from the later migration. |
| `trg_stockout_notification_identity_immutable`, `trg_stockout_notification_no_delete` | created in `0118_stockout_notifications_are_append_only.sql`; dropped/recreated in `0119_scope_notification_audit_guards.sql` | The effective trigger definition is the scoped 0119 version, not the original 0118 definition. |
| `trg_referral_tree_reward_identity_immutable`, `trg_transaction_referral_reward_identity_immutable` | created in `0131_referral_reward_attribution_immutable.sql`; dropped/recreated in `0132_referral_reward_attribution_immutable_after_settlement.sql` | Attribution immutability changed to account for post-settlement state. |
| `trg_commission_referral_settlement_attribution_snapshot_valid` | created in `0136_referral_settlement_attribution_snapshot_json_contract.sql`; dropped/recreated in `0137_referral_settlement_role_evidence_snapshot_v2.sql`, then again in `0139_referral_settlement_ancestry_snapshot_evidence_guard.sql` | Current validation incorporates the later role and ancestry evidence contract. |
| `trg_commission_referral_settlement_seller_ancestry_snapshot_valid` | created in `0144_referral_settlement_seller_ancestry_snapshot_guard.sql`; dropped/recreated in `0145_referral_settlement_multi_merchant_ancestry_guard.sql` | Multi-merchant ancestry supersedes the earlier single-seller snapshot form. |
| Route final-attempt hide triggers | `0146_stockout_route_chains_and_order_snapshots.sql` drops and recreates `trg_stockout_route_hide_requires_final_notified_attempt` and `trg_stockout_final_route_hides_origin_product` after introducing route chains/snapshots | Route-chain evidence changes the final-route visibility guard contract. |

### Additional effective families identified

- Order and product ownership: `0010`, `0011`, `0013`.
- Reserve lifecycle/reversal/identity: `0014`–`0017`, `0029`, `0033`, `0036`.
- Currency conversion identity/rate snapshots: `0018`–`0027`.
- Allocation and Association immutability/conservation: `0030`–`0039`.
- Stockout notification, route sequence, identity, year/fulfilled-sales, final attempt and order evidence: `0108`–`0120`.
- Referral settlement idempotency, attribution/role/ancestry snapshots, beneficiary cohorts and audit commit: `0134`–`0145`.
- Route chains, hops, order snapshots and fulfillment evidence: `0146`–`0147`.

### Limits of this inventory

- This pass did **not** fetch and replay every one of the 241 migration bodies in a single exhaustive migration-order interpreter.
- It did not establish the production-applied migration ledger or prove deployed database state.
- SQL regex landmarks are useful for locating CREATE/DROP statements but are not a substitute for parsing SQLite trigger bodies and their full DML side effects.
- Duplicate numeric prefixes are present (e.g. 0116, 0117, 0118, 0119, 0122, 0123, 0221 and 0222). The repository's authoritative migration runner ordering must be inspected before inferring chronological effective state from lexical filenames.
- Therefore, this is a **current-head inventory refresh plus verified replacement samples**, not yet a closed effective-trigger register.

## 16. Next bounded review

Continue with the financial migration families after 0147, then the 016x–017x no-replace/restock/entitlement guards, and finally the 020x–0235 AI/canonical-identity/product-creation families. For each migration, record exact file identity, CREATE/DROP/rebuild operations, trigger body read/write tables, initiating command, test source, and whether the invariant is covered by an executed current-head CI run. Keep production-application status explicitly unknown unless the migration ledger is available.


## 17. Append-only and entitlement trigger families — expanded current-head sample

Current-head bodies were also fetched for migrations `0155`, `0161`–`0168`, `0171`, `0172`, `0174`, `0178`, `0202` and `0225`.

Key findings:

- `0155_transaction_referral_excludes_terminal_executor.sql` adds a settlement beneficiary guard excluding the terminal executor. This is a settlement-level attribution constraint and complements route participant snapshots.
- `0161_referral_tree_path_contributions_no_replace.sql` and `0162_transaction_referral_route_participants_no_replace.sql` protect vertical path and horizontal route-role evidence from SQLite REPLACE semantics.
- `0163_referral_settlement_ledger_no_replace.sql` protects settlement headers and reserve reclassification facts.
- `0164_financial_ledgers_no_replace.sql` protects commission allocations, Association pool rewards, commission reserves, Budget Surplus, Association TAHAWY, TAHAWY aggregation book, settlement audit, vertical rewards and horizontal rewards.
- `0165_tahawy_component_and_surplus_no_replace.sql` protects commission component accruals and TAHAWY Budget Surplus entries.
- `0166_referral_and_stockout_evidence_no_replace.sql` protects referral codes/edges and stockout route, order-intent, fulfillment, chain, hop, legacy-link, snapshot and notification evidence, plus canonical identity events.
- `0167_association_eligibility_evidence_no_replace.sql` protects merchant Association membership and canonical product identity.
- `0168_fx_and_owner_policy_ledgers_no_replace.sql` protects FX rate/conversion, gold reference price/conversion and owner policy/audit ledgers.
- `0171_commission_allocation_current_policy_admission.sql` guards new commission allocations against the current policy version. This does not rewrite historical allocations.
- `0172_product_inventory_restock_events.sql` owns the restock event table and validates, applies, freezes and protects event rows.
- `0174_stockout_horizontal_entitlement_epoch_cap.sql` creates the entitlement table, applies the per-epoch cap, creates entitlement from transaction reward insertion, and protects entitlement immutability/no-replace.
- `0178_horizontal_entitlement_required_for_settlement_commit.sql` requires exact horizontal entitlement evidence before settlement commit.
- `0202_stockout_route_hop_requires_three_fulfilled_sales.sql` enforces the three fulfilled-sales threshold at route-hop insertion.

These guards span Attribution & Commission, Financial Ledger & Settlement, Route & Fulfillment, Inventory & Availability, Product & Catalog, Pricing & Currency and TAHAWY & Association. A future bounded-context extraction must preserve the cross-context trigger effects and the SQLite REPLACE protections.

## 18. Existing PDSE lineage artifacts — freshness gate

The branch already contains a more granular PDSE source-evidence system. Directly fetched current branch artifacts report:

- `schemas/pdse-p0a-financial-lineage-map.json`: 8 flows, 49 nodes, 33 edges, 16 distinct source-file references; status `audited_partial`.
- `schemas/pdse-domain-source-evidence-map.json`: 13 layers and 28 source-file records; status `audited_partial`.
- The source-evidence map pins `source_revision = 54affecbcbf85746c0f51195b845f01d71766610`, not the reviewed PR head.
- `scripts/verify-pdse-domain-source-evidence-map.mjs` validates every pinned source path and Git blob SHA against the repository snapshot. It will correctly report drift when mapped source files change.
- `scripts/verify-pdse-p0a-financial-lineage-map.mjs` validates P0-A flow/node/edge structure, evidence references, source line ranges, and non-authorizing policy flags.
- Package scripts expose `pdse:verify-source-map` and `pdse:verify-p0a-lineage`, but no execution of these scripts was performed in this review.

**Consequence:** do not treat the 28-file source map or 16-file P0-A subset as current-head verified until it is reconciled to the current HEAD and both repository-local validators run successfully. Updating hashes/revision without re-reading the mapped source would be invalid evidence. The existing maps remain useful as a baseline and gap register, not as a current verified source inventory.

## 19. Revised next action

The next work item is now **P0-A evidence-map refresh**, not another parallel hand-maintained list:

1. Compare each of the 28 pinned source files against current HEAD and classify unchanged, changed, removed or path-missing.
2. Re-read changed sources and correct line ranges/symbol descriptions and related P0-A edges.
3. Expand the map only where a newly confirmed writer, trigger, migration or consumer is absent.
4. Recompute exact Git blob SHAs and pin the current source revision only after the content review.
5. Run `bun run pdse:verify-source-map` and `bun run pdse:verify-p0a-lineage` in CI; record the exact commit and result.
6. Keep all authorization flags false. This refresh is evidence maintenance only and does not authorize writes, migrations, ownership transfer, production, merge or release.


## 20. PDSE source-map freshness reconciliation — reviewed and refreshed

All 28 source paths referenced by `schemas/pdse-domain-source-evidence-map.json` were fetched from the reviewed branch snapshot and compared against the map's pinned Git blob SHA values.

- **28/28 referenced paths were present.**
- **19/28 blob hashes were unchanged.**
- **9/28 blob hashes had changed** and were re-read before refreshing their evidence hashes:
  - `.circleci/config.yml`
  - `src/lib/api/commerce.functions.ts`
  - `src/lib/commerce/commission-tahawy.ts`
  - `src/lib/commerce/referral-settlement-writer.ts`
  - `tests/migration-historical-backfill.test.ts`
  - `tests/order-placement-idempotency.test.ts`
  - `src/routes/dashboard.tsx`
  - `src/routes/developer.tsx`
  - `src/routes/index.tsx`
- The changed source review confirmed the current 250bp TAHAWY arithmetic/split helper, the current order and settlement writer references, the historical migration-tail test coverage, current UI consumers, and the CircleCI verification steps.
- The nine current Git blob SHAs were written back to the source evidence map. Its `source_revision` now pins the exact reviewed parent commit `72b54f2b2936b36ba611f38104409348529e352c`.
- No source implementation, UI, migration, policy or test file was modified by this refresh.

**Validation boundary:** the source map's Git blob hashes were reconciled by direct GitHub file fetch. The repository-local validators `bun run pdse:verify-source-map` and `bun run pdse:verify-p0a-lineage` have not yet been executed locally in this session. The updated source map and P0-A map are queued for the current CircleCI run; only that exact-head CI result can establish validator execution success.

The source map remains `audited_partial`, and the P0-A financial lineage map remains `audited_partial`. Refreshing hashes does not turn partial coverage into complete ownership or financial-lineage proof.


## 21. Migration execution harness and CI validation contract

The current-head `scripts/test-d1-local.sh` was directly inspected.

- It creates a fresh isolated temporary D1 persistence directory for each invocation and deletes only that directory on exit.
- It hard-fails unless `wrangler.d1-test.jsonc` identifies `swenetr-d1-test-only`, uses the all-zero local placeholder database ID and points to `migrations/`.
- Every Wrangler D1 command is checked to include `--local`, the isolated `--persist-to` directory and the test-only config; `--remote` and `--preview` are explicitly rejected.
- It applies migrations twice to test idempotent migration-ledger behavior, lists applied migrations, queries `d1_migrations`, and checks every checked-in `migrations/[0-9]*_*.sql` filename is recorded.
- It then smoke-checks the actual migrated schema and selected commission, currency precision, referral, Association, owner-policy and trigger invariants.
- This is a local-only test harness; it does not inspect or mutate a production D1 database.

The CircleCI configuration includes PDSE source inventory generation, source-map verification, P0-A lineage verification, plan generation and plan/ledger verification. These are executable CI steps, not evidence that they have passed on the current head. The current branch's latest commit is awaiting its own CircleCI result.

**Migration-order evidence boundary:** the harness delegates application to Wrangler's D1 migration runner. The checked-in filenames and the test ledger are the evidence for applied migration identity; do not infer the effective trigger state from numeric prefixes alone. Duplicate prefixes require reviewing the actual runner ledger and the full CREATE/DROP/rebuild history. A complete current-head effective-trigger register still requires parsing all migration bodies in the runner's actual application order and reconciling every table/view rebuild and trigger replacement.


## 22. Association and TAHAWY bounded financial-writer review

The current-head Association/TAHAWY migration and test bodies were fetched and traced across both representations.

### Database-side constraints

- `0157_association_tahawy_reversal_requires_paired_controls.sql` blocks a first transition of an Association TAHAWY reward to `reversed` until a paired minor-unit + TAHAWY compensation workflow exists.
- `0158_association_seller_exclusion_guards.sql` requires a fulfilled order, distinct seller/recipient, active Association membership, verified canonical identity, recipient-owned active product, exact canonical identity match and matching allocation/order/currency/rule snapshot for both live and TAHAWY rewards.
- `0159_exact_association_tahawy_decimal_pool_sum.sql` replaces the aggregate cap triggers with digit-wise arbitrary-precision decimal summation. It avoids SQLite INTEGER/REAL coercion for TAHAWY values and checks both reward and Association-surplus inserts against the same allocation pool.
- `0167_association_eligibility_evidence_no_replace.sql` adds REPLACE-resistant protection for Association membership and canonical identity evidence.
- `0180_association_requires_in_stock_matching_product.sql` blocks both live and TAHAWY Association rewards unless the recipient's exact product is active, undeleted and in stock.
- `0181_tahawy_association_claim_locks_paired_projection.sql` requires a TAHAWY aggregation claim to match the exact held live-currency Association projection (merchant, allocation, order, currency, precision and amount); while that claim is active, the paired live reward cannot transition out of held.
- `0222_confirmed_duplicate_association_financial_hold.sql` blocks new Association rewards and surplus for missing/unverified canonical identity and duplicate-review cases that are unadjudicated, confirmed duplicate or insufficient evidence. Historical ledger facts are not rewritten.
- `0225` / `0226` provide a read-only, allocation-grain financial evidence view; 0226 replaces the first view with state/provenance-aware rows and explicitly distinguishes pool ceilings, paired TAHAWY accruals and consumption. It does not sum unlike units or coerce TAHAWY text to SQLite numeric types.
- `0227_tahawy_association_reversal_insert_guards.sql` also blocks inserting already-reversed Association TAHAWY rewards or component accruals and blocks unreviewed component-accrual reversal transitions.
- `0234_tahawy_aggregation_claim_merchant_only.sql` enforces merchant-only TAHAWY aggregation claims at the database boundary.

### Application and test evidence

- `src/lib/commerce/commission-tahawy.ts` calculates the 250bp commission in exact BigInt TAHAWY units, applies the 50/20/20/10 component split with deterministic largest-remainder apportionment, and asserts exact conservation.
- `src/lib/commerce/partial-ledger-reversal.ts` is a pure exact-decimal validation helper. Its own header explicitly says it does not persist, authorize or settle reversals; its release-ID field is provenance/equality context, not proof of registry membership.
- `tests/association-tahawy-pool-guard.test.ts` rebuilds an in-memory database by applying every migration filename in sorted order and exercises exact-product three-sale eligibility, in-stock matching, individual and aggregate pool caps, duplicate claims, and exact decimal arithmetic. The source was inspected; the test was not run manually in this review.
- `tests/partial-ledger-reversal.test.ts` exercises cumulative partial/full reversal limits, currency/precision/release-context mismatch, canonical decimal formatting and large BigInt values. Source inspected; no separate manual execution.

### Important fail-closed states

- `0169_gold_reference_settlement_fail_closed.sql` explicitly blocks gold-reference settlement conversions. Reporting/comparison does not imply settlement authorization.
- `0179_block_unverified_referral_reward_reversals.sql` blocks status-only referral reward cancellation/reversal until a reviewed compensating workflow exists.
- `0157` and `0227` similarly keep Association TAHAWY reversal fail-closed.
- These guards are intentional boundaries, not evidence that payout, bank transfer, or reversal settlement is implemented.

### Remaining precision-lineage gap

The partial reversal helper expects a currency-definition release identity, and TAHAWY aggregation summaries partition by source currency, minor digits and release identity. However, this does not close the previously identified end-to-end `currency_release_id` lineage gap from product/order through commission allocation, reward, reserve, FX and TAHAWY source rows. The helper's equality token must not be misrepresented as an authenticated currency-registry release.

## 23. Exact-head CI result for the evidence refresh

GitHub's combined commit status was re-read after CircleCI completed:

- Commit: `cd8e307f5cba6233c2e19e6fdb6c4ff679b01bab`
- Context: `ci/circleci: verify`
- Result: **success**
- CircleCI job: `https://app.circleci.com/workflow/42cca64d-4892-481c-904a-314aae37d1df/job/9bd9a3c1-1687-4ef9-80bf-d0c709fbab65`

The current `.circleci/config.yml` explicitly runs `bun run test`, `bun run test:d1:local`, `bun run pdse:inventory`, `bun run pdse:verify-source-map`, `bun run pdse:verify-p0a-lineage`, PDSE plan artifact verification, dispatch readiness, synchronization and synchronization verification. The successful status on this exact commit therefore confirms that the configured CircleCI verify job completed successfully, including those configured commands.

This is CI evidence for commit `cd8e307`, not a claim that every unexecuted local manual review step or every production database migration state has been independently inspected. PR #77 remains Draft and unmerged.


## 24. P0-A Association lineage expansion

The canonical PDSE source evidence map and P0-A financial lineage map were expanded with the Association/TAHAWY controls reviewed in section 22.

- Added 9 migration source records: `0159`, `0180`, `0181`, `0221`, `0222`, `0225`, `0226`, `0227`, and `0234`.
- Added the corresponding records to their reciprocal domain-layer source lists, with exact Git blob SHAs captured from the reviewed branch.
- Added flow `P0A-ASSOCIATION-PAIRED-LEDGER-CONSERVATION` with 13 source-backed nodes and 13 evidence edges. It maps the application reward writer, exact TAHAWY split helper, database eligibility/conservation/claim/duplicate/reversal guards, read-only evidence views, and the two existing test sources.
- The flow deliberately labels migration-tail replay-only coverage as `partial_coverage`; it does not imply every mapped view or trigger has a dedicated assertion.
- The two maps remain `audited_partial` and all write/implementation/migration/production authorization flags remain false.

A separate structural reconciliation was performed against the fetched JSON artifacts: 37 source-file records, 13 reciprocal layers, 9 P0-A flows, 62 nodes and 46 edges; no structural reference, source-file-set, layer-reciprocity or required migration-to-test-edge inconsistencies were found in that check. This is a model-side structural check, not a substitute for the repository's own Bun validators.

The exact-head CircleCI result for `cd8e307` is successful (section 23). The newer map-expansion commit `ed85bb737c3c20878baf7bd3281da9c851558ecf` has its own CircleCI verification pending; do not transfer the prior success to this newer commit.


## 25. Currency and FX migration lineage — current-head findings

The FX and currency-related migration bodies `0018`, `0019`, `0021`, `0022`, `0023`, `0025`, `0027`, `0050`, `0052`, `0074`, `0170`, `0183` and `0184` were fetched and inspected.

- `0018` creates immutable `exchange_rate_snapshots` and `currency_conversions`, with source/target currency, amount, minor digits, rate snapshot, rounding rule and conversion-rule version. Its triggers protect snapshot/conversion mutation and check conversion-to-rate consistency.
- `0021` validates FX/gold timestamp ordering and same-currency identity-rate snapshots; `0022` rejects duplicate logical conversion identity and requires identity-rate evidence; `0023` admits only the supported conversion rule version.
- `0019` creates gold-reference price/conversion snapshots as a valuation bridge. It is not proof of physical-gold settlement. `0025` enforces same-currency identity; `0027` caps gold timestamp precision at milliseconds.
- `0050` validates only uppercase three-letter currency-code shape for product/order/allocation writes. It does not establish that a currency is supported by an authoritative definition registry.
- `0052` blocks settlement-purpose FX conversion rows. `0169` independently blocks gold-reference settlement conversions. These remain fail-closed.
- `0074` requires TAHAWY claim FX metadata to match the exact source currency, rate source and effective timestamp of the referenced rate snapshot.
- `0170` caps FX timestamps at millisecond precision.
- `0183` adds nullable immutable `source_minor_digits` to selected reward ledgers; historical rows remain NULL when their creation-time precision was not persisted.
- `0184` adds nullable `currency_minor_digits` to products/orders and immutable precision snapshots. Its migration comments and guards explicitly leave non-EGP currencies NULL until a reviewed currency-definition registry can establish precision and release provenance. EGP backfill to 2 digits is based on the existing EGP-only product writer contract.

### Confirmed gap, not an implementation request

The current schema carries currency codes, some source/target minor-digit snapshots, exchange-rate snapshot IDs, conversion-rule versions and TAHAWY source-context fields. The reviewed migration set does **not** establish a persisted, authenticated currency-definition release ID from product creation through order snapshot, commission allocation, referral/Association reward, reserve/surplus, FX conversion and TAHAWY aggregation.

The pure partial-reversal helper's `currencyDefinitionReleaseId` equality check is not a registry lookup or proof of trusted release membership. Do not infer a release identity from ISO code, minor digits, or an FX rate snapshot ID.

### Migration and test harness evidence

`scripts/test-d1-local.sh` was added to the source evidence map as a test-source record. It applies every checked-in migration twice to a fresh local-only D1 database, checks the local migration ledger contains every migration filename, and smoke-checks product/order precision columns and selected triggers. It is not a production database check and does not assert every FX/gold trigger body.

## 26. P0-A FX lineage expansion

The canonical source map now contains 49 file records, including 11 currency/FX migration records and the local D1 migration harness. The P0-A `P0A-FX-REPORTING-CONVERSION` flow now includes 17 nodes and 13 edges, mapping the reporting API/writer, FX and gold migration families, settlement fail-closed guard, TAHAWY FX snapshot consistency guard, and local D1 harness evidence.

The flow retains explicit unverified gaps for independent source/target currency-definition release IDs and a verified FX UI consumer. Migration-to-harness edges are `partial_coverage`: the harness proves migration application and selected schema assertions, not every trigger's full semantics.

A model-side structural check after the expansion found 49 source records, 9 flows, 74 nodes and 57 edges, with no source-set, layer-reciprocity, node-layer or edge-reference inconsistencies. The maps remain `audited_partial`; this structural check is not the repository Bun validator.

The latest map commit is `e84a7b31cf98098d301fb2b67cbeb0554bc025f1`; its CircleCI result must be checked independently. Earlier success for `cd8e307` does not certify the expanded maps.


## 27. Currency precision read-display lineage — storefront, merchant and owner surfaces

The read-side review now traces the three requested UI surfaces to their API/query inputs and shared presentation helper. The source-backed flow is recorded separately as `P0A-CURRENCY-PRECISION-READ-DISPLAY`; it is deliberately not treated as an FX-conversion UI flow.

### Storefront

- `src/lib/api/commerce.functions.ts:189-191` exposes `listProducts` by delegating to `listPublicCatalogOffers`.
- `src/lib/commerce/catalog-queries.ts:23-30` selects `price_minor`, `currency`, and `currency_minor_digits` from active, non-deleted products.
- `src/routes/index.tsx:752-755` formats the product-card amount using the exact currency and precision fields returned by the product DTO. Lines 987-990 repeat the same contract for the selected product in the order-request modal.
- The inspected storefront displays the listed transaction currency. It does not currently display a home-currency equivalent or call the FX reporting conversion endpoint.

### Merchant dashboard

- `src/lib/api/commerce.functions.ts:1317-1323` authenticates the merchant and delegates to `getMerchantDashboardReadModel`.
- `src/lib/commerce/merchant-dashboard-queries.ts:87-181` projects product and order currency precision and accumulates completed sales by the pair `(currency, currency_minor_digits)`, preserving exact aggregate minor-unit text.
- `src/routes/dashboard.tsx:573-575` formats each sales aggregate independently by currency and precision. Lines 785-790 display inventory price using the product's stored currency and precision.
- The product edit form at lines 790 onward is labelled in EGP and converts major units at two digits. This is consistent with the current create/update API contract: `src/lib/api/commerce.functions.ts:224-230` and `352-380` explicitly derive two-digit EGP precision and constrain updates to EGP. It is not a generic multi-currency editing control; no change is made to that contract in this read-side review.
- Sales are grouped rather than summed across unlike currencies or precision contexts. This is the correct display boundary for the current read model.

### Owner/developer Budget Surplus

- `src/lib/api/commerce.functions.ts:1981-1998` gates the read to the owner and joins each Budget Surplus entry to its source order to obtain `currency_minor_digits`. Lifetime totals are aggregated separately by currency, bucket and precision; TAHAWY amounts remain exact decimal text.
- `src/routes/developer.tsx:50-52` delegates ordinary minor-unit formatting to the shared formatter. Lines 292-294 display each total with its currency and precision; lines 328 onward format individual ledger entries using the same metadata.
- This is original-currency ledger presentation. It does not convert the Budget Surplus balance or authorize settlement, payout or bank transfer.

### Shared precision and formatting boundary

- `src/lib/commerce/format-minor-currency.ts` formats integer minor units only when an explicit precision from 0 through 4 is supplied; missing/invalid precision returns `null`. The exact-text formatter uses BigInt for nonnegative amounts and preserves aggregate values beyond JavaScript's safe-integer range.
- `src/lib/commerce/currency-minor-units.ts:18-55` is a separate runtime Intl metadata helper used by conversion logic. It is not wired to the pure currency-definition resolver and is not an authoritative, versioned currency-definition source or the precision source used by the three UI display paths above.
- The UI formatter is presentation-only: it receives numeric precision from the read model and does not authenticate a currency-definition release. Its three-letter syntax check is not registry-membership proof; Intl formatting errors are caught and return `null`. Current product creation/update writes are EGP-only, while legacy/future currency rows remain subject to their stored precision and validation boundaries.
- The regular and exact formatters now share the persisted 0..4 precision bound. Nonnegative safe-integer amounts use the BigInt exact formatter, avoiding loss of minor digits when dividing a large safe integer by 10^digits.

### FX consumer finding

The storefront, merchant dashboard and owner Budget Surplus screens are now mapped as currency-precision display consumers, **not** as FX-converted reporting consumers. The existing `fx-ui-gap` in `P0A-FX-REPORTING-CONVERSION` therefore remains open: no verified UI route was found that invokes `createOrderReportingConversion` or renders its converted target amount. The separate read-display flow must not be used to close that gap.

### Evidence-map update and validation boundary

- The source evidence map now contains 59 file records and pins the reviewed source snapshot `e7cfd134061295f55d66cbc6869b7978bed3c895`. In addition to the UI/query sources, it indexes the shared formatter and tests, the pure currency-definition resolver and its tests, and the offline review-candidate parser and tests.
- The P0-A map now contains 10 flows, 89 nodes and 71 edges. The new read-display flow contains 15 nodes (14 source-backed nodes plus one unverified route-integration gap) and 14 edges, with both the currency-definition release gap and missing dedicated display-test coverage retained explicitly. Its node kinds and edge metadata were aligned to the repository validator's declared schema.
- The latest source-map and P0-A map updates were committed as `932a2b64f82827c1299cd8a2150b4f01631ece87` and `89d1c8eea8d015a5684ed878192d78b2995c3db1`. The only runtime-code change in this slice is defensive formatting behavior; no financial writer, migration, order/ledger data, commission policy or persisted money snapshot was changed.
- These counts and references are a model-side structural inventory. Repository-local Bun validators have not been run manually in this session; the exact current-head CircleCI verify result remains the authority for configured validation.
- This work does not establish operational DB-backed currency-definition releases, writer/read-model release-ID propagation, an FX quote provider, a home-currency UI consumer, or permission for settlement conversion. The maps remain `audited_partial`; PR #77 remains Draft and unmerged.


### 27.1 Source-map reciprocity repair

A follow-up structural reconciliation found seven pre-existing reciprocal layer-index omissions in the source evidence map. The file records already assigned these files to the following layers, but the corresponding layer `source_file_ids` lists did not include them: `CI-CIRCLECI/L11`, `TEST-CURRENCY-MINOR/L3`, `TEST-TAHAWY-CURRENCY/L3,L7`, `TEST-FULFILLMENT-RECOVERY/L4,L6`, and `TEST-PARTIAL-REVERSAL/L6`. The reciprocal lists have now been repaired without changing any file's layer assignment, source scope, or authorization status. The read-display P0-A flow was also adjusted to use only the node kinds accepted by the checked-in validator; the shared formatter remains indexed in the source map, while the UI nodes themselves record their direct formatter call sites.


### 27.2 Read-display test coverage boundary

A deeper test-file inspection corrected the initial evidence index: dedicated read-model and storefront contract tests already exist and are now indexed in the source map and P0-A flow.

- `tests/merchant-dashboard-queries.test.ts:5-66` verifies that completed sales are grouped separately by currency and precision, uses decimal-text/BigInt accumulation, and pages the source rows. Its SQLite integration case at lines 250-294 exercises the owner-scoped read model and exact large totals. This is real query-level coverage, not a React route render test.
- `tests/public-catalog-currency-precision-contract.test.ts:5-21` verifies that the public catalog DTO carries `currency_minor_digits` through to the storefront model and that the storefront calls the shared formatter. This is a source-contract test, not rendered-component coverage.
- `tests/format-minor-currency.test.ts` now exercises the shared display formatter directly (section 27.3).
- `tests/budget-surplus-ledger.test.ts` exercises ledger allocation, currency matching, immutability and amount safety. It does not render or assert the owner Budget Surplus UI's precision label.
- `tests/currency-minor-units.test.ts` verifies runtime Intl metadata for USD, EGP, JPY and KWD. It does not authenticate a versioned release or test UI rendering.

Accordingly, the P0-A read-display flow now links the merchant query tests and storefront contract tests instead of marking those behaviors as wholly untested. The remaining `currency-read-display-test-gap` is narrower: no rendered-route integration coverage was verified for the storefront, merchant dashboard or owner Budget Surplus presentation, and the owner UI precision rendering is not covered by the ledger tests. All these files were inspected, but no local manual test execution was performed.

### 27.3 Shared formatter hardening and unit tests

The read-side review exposed two concrete issues in the shared presentation helper: the ordinary-number formatter accepted precision up to 6 while the exact formatter and persisted commerce precision contract are bounded at 4; and Intl construction/formatting exceptions could escape into a read-only React render. The shared helper now uses one 0..4 maximum for both paths and returns `null` when Intl formatting fails, preserving the UI's existing unavailable-value fallback rather than throwing. No currency is guessed and no amount, ledger, order, commission or snapshot is rewritten.

The existing `tests/format-minor-currency.test.ts` was expanded to cover EGP (2 digits), JPY (0), KWD (3), null/undefined precision, the 0..4 bound, unsafe/non-integer inputs, malformed codes, invalid locale handling, and exact BigInt formatting beyond JavaScript's safe-integer range. The test file is now indexed in the source evidence map and linked to the new P0-A read-display flow. These are formatter unit tests only: the route-level integration gap remains explicitly open, as does any authenticated currency-definition release lineage.

Implementation commits: `5b1a0cb29072e845ed96dabfc153352d9fcdf75a` (precision bound and Intl fail-closed handling), `68aa8f73abeb46c1ff40cee6258b902efaf54e32` (exact decimal validation), and `2fb09d8921db01e8cfb04cb6b99a9795873bcfef` (BigInt exact display for nonnegative safe-integer minor amounts). Formatter test updates: `47bcbbdf16f19747430673a56c78a5f0376b41e1` and `e7cfd134061295f55d66cbc6869b7978bed3c895`. The test suite has not been run manually in this session; the latest exact-head CircleCI result is recorded separately below.


### 27.4 Currency-definition registry foundation — pure, not operationally wired

The repository already contains a meaningful registry foundation, so the gap must be described precisely rather than as “no registry code exists”:

- `src/lib/commerce/currency-definition-registry.ts` provides strict pure resolvers for active and historical currency definitions from a caller-supplied immutable snapshot. It validates release IDs, source artifact SHA-256/publication date, currency/numeric codes, 0..4 minor digits, purpose eligibility, approval events, activation/deactivation ordering, retirement and historical release identity. Its module header explicitly states that it has no database access, snapshot loader, seed data or activation side effect and is not yet wired to product/order writers.
- `tests/currency-definition-registry.test.ts` exercises active/historical resolution, distinct releases with identical currency/exponent values, purpose eligibility, approval/activation and fail-closed cases. These tests prove pure resolver behavior, not persistence or end-to-end money-record lineage.
- `src/lib/commerce/currency-definition-candidate.ts` parses an offline ISO 4217 List One review manifest. Its output is explicitly `candidate_review_only_not_operational`; it cannot produce an operational registry snapshot, release ID, purpose eligibility or activation. `tests/currency-definition-candidate.test.ts` asserts release creation, database seeding, activation and commercial currency enablement remain false.
- The migration inventory contains currency/FX snapshot and precision migrations but no persisted currency-definition registry/release/event tables. The current product/order/read-model records therefore still carry currency code and numeric minor digits without an authenticated release ID. The FX writer obtains target precision from the runtime Intl helper; it does not resolve an activated registry release.

The correct architectural state is therefore: **pure release resolver and offline candidate review exist; trusted DB loading/persistence, owner-approved activation workflow, writer/read-model integration and immutable release-ID propagation do not yet have verified runtime implementation**. Keep the release-ID gaps open. Do not seed, activate, authorize new currencies, or change transaction-currency policy as part of this review.


### 27.5 Currency-definition source and test inventory reconciliation

The source-evidence map now indexes the pure registry resolver and review-candidate parser plus their test files. This closes a documentation/indexing omission, not the operational lineage gap: the resolver has no database loader or persisted registry tables, the candidate parser remains explicitly review-only, and the commerce product/order/FX writers do not carry or resolve release IDs. The source map contains 59 records; its layer/source reciprocity and P0-A flow source-reference checks were reconciled after these additions. The repository's own Bun validators and full test suite are validated only by CircleCI on the exact current PR head, not by this model-side structural check.


### 27.6 Signed minor-unit formatting — exact negative path

A focused follow-up to the read-display review found that the shared formatter used the BigInt exact path only for nonnegative amounts. Negative amounts were divided through JavaScript Number before Intl formatting, creating an avoidable floating-point boundary in a financial display helper. The exact decimal-text formatter also rejected all signed values, so aggregate-style negative text could not use the same exact path.

- `formatMinorCurrency` now routes every safe-integer amount, positive or negative, through the exact BigInt formatter; no Number division is used for minor-unit conversion.
- `formatMinorCurrencyExact` accepts canonical signed integer text, rejects negative zero and malformed/leading-zero forms, formats the absolute BigInt amount, and preserves locale-specific negative sign/currency placement.
- BigInt has no negative-zero representation. For negative amounts smaller than one major unit, the formatter uses a negative one-unit Intl template and replaces its integer part with localized zero, preserving values such as -1 minor unit as a negative 0.01 / 0.001 amount.
- Unit tests now cover negative EGP minor units, negative JPY whole units, negative KWD subunit values, negative amounts beyond JavaScript's safe-integer range, and rejection of negative zero.
- Updated source blobs are recorded in the PDSE source map; the read-display P0-A formatter-test node now covers the expanded 54-line test file. The source map's reviewed source revision is `2ff55ace2c83bb99a6755352fe73742cac1b3fae`.

Implementation commits: `a12222fde0dc34269e5dae6bd646ce340019301c` and `ee70eb99ded0382d71993c78eee9e7a453e7e234`. Test commits: `383633bbd623a4359d832d8ddc530c35fc85c6a6` and `2ff55ace2c83bb99a6755352fe73742cac1b3fae`. Evidence-map updates: `4a0240eb3188f03059f40abd6dbaffbc262489ec` and `1ab231fb4f7757483f69138bce7644e2295b9ea1`.

No local Bun test was run in this session. CircleCI verification must be read from the exact latest PR head; earlier successful status on `9e92ad7` does not validate these subsequent commits. This is a presentation-helper correction only: no commission, order, reserve, ledger, FX settlement, currency policy, migration or persisted snapshot was changed. The maps remain `audited_partial`; PR #77 remains Draft and unmerged.


## 28. Legacy P0-A UI lineage reconciliation after read-display review

The focused section 27 review exposed stale earlier flow descriptions that had not been reconciled when the currency-aware read paths were introduced. The old flow records still described fixed two-digit storefront/dashboard formatting, one scalar merchant sales total, and owner Budget Surplus precision inferred from runtime metadata. Those descriptions no longer match the current source.

### Corrected current-head paths

- **Merchant sales KPI:** `getMerchantDashboard` authenticates the merchant and delegates at `src/lib/api/commerce.functions.ts:1317-1323`. `merchant-dashboard-queries.ts:85-181` pages fulfilled orders and accumulates exact decimal-text totals grouped by `(currency, currency_minor_digits)`. `dashboard.tsx:571-575` renders each group with `formatMinorCurrencyExact`. The two-digit `money()` helper at `dashboard.tsx:25-30` is used only for the hypothetical scenario calculator (e.g. lines 674-677), not for persisted sales KPIs. The remaining gap is the authenticated currency-definition release ID, not currency/precision grouping.
- **Public storefront:** `listProducts` delegates to the public catalog query at `commerce.functions.ts:189-191`; `catalog-queries.ts:23-30` projects `price_minor`, `currency`, and `currency_minor_digits`. Product-card display is `index.tsx:752-755`; selected-product display is `index.tsx:987-992`. Both use the shared precision-aware formatter. The catalog source-contract test verifies projection and formatter wiring, but does not render the React route.
- **Merchant inventory and orders:** the authenticated dashboard read model at `merchant-dashboard-queries.ts:85-128` projects product and order precision. The route uses the shared formatter for the receiving-product selector (`dashboard.tsx:613`), inventory price (`785`), and order total (`812`). The product-edit form remains explicitly EGP-only, matching the EGP-only create/update writer; it is not a multi-currency editor.
- **Owner Budget Surplus:** the owner-only API at `commerce.functions.ts:1981-2051` joins ledger entries to source orders for `currency_minor_digits` and pages totals grouped by currency, bucket and precision. The UI displays precision and formats totals at `developer.tsx:292-294`, with individual entries at `328`. This is original-currency ledger display, not FX conversion or payout authorization. The release-ID provenance gap remains open.

### PDSE corrections

The four legacy P0-A flows were corrected to use current source line ranges and actual query/formatter consumers:

- `P0A-MERCHANT-SALES-KPI`: removed the false fixed-two-digit sales formatter edge, added the currency-aware read query and exact grouped-total tests, and narrowed the gap to missing release identity.
- `P0A-PUBLIC-STOREFRONT-PRICE`: replaced stale fixed-two-digit display nodes with the actual card/modal formatter calls and linked the public-catalog precision contract test.
- `P0A-MERCHANT-INVENTORY-AND-ORDER-LIST`: mapped product/order precision projections and all three live UI consumers; added read-model test evidence.
- `P0A-OWNER-BUDGET-SURPLUS`: corrected the API/UI line ranges and recorded source-order precision grouping; the missing release identity remains explicit.

The source-evidence map remains at 59 file records and pins source snapshot `2ff55ace2c83bb99a6755352fe73742cac1b3fae`. The P0-A map now has 10 flows, 91 nodes and 73 edges. A model-side structural reconciliation confirmed reciprocal layer/file membership and valid source-file, node and edge references for all four corrected flows and the section 27 read-display flow. This is not a substitute for repository-local Bun validators.

No route, read-model, database, writer, money policy or persisted record was changed in this reconciliation. The remaining financial provenance gap is the same: product/order/allocation/reward/reserve/surplus and FX records do not yet carry a verified currency-definition release identity. No registry seed, activation, historical backfill or settlement permission is inferred or authorized.


## 29. Currency registry source-rights gate — official ISO/SIX review (2026-11-21)

The official source pages were rechecked to refine the open data-rights gate documented in `docs/CURRENCY-PRECISION-CONTRACT.md`:

- ISO's current ISO 4217 page identifies SIX Financial Information AG as Maintenance Agency and states that ISO permits free-of-charge use of its currency codes. The same page separately states that ISO publications/materials are copyright-protected: https://www.iso.org/iso-4217-currency-codes.html
- SIX's current standards page identifies SIX as the official Maintenance Agency and authoritative source for currency-code designations, says the current/historical lists are available online and free of charge, and links List One and List Three XML/XLS: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- DataHub's PDDL statement applies to its maintainers' own selection/formatting, while it explicitly leaves the underlying ISO 4217 lists' reuse licence unclear: https://datahub.io/core/currency-codes

The evidence supports free use of ISO currency-code values and identifies SIX as the authoritative maintenance source. It does not independently establish a right to reproduce or commercially redistribute the full SIX XML/XLS artifacts or every associated field/derived compilation. The technical review therefore does not claim that the full data licence is resolved. The exact field-level reuse basis, official-byte capture, SHA-256, parser validation, and owner review/activation remain distinct gates.

### Ordered consequence

1. Retain SIX List One as the authoritative source candidate; do not replace it with a secondary mirror.
2. Seek/record a field-level reuse basis for the intended commercial use, or have a narrower ISO-code-only approach plus a separately evidenced minor-unit precision source reviewed.
3. Capture and hash the exact official artifact bytes before generating a candidate manifest.
4. Only after those gates may the registry schema/seed/release workflow advance to owner review. No operational release ID, activation, extra transaction currency, legacy backfill or settlement conversion is authorized by this research.

The currency contract was updated with this source-rights checkpoint. The exact-head CircleCI result for the current documentation head must be checked independently; the preceding successful result on `474c7fa` does not validate the later PDSE and source-rights documentation commits.


## 30. Currency registry persistence contract refinement

The pure resolver in `src/lib/commerce/currency-definition-registry.ts` already models five immutable data families: release headers, release definitions, purpose policies, release review events, and purpose-scoped activation events. Its current event value types contain sequence/release/type/action/approval references but do not themselves carry actor, timestamp, reason or request identity. Those authorization/audit facts must be retained and enforced by the future persistence/write boundary; the pure resolver alone is not owner authorization.

The currency precision contract now records the corresponding DB design requirements:

- immutable release header and definition rows keyed by release ID and currency code;
- purpose-scoped eligibility for commerce transaction, reporting display, FX source display and FX target display;
- append-only owner review and purpose activation events, with activation tied to the exact approval event;
- actor/time/reason/idempotency evidence for every owner action, plus UPDATE/DELETE/REPLACE-resistant database controls;
- trusted primary-database snapshot loading with deterministic ordering and fail-closed validation;
- source-to-order-to-allocation/reward/reserve/surplus propagation, independent FX source/target release identities, and TAHAWY claim equality against source entitlement identity;
- preservation of legacy numeric precision with NULL release identity rather than fabricated historical backfill.

This remains a design contract only. No registry migration, seed, owner activation, writer cutover, new transaction-currency admission or settlement conversion was introduced. The exact source artifact and field-level commercial reuse basis remain upstream gates. The currency contract document was updated at commit `b89f59e9f2478eea768c8d6ccb9a780e395c4fcf`.


## 31. ISO List One repository artifact provenance audit

The repository already contains `data/reference/iso-4217/list-one.xml`; it is not accurate to describe the repository as having no candidate XML file. The file was added by commit `c260f15ba3888b2b72d1b28cfae3e0fed329d8bc` (`data(currency): add supplied ISO 4217 List One XML source`). Its Git blob SHA-1 is `1b8df1bec436592b955286d4e39c72518be9e444`, decoded text length is 47,475 characters, UTF-8 byte length is 47,491, and its XML publication attribute is `2026-09-17`.

At review time, the repository XML matched the `unitsml/iso4217` `raw/list-one.xml` mirror byte-for-byte at the decoded-text level. This confirms mirror equivalence, not direct official SIX response provenance. The official SIX XML endpoint could not be read by the current web reader because it serves `application/xml`; no official response headers/body hash or direct byte comparison was captured. The candidate parser's test fixture uses an all-`a` placeholder SHA-256 and does not independently open/hash the XML path. The parser is therefore a strict manifest-data validator, not yet a source-artifact verifier.

The currency contract now distinguishes the repository candidate artifact from a verified official artifact and requires a deterministic byte-level verifier (actual SHA-256, byte length, publication date and row reconciliation), separate official-response capture/comparison, and field-level reuse review before owner approval. The artifact remains non-operational; no registry seed, activation or currency admission follows from this discovery. The contract update is commit `8c3630be2eafeacc55ec3dd1a2949bc7767dc0e8`.


## 32. ISO candidate artifact verification pipeline and CI invocation correction

A deeper read of the existing CircleCI workflow found that the repository already had an offline artifact-verification pipeline which was not represented accurately in section 31:

- `scripts/validate-iso4217-list-one.py` reads the actual XML bytes, computes SHA-256 and byte length, validates the expected digest and publication date, rejects DTD/entity declarations, parses the XML, checks row structure and repeated-code/numeric-code conflicts, and generates a review-only manifest.
- CircleCI pins SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`, byte length 47,491 and publication date `2026-09-17` for `data/reference/iso-4217/list-one.xml`.
- `scripts/test-currency-review-manifest-adapter.ts` consumes that generated manifest, runs the strict typed candidate parser, rechecks artifact path/hash/length/date and EGP numeric code 818/minor exponent 2, and writes a normalized non-operational candidate JSON. The generated manifest and normalized candidate are CI artifacts, not committed registry releases or DB seeds.
- The placeholder SHA in `tests/currency-definition-candidate.test.ts` is only a unit-test fixture; it is not the live provenance check.

**Concrete CI defect found and fixed:** the adapter requires two positional paths (input manifest and output candidate), but CircleCI passed only the input manifest. The command now passes `artifacts/currency/list-one-review-candidate.json` as the second argument and stores the normalized candidate as a distinct CI artifact. This fixes the existing command contract without creating or activating a currency release.

The PDSE source map now indexes the XML as a `reference_artifact_candidate`, the Python validator and regression tests, the Bun manifest adapter, and the CircleCI verification path. The P0-A currency registry flow now distinguishes verified repository-byte hashing/normalization from the still-open direct SIX source-origin and field-level commercial reuse gates. The previous fingerprint-gap node was removed because that check already exists in CI; the official-origin, reuse-rights, DB persistence, owner approval and writer-propagation gaps remain.

The corrected CircleCI config commit is `7380c101df9d3933dcb9c5a28387f33fd68c4cf4`. This current-head configuration still requires a fresh exact-head CircleCI result after the additional PDSE/test updates; no CI success is inferred from the earlier head.


## 33. Exact-head CircleCI verification — 2026-11-21 21:33 UTC

GitHub PR #77 currently points to head `d83845b5b369e8a723b37478861092bd9039b647`. The combined commit status for that exact SHA reports `ci/circleci: verify = success` (job: https://app.circleci.com/workflow/cc397c04-fb67-4e07-a9d7-a5e8d9aae68d/job/724197b4-712a-478f-920e-73805ce83171). This is the first exact-head success recorded after the ISO artifact-adapter invocation correction and the subsequent PDSE schema/test updates. It validates the configured CircleCI verify workflow on this head; it does not establish official SIX response provenance, commercial redistribution rights, registry persistence/owner authorization, or a production currency release.

PR #77 remains Draft and unmerged. No release, deployment or production data change is authorized.


## 34. Storefront, merchant and owner currency read-side reconciliation

The current read-side chain was re-fetched at the exact branch head and checked from API/query DTO through formatter to rendered route:

### Public storefront

- `listProducts` delegates to the public catalog query; `src/lib/commerce/catalog-queries.ts` selects product `price_minor`, `currency` and `currency_minor_digits` from active products.
- `src/routes/index.tsx` uses the shared `formatMinorCurrency` helper for both the product card (lines 752–755) and selected-product order modal (lines 987–990). Unknown/null precision renders an explicit “price unavailable — currency precision unknown” state; no two-digit fallback is applied.
- This is display of the merchant's stored product price. It does not add the SWENETR commission or perform FX conversion.

### Merchant dashboard

- The authenticated `getMerchantDashboard` endpoint delegates to `getMerchantDashboardReadModel`; product and order DTOs return the stored precision snapshot.
- The read model accumulates completed sales as exact decimal-text minor units and groups by `(currency, currency_minor_digits)`; the UI renders each group with `formatMinorCurrencyExact` (dashboard lines 573–575). Product inventory, referral candidates and order totals use the same stored precision and fail closed to an explicit unknown-precision label.
- The decision calculator is a separate explicitly EGP-labelled scenario, not a persisted multi-currency report. Its local `money` helper assumes 2 digits only within that EGP-only hypothetical calculator; it is not used to render stored product/order/ledger data.

### Owner/developer ledger

- `getOwnerBudgetSurplusLedger` is first-primary and owner-authorized. It joins each Budget Surplus entry to its originating allocation/order and obtains `currency_minor_digits` from that order; lifetime totals are accumulated from decimal text by `(currency, bucket_key, currency_minor_digits)`.
- `src/routes/developer.tsx` displays the precision column and formats totals/detail rows using the shared formatter. Missing precision is explicitly labelled unknown. TAHAWY entries remain exact decimal text and are not passed through the live-currency formatter.

### Shared formatter and precision authority boundary

- `formatMinorCurrency` / `formatMinorCurrencyExact` accept only integer minor-unit values with explicit 0..4 digits and a three-letter currency code; invalid/null precision returns null. BigInt handles exact integer amounts; Intl is used only for locale/currency presentation and localized digits/symbols.
- `getCurrencyMinorDigits` in `currency-minor-units.ts` obtains digits from the runtime ICU/Intl currency registry. It is not a versioned SWENETR currency-definition registry and cannot supply a release ID. It must not be treated as the future authoritative source for newly admitted transaction currencies.

### Concrete remaining limitation

None of the inspected product/order/merchant-sales/owner-surplus read DTOs exposes `currency_definition_release_id`; the current merchant and owner aggregate keys therefore use currency plus numeric precision (and bucket for owner totals). This is consistent with the current schema, which has no persisted release identity. Once release IDs are introduced, every source row and aggregate must carry and group by the exact release ID as well; equal currency codes and digit counts from different definition releases must not be merged. No read model may infer a release ID from ISO code, precision digits, Intl/ICU or an FX rate snapshot.

### FX display consumer status

The `createOrderReportingConversion` API action delegates to the immutable conversion writer, but the inspected storefront, merchant dashboard and owner/developer routes do not render an FX conversion result. Therefore the FX UI consumer mapping remains open; the presence of a conversion API is not evidence of an active UI consumer. The current product-price displays are not FX comparisons. Commission reports remain outside FX conversion, and the settlement conversion guard remains unchanged.

No route or financial writer was changed in this read-side review. The PDSE P0-A read-display flow already contains the core storefront, merchant and owner chain; its release-ID gap and rendered-route integration-test gap remain explicit. The FX reporting flow's UI gap remains open.


## 35. Precision producer and FX target boundary — follow-through

The server-side precision producer was traced as well as the display consumers:

- Product creation and product update call `getCurrencyMinorDigits("EGP")` and convert the entered EGP major-unit price to minor units. The current commerce write path is explicitly EGP-only; this does not admit other transaction currencies.
- `getCurrencyMinorDigits` resolves EGP precision from the deployed runtime's Intl/ICU currency registry and fails closed if the runtime cannot provide it. It is not a versioned SWENETR currency-definition release and cannot populate a release identity. For the currently fixed EGP-only writer path this is the existing precision source, but it is not a valid admission mechanism for future non-EGP currencies.
- `createOrderReportingConversion` reads the fulfilled order's stored source `currency_minor_digits` and resolves target digits using `getCurrencyMinorDigits(snapshot.target_currency)`, then delegates to the immutable conversion writer. Thus the conversion source precision is the order snapshot; target precision is runtime ICU/Intl. The conversion record currently lacks independent source and target currency-definition release IDs. This is reporting/display conversion only; the database guard against settlement-purpose conversion remains in force.

The future registry cutover must replace runtime precision resolution at the product writer and FX target boundary with purpose-scoped, owner-approved release resolution. Existing order precision remains immutable; historical rows with unknown release identity must not be retroactively assigned a release ID.


## 36. Customer order-history currency consumer added to lineage

A complete branch-tree route scan found another persisted-currency UI consumer omitted from the initial three-surface review: `src/routes/orders.tsx`. The customer workspace displays both unit price and order total using `formatMinorCurrency(order.unit_price_minor/order.total_minor, order.currency, order.currency_minor_digits)`; unknown precision renders an explicit unavailable label. Its server path is `getMyCustomerOrders` (first-primary authenticated customer session) → `listCustomerOrders` (ownership predicate `orders.customer_user_id = ?`, returns order currency/precision snapshots) → customer order cards. The query tests are `tests/customer-order-queries.test.ts`.

The PDSE source map now indexes the customer order query, its test source and the rendered route. The P0-A currency read-display flow now includes API → query → UI → formatter-test lineage. This customer DTO also lacks `currency_definition_release_id`; the release-identity gap therefore applies to customer history as well. Query ownership and projection tests are mapped, but a rendered customer-route integration test is not established.

The same route-tree scan found no additional route rendering FX conversion results. `src/routes/ai.tsx` formats numeric currency fields in stored AI task results using the accompanying currency/precision values, but this remains a separate generic task-result projection rather than a verified reporting-FX consumer; do not treat it as evidence that a conversion screen exists.


## 37. Exact-head CI verification after customer-order lineage update

PR #77 head `c5dc33e41ca5e5d1767d5c7984777cd2874f223a` reports `ci/circleci: verify = success` on the exact current head (job: https://app.circleci.com/workflow/a0c4acce-dd72-490a-962b-6ca2ee3f577e/job/9e598369-ec5a-4b3f-ab32-340190f66132). This verifies the configured workflow after the customer-order currency consumer, source-map records, P0-A lineage nodes and associated structural test assertions were added. No local Bun run is claimed. PR #77 remains Draft and unmerged.


## 38. AI task-result currency formatter alignment

The full route-tree review also identified the AI workspace's generic task-result money projection. Its formatter previously duplicated amount conversion using JavaScript `Number` division, allowed precision through 6 digits (while the persisted commerce contract is 0..4), and fell back to a decimal string after Intl errors. That created a second precision/presentation contract and could lose low-order minor units for large safe integers.

The AI formatter now delegates to `formatMinorCurrency`, which uses exact BigInt-based minor-unit formatting, the shared 0..4 precision bound, strict currency-code validation and fail-closed behavior. The AI route now imports the formatter explicitly. Its tests were extended to cover 4-digit precision, reject precision 5 as outside the persisted contract, and assert delegation to the shared formatter for large safe integer values.

The PDSE source map and P0-A read-display flow now include the AI task-result route, dedicated formatter adapter and tests. This is a generic AI result display only; it does not create an FX reporting screen, and the AI task DTO still has no currency-definition release ID. No commission, settlement or currency policy changed.


## 39. Exact-head CI verification after AI currency formatter fix

PR #77 head `e186528d4990b1490c1bd1865ce377ef8f7d5209` reports `ci/circleci: verify = success` on the exact current head (job: https://app.circleci.com/workflow/f0d4ecd3-af71-4937-8812-d40b14443cff/job/f08b27bc-5f1e-4f00-a70e-4e477f86bbe7). This follows the AI formatter's switch to the shared exact 0..4-digit formatter, explicit AI route import, extended formatter tests and PDSE source-to-consumer assertions. No local Bun run is claimed. PR #77 remains Draft and unmerged.


## 40. Official SIX XML link and direct-byte capture limitation

The SIX Financial Data Standards page exposes the official List One XML link at `https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml` and states that SIX is the official ISO 4217 Maintenance Agency and that code lists are available online free of charge. ISO separately permits free-of-charge use of ISO currency-code values. The official link was identified, but direct XML retrieval was rejected by the web reader because the response is `application/xml`; the current container network could not resolve the host either. No official response bytes, headers, last-modified metadata or direct SHA-256 comparison were obtained.

This does not invalidate the repository artifact's own pinned digest or offline CI check. It keeps official-source byte provenance and commercial redistribution rights open. The currency precision contract now records the exact official URL and the capture limitation; no source-origin claim, registry seed or activation is made.


## 41. Licensed CLDR 49 precision source candidate added

The SIX terms review showed that SIX's website content is subject to copyright and its terms restrict reproduction/reuse for commercial purposes, while the separate ISO statement permits free-of-charge use of currency-code values. The terms do not resolve whether the full SIX List One XML compilation and every field may be redistributed in a commercial SWENETR product. This reinforces the decision not to use the entire SIX XML as the sole reusable precision dataset.

A narrower candidate source is now pinned: Unicode CLDR 49 `currencyData.json`, with its adjacent Unicode License v3 and provenance README. It provides a versioned, expressly redistributable precision dataset; the intended field is only `currencyData.fractions._digits`. CLDR 49 is not the ISO Maintenance Agency, so it does not replace SIX/ISO as the code-designation authority. Current/historical code membership and SWENETR commerce eligibility remain separate decisions. CLDR includes historical and special-purpose codes, and its `DEFAULT` precision is a data fallback, not a currency admission rule.

The repo now contains the pinned artifact (71,167 bytes; SHA-256 `c187138fb1a91508056924caa7e11a63d4d579c2f34176949afa817f7ed63715`), Unicode License v3, provenance README, offline validator and Python regression tests. CircleCI validates the exact artifact and stores a review-only manifest. PDSE source-map and P0-A lineage entries distinguish this licensed precision source from the still-unresolved SIX official-origin/full-list reuse gates. No production or database effect is enabled.


## 41. CLDR upstream fingerprint and ISO/CLDR precision discrepancy gate

The CLDR 49 validator now verifies both the pinned SHA-256/byte length and the upstream Git blob SHA-1, computed using Git's canonical `blob <length>\\0<bytes>` object header. The manifest records both hashes. Regression coverage includes a wrong-blob-fingerprint rejection and validation of the checked-in artifact using the pinned default values.

A cross-source review exposed a material semantic difference: CLDR `currencyData.fractions._digits` is a CLDR display-digit value, not a safe replacement for ISO 4217 List One `CcyMnrUnts`. The pinned snapshots compare 155 ISO ordinary-currency candidates: 140 match and 15 differ (AFN, ALL, COP, HUF, IDR, IRR, IQD, KPW, LAK, LBP, MGA, MMK, SOS, SYP, YER). The CLDR display value is 0 for these while ISO specifies 2 or 3 minor-unit digits. The CLDR manifest fields have been renamed to `display_digits` and `default_display_digits`; the ISO manifest retains `minor_digits`.

A new offline reconciliation script and regression suite consume only the two review-only manifests. CircleCI stores the discrepancy report. Mismatches produce `review_required_mismatches` in that artifact but do not get applied or silently substituted; all currency activation flags remain false. ISO remains the authoritative minor-unit source. CLDR is retained as a licensed display-data cross-check only. No registry release, database seed, non-EGP admission, or live financial writer change is made.


## 42. FX reporting writer bounded to the initially reviewed USD/EGP pair

The ISO/CLDR crosswalk makes unrestricted runtime-Intl target precision unsafe: CLDR display digits differ from ISO minor-unit exponents for 15 current ordinary-currency candidates. The authenticated reporting-conversion writer previously accepted any runtime-supported target code and persisted the runtime-derived target exponent. It now checks the stored rate snapshot's actual source/target pair and fails closed unless both are in the initially reviewed USD/EGP pair and are distinct. This guard runs before target precision resolution and before any conversion insert.

A SQLite-backed regression test inserts an EGP→AFN rate snapshot and verifies that the writer rejects the pair and leaves `currency_conversions` empty. Existing EGP→USD test behavior is preserved. The restriction applies only to reporting/comparison conversion; it does not admit USD as a commerce transaction currency or change the EGP-only product/order writer. Runtime Intl remains bounded to the two-code initial pair and is not a general registry authority. Future expansion requires purpose-approved immutable ISO release provenance for both currencies.

Rate-provider authenticity, CBE ingestion, FX UI consumption, and settlement remain unverified/separate gates. No payout, settlement or conversion UI is introduced.
