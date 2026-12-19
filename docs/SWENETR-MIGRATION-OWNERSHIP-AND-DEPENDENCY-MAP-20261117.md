# Current migration inventory refresh — 2026-12-14

Audited the complete GitHub tree for `integration/issue-202-218-architecture-20261203` at exact tree head `6d17d35d3635109e13f22d07a32f93cfab1e95c3` (recursive tree not truncated).

- **380 active numbered SQL migration files**, highest prefix `0392`, with **368 distinct numeric prefixes**. The migration directory also contains the archived `0300` non-SQL artifact.
- Duplicate numeric prefixes: `0116×2`, `0117×2`, `0118×3`, `0119×2`, `0122×2`, `0123×2`, `0218×2`, `0268×2`, `0390×2`, `0391×2`, `0392×2`. Migration identity is the complete filename; preserve lexical application order and never rename or renumber applied history.
- Gaps through `0392` remain: `0054`, `0137–0152`, `0169`, `0174`, `0292`, `0300`, `0304`, `0306` and `0319`. These are inventory gaps, not evidence that a migration is missing or safe to recreate.
- High-risk forward sequence: `0352`–`0354` preserve non-allocating payer projections, partial-cancellation compatibility and guest-claim supersession state; `0355`–`0358` extend guest-claim delivery/token states; `0359` adds full-lifetime owner approval authority guards; `0360` corrects destination-pool remainder rank; `0361` enforces verified guest claim at fulfillment; `0362`–`0363` protect origin listings through stockout routes and terminal hide; `0364`–`0365` align existing-order activation projections; `0366`–`0371` bind terminal hide, restock evidence and durable event sequence; `0372`–`0384` prevent product, order, identity, financial, ledger and association identity replacement; `0385` defers terminal hide until origin orders resolve; `0386` joins permanent and pending horizontal-referral eligibility on one per-episode cursor; `0390` binds referral routes to their immutable stockout episode (with `0390_align_terminal_listing_guards_with_paused_state.sql` ordered first lexically); `0391` binds horizontal eligibility to that route episode and explicitly persists episode-opening time (two same-prefix files); `0392_pending_commission_ledger_source_projection.sql` precedes `0392_scope_origin_listing_lock_to_route_episode.sql`, which scopes product edit/delete locks to the exact open route episode while keeping unbound historical routes conservative.
- Targeted static review enumerated all duplicate-prefix groups and checked same-prefix trigger/table/index overlap. Migration 0378's orphan guard targeting undefined `identity_review_events` was removed; the synthetic test fixture table was removed so the integration test no longer masks missing schema. The active product-review ledger is `canonical_product_identity_events`, whose REPLACE protection remains. The `0118` notification definitions are deliberately replaced by scoped `0119` definitions; `0218_z` deliberately retires the oversized agent-effect guard after `0218` and installs a fail-closed bridge until the bounded guards. The current review also inspected stockout/episode migrations `0362)–`0371), `0376), `0381), `0385) and `0386), and the current replacement-listing, restock and cross-ledger eligibility source contracts. A further focused pass inspected the `BEFORE INSERT` REPLACE guards in `0372`–`0375`, `0377`–`0380` and `0382`–`0384` against the known natural/unique conflict keys for the stockout, cancellation, pending-finance, core-ledger, order/product, association, canonical-identity and user tables. No missing conflict target was established in this focused pass; this is not a complete schema-wide proof. The V4 audit also gained a fail-closed guard and regression assertion for referral journal candidates with an unsupported unit-domain discriminator. Migration 0386 compares every required decision snapshot field with SQLite null-safe `IS NOT` semantics and has a SQLite regression fixture for a valid JSON object missing all decision fields. The route/eligibility evidence loaders now fail closed unless every D1 `all()` result explicitly reports `success=true` and an array result. This is targeted source review only—not SQLite parsing, migration replay, trigger acceptance, or proof of the hosted D1 applied ledger.
- The 0392 lock correction is a source/migration/test/D1-harness change only. The SQLite regression asserts a closed route from episode 1 does not lock a later episode 2, while an unbound legacy route remains fail-closed. No migration replay or test execution is claimed.
- Preserve the previous inventory paragraphs below as historical snapshots; they are superseded by this 2026-12-14 tree count.
- Acceptance remains pending: exact-head clean local Wrangler D1 replay, populated legacy upgrade, repeat-apply no-op, `d1_migrations` ledger equality, foreign-key check, effective trigger/index/view inspection, interrupted rollback, backup/restore and authenticated Worker/D1 runtime evidence. No production D1 migration is authorized.
---

## Migration ownership update — 2026-11-25 currency registry sequence

The branch now contains the following currency migrations after the pending-destination foundation. The historical inventory counts above have not been recomputed in this update.

| Migration | Ownership | Purpose and dependency |
|---|---|---|
| 0282_currency_definition_precision_snapshots.sql | Currency registry + Commerce + pending commission | Adds immutable ISO definition versions and precision/version snapshots to products, orders, pending vault, pending destination lines and pending Budget Surplus. Seeds EGP as source-verified/pending owner approval. |
| 0283_all_orders_require_approved_currency_snapshot.sql | Commerce order boundary | Requires every newly inserted order, including non-commission orders, to carry the exact product currency definition ID and precision. Depends on 0282. |
| 0284_currency_registry_current_version_and_lifecycle.sql | Currency registry lifecycle + Commerce | Adds the current active-version projection and append-only activation/supersession/withdrawal evidence. Replaces product/order guards so only the current active definition can be used for new products/orders. Definition versions and existing order snapshots remain immutable. Depends on 0282 and 0283. |

- Required lexical application order: 0282 → 0283 → 0284. No live D1 application is claimed.
- A new SIX release can supersede an existing definition without mutating its historical row. A currency absent from the current official list is withdrawn through the current projection; the historical version remains.
- If minor-unit precision changes, existing product price values are not reinterpreted. Their snapshots remain unchanged, the products are hidden from the public storefront, and the owner center reports them for explicit repricing/review.
- The currency bulk importer must run only after all three migrations are applied. It writes lifecycle evidence and current pointers atomically; no import has been invoked.
- No full migration inventory recount, local SQLite replay, D1 apply, or migration test execution was performed.

## Migration ownership update — 2026-11-25

- `0280_commission_destination_policy_snapshot.sql`: immutable destination-policy version on new orders; evidence-bound conserved V2 minor-unit plan snapshot in pending vault; legacy rows remain `not_snapshotted`.
- `0281_pending_destination_and_budget_surplus_ledgers.sql`: normalized pending destination lines, separate unfunded pending Budget Surplus entitlement rows, completeness commit, and `commission_vault_held` event guard. Depends on 0279 pending vault and 0280 destination snapshot. No funded cash posting, reserve release or payout.
- Runtime replay, populated upgrade, concurrency and authenticated Worker/D1 acceptance remain pending despite source-level fixtures.

# Historical migration inventory snapshot — 2026-12-07 (superseded)

Audited source/test ref: `integration/issue-202-218-architecture-20261203` @ `d9f36bd25cf2a32b16dfa53fabfaf1d34ab9ddcd`. This is a Git-tree inventory and source-lineage review, not evidence of an applied hosted D1 schema.

- **321 active numbered `.sql` migration files**, highest active prefix `0336`; migration directory contains 322 entries including one archived non-SQL artifact. There are **312 distinct numeric prefixes** because some full filename prefixes repeat.
- Repeated numeric prefixes: `0116×2`, `0117×2`, `0118×3`, `0119×2`, `0122×2`, `0123×2`, `0218×2`, `0268×2`. Repeated prefixes are not permission to rename or reorder. Identity is the complete filename and actual lexical application order.
- Missing numeric prefixes observed through `0336`: `0054`, `0137–0152`, `0169`, `0174`, `0292`, `0300`, `0304`, `0306`, `0319`. These are observed gaps, not proof of lost or incomplete migrations. The historical `0300` artifact is archived; `0252` remains the active origin for the held-component table.
- `0218_agent_effect_no_approval_authorization.sql` and `0218_z_retire_oversized_agent_effect_attempt_context_guard.sql` deliberately share the 0218 prefix; retain the `_z_` filename's lexical position and inspect its transition effect before any future change.
- `0214_agent_mission_cancellation_quiescence_evidence.sql` creates `agent_mission_cancellation_source_revisions`, the monotonic post-fence counter included in the quiescence snapshot. `0216_agent_mission_cancellation_request_source_revision.sql` creates `agent_mission_cancellation_request_source_revisions`, a separate counter protecting request creation against a read/write race. These counters are not interchangeable: the finalization guard binds `NEW.source_revision` to the 0214 quiescence counter. The short-lived incorrect 0337 migration that changed this binding has been removed from the active tree; its regression now proves independent values in both tables and the correct 0214 binding.
- Current higher-risk agent/D1 sequence includes: 0214–0217 quiescence/finalization/request revision/reparenting; 0218 onward effect authorization; 0325–0328 split approval/effect authorization guards; 0331 execution-attempt guard work; 0333 fourteen D1-bounded mission-cancellation guards; 0334 split no-approval authorization guards; 0335 split effect-attempt context guards; 0336 reassertion after a late legacy bridge. Exact filenames and trigger bodies must be reviewed together; prefix alone does not define dependency.
- The source map below was authored before migrations 0282–0336 and is retained as a historical ownership baseline. Reconcile all newer migrations into the current owner/dependency/trigger graph before declaring lineage complete.
- Do not create missing-prefix files, renumber, squash, rewrite applied history, copy migrations between Trade and GitHub, or infer D1 application from file presence.
- **Acceptance still pending:** clean local Wrangler D1 replay, populated legacy upgrade, repeat-apply no-op, exact `d1_migrations` ledger equality, foreign-key check, effective trigger/index/view inspection, interrupted rollback, backup/restore and exact-head Worker/D1 runtime evidence. No production D1 migration is authorized.


---
---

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

## 8. Direct SQL inventory progress — all 234 migration files

A full read-only retrieval pass fetched all 234 SQL migration files in the branch tree and extracted table create/alter/drop declarations, trigger declarations and index declarations. This is a complete declaration-level inventory across the current file set, but not yet a complete semantic SQL audit: column definitions, trigger bodies, foreign-key behavior, views, data rewrites and cross-file trigger replacement dependencies still require detailed review.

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

### 8.3 Full-file declaration scan and remaining semantic work
- **SOURCE RETRIEVAL:** 234 / 234 migration files fetched at the recorded branch baseline.
- **DECLARATION EXTRACTION:** CREATE/ALTER/DROP TABLE, CREATE TRIGGER and CREATE INDEX declarations extracted across all 234 files. The extractor is a navigation aid and can match commented SQL; declarations must be verified in context before approval.
- **GAPS OBSERVED:** 0054; 0137–0152; 0169; 0174. Duplicate prefixes 0116, 0117, 0118, 0119, 0122 and 0123 remain separate full-filename identities.
- **TABLE REBUILD MIGRATIONS IDENTIFIED:** 0121 (Budget Surplus), 0133 (commission allocations), 0171 and 0180 (TAHAWY aggregation book), 0205 (verifier credentials), and 0245 (user notifications). These need explicit row-copy, trigger detach/recreate, index restoration and foreign-key validation review.
- **NOT COMPLETE:** exact column chronology, all trigger drop/recreate/replacement edges, index drop/rebuild graph, foreign-key check, data rewrite review, migration runner semantics and isolated D1 replay.
- The 234-file declaration scan does not mean every SQL body has received a semantic review. The migration chain is not certified or safe to apply based on this inventory alone.

**No migration was applied.** This pass used read-only source retrieval only; no local or hosted D1 database was created or changed.
## 9. Additional schema chronology findings from the complete declaration scan

- Referral/Association conservation and immutability are enforced largely by successive trigger replacements rather than new tables from 0092–0105. Migration ownership therefore must include trigger history, not just table creation.
- Owner policy governance is first introduced by 0106–0107 through `owner_policy_settings`, `owner_policy_audit_events` and state/audit guards.
- Stockout route foundation begins at 0108; 0114 introduces route-linked notifications; 0120 introduces order intent/fulfilled evidence; 0136 adds ordered multi-hop journey sessions/hops/events.
- Referral reserve reclassification appears at 0122–0123; 0130 further requires reclassification before referral reward updates. Migration 0246 later tightens the held-destination precondition while retaining the legacy split-rule version guard.
- Commission rate restatement preview tables appear at 0134; these are preview records, not receivable/payable settlement entries.
- Buyer-paid commission snapshot fields are added at 0153 and strengthened by 0154/0182. The order's immutable payer/economic snapshot is an upstream dependency for fulfillment and finance.
- Registration tree weighting snapshots appear at 0161 and currently constrain schema values to V1/V2. V3 enrollment at 0166 also only accepts those versions.
- Stockout episode/restock and horizontal eligibility facts appear at 0162–0164; they are distinct from the route edge and from the financial reward ledger.
- Agent control plane begins at 0185; persistent missions/tasks/leases follow at 0186, effect intent at 0191, reviewer authority at 0198, execution/verification at 0200–0204, reconciliation/cancellation at 0208–0217, no-approval authority at 0218–0221, and credential custody/quarantine at 0223–0244.
- General notification rebuild at 0245 preserves route-scoped stockout audit constraints while allowing unrelated user notifications.

**Next required action:** detailed semantic review of the six table-rebuild migrations and the complete trigger replacement graph, followed by isolated D1 replay and schema/foreign-key assertions. No production or Trade database may be used for this work.
## 10. Table-rebuild migration semantic spot-audit

Directly inspected the rebuild/rename/copy structure in the six identified migrations:

| Migration | Rebuilt object | Observed safety mechanics | Remaining acceptance requirement |
|---|---|---|---|
| 0121 | `budget_surplus_entries` | Drops/recreates a large set of conservation/immutability triggers; copies rows into `budget_surplus_entries_rebuild`; drops old table, renames new table and restores index/guards. | Prove row-count/value preservation, FK integrity, all trigger/index restoration and existing ledger conservation on synthetic D1. |
| 0133 | `commission_allocations` | Uses `PRAGMA defer_foreign_keys = ON`, copies rows to `commission_allocations_rebuild`, replaces table, restores index and recreates financial guards; includes `PRAGMA foreign_key_check` and disables deferred checks. | Verify copy mapping for every historical column/version, confirm FK-check results are surfaced/fail the migration, and test child references/triggers. |
| 0171 | `tahawy_aggregation_book_entries` | Drops cross-table triggers, renames legacy table, creates a new table, copies claim/reversal rows, drops legacy table, renames new table, restores indexes and rebuilds source/immutability guards. | Verify all historical source types and compensation/reversal relationships survive; confirm FK check and trigger restoration. |
| 0180 | `tahawy_aggregation_book_entries` again, plus TAHAWY-only V3 settlement/transfer/line tables | Repeats the legacy-book rename/copy/drop/recreate sequence, replaces claim guards, adds TAHAWY-only settlement structures and binds claims to exact held source lines. | Verify interaction with the 0171-created schema, every source type, JSON evidence path, and cashless/TAHAWY hold conservation. |
| 0205 | `agent_verifier_credentials` | Renames existing credential table to a legacy name, creates replacement with verifier/version relationship, copies existing credentials, drops legacy table, recreates index and lifecycle guards. | Verify composite FK, credential version monotonicity, retained security evidence and all referencing objects. |
| 0245 | `user_notifications` | Uses `PRAGMA defer_foreign_keys = ON`; detaches route-state trigger; copies notification rows into replacement; drops old table, renames replacement, recreates index and route-scoped immutability/notification guards; includes `PRAGMA foreign_key_check`. | Verify foreign-key check is enforced by migration runner, preserve every route notification and read timestamp, and prove route state cannot advance without both notifications. |

### Rebuild-specific risk notes
- These six migrations are not ordinary additive changes. A migration replay test must assert pre/post row counts, primary keys, every foreign-key relationship, index definitions and trigger definitions.
- A `PRAGMA foreign_key_check` statement in a migration file is not by itself proof that the runner fails on returned violation rows. The isolated runner must explicitly inspect the result or a separate post-migration check must do so.
- Migrations 0171 and 0180 rebuild the same TAHAWY aggregation book in sequence; validate the exact filename order and that 0180's copy accepts all rows produced by 0171.
- Migration 0180's evidence guards still explicitly refer to `verticalCustomer` beneficiary IDs. This reinforces the customer-side V3 policy blocker documented in the semantic review.
- No rebuild was executed. This was SQL source inspection only.
### 10.1 Test-harness distinction for rebuild 0133

The Bun SQLite migration helper `tests/helpers/apply-test-migration.ts` has a special path for `0133_versioned_commission_rate_rebuild.sql`: it captures external triggers referencing `commission_allocations`, drops them, applies the rebuild transaction, then restores the stored trigger SQL. This is a SQLite test-harness compatibility shim only. It does not alter the migration file or prove the Wrangler/D1 migration path. The dedicated `scripts/test-d1-local.sh` harness is the separate D1-compatible local emulator gate and must be executed before the migration chain can be considered replay-verified.


## 11. Trigger-lineage follow-up

Focused SQL review found three duplicate-name `CREATE TRIGGER IF NOT EXISTS` collisions: 0005→0034 allocation immutability, 0014→0040 reserve terminal status, and the two 0118 notification migrations. The 0035 V2 allocation guard and explicit 0119/0133/0245 replacements were reviewed as part of their effective final state. The detailed evidence and limitations are in `SWENETR-HIGH-RISK-TRIGGER-LINEAGE-REVIEW-20261117.md`.

The first declaration inventory did not consistently capture bare `DROP TRIGGER` statements. The follow-up corrected the review method, but a machine-generated effective-trigger graph across all 234 migrations is still outstanding.

### 2026-11-18 — Migration 0136 schema-level chain invariants

- Cross-checked the journey DDL against the order writer and attribution snapshot code. The hop table enforces one row per journey/index, one use of each route per journey, and one successor per predecessor; `hop_index` is bounded to 1–4 (initial route plus at most three reroutes). Session and event idempotency keys are unique; journey session order binding is unique.
- Added D1 harness assertions against the effective `sqlite_master` table definitions for these schema-level constraints, complementing trigger-body checks. This catches a migration replay/rebuild that accidentally loses UNIQUE/CHECK constraints even if trigger names survive.
- Harness commit: c742521906d5ccb11ee9dda7c8bbf081709c9ab9.
- Static source assertions only; the local D1 harness has not been executed in this environment.
### 2026-11-18 — Preserve 0120 route/order evidence guards through 0136

- Extended the D1 harness to require the foundational 0120 pending-intent identity/immutability/no-delete triggers and fulfilled-evidence allocation validation/immutability/no-delete triggers in the final effective catalog.
- Added body assertions for the route-intent identity fields and fulfilled-order/allocation/intent binding. This specifically protects the original evidence boundary while 0136 adds journey attribution columns and its narrower journey-field immutability trigger.
- Harness update commit: 17c4c2e5c37b79a2a5be45558f8be4fb26843c30.
- Static migration/harness review only; no database replay or test execution is claimed.
### 2026-11-18 — Tighten effective route evidence and journey schema assertions

- Extended the local D1 harness to assert the journey path snapshot is valid JSON with a 64-character lowercase hexadecimal digest; hop identity/route/predecessor uniqueness and append idempotency are retained; event idempotency keys are non-empty and unique.
- Extended foundational migration 0120 trigger-body checks to cover pending-order route-intent binding (`route_id`, request idempotency key, pending order), in addition to immutable intent identity and fulfilled order/allocation/evidence linkage.
- Corrected the route-intent assertion to match the actual `r.id = NEW.route_id` predicate in the migration body.
- Commits: 8644a5a86fec3c5f36cf8955f8cf8321c893138b and 970edc6f48ef8eb0a56f86e459b3d5a319fb5066.
- These are static harness assertions. They remain unexecuted until the local D1 harness or CI completes.

## 2026-11-21 — Active-branch migration inventory refresh

- Audited the exact target-branch tree at code commit `73e26a01df447a4af2d7e9fe89b4009be642a168`: **258 numbered SQL migration files** and **250 unique numeric prefixes**.
- Repeated-prefix groups are `0116`×2, `0117`×2, `0118`×3, `0119`×2, `0122`×2, `0123`×2, and `0268`×2. The `0268` pair is intentional: migration identity is the full filename, and lexical order is preserved. Do not rename, renumber, or backfill either file.
- Newer Association guards are `0266_association_reward_positive_stock_guard.sql`, `0267_association_reward_verified_timestamp_guard.sql`, `0268_association_minor_reward_positive_amount_guard.sql`, and `0268_association_tahawy_identity_review_holds.sql`.
- The D1 local harness now has source assertions for these effective trigger/table definitions. This inventory refresh is source-level evidence only; it does not claim that the harness or full CI passed.


## 2026-11-21 — Migration inventory after 0269

- Added `0269_association_tahawy_amount_canonical_guard.sql` as the next additive migration rather than inserting a late-arriving `0133_...` file into the historical sequence.
- Inventory is now **258 numbered SQL migration files / 250 unique numeric prefixes**. Existing duplicate-prefix groups remain unchanged; `0268` remains an intentional two-file group.
- The new trigger validates TAHAWY amount strings as canonical positive decimal text without coercing arbitrary-precision values through SQLite numeric types.
- D1 local smoke assertions now inspect the effective 0269 trigger definition after complete lexical migration replay.

## 12. Migration 0270–0278 semantic anchors — 2026-11-24

Direct source inspection of the nine latest migration files extends the dated ownership map:

| Migration | Bounded context | Directly observed change | Review boundary |
|---|---|---|---|
| 0270 | Referral reserve / Budget Surplus | Rebuilds aggregate referral-share cap triggers across referral reserves, tree rewards, transaction rewards and referral surplus net amounts. | This enforces the current aggregate referral-share cap; it does not resolve the owner conflict between legacy 50/20/20/10 destination percentages and the later 20% total referral-pool rule. |
| 0271 | Association / TAHAWY immutability | Adds no-REPLACE guards for Association TAHAWY rewards/review holds and commission component accruals. | Append-only protection; verify trigger collisions and INSERT OR REPLACE behavior in SQLite/D1 tests. |
| 0272 | TAHAWY aggregation / referral-tree rewards | Adds no-REPLACE guards for aggregation claims/reversals and referral-tree TAHAWY entitlements. | Preserves source identity and idempotency; not proof of end-to-end claim/compensation acceptance. |
| 0273 | Referral V3 TAHAWY holds/settlement | Adds no-REPLACE guards for V3 TAHAWY holds, hold lines, TAHAWY-only settlements, transfers and settlement lines. | Evidence immutability only; no payout or live-currency movement. |
| 0274 | TAHAWY aggregation | Allows a canonical zero minor-unit source amount only when the matching Association minor reward does not exist, while requiring exact TAHAWY/source/currency evidence. | Confirm populated fixtures for zero-minor positive-TAHAWY cases and all source-entitlement types. |
| 0275 | TAHAWY compensation | Adds no-REPLACE guards for compensation cases, events, approvals and source-return entries. | Append-only evidence protection; does not activate compensation execution. |
| 0276 | Referral V3 evidence | Adds no-REPLACE guards for V3 enrollment, evidence snapshots, settlements, pool transfers and settlement lines. | Preserves V3 evidence identity; not a substitute for the unresolved V3 destination policy and runtime writer gates. |
| 0277 | Order economics | Requires valid merchant gross snapshots on snapshot-required order inserts, freezes gross/quantity/currency facts, and prevents order identity replacement. | Source-level SQL guard; must be tested against the current v5 order writer and gate-closed behavior. |
| 0278 | Commission payer snapshot | Preserves v4 buyer-only history and permits new v5 shared-payer snapshots: 250bp total, buyer 125bp, seller 125bp, buyer payable and seller net. Allocation guards retain the historical 50/20/20/10 destination snapshot version; the new 50/10/20/20 destination semantics require a separate versioned snapshot. | **Known gate-closed defect:** the insert guard still permits snapshotless rows when snapshot_required=0, while fulfillment requires a complete v4/v5 snapshot and matching normal commission allocation. Thus the owner-approved gate-closed fulfillment-to-vault path is not implemented by 0278. A forward migration and atomic fulfillment/vault writer are required; do not alter historical migrations. |

**Current semantic status:** these nine SQL files were read directly at the audited branch. This is a bounded source review, not a full semantic audit of all 268 migration bodies and not evidence of a local/hosted D1 replay. The high-risk trigger graph, all table-rebuild migrations, populated upgrade preservation and full FK/effective-trigger checks remain open. No migration was applied.


## Migration 0279 — pending commission vault and gate-independent snapshots (2026-11-24)

| Migration | Bounded context | Directly observed change | Review boundary |
|---|---|---|---|
| 0279 | Order commission snapshot / pending vault / stockout journey evidence | Adds append-only commission_pending_vault in policy_review, with immutable order economics, payer split, canonical payload, SHA-256 digests and terminal guard identity. New idempotent order inserts require v5 shared-payer snapshots regardless of gate state. Replaces the EGP-only insert/fulfillment snapshot guards with transaction-currency minor-unit checks. Fulfillment may use a matching vault row instead of a normal allocation. Adds separate stockout-route vault fulfillment evidence and extends the route-session transition guard to accept that evidence path. | Source implementation committed on PR #169; exact source/test head d82ad5f... passed CircleCI verify: https://app.circleci.com/workflow/bb6cd3e8-7b21-4cf6-9bda-aa45beb6ae8d/job/58141a2a-463b-4a9f-92bb-1aab93255d84. The configured pipeline includes local D1 migration smoke/rollback/backup-restore checks, and the later exact-head run passed. An earlier run on the identical source/test tree failed; its cause remains unknown. No local D1 replay, populated pre-0279 upgrade or production migration is claimed. Base PR #97 remains failed. The vault intentionally does not create allocations, beneficiary accruals, reserves, surplus entries or payouts. Current entries remain policy_review; no promotion worker/API exists. The owner has now approved the destination policy at 50/10/20/20; promotion remains blocked until a new destination-policy version, ledger writer, migration and tests are integrated and verified. Verify clean migration replay, populated upgrade, foreign-key checks, trigger graph, route fulfillment, D1 batch rollback, concurrent retries, v4 compatibility and hash corruption before acceptance. |

**Migration boundary:** 0279 is a forward migration and does not edit historical migrations or backfill old orders. It is not authorized for production application.


## Next migration dependency — owner-approved destination policy (planned, not authored)

The owner decision of 2026-11-24 fixes new destination allocation at 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical. The vertical pool is divided 10% per transaction side; an absent side's share moves only to the other eligible vertical tree. Horizontal and vertical pools never transfer between one another. Any amount with no eligible beneficiary moves immediately to Budget Surplus.

Before authoring the next migration (candidate prefix 0280, subject to a fresh tree collision check), complete the following schema design:
- Add an explicit destination-policy version to new order snapshots, commission allocation snapshots and pending-vault envelopes; do not reuse the payer-split version or silently reinterpret the legacy 50/20/20/10 destination version.
- Preserve all existing order/allocation/vault rows and V3 settlement facts under their original versions.
- The current V3 settlement ledger (migrations 0166/0167) encodes cross-mechanism pool transfers between vertical and horizontal. Do not change its constraints or reinterpret its historical rows. A successor policy/ledger version must keep the two mechanisms independent and support two-sided vertical redistribution.
- Add auditable, atomic, idempotent Budget Surplus postings with source component, allocation/order reference, amount, transaction currency, reason code, evidence digest and destination-policy version. Keep live-currency Budget Surplus separate from TAHAWY.
- Extend populated-upgrade, clean replay, second-apply, foreign-key, trigger, conservation, fractional-remainder, concurrency, idempotency and rollback tests before any promotion path is enabled.

**Status:** no migration 0280 has been created or applied. The pure planner and focused tests are committed, but no production writer, schema snapshot, successor settlement ledger or Budget Surplus persistence is integrated. Existing vault rows remain in policy_review. This is a design dependency, not a completed migration.


## Migration 0280 — immutable destination-policy and vault-plan snapshot (source committed, runtime application unverified)

`migrations/0280_commission_destination_policy_snapshot.sql` adds:
- `orders.commission_destination_policy_version`, required to be the approved V2 destination policy for new idempotent shared-payer orders and immutable after insert.
- `commission_pending_vault.destination_policy_version`, `destination_plan_sha256` and `destination_plan_status`.
- A database guard that requires new V2 vault rows to carry a complete, conserved destination plan bound to the order version and immutable fulfillment evidence. It validates per-component sums, recipient identities, source/destination/disposition combinations, principal exclusion and beneficiary membership in the stored evidence.
- A compatibility path for pre-0280 orders whose destination version is NULL: their new vault rows remain `not_snapshotted`; no historical destination policy is invented or backfilled.

The v5 fulfillment branch now constructs `buildCommissionDestinationPlanV2` from the accepted-order ancestry, horizontal eligibility and Association candidate evidence; hashes the plan and evidence; and inserts them in the same atomic vault/fulfillment batch. New v5 orders snapshot the destination policy version at order placement. The legacy `destination_policy_status='unresolved'` field remains as a promotion/settlement hold; `destination_plan_status='snapshot_approved_pending'` means only that the approved plan is captured, not that money has been posted or promoted.

**Status:** migration/source/tests are committed on PR #169. CircleCI exact-head status must be checked independently. No hosted D1 application or production migration is claimed. V4 enrollment/evidence/settlement persistence and atomic Budget Surplus ledger posting are still absent.

## V4 independent referral settlement schema — candidate 0281 (design only)

The pure V4 minor-unit and TAHAWY planners now exist, but the V3 schema cannot safely store V4 facts: V3 enrollment/evidence/settlement tables constrain `policy_version` to the cross-mechanism-transfer rule and the V3 settlement ledger has a dedicated pool-transfer table. Do not broaden those V3 checks or rewrite V3 rows.

Candidate forward migration 0281 should add a parallel V4 lineage:
- `commission_referral_v4_policy_enrollments`: immutable V4 policy identity, exact source-pool snapshots, currency, weighting version fixed to `registration-tree-v1-child-double-parent`, horizontal eligibility snapshot digest and idempotency key.
- `commission_referral_v4_evidence_snapshots`: order-bound merchant/customer vertical ancestry and horizontal merchant-route evidence, with complete-source digests and append-only guards.
- `commission_referral_v4_settlements`: source-pool header, evidence digest, reserve/hold anchors, canonical plan JSON/hash and exactly-once state; policy version fixed to `referral-settlement-v4-independent-vertical-horizontal-pools`.
- `commission_referral_v4_settlement_lines`: original source mechanism must equal effective mechanism for both minor units and TAHAWY. No V4 pool-transfer table is created. Each source pool must independently conserve into rewards, held evidence, and Budget Surplus.
- Preserve separate TAHAWY hold lineage and live-currency Budget Surplus lineage; never cross-post between them.
- Add triggers proving V4 settlement lines cannot change mechanism identity, order/allocation/evidence/reserve links match, no V3 or legacy settlement already owns the same allocation, and idempotency/append-only rules hold.

**Status:** no migration 0281 or V4 settlement writer has been created. The V4 planners remain pure and are not called by the live V3 settlement orchestration. This schema proposal is design-only and requires writer contracts and populated-upgrade tests before authoring.


## Migration 0285 — V4 currency-minor pending referral evidence (source committed, runtime application unverified)

`migrations/0285_referral_v4_pending_currency_plans.sql` adds a separate, unfunded V4 currency-minor lineage:
- immutable V4 plan envelope bound to the exact fulfilled vault, source V2 destination commit, source fulfillment-evidence digest and approved currency precision/version;
- normalized vertical/horizontal V4 lines with nullable subpaths for held and Budget Surplus classifications;
- a distinct pending V4 Budget Surplus mirror, not the live cash ledger and not the V2 mirror;
- a commit guard for canonical line completeness, independent vertical/horizontal pool conservation and one-to-one surplus mirrors;
- append-only update/delete guards and post-commit line/mirror insert barriers.

`tests/referral-v4-pending-persistence-migration-contract.test.ts` was authored as a source-contract suite but has not been run. The migration has not been applied to D1.

**TAHAWY is not part of 0285.** The current pending-vault fulfillment payload does not preserve immutable TAHAWY vertical/horizontal source pools. A later migration must first bind those source pools to an immutable vault snapshot and keep them in a separate TAHAWY unit domain; do not infer them from currency amounts.


## Migration 0285 follow-up — V4 statement builder and evidence-envelope dependency

`src/lib/commerce/commission-pending-referral-v4-writer.ts` builds deterministic currency-minor V4 plan/line/pending-surplus/commit D1 statements without executing them. Source-contract tests exist but remain unexecuted.

The writer is not integrated into fulfillment. The current vault payload lacks the complete canonical V3 horizontal fulfilled-order route and event facts, and guest orders are not representable in the current V3 evidence input (which requires a customer principal). The next migration/runtime step must extend the immutable vault evidence envelope and define safe guest absence semantics before writer integration. Do not reconstruct the missing evidence from mutable route tables.


Migration 0285 evidence refinement: the line insert trigger validates reward beneficiary membership and root-to-leaf depth against the plan's canonical V3 evidence material. It also prevents held, verified-absence surplus, and fractional-remainder classifications that conflict with the evidence states. The related source-contract assertions are authored but unexecuted.


## 2026-11-25 — Migration 0285 V4 evidence dependency refinement

The current pending-vault payload already contains the canonical `routeIntent.path_snapshot_json` plus its digest and the horizontal eligibility snapshot, digest, and per-hop decisions. The remaining horizontal dependency is a canonical envelope binding these facts to the deterministic `journey-fulfilled:<orderId>` event and a replay verifier that confirms exactly one matching event, route-vault evidence row, fulfilled session, intent, terminal hop, and path digest. No mutable-table reconstruction is required or permitted.

The role ancestry evidence is sourced at `accepted_preflight`, whereas the current V3 evidence validator requires `fulfilled_order`. V4 must define a separate vault-bound preflight provenance contract and validate it without relabeling. Guest-customer absence remains unresolved; guest orders are excluded from V4 writer integration until a dedicated evidence rule exists. Migration 0285 remains source-only and unapplied; tests remain paused and unexecuted.


## 2026-11-26 — Migration 0295 automatic partial-order cancellation

`migrations/0295_automatic_partial_order_cancellation.sql` owns the append-only quantity-adjustment ledger and the effective-quantity compatibility boundary. It depends on the immutable order/payer snapshot (0277/0278), pending-vault fulfillment architecture (0279), destination and currency snapshots (0280/0282/0283), and the current canonical ledger guards (0286/0293).

The API boundary is `src/lib/api/order-partial-cancellation.functions.ts`; customer and merchant read projections are `customer-orders.functions.ts` and `merchant-dashboard.functions.ts`; fulfillment derives the remaining line from ordered adjustment evidence in `order-fulfillment.functions.ts`. The existing merchant full-cancellation path restores only the effective remaining stock after any partial adjustments.

Source-level integration audit on PR #169 head `c52557ad2c8bf6f941356a51c9cf7c48494ca308`:
- Customer and merchant dashboards display remaining quantity and remaining gross/commission values while preserving original order snapshots as historical facts.
- Pending-vault insert, vault transition, terminal fulfillment guard and fulfilled-order gate validate the effective remaining quantity; the original order snapshot remains immutable.
- Commission allocation/reporting and legacy budget-surplus preview paths consume posted allocation facts or pre-snapshot legacy orders. Partial cancellation is blocked whenever an allocation or pending vault already exists, so those paths must not be rewritten to the adjusted quantity.
- Full cancellation after partial cancellation restores only `original quantity - cumulative accepted adjustments`; no second stock restoration of already-cancelled units is intended.
- Route state remains `order_pending` through partial cancellation; it is not cancelled or reset. The existing full-cancellation path remains the terminal route-cancellation operation.

**Status:** migration and API/UI source are committed but migration 0295 is not applied to D1. Source-contract tests are authored but have not been run. This audit is static source review only: no SQLite/D1 execution, Bun tests, typecheck, build, CI, or runtime acceptance is claimed. Do not apply the migration, merge, deploy, or activate financial operations without separate authorization and verified upgrade evidence.

## 2026-11-26 — Pending-vault adjustment evidence cardinality and ordering

A follow-up static audit found that migration 0295's pending-vault insert guard checked the adjustment-ID array length and rejected IDs not belonging to the order, but did not independently reject a duplicate ID replacing another adjustment. The guard now requires every persisted adjustment to appear exactly once at the JSON array index matching its immutable `sequence_number - 1`. Combined with the existing array-length and membership checks, this binds the complete ordered adjustment set rather than merely a same-length subset with duplicates.

The source-contract test `tests/partial-order-cancellation.test.ts` now asserts the sequence-index constraint. The migration and test source were reviewed after the edit. No test, SQL migration, D1/SQLite execution, typecheck, build, CI, or runtime validation was run. Migration 0295 remains unapplied; PR #169 remains open, Draft, and unmerged.


## 2026-12-10 — Guest-order contact proof and terminal challenge lineage (0345–0356)

The following forward-only migrations form one dependency chain; do not cherry-pick or apply only a subset:

- `0345_immutable_order_contact_email.sql` adds the optional checkout email snapshot and prevents later mutation. `0346_immutable_order_contact_phone.sql` makes the recorded phone immutable. These are contact destinations only, not ownership verification.
- `0347_guest_order_claim_evidence.sql` adds one-way guest-order claim challenges/evidence and binds successful proof to the authenticated customer. `0348_guest_order_claim_attempt_exhaustion_guard.sql` and `0350_guest_order_claim_expiry_state_guard.sql` bound attempts and consumption by expiry.
- `0354_guest_order_claim_supersession_state.sql` adds a distinct cooldown-bound supersession state so expired/exhausted challenges can release the active slot without being falsely marked consumed. `0355_guest_order_claim_delivery_failure_state.sql` separately records provider delivery failure, excludes it from active challenges and evidence, and does not consume the OTP.
- `0356_guest_order_claim_opaque_request_tokens.sql` adds append-only per-request opaque handles. Only the HMAC digest is persisted; it is bound to the exact order, challenge and requesting customer. The internal challenge ID is not a public verification handle.
- `0349_non_allocating_minor_payer_projections.sql`, `0351_preserve_legacy_shared_payer_projection_cancellation.sql`, `0352_pending_vault_nonallocating_payer_projection_rebuild.sql`, and `0353_non_allocating_partial_cancellation_projection_constraints.sql` are the parallel financial-schema lineage: non-allocating floor/floor minor projections for current TAHAWY-backed snapshots, preserved legacy v4/v5 projections, and bounded table rebuilds retaining historical evidence and dependent guards.

API/UI owners: `src/lib/api/guest-order-claim.functions.ts`, `src/routes/account.tsx`, and `src/lib/api/order.functions.ts`. Contract/smoke owners: `tests/guest-order-claim-contract.test.ts`, `tests/guest-order-contact-email-contract.test.ts`, `tests/legacy-shared-payer-projection-cancellation.sqlite.test.ts`, and `scripts/test-d1-local.sh`. All listed test coverage is authored source until the approval hold is explicitly released and execution evidence is recorded.
