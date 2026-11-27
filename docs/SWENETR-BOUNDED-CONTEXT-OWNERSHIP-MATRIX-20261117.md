> **DATED DOMAIN-OWNERSHIP INVENTORY — POLICY AUTHORITY MOVED (2026-11-27).** This inventory contains unresolved policy conflicts that have since been decided. Use [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) for current commission, payer split, destination allocation, referral independence, tree weighting, TAHAWY, currency and cancellation rules. Current destination policy is 50% project / 10% Association / 20% independent horizontal merchant-only / 20% independent vertical; only the two vertical 10% sides may resolve a verified-absent side within the vertical pool. No cross-pool transfer; unverified evidence remains held. New vertical weights are 1:2:4:8:...; customers have no horizontal referral entitlement. Customer and merchant partial cancellation follow distinct approved guards. Preserve this matrix as technical ownership/history only; its old conflict gates are not current owner-decision gates.

# SWENETR — Bounded Context Ownership Matrix
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Baseline:** `SWENETR-ARCHITECTURE-BASELINE-20261117.md`  
**Status:** Architecture contract draft based on current source exports, migration names, and existing policy documents. It does not authorize schema changes or production execution.

## 1. Purpose and governing rule

## 0A. Source applicability

This matrix is derived primarily from the GitHub working branch `fix/commission-reserve-terminal-states`. It is a **target bounded-context model**, not a claim that all contexts exist in the owner-designated primary SWENETR Trade checkout. The Trade source has only 13 commerce API exports and five migrations; the GitHub branch has 40 commerce exports and 234 migrations. Trade/GitHub file and migration divergence is detailed in [the authoritative source parity register](./SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md). Treat every context's "existing source anchor" as branch-scoped evidence until the target-source adoption decision and semantic migration map are complete.



This matrix assigns one primary owner to each business fact and defines which context may command a state change. It is intended to prevent:
- multiple modules independently owning the same price, stock, order, attribution or balance;
- agents duplicating commerce/finance business rules;
- UI routes becoming accidental authorization boundaries;
- one ledger being reused as a fallback for another financial instrument;
- migrations and API functions being grouped only by file location rather than domain responsibility.

**Ownership rule:** a context owns the invariants and write commands for its facts. Other contexts may read approved projections or submit typed commands; they must not directly update its tables.

## 2. Context ownership matrix

| Context | Canonical facts owned | Existing source anchors | Existing API entrypoints | Required write authority |
|---|---|---|---|---|
| Identity & access | Account identity, credentials/session, active role, tenant/account membership, authentication state | `commerce.functions.ts`; session/auth helpers; role/permission migrations | `registerAccount`, `loginAccount`, `logoutAccount`, `getAccount` | Authenticated identity/session service only. Agents cannot create or impersonate a human identity. |
| Merchant & business profile | Merchant identity, verification state, store ownership, business/supplier profile and permitted roles | Current account and merchant code; role/ownership migrations | No complete supplier/business-profile API surface identified in the current commerce export list | Merchant/business onboarding commands with document verification and scoped reviewer authority. Supplier entity/profile lifecycle is a mapped gap, not assumed complete. |
| Product & canonical identity | Merchant listing, canonical product identity/specification, listing owner, product lifecycle, merchant-listed price | `canonical-product-identity.ts`, `merchant-listed-price.ts`, product functions | `listProducts`, `createProduct`, `deleteMerchantProduct`, `reviewCanonicalProductIdentity` | Product domain commands. Canonical identity and merchant listing identity remain distinct. |
| Inventory & stock | On-hand/reserved/available stock, restock events, stockout episode, stock ownership | Inventory helpers, stockout eligibility and journey modules | `restockMerchantProduct`, stockout route functions | Inventory command only; atomic with order/route facts where required. No agent or UI direct stock write. |
| Order & fulfillment | Order identity, line items, merchant/customer references, price/currency/commission snapshots, order lifecycle, fulfillment facts, cancellation/restoration | Order helpers and immutable snapshot/state migrations | `placeOrder`, `getMerchantDashboard`, `updateOrderStatus` | Order command owns state transitions and idempotency; fulfillment commands own confirmed sale facts and trigger downstream entitlement calculation. |
| Route & merchant handoff | Stockout journey, route participants, next-hop target, reroute count, notification and consent evidence | `stockout-route-journey-snapshot.ts`, `stockout-route-referral-attribution.ts`, eligibility modules | `createStockoutReferral`, `startStockoutRouteJourney`, `appendStockoutRouteJourneyHop`, `listStockoutReferralCandidates`, `listMyStockoutReferrals` | Route command validates merchant eligibility, exact product, inventory, route cap, target and audit. Agents can propose/prepare a next hop only. |
| Commission policy & allocation | Policy version, eligible gross basis, rate, payer, exact component amounts, rounding/remainder, per-order allocation snapshot | `commission-allocation.ts`, `commission-tahawy.ts`, buyer-paid pricing helper | Order/fulfillment path; owner preview/restatement functions | Immutable versioned policy snapshot and allocation command. Policy changes require direct owner authorization. |
| Registration referral | Referral-code ancestry, edge-at-creation roles, tree depth/weights, verified path attribution and per-beneficiary tree entitlement | `referral-ancestry*`, `registration-referral-weighting.ts`, V3 ancestry modules | Owner materialization/preview and order attribution paths | Referral-tree domain command; exact verified ancestry snapshot, cycle/self/duplicate prevention, independent 20% component ledger. |
| Transaction referral | Merchant handoff participation, eligible referrers, executor exclusion, per-participant entitlement, source route attribution | `horizontal-referral-eligibility.ts`, `stockout-referral-eligibility.ts`, `referral-v3-horizontal-*`, `referral-v3-source-attribution.ts` | Stockout route APIs and V3 settlement/preview paths | Transaction-route/referral command; distinct from registration referral; equal split only over verified entitled merchants, with executor excluded per approved policy. |
| Merchant Association | Exact canonical-product match, merchant eligibility, qualifying completed sales, seller exclusion, Association pool and indivisible remainder | Association eligibility/reward helpers; `commission-tahawy.ts` | Fulfillment and owner-ledger readers; no dedicated full Association user journey identified | Association command consumes verified order/product facts; exact match and eligibility are database-enforced; separate 10% component and remainder policy. |
| Reserve & financial entitlement | Commission reserve lifecycle, held/eligible/reclassified component amounts, beneficiary entitlement and terminal facts | Commission reserve/allocation helpers, referral settlement and reclassification modules | Owner settlement preparation/evidence/preview functions | Finance commands only. Reserve and reward ledgers are append-only/guarded; no generic “referral” pool may erase component identity. |
| TAHAWY accrual, aggregation & compensation | TAHAWY component accrual, source entitlement identity, aggregation claim, independent hold, line-specific return/compensation evidence | `tahawy-units.ts`, `tahawy-aggregation.ts`, V3 hold/settlement/compensation modules | `getMyTahawyAggregationLedgerStatus`, `recordMyTahawyAggregationChoice`, `requestMyTahawyAggregationCompensation`, `approveOwnerTahawyAggregationCompensation` | TAHAWY command only. No implicit fiat conversion, live wallet credit, SWENETR issuance or payout. Respect current policy documents over superseded draft denominations. |
| Budget Surplus | Owner-side unearned commission/remainder entries, exact reason and source linkage | `budget-surplus-access.ts`, surplus ledger helpers | `getOwnerBudgetSurplusLedger` | Owner-only guarded finance command/read. Never use as customer wallet, merchant payable or agent float. |
| FX display | Display quote/source/freshness and customer home-currency display amount for foreign product price | CBE/FX display helpers and source registry | `getMyDisplayCurrencyPreference`, `setMyDisplayCurrencyPreference` plus product read path | Read/display-only quote adapter. FX must not rewrite order snapshots or contaminate commission, TAHAWY, wallet or surplus accounting. |
| Owner policy & governance | Owner-only policy settings, commission restatement proposal/preview, controlled owner exceptions, review/audit metadata | Owner access guards and policy audit migrations | `updateOwnerProjectShareException`, owner commission/referral preview and restatement functions | Explicit configured owner identity plus direct confirmation; preview is not execution; agents cannot self-approve. |
| Agent control plane | Agent/workload/verifier identity, capability, grant, mission, task, dispatch, lease, effect intent, approval, execution evidence, verification, reconciliation, secret custody/quarantine | `src/lib/agents/`; `agent-control-plane.functions.ts`; migrations 0185–0244 (with later cross-context migrations separately classified) | Registry/grant/approval/reviewer/inbox/health/task-review/credential management exports | Agent services own only agent-runtime records. Any commerce or finance side effect must call an approved server-only command in the owning domain with server-derived principal/capability and fresh policy/approval checks. |
| Notifications | Notification identity, recipient scope, read acknowledgement, stockout/reviewer audit linkage | Notification migrations and notification API functions | `listMyNotifications`, `markMyNotificationRead`, reviewer notification APIs | Domain event/outbox or scoped notification writer; notification row creation is not proof of email/push delivery. |
| Audit & reconciliation | Append-only evidence, audit actor/principal, immutable snapshots, review cases, reconciliation status and evidence hashes | Domain audit writers; agent evidence/reconciliation services | Owner/reviewer evidence and reconciliation readers | Audit writers owned by each domain with a common event vocabulary; reconciliation is read/evidence-led and cannot invent a financial correction. |

## 3. API export inventory and interpretation

### 3.1 Commerce server-function module

The current `src/lib/api/commerce.functions.ts` exposes account, product, merchant, order, owner finance, TAHAWY, stockout-route, notification and display-currency functions. It is 4,545 lines at the architecture baseline snapshot.

This module currently acts as a transport/API façade and a large concentration of server-side domain orchestration. It must not become the permanent owner of every domain's business logic.

**Required evolution:** split the API façade by bounded context and extract reusable server-only commands/queries incrementally. Preserve Zod validation, authenticated session derivation, tenant/merchant ownership checks, idempotency and existing D1 transaction boundaries. Do not move logic into the browser or introduce a second business-rule implementation.

### 3.2 Agent control-plane API

The current `src/lib/api/agent-control-plane.functions.ts` exposes:
- agent/capability overview and draft lifecycle;
- capability grants and revocation;
- owner and human reviewer approval decisions;
- reviewer grants and revocation;
- reviewer queue/detail and notifications;
- runtime health and task-review inbox/detail;
- verifier/workload credential lifecycle, quarantine and root-key retirement inspection.

The API module is 1,395 lines at the baseline snapshot. Its records and authorization model belong to the agent platform, not commerce or finance.

**Critical gap:** the existence of an agent task/effect framework does not itself provide a safe commerce adapter. Before any agent can create an order, change stock, alter a route, allocate a commission, or move value, the owning context must expose a typed server-only command with a server-derived authority envelope. The agent runtime must not fabricate client session state or write domain tables directly.

## 4. Migration ownership classification

Migration numbers are historical ordering identifiers, not a substitute for domain ownership. The following is the primary classification for inventory work; cross-context migrations must be tagged as such rather than assigned to multiple independent writers.

| Migration family | Primary owner | Notes |
|---|---|---|
| 0001–0184 | Commerce and finance contexts | Includes identity/session, product, inventory, order, pricing, commission, referral, Association, TAHAWY, FX display/conversion boundaries, stockout route and V3 settlement. The family is cross-domain; each individual migration still needs a precise owner tag. |
| 0185–0244 | Agent control plane and credential custody | Agent identity/policy, persistent task runtime, dispatch/leases, effect intents, approval/review, verifier evidence, reconciliation, mission cancellation, credential allocation/envelopes, quarantine and cleanup leases. |
| 0245 | Cross-context notification/audit | General notifications with scoped stockout audit; requires both notification ownership and source-domain audit constraints. |
| 0246 | Referral finance / reserve reclassification | Requires an existing held destination; belongs to referral settlement and reserve conservation, not generic agent/runtime ownership. |

**Migration inventory acceptance:** produce a per-file table with filename, primary context, touched tables, dependencies, immutable-fact/trigger effects, fixture coverage and environment evidence. The table must be generated from SQL contents, not inferred solely from filenames. Preserve duplicate numeric prefixes and historical gaps; do not renumber applied migrations.

## 5. Cross-context command/event contracts

The following are the required conceptual contracts. They are not claims that a durable event bus/outbox currently exists.

1. `OrderPlaced`: Order context publishes immutable order/line/price/payer/commission snapshot references. Inventory claim and order creation must be atomic where current D1 contract requires it.
2. `OrderFulfilled`: Fulfillment context publishes confirmed order facts. Commission allocation, referral attribution, Association eligibility and TAHAWY accrual consume the same verified fulfillment identity and must reconcile to the immutable order snapshot.
3. `StockoutDetected`: Inventory context records the stockout episode. Route context may identify an eligible next merchant, but the handoff must preserve customer/order consent, merchant eligibility, exact product identity, bounded reroute count and notification evidence.
4. `RouteHopAccepted`: Route context records the exact merchant handoff and next target. Referral context derives entitlements from persisted route participation; the executing merchant is excluded where policy requires.
5. `CommissionAllocated`: Commission context records the exact 2.5% gross-basis snapshot and four component amounts. Each downstream component has a separate ledger identity and cap.
6. `EntitlementHeld`: Finance context records beneficiary/source/component identity. TAHAWY aggregation can claim only eligible exact sources under its own source reservation/hold contract.
7. `CompensationRequested / Approved / Executed`: TAHAWY/finance context enforces independent requester/approver, exact source-line identity, conservation, idempotency and append-only return evidence.
8. `AgentEffectPrepared / Approved / Executed / Verified / Reconciled`: Agent context records its control-plane lifecycle, while the domain command records the authoritative business fact. The two audit trails correlate but do not replace each other.

## 6. Unresolved architecture decisions and constraints

- **Supplier/business entity lifecycle:** no complete supplier/business onboarding API or dedicated route was identified in the current export/route inventory.
- **Role model:** document person/customer/merchant/business/supplier role combinations, active-role selection, tenant membership and delegated authority as one identity contract.
- **Store OS:** the current `/dashboard` route is not proof of the planned unified POS/inventory/channel/store OS. `/app` is a template redirect, not the finished OS.
- **UI/API traceability:** no complete screen-to-query/command/permission matrix currently exists.
- **Agent execution:** map which effect classes are intentionally non-executable, which are no-approval safe effects, which require owner approval, and which require independent human review. Provider integration and production scheduling remain gated.
- **Finance:** complete per-component reserve/reversal conservation and define terminal states across legacy and V3 paths before enabling any settlement.
- **Knowledge/IP/brand:** repository tree currently lacks clearly named Knowledge Base, IP Registry, Roadmap and Brand Timeline documents. Confirm authoritative records before creating canonical copies; keep the 2026-10-01 origin milestone unchanged.
- **Cross-domain events:** determine whether existing atomic D1 batches are sufficient for each same-database transition or whether a durable outbox is required for external notifications/provider effects. Do not introduce a generic event bus without a concrete delivery/recovery need.

## 7. Next priority order

1. Generate the per-migration ownership/dependency map from SQL contents.
2. Generate the complete API export inventory with auth scope, input schema, owning context, tables touched, idempotency and test coverage.
3. Extract server-only domain commands from the commerce API façade in small, test-preserving vertical slices.
4. Define agent capability → domain command mapping and forbid direct domain-table access from agent services.
5. Define cross-domain state machines and conservation invariants.
6. Trace public, customer, merchant, owner and reviewer routes to the exact commands/queries and UX terminal states.

**No application code, schema, production configuration, external provider, payout or financial state was changed by this document.**


### P0 decision conflict — registration-tree weighting

The current repository does not have one unambiguous active statement:
- `docs/COMMISSION-ENTITLEMENT-CORE.md` still describes the lower/newer ancestor as receiving twice the immediately higher ancestor (root-to-leaf 1:2:4).
- `docs/REFERRAL-TREE-WEIGHTING-OWNER-DECISION.md` records a later owner-approved v2 algorithm of root-to-leaf 2:1 / 4:2:1 and says new orders are stamped v2 while historical rows retain v1.
- The user's latest previously stated direction available to this work session also says root-to-leaf 1:2:4 and explicitly rejects reversing the weights.

These are materially different allocation policies. The code's versioned v1/v2 design prevents historical reinterpretation, but does not resolve which policy is currently authorized for new orders. **Do not change the splitter, policy default, snapshots, tests, settlement planner or existing financial rows until the owner confirms the controlling new-order rule and the documents are reconciled.** Historical v1/v2 rows must remain version-bound.

### P0 decision conflict — referral component/subpath wording

The current policy file describes two independent 20% mechanisms (vertical registration referral and horizontal transaction referral), while its 2026-11-05 clarification subdivides both mechanisms into merchant/customer 10% subpaths; the 2026-11-06 clarification then removes the horizontal customer path. The user's latest remembered shorthand describes a 20% referral pool split 10% merchant/10% customer. This shorthand and the repository's 40%-total referral component model are not sufficiently aligned to authorize any new financial writer or policy migration.

Until reconciled, preserve the already persisted 50/20/20/10 allocation snapshots and existing versioned ledger identities. Do not reallocate across vertical/horizontal mechanisms or infer a new customer-horizontal path. This is an owner decision gate, not a code-cleanup task.


## 8. SQL-content spot audit — verified migration ownership anchors

The following migration contents were directly inspected at the baseline branch. This is a representative schema-boundary audit, not yet a complete per-file review of all 234 migrations.

| Migration | SQL facts directly observed | Primary context / cross-context implication |
|---|---|---|
| `0002_commerce_core.sql` | Creates `users`, `sessions`, `products`, `orders`, `order_events` | Identity + commerce foundation. Several bounded contexts currently share the foundational schema; do not infer separate services from table boundaries alone. |
| `0005_merchant_association_pool.sql` | Creates merchant Association membership, canonical product identity/review events and Association pool/reward structures; installs no-payout/no-release guards | Product identity + Association + finance. Exact product identity is a prerequisite for Association; the reward/pool remains separate from the merchant listing. |
| `0064_fixed_commission_components_and_referral_ledgers.sql` | Adds referral-tree and transaction-referral component facts and separate reward tables; comments preserve historical 50/40/10 rows and require new handlers to populate both referral subcomponents consistently with the legacy aggregate | Commission policy + vertical/horizontal attribution. This is a compatibility boundary requiring exact writer/version audit, not permission to merge the two components. |
| `0068_exact_tahawy_component_accrual_ledger.sql` | Creates `commission_component_accruals` and `budget_surplus_tahawy_entries`; component accruals match the immutable allocation snapshot and are immutable | Finance + TAHAWY precision. Budget Surplus TAHAWY is a distinct ledger, not an account wallet. |
| `0072_tahawy_aggregation_book.sql` | Creates append-only `tahawy_aggregation_book_entries` for account-holder-selected claims/reversals; comment explicitly says it does not issue SWENETR or move live currency | TAHAWY aggregation only; no wallet payout/issuance authority. |
| `0108_stockout_referral_routes.sql` | Creates immutable `stockout_referral_routes`; migration comment explicitly says it records routing decisions only and does not create financial entitlements | Route/fulfillment context is separate from referral finance. Financial attribution must consume persisted route evidence through a separate command. |
| `0153_buyer_paid_commission_order_snapshot.sql` | Adds buyer fee, policy and snapshot fields to `orders`; merchant gross remains in `total_minor`; buyer fee and buyer payable total are separate facts; fulfillment requires the snapshot for new orders | Order owns the immutable commercial disclosure snapshot; commission calculation must not rewrite merchant-listed price. |
| `0161_registration_tree_weighting_version_snapshots.sql` | Adds immutable weighting version to orders, allocations, tree rewards and settlements; database triggers enforce version propagation and immutability | Cross-context policy version snapshot. Existing historical v1 and new v2 are separate facts; owner must resolve the current new-order rule conflict before changing defaults. |
| `0167_referral_v3_settlement_plan_ledger.sql` | Creates V3 settlement, pool-transfer and settlement-line tables with immutable/fail-closed guards; blocks legacy referral settlement/reclassification/reward writers in the V3 path | Referral settlement is a distinct finance context; a planned/committed settlement ledger is not payout or reserve release. |
| `0177_referral_v3_tahawy_only_hold_ledger.sql` | Creates TAHAWY-only hold and hold-line tables; comment explicitly says the hold is not payout/conversion/FX and is separate from cash `commission_reserves` | TAHAWY hold and cash reserve are independent financial instruments; never net or mutate one to represent the other. |
| `0185_agent_control_plane_identity_and_policy.sql` | Creates agent registry, workload identities, capability definitions/grants, policy decisions, approvals/events and audit events; comments prohibit secret values and state that no workers, queue bindings, external effects or financial permissions are created | Agent governance/control plane only; it does not grant commerce/finance write authority. |
| `0191_agent_effect_intent_gateway.sql` | Creates prepared `agent_effect_intents`; comment says the table does not execute effects | Effect preparation is inert; execution must be separately authorized and routed through a domain-owned command. |
| `0244_agent_secret_quarantine_cleanup_leases.sql` | Creates per-secret-family/reference cleanup leases with expiring ownership | Agent credential custody/recovery only; unrelated to commerce transaction or financial settlement leases. |
| `0245_general_notifications_with_scoped_stockout_audit.sql` | Rebuilds general user notifications while retaining route-linked stockout notification/audit constraints | Notifications are cross-domain delivery/read-model records; route evidence remains protected. |
| `0246_referral_reclassification_requires_existing_held_destination.sql` | Replaces the reserve reclassification insert guard so a predeclared exact held destination is required | Referral reserve conservation; it does not create a destination or authorize settlement by itself. |

### SQL audit conclusions

1. **Order is not finance:** order snapshots preserve buyer-paid fee, merchant gross and policy facts; downstream allocation must consume those snapshots.
2. **Route is not reward:** stockout route tables explicitly record journey decisions only. Referral entitlement creation is a separate finance operation.
3. **Cash is not TAHAWY:** the V3 TAHAWY hold ledger is intentionally separate from cash commission reserves.
4. **Agent effect intent is not execution:** agent tables persist authorization/preparation/evidence; a separate domain command must own the business write.
5. **Migration numbering is not domain ownership:** migrations 0245 and 0246 are cross-context additions after the agent-focused 0185–0244 sequence. The migration map must classify by SQL objects and invariants, not by a single numeric cutoff alone.

**Remaining audit scope:** inspect the SQL body of every migration, including all duplicate numeric prefixes, and record every table/trigger/index touched, dependency, owning context, cross-context invariant, fixture and exact verification evidence. The sample above must not be represented as a complete migration audit.


### P0 decision conflict — broad referral mechanism transfer

The current V2 channel resolver can move the combined referral source pool to the only available broad mechanism (vertical/tree or horizontal/transaction). The V3 design instead preserves the original source pools and records a source-attributed transfer in its own plan ledger. The 2026-11-05 owner clarification in `COMMISSION-ENTITLEMENT-CORE.md` says reallocation is only between subpaths inside the same mechanism and vertical/horizontal pools never transfer to one another.

This is a direct policy/implementation conflict. Do not alter V2 behavior, V3 transfer behavior, or enable the V3 feature flag until the owner confirms whether broad vertical↔horizontal transfer is allowed. Preserve the original mechanism source identity in all historical and planned lines.




## 0B. Canonical policy-to-context reconciliation — 2026-11-27

This dated inventory is subordinate to [the canonical policy baseline](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) and [policy-to-architecture traceability](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127.md). The old P0 decision-conflict sections below are historical evidence only and are not active owner-decision gates. The controlling resolutions are:

- New ordinary-sale commission: 2.50% of gross sale value; buyer 1.25% and seller 1.25%, separately disclosed and snapshotted.
- Destination: project 50%, Association 10%, horizontal merchant-only 20%, vertical registration 20% (10% per transaction side). These percentages are separate from payer responsibility.
- Horizontal and vertical are independent pools; no cross-pool transfer. Verified absence is resolved only inside its own mechanism; unverified evidence is held.
- Vertical weights are root-to-leaf 1:2:4:8:...; reverse 4:2:1 is historical compatibility only.
- Customers do not receive horizontal referral rewards for links or product suggestions. The customer-side vertical path is the purchasing customer's verified registration ancestry; the principal is excluded.
- The 2026-11-27 policy also approves partial cancellation by both customer and merchant under distinct permissions. The older customer-read-only gate is superseded for target journeys; implementation must use append-only cancellation deltas and the canonical atomic/idempotent rules. Do not infer that source implementation is already complete.
- TAHAWY is exact precision: 100,000,000 TAHAWY per smallest live-currency unit. It is not a spendable currency or parallel commission ledger; no live↔SWENETR conversion/mining is active.

The table's domain ownership anchors remain a target architecture, branch-scoped to the stated GitHub source. They do not prove primary Trade parity, runtime activation, funded settlement or production acceptance.
