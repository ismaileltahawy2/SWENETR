# SWENETR — 48 Server Exports: Direct SQL and Delegated Write Map (38-row baseline + current 10-export addendum)

**Date:** 2026-11-21  
**Status:** Historical 38-export direct-SQL baseline plus current 10-export static addendum; not runtime acceptance  
**Branch:** `docs/execution-control-index-20261120`  
**Source:** `src/lib/api/commerce.functions.ts`  
**Source blob:** `2d787526d320582e9b404977b825fc8c76ab94d2`  
**Related:** `SWENETR-38-SERVER-EXPORT-ACTOR-AUTHORIZATION-MATRIX-20261118.md`, `SWENETR-CORE-COMMAND-WRITE-OWNERSHIP-MATRIX-20261114.md`.

## 1. Scope and reading rules

This pass classifies the direct SQL table references found inside each exported `createServerFn` body and records known delegated writers. It is intentionally not a repository-wide SQL writer closure: helper bodies, re-exported functions, triggers, dynamic SQL, DTO projection internals and runtime database behavior require separate inspection.

- **Direct writes** means INSERT/UPDATE/DELETE statements visible in the export body.
- **Delegated write** means the export calls a helper/writer that owns the persistence operation; the helper's behavior is not attributed to inline SQL.
- **Read helper** means the export delegates a read projection/query.
- **No inline SQL** does not mean no database access.
- Table names listed are source references, not proof of a particular tenant predicate, trigger execution, or migration application.

## 2. Export-by-export map

| # | Export | Direct reads / referenced tables | Direct writes | Delegated query/write owner | Domain ownership and key closure |
|---:|---|---|---|---|---|
| 1 | `registerAccount` | users, user_referral_codes, sessions, referral_tree_edges | users, sessions, referral_tree_edges | — | Identity & Access; registration attribution is a separate evidence family. Verify referral edge constraints and abuse limits. |
| 2 | `loginAccount` | users, rate_limits, sessions | rate_limits, sessions | — | Identity & Access; credential/session/rate-limit lifecycle. MFA, session inventory and global revocation remain target gaps. |
| 3 | `logoutAccount` | sessions | sessions | — | Identity & Access; current token/session only, not global device revocation. |
| 4 | `getAccount` | Via current-session helper | — | `currentUser` / session resolution | Identity & Access read projection; inspect DTO minimization and stale session behavior. |
| 5 | `listProducts` | Via catalog query | — | `listPublicCatalogOffers` | Product & Catalog read model; public visibility and currency snapshot correctness. |
| 6 | `listPublicStockoutRouteOptions` | Route option query | — | Inline query | Route & Fulfillment public discovery only; must not confer route or stock authority. |
| 7 | `createProduct` | canonical_product_identities, products | canonical_product_identities, products | `createCanonicalProductKey`, currency precision helper | Product & Catalog coordinates initial Inventory fact in same handler. Initial identity/listing/stock write coupling needs explicit transaction and failure analysis. |
| 8 | `replenishMerchantProductStock` | product_inventory_restock_events | — | Restock event SQL builder; migration 0172 trigger mutates products.stock | Inventory & Availability. Trigger is the quantity writer; event is immutable. Inspect exact trigger/readback/concurrency acceptance. |
| 9 | `deleteMerchantProduct` | products | products | — | Product & Catalog listing lifecycle. Confirm downstream order/history visibility and idempotent deletion. |
| 10 | `listPublicMerchants` | Via merchant query | — | `listPublicMerchantSummaries` | Merchant & Business Workspace public projection; privacy and bounded aggregation. |
| 11 | `placeOrder` | products, canonical_product_identities, orders, order_events, stockout route intent/snapshot/hops and route evidence | products, orders, order_events, stockout_route_order_intents, stockout_route_order_snapshots, stockout_route_order_snapshot_hops | — | Order Management coordinator across Inventory and Route. One atomic batch; immutable commercial snapshot and exact lost-ack readback are mandatory. |
| 12 | `getMyCustomerOrders` | Via customer-order query | — | `listCustomerOrders` | Order Management read projection, customer account-scoped. |
| 13 | `getMyCustomerOrderTimeline` | Via customer timeline query | — | `listCustomerOrderTimeline` | Order Management event projection; check event-level disclosure and cross-customer isolation. |
| 14 | `readAiCommerceResource` | orders and resource-specific query tables | — | `createSessionBoundAiTask`, `authorizeAiTask`, task/result ledgers, commerce read adapters | Intelligence & Agent Orchestration; read-only commerce projection. Verify every resource-to-owner/tenant mapping; no commerce write authority. |
| 15 | `prepareAiSupplierWorkspace` | ai_task_runs, ai_task_results | — | task factory, authorization, task state/result ledgers | AI prepare-only path. Supplier commercial workspace remains target-only; preparation must not create offers/orders/inventory. |
| 16 | `getMerchantDashboard` | Via merchant dashboard query | — | `getMerchantDashboardReadModel` | Merchant & Business Workspace / Order / Inventory projection. Review sensitive customer delivery/contact fields. |
| 17 | `updateOrderStatus` | orders, products, order events, commission/reserve/referral/Association/TAHAWY/surplus and route evidence families | orders, products, order_events, commission_allocations, commission_component_accruals, commission_reserves, association_pool_rewards, association_reward_tahawy, budget_surplus_tahawy_entries, budget_surplus_entries, route fulfillment evidence | `settleHeldReferralReserve` on held-reserve settlement/replay path | Order Management application coordinator; spans Inventory, Route, Attribution, Financial Ledger and Association. Preserve atomic fulfillment/cancel batches and separate held reserve reclassification. |
| 18 | `createOrderReportingConversion` | orders, exchange_rate_snapshots | — | `persistCurrencyConversion` | Pricing & Currency valuation evidence only; helper rejects settlement purpose. Inspect source FX quote provenance and immutable matching. |
| 19 | `reviewCanonicalProductIdentity` | canonical_product_identities, canonical_product_identity_events | canonical_product_identities, canonical_product_identity_events | — | Product & Catalog with privileged reviewer evidence; compare-and-set and event must remain atomic. |
| 20 | `submitPublicMessage` | public_messages | public_messages | — | Public intake/Experience. Retention, privacy, spam and abuse controls. |
| 21 | `getPublicStats` | Via aggregate query | — | `getPublicPlatformStats` | Public read model; no private/account-level disclosure. |
| 22 | `getOwnerBudgetSurplusLedger` | budget_surplus_entries, commission_allocations, orders, budget_surplus_tahawy_entries, owner_policy_settings, owner_policy_audit_events | — | — | Owner-only Financial Ledger read projection; do not conflate fiat and TAHAWY families. |
| 23 | `updateOwnerProjectShareException` | owner_policy_settings, owner_policy_audit_events | owner_policy_settings, owner_policy_audit_events | — | Governance/owner policy metadata, not money movement. Version, audit, activation and dual-control policy remain separate gates. |
| 24 | `getMyTahawyAggregationLedgerStatus` | tahawy_aggregation_book_entries and source reward/order records | — | — | TAHAWY & Association read projection. Ensure actor is source beneficiary and no live wallet exposure. |
| 25 | `recordMyTahawyAggregationChoice` | tahawy_aggregation_book_entries, referral_tree_rewards, orders, association_reward_tahawy, association_pool_rewards | tahawy_aggregation_book_entries | — | TAHAWY & Association claim/choice evidence only. No issuance, payout or live-currency transfer. |
| 26 | `createStockoutReferral` | products, canonical identities, users, orders, existing route chains/hops/legacy routes, restock events, notifications | stockout_route_chains, stockout_route_hops, stockout_referral_routes, stockout_route_legacy_hop_links, user_notifications | Existing-route readback helper | Route & Fulfillment; route creation is cross-merchant and must preserve exact identity, 3-sale eligibility, restock epoch, 3-hop cap and idempotency. |
| 27 | `listStockoutReferralCandidates` | orders, routes/chains/hops, products, canonical identities, users | — | — | Route & Fulfillment candidate projection; privacy and race with route creation. |
| 28 | `listMyStockoutReferrals` | routes, products, users, legacy links, chains/hops | — | — | Route & Fulfillment participant-scoped history; verify both source and receiving merchant visibility. |
| 29 | `listMyNotifications` | user_notifications | — | — | Experience / Messaging; account-scoped read. |
| 30 | `markMyNotificationRead` | user_notifications | user_notifications | — | Experience / Messaging; actor-scoped update and replay semantics. |
| 31 | `settleMyFulfilledReferralReserve` | Via settlement writer | — | `settleHeldReferralReserve` | Financial Ledger; reclassifies held reserve only, not a payout. Helper contract and exact row-set readback govern. |
| 32 | `approveAiTask` | ai_task_runs, ai_action_manifests | — | `recordTaskHumanApproval` / approval evidence ledger | Governance & Trust / AI control plane; approval evidence is not dispatch. Approver separation, policy release pinning and revocation semantics remain gates. |
| 33 | `listMyAiTaskRuns` | ai_task_runs, ai_task_results | — | — | AI task owner-scoped projection; tenant scope and DTO minimization. |
| 34 | `listMyAiTaskStateEvents` | Via task-state query | — | `listOwnedAiTaskStateEvents` | AI state/event projection; verify event disclosure and owner filter. |
| 35 | `getMyAiTaskResult` | ai_task_runs, ai_task_results | — | Result validation/readback helper | AI result read; task owner and exact result binding. |
| 36 | `listPendingAiTaskApprovals` | ai_task_runs, ai_action_manifests, ai_human_approval_records | — | Manifest validator and action command projection | Governance & Trust / AI; admin queue least privilege and separation of duties. |
| 37 | `getAiTaskAudit` | ai_task_runs, ai_task_state_events, ai_human_approval_records, ai_action_manifests, ai_human_approval_consumptions, ai_task_execution_plans, ai_task_results | — | — | AI audit read; minimize sensitive task inputs and preserve independent reviewer scope. |
| 38 | `listRecentAiTasks` | ai_task_runs, approval records, execution plans, results | — | — | AI operations read projection; admin scope, retention and safe projection. |

## 3. Direct-write concentration

The static scan shows the principal inline write concentration in:
- `placeOrder`: order, stock claim and route snapshot transaction.
- `updateOrderStatus`: order lifecycle, cancellation restoration and fulfillment allocation/evidence transaction.
- `createStockoutReferral`: route chain/hop and notification transaction.
- Identity entry points: registration, login and logout.
- Product admission and canonical identity review.
- TAHAWY claim, owner policy metadata and notification acknowledgement.

Several important write paths are **not inline** in the API handler:
- Inventory replenishment: immutable restock event + migration trigger owns quantity update.
- Held referral reserve reclassification: `settleHeldReferralReserve` writer.
- FX valuation: `persistCurrencyConversion` writer.
- AI approval: `recordTaskHumanApproval` and approval ledger.

This is why an inline DML scan alone is not a complete writer inventory.

## 4. Priority gaps after this pass

1. **P0 — Helper closure:** inspect each delegated writer and query adapter, record exact SQL targets, actor predicate, transaction/batch boundary, idempotency, lost-ack readback, trigger dependencies and test source.
2. **P0 — Read-model closure:** map DTO fields and source predicates for customer orders/timeline, merchant dashboard, public catalog/merchant summaries, notifications and admin AI projections.
3. **P0 — Route reachability:** reconcile generated route tree and server transport only after a canonical build; route source files are not proof of reachability.
4. **P1 — Migration linkage:** for every referenced table/trigger, record exact create/alter/trigger migration and ordering; fresh local D1 replay remains unexecuted.
5. **P1 — Authorization acceptance:** convert the static actor map into adversarial cases (cross-account, cross-merchant, admin-vs-owner, stale/revoked session, public abuse) only after helper predicates are fully mapped.

## 5. Non-authorization

No runtime or source code was changed. No new test suite was authored or executed. No schema/migration, financial writer, AI dispatch, branch integration, merge, deployment or public release was authorized or performed. This artifact is a static source trace only.


## 6. Current documentation-branch export-count refresh — 2026-11-21 (superseded count corrected)

The current `docs/execution-control-index-20261120` source blob for `src/lib/api/commerce.functions.ts` is `1f3f1183a977af5bffef12e2ee4ffed69090e117` and contains **48** exported `createServerFn` declarations. The 38-row table in Section 2 is historical and tied to source blob `2d787526d320582e9b404977b825fc8c76ab94d2`; it is not a complete map for the current source. The 46-export and earlier 38-export inventories are dated snapshots only.

The ten additional surfaces relative to the historical 38-export inventory are `updateMerchantProduct`, `getCanonicalProductIdentityLifecycle`, `getCanonicalIdentityReviewerRoster`, `getCanonicalProductIdentityDuplicateCaseHistory`, `submitCanonicalIdentityDuplicateCandidate`, `setCanonicalIdentityReviewerAuthorization`, `adjudicateCanonicalProductIdentityDuplicate`, `getCanonicalIdentityAssociationLedgerEvidence`, `getCanonicalProductIdentityDuplicateImpactQueue`, and `recordCanonicalIdentityDuplicateDisposition`. The current actor classes, line index and test/UI crosswalk are in the current-branch addendum to `SWENETR-38-SERVER-EXPORT-ACTOR-AUTHORIZATION-MATRIX-20261118.md`.

The helper/trigger/DTO closure gap remains open: export declarations do not include all delegated SQL, migration-trigger effects, re-exported functions, dynamic SQL, or read-model internals. Do not treat 48 declarations as a complete writer inventory.

## 7. Delegated helper source trace — 2026-11-21

This pass inspected the current branch source for the two high-impact delegated write paths below. It is static source evidence, not a claim that the current branch HEAD has completed CI or hosted D1 acceptance.

### 7.1 Held referral-reserve reclassification

**Source:** `src/lib/commerce/referral-settlement-writer.ts` (blob `6e44d764b20c11b3fa6ba58dcdfed209bbb009e3`), called by `settleMyFulfilledReferralReserve` in `src/lib/api/commerce.functions.ts`.

- Actor boundary: authenticated merchant only; the writer receives the server-derived actor and allocation ID, not caller-supplied amounts, beneficiaries, currency, status or attribution snapshot.
- Source eligibility: reloads verified attribution and requires the fulfilled order to belong to the actor, currency and immutable precision to match, and the allocation referral share to equal the persisted attribution amount.
- Determinism: derives stable settlement/reward/path/reclassification identities from the allocation and immutable attribution; snapshots registration ancestry and transaction route participants.
- Write set: one D1 batch creates the preparing settlement header, exact reserve reclassifications, held Budget Surplus destinations, held tree/transaction rewards, tree path contributions, transaction route-role evidence and audit event, then commits the header.
- Recovery: `executeD1BatchWithReadback` plus exact primary readback validates the header and every expected child row. Same-allocation replay returns the original receipt; after a failed batch it rebuilds attribution only after a primary read confirms no settlement header exists. Ambiguous/unavailable readback fails closed.
- Boundary: reserve reclassification creates held destinations; it does not pay out, release reserves externally, or move money out of the platform.

**Test source:** `tests/referral-settlement-writer-sqlite.test.ts` (blob `763fe1370ace3d3b0ea0c214e2dd1e16f208ad9e`) replays the full migration chain and covers exact destination conservation, no-attribution Budget Surplus, same-key replay, pre-commit race retry, concurrent same-allocation attempts, and injected failure/rollback. Treat the test as source evidence unless the exact SHA/workflow is cited separately.

### 7.2 Merchant inventory restock event writer

**Sources:** `src/lib/commerce/restock-event-sql.ts` (blob `bd6bb26a4b0ecf4d15dafbe12afa4e07a33a093c`), `replenishMerchantProductStock` in `src/lib/api/commerce.functions.ts`, and migration `0172_product_inventory_restock_events.sql`.

- Actor boundary: authenticated merchant; product ownership, active/non-deleted state and stock ceiling are part of the insert predicate.
- Idempotency/recovery: caller UUID key is unique; exact same-key replay must match product, merchant and quantity. Ambiguous insert acknowledgement is reconciled by primary readback; if readback is unavailable, the handler does not claim success or blindly repeat the stock mutation.
- Write ownership: the application inserts one append-only restock event; the migration trigger validates prior stock/next epoch and applies the resulting stock to `products.stock`. The handler does not issue a direct stock update.
- Epoch grain: merchant + canonical product identity, shared across duplicate listings. A zero-to-positive transition starts the next durable epoch; positive-stock replenishment stays in the current epoch. Order cancellation restoration is a separate audited order transition and never increments the restock epoch.

**Test source:** `tests/product-inventory-restock-events.test.ts` (blob `7beda7d6ade8499c1032009aa27a872edfc7be8d`) replays the full migration chain and covers epoch start/increment, shared identity epoch across duplicate listings, caller-forged stock/epoch rejection, immutable append-only events, idempotency-key uniqueness, and separation from order cancellation/restoration.

### 7.3 Customer and merchant read-model source trace

**Sources:** `src/lib/commerce/customer-order-queries.ts` (blob `adb3d4b10a513927020f7482cff5add6c54b01bf`) and `src/lib/commerce/merchant-dashboard-queries.ts` (blob `3b744c4676d7bf47ba2618e993e45e261a804d42`).

- Customer order history requires a non-empty customer ID, repeats `orders.customer_user_id = ?` in SQL, returns a bounded newest-first projection with persisted currency precision, and excludes customer phone/delivery address. Customer timeline repeats both customer and order ownership and exposes only `created/accepted/fulfilled/cancelled`; internal notes and financial/guard event types are excluded.
- Merchant dashboard queries require a non-empty merchant ID and scope product, order, KPI and currency-grouped sales queries to that merchant. The order projection intentionally includes customer name only; phone and delivery address are not selected. Order timeline repeats merchant + order ownership and uses the same customer-visible lifecycle event whitelist.
- Fulfilled sales are grouped by currency and `currency_minor_digits`, not collapsed into one cross-currency scalar. The aggregate still lacks immutable currency-definition release identity; that remains G-06 and must not be inferred from the numeric precision snapshot.
- Product dashboard projection exposes latest restock epoch/event/time at merchant + canonical identity grain, with unlinked listings scoped to their own product ID. This is a read model only; restock event insertion and stock mutation remain owned by the append-only event + migration trigger path above.

**Test sources:** `tests/customer-order-queries.test.ts` (blob `c16a50d49b8baf301a300add8a5d58e31f4da92b`) and `tests/merchant-dashboard-queries.test.ts` (blob `1f371d2476872bb022d8fed7819c45b1e5273a88`) contain SQL-scope, field-minimization, event-whitelist, currency/precision grouping, and SQLite fixture assertions. These are test-source observations; no new test execution is claimed in this documentation pass.

### 7.4 Authenticated FX reporting-conversion writer

**Sources:** `createOrderReportingConversion` in `src/lib/api/commerce.functions.ts` (blob `1f3f1183a977af5bffef12e2ee4ffed69090e117`); `src/lib/commerce/currency-conversion-writer.ts` (blob `f199ea7f06e27138404683de1ee4e34187f6bdfb`); `src/lib/commerce/currency-conversion-idempotency.ts` (blob `c9a6b99bd71de585c36f4e7a7fb11974a2cff6bd`).

- Actor/ownership: authenticated merchant; order lookup is scoped by both order ID and authenticated merchant ID and requires `status='fulfilled'`. Client input supplies only order ID and rate-snapshot ID. Amount, source currency and source precision come from the stored order snapshot.
- Rate: handler loads an immutable rate row and checks source-currency compatibility; writer reloads it, validates source/target pair, fixed scale and positive rate, then recomputes target minor units using integer arithmetic and the selected rounding rule.
- Precision: source precision is read from the immutable order row. Target precision still uses runtime `getCurrencyMinorDigits`; it is not bound to immutable `currency_definition_release_id`. This is an open registry/release-lineage gap, not permission to infer or backfill a release ID.
- Financial boundary: server action writes `purpose='reporting'` only. Reusable writer accepts reporting/comparison and rejects settlement; migration 0052 independently rejects direct settlement inserts. Conversion evidence does not move money or settle commissions, reserves, TAHAWY or wallets.
- Idempotency/recovery: logical identity is purpose + reference type + reference ID + rate snapshot ID. Exact immutable retries reuse the row; conflicting amount/currency/precision/rounding/rule-version payloads are rejected. Database uniqueness is authoritative under concurrency. Ambiguous insert acknowledgement is reconciled by reading the stored row; unavailable readback fails closed.
- Storage: signed 64-bit amount bounds are checked and values are bound as decimal strings. Database guards bind currency pair to the referenced immutable rate snapshot and prohibit update/delete.

**Tests:** `tests/currency-conversion-writer.test.ts` (blob `529d15a2941b4f4bea70fed14088d6d836b8471a`) covers exact retry, fulfilled-order source amount/currency/precision, concurrent identical/conflicting attempts, ambiguous acknowledgement/readback, missing snapshot, 64-bit boundaries, precision/arithmetic mismatch and settlement rejection. `tests/currency-conversion-idempotency-sqlite.test.ts` (blob `b03bd2846efdcd6ef0f6f9407363a830ce0a3221`) covers SQL duplicate/conflict guards, immutable evidence and snapshot chronology. Migrations 0018, 0022, 0052 and 0073 provide the corresponding table/trigger boundaries.

**Open acceptance gaps:** the selected rate snapshot is client-selected and is not joined to authenticated provider evidence; no production FX snapshot-ingestion writer was found. Target precision remains runtime-derived rather than release-bound. Existing tests use isolated SQLite and writer adapters; they do not establish deployed Worker/D1 acceptance. Static source trace for this reporting writer is closed, but trusted FX provenance, canonical currency-definition release provenance and hosted runtime acceptance remain open.

### 7.5 AI approval, one-time consumption and dispatch boundary

**Sources:** `approveAiTask` and `listPendingAiTaskApprovals` in `src/lib/api/commerce.functions.ts` (blob `1f3f1183a977af5bffef12e2ee4ffed69090e117`); `src/lib/ai/approval-evidence-ledger.ts` (blob `de8d629cdc934f44fabc5aef0ca94e010e35ba51`); `src/lib/ai/approval-task-transition.ts` (blob `f69f4095a9b56a98dea4b9ef26f9c92ebc9b16e2`); `src/lib/ai/action-command-registry.ts` (blob `bc7acf28055e817d3d6c1d598eb9233695320ec2`).

- Reviewer boundary: approval queue and write endpoint require the server-configured `SWENETR_ADMIN_USER_ID` to match the authenticated first-primary session. Requester and approver must differ. Task, tenant, single-resource scope, policy version, action manifest digest and expiry are checked against persisted evidence.
- Evidence boundary: approval records are append-only and immutable (migration 0191). The SQL trigger binds evidence to the exact persisted task in `awaiting_approval`, its approval reference, requester, tenant, resource, policy version and task time window. A caller-claimed approver identity cannot replace the server-derived session identity.
- Consumption boundary: migration 0188 couples a single consumption INSERT to the `awaiting_approval → executing` task transition and append-only event in the same SQLite statement. Migration 0191 requires an exact persisted approval record and valid consumption time; primary/unique constraints prevent replay. `consumeApprovalAndAdvanceAiTask` reloads task, approval and manifest before attempting consumption.
- Critical activation finding: `AI_ACTION_COMMANDS` is intentionally empty; every future command requires a domain-owned payload schema, resource/version revalidation, idempotency semantics and an explicit execution policy. `persistAiActionManifest` returns `dispatchable:false`; admin queue sets `approvalEligible` only when a matching executable command exists; the UI states approval does not execute the commercial action. The current API contains no call to `consumeApprovalAndAdvanceAiTask`. Therefore, approval evidence/consumption machinery is not an active business-command executor.
- Revocation gap: the persisted approval row is immutable and its schema permits status values `approved/revoked`, but the inspected code exposes no append-only revocation event/overlay or revocation endpoint. Do not mutate the immutable row or claim revocation is implemented. Before any command can be enabled, define an append-only revocation/suspension fact and make consumption check it atomically with the approval and task transition.
- Test source `tests/ai-approval-task-transition.test.ts` (blob `2ef84a1bbc67ae4b9b06607f49bb5d4fffc8df35`) covers SQL binding, exact digest, immutable evidence, one-time consumption and atomic task advancement. `tests/ai-approval-consumption.test.ts` (blob `310c8f262bd1994b9694fbb22f66f81d03e7a84c`) proves the retired caller-supplied tuple entry point fails closed. These are source-level test observations; no new execution is claimed.

**Disposition:** keep AI command execution disabled. The next safe AI governance work is a separately designed revocation/audit contract and end-to-end tests, but it remains subordinate to domain-owned commerce/financial gates. Do not populate the command registry or connect dispatch as part of this trace.

### 7.6 Public catalog, merchant directory and platform-stat projections

**Sources:** `listProducts`, `listPublicMerchants` and `getPublicStats` in `src/lib/api/commerce.functions.ts` (blob `1f3f1183a977af5bffef12e2ee4ffed69090e117`); `src/lib/commerce/catalog-queries.ts` (blob `8688f91b4997b5d88abb226c875ca7d9006f2998`); `src/lib/commerce/public-merchant-queries.ts` (blob `23a1dbaff91c51a3039f888d5212f863995867f2`); `src/lib/commerce/public-stats-queries.ts` (blob `629202c3249de15de807daad571b4d805a14c863`); AI projection allow-lists in `src/lib/ai/commerce-read-projections.ts` (blob `ad5cbaeba9ba82bfeeafe921aacbc2923b390587`).

- Public catalog: unauthenticated GET returns active, non-deleted product offers only, ordered deterministically and bounded to 60. Projection includes product ID/title/description/category/price/currency/precision/stock/status/created time; it omits owner account ID, merchant contact and identity-review internals. Read-only query has no write statements.
- Public merchant directory: unauthenticated GET returns only merchant display name and count of active, non-deleted listings; it excludes accounts without active listings and does not select account ID, email or phone. Bounded to 100, deterministic ordering.
- Public platform stats: aggregate-only counts for registrations, active products, orders and fulfilled orders; no entity rows or contact fields are returned.
- AI boundary: explicit allow-list projectors normalize field names and discard extra properties for public catalog, public merchant and public stats. Existing AI projection tests assert that injected account IDs, email/phone, customer details and unexpected fields do not cross the projection boundary.
- Consumer: homepage `src/routes/index.tsx` calls the public catalog and merchant directory endpoints. The AI read adapter consumes the same domain projections after capability authorization. No public write path is exposed by these read query modules.

**Tests:** `tests/catalog-queries.test.ts` (blob `f2e911b1538f2d77e0b0ea95fcda22a57665db6f`), `tests/public-merchant-queries.test.ts` (blob `cf5d3acc25aa74d7de307e64b95d639764dd81d8`), `tests/public-stats-queries.test.ts` (current blob to be refreshed on the next exact source/test scan), and `tests/ai-commerce-read-projections.test.ts` (blob `f3d33a9256953fb553cac191a9459d6537fcf2f1`) provide query and allow-list coverage. Static source trace is closed for these three public projections; generated route reachability and deployed privacy acceptance are not implied.

### 7.7 User notification inbox and route-audit boundary

**Sources:** `listMyNotifications` and `markMyNotificationRead` in `src/lib/api/commerce.functions.ts` (blob `1f3f1183a977af5bffef12e2ee4ffed69090e117`); route-creation writer in the same source; migrations 0114, 0118–0119 and 0125–0128; UI consumer `src/routes/dashboard.tsx` (blob `f267e395531cd6e7b41e9ce04115dcf6d2f85687`).

- Read scope: both inbox operations require an authenticated first-primary session. Listing filters by `user_id = actor.id`, is newest-first and bounded to 100. Unauthenticated callers receive an empty list. Mark-read updates only the row matching both notification ID and authenticated user ID; it does not accept a target user or mutate route identity.
- Write ownership: stockout route creation derives the two recipients from the authenticated source merchant and validated receiving merchant, then inserts both route-linked notifications in the same D1 batch as the route/hop/chain evidence and route status transition. Message text is fixed server-authored copy, not caller-supplied content. A guard insert with NULL recipient is intentionally a constraint-failing sentinel if the expected route + two-recipient notification evidence is incomplete; it forces the atomic batch to fail rather than silently commit partial delivery evidence.
- Audit immutability: migration 0114 defines route-linked stockout notifications with unique (route, recipient, kind). Migrations 0118–0119 and 0125–0128 progressively scope immutable identity/content and no-delete guards to stockout audit rows while allowing `read_at` changes. The guards also prevent an unrelated notification row from being reclassified into stockout audit evidence.
- UI: merchant dashboard renders only the signed-in merchant's inbox and exposes a mark-read action; after successful server acknowledgement it updates local read state. No customer contact/address fields are present in the notification DTO.
- Evidence boundary: source-level handler/query/trigger/UI linkage is confirmed. New test `tests/user-notification-inbox-security.test.ts` ties the exact handler SQL strings to SQLite assertions for per-user inbox isolation and denial of mark-read against another user's notification ID. Existing stockout route migration tests separately prove route-linked notification identity/content immutability, no-delete behavior, and permitted read-state updates. This is source/isolated-SQLite regression evidence; it is not a full Worker handler test or deployed D1 privacy acceptance.

### 7.8 Public stockout route options and direct order-intent revalidation

**Sources:** `listPublicStockoutRouteOptions` and `findValidStockoutRouteIntent` in `src/lib/commerce/stockout-route-queries.ts` (updated blob after commit `f8cc0264310f8702a0674783b86810ab4f0e8dc1`); public GET adapter and `placeOrder` in `src/lib/api/commerce.functions.ts`; storefront consumer `src/routes/index.tsx`; migrations 0146, 0173, 0221 and 0222.

- Public options are read-only and bounded to 300. They require a verified canonical identity, active/non-deleted receiving listing with positive stock, a route in notified/hidden terminal visibility state, exact source/receiver listing ownership and canonical identity, contiguous parent-linked hop sequence 1–3, exact root product/merchant, and null-safe equality of both source and receiving restock epochs between legacy route row and linked hop snapshot.
- Direct order intent is separately revalidated by route ID; a public option is not treated as an authorization token. The API also binds the route's receiving product/merchant to the current product and rechecks canonical identity before attempting order creation.
- **Gap found and fixed in this pass:** the direct `findValidStockoutRouteIntent` query originally checked the linked hop's product/merchant/canonical/year/chain identity but omitted the two restock-epoch comparisons that the public option query already enforced. A caller who knew a hidden/stale route ID could therefore pass the helper's preflight for a route/hop pair whose epoch snapshots differed. Added `h.source_restock_epoch IS r.source_restock_epoch` and `h.receiving_restock_epoch IS r.receiving_restock_epoch` to the direct intent query. SQLite `IS` preserves exact NULL-safe equality; unknown legacy NULL values match only NULL and cannot be inferred from current stock.
- Order creation then uses a single D1 batch with conditional order-intent and immutable order-snapshot inserts plus NOT NULL guard sentinels; the snapshot captures the exact chain root, terminal hop, ordered hop count and hop IDs. Migration 0222's compatibility-link guard validates route/hop epoch equality on new links, while the new helper check also protects direct lookups of pre-existing legacy links.

**Tests:** existing `tests/stockout-route-queries.test.ts` covers public visibility and contiguous chain/handoff checks. Added a regression (commit `a60609e8d0cf468e3016f37a36b4698df582a535`) that independently mutates the route source epoch, receiving epoch to NULL, and receiving epoch to a different integer, and requires direct intent lookup to return null in all three cases. Existing `tests/stockout-route-storefront-contract.test.ts` covers storefront wiring and route-aware order snapshot creation.

**Verification boundary:** source and test commits are present; this pass did not execute Bun locally. CircleCI must confirm the exact final head. No migration/schema change, route-state rewrite, financial change or architecture redesign was made.

### 7.9 AI read capability, task result and audit projections

**Sources:** `readAiCommerceResource`, `prepareAiSupplierWorkspace`, `listMyAiTaskRuns`, `listMyAiTaskStateEvents`, `getMyAiTaskResult`, `listPendingAiTaskApprovals`, `approveAiTask`, `getAiTaskAudit` and `listRecentAiTasks` in `src/lib/api/commerce.functions.ts` (blob `1f3f1183a977af5bffef12e2ee4ffed69090e117`); `src/lib/ai/capability-registry.ts` (blob `56127b8c378c244fc23e16a0dd0a276be5948246`); `src/lib/ai/task-authorization.ts` (blob `517ed1c3f45fdd97932a5a13fb73cd07574188af`); `src/lib/ai/task-state-event-queries.ts` (blob `ecaab3463246cf4e3a2b774b3910b3cd46d42416`); `src/lib/ai/task-result-readback.ts` (blob `46a752e65b567c4a9453ddd0aac891a9131eb46e`); UI `src/routes/ai.tsx` (blob `ed0b955016a1e7cfc5a55223cc4cec15d0b61793`).

- Capability policy: registry contains public catalog/merchant/stats reads, own customer/merchant orders and timelines, own merchant inventory reads, and supplier proposal preparation. Every entry has executionEnabled=false; there are no execute-mode capabilities. Capability/resource/role/scope identity is explicit and the read API validator derives accepted IDs from this registry.
- Request boundary: read adapter requires first-primary human session, strict input schema, one capability and one resource, short-lived task envelope, same authenticated principal/tenant, and role/resource-owner authorization. Timeline requests additionally preflight the exact order against the actor's customer_user_id or merchant_id. Public capabilities use bounded public projections; private list queries receive the authenticated actor ID.
- Data boundary: catalog/merchant/stats, customer order, merchant order, merchant inventory and timeline outputs pass through explicit allow-list projectors. Customer phone/name/address are excluded from AI-facing merchant order projection; internal owner/canonical-identity verification fields are excluded from inventory projection; timeline exposes only customer-visible lifecycle type/time.
- Lifecycle: task creation is idempotent by actor/tenant/request key. Exact retries recover and replay the stored result without redispatching the read adapter. The result is persisted with sideEffectsPerformed=false, then the state advances through queued → policy_checked → dispatched → succeeded. Failed/rejected terminal results may be read by their owner only as explanation/warnings with output removed; successful read/prepare outputs must match the task mode. Task history is limited to the authenticated human principal + tenant; event history is bounded to 50 and excludes actor IDs.
- Admin audit: pending approvals, task audit and recent cross-tenant task index require the configured SWENETR_ADMIN_USER_ID to match the authenticated first-primary actor. The admin audit returns full manifest/result details but marks manifest and plan dispatchable=false; ordinary user task history/result endpoints remain owner-scoped.
- Supplier preparation is a prepare-only in-memory proposal. It requires a supplier session and own supplier_workspace resource, and it does not create supplier records, offers, stock, orders or approval evidence.

**Tests:** `tests/ai-capability-registry.test.ts` (blob `ace8e5889e50d32d4c2aeb66a15df6cfd6abc4d9`) covers registered roles/resource scopes and execution denial; `tests/ai-task-authorization.test.ts` (blob `8b3db5f8f6eee5b45a9d5a86f8f3f6900cc7cde3`) covers principal, tenant, owner and mode boundaries; `tests/ai-commerce-read-projections.test.ts` (blob `f3d33a9256953fb553cac191a9459d6537fcf2f1`) covers PII/internal-field allow-lists; `tests/ai-task-read-lifecycle.integration.test.ts` (blob `c7657d8cb779f11d864ac7ffa8af943dc3135a09`) covers the isolated SQLite state/result lifecycle; `tests/ai-task-result-api.test.ts` was aligned in commit `0634765e13ebeaf0243ed8f356a378448ddfb794` with the implementation's terminal states (`succeeded/failed/rejected`) and owner-safe result projection.

**Disposition:** static source/DTO mapping is closed for the registered read and supplier-prepare capabilities. It does not establish live Worker authentication integration, deployed D1 isolation, external AI provider behavior, or any command execution. Keep AI execution disabled. Approval revocation remains a separate open prerequisite before any future command activation.

### 7.10 Owner Budget Surplus, TAHAWY and reviewer Association evidence DTOs

**Sources:** `getOwnerBudgetSurplusLedger`, `updateOwnerProjectShareException`, `getMyTahawyAggregationLedgerStatus`, `recordMyTahawyAggregationChoice` and `getCanonicalIdentityAssociationLedgerEvidence` in `src/lib/api/commerce.functions.ts` (blob `1f3f1183a977af5bffef12e2ee4ffed69090e117`); `src/lib/commerce/budget-surplus-access.ts` (blob `2d91785adec2f7aac616874a87d67e72adb8595a`).

- Owner Budget Surplus: first-primary session and exact configured `SWENETR_OWNER_USER_ID` equality are mandatory; missing actor/config fails closed. Entries join through commission allocation to the source order and retain the order's currency precision. Live-currency totals group by currency + bucket + minor digits, so incompatible precision contexts are not summed together. TAHAWY amounts remain decimal strings; the handler explicitly avoids SQLite numeric casts/SUM for values beyond SQLite integer range. The response is read-only and bounded to 500 recent entries; separate policy metadata and its immutable audit history are returned for owner display.
- Project-share exception: the only write endpoint is separately owner-authorized, requires an explicit confirmation phrase, reason and idempotency key, then writes policy audit evidence and versioned policy state in one batch. It changes policy metadata only and does not move funds or bypass ledger guards.
- TAHAWY aggregation status: query binds `account_user_id=actor.id`. Because the current historical schema does not persist a trusted currency-definition release ID, any non-empty book fails closed instead of fabricating precision lineage. An empty book may be reported as empty/planning-only; issuance, live-currency settlement and market trading flags remain false.
- TAHAWY choice: authenticated merchant only. A direct-live-currency choice is rejected until a distinct threshold-level decision contract exists. The handler loads the source entitlement and beneficiary server-side, checks held status, fulfilled order, exact source amount/currency/precision and replay/reversal state, and records only an append-only choice claim. It does not pay cash or issue SWENETR.
- Association reviewer evidence: owner or currently authorized independent reviewer only; candidate and canonical identity membership are checked before reading. Evidence is bounded to 500 rows; if truncated, reconciliation is null rather than partial. Live minor units are validated as safe integers then converted to BigInt; TAHAWY decimal strings are validated before BigInt arithmetic. Reconciliation labels itself as recorded facts against snapshots, not a settlement balance.

**Tests:** `tests/budget-surplus-access.test.ts` (blob `243a942463c3d352663340104e9e6cb51b4fe8a0`) verifies exact owner equality and fail-closed configuration; `tests/budget-surplus-ledger.test.ts` (blob `0adebac69aabcfb70f7dc4bb16db918d1699a7ad`) covers allocation conservation, currency mismatch, over-allocation and append-only guards; `tests/owner-policy-settings.test.ts` (blob `f298e0b73e4eb36adb7c074779db139a0f9d0afe`) covers audited/idempotent owner policy changes. New `tests/owner-financial-read-model-contract.test.ts` (commit `cb34544586f447c6d60e96c31dc29e1dc32b291f`) ties the owner and TAHAWY endpoint DTO contracts to the source: owner-only primary read, per-currency precision grouping, exact TAHAWY strings, fail-closed non-empty legacy books and disabled live settlement/issuance.

**Disposition:** static source/DTO mapping is closed for Budget Surplus owner reads, TAHAWY aggregation and Association reviewer evidence. No new financial posting, payout, reserve release, TAHAWY issuance, cash settlement or production action is authorized. The missing currency-definition release ID remains an intentional fail-closed gate, not a reason to synthesize precision or change existing records.

### 7.11 Remaining helper-closure sequence

1. Run notification inbox ownership, stockout direct-intent epoch, AI result DTO and owner financial DTO regressions together on exact-head CI; retain the existing full-chain route-notification, stockout route and ledger migration suites.
2. Complete supported Worker handler integration for critical owner/reviewer/notification endpoints and verify deployed D1 separately; source/SQLite tests do not establish hosted runtime acceptance.
3. Close G-06 currency-definition release provenance only after written dataset-specific rights clarification and byte-preserving official source capture. The clarification request draft is internal/not sent; external contact or licence acceptance requires explicit owner authorization.
4. Refresh source blobs, migration dependencies, exact-head CI and supported Worker/D1 evidence. No hosted or production acceptance is implied by source inspection or isolated SQLite tests.

No application source, schema, migration, policy, route, UI or financial behavior was changed by this documentation trace. The only source-tree changes in this pass are test files. No tests were executed in this pass; no hosted D1, production migration, payout, reserve release, merge or deployment is claimed or authorized.

## 2026-11-21 — Current 48-export direct SQL addendum

The original 38-row direct-SQL map remains a historical source trace. A current scan of `src/lib/api/commerce.functions.ts` at blob `07bf497d50ce585fd26f5fa4baf5b52198598e23` (4,064 lines; 48 exported server functions) identified ten additional exports not present in that original map. The following table records their current direct SQL and delegated persistence surfaces. It does not claim a complete trigger/migration closure or runtime acceptance.

| Current export | Direct reads / referenced tables | Direct writes | Delegated query/write owner | Domain ownership and key closure |
|---|---|---|---|---|
| `updateMerchantProduct` | `merchant_product_mutation_events`, `products` | `products`, `merchant_product_mutation_events` | `digestKey`; first-primary session and exact receipt readback | Product & Catalog listing update; merchant-scoped mutation receipt is append-only. Only title, description, category and EGP price are writable; inventory, currency and canonical identity are excluded. |
| `getCanonicalProductIdentityLifecycle` | `canonical_product_identities`, `canonical_product_identity_lifecycle` | — | — | Product & Catalog reviewer read model; exact configured admin identity; bounded 250 rows. No mutation. |
| `getCanonicalIdentityReviewerRoster` | `canonical_identity_reviewer_authorization_events` | — | — | Governance & Trust / Product Identity review control; exact configured admin identity; latest immutable reviewer grant/revoke event per account, bounded 100. |
| `getCanonicalProductIdentityDuplicateCaseHistory` | `canonical_product_identity_duplicate_candidates`, `canonical_product_identity_duplicate_adjudications`, `canonical_product_identity_duplicate_dispositions`, `canonical_identity_active_reviewers` | — | — | Owner admin or active independent reviewer; candidate-scoped bounded history. No case mutation. |
| `submitCanonicalIdentityDuplicateCandidate` | `canonical_product_identities`, `canonical_product_identity_duplicate_candidates` | `canonical_product_identity_duplicate_candidates` | UUID generation; exact identity-pair readback | Configured admin may append a suspicion record only. Pair IDs are normalized/sorted; no product or order merge is performed. |
| `setCanonicalIdentityReviewerAuthorization` | `canonical_identity_reviewer_authorization_events` | `canonical_identity_reviewer_authorization_events` | Caller-keyed idempotency and exact readback | Configured admin grant/revoke authority; self-grant prohibited; append-only reviewer authorization evidence. |
| `adjudicateCanonicalProductIdentityDuplicate` | `canonical_product_identity_duplicate_candidates`, `canonical_product_identity_duplicate_adjudications`, `canonical_identity_active_reviewers` | `canonical_product_identity_duplicate_adjudications` | Caller-keyed idempotency and exact readback | Active independent reviewer only; submitter cannot adjudicate own case. A duplicate outcome is evidence, not a merge instruction. |
| `getCanonicalIdentityAssociationLedgerEvidence` | `canonical_product_identity_duplicate_candidates`, `canonical_product_identity_association_ledger_evidence`, `canonical_identity_active_reviewers` | — | Read-only allocation-grain evidence view | Owner admin or active reviewer; verifies candidate/identity membership; bounded 500; mixed currencies and TAHAWY units remain separate. |
| `getCanonicalProductIdentityDuplicateImpactQueue` | `canonical_product_identity_duplicate_impact`, `canonical_product_identity_listing_admission`, `canonical_product_identity_duplicate_financial_overlap`, `canonical_product_identity_duplicate_financial_currency_scope`, `canonical_product_identity_duplicate_financial_impact`, `canonical_product_identity_duplicate_case_state`, `canonical_identity_active_reviewers` | — | Read-only impact/case-state views | Owner admin or active reviewer; bounded 100; mixed-currency minor-unit totals are suppressed; PII excluded. |
| `recordCanonicalIdentityDuplicateDisposition` | `canonical_identity_active_reviewers`, `canonical_product_identity_duplicate_adjudications`, `canonical_product_identity_duplicate_candidates`, `canonical_product_identity_duplicate_dispositions` | `canonical_product_identity_duplicate_dispositions` | Generated immutable ID; exact adjudication readback | Active independent reviewer distinct from submitter and adjudicator. A separate-migration disposition requires a confirmed duplicate outcome; it does not perform a merge or migration. |

### Current 48-export boundary

- The actor/authorization matrix is refreshed to 48 declarations in `SWENETR-38-SERVER-EXPORT-ACTOR-AUTHORIZATION-MATRIX-20261118.md`; its 48-row table carries current line numbers for the exact source blob above.
- All nine canonical-identity reviewer/admin exports are imported/called by `src/routes/admin.product-identity-review.tsx`, with route-contract coverage in `tests/admin-product-identity-review-route.test.ts`. No navigation link from `developer.tsx` or `dashboard.tsx` was found. `build`/`typecheck` run `tsr generate` before compilation, but deployed browser role-session acceptance remains unverified.
- The current 48 declaration count is 39 commerce/core exports + 9 AI-support exports. It is not a count of routes, independently authorized business capabilities, SQL writers, or deployable modules.
- These ten endpoint traces are static direct-SQL inspection. Trigger semantics, every delegated helper, DTO field purpose, route transport reachability and cross-tenant adversarial acceptance remain separate closure tasks. No role expansion, UI exposure, migration, identity merge, financial correction, payout, settlement, deployment or publication is authorized.
