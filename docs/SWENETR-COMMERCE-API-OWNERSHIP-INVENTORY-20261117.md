# SWENETR — Commerce API Export and Authority Inventory
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Source:** `src/lib/api/commerce.functions.ts` at the 2026-11-17 architecture snapshot.  
**Status:** Export-level source review. Table names below are representative observed SQL references; a complete statement-by-statement authorization and write-set audit remains open.

## 1. Findings

- The GitHub working-branch commerce server-function module exports **40 server functions** and is approximately 4,545 lines. All 13 export names found in the primary Trade checkout also exist in this module; 27 additional export names exist only in the GitHub branch. Shared names do not imply identical validators, authorization, persistence or behavior.
- It combines identity, product, merchant, order/fulfillment, stockout routing, commission, owner finance, TAHAWY, public statistics, notifications and display-currency preferences.
- The largest operational handlers are `updateOrderStatus` (526 lines) and `getMerchantDashboard` (509 lines); the order handler coordinates order state, commission allocation, Association, TAHAWY accrual, route evidence and optional V3 fulfillment.
- The UI does not import every available API export. `restockMerchantProduct` exists as a server function but is not imported by the inspected `/dashboard` route; therefore no complete merchant-facing restock workflow is evidenced.
- `createOrderReportingConversion` is deliberately disabled and always returns a stopped response; it must not be treated as an active FX conversion feature.
- `getPublicStats` is explicitly aggregate-only and returns counts of registrations, active products, orders and fulfilled orders; it does not expose user/order-level rows.
- `startStockoutRouteJourney` is unauthenticated but applies IP-derived rate limiting and idempotency. The order itself is created through authenticated `placeOrder`; the journey-to-account/customer identity and consent UX still need full traceability.
- Product identity review uses the separate protected `SWENETR_ADMIN_USER_ID` binding, not the project owner binding. Admin identity and project owner identity must remain distinct authorization concepts.
- No general agent mission/dispatch/execute API is exposed by this commerce module.

## 2. Export inventory

### 2.1 Identity and account

| Export | Method | Authority | Responsibility |
|---|---|---|---|
| `registerAccount` | POST | Public registration input; server validates role and credentials | Creates user/session and registration referral-code/edge facts |
| `loginAccount` | POST | Public credentials plus rate limiting | Authenticates account and creates session |
| `logoutAccount` | POST | Session-derived | Revokes current session |
| `getAccount` | GET | Session-derived | Returns current account projection |

### 2.2 Product, merchant and public discovery

| Export | Method | Authority | Responsibility |
|---|---|---|---|
| `listProducts` | GET | Public/optional session | Product listing projection |
| `listPublicMerchants` | GET | Public | Merchant discovery projection |
| `listPublicStockoutRouteOptions` | GET | Public | Public-safe stockout route options |
| `createProduct` | POST | Authenticated merchant | Create merchant-owned listing/canonical identity facts |
| `restockMerchantProduct` | POST | Authenticated merchant, exact own product | Restock event and stock update; no dashboard UI consumer observed |
| `deleteMerchantProduct` | POST | Authenticated merchant, exact own product | Listing deletion/lifecycle |
| `reviewCanonicalProductIdentity` | POST | Authenticated actor must match protected `SWENETR_ADMIN_USER_ID` | Verified/held/rejected identity transition plus append-only review event |

### 2.3 Orders and fulfillment

| Export | Method | Authority | Responsibility |
|---|---|---|---|
| `placeOrder` | POST | Public/guest request with optional session; only a session-derived customer is linked as `customer_user_id` | Order creation, buyer-paid commission snapshot, stock/order idempotency; guest ordering remains possible |
| `getMerchantDashboard` | GET | Authenticated merchant; merchant-scoped query | Own products, orders and aggregate dashboard |
| `updateOrderStatus` | POST | Authenticated merchant; exact order ownership and state | Order transition, commission allocation, TAHAWY accrual, Association and route/fulfillment evidence; conditional V3 path |

**Architecture boundary:** order placement and fulfillment are not agent commands. A future agent adapter may prepare a proposed order, but the customer must explicitly confirm placement and the owning order command must derive all price/stock/payer/commission facts.

### 2.4 Public communication and reporting

| Export | Method | Authority | Responsibility |
|---|---|---|---|
| `submitPublicMessage` | POST | Public input; IP-derived rate limiting | Stores contact/suggestion message |
| `getPublicStats` | GET | Public; aggregate-only | Returns counts for registrations, active products, orders and fulfilled orders |
| `createOrderReportingConversion` | POST | Disabled | Always returns that reporting FX conversion is stopped; no DB write |

### 2.5 Owner finance and policy

| Export | Method | Authority | Responsibility |
|---|---|---|---|
| `materializeOwnerReferralEntitlements` | POST | Authenticated configured owner | Owner-triggered referral entitlement materialization under source evidence |
| `getOwnerReferralSettlementAudit` | POST | Authenticated configured owner | Read-only settlement/reclassification audit |
| `prepareOwnerReferralV3Settlement` | POST | Authenticated configured owner | Persist V3 plan/evidence; does not release reserve or pay |
| `getOwnerReferralSettlementEvidencePreview` | POST | Authenticated configured owner | Read-only evidence preview |
| `getOwnerCommissionRateRestatementPreview` | GET | Authenticated configured owner | Read-only historical 1% → 2.5% preview |
| `createOwnerCommissionRateRestatementPreview` | POST | Authenticated configured owner | Creates append-only preview records only; no receivable or collection |
| `getOwnerCommissionRateRestatementBatchPreview` | GET | Authenticated configured owner | Read-only batch preview |
| `getOwnerLegacyOrderCommissionSnapshotGapPreview` | GET | Authenticated configured owner | Read-only legacy snapshot gap preview |
| `getOwnerBudgetSurplusLedger` | GET | Authenticated configured owner | Reads separated cash/TAHAWY Budget Surplus and owner policy metadata |
| `updateOwnerProjectShareException` | POST | Authenticated configured owner | Audited owner policy exception setting; not a generic financial posting |

### 2.6 TAHAWY account and compensation

| Export | Method | Authority | Responsibility |
|---|---|---|---|
| `getMyTahawyAggregationLedgerStatus` | GET | Session-derived account owner | Own aggregation status |
| `recordMyTahawyAggregationChoice` | POST | Session-derived account owner | Records source-bound aggregation claim/choice; no payout or live-currency movement |
| `requestMyTahawyAggregationCompensation` | POST | Session-derived original claimant | Opens source-bound compensation case |
| `approveOwnerTahawyAggregationCompensation` | POST | Authenticated configured owner; independent approval rules | Approves/executes exact compensation return journal under guarded contract |

### 2.7 Stockout route journey

| Export | Method | Authority | Responsibility |
|---|---|---|---|
| `createStockoutReferral` | POST | Authenticated merchant | Creates merchant-to-merchant stockout route edge |
| `startStockoutRouteJourney` | POST | Public, IP rate-limited and idempotent | Starts one customer route traversal/session |
| `appendStockoutRouteJourneyHop` | POST | Authenticated merchant and exact route scope | Appends a route hop to a journey |
| `listStockoutReferralCandidates` | POST | Authenticated merchant | Lists eligible merchant candidates |
| `listMyStockoutReferrals` | GET | Authenticated merchant | Reads own route edges/history |

### 2.8 Notifications and display preference

| Export | Method | Authority | Responsibility |
|---|---|---|---|
| `listMyNotifications` | GET | Session-derived account owner | Own notifications |
| `markMyNotificationRead` | POST | Session-derived account owner | Own notification read acknowledgement |
| `getMyDisplayCurrencyPreference` | GET | Session-derived account owner | Own presentation preference |
| `setMyDisplayCurrencyPreference` | POST | Session-derived account owner | Update own display-only currency preference |

## 3. API/domain decomposition recommendation

Do not rewrite the 4,545-line module wholesale. Introduce bounded-context server-only services and move one vertical slice at a time:

1. Identity/session service: register/login/logout/current principal.
2. Product/store service: listing, canonical identity, merchant ownership.
3. Inventory service: restock, stock adjustment, stockout episode.
4. Order service: placement, idempotency, immutable snapshot, state transitions.
5. Route service: route edge, journey session/hops, consent and notification.
6. Commission/finance service: deterministic calculation, allocation, reserves, audit and owner preview.
7. Referral service: verified ancestry, route attribution, eligibility and versioned settlement.
8. Association service: exact identity, three-sale qualification, equal distribution.
9. TAHAWY service: source claim, hold, compensation and read model.
10. Notification service: scoped records and eventual provider delivery.
11. FX display service: preference, CBE quote and indicative display only.

The current server-function exports become transport façades that validate input, derive principal and call one owning service. Internal agents later call those services through a separate typed server-only adapter; they do not call browser-facing transport functions.

## 4. Required per-export audit fields

For each of the 40 exports, complete a machine-readable inventory with:
- exact input schema and HTTP method;
- public/authenticated/merchant/admin/owner/reviewer/service principal;
- resource/tenant ownership predicate;
- owning bounded context;
- every SELECT/INSERT/UPDATE/DELETE table and trigger relied upon;
- transaction/batch boundaries and affected-row checks;
- idempotency key and replay semantics;
- external provider/network calls, if any;
- audit event and failure/rollback behavior;
- route/UI consumer and all terminal UX states;
- exact test files and evidence environment.

The export grouping above is a first pass. It is not a replacement for the statement-by-statement SQL/write-set review.

## 5. Priority findings

**P0**
- Resolve the referral policy conflicts before changing any referral allocation/settlement path.
- Preserve exact owner/admin/reviewer distinctions and server-derived identity.
- Confirm public stockout journey consent/identity linkage and abuse controls.
- Maintain immutable buyer-paid commission snapshots and order idempotency.

**P1**
- Split the API façade into bounded-context server-only services without changing behavior.
- Connect the existing restock API to a merchant journey only after UI, authorization and tests are designed.
- Expose missing customer order history/detail, return/dispute and supplier/business journeys through approved domain contracts.
- Add agent read-only projections through dedicated adapters, not direct SQL.

**P2**
- Add external notification delivery, POS/barcode and provider connectors only after permission, cost, failure and recovery contracts.

## 6. Non-claims

No API function was invoked to change user/business data during this inventory. No code refactor, migration, provider integration, payout, production deployment or public exposure was performed.
