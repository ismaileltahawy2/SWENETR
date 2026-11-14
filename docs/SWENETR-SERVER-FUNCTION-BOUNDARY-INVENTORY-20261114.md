# SWENETR Server Function Boundary Inventory — 2026-11-14

## Purpose and scope

This inventory reconciles the exported TanStack Start server-function surface in `src/lib/api/commerce.functions.ts` with the core architecture boundary map. It is an export-surface inventory, not a claim that every UI route, internal helper, database trigger, or deployed environment has been exhaustively inspected.

The source file contains **38 exported server functions**:
- **29 core account, commerce, messaging, and financial functions**.
- **9 AI-support functions** that are kept outside the core commerce capability ownership.
- One additional `getGreeting` example function in `src/lib/api/example.functions.ts`; it is a technical example and is not counted in the 38 commerce-file exports or treated as a SWENETR domain capability.

The 29 + 9 split is based on the actual export declarations, not the earlier rounded description of 29 non-AI plus 9 AI functions. The separate example function explains why the repository has one more server-function export outside `commerce.functions.ts`.

## Core server-function inventory (29)

| # | Export | Surface / operation | Actor and boundary established by inspected handler |
|---:|---|---|---|
| 1 | `registerAccount` | Account registration command | Public registration; validates customer/merchant/supplier role selection; first-primary D1; creates user + initial session + optional verified referral ancestry atomically. Role selection is not business verification. |
| 2 | `loginAccount` | Authentication command | Public credential authentication; IP-wide and account/IP rate limits; creates a new session after password verification. |
| 3 | `logoutAccount` | Session command | Deletes only the cookie's current session row and expires that cookie; not global session revocation. |
| 4 | `getAccount` | Current-account query | Resolves the current unexpired session and returns the current user's public account projection. |
| 5 | `listProducts` | Public catalog query | Delegates to bounded public catalog projection; no merchant-private or financial ledger data. |
| 6 | `listPublicStockoutRouteOptions` | Public route-discovery query | Read-only route options; discovery is not reservation, entitlement, or fulfillment authorization. |
| 7 | `createProduct` | Merchant listing command | Authenticated merchant owns listing; may create/reuse unverified canonical identity, then separately inserts listing and initial stock. Identity and listing writes are not one atomic batch. |
| 8 | `replenishMerchantProductStock` | Merchant inventory command | Authenticated merchant and owner-scoped product; appends idempotent restock event; database trigger applies stock; readback/replay reconciliation. |
| 9 | `deleteMerchantProduct` | Merchant listing lifecycle command | Merchant-scoped listing soft-delete boundary; does not represent stock replenishment or a general listing-edit/reactivation capability. |
| 10 | `listPublicMerchants` | Public merchant-directory query | Bounded display projection; excludes account identifiers and private contact data. |
| 11 | `placeOrder` | Customer/order placement command | Public order placement with optional customer identity and referral/route inputs; conditional stock decrement, order and event, route snapshots, idempotency and exact readback in one guarded batch. It is not proof of payment or commission collection. |
| 12 | `getMyCustomerOrders` | Customer order query | Authenticated customer; account-scoped order projection with bounded result set. |
| 13 | `getMyCustomerOrderTimeline` | Customer timeline query | Authenticated customer; own-order lifecycle events only; excludes internal financial and route-operational evidence. |
| 14 | `getMerchantDashboard` | Merchant dashboard query | Authenticated merchant; merchant-scoped read model. Dashboard operational data includes customer contact/delivery details; wildcard order selection remains a DTO minimization/schema-evolution concern. |
| 15 | `updateOrderStatus` | Merchant order lifecycle command | Merchant-authorized accepted/fulfilled/cancelled transitions; cancellation is pre-allocation only; fulfillment coordinates financial allocation and route evidence with exact recovery/readback. |
| 16 | `createOrderReportingConversion` | FX reporting command | Persists reporting/comparison conversion evidence for fulfilled-order context; settlement purpose is rejected by writer and migration guard. Not a money transfer. |
| 17 | `reviewCanonicalProductIdentity` | Privileged identity-review command | Reviewer bound to `SWENETR_ADMIN_USER_ID`; compare-and-set status and actor-attributed immutable event; distinct from owner financial authority. |
| 18 | `submitPublicMessage` | Public contact/suggestion command | Public submission of bounded contact or suggestion message; not a commerce aggregate. |
| 19 | `getPublicStats` | Public aggregate query | Returns four platform counters; registrations count all user roles, not customers only. |
| 20 | `getOwnerBudgetSurplusLedger` | Owner financial read | First-primary session plus `SWENETR_OWNER_USER_ID` authorization; owner-only Budget Surplus projection; current aggregates do not carry full currency-definition release lineage. |
| 21 | `updateOwnerProjectShareException` | Owner policy-metadata command | Owner-bound, confirmed and audited exception-policy update; metadata/policy operation, not a funds movement. |
| 22 | `getMyTahawyAggregationLedgerStatus` | Account TAHAWY read | Actor-scoped read; non-empty legacy book fails closed where trusted currency-definition release identity is absent. |
| 23 | `recordMyTahawyAggregationChoice` | TAHAWY claim command | Actor-bound source claim with exact source/beneficiary and paired Association controls; records aggregation evidence only. Issuance and live-currency settlement remain disabled. |
| 24 | `createStockoutReferral` | Merchant horizontal-route command | Merchant-owned source and eligible receiver, exact verified identity, prior-sales and stock gates, sequential chain, capped hops, idempotency and durable notifications. |
| 25 | `listStockoutReferralCandidates` | Merchant route-candidate query | Merchant-scoped source and eligible receiving merchants; candidate discovery does not itself create a route. |
| 26 | `listMyStockoutReferrals` | Merchant route-history query | Actor-scoped route-chain history for participating origin/recipient/root merchant. |
| 27 | `listMyNotifications` | Account notification query | Current-account notification projection; account-scoped. |
| 28 | `markMyNotificationRead` | Account notification command | Current-account-owned notification state update; cannot mark another account's notification. |
| 29 | `settleMyFulfilledReferralReserve` | Held referral reserve settlement command | Authenticated merchant supplies allocation ID only; server derives financial facts and route evidence; atomic, idempotent reclassification/readback; reserve remains held and no payout/release occurs. |

## AI-support server-function inventory (9)

These exports are AI task orchestration, authorization, approval, result, and audit surfaces. They must not become alternate commerce writers. Any commerce data read must pass through the existing actor/resource checks and allow-listed read projections; any future action must use an explicitly registered command and approval contract.

1. `readAiCommerceResource` — AI read adapter over approved commerce read capabilities and projections.
2. `prepareAiSupplierWorkspace` — supplier profile-review preparation only; not supplier offer, inventory, order, or commercial-term authority.
3. `approveAiTask` — records authorized human approval evidence for an AI task/action.
4. `listMyAiTaskRuns` — actor-owned AI task-run query.
5. `listMyAiTaskStateEvents` — actor-owned task state-event query.
6. `getMyAiTaskResult` — actor-owned task result query/readback.
7. `listPendingAiTaskApprovals` — privileged pending-approval queue; authorization must remain server-side.
8. `getAiTaskAudit` — AI task audit read; preserve actor/resource scope and privileged audit boundary.
9. `listRecentAiTasks` — privileged recent-task operational read; not a public or merchant commerce projection.

## Non-domain example export

`src/lib/api/example.functions.ts::getGreeting` is an example POST server function that reads `SELECT 1` from the D1 binding when available and returns a greeting/environment indicator. It is excluded from the SWENETR core capability count and must not be used as a domain architecture precedent.

## Cross-cutting boundary rules

1. **Authentication is not authorization.** A valid session identifies the actor; each command/query must still enforce role, ownership, or explicit privileged binding.
2. **Role is not verified business status.** Registration permits selecting customer, merchant, or supplier role; this does not establish supplier approval, merchant legal verification, or a separate business-entity membership.
3. **Public discovery is not a command.** Catalog and stockout route-option reads do not reserve inventory, grant route entitlement, or prove fulfillment.
4. **AI is not a second domain owner.** AI adapters may read allow-listed projections and request registered commands; the commerce command remains the authority for state changes.
5. **Financial read is not financial movement.** Reporting FX, owner policy metadata, TAHAWY aggregation claims, and held referral-reserve reclassification must not be represented as payout, issuance, or live-currency settlement.
6. **Recovery is not compensation.** Idempotent replay and ambiguous-batch readback recover a command acknowledgement; they do not reverse a completed economic event.
7. **Physical table placement is not aggregate ownership.** For example, stock is physically stored on `products`, while Inventory & Availability owns its quantity lifecycle; canonical identity is shared while merchant listing remains merchant-owned.
8. **The server export inventory is not a route map.** UI route reachability, deployment bindings, production D1 migration state, and every call site require separate evidence.

## Completeness and confidence

- The export count above is reconciled against the declarations in `commerce.functions.ts` and the separate example file.
- The existing command/write ownership matrix and focused lifecycle audits provide deeper statement-level analysis for orders, catalog, stockout, financial ledgers, identity, owner reads, and account/session boundaries.
- This inventory does not claim a fresh full call-site search across every UI route or every internal helper.
- Static source inspection only. No local Bun tests were run. No runtime, schema, migration, or ledger behavior was changed. Production D1 applied migration state remains unverified.
- Before extraction into modules/services, preserve each command's current transaction, primary-readback, idempotency, actor-scope, migration-trigger, and ledger-conservation contracts.
