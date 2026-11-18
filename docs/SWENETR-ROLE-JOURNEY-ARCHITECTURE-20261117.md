# SWENETR — Role-Based Journey and Route-to-Domain Map
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Baseline:** `SWENETR-ARCHITECTURE-BASELINE-20261117.md`  
**Status:** Source-traced journey inventory. A route or imported API function is not proof of a complete, production-enabled user journey.

## 1. Journey design rule

Each journey must be traceable through six layers:

1. User intent and authenticated role/principal.
2. Route/screen and permitted UI action.
3. Server query/command with server-derived identity and tenant scope.
4. Owning bounded context and persisted facts/snapshots.
5. Audit, idempotency, notification and reconciliation evidence.
6. Success, rejection, pending, cancellation, return/dispute and recovery UX.

The browser may request an operation but cannot determine authority, beneficiary, price, stock, commission, eligibility, ledger destination or terminal state.


## 1A. Critical source-scope distinction

The route inventory below describes the **GitHub working branch** `fix/commission-reserve-terminal-states`, not the owner-designated primary Higgsfield Trade deployment/source checkout.

The primary Trade checkout at `7ae6d363287fcc5c0c81b4484eb39532dc918ba7` has these application routes: `/`, `/app`, `/dashboard`, `/login`, `/about`, `/contact`, `/policies`, `/suggestions`, plus robots/sitemap and the root route. It does **not** have `/account`, `/developer`, `/agents` or `/agent-approvals` in the inspected checkout. Those four are GitHub-only route files at this comparison point.

Therefore:
- The customer account/order/preferences journey, owner control center and agent/reviewer journeys described below are current source surfaces in the GitHub development branch only.
- They are not evidenced as present in the primary Trade source or its deployed runtime.
- The GitHub routes and services must be treated as candidate target architecture until an explicit source-to-target adoption plan is approved and tested.
- The Trade public site remains governed by its own existing access and D1 gates; this route inventory does not authorize a Trade deploy or source sync.

## 2. Current route inventory

| Route | Current observed responsibility | API/domain contracts imported | Status |
|---|---|---|---|
| `/` | Public product discovery, merchant discovery, public stats, product selection/order flow and stockout route entry | `listProducts`, `listPublicMerchants`, `getPublicStats`, `listPublicStockoutRouteOptions`, `startStockoutRouteJourney`, `placeOrder` | Existing commerce surface; complete journey/acceptance still needs route-to-persisted-state tracing. |
| `/login` | Registration/login form and account-role selection | `registerAccount`, `loginAccount`, `getAccount` | Existing account entry. Must reconcile role selection with canonical multi-role and active-role policy. |
| `/account` | Authenticated account details, display-currency preference, logout | `getAccount`, `getMyDisplayCurrencyPreference`, `setMyDisplayCurrencyPreference`, `logoutAccount` | Existing account/preferences surface. Display currency is presentation-only; not wallet or checkout conversion. |
| `/dashboard` | Merchant dashboard, product create/delete, order status, notifications, stockout referral candidates/history | `createProduct`, `getMerchantDashboard`, `updateOrderStatus`; the API export `restockMerchantProduct` was not imported by the inspected dashboard route, `createStockoutReferral`, route readers, notification readers | Existing merchant operations surface; no complete Store OS/POS. Trace each mutation to authorization, stock/order state and audit. |
| `/developer` | Owner/developer Budget Surplus view and project-share exception control | `getOwnerBudgetSurplusLedger`, `updateOwnerProjectShareException` | Owner-only control surface; not a user wallet, payout screen or general finance console. |
| `/agents` | Agent/capability lifecycle, reviewer grants, runtime health, verifier credential/quarantine administration | Agent control-plane functions | Control-plane UI exists. It is not a public agent marketplace or proof that specialist agents/providers are active. |
| `/agent-approvals` | Human approval queue/detail, reviewer notifications, task reconciliation review | Human approval and task-review APIs | Human review surface exists; task review and effect approval are distinct contracts. Read-only task review must not be mistaken for automatic resolution or provider execution. |
| `/app` | Generic template route | No domain API imports | Redirect/template placeholder; not the finished unified Store OS. |
| `/about`, `/contact`, `/policies`, `/suggestions` | Public information/communication pages | Not a complete operational commerce journey | Existing content routes; legal/operational completeness must be separately reviewed. |
| Sitemap/robots | Search-engine metadata | No commerce write authority | Utility only. |

**Verification note:** this inventory is based on route imports and source inspection at the baseline branch. The exact call sites, conditions, auth redirects and component-level interaction states still need a second pass before a journey is marked accepted.

## 3. Role journey specifications

### 3.1 Visitor / customer

**Target journey**
1. Browse products and merchants using public-safe projections.
2. Select product and quantity; see the merchant-listed price and currency.
3. If a display-currency quote is available and explicitly selected, show it as indicative only; otherwise retain the original merchant price.
4. Disclose the buyer-borne 2.5% commission separately from the merchant-listed price according to the controlling order snapshot contract.
5. Submit an explicit order request; server validates product ownership, current stock, price, idempotency and commission snapshot.
6. Receive an order reference and clear next state; no claim of payment/settlement unless a separately approved payment path exists.
7. If a stockout route is offered, preserve customer consent, route participant identities, next hop and bounded reroute evidence.
8. View only the customer's own order/account/notification data; handle cancellation, return, dispute and refund states when those workflows are implemented.

**Observed surface:** `/`, `/login`, `/account`.

**Order identity nuance:** `placeOrder` permits guest/public order submission. When a server-derived session belongs to a customer, the order may be linked to that customer; a session is not mandatory for checkout. The GitHub `/account` route currently handles account identity and display-currency preference only; it does not provide order history/detail. The primary Trade checkout also supports guest orders and has no `/account` route at all.


**Gaps to close:** authenticated customer order history/detail; a complete post-order status view; return/dispute/refund journey; customer consent and route explanation; traceable customer-owned referral/entitlement view if policy permits it. Commission disclosure is already source-observed in the GitHub order modal for EGP: it previews merchant subtotal, 2.5% buyer-paid commission and buyer payable total before the explicit unpaid-order request. This remains subject to runtime/UI acceptance tests.

### 3.2 Merchant

**Target journey**
1. Register/sign in and establish a verified merchant identity and store.
2. Create one canonical product/listing with exact product/specification identity, merchant-listed price and initial stock.
3. Manage available/reserved stock and restock events.
4. Receive an order; inspect immutable order, price and commission snapshots.
5. Accept/reject only permitted transitions; fulfill and create one confirmed sale fact.
6. On stockout, inspect eligible next merchants and route the transaction with a persisted ordered journey and required notifications/consent.
7. Review transaction-referral participation and earned/held entitlement using exact order and route evidence.
8. Reconcile sales, stock, fees, returns and entitlements; do not represent held amounts as payable.

**Observed surface:** `/dashboard` and merchant operations on `/`.

**Gaps to close:** full merchant onboarding/verification, store profile/settings, inventory ledger and adjustment reasons, channel management, order detail and fulfillment evidence, return/dispute workflow, financial/entitlement statements, stockout route lifecycle UX, and role-specific help/notification preferences.

### 3.3 Supplier / business entity

**Target journey**
1. Create a business/supplier profile linked to an authenticated account.
2. Submit required business/identity documents and beneficial-owner/contact data.
3. Pass a documented verification/review process.
4. Publish supplier offers/availability under verified product identity.
5. Receive sourcing/fulfillment requests through explicit contracts and scoped permissions.
6. Track commitments, delivery evidence, disputes and settlement eligibility.

**Observed surface:** no dedicated supplier/business route or complete supplier onboarding API was identified in the current route/export inventory.

**Status:** PLANNED / NOT PROVEN. Do not expose supplier role as operational merely because the product vision includes suppliers.

### 3.4 Owner / developer

**Target journey**
1. Authenticate as the configured owner; owner status must be server-derived.
2. Inspect owner-only financial projections such as Budget Surplus and policy previews.
3. Review a policy change with impact, version, affected ledgers, migration plan and tests.
4. Confirm only the explicitly approved owner actions; previews are not execution.
5. Govern agent/capability lifecycle, grants, credential custody, reviewer delegation and runtime health.
6. Review audit evidence, unresolved incidents and reconciliation queues.
7. Authorize production changes only through a separate explicit release/activation gate.

**Observed surface:** `/developer`, `/agents`.

**Gaps to close:** one unified owner control-center information architecture; global architecture/roadmap view; policy conflict register; complete audit/reconciliation console; separate staging/prod environment indicators; release authorization workflow. No screen may imply money movement or policy activation from a configuration flag alone.

### 3.5 Authorized human reviewer

**Target journey**
1. Receive a tenant-scoped review notification.
2. Open only the exact task/effect review assigned through a live reviewer grant.
3. Inspect allowlisted evidence, snapshot hash/version, actor and action scope.
4. Make an independent decision where authorized; requester cannot approve their own action.
5. Revoke/expire authority and preserve immutable decision/audit evidence.
6. Escalate incomplete, stale or conflicting evidence without inventing a successful outcome.

**Observed surface:** `/agent-approvals`.

**Gaps to close:** explicit separation between task reconciliation review and effect approval, reviewer decision rationale, expired/revoked grant UX, conflict/escalation path, and end-to-end evidence that a review decision is consumed by the exact authorized execution path.

### 3.6 Automated agent / service principal

**Target journey**
1. Receive a scoped mission/task from an authenticated principal and approved capability.
2. Validate tenant, policy version, deadline, dependencies and input schema.
3. Read approved domain projections and prepare a typed proposal.
4. Request approval when required; never self-approve.
5. Invoke a domain-owned server-only command adapter with server-derived workload identity.
6. Persist effect evidence, perform independent verification/readback, reconcile ambiguous outcomes and escalate.
7. Close the task with evidence and costs; never claim success from model output alone.

**Observed surface:** agent control-plane APIs and `/agents` / `/agent-approvals`.

**Critical gap:** a shared agent runtime is not the same as complete domain-specific agents or safe commerce/finance adapters. Agent capabilities must map to explicit domain commands before any cross-domain effect is enabled.

## 4. Role and capability boundary matrix

| Capability | Visitor/customer | Merchant | Supplier/business | Owner | Reviewer | Agent/service |
|---|---|---|---|---|---|---|
| Public product discovery | Read public projection | Read public projection | Read public projection | Read | Read | Read only through scoped adapter |
| Create/update own listing | No | Own merchant scope | Future supplier scope only | Oversight, not ordinary impersonation | No | Prepare only; command requires merchant authority |
| Change stock | No | Own inventory | Future contracted scope | Audited emergency/oversight only if separately defined | No | No direct write; domain command with explicit delegated authority |
| Place order | Explicit user action | Explicit user action where permitted | No by default | No by default | No | Prepare only; customer must confirm |
| Fulfill order | No | Assigned/authorized merchant | Future contract | Oversight | No | Only through approved merchant-scoped command; never infer fulfillment |
| Create stockout route | Customer consent where required | Eligible merchant route | Future sourcing path | Oversight | No | Recommend/prepare; route command enforces merchant eligibility and consent |
| Read own entitlements | Own account | Own account | Own account when supported | Owner-only projections are distinct | Only assigned review evidence | Minimal scoped read; no unrestricted wallet/ledger |
| Change commission policy | No | No | No | Direct owner approval only | No | Prohibited |
| Release reserve / pay / settle | No | No | No | Separate explicit legal/financial gate | No | Prohibited unless a future separately approved executor contract exists |
| Approve agent effect | No | No unless explicitly delegated | No | Owner scope | Exact live reviewer grant | Cannot approve own effect |
| Read secret material | No | No | No | Controlled custody procedure | No | Workload receives only its own provisioned credential through secure runtime |

## 5. Journey completion gates

A journey is not ACCEPTED until:
- every screen action has a typed server query/command and owning context;
- authorization derives from server-side identity and exact tenant/resource scope;
- success and rejection paths are covered at the Worker/API boundary;
- persisted facts have immutable snapshots, idempotency and audit evidence as appropriate;
- duplicate request, timeout, response loss, concurrency and retry are tested;
- terminal, cancellation, reversal and compensation paths are explicit;
- UI status accurately distinguishes pending, held, eligible, committed, failed, blocked and unverified;
- legal disclosure and user consent are present where the action changes commercial or personal outcomes.

## 6. Next design tasks

1. Produce the screen-to-query/command inventory for the current routes.
2. Define canonical role/account/tenant and business verification state machines.
3. Specify the missing customer order-history/detail and return/dispute journeys.
4. Specify supplier/business onboarding as a planned bounded context without creating premature tables or routes.
5. Design the unified owner control-center information architecture.
6. Bind agent capabilities to domain-owned server commands and explicit autonomy tiers.
7. Convert each missing journey into an ordered roadmap item with evidence and approval gates.

**No route, role, integration, payment, payout, provider action, public release or production configuration was activated by this document.**


## 7. Follow-up route-to-journey discrepancy review — 2026-11-18

**Scope:** source inspection of `src/routes/login.tsx`, `src/routes/account.tsx`, `src/routes/dashboard.tsx`, `src/routes/index.tsx` and `src/lib/api/commerce.functions.ts` on the GitHub development branch. This is not Trade parity evidence.

### 7.1 Supplier registration is enabled before a supplier journey exists

Observed:
- `login.tsx` offers Customer, Merchant and Supplier as selectable registration roles.
- `registerAccount` accepts all three roles and persists the selected role in `users.role`.
- Successful supplier registration redirects to `/`; subsequent login also redirects supplier accounts to `/`.
- The inspected route inventory has no supplier workspace, supplier onboarding, business/document verification, supplier offer management, sourcing request or supplier fulfillment journey.
- The role journey specification already marks supplier/business as PLANNED / NOT PROVEN.

Risk/impact: the UI accepts a supplier role without explaining that supplier operations are not yet available. This creates a misleading account expectation; it is not evidence of unauthorized data access.

Required target behavior:
1. Until supplier onboarding and operational routes are accepted, label supplier registration as planned/not yet available or gate it explicitly; do not silently create an operational-looking supplier account.
2. If supplier registration is intentionally retained for early identity capture, provide a clear pending/unverified status and a non-operational landing page.
3. Do not grant merchant commands or merchant dashboard access to supplier accounts.
4. Define document requirements, verification authority, beneficial-owner handling, supplier lifecycle and sourcing contracts before enabling supplier operations.

### 7.2 Customer account links to an internal reviewer surface

Observed:
- `account.tsx` customer navigation includes a direct link to `/agent-approvals`.
- The agent approval/reviewer route is an internal reviewer surface with separate reviewer-grant authorization; it is not part of the customer account journey.

Risk/impact: this is a role-navigation/IA mismatch. The server-side reviewer authorization remains authoritative; the visible link alone does not grant review access.

Required target behavior: remove the reviewer link from customer navigation. Expose reviewer navigation only from an authenticated reviewer/owner workspace after the route's server-derived reviewer authorization has succeeded.

### 7.3 Restock command exists but merchant dashboard does not expose it

Observed:
- `commerce.functions.ts` exports `restockMerchantProduct`, which validates merchant ownership, quantity, idempotency and writes a restock event while updating stock/closing the stockout episode.
- `dashboard.tsx` imports neither `restockMerchantProduct` nor a restock action, and its inspected UI source has no restock operation.
- The merchant dashboard imports product create/delete, order status, stockout referrals, notification and route history functions.

Risk/impact: the domain command exists but the observed merchant UI does not expose the corresponding restock journey. A merchant may be unable to close a stockout episode through the current dashboard even though the server command exists.

Required target behavior: add an explicit restock flow only after its command contract is checked against the stockout route policy, with positive integer quantity, fresh idempotency key per intentional action, visible before/after stock, restock event and route episode outcome. Do not implement stock adjustment by reusing product creation or direct client-side stock edits.

### 7.4 Customer account remains preferences-only

Confirmed: `account.tsx` reads account identity and display-currency preference, saves that preference and logs out. It does not import an order-history/detail query, return/dispute/refund command or customer order-status reader. The earlier customer journey gap remains open.

### 7.5 Prioritized UI/role gap order

| Priority | Gap | Safe next action | Acceptance evidence |
|---|---|---|---|
| P1 | Customer sees internal reviewer navigation | Remove link from customer account; reviewer nav only in authorized internal surface | Route/UI test plus unauthorized reviewer transport test |
| P1 | Supplier registration has no operational journey | Explicitly gate or label as pending; retain no implied supplier functionality | Registration/redirect tests and supplier lifecycle specification |
| P1 | Restock command is not reachable from merchant dashboard | Design and wire explicit restock UX to existing command | Merchant ownership, idempotency, stock/route episode and audit tests |
| P1 | Customer order history/detail absent | Define customer-owned query and UI states | Ownership, privacy, pagination, order status and replay tests |
| P2 | Store OS/POS and channel management absent | Keep out of current capability claims; design after inventory/order contracts | Cross-channel stock/order consistency contract |

**No code change is made by this review.** The route files are GitHub development-target evidence only; do not port these changes to the primary Trade source before source parity and adoption approval.


### 7.6 Commission disclosure and currency activation boundary

Observed positive control:
- The GitHub public order modal computes a preview from the selected merchant-listed EGP price and quantity.
- Before submission, it displays merchant subtotal, SWENETR 2.5% commission paid by the buyer, and buyer payable total.
- The submit action is explicitly labeled as an unpaid order request; the UI states that no online payment is collected.
- The server independently recomputes the amount from the persisted product price and quantity, verifies the commission basis, and rejects non-EGP order placement before stock reservation.

Important limitation:
- The current server source rejects all order placement for currencies other than EGP with a precision/commission activation message. This is stricter than merely omitting a fee preview: foreign-currency products may be listed/displayed, but cannot currently be ordered through this path.
- The user-approved long-term direction that commission is calculated/paid in the transaction currency is therefore not yet implemented for non-EGP currencies. Do not treat FX display support as foreign-currency checkout or commission support.
- Before enabling additional currencies, define each currency's minor-unit precision, rounding policy, maximum safe amount, snapshot schema, commission allocation conservation, display/settlement semantics and migration/replay behavior. Add currency-specific property and D1 tests before activation.

Status: EGP buyer-fee disclosure is SOURCE-OBSERVED / NOT RUNTIME-ACCEPTED; non-EGP order/commission support is BLOCKED / NOT IMPLEMENTED in the inspected path.


### 7.7 Restock command test boundary

Further source trace:
- The `restockMerchantProduct` command conditionally updates the merchant-owned product stock and inserts the immutable `merchant_product_restock_events` row in one D1 batch. It validates a positive bounded integer quantity, owner identity and a UUID idempotency key; duplicate and concurrent exact retries are read back by the same key.
- Migration `0162_merchant_product_stockout_episodes_and_restock_events.sql` adds an AFTER INSERT trigger that closes the matching open merchant/product stockout episode only when a restock event is inserted. The episode update guard requires the linked event and only allows one open → closed transition.
- The inspected `tests/merchant-product-stockout-episodes-migration.test.ts` covers migration/schema and episode constraints; the inspected stockout storefront contract test covers route exposure and journey linking. Neither inspected test file invokes `restockMerchantProduct` or proves the command's full stock-update/event/idempotency/concurrency/episode-close behavior.

Required focused service-level acceptance tests:
1. Exact owner can add a positive quantity and receives the resulting stock and event ID.
2. Non-owner, non-merchant, paused/deleted product and invalid quantity fail without stock/event mutation.
3. Repeating the same key and same payload is read-only/idempotent; same key with different merchant/product/quantity rejects.
4. Two concurrent identical requests increment stock exactly once and return the same committed event.
5. Batch failure or zero-row conditional update does not report success and does not leave a stock/event partial write.
6. Restock event closes exactly the matching open episode through the migration trigger; no open episode remains open after successful canonical restock.
7. Products without verified canonical identity may receive stock only under the explicit non-episode path; no unrelated episode is closed.
8. A subsequent depletion opens the next episode number, not a reused prior episode.

Status: schema/trigger constraints are source-tested; the server command end-to-end contract is NOT TEST-VERIFIED in the inspected test inventory.


### 7.8 Critical commission/referral pool source-policy mismatch — 2026-11-18

**This is a policy reconciliation blocker. No financial code was changed.**

Source observations:
1. `src/lib/commerce/commission-allocation.ts` defines `FIXED_COMMISSION_RULE_VERSION = commission-split-v2-50-20-20-10` and assigns 50% project, 20% registration tree, 20% transaction referral, 10% Association.
2. `src/lib/commerce/referral-channel-allocation.ts` V3 mechanism functions accept separate vertical and horizontal source pools and transfer an absent mechanism's pool to the sole remaining mechanism. They conserve the sum of the two input pools; they do not determine or reduce the total referral pool.
3. The inspected fulfillment handler in `src/lib/api/commerce.functions.ts` calculates `baseAllocation` from the fixed 50/20/20/10 split. On V3 enrollment it records the original `baseAllocation.referralTreeShareMinor` and `baseAllocation.transactionReferralShareMinor` as the vertical/horizontal source pools. Thus V3 transfers can redistribute those pools but cannot convert a 40%-of-fee combined referral allocation into a 20%-of-fee combined referral allocation.
4. The replay verifier and settlement evidence continue to validate the fixed split rule version and the source pools against the original 20% + 20% components.
5. Existing tests explicitly assert conservation of the 50/20/20/10 split and the legacy two-channel 10% + 10%/full-sole-path behavior. These are valid for their declared historical rule versions but do not prove conformity with the later owner clarification.

Policy conflict requiring owner confirmation:
- Earlier persisted policy: 50% project / 20% registration tree / 20% transaction referral / 10% Association (40% total across the two referral components).
- Later owner clarification: 20% total referral pool, divided into 10% customer path and 10% merchant path, with no horizontal customer referrals and transaction routing performed by merchants. The customer path is not the same thing as the merchant registration tree unless the owner explicitly says so.
- Existing source and tests encode the earlier four-component split. The V3 "sole available mechanism" feature only reallocates its supplied inputs and does not resolve this total-pool discrepancy.

Required human decision before financial implementation:
A. Confirm whether the new 20% total referral pool replaces the old 20% + 20% tree/transaction components, leaving 50% project and 10% Association unchanged (which implies a 20% residual component must be explicitly defined or removed and the full fee must still sum to 100%); OR
B. Confirm that the old 50/20/20/10 four-component split remains authoritative and clarify how the later 10% customer + 10% merchant rule maps onto those existing components.

Do not guess a residual 20%, repurpose Association/project shares, edit commission writers, change migrations, reclassify reserves, or enable V3 settlement until this policy is resolved. Keep current financial records and rule-version snapshots immutable. The ambiguity is a stop condition for financial writers, not a reason to halt independent non-financial architecture review.

Status: SOURCE-OBSERVED / DOCUMENTED / OWNER DECISION REQUIRED. No test or settlement was executed.


### 7.9 Registration-tree weighting source/policy mismatch — 2026-11-18

**A second financial-policy gate; no writer or snapshot was changed.**

Source observations:
- `registration-referral-weighting.ts` preserves V1 as root-to-leaf weights 1:2:4 (child-double-parent) and defines V2 as 4:2:1 (parent-double-child).
- The same module comments and `tests/registration-referral-weighting.test.ts` describe V2 as the owner-approved current rule and V1 as historical.
- V3 enrollment migration `0166` accepts both persisted tree rule versions; settlement plans use the version stored on the order/enrollment snapshot.
- The current tests prove both algorithms and preserve their version identities; they do not establish that V1 is the currently approved policy.

Owner policy context already recorded in this project: the latest explicit correction requires 1:2:4 root-to-down weighting and rejects 4:2:1. Therefore the source's current V2 designation as owner-approved conflicts with the latest owner instruction. This is distinct from the total referral pool mismatch in Section 7.8.

Required handling:
1. Treat V1 (1:2:4) as the owner-policy target for future eligible registration-referral calculations, pending explicit confirmation that no later owner decision superseded it.
2. Do not rewrite historical order/enrollment snapshots, V1/V2 records, settled rewards or existing ledger entries.
3. Before changing any writer, inventory every creation/read/replay/settlement consumer of `referral_tree_rule_version`, confirm whether new orders currently snapshot V2, and design a new versioned migration/activation path that leaves old snapshots replayable.
4. Add source-level and D1 integration tests proving new orders receive the owner-approved rule, old V2 snapshots replay under their original rule, and V3 settlement conserves each historical pool.
5. This gate must be resolved together with Section 7.8 before changing the referral financial writers.

Status: SOURCE-OBSERVED / POLICY-CONFLICT DOCUMENTED / FINANCIAL WRITER CHANGE BLOCKED.
