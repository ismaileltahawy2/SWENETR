# SWENETR — Migration Ownership and Dependency Map
**Date:** 2026-11-17  
**Branch baseline:** `30ca9de652ef7e5011821a7fb856882e99dbc212`  
**Scope:** GitHub development branch only. This is a staged architecture inventory, not a complete SQL-body audit and not an execution plan for any live database.

## 1. Safety and identity rules

- The GitHub branch contains 234 SQL migration files. The primary Trade checkout has a separate five-file lineage; the two histories must never be treated as interchangeable.
- Migration identity is the complete filename, not its numeric prefix. Preserve every duplicate-prefix file and the existing lexical/application order.
- Do not rename, renumber, copy, replay, squash or cherry-pick migrations across Trade/GitHub based on matching prefixes.
- Do not infer that a migration is applied to hosted D1 from its presence in Git.
- This document makes no schema, database, deployment, credential, payout or production change.

## 2. Context ownership and dependency map

| Sequence / anchor | Primary bounded context | Owned facts / objects | Upstream dependency | Downstream consumers / invariant |
|---|---|---|---|---|
| 0001–0004 | Identity + Commerce foundation | Users, sessions, products, orders, order events, rate limits, storefront taxonomy/public feedback | Foundational identity and listing model | Order, inventory, merchant dashboard, public storefront |
| 0005–0007 | Product identity + Association + Finance bootstrap | Canonical product identity/review, Association membership/pool/rewards, initial commission allocation/reserve guards; 0007 removes only exact demo seed IDs when unreferenced | Product/listing schema from 0002 | Fulfillment, exact-product eligibility, finance; **historical bootstrap only** |
| 0008–0063 | Order integrity + Commission/Reserve + FX display + Surplus | Order snapshot/state/ownership guards; commission allocation/reserve lifecycle and safe arithmetic; FX conversion snapshots; unearned commission surplus | Orders/products/identity | Fulfillment, commission, finance reconciliation; FX display must not mutate order economics |
| 0064–0107 | Commission components + Referral + TAHAWY + Policy governance | Separate referral component ledgers, tree foundation, TAHAWY accrual/aggregation, owner policy audit, component caps, immutable attribution | Immutable order/commission facts | Vertical/horizontal attribution, Association, reserve and TAHAWY; strict component conservation |
| 0108–0135 | Stockout route + Notifications + Referral reserve + Order event evidence | Route edges and guards, notification evidence, exact sales eligibility, referral reserve reclassification, order event append-only rules | Product identity, merchant eligibility, fulfilled sales | Order/fulfillment and horizontal referral; route records are not financial entitlements |
| 0136 | Stockout journey | Journey session / multi-hop route state | Existing stockout route edge model | Journey-bound checkout and fulfillment; route-scoped cap and no-fork invariants |
| 0137–0152 | **Inventory gap / unclassified files** | No files with these prefixes appeared in the observed tree | Must inspect exact filenames, not assume omitted or deleted events | Reconcile historical gaps against full tree and migration ledger; do not fabricate missing migrations |
| 0153–0165 | Buyer-paid order economics + Referral versioning + Restock eligibility | Buyer fee and economic snapshot; referral channel rules; weighting snapshots; stockout episodes/restock and eligibility decisions | Order and referral base ledgers | New-order pricing, attribution and route eligibility; owner policy conflicts remain gates |
| 0166–0184 | Referral V3 + TAHAWY settlement/hold/compensation | V3 enrollment/settlement plan, legacy writer locks, TAHAWY holds, settlement line sources, conservation and compensation returns | Versioned referral attribution, component accruals, TAHAWY source identity | Finance reconciliation and owner previews; plan/hold is not payout or live-currency movement |
| 0169 / 0174 | **Missing prefixes in observed tree** | No migration with these exact prefixes appeared | Confirmed absence in branch inventory only | Do not create backfilled files or renumber later migrations |
| 0185–0244 | Agent control plane + Credential custody | Agent identity/policy, grants, missions/tasks, dependencies, effect intents, approval/review, verifier evidence, cancellation fences, credential allocation/envelopes/quarantine/cleanup leases | Identity and owner/reviewer authority | Typed domain commands only; agent runtime must not directly own commerce/finance facts |
| 0245 | Notifications + Stockout audit | General notification model retaining scoped route audit constraints | Notification and route audit identities | User/reviewer notification views; notification row is not proof of delivery |
| 0246 | Referral finance / reserve reclassification | Insert guard requiring an existing held destination | Existing held reserve destination and source attribution | Reclassification conservation; does not create destination or authorize settlement |

**Important:** rows above are context-family classifications from migration names plus the directly inspected SQL anchors listed below. They are not proof that every file in a numeric interval touches only that context.

## 3. Directly inspected SQL anchors

The bounded-context matrix records direct SQL inspection of these representative migrations:

- `0002_commerce_core.sql`: creates `users`, `sessions`, `products`, `orders`, `order_events`.
- `0005_merchant_association_pool.sql`: canonical product identity, Association membership/pool/rewards, initial commission allocation/reserve structures and guards. Historical 1% / 50-40-10 bootstrap values are not current policy.
- `0064_fixed_commission_components_and_referral_ledgers.sql`: separate referral component facts and reward tables; compatibility with historical aggregate requires writer/version review.
- `0068_exact_tahawy_component_accrual_ledger.sql`: `commission_component_accruals` and `budget_surplus_tahawy_entries`; immutable accrual source identity.
- `0072_tahawy_aggregation_book.sql`: append-only `tahawy_aggregation_book_entries`; does not issue SWENETR or move live currency.
- `0108_stockout_referral_routes.sql`: immutable route evidence; explicitly does not create financial entitlements.
- `0153_buyer_paid_commission_order_snapshot.sql`: buyer fee and buyer payable snapshot separated from merchant gross on `orders`.
- `0161_registration_tree_weighting_version_snapshots.sql`: immutable weighting version on orders, allocations, rewards and settlements.
- `0167_referral_v3_settlement_plan_ledger.sql`: V3 settlement/transfer/line records and legacy writer locks; not payout.
- `0177_referral_v3_tahawy_only_hold_ledger.sql`: TAHAWY-only hold separate from cash `commission_reserves`.
- `0185_agent_control_plane_identity_and_policy.sql`: agent identities, capabilities, grants, policy, approvals and audit; no commerce write authority.
- `0191_agent_effect_intent_gateway.sql`: prepared effect intents; no execution by table creation.
- `0244_agent_secret_quarantine_cleanup_leases.sql`: per-reference credential cleanup lease.
- `0245_general_notifications_with_scoped_stockout_audit.sql`: general notification rebuild preserving scoped stockout audit constraints.
- `0246_referral_reclassification_requires_existing_held_destination.sql`: exact held destination precondition for reserve reclassification.

## 4. Dependency constraints that must remain explicit

1. **Identity → commerce:** server-derived actor/session and merchant ownership must be established before product/order commands.
2. **Product identity → Association / route eligibility:** canonical product identity is distinct from merchant listing identity; exact specification equality is required.
3. **Order snapshot → fulfillment → finance:** price, currency, payer, commission basis/rate and policy versions are immutable source facts. Downstream finance consumes them; it must not reconstruct or overwrite them.
4. **Inventory/order atomicity:** stock reservation and order creation must share the owning command's transaction boundary; cancellation restores stock once.
5. **Fulfillment → entitlement:** only confirmed fulfillment may create eligible commission/referral/Association facts. A route hop alone is not a reward.
6. **Route evidence → horizontal referral:** persisted ordered route participants and executor exclusion determine merchant attribution. The route context does not write finance tables directly.
7. **Referral attribution → reserve/settlement:** preserve mechanism/component source identity and exact held destination; no transfer or release without reconciled policy and authorized finance command.
8. **TAHAWY accrual → independent hold/claim:** exact source line, currency/precision and beneficiary binding; never substitute cash reserve or wallet balance.
9. **Agent control plane → domain command:** agent approval/effect evidence is necessary control-plane evidence, but the owning commerce/finance context must perform the actual business write.
10. **Notification → delivery evidence:** persisted notification/read state is not email/push delivery confirmation.

## 5. Prefix collisions and gaps

Observed duplicate prefixes:
- `0116` ×2
- `0117` ×2
- `0118` ×3
- `0119` ×2
- `0122` ×2
- `0123` ×2

Observed gaps include 0137–0152, 0169 and 0174. Gaps are not proof of lost history; the migration inventory includes full filenames and distinct events. Keep all duplicate-prefix files and gaps documented. A future migration must use a unique full filename consistent with the existing runner's ordering contract and must be reviewed against the actual applied ledger before use.

## 6. Acceptance work still required for a complete map

The following work remains open; this document must not be cited as if these tasks are complete:

1. Parse every one of the 234 SQL files and record every `CREATE/ALTER/DROP TABLE`, column, FK, index, trigger, view and data rewrite.
2. Build a table-to-migration chronology, including trigger replacement/drop/recreation and object ownership transfer.
3. Extract exact dependency edges from SQL object references and migration execution assumptions, not just numeric order.
4. Compare every migration's effects against fixtures and tests; distinguish schema bootstrap tests from runtime/transaction tests.
5. Reconcile the exact filename order with Wrangler's migration ledger in an isolated synthetic D1 database. Do not use Trade's live D1 for this.
6. Confirm no hidden dependency on generated fixtures, seed data or a test-only bootstrap.
7. Link each migration to owning bounded context, cross-context invariant, API writer, test file and evidence state.

## 7. Evidence status

- **SOURCE-OBSERVED:** 234 migration filenames in the GitHub branch tree at the recorded baseline.
- **DIRECT SQL SPOT-AUDIT:** the 15 named anchors in Section 3, as previously inspected and recorded in the bounded-context matrix.
- **FILENAME-CLASSIFIED:** family ownership in Section 2; not complete SQL ownership.
- **UNTESTED HERE:** no migration was executed; no local or hosted D1 test was run by this document update.
- **NOT AUTHORIZED:** no Trade/Network schema change, production D1 operation, migration replay, deployment, settlement or payout.

## 8. Direct SQL inventory progress — first 90 migration files

A follow-up SQL-body pass fetched and inspected every migration file from `0001` through `0091` that exists in the branch tree: 90 files total. Prefix `0054` is absent. The scan extracted table create/alter/drop statements, trigger declarations and index declarations; it did not yet fully parse column-level changes, trigger bodies, foreign-key behavior, views, data rewrites or cross-file trigger replacement dependencies.

### 8.1 Confirmed object families in this pass
- **Foundation:** `users`, `sessions`, `products`, `orders`, `order_events`, `rate_limits`, `public_messages` (0002–0004; `0001_init.sql` contains an example in a comment, not an executable table definition).
- **Initial commerce/finance:** `merchant_association_memberships`, `canonical_product_identities`, `commission_allocations`, `association_pool_rewards`, `commission_reserves`, `canonical_product_identity_events` (0005).
- **FX/reference:** `exchange_rate_snapshots`, `currency_conversions`, `gold_reference_price_snapshots`, `gold_reference_conversions` (0018–0019).
- **Commission/referral:** `budget_surplus_entries` (0063), `referral_tree_rewards` and `transaction_referral_rewards` plus commission allocation subcomponents (0064), `user_referral_codes` and `referral_tree_edges` (0066).
- **TAHAWY:** `commission_component_accruals`, `budget_surplus_tahawy_entries` (0068), `association_reward_tahawy` (0069), `tahawy_aggregation_book_entries` (0072).
- **Order/customer binding:** `orders.customer_user_id` and role/immutability guards (0070).

### 8.2 Trigger chronology observations
- Migrations 0006–0017 and 0028–0062 are predominantly guard evolution: order state/ownership/snapshot integrity, commission allocation/reserve immutability, payout/release fail-closed controls, integer bounds, and request idempotency. A table-only inventory would miss most of this architecture.
- Migrations 0018–0027 create immutable FX snapshot/conversion records and progressively tighten timestamp, identity, precision and rule-version checks.
- Migrations 0065–0067 add versioned commission split validation, referral tree foundation, payout gates and component caps.
- Migrations 0073–0091 progressively guard FX identity, TAHAWY source ownership/terminal states, compensation prerequisites, exact safe integers and fail-closed TAHAWY settlement. These are trigger changes, not new business tables.

### 8.3 Count and remaining scope
- **DIRECT SQL FILE REVIEW:** 90 of 234 migration files (prefixes 0001–0091 where present); 0054 is absent in the tree.
- **NOT YET REVIEWED:** 144 migration files from 0092 onward, including the stockout/referral/TAHAWY V3/agent/credential/notification families.
- **NOT COMPLETE:** exact column chronology, trigger drop/recreate/replacement graph, index drops/rebuilds, foreign-key check, data rewrite review and D1 runner replay.
- The regex extraction is a navigation aid only. It can see commented SQL and cannot prove execution semantics; every reported object must be checked against its SQL context before migration approval.

**No migration was applied.** This pass used read-only source retrieval only; no local or hosted D1 database was created or changed.