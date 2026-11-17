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
