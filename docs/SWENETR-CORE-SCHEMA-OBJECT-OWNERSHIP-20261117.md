# SWENETR — Core Schema Object Ownership Anchors
**Date:** 2026-11-17  
**Source baseline:** GitHub development branch `fix/commission-reserve-terminal-states`, HEAD `39e952192b80f2c455cca416fbbf01ed426cc3e4`.  
**Method:** Direct inspection of representative SQL migration bodies and static API writer references. This is an anchor map, not yet a complete object-by-object audit of all 234 migrations.

## 1. Core table ownership

| Bounded context | Core tables / objects | Schema anchor(s) | Writer / command anchor | Ownership rule |
|---|---|---|---|---|
| Identity | `users`, `sessions`, `rate_limits` | 0002, 0003 | register/login/logout/getAccount | Only server-derived identity/session context may establish actor and role. |
| Product catalog | `products`, `public_messages` | 0002, 0004 | createProduct/deleteMerchantProduct/listProducts/submitPublicMessage | Product listing facts belong to catalog; preserve listing ownership and order history. |
| Order | `orders`, `order_events` | 0002; 0009–0013; 0060–0062; 0153; 0182–0183 | placeOrder/updateOrderStatus | Order owns immutable price, currency, payer, rate/policy snapshot, idempotency and append-only events. |
| Product identity | `canonical_product_identities`, `canonical_product_identity_events` | 0005 | reviewCanonicalProductIdentity; read by catalog/route/fulfillment | Canonical identity is distinct from merchant listing; exact specs, not similarity, gate Association and route eligibility. |
| Association | `merchant_association_memberships`, `association_pool_rewards`, `association_reward_tahawy` | 0005; 0069; 0076–0078 | updateOrderStatus orchestrates; identity review and exact-product eligibility are prerequisites | Association owns its membership and reward facts; no reward from an unverified identity or unfulfilled order. |
| Commission | `commission_allocations`, `commission_reserves`, `commission_component_accruals` | 0005; 0064–0068; 0029–0048; 0057; 0082–0093 | updateOrderStatus; owner previews | Commission owns the immutable basis/rate/split/component facts and reserve lifecycle. Reserve is not payout. |
| Budget Surplus | `budget_surplus_entries`, `budget_surplus_tahawy_entries` | 0063; 0068; 0081; 0104; 0121; 0130; 0246 | fulfillment/settlement orchestration; owner ledger read | Separate cash-minor and TAHAWY books; only evidence-backed unearned/remainder dispositions. |
| Registration referral | `user_referral_codes`, `referral_tree_edges`, `referral_tree_rewards` | 0064; 0066; 0071; 0096–0105; 0161; 0165 | registerAccount; referral materialization | Verified ancestry and versioned tree algorithm are independent of stockout route attribution. |
| Transaction referral | `transaction_referral_rewards`, referral reserve/reclassification tables | 0064; 0122–0132; 0155–0157; 0167–0168; 0246 | fulfillment and owner settlement orchestration | Merchant route participants only; executing merchant excluded; preserve source mechanism and reserve evidence. |
| FX display/reporting | `exchange_rate_snapshots`, `currency_conversions`, gold reference snapshots/conversions | 0018–0027; 0073 | listProducts/createOrderReportingConversion | Display/reporting FX must not rewrite an order's original currency or commission basis. |
| Stockout route | `stockout_referral_routes`, `stockout_route_order_intents`, `stockout_route_fulfilled_evidence` | 0108–0129 | createStockoutReferral/placeOrder/updateOrderStatus | Route context records path and evidence; route edge alone never creates entitlement. |
| Stockout journey | `stockout_route_chain_sessions`, `stockout_route_chain_hops`, `stockout_route_chain_events` | 0136 | startStockoutRouteJourney/appendStockoutRouteJourneyHop/placeOrder/updateOrderStatus | Journey is ordered, bounded, immutable and bound to one order; enforce no-fork/cycle and exact canonical handoff. |
| Inventory/restock | `merchant_product_restock_events`, `merchant_product_stockout_episodes` | 0162 | createProduct/restockMerchantProduct; order cancellation/stockout | Restock event closes the episode; cancellation stock restoration does not. |
| Horizontal eligibility | `horizontal_referral_eligibility_decisions` and allocation snapshots | 0163–0164 | updateOrderStatus | Persist fulfillment-time eligibility evidence; each route participant has one matching decision. |
| Referral V3 | `commission_referral_v3_policy_enrollments`, `commission_referral_v3_evidence_snapshots`, `commission_referral_v3_settlements`, `commission_referral_v3_pool_transfers`, `commission_referral_v3_settlement_lines` | 0166–0168 | V3 fulfillment batch and owner settlement preview | Enrollment/plan/lines are not payout; immutable source mechanism and evidence must be conserved. |
| TAHAWY | `tahawy_aggregation_book_entries`, `commission_referral_v3_tahawy_holds`, `commission_referral_v3_tahawy_hold_lines`, TAHAWY-only settlement tables | 0072; 0171–0180 | recordMyTahawyAggregationChoice; TAHAWY V3 settlement/claim flows | Separate TAHAWY book and hold from cash reserves; no live-currency conversion/issuance implied. |
| TAHAWY compensation | `tahawy_aggregation_compensation_cases`, case events, approvals, return entries | 0184 | requestMyTahawyAggregationCompensation/approveOwnerTahawyAggregationCompensation | A case/approval/return ledger is not wallet credit or payout; source-bound compensation only. |
| Owner policy governance | `owner_policy_settings`, `owner_policy_audit_events` | 0106–0107 | updateOwnerProjectShareException/getOwnerBudgetSurplusLedger | Owner settings must be versioned and audited; policy edits do not rewrite historical order snapshots. |
| Agent control plane | `agent_registry`, workload identities, capability definitions/grants, policy decisions, approval records/events, audit events | 0185 | Agent modules outside commerce.functions.ts | Control plane owns agent identity and authority, not commerce/finance facts. |
| Agent task runtime | `agent_tasks`, dispatches, leases, results, dependency graph and reconciliation evidence | 0186–0190; 0206–0217 | Agent runtime modules | Task lifecycle, lease and evidence are distinct from external effect execution. |
| Agent effects/review | `agent_effect_intents`, reviewer grants/inbox, execution attempts, verification evidence, verifier registry | 0191–0204; 0199–0205 | Agent effect gateway/adapters | Intent and approval do not equal execution; independent verification and one-shot execution fences required. |
| Agent credential custody | Workload/verifier credential allocators, reservations, envelopes, quarantine records and cleanup leases | 0223–0244 | Agent secret store/quarantine modules and scheduled cleanup | Store references/envelopes only; no plaintext secrets; leases fence concurrent cleanup. |
| User notifications | `user_notifications` | 0114; rebuilt by 0245 | createStockoutReferral/listMyNotifications/markMyNotificationRead | General notifications are not external delivery proof; stockout audit rows remain route-scoped and immutable. |

## 2. Important migration semantics

- `0005_merchant_association_pool.sql` is a historical bootstrap and creates several commerce/finance roots. Its 1% / 50-40-10 values are not current owner policy.
- `0064_fixed_commission_components_and_referral_ledgers.sql` adds the separate referral-tree and transaction-referral columns while preserving an aggregate referral share for conservation. It explicitly records the older 50/20/20/10 policy.
- `0161_registration_tree_weighting_version_snapshots.sql` permits only V1 and V2 in order/allocation/reward/settlement snapshots. Its migration comment says the current order writer explicitly snapshots V2.
- `0166`–`0168` create V3 enrollment/evidence/settlement plan and lock legacy writers; the tables are planning/settlement evidence, not payout authorization.
- `0177` and `0180` keep TAHAWY-only holds and settlements separate from cash reserves.
- `0184` adds a case/approval/return process for compensation; it explicitly does not issue a wallet credit or payout.
- `0245` rebuilds `user_notifications` to separate general notifications from route-scoped stockout audit notifications. This is a table-rebuild migration and must be tested with foreign-key behavior in the exact runner order.
- `0246` redefines the reserve reclassification guard and still requires allocation rule version `commission-split-v2-50-20-20-10`. This is a concrete schema-level legacy-policy dependency and a P0 compatibility gate for any new component schedule.

## 3. Critical cross-context dependency edges

1. Identity → Order: authenticated session/role and server-derived customer identity.
2. Product identity → Association and Stockout route: canonical verified identity and exact product attributes.
3. Order → Inventory: atomic stock decrement and order creation; cancellation restores once.
4. Order snapshot → Commission: immutable basis/rate/payer/split; commission may not recalculate from mutable product values.
5. Fulfillment → Commission/Association/Referral: confirmed fulfillment and persisted evidence before entitlement creation.
6. Stockout journey → Horizontal referral: persisted ordered hops and executor exclusion; route module supplies evidence, finance owns reward.
7. Commission reserve → Referral settlement: exact held destination, source mechanism and conservation; no release/payout by table creation.
8. TAHAWY accrual → TAHAWY hold/claim: exact source binding and independent book; no cash reserve substitution.
9. Agent approval → Domain command: agent control plane authorizes a typed action; owning domain writes the business fact.
10. Notification → User: read state is independent of delivery receipt.

## 4. Open P0 checks

- Add an explicit registration tree rule version for the owner-directed 1:2:4:8 weighting; current schema 0161 and V3 enrollment accept only V1/V2, while order writer selects V2.
- Reconcile the 20% total referral pool with legacy 50/20/20/10 allocation and all guards, including migration 0246's hard-coded rule version.
- Define or remove the V3 `vertical_customer` beneficiary path; no customer commission may be inferred from link-sharing/product suggestion.
- Prove the exact application order and FK-safe behavior of migration 0245 table rebuild.
- Map each table to every trigger replacement/drop/recreation and all direct/helper writers.
- Compare the resulting schema against a fresh isolated D1 replay; do not use Trade's live D1.

## 5. Evidence state

- **DIRECT SQL INSPECTION:** named migration anchors in Sections 1–2.
- **STATIC WRITER INVENTORY:** 40 exports in `SWENETR-COMMERCE-API-WRITER-OWNERSHIP-MAP-20261117.md`.
- **PARTIAL OBJECT OWNERSHIP:** key table families and direct anchors; not all 234 migration bodies.
- **NOT TESTED:** no D1 replay, foreign-key validation, migration ledger verification or integration test.
- **NO MUTATION:** no schema/code/production/Trade/Network change.

## 6. Financial policy and trigger-version chronology

| Migration | Policy/version fact | Architectural consequence |
|---|---|---|
| 0005 | Historical bootstrap uses commission split `commission-split-v1-50-40-10` and 1% rate. | Historical bootstrap only; never treat as current policy. |
| 0064–0065 | Adds separate `referral_tree` and `transaction_referral` components and validates `commission-split-v2-50-20-20-10`. | Newer historical policy uses two distinct 20% referral components (40% combined) plus 50% project and 10% Association. |
| 0067, 0097, 0103–0104 | Adds beneficiary/component caps, allocation consistency and aggregate pool conservation. | The split is enforced across reward, reserve and Budget Surplus destinations, not only in application code. |
| 0122–0123, 0130 | Adds referral reserve settlement/reclassification and requires rewards/surplus to conserve against aggregate referral share; settlement guards still require the V2 split. | Existing reserve reclassification is coupled to the historical V2 split and its two referral component identities. |
| 0133 | Rebuilds commission allocations and installs the 250bp / 50-20-20-10 current-policy guards. | The schema rebuild hardens the historical 2.5% component schedule; it does not implement the latest single 20% referral-pool direction. |
| 0155–0157 | Adds referral channel rule version and requires V2 full-share-to-sole-verified-path for new allocations. | This channel rule governs transfer between the two legacy broad mechanisms; it does not change their combined 40% base allocation. |
| 0161 | Adds immutable tree weighting version, allowing only V1 and V2. | No distinct owner-confirmed four-ancestor numeric weighting version exists in this schema. |
| 0166–0168 | Adds V3 enrollment/evidence/settlement plan and locks legacy writers; V3 rule is sole-available-mechanism transfer. | V3 is an evidence/settlement architecture layered on legacy component pools, not proof that the new owner-directed 20% total referral pool is implemented. |
| 0246 | Replaces reserve reclassification insert guard and still requires `commission-split-v2-50-20-20-10`. | A schema-level legacy split dependency remains at the tail of the current migration chain. |

### P0 conclusion
The migration chain has a consistent historical lineage, but the latest owner policy is not a simple flag or channel-rule toggle. Changing the total referral pool requires a new, explicitly versioned allocation model and a coordinated forward-only schema/writer/settlement/test plan. Existing V2 triggers, reserve reclassification, component accruals, TAHAWY snapshots and V3 evidence must remain interpretable for historical orders. Do not patch only the percentage constant or bypass 0246.