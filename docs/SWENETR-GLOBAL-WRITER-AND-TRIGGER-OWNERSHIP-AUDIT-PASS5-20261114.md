# SWENETR Global Writer and Trigger Ownership Audit — Pass 5
Date: 2026-11-14

## 1. Purpose and evidence boundary

This pass extends the inventory/stockout work from Pass 4 into the principal commerce, financial, FX, TAHAWY and AI-support write paths. It identifies the source-side command owner, helper-owned SQL, database-trigger side effects, transaction boundaries and the remaining proof gaps required before adapter extraction.

Repository snapshot inspected: `docs/core-architecture-boundary-map-20261114`, tree HEAD `a7c59239ddfba3a12284a0bd44c0b0a1817a6fe3`. The tree contains 244 TypeScript/TSX files under `src/` and 213 migration files. The complete 2,957-line `src/lib/api/commerce.functions.ts` file was scanned for inline DML/batch sites. Additional direct reads covered the inventory event SQL, referral settlement writer, FX conversion writer, TAHAWY claim path, AI ledger writers and the named migration guards below.

**Scope limitation:** this is a cross-domain writer map, not a mathematically exhaustive writer closure over every source file, migration body, generated artifact, test fixture or deployment. Repository-wide alias/re-export/import analysis and a complete SQL/trigger body scan remain open. GitHub code search was not used as branch-head evidence because its results resolved to a different snapshot. No claim is made that the checked-in migration set equals the migrations applied to production D1.

## 2. Command and write ownership map

| Write family | Source command / owner | Direct or delegated writes | Database side effects / boundary |
|---|---|---|---|
| Account and registration | `commerce.functions.ts` registration/login/logout paths | users, sessions, referral-tree registration edges, rate limits | Session and rate-limit writes are separate from commerce ownership. Registration edge insertion is conditional on the supplied active referral code; a fallback root edge is also guarded. |
| Product admission and listing | `createProduct`, product deletion/pause and canonical identity review in `commerce.functions.ts` | canonical identity admission; initial `products` insert with stock; product pause/soft-delete; identity status compare-and-set plus actor event | Identity review update and event are batched with a changes()-dependent audit insert. Product ownership and identity status remain distinct facts. |
| Order placement | `placeOrder` in `commerce.functions.ts` | conditional stock decrement, pending order insert, creation event; when routed, route intent and immutable route/snapshot-hop evidence | One D1 batch. Order insert depends on successful conditional stock decrement. Route ID is discovery input only; the route is revalidated before this batch and database guards verify the durable route/snapshot relationship. |
| Order cancellation | `updateOrderStatus` cancellation branch | conditional order transition to cancelled, then stock restoration only when the preceding order update changed exactly one row, then cancellation event | One ordered D1 batch. This is a compensating stock restore, not a merchant restock event and not a restock-epoch increment. |
| Fulfillment and allocation | `updateOrderStatus` fulfillment branch | allocation at current 250bp policy; four component TAHAWY accruals; referral reserve; Association rewards/TAHAWY/reserves/surplus; order fulfilled transition; route fulfillment evidence; commission event and reconciliation guard | One ordered D1 batch with explicit conditional dependencies and conservation checks. Ambiguous acknowledgement is reconciled through complete immutable readback; it is not blindly replayed. |
| Held referral settlement | `settleHeldReferralReserve` in `referral-settlement-writer.ts` | preparing settlement header, reserve reclassification, Referral Tree rewards/path contributions, Transaction Referral rewards/route-role evidence, Budget Surplus destinations, audit event, committed status | Separate transaction after fulfillment. Exact readback verifies expected row sets and referral-share conservation. The result is held destinations, not payout/release/live-currency transfer. Horizontal reward insertion causes the entitlement trigger described below. |
| Merchant replenishment | Merchant inventory restock command in `commerce.functions.ts`, using `restock-event-sql.ts` | inserts one `product_inventory_restock_events` row; it does not directly update `products.stock` | Migration 0172 validates owner, actor, canonical identity, previous stock, resulting stock, active listing and next epoch. Its AFTER INSERT trigger applies the stock update. Event UPDATE/DELETE are blocked. |
| Stockout routing | `createStockoutReferral` in `commerce.functions.ts` | chain/hop, legacy route compatibility row, two durable notifications, route status transition; third hop also transitions route to `listing_hidden` | One ordered D1 batch with exact idempotency/readback. Trigger guards enforce verified identity, canonical year, sequence, merchant eligibility, real fulfilled-sale thresholds, notification prerequisites and final-attempt-only hiding. |
| Reporting FX | API reporting conversion endpoint → `persistCurrencyConversion` | immutable `currency_conversions` row | Writer accepts reporting/comparison only at runtime and rejects settlement; source order must be fulfilled and match immutable amount/currency/precision; existing identity is reused only on exact immutable-field match. FX is valuation evidence, not a money movement. |
| TAHAWY aggregation choice | `recordMyTahawyAggregationChoice` in `commerce.functions.ts` | one `tahawy_aggregation_book_entries` claim row after deriving source/beneficiary/amount/currency/precision from held reward and fulfilled order | The endpoint rejects direct-live-currency choice before writing. Migration 0117 (TAHAWY-specific file) requires a fulfilled source order. This is claim/choice evidence only: no issuance, payout, cash settlement or SWENETR conversion. |
| AI task state and results | AI server-function handlers plus `task-state-ledger.ts`, `task-result-ledger.ts`, `action-manifest-ledger.ts`, `approval-evidence-ledger.ts`, `execution-plan-ledger.ts` | task runs/state events, validated results, action manifests, human approval records, approval consumption and declarative execution plans | Separate AI-support ledgers. Database guards enforce task state/version/event coherence, tenant/scope, immutable results/plans and approval evidence. Persisting a manifest, approval or plan does not dispatch a commerce command. |

## 3. Inventory quantity and stockout trigger graph

### 3.1 Quantity writers

The source-observed quantity mutation paths are:

1. Listing creation inserts the initial stock value on `products`.
2. Order placement conditionally decrements `products.stock` before creating the pending order in the same ordered batch.
3. Cancellation restores the order quantity only if the order status transition to cancelled changed one row. This is not a restock event.
4. Merchant replenishment inserts a durable event. Migration 0172's AFTER INSERT trigger changes `products.stock`; the event is immutable and append-only.

The event epoch is scoped to merchant + exact canonical product identity. When previous stock is zero, the event kind must be `restock_epoch_started` and the epoch advances by one. When previous stock is positive, the event is `inventory_replenished` and retains the current epoch. A cancellation restore cannot create a new epoch.

### 3.2 Route and entitlement guards

- Migrations 0108–0116 establish the legacy route row and its initial validation, sequential attempts, verified canonical identity, year/sales conditions, notification dependency, merchant receiver and final hide boundary.
- Migration 0117 (`stockout_route_notification_status_guard`) requires two route-linked notifications before the legacy route can transition from `created` to `restock_notified`. The separate 0117 TAHAWY migration is unrelated and must be referenced by its full filename.
- Migration 0115 and the chain follow-through in 0146 define the final-route listing hide side effect. The route is hidden by changing listing status/deletion metadata; this does not alter stock quantity.
- Migration 0120 records route intent and fulfilled-route evidence. Migration 0146 adds chain/hop and immutable order snapshot/fulfillment evidence records. Migration 0147 prevents product reuse/forking across route chains.
- Migration 0173 binds new hops and legacy routes to the source merchant/product's current durable restock epoch. Historical NULL epochs remain unknown; they are not reconstructed from current stock.
- Migration 0202 requires at least three fulfilled sales of the exact canonical product for both source and receiving merchants at hop insertion.
- Migration 0174 creates the append-only horizontal entitlement ledger. The transaction-referral reward AFTER INSERT trigger creates the entitlement only when the reward carries the horizontal-entitlement requirement and matching persisted route evidence. The cap is three entitlements per beneficiary merchant + canonical product + restock epoch.
- Migration 0178 independently blocks a v2 settlement's preparing→committed transition unless each required horizontal reward has its exact entitlement and matching route/snapshot/fulfillment evidence. This is a commit-time second line of defense, not merely a UI/API check.

The three-hop route cap, three fulfilled sales at both hop endpoints, per-epoch three-entitlement cap, and final listing hide are distinct constraints. They must not be collapsed into one generic "three referrals" rule.

## 4. Financial, TAHAWY and AI guard boundaries

### 4.1 Financial write ownership

Fulfillment creates the commission allocation and the initial held component/reserve/reward evidence. The later referral settlement writer reclassifies only the held referral reserve into held beneficiaries and/or referral Budget Surplus. It is not a payout writer. Association remains a separate pool and conservation path. Existing database guards across migrations 0101–0104 and later immutable/no-replace controls continue to constrain the allocation pools; this pass does not claim every financial trigger was exhaustively re-read.

### 4.2 FX and TAHAWY

The production conversion writer is called with `purpose: "reporting"`. Its own runtime contract permits reporting/comparison and explicitly rejects settlement. The FX row is immutable valuation evidence attached to a fulfilled order snapshot. No settlement route was found in this writer.

The TAHAWY endpoint writes a claim/route-choice record from a held source entitlement and immutable order context. The direct-live-currency option is rejected before the insert. Existing source and paired Association guards remain required. Neither this endpoint nor the aggregation arithmetic helper establishes issuance, minting, wallet credit, conversion or payout.

### 4.3 AI-support ledger

The AI support write family is deliberately separate from merchant/customer commerce writers:

- `ai_task_runs` and `ai_task_state_events`: optimistic versioned lifecycle plus append-only transition facts.
- `ai_task_results`: immutable, tenant-bound read/prepare result artifacts; output is bounded and permitted only for completed read tasks.
- `ai_action_manifests`: immutable declarative action proposals.
- `ai_human_approval_records` and `ai_human_approval_consumptions`: human approval and consumption evidence.
- `ai_task_execution_plans`: immutable plans restricted by migration 0192 to read/prepare operations and declared task scope.

Migrations 0186, 0187, 0189, 0190, 0192, 0194, 0203 and 0205 provide the inspected task/result/plan state guards. The task run must begin queued at version zero. The state graph is versioned; event rows must match the committed state. Result persistence binds to the persisted task envelope and scope. Execution plans are declarative and read/prepare-only. Approval evidence does not itself prove that an approved command was dispatched or executed. No generic commerce command dispatcher was established by this audit.

## 5. Duplicate migration prefixes and deployment interpretation

The migration directory contains multiple files sharing numeric prefixes, including 0116, 0117, 0118, 0119, 0122, 0123 and 0180. Migration references in architecture records must therefore use full filenames, not numeric prefix alone. Lexical filename order in Git is not evidence of the actual migration application order in a hosted D1 database. The applied migration ledger and live schema must be inspected before any operational conclusion.

## 6. Remaining proof gaps and extraction gate

Still open:

1. Exhaustive repository-wide source writer closure across all 244 source files, including aliases, re-exports, generated references, indirect SQL builders and non-commerce modules.
2. Exhaustive migration-trigger side-effect closure across all 213 migration files, including trigger replacement/drop history and all DML performed inside trigger bodies.
3. Exact applied migration history and live D1 schema/data state.
4. Complete source-to-test mapping and executed behavior tests for quantity, route, fulfillment, settlement, financial conservation, FX, TAHAWY and AI ledger invariants.
5. Exact-head canonical build, regenerated route tree, full server-function transport parity and caller closure.
6. Production-equivalent recovery tests for lost acknowledgements and ambiguous commits; no blind retries after an indeterminate commit.

**Architecture decision:** preserve the existing `commerce.functions.ts` composition root and current domain writer ownership. Do not extract handlers, create new service boundaries, move financial writes or alter trigger behavior until the above evidence is closed and transaction/session/security/recovery equivalence is proven.

## 7. Change and verification record

- Documentation/source inspection only.
- No runtime TypeScript, migration, schema, financial policy, ledger, payout, AI dispatch, deployment or public publication changed.
- No test, build or hosted D1 command was run in this pass.
- This dossier records inspected source contracts, not production operational readiness.
