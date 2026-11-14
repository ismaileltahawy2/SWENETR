# SWENETR AI Domain Command Readiness and First Slice Decision — Pass 9
Date: 2026-11-14

## 1. Scope and evidence boundary

This pass compares the existing commerce server-function write surface with the AI capability/control-plane architecture to determine whether a safe first executable domain command can be selected without bypassing existing business invariants.

Snapshot: branch `docs/core-architecture-boundary-map-20261114`, HEAD before this pass `d88e0abe783a5d93a7ddc0d055c5802f476c9b6e`. Source inspection only. No runtime code, schema or agent capability changed; no tests/build were run.

## 2. Existing commerce write surface — risk and coupling

| Existing operation | Principal / authorization | Domain effects | AI command posture |
|---|---|---|---|
| `createProduct` | Authenticated merchant; first-primary session | Creates canonical identity candidate and active product with merchant-set price/currency snapshot and initial stock | Not a generic first command. Product and canonical identity are linked business data; require exact validation, atomicity/recovery review and merchant confirmation |
| `replenishMerchantProductStock` | Authenticated owning merchant; first-primary session | Appends immutable restock event; trigger changes stock and may advance restock epoch used by stockout entitlements | High coupling to inventory and route eligibility; not first slice |
| `deleteMerchantProduct` | Authenticated owning merchant; first-primary session | Pauses and soft-deletes listing | Public availability and existing order/route references affected; not first slice |
| `placeOrder` | Authenticated/guest customer flow; first-primary session; IP rate limit | Decrements stock, creates order and events, snapshots product/route identity, reserves inventory; idempotent replay contract | Critical commerce action; never delegate before complete order/stock/route atomicity proof |
| `updateOrderStatus` | Authenticated owning merchant; first-primary session | Accept, cancel with stock restoration, or fulfill with 2.5% allocation, component accruals, referral/Association rewards, reserve/surplus accounting and route fulfillment evidence | Critical multi-ledger command; not first slice and must remain domain-owned |
| `createStockoutReferral` | Authenticated merchant; first-primary session | Creates immutable route chain/hop, referral route, paired notifications and possible listing pause/hide; enforces canonical identity, 3 prior sales, max 3 attempts and idempotency | High-impact route/availability operation; not first slice |
| `reviewCanonicalProductIdentity` | Configured admin identity; first-primary session | Changes canonical identity verification state and appends paired audit event | Administrative trust/eligibility control; never general agent capability |
| `settleMyFulfilledReferralReserve` | Authenticated merchant with fulfilled order; first-primary session | Re-derives held referral reserve destination and writes settlement evidence; no payout | Financially sensitive; no agent command without separate financial governance |
| `updateOwnerProjectShareException` | Owner-only protected policy | Changes owner financial exception policy | Hard-deny to agents |
| `createOrderReportingConversion` | Authenticated transaction context | Persists reporting FX snapshot; not payment or settlement | Read/reporting domain only; do not present as currency movement |
| `recordMyTahawyAggregationChoice` | Authenticated account, own held beneficiary context | Records choice/claim evidence subject to exact source snapshot; not live currency issuance | Separate ledger and explicit human-owned choice; do not automate as currency conversion |
| `markMyNotificationRead` | Authenticated user; first-primary session; SQL constrains `user_id=actor.id` | Sets `read_at=COALESCE(read_at,datetime('now'))` on one owned notification | Lowest-impact existing write candidate, but not yet AI-ready |

This matrix is not a substitute for the detailed Pass 1–5 writer/trigger closure. It is a command-risk comparison, not an authorization to call these functions from an agent.

## 3. First-slice decision

**Do not begin with order, stock, product identity, referral, fulfillment, commission, reserve, TAHAWY, publication or owner-policy writes.** Those operations have multi-table invariants, database triggers, monetary consequences or eligibility effects that must stay inside their existing domain writers.

The only low-impact existing write worth evaluating as a first command pilot is `markMyNotificationRead`:
- It affects only the authenticated user's own notification row.
- Its SQL includes both notification ID and authenticated user ID.
- `COALESCE(read_at, datetime('now'))` makes repeated calls monotonic/idempotent at the row-state level.
- It does not change inventory, orders, product availability, money, commissions, entitlement or public content.

It is **not approved or ready to implement yet**:
- The current handler has no caller-supplied idempotency key or command-specific request ledger.
- No dedicated notification-read command tests were found in the inspected test inventory.
- The action is a one-way acknowledgement (there is no corresponding unread operation in the inspected server API); the user intent must therefore be explicit.
- A domain adapter must re-read the notification under first-primary and enforce owner identity at execution time, not trust a previously prepared manifest.
- The command registry and execution dispatcher remain empty/not wired.

Therefore the decision is: retain it as a *candidate for a future first vertical slice*, not as a new enabled capability. Do not expose it to agents until its exact command contract and tests are approved.

## 4. Required pilot contract if separately authorized

A future notification-read command would require:

1. Fixed command ID: `notifications.mark-own-read`; no model-supplied SQL, table, column or arbitrary action name.
2. Strict payload: one bounded `notificationId`; reject unknown keys and malformed values.
3. Capability: authenticated human principal only; resource type `user_notification`; same-tenant/owner scope; risk low; mode execute; disabled by default until the full gate passes.
4. Fresh server read: load notification by ID and authenticated user ID on first-primary; reject missing, already-deleted, or non-owned records. Do not accept user ID from payload.
5. Expected version/state: bind the action manifest to the current read-state (unread/read timestamp) and reject stale proposals; repeated execution may return an exact successful replay only for the same command/request identity.
6. Idempotency: unique command request key bound to actor, tenant, notification ID, command ID and payload digest; reconcile ambiguous D1 acknowledgement by exact readback, never blind retry.
7. Atomic domain write: invoke the existing notification domain writer (or extract a pure domain-owned adapter without bypassing it); update only the actor-owned notification; preserve first-read timestamp using COALESCE.
8. Evidence: immutable command attempt/result and audit event with before/after state, requester, approver (if required by policy), manifest digest, policy version, resource version and outcome.
9. Tests: owned row succeeds; other user's row fails without change; missing row fails; repeated same key replays; changed notification under same key rejects; stale version rejects; concurrent same-key calls converge; lost acknowledgement readback resolves; accessor/prototype payloads reject; no unrelated table changes.
10. UI: user must explicitly request the action; show the exact notification title/target before confirmation; success means only “marked as read,” never imply the underlying issue was resolved.

## 5. Command enablement order for the wider agent system

1. Finish read/prepare caller and DTO/privacy proof; keep current registered read/prepare capabilities.
2. If a narrow pilot is desired, complete the notification-read contract above as a standalone domain-owned vertical slice.
3. Only after the pilot passes exact-head tests and human review, evaluate low-risk merchant workflow drafts that do not mutate stock, price, order, payment or canonical identity.
4. Treat product listing publication and inventory changes as separate, higher-risk capabilities.
5. Treat order placement, fulfillment/cancellation, referral routing, financial settlement, TAHAWY, identity verification, owner policy, publication and deployment as separately governed high-impact domains; never bundle them into a broad agent permission.

## 6. Explicit non-goals

- No general-purpose AI SQL executor.
- No direct agent access to D1 or commerce server functions by arbitrary name.
- No automatic approval or self-approval.
- No agent ability to bypass existing merchant/customer/admin/owner identity checks.
- No combining commission settlement with payout.
- No TAHAWY/live-currency conversion.
- No production publication or deployment.
- No changes to current commission, referral, inventory, route or association policy.

## 7. Change and verification record

- Documentation/source inspection only.
- No command capability, dispatcher, server function, test, migration, business rule or deployment changed.
- No test/build/CI execution in this pass.
- The candidate is a planning recommendation only; implementation requires a separate approved vertical-slice gate.
