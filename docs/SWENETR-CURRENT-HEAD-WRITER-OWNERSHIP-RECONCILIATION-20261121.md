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
