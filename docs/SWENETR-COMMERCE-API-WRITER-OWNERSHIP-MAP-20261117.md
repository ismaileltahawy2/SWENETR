# SWENETR — Commerce API Writer and Read-Dependency Map
**Date:** 2026-11-17  
**Source:** `src/lib/api/commerce.functions.ts` at `18d2092bb32fbacea180dcee2ade7770fa0df4ad`  
**Scope:** Static SQL-reference inventory of 40 exported server functions. Table lists are extracted from literal SQL references and require manual confirmation for dynamic SQL, CTE aliases and indirect helper writes. This is not an authorization audit or runtime proof.

## 1. Ownership principle

A server function may orchestrate a cross-context business transaction, but it must not erase bounded-context ownership. The domain that owns a financial or identity fact remains the only authority allowed to create or mutate it. Cross-context orchestration must use explicit commands/plans and preserve atomicity, immutable source snapshots and audit evidence.

## 2. Export inventory by primary command responsibility

| Server function | Primary context | Observed direct write targets | Notes / boundary |
|---|---|---|---|
| `registerAccount` | Identity + registration attribution | users, sessions, referral_tree_edges | Account/session/verified edge are one atomic registration command. Registration attribution must not pay until policy eligibility is reconciled. |
| `loginAccount` | Identity + abuse prevention | rate_limits, sessions | Rate limit and session lifecycle. |
| `logoutAccount` | Identity | sessions | Session revocation. |
| `getAccount` | Identity | — | Current session-derived identity. |
| `listProducts` | Product catalog + customer display | — | Reads products/users; optional customer display FX is non-economic display only. |
| `listPublicStockoutRouteOptions` | Stockout route read model | — | Reads canonical identity, stockout episode, routes, orders and merchants. |
| `createProduct` | Product catalog + inventory | products, merchant_product_restock_events | Listing creation and initial stock evidence. |
| `restockMerchantProduct` | Inventory + stockout episode | products, merchant_product_restock_events | Owner-authenticated, idempotent restock. Verify episode close/reset semantics. |
| `deleteMerchantProduct` | Product catalog | products | Merchant listing visibility/deletion; not physical deletion of historical order facts. |
| `listPublicMerchants` | Merchant directory | — | Public merchant read model. |
| `placeOrder` | Order + inventory + route binding | products, orders, order_events, stockout_route_chain_sessions, stockout_route_chain_hops, stockout_route_chain_events, stockout_route_order_intents | Cross-context command. Order, stock decrement, event and optional route intent must remain atomic. |
| `getMerchantDashboard` | Merchant order/product read model | — | Reads product, order, canonical identity, route, eligibility and allocation status. |
| `updateOrderStatus` | Fulfillment orchestrator | orders, products, order_events, stockout route session/event/evidence, commission_allocations, horizontal_referral_eligibility_decisions, commission_component_accruals, commission_reserves, association_pool_rewards, association_reward_tahawy, budget_surplus_entries, budget_surplus_tahawy_entries | Highest coupling point. It coordinates inventory, fulfillment, commission, Association, TAHAWY and route evidence. Refactor toward explicit context-owned plans/writers only after invariants and transaction boundaries are captured. |
| `createOrderReportingConversion` | Reporting / display FX | — | Read-only conversion/reporting path; must not mutate order or commission snapshots. |
| `reviewCanonicalProductIdentity` | Product identity governance | canonical_product_identities, canonical_product_identity_events | Identity review and immutable evidence. |
| `submitPublicMessage` | Public feedback | public_messages | Public contact/feedback. |
| `getPublicStats` | Public aggregate read model | — | Reads aggregate finance/order/product data. Must avoid exposing private ledger details. |
| `materializeOwnerReferralEntitlements` | Referral settlement materialization | commission_referral_settlements, commission_reserve_reclassifications, referral_tree_rewards, transaction_referral_rewards, budget_surplus_entries | Owner-gated materialization. Settlement evidence and policy version must be immutable; currently subject to referral policy blockers. |
| `getOwnerReferralSettlementAudit` | Finance audit | — | Read-only audit across rewards/reserves/reclassification. |
| `prepareOwnerReferralV3Settlement` | Referral V3 preview | — | Read-only preparation; does not imply commit or payout. |
| `getOwnerReferralSettlementEvidencePreview` | Finance evidence preview | — | Read-only evidence surface. |
| `getOwnerCommissionRateRestatementPreview` | Finance restatement preview | — | Read-only calculation. |
| `createOwnerCommissionRateRestatementPreview` | Finance preview persistence | commission_rate_restatement_previews, commission_rate_restatement_preview_components | Writes preview artifacts only; not receivable/payable/settlement. |
| `getOwnerCommissionRateRestatementBatchPreview` | Finance preview read | — | Read-only paginated preview. |
| `getOwnerLegacyOrderCommissionSnapshotGapPreview` | Finance legacy-gap audit | — | Read-only; legacy snapshots must not be reconstructed as known facts. |
| `getOwnerBudgetSurplusLedger` | Finance / owner audit | — | Read-only owner-only surplus view. |
| `updateOwnerProjectShareException` | Owner policy governance | owner_policy_audit_events, owner_policy_settings | Policy exception with audit trail; changes require explicit owner approval and versioning. |
| `getMyTahawyAggregationLedgerStatus` | TAHAWY read model | — | Reads beneficiary's own ledger/status. |
| `recordMyTahawyAggregationChoice` | TAHAWY claim/choice | tahawy_aggregation_book_entries | Appends choice/claim evidence; must remain source-bound and idempotent. |
| `requestMyTahawyAggregationCompensation` | TAHAWY dispute/case | tahawy_aggregation_compensation_cases, tahawy_aggregation_compensation_case_events | Request opens case; not a wallet credit. |
| `approveOwnerTahawyAggregationCompensation` | TAHAWY compensation governance | tahawy_aggregation_compensation_approvals, tahawy_aggregation_compensation_case_events, tahawy_aggregation_book_entries, tahawy_aggregation_compensation_return_entries | Owner approval and compensating return ledger; must not bypass independent evidence or duplicate approval controls. |
| `createStockoutReferral` | Stockout route | stockout_referral_routes, user_notifications | Creates route evidence and notification; must not create financial entitlement. |
| `startStockoutRouteJourney` | Stockout route journey | stockout_route_chain_sessions, stockout_route_chain_hops, stockout_route_chain_events | Starts immutable ordered journey. |
| `appendStockoutRouteJourneyHop` | Stockout route journey | stockout_route_chain_hops, stockout_route_chain_events | Adds next verified hop; preserve no-fork/cycle and exact-product handoff. |
| `listStockoutReferralCandidates` | Stockout route read model | — | Candidate listing is advisory; command must revalidate. |
| `listMyStockoutReferrals` | Stockout route read model | — | Merchant-scoped route history. |
| `listMyNotifications` | Notification read model | — | Notification record is not proof of external delivery. |
| `markMyNotificationRead` | Notification lifecycle | user_notifications | Read-state update only; must not rewrite scoped stockout audit facts. |
| `getMyDisplayCurrencyPreference` | Customer preferences | — | Read-only. |
| `setMyDisplayCurrencyPreference` | Customer preferences | users | Display preference only; never order currency or commission currency. |

## 3. High-coupling command requiring architecture attention

`updateOrderStatus` directly coordinates the most contexts. Its current transaction includes:
- Order state and event append.
- Inventory restoration on cancellation.
- Stockout journey fulfillment evidence.
- Commission allocation and four component accruals.
- Horizontal referral eligibility decisions.
- Association rewards and Association TAHAWY rows.
- Commission reserves and Budget Surplus entries.
- Optional Referral V3 settlement plan/evidence.

This is an orchestrator hotspot, not a reason to split the atomic transaction prematurely. First define one command contract per owning context and the exact preflight/result invariants; then decide whether a single D1 batch can remain the transaction boundary or whether an outbox/saga is needed. Do not convert money movement into asynchronous best-effort work.

## 4. Required domain boundaries

1. **Identity:** owns users, sessions, roles, registration-code verification and account security.
2. **Product identity/catalog:** owns canonical product identity, listing facts and moderation events.
3. **Inventory:** owns stock, reservation, restock and stockout episode counters.
4. **Order:** owns order state, price/currency/payer/policy snapshots, idempotency and append-only order events.
5. **Stockout routing:** owns route edges, journey sessions/hops, route intent binding and route evidence; it does not own rewards.
6. **Commission:** owns commission basis, rate, component allocations, accruals and reserves.
7. **Referral:** owns verified attribution, participant eligibility, settlement evidence and referral reward destinations.
8. **Association:** owns exact-product membership/eligibility and Association rewards.
9. **TAHAWY:** owns TAHAWY accrual, aggregation choices, claims, holds and compensation returns.
10. **Notification:** owns user notification/read state; it does not prove email/push delivery.
11. **Policy governance:** owns versioned owner settings and immutable audit events.
12. **Agent control plane:** owns agent tasks, grants, effect intents, approvals and verifier evidence; it may request typed domain commands but does not own domain facts.

## 5. Static-scan caveats and next audit

- Regex scanning found 40 exported server functions and literal SQL table references. It can misclassify CTE aliases or SQL words as table names; those are omitted from the ownership table.
- Helper functions imported by the API may perform additional reads/writes not visible as literal statements inside each export.
- Agent runtime modules are outside this commerce API file and need a separate writer inventory.
- Triggers may mutate or reject writes beyond the direct server-function statements; migration chronology must be joined to this inventory.
- The next pass must map each write target to its owning migration(s), trigger set, test(s), authorization guard and evidence status.

## 6. Status

- **SOURCE-OBSERVED:** 40 exported server functions in the inspected API module.
- **STATIC INVENTORY:** direct SQL write/read references per export.
- **P0 HOTSPOT:** `updateOrderStatus` is a cross-context financial/fulfillment orchestrator; preserve atomicity and explicit ownership.
- **NOT TESTED:** no Bun, D1, concurrency or integration test was run for this inventory.
- **NO CHANGE:** no application code, schema, database, deployment, Trade/Network source or financial state was modified.

## 7. Fulfillment orchestration boundary audit (2026-11-18)

### Observed transaction shape

updateOrderStatus currently owns the accepted-to-fulfilled transition in src/lib/api/commerce.functions.ts. Before the write batch it loads and validates the order, derives the commission allocation, verifies route evidence, optionally loads Referral V3 preflights, calculates Association candidates and creates deterministic evidence identities. It then assembles one ordered D1 batch containing the allocation, horizontal eligibility decisions, component accruals, order fulfillment transition, route fulfillment evidence/events, referral reserve hold, Association reward/TAHAWY rows and surplus/remainder handling, with V3 evidence/hold preparation integrated in the same orchestration path where enabled.

The source explicitly makes candidate discovery advisory and repeats critical eligibility predicates at the write boundary. It also preserves a single atomic batch rather than making financial work best-effort after order fulfillment. The already-fulfilled replay path performs extensive readback/conservation checks and fails closed when it cannot prove the allocation, component accruals, reserves/rewards/surplus, Association distribution or route evidence.

### Domain ownership map for this command

| Concern inside fulfillment | Owning bounded context | Current observed boundary | Target contract (not yet implemented) |
|---|---|---|---|
| Accepted/fulfilled order state and order event | Order / Fulfillment | Orchestrated directly by updateOrderStatus; DB transition guards enforce legal state. | prepareFulfillment(orderId, actor) + commitFulfillment(plan); Order owns final transition and event. |
| Stock and inventory consumption/restoration | Inventory | Order creation/cancellation and fulfillment coordinate stock facts; this pass did not establish a standalone inventory adapter. | prepareInventoryConsumption(orderSnapshot); Inventory validates and contributes statements/results to the same transaction boundary. |
| Stockout journey completion evidence | Route | Route intent, fulfilled evidence, journey status and event are written in the fulfillment batch. | prepareRouteFulfillment(orderId, allocationIdentity); Route owns path evidence and terminal journey transition. |
| Commission rate/components/allocation/reserve | Commission / Finance | updateOrderStatus derives amounts and directly writes allocation, accruals and referral hold. | prepareCommissionAllocation(orderSnapshot, policySnapshot); Commission owns conservation, reserve and component identities. |
| Horizontal referral eligibility and attribution evidence | Referral | Loader computes evidence; batch persists decisions; allocation snapshots route eligibility. | prepareTransactionReferral(orderSnapshot, routeSnapshot); Referral owns participant eligibility and immutable evidence. |
| Vertical registration ancestry / V3 evidence | Referral | V3 preflight reads authoritative ancestry; atomic fulfillment writer persists enrollment/evidence as part of orchestration. | prepareRegistrationReferralEvidence(orderSnapshot); Referral owns ancestry evidence and versioned weighting inputs. |
| Association beneficiary discovery and reward | Association | API discovers candidates, helper distributes pool, SQL rechecks identity/membership/product/three-sale predicates and writes held rewards. | prepareAssociationAllocation(orderSnapshot, canonicalIdentity); Association owns exact-match eligibility, beneficiary set and remainder. |
| TAHAWY component precision and held source rows | TAHAWY / Finance | Same fulfillment flow calculates exact units and inserts held component/Association TAHAWY rows. | prepareTahawyAccruals(allocationPlan); TAHAWY owns source-bound precision and hold ledger. |
| Agent execution / approvals | Agent control plane | No agent domain adapter is established; agents are prohibited from direct commerce/finance writes. | Agents may request a domain-owned prepared plan only; no direct commit authority for fulfillment or financial effects. |

### Architecture decision

Do not split this transaction into sequential independent writes or post-fulfillment callbacks. The correct next design is a single transaction coordinator with domain-owned preparation and validation contracts. Each bounded context should return a typed immutable plan (expected source facts, policy version, idempotency identity, ordered SQL statements or an equivalent transaction participant, and exact postconditions). The coordinator validates plan compatibility, preserves the existing D1 atomic batch, commits once, then performs authoritative readback. No context may silently change another context's ledger.

The first extraction should be read-only/pure preparation boundaries, not a broad rewrite: Commission allocation plan; Referral route/ancestry plan; Association eligibility/distribution plan; then Route and TAHAWY transaction participants. Order remains the transaction coordinator until a proven alternative transaction mechanism exists. A future adapter must accept authenticated principal/context from the server, never caller-supplied owner/merchant/beneficiary identities.

### Priority and blockers

1. P0 — Policy gate: reconcile the latest 20% referral pool / 10% customer-side + 10% merchant-side direction against the existing 20% tree + 20% transaction allocation. Do not change the live source pool math while unresolved.
2. P0 — Weighting gate: resolve the exact four-ancestor vertical weighting schedule before changing the order snapshot version. Preserve existing V1/V2 snapshots.
3. P0 — Fulfillment contract: specify command input/output and transaction-participant shape, including all preconditions, rollback behavior, idempotency and replay readback.
4. P1 — Pure extraction: move deterministic calculations and candidate/evidence planning behind domain-owned modules without changing SQL effects or policy values; compare exact generated plans against current behavior.
5. P1 — Transaction ownership: move each table's write construction to its owning context while retaining one D1 batch and database guards.
6. P1 — Agent boundary: only after domain commands exist, add server-only, scoped adapters. Agent capabilities remain read/prepare unless a separate owner approval authorizes a specific reversible write.

### Evidence and non-claims

- SOURCE-OBSERVED: updateOrderStatus performs cross-domain preflight and constructs a single ordered D1 batch; candidate discovery is rechecked at write boundaries; fulfilled replay has explicit readback/conservation checks.
- ARCHITECTURE PROPOSAL: domain-owned typed preparation/transaction participants coordinated atomically; no adapters or extracted writers are claimed to exist.
- NOT EXECUTED: no Bun tests, SQLite/D1 replay, concurrency test, hosted D1 run or CI success is claimed for this audit.
- NO SOURCE CHANGE: no runtime code, SQL migration, order, allocation, reserve, reward, TAHAWY entry or other financial state was modified.

## 8. Fulfillment coordinator contract — acceptance specification (2026-11-18)

This section converts the domain map in §7 into a reviewable contract. It is a target specification, not an implemented API.

### Command envelope

- Input identity is server-authenticated: order ID, authenticated actor/principal, request idempotency key, and an explicit command intent. Never accept seller, buyer, beneficiary, commission owner, or referral ancestry as trusted caller-supplied facts.
- The coordinator loads one authoritative order snapshot and its immutable policy, price, currency, product-identity and route snapshots. Every plan must bind to the same order ID and snapshot/version digest.
- Each domain returns a typed plan with: domain + plan version, source snapshot digest, policy version, deterministic idempotency identity, preconditions, write intents, expected affected-row counts, and post-commit readback predicates.
- Domain plans are data contracts, not arbitrary SQL supplied by an agent or request. Only trusted server-side domain writers may translate validated plans into D1 statements.

### Required commit invariants

1. One accepted-to-fulfilled transition, one corresponding order event, and one stable fulfillment identity.
2. Stock consumption/restoration and route terminal evidence must agree with the same order snapshot and transition; no route event may imply fulfillment if the order transition rolled back.
3. Commission gross basis, rate, rounding, currency, split version and component amounts must be immutable and conserve the commission total exactly. The unresolved referral policy gate blocks changing the current split.
4. Referral eligibility/evidence, Association exact-identity eligibility, and TAHAWY source amounts must be revalidated by authoritative SQL guards at commit; preflight candidate lists are never authorization.
5. Every reserve, reward, surplus and held-unit destination must be unique under its documented component/source identity. Cross-component destination reuse must fail without changing settlement/reserve state.
6. Any failed precondition, unexpected affected-row count, uniqueness conflict, or failed sentinel aborts the entire D1 batch. No partial order fulfillment or partial ledger accrual is accepted.
7. A successful commit is not acknowledged until exact readback verifies the order transition, event, stock delta, route evidence, allocation, component accruals, reserves, Association rows, TAHAWY rows and surplus rows applicable to that order.
8. An idempotent retry returns the same committed outcome only after matching the stored request/fulfillment identity and all expected evidence. A conflicting reuse of the key fails closed.

### Domain plan order and ownership

1. Order loads the authoritative snapshot and owns the state transition/event.
2. Inventory prepares conditional stock effects against the snapshot.
3. Route prepares journey completion evidence only for the exact route bound to the order.
4. Commission prepares the gross-sale calculation and immutable component plan from the stored order policy snapshot.
5. Referral prepares horizontal and vertical evidence plans from authoritative ancestry/route snapshots; it cannot alter commission policy.
6. Association prepares the exact canonical-product beneficiary/remainder plan; SQL rechecks all eligibility predicates.
7. TAHAWY prepares integer-unit source rows from the already approved monetary component plan; it cannot change monetary amounts.
8. The coordinator checks cross-plan identities/conservation, assembles the ordered D1 batch, commits once, and performs domain-owned readback.

### Extraction sequence and parity gates

- **Step A — characterization only:** capture current statement order, bind values, expected row counts, guard predicates and readback queries for one ordinary fulfillment, one routed fulfillment, one Association-eligible fulfillment, one V3-enrolled fulfillment, and each supported retry/terminal case.
- **Step B — pure planners:** extract deterministic Commission, Referral and Association calculations without SQL writes or changed policy constants. Golden parity tests must prove byte-for-byte/equivalent plan outputs against the current implementation for the same fixtures.
- **Step C — statement ownership:** move SQL construction behind domain-owned server-only writers while the coordinator retains the exact same single D1 batch and order. Compare generated statement sequence and binds against Step A.
- **Step D — replay and failure proof:** test failures injected at every statement boundary, repeated requests, conflicting idempotency keys, concurrent fulfillment attempts, route/stock mismatch, stale identity, missing referral evidence and duplicate financial destinations. Assert whole-batch rollback and exact unchanged pre-state.
- **Step E — operational parity:** exact-SHA CI, local SQLite migration-backed tests and permitted D1-compatible Worker tests. Hosted D1 and production are separate owner-authorized gates.

### Explicit non-goals

- No saga, outbox, asynchronous money posting, or post-fulfillment best-effort callback in this extraction.
- No new commission split, referral subpath eligibility, weighting version, reserve release, payout, or settlement activation.
- No direct agent write access and no generic SQL/statement injection interface.
- No historical order, policy snapshot, route evidence, ancestry snapshot or ledger rewrite.

### Status

- **SPECIFIED:** coordinator envelope, domain ownership sequence, transaction invariants and staged extraction/parity gates.
- **NOT IMPLEMENTED:** typed plan interfaces, domain transaction participants, extracted SQL writers and coordinator refactor.
- **NOT TESTED:** no test execution or runtime transaction rehearsal is claimed for this specification.
- **UNCHANGED:** runtime source, migrations, database state, commission/referral policy and financial ledgers.

## 9. updateOrderStatus observed write-set and dependency graph — 2026-11-18

**Source pin:** src/lib/api/commerce.functions.ts blob 226c50f671495775b0522baedd7f6f2c93bd870d, working branch fix/commission-reserve-terminal-states; updateOrderStatus occupies 525 source lines beginning at line 1236 in that blob. Static source trace only, not runtime instrumentation.

### Entry branches and authority

- Request accepts orderId and status ∈ accepted | fulfilled | cancelled. Principal is loaded from session and must have merchant role. Merchant ownership is repeated in SQL predicates.
- accepted: one D1 batch conditionally updates orders from pending to accepted, appends the accepted order_events row, then runs a NULL-order sentinel that forces a constraint failure unless the exact event and accepted state exist.
- cancelled: one D1 batch conditionally changes orders from pending/accepted to cancelled, restores products.stock once from cancelled order quantity, appends cancellation event, updates any bound stockout_route_chain_sessions, appends route cancellation event, and ends with a NULL-order sentinel checking exact cancellation and route terminal evidence. No commission allocation is created in this branch.
- fulfilled: preflight/readback occurs before the write batch; accepted-to-fulfilled is committed with allocation and applicable dependent records in one D1 batch. Already-fulfilled requests take a read-only evidence/reconciliation branch and never recreate ledger rows.

### Fulfillment read/preparation dependencies

1. Read order by (orderId, merchantId), including price, currency, quantity, canonical product, customer identity, commission snapshot fields and referral_tree_rule_version.
2. Validate buyer-paid commission snapshot with hasValidBuyerPaidCommissionOrderSnapshot; invalid/missing snapshot stops before writes.
3. For replay, load allocation, route/referral availability, optional V3 enrollment/evidence snapshot, then reconcile allocation components, four held component accruals, referral reserve/reward/surplus conservation, Association minor/TAHAWY recipients and route fulfillment evidence.
4. For new fulfillment, calculate existing 2.5% gross commission, fixed 50/20/20/10 components and TAHAWY split; load loadOrderReferralChannelAvailability (verified registration ancestry, route intent/session/hops/evidence, orphan counts and horizontal eligibility snapshot).
5. If V3 fulfillment is enabled, load merchant/customer ancestry and route preflights; all must be authoritative-complete. The V3 batch builder receives the allocation insert, pre-transition statements, transition statement, post-transition statements and immutable route/evidence IDs.
6. Association candidate discovery reads verified canonical identity, active merchant membership, active/non-deleted exact-canonical product and at least three completed same-product sales. The pure distributor excludes the executing seller and divides integer minor units equally; write statements repeat eligibility predicates.

### Observed fulfillment write-set (direct SQL targets)

| Write target | Observed operation | Ordering / guard evidence |
|---|---|---|
| commission_allocations | Insert one per-order allocation and policy/evidence snapshots | First statement; requires same order still accepted, same merchant, same gross basis/canonical identity/referral code, and no prior allocation. Idempotency identity commission:<orderId>. |
| horizontal_referral_eligibility_decisions | Insert per-merchant route eligibility decisions | Inserted before fulfillment transition; schema guards recheck sales, stock, stockout episode and entitlement limits. |
| commission_component_accruals | Insert four held TAHAWY component accruals: project, referral_tree, transaction_referral, Association | Inserted before fulfillment transition; binds allocation, order, currency, rule version and deterministic component idempotency key. |
| orders | accepted → fulfilled | Conditional transition requires merchant, accepted state and just-created allocation. Handler tracks its result index explicitly. |
| stockout_route_fulfilled_evidence | Insert immutable order/allocation/route/path evidence | Post-transition; only if route intent matches order product, canonical identity, receiving merchant and allocation. |
| stockout_route_chain_sessions | order_pending → fulfilled | Requires matching persisted route evidence, terminal hop and path snapshot digest. |
| stockout_route_chain_events | Append fulfilled journey event | Requires fulfilled order/session and matching immutable evidence; stable key journey-fulfilled:<orderId>. |
| commission_reserves | Hold referral component amount | Inserted only when referral share is positive; no payout/release in this command. |
| association_pool_rewards | Insert held minor-currency Association rewards | Candidate discovery is advisory; SQL repeats active membership, exact canonical product, verified identity, active listing, seller exclusion and three completed sales. |
| association_reward_tahawy | Insert held equal-floor TAHAWY Association recipient rows | Repeats product/membership/identity/sales predicates; zero-value rows are skipped. |
| budget_surplus_tahawy_entries | Insert Association TAHAWY fractional remainder | Only after expected reward count is present; separate component identity and reason. |
| budget_surplus_entries | Insert Association minor-unit remainder or no-eligible-recipient amount | Requires expected reward count and computes remainder from persisted allocation/rewards; identity-review state can suppress posting. |
| order_events | Append commission_allocated and final fulfillment guard sentinel | Commission event requires allocation. Final sentinel verifies fulfilled order, exact allocation/event counts, horizontal decisions, referral/Association conservation, four component accruals, route evidence and TAHAWY recipient/remainder counts. |

### Additional read-only replay dependencies

commission_referral_reserve_balances, referral_tree_rewards, transaction_referral_rewards, commission_referral_v3_policy_enrollments, commission_referral_v3_evidence_snapshots, stockout_route_order_intents, stockout_route_chain_sessions, stockout_route_chain_events, stockout_route_fulfilled_evidence, association_pool_rewards, association_reward_tahawy, and budget_surplus_tahawy_entries are read during replay/conservation checks. Their appearance in this handler does not mean this command writes them all.

### Dependency graph

```text
authenticated merchant + order snapshot
              |
              v
commission snapshot validation
              |
              v
registration ancestry + route/session/hops + horizontal eligibility evidence
              |
              +----> optional V3 authoritative preflights
              |
              v
commission + TAHAWY pure calculations
              |
              +----> canonical identity / Association candidate discovery
              |
              v
allocation insert
              |
              +----> horizontal eligibility decisions
              +----> four held component accruals
              |
              v
orders accepted -> fulfilled
              |
              +----> route fulfilled evidence -> route session -> route event
              +----> referral reserve hold
              +----> Association minor rewards / TAHAWY rewards / remainder
              +----> commission_allocated event
              |
              v
final fail-closed sentinel + one D1 batch result checks
              |
              v
post-commit affected-row checks

Already-fulfilled replay: snapshot -> read-only allocation/evidence/conservation checks -> same result or fail closed.
Cancellation: order cancellation -> one-time stock restoration -> order event -> route cancellation evidence -> fail-closed sentinel.
Acceptance: pending -> accepted -> order event -> fail-closed sentinel.
```

### Extraction boundary decisions

- First safe pure candidates are already separate modules: calculateCommissionMinor / calculateFixedCommissionComponents / distributeAssociationPool in commission-allocation.ts; resolveReferralChannelMinorShares and TAHAWY equivalent in referral-channel-allocation.ts; and existing horizontal eligibility and route attribution helpers. These are pure calculations/evidence transformations, not domain transaction writers.
- loadOrderReferralChannelAvailability is a read/preparation boundary inside commerce.functions.ts today; it reads referral ancestry and route evidence and invokes horizontal eligibility evidence resolution. Candidate for a read-only Referral/Route application service only after its complete result contract and query ownership are separately captured.
- allocationInsertSql, horizontal-decision inserts, component-accrual inserts, route evidence/event inserts, reserve insert, Association reward/remainder inserts and final sentinel are inline statement builders today. They are not extracted domain writers.
- Optional V3 batch builder is a distinct existing composition seam. Its insertion order and transition index must be preserved exactly; do not assume it is equivalent to the legacy statement array without comparing generated batches.
- Keep cancellation and acceptance as separate state-machine commands in the characterization matrix. Do not refactor them as part of the first fulfillment extraction.

### Open evidence gaps

- Static trace does not prove D1 transaction behavior under concurrent Worker requests; local SQLite evidence and D1 concurrency evidence remain distinct.
- Affected-row checks after db.batch explicitly inspect allocation insert and fulfillment transition. The rest relies on SQL constraints, sentinel predicates and replay/readback contracts; characterize each expected row count before moving statements.
- Full helper implementations and all triggers participating in listed tables still need a joined per-table trigger/constraint map before any SQL statement is moved.
- The success path returns after checking allocation and transition result indexes; the detailed full replay audit is on the already-fulfilled path. Do not describe this as comprehensive post-commit readback of every new reward row on first fulfillment.

### Status

- SOURCE-MAPPED: entry branches, principal/ownership predicates, direct write targets, read dependencies and statement dependency sequence.
- NOT IMPLEMENTED: no handler extraction or runtime behavior change.
- NOT TESTED IN THIS PASS: no Bun, SQLite, D1 Worker, hosted D1 or CI run.
- UNCHANGED: runtime source, SQL migrations, financial policy, order state, reserve, reward, surplus and TAHAWY records.

## 10. Fulfillment write-boundary trigger contracts — 2026-11-18

**Directly inspected migration bodies:** 0068, 0104, 0122, 0136, 0154, 0163, 0164 and 0166 on the working branch. This is a focused trigger-contract map for the fulfillment write-set, not the complete effective-trigger chronology of all 234 migrations.

| Fulfillment operation | Migration guard / invariant | Consequence for extraction |
|---|---|---|
| Insert commission allocation | 0154 requires the new allocation to match the accepted order's immutable buyer-paid snapshot: policy/rate/payer/split versions, gross basis, currency, fee and buyer/seller totals. 0164 requires the versioned horizontal eligibility snapshot when rule v1 is selected. | Allocation writer must receive the exact authoritative order snapshot and complete eligibility snapshot. No caller-built partial allocation. |
| Insert component accrual | 0068 requires allocation/order/currency/rule version and amount to match the exact component TAHAWY snapshot. Component rows are unique per allocation/component, immutable and undeletable. | Component accrual builder must consume allocation output, not recalculate or accept an independently supplied amount. |
| Insert horizontal eligibility decision | 0164 checks snapshot fields against JSON, order still accepted, route session still order_pending, exact route hop and canonical identity, prior fulfilled sales, aggregate stock, current stockout episode, entitlement count/sequence and computed eligibility/reason. Decision rows are immutable and append-only. | Eligibility decision plans are order/route evidence, not advisory UI output. Preserve insertion before the order transition and preserve the guard's expected pre-transition state. |
| Transition order to fulfilled | 0154 rejects fulfillment unless the allocation matches the order's immutable buyer-paid snapshot; legacy orders without required snapshots are blocked from accepted→fulfilled. Other order lifecycle guards are in earlier migrations and require full chronology review. | Keep allocation insertion before transition in the same atomic batch. Do not move the transition into an independent context write. |
| Insert Association minor reward | 0122 rechecks fulfilled order, allocation/order/currency, active membership, exact canonical product, active non-deleted listing, verified canonical identity, seller exclusion and three completed exact-product sales. | Candidate lookup is not authorization. Reward statement remains after fulfillment transition and repeats eligibility facts. |
| Insert Association TAHAWY reward | 0122 applies the corresponding exact-product, verified identity, active membership, fulfilled-order, seller-exclusion and three-sale gate. | Preserve post-transition ordering and separate TAHAWY source identity. |
| Insert TAHAWY component accrual / surplus | 0068 binds component accrual to the allocation snapshot and keeps the TAHAWY surplus book separate; both are immutable/append-only. | No cross-ledger substitution; no generic shared writer that merges cash minor units and TAHAWY. |
| Insert referral Budget Surplus | 0104 caps referral surplus against the same allocation-wide referral pool after counting tree rewards, transaction rewards, referral reserves and existing referral surplus. | Referral reward/reserve/surplus ordering and component source identity must remain intact; do not extract a surplus insert without its conservation guard. |
| Bind route journey to order | 0136 establishes order-scoped journey sessions, immutable ordered hops, terminal path snapshot, route intent linkage and fulfilled evidence; its guards validate route/hop identity and state transitions. | Route is a separate evidence owner. The coordinator must use the exact journey/terminal-hop/path digest and cannot synthesize route completion from a reusable route edge. |
| Enroll V3 evidence | 0166 requires a new accepted V2-split allocation, exact vertical/horizontal source pools, matching tree/horizontal rule versions and eligibility digest; evidence snapshot is bound to fulfilled order, merchant, customer and exactly three named evidence paths. Enrollment/evidence facts are immutable. | V3 is an optional existing composition path with legacy V2 source assumptions. Keep it disabled/held where policy is unresolved; never reinterpret V1/V2 snapshots. |

### Statement ordering constraints derived from guards

1. Allocation insert must precede component accrual inserts and the order transition.
2. Horizontal eligibility decision inserts must occur while order is accepted and journey remains order_pending.
3. Fulfillment transition must occur before route fulfilled evidence/session/event and before Association rewards whose triggers require a fulfilled order.
4. Referral and Association reserves/rewards/surplus must remain in the same atomic batch as the order transition; trigger conservation depends on the complete allocation-wide set.
5. The final fulfillment sentinel must remain after all statements it verifies, including any V3-expanded batch participants.
6. Cancellation has a different guard contract: restore stock once, append order/route cancellation evidence and do not create commission allocation.

### Trigger-map limitations

- These are direct trigger facts from the named migration bodies. A trigger created with IF NOT EXISTS may be superseded or remain active because a later same-name declaration does not replace it; DROP/CREATE chronology must be checked before naming any one definition as the final effective guard.
- This pass did not execute the migration chain, inspect sqlite_master after replay, or test D1 batch rollback. It does not claim the listed trigger names are the complete effective trigger set on a live database.
- Before extracting a writer, complete the per-table effective-trigger chronology for orders, commission_allocations, commission_component_accruals, horizontal_referral_eligibility_decisions, Association reward tables, both Budget Surplus books and stockout journey/evidence tables.

### Status

- DIRECT SQL REVIEWED: the eight migration files named above.
- SOURCE-MAPPED: trigger preconditions and required ordering dependencies for the fulfillment write-set.
- OPEN: effective trigger replacement chronology and complete per-table constraint map.
- NOT EXECUTED: no migration replay, Bun test, SQLite transaction test, Worker/D1 test, hosted D1 operation or CI run in this pass.
- UNCHANGED: runtime code, migrations, order/ledger data, commission policy, V1/V2 snapshots and V3 activation state.

## 11. Trigger replacement chronology and effective-definition risks — 2026-11-18

**Scope:** focused chronology across the commerce-related migrations inspected on this branch. This section distinguishes an observed CREATE/DROP history from the effective trigger set after a full migration replay; the latter has not been executed or queried from sqlite_master in this pass.

### Confirmed replacement events

| Migration | Observed operation | Why it matters |
|---|---|---|
| 0028 | Drops and recreates `trg_commission_allocation_matches_accepted_order` and `trg_allocated_order_financial_basis_immutable` | The original accepted-order/basis guard definitions are superseded, not merely supplemented. |
| 0063 | Drops and recreates Association pool-cap and commission-reserve bucket-cap triggers | The later definitions account for the Budget Surplus table in pool conservation. |
| 0065 | Drops and recreates `trg_commission_allocation_split_rule` | Split validation is versioned; extraction must preserve the currently installed version, not an earlier split definition. |
| 0102 | Drops and recreates `trg_association_reward_pool_cap_update` | The update cap is expanded to include surplus. |
| 0104 | Drops and recreates `trg_budget_surplus_referral_cap` | Referral surplus cap definition is replaced with the allocation-wide conservation calculation. |
| 0121 | Explicitly drops 21 triggers across Budget Surplus, Association, commission reserves and referral rewards/reserves; rebuilds `budget_surplus_entries`; then recreates the dropped trigger set against the rebuilt table | This is a coordinated cross-table trigger suspension/reinstallation window. Every trigger in the explicit drop list must be present after the rebuild, with its replacement body. |
| 0122 | Drops and recreates both `trg_association_reward_eligibility_insert` and `trg_association_reward_tahawy_eligibility_guard` | Eligibility changes from the earlier generic database guard to the exact canonical-product/three-fulfilled-sales gate. |
| 0133 | Rebuilds `commission_allocations` using create-copy-drop-rename and recreates a large trigger set on the replacement table | Triggers attached to the dropped table do not survive merely because their names existed before the rebuild. The recreated set in 0133 must be compared against every allocation-table trigger introduced before it; later 0154/0156/0164 add additional guards. |
| 0176 | Drops and recreates `trg_referral_v3_settlement_commit_guard` | The commit guard is strengthened to cover exact minor-unit and arbitrary-precision TAHAWY source-pool conservation and transfer-origin consistency. |
| 0177 | Drops and recreates `trg_referral_v3_enrollment_requires_positive_pool` | Enrollment permits a positive cash **or** TAHAWY source pool; the earlier definition is not the final rule. |

### Other inspected additions

- 0153 introduces buyer-paid order snapshot guards on order insert/update/fulfillment.
- 0154 adds allocation-to-order snapshot matching and fulfilled-order snapshot requirements.
- 0164 adds the horizontal eligibility snapshot and immutable decision guards.
- 0166 adds immutable V3 enrollment and evidence-snapshot guards.
- 0167 adds V3 settlement, transfer, line and legacy-path blocking guards.
- 0136 adds the order-bound route journey/session/hop/event/fulfilled-evidence state machine.
- 0068 and 0069 add immutable TAHAWY component and Association reward ledgers; 0104/0121 establish cross-ledger conservation for minor-unit referral pools and Budget Surplus.

### Important distinction: source chronology is not effective-state proof

- `CREATE TRIGGER IF NOT EXISTS` does not replace a prior same-name definition. Only a verified DROP followed by CREATE, or a table rebuild that removes the attached trigger, can establish replacement.
- A table rebuild can implicitly remove triggers attached to the rebuilt table. It does not establish that every external trigger referencing the table was safely recreated; inspect the migration's explicit drop/recreate list and final database catalog.
- Migration 0121's source explicitly documents why cross-ledger triggers are dropped before the Budget Surplus table swap and recreated afterward. This is a deliberate dependency boundary and must remain one atomic migration.
- Migration 0133's allocation-table swap is a second high-risk boundary. A source-only count of trigger declarations is insufficient; compare the pre-0133 effective set, the replacement table's attached triggers, and the post-0133 additions from 0153 onward.
- Repeated trigger names on the same table must be checked by exact SQL body, not name alone. This is especially important for Association eligibility and V3 settlement commit.

### Required next verification (before any writer extraction)

1. Replay migrations 0001–0246 against a disposable SQLite database using the repository's canonical harness.
2. Query `sqlite_master` for every trigger attached to or referencing the fulfillment write-set tables; save exact trigger SQL and table association.
3. Compare the installed catalog against the chronological expected set, including the 0121, 0133, 0122, 0176 and 0177 replacement points.
4. Add migration-backed assertions for critical trigger presence and exact defining predicates after the full chain.
5. Only then finalize the statement-builder ownership map and extract pure planners. Do not use migration file order alone as proof of the live/effective trigger set.

### Status

- **SOURCE CHRONOLOGY REVIEWED:** focused CREATE/DROP operations and replacement boundaries listed above.
- **EFFECTIVE CATALOG NOT VERIFIED:** no full migration replay or sqlite_master inspection was performed in this pass.
- **NO RUNTIME CHANGE:** no source, migration, database, policy, snapshot, reserve, reward, surplus or TAHAWY record was changed.
- **NO TEST CLAIM:** no Bun, SQLite, D1 Worker, hosted D1 or CI test was run.

## 12. Existing effective-catalog harness and trigger-to-test coverage — 2026-11-18

The prior section's proposed "build a disposable replay and query sqlite_master" step is **partly already implemented** in `scripts/test-d1-local.sh`. This corrects the execution plan: do not create a duplicate replay harness.

### What the existing D1 harness already proves when it is actually run

- Applies the checked-in migration chain twice against Wrangler's explicitly local, test-only D1 database; the second application is expected to be a no-op.
- Compares the actual `d1_migrations` ledger with every checked-in migration filename, catching missing, extra, renamed or skipped migration records.
- Runs a final `pragma_foreign_key_check` assertion and fails if any violations remain.
- Queries `sqlite_master` after migration application for a substantial named-trigger inventory, including buyer-paid order snapshots, commission allocation, horizontal eligibility/stockout episode, referral settlement, Association/commission, V3 legacy-writer blocking and V3 TAHAWY hold guards.
- Checks selected trigger SQL bodies, not just names. Existing examples include terminal reserve status, allocation identity/financial immutability, stockout notification identity/audit immutability, V3 legacy reserve locking, V3 settlement commit conservation, TAHAWY-only hold binding/commit, and reversal-source consistency.

**Important:** this is source inspection of the harness, not evidence that the harness passed. No local D1 run was performed in this review.

### Trigger-to-test map (static source inventory)

| Boundary | Existing focused evidence | Remaining precision gap |
|---|---|---|
| Buyer-paid order snapshot / allocation match (0153–0154) | `buyer-paid-commission-order-snapshot-migration.test.ts` (9 named tests); D1 harness checks six snapshot trigger names | Harness presence check is not a substitute for the focused populated-upgrade and rejection tests actually running. |
| Commission allocation, reserve, split and aggregate conservation | `commission-reserve-terminal-states.test.ts` (contains explicit tests for terminal status, exact 50/20/20/10 split, caps, replay and migrations 0245/0246); D1 harness checks selected names and exact SQL fragments | No claim of executed coverage. Harness does not enumerate every trigger created by 0133 or assert every replacement body. |
| Association exact-product eligibility and TAHAWY pool | `association-tahawy-pool-guard.test.ts` (15 named tests); `commission-reserve-terminal-states.test.ts`; `stockout-referral-routes-migration.test.ts` covers 0122 destination contracts | D1 harness checks eligibility trigger names, but the inspected checks do not assert the full exact-product/three-sale SQL body for both cash and TAHAWY guards. |
| Horizontal merchant entitlement / stockout episode | `horizontal-referral-eligibility-ledger-guards.test.ts` (4 tests); `merchant-product-stockout-episodes-migration.test.ts` (8 tests) | Tests cover episode sequencing and entitlement behavior; no evidence yet that every final installed trigger body is asserted by the D1 harness. |
| Stockout route notification, intent, journey and fulfillment evidence | `stockout-referral-routes-migration.test.ts` (41 named tests); `stockout-route-journey-snapshot.test.ts` (2 serialization tests) | The D1 harness checks several route/notification names, but does not comprehensively assert all 0136 chain session/hop/event/intent/evidence guards or every exact body. |
| Referral V3 evidence, settlement and TAHAWY hold | Focused suites include `referral-v3-fulfilled-order-evidence.test.ts`, `referral-v3-fulfillment-settlement-sqlite.integration.test.ts`, `referral-v3-settlement-writer.test.ts`, `referral-v3-tahawy-only-settlement.test.ts`; D1 harness checks a broad V3 trigger inventory and selected bodies | Test names/source establish intended coverage only; execution and complete effective-catalog parity remain unverified. |

### Corrections to the next-step plan

1. Reuse `scripts/test-d1-local.sh`; do not create another migration replay mechanism.
2. First expand its final-catalog assertions only where the current inventory is incomplete: especially the complete post-0133 allocation trigger set, 0121 cross-ledger conservation replacements, 0122 cash/TAHAWY Association eligibility bodies, and 0136 route chain session/hop/event/evidence triggers.
3. For each asserted trigger, compare exact normalized SQL body or stable critical predicates, not merely trigger name. Keep the script local-only and retain its existing fail-closed test database checks.
4. Pair each new catalog assertion with a focused populated-fixture migration test where row preservation or transition behavior is material. Existing 0245/0246 tests in `commission-reserve-terminal-states.test.ts` are examples of the stronger pattern.
5. Once the inventory is complete and the harness has actually passed, freeze the trigger-to-writer contract and proceed to pure planner extraction without changing SQL write ordering or financial behavior.

### Status

- **HARNESS SOURCE REVIEWED:** the local replay, migration-ledger parity, final foreign-key assertion, and selected effective-trigger catalog/body checks already exist.
- **STATIC TEST INVENTORY REVIEWED:** focused suite names and their declared test cases mapped above.
- **NOT EXECUTED:** no Bun tests or local D1 harness run in this pass; no result is inferred from test definitions.
- **NO RUNTIME OR POLICY CHANGE:** documentation only; no migration, API, financial allocation, snapshot, reserve, reward, route or TAHAWY state changed.

## 13. Prioritized effective-trigger assertion backlog — 2026-11-18

This section narrows the catalog gaps from Section 12 into source-grounded assertions. It is a test-hardening backlog, not a claim that the current database has been replayed or that these guards are absent.

### P0 — Cross-ledger conservation after the 0121 table rebuild

The current local harness checks several Association/referral trigger names, but the reviewed section of `scripts/test-d1-local.sh` does not assert the final SQL predicates for the complete 0121 cross-ledger cap family.

Add final-catalog body assertions for these exact invariants:

- `trg_budget_surplus_referral_cap`: sum of `referral_tree_rewards`, `transaction_referral_rewards`, referral `commission_reserves`, existing referral `budget_surplus_entries`, and the new entry must not exceed `commission_allocations.referral_share_minor`.
- `trg_budget_surplus_association_cap`: Association rewards, Association reserves, existing Association surplus, and the new entry must not exceed `association_pool_minor`.
- `trg_association_reward_pool_cap_update`: update calculation excludes `OLD.id`, includes Association reserves and surplus, then applies the allocation pool cap.
- `trg_commission_reserve_bucket_cap_insert` and `..._update`: referral reserves include referral surplus in the same cap; update excludes the old reserve row.
- `trg_referral_tree_reward_aggregate_share_cap_insert`, `trg_transaction_referral_reward_aggregate_share_cap_insert`, and both update counterparts: tree + transaction rewards + referral reserves + referral surplus are bounded by the aggregate referral share.

These checks protect the replacement definitions that include Budget Surplus in the conservation equation. Checking trigger presence alone cannot detect an earlier body left installed by `IF NOT EXISTS`.

### P0 — Association cash and TAHAWY eligibility parity after 0122

The current harness checks both eligibility trigger names, but the inspected section does not compare their final SQL bodies. Add stable-predicate checks for both:

- active Association membership;
- merchant-owned active listing for the exact `canonical_product_id` on the fulfilled order;
- verified canonical identity;
- beneficiary differs from the executing merchant;
- allocation/order/currency identity match;
- fewer than three completed fulfilled sales of that exact canonical product rejects the reward.

The cash trigger is `trg_association_reward_eligibility_insert`; the TAHAWY counterpart is `trg_association_reward_tahawy_eligibility_guard`. Do not collapse them into one assumed guard: they attach to different ledger tables and must both be asserted.

### P1 — Complete 0136 route journey catalog

The inspected local harness contains stockout route and notification guards, but no explicit final-catalog loop for the 0136 journey-session family. Add presence and body checks for:

- `trg_stockout_route_chain_session_insert_guard`: a new session begins unresolved, without order/terminal/path snapshot, from a notified reusable route.
- `trg_stockout_route_chain_hop_insert_guard`: same-session contiguous predecessor, exact merchant/product/canonical/year handoff, route snapshot equality, and no revisited product/merchant.
- `trg_stockout_route_chain_hop_no_update` and `..._no_delete`: hops are append-only.
- `trg_stockout_route_chain_session_update_guard`: only supported resolved→order_pending, order_pending→cancelled, and order_pending→fulfilled transitions; the latter two remain bound to the same order/terminal hop/path snapshot and the required order/allocation/evidence facts.
- `trg_stockout_route_chain_session_no_delete`: sessions are append-only.
- `trg_stockout_route_chain_event_insert_guard`, `..._no_update`, `..._no_delete`: event records must describe the persisted valid state transition and remain append-only.
- `trg_stockout_route_intent_journey_insert_guard` and `..._immutable`: pending order, exact terminal hop, journey and path digest binding; journey attribution cannot be rewritten.
- `trg_stockout_route_fulfilled_evidence_journey_insert_guard`: exact session/order/allocation/intent/terminal-hop/path-snapshot binding at fulfillment.

Pair catalog checks with populated SQLite migration tests for legacy route intent/evidence preservation and behavioral tests for notification sequencing, reroute limits, contiguous hops, cancellation and fulfillment evidence. Existing `stockout-referral-routes-migration.test.ts` contains 41 named cases, including journey and legacy-preservation cases, but static test presence does not prove execution.

### P1 — Allocation rebuild parity after 0133

The 0133 replacement table installs a broad set of allocation guards. The current harness checks selected allocation guard names and selected immutable-body fragments; it does not yet establish complete parity for all 0133-installed guards. Add a canonical expected-name set and body assertions for:
- accepted-order matching;
- allocation identity and immutable financial facts;
- terminal-status immutability and prohibition of terminal inserts;
- current split-rule and 250bp policy enforcement;
- referral component sum and immutable snapshots;
- exact safe-integer amounts;
- no unreviewed payout/reconciliation transitions.

Do not assert the historical V1 split as the current new-write policy. The expected current policy marker remains the existing V2 snapshot contract until the separately documented owner-policy blockers are resolved; this backlog does not change policy.

### Implementation order and acceptance

1. Add final-catalog assertions to the existing local harness in the order P0 conservation → P0 Association eligibility → P1 route journey → P1 allocation parity.
2. Keep assertions read-only against the local test-only D1 database. Query `sqlite_master` by exact trigger name and fail if the trigger is missing or its body lacks required stable predicates.
3. Add populated-fixture tests only where catalog assertions cannot prove row preservation or a transition contract.
4. Run the existing local harness and the focused suites only in an environment with Bun/Wrangler available. Record command, commit SHA, exit status and relevant output; no success is inferred from source.
5. Keep all financial code, allocation policy, referral weighting snapshots, migrations and production data unchanged until the P0 owner-policy conflicts are resolved and characterization parity is demonstrated.

### Status

- **SOURCE-VERIFIED PREDICATES:** the trigger names and critical conditions above were read from migrations 0121, 0122, 0133 and 0136.
- **HARNESS UPDATE COMMITTED:** `scripts/test-d1-local.sh` checks both 0122 Association cash/TAHAWY eligibility bodies, selected 0121 referral/Association cross-ledger cap bodies, and the 0136 route-journey trigger family plus key hop/session/fulfilled-evidence predicates. Initial harness commit: `3dd2f50fb21c9fa0394ed48c86bbd394a963a29d`; TAHAWY shell-quoting correction: `858a423d824ada8868e7b1b8bdfa1cf5bd1d385b`; cash Association predicate quoting correction after source review: `997f3152d6f284353b3613b008630435987caac5`.
- **HARNESS EXPANSION COMMITTED:** the 0133 final-catalog check now enumerates all 21 triggers recreated/preserved by the allocation-table rebuild and asserts critical identity/financial immutability, versioned split, current-policy, and payout-block predicates. The 0136 check now additionally asserts journey-event transition validity, append-only event/hop/session guards, and route-intent insertion/immutability predicates. Commits: `8ca7488d4f4e1c91e3720e2e54f62e2c50ca22a8` and quoting correction `56dfe6465c0b828024aa3f49d35ab063d26fc65f`.
- **HARNESS EXPANSION COMMITTED:** follow-up body assertions now cover 0133 accepted-order binding, terminal allocation status, currency format, exact-safe-integer limits and TAHAWY/referral snapshot immutability; 0136 hop predecessor/route continuity and the resolved → order_pending → fulfilled/cancelled session transitions with order/evidence binding. Commits: `0b2b7041317d87ae32943fe78db6069bb37fbdfe` and `2f65c31e055eb8b45a3a64e25e4ed160ec6a7deb`.
- **REMAINING HARNESS GAP:** review the assertions as a complete shell script and run the migration-backed harness in an available Bun/Wrangler environment; expand populated-fixture coverage for trigger behavior rather than catalog text alone. The 0121 referral aggregate trigger family is covered by `2f80c42f48286e9d21fbd93e3ad25053bb73a796`. None of the new catalog assertions has yet been executed against a migrated D1 instance.
- **NO LOCAL EXECUTION:** Bun/Wrangler/D1 harness and focused suites were not run. CircleCI status for the latest branch commit is pending, not passed.
- **NO RUNTIME CHANGE:** this is documentation only; no API, migration, financial policy, order, reserve, reward, route or TAHAWY record changed.

### 13.1 — Referral reserve bucket-cap body assertions — 2026-11-18

- Source-reviewed migration 0121_budget_surplus_referral_remainder_reason.sql and confirmed that trg_commission_reserve_bucket_cap_insert and _update are distinct from the aggregate referral reward/reserve caps.
- Extended scripts/test-d1-local.sh to assert both final trigger bodies include the allocation bucket limits, the referral Budget Surplus offset, and the new amount; the update assertion also requires exclusion of OLD.id.
- Commit: 32a0c575e75ffca3691ad1c8cc8ade1531a6925b.
- NOT EXECUTED: no Bun/Wrangler/D1 run; no claim that the assertions pass against a migrated catalog.
- NO RUNTIME OR POLICY CHANGE: test harness only; no migrations, business rules, ledgers, or production data changed.
### 13.2 — Migration 0133 rebuilt allocation trigger catalog — 2026-11-18

- Added a final-catalog existence assertion for all 21 triggers created by migration 0133 after the commission_allocations rebuild.
- Added focused body assertions for financial-fact immutability, disabled unreviewed payout transitions, disabled unreviewed cancellation/reversal, and the versioned 50/20/20/10 split rule.
- Commit: 3adfc5ce30a618904d917fa51eac1892bac9766d.
- NOT EXECUTED: no Bun/Wrangler/D1 run; this is static harness coverage only.
- No migration, runtime behavior, commission allocation, or live ledger changed.
### 13.3 — Migration 0136 append-only events and fulfillment evidence binding — 2026-11-18

- Added final effective-body assertions for route journey event UPDATE and DELETE guards, requiring append-only rejection semantics.
- Strengthened fulfilled-evidence body assertions for exact session terminal hop, session path hash, intent terminal hop, route identity, allocation/order binding, and the order-pending session precondition.
- Commit: b2f001a46388565a9ea0951c43319fd4a1295f75.
- NOT EXECUTED: no local Bun/Wrangler/D1 run and no assertion pass is claimed.
- Test-harness-only change; no migration, runtime, commission, or ledger behavior changed.
### 13.4 — Migration 0136 transition-state and hop immutability coverage — 2026-11-18

- Extended local D1 effective-trigger assertions to verify new journey sessions begin unresolved and cannot carry pre-populated order/terminal-hop/path-snapshot state; their starting route must be reusable after restock notification or listing hide.
- Added exact state-transition assertions for journey events, requiring the event to match persisted session status/order and one of the permitted transitions: initial resolution, order pending, then fulfilled or cancelled.
- Added body-level checks that journey hops reject UPDATE and DELETE.
- Commit: 139764c8d26b3d69d58737f520580161384b5305.
- NOT EXECUTED: these remain static SQL-body assertions in the harness; no local D1/Bun execution or CI pass is claimed.
### 13.5 — Migration 0136 journey table constraints and 0120 evidence lineage — 2026-11-18

- Extended the local D1 harness beyond trigger names/bodies to assert journey table-level constraints: ordered hop uniqueness, route and predecessor uniqueness, unique append keys, four-hop bound, non-empty unique event/session idempotency, valid snapshot JSON and lowercase SHA-256 shape.
- Added final-catalog body checks for migration 0120's pending route-intent identity/idempotency validation, immutable intent identity, append-only intent deletion guard, and fulfilled evidence binding to the matching fulfilled order, allocation and route intent.
- Commits: `8644a5a86fec3c5f36cf8955f8cf8321c893138b`, `970edc6f48ef8eb0a56f86e459b3d5a319fb5066`.
- **NOT EXECUTED:** source-level harness additions only. No local Bun/Wrangler/D1 execution and no CI pass is claimed; current CI is pending on the branch head.
- No runtime, migration, financial policy, ledger or production data changed.
### 13.6 — Starting-route listing eligibility parity — 2026-11-18

- Source review found that `listPublicStockoutRouteOptions` enforced verified identity, zero-stock/open-episode state and available receiving stock for its initial route, but omitted the three fulfilled-sales threshold for the original/referring merchant.
- `startStockoutRouteJourney` and downstream append already reject a hop whose originating merchant has fewer than three fulfilled sales for the exact canonical product. The storefront could therefore advertise a starting route that the journey writer would reject.
- Added the same exact-product fulfilled-sales predicate to the initial route CTE in `listPublicStockoutRouteOptions`, and added a source-contract assertion for the predicate.
- Commits: API `9aebba8dcf5374f24651df1ff03107a5142d3aac`; contract test `36e7d20ffb0a6d68b82e3e84937f031b7a77a700`.
- **NOT EXECUTED:** the focused test and full suite have not been run in this environment. This is a code change with a source-level regression assertion, not a verified runtime pass.
- No financial allocation, commission rate, referral distribution, migration, or live data was changed.
### 13.7 — Route discovery/writer eligibility parity — 2026-11-18

- Continued the source-to-writer comparison across `listPublicStockoutRouteOptions`, `startStockoutRouteJourney` and `appendStockoutRouteJourneyHop`.
- Two discovery gaps were closed: the initial public route list now requires the original merchant to have at least three fulfilled sales for the exact canonical product; both public listing and journey path resolution now require the original/source product to remain active and not deleted, matching the hop insertion guard.
- Added source-contract assertions for the three-sale starting-route threshold and active/non-deleted source product condition.
- Commits: listing sales-threshold parity `9aebba8dcf5374f24651df1ff03107a5142d3aac`; its contract assertion `36e7d20ffb0a6d68b82e3e84937f031b7a77a700`; active-source parity `2e83008041ccd8e163ca931b69986bb67bbf34a6`; contract assertion `7013137e7e124a9fc1c5dc38a53dc967e0490c2d`.
- **NOT EXECUTED:** contract tests remain unrun in this environment. The commits establish source changes and test assertions, not passing runtime behavior.
- No commission, referral allocation, ledger, migration or live data changed.
- Follow-up contract assertion now also pins the three-fulfilled-sales predicate inside the journey-start hop writer, not only the public listing and intermediate append path. Test commit: `4230c0903d293e7e2d505ef4ae1c2a8b3429b525`.

### 13.8 — Prevent order-placement bypass of journey resolution — 2026-11-18

- Review of `placeOrder` found a legacy fallback: a request could submit `stockoutRouteId` without `journeyId`, and order placement would create a one-hop session/hop inline. That path bypassed `startStockoutRouteJourney`'s full path-resolution contract and its preflight checks for source product state, merchant role, open stockout episode, aggregate zero stock and prior fulfilled-sales eligibility. The migration's hop trigger validates route/session continuity but does not independently enforce every business eligibility predicate.
- The current storefront already calls `startStockoutRouteJourney` and passes the returned `journeyId` before `placeOrder`. New stockout-route order requests now fail closed unless they include that verified journey. Existing idempotent retries are resolved before this guard, preserving replay handling for previously committed orders.
- Added a source-contract assertion for the required journey gate.
- Commits: API guard `d8f0dd921c4762356e6619397f5949da5c120fb3`; contract test `73e71de326ad54de3bc739f073fdd4b189e7482b`.
- **NOT EXECUTED:** no focused Bun test or D1 integration test has been run. This is source-level hardening only; CI must validate the change.
- This removes the new-request inline journey-creation path from the supported contract. No migration, financial allocation, commission policy, ledger or production data changed.