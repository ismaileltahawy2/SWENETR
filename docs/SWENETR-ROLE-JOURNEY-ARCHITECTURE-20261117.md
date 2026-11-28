

## 0. Current-policy override for dated role journeys — 2026-11-27

The dated audit in Section 11 and the earlier implementation checkpoints below are historical source observations, not current permission policy. Their statements that customer order history is read-only or that customer cancellation requires a future owner decision are superseded. Customer-initiated partial cancellation is automatically accepted without merchant approval for the authenticated customer's own order in `pending` or `accepted` state, only before fulfillment starts, and only when all inventory, commission-vault, idempotency and lifecycle guards pass. Merchant-initiated partial cancellation is immediate for that merchant's own order under its distinct guards. A partial cancellation must be strictly less than the remaining quantity; full cancellation remains a separate guarded capability and is not authorized by this partial-cancellation decision. Record each accepted change as an append-only delta; preserve original order/price/quantity/commission snapshots and atomically/idempotently update remaining quantity, stock, commission effect and audit evidence. Refund/payment movement is not implied. The source/UI/runtime implementation is not thereby certified; keep any unimplemented or untested command unavailable and report the acceptance gap accurately. New payer, destination, referral and TAHAWY behavior is governed exclusively by the canonical policy baseline.

> **DATED ROLE-JOURNEY ARCHITECTURE — CURRENT POLICY AMENDMENT (2026-11-27).** Current payer and destination rules are governed by [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). Older buyer-pays-full, 4:2:1 and V3 cross-transfer statements in this dated journey record are historical only. New journeys must show the shared payer split and independent V4 referral mechanisms.

## 11. Historical merchant-cancellation source audit and superseded customer gate — 2026-11-20

Source trace of `order-fulfillment.functions.ts` and `order-cancellation.functions.ts` establishes the current command boundary:

- The public status command derives the actor from `currentUser()` and requires the `merchant` role before dispatching cancellation.
- The atomic cancellation update is scoped by both order ID and authenticated merchant ID and accepts only `pending` or `accepted` predecessor states.
- Product stock restoration is conditionally tied to the preceding successful order-state update (`changes()=1`); the cancellation order event is likewise conditional. Batch failure returns an indeterminate/failure result rather than success.
- For a linked stockout route, the cancellation event is recorded only against the persisted order/journey linkage and only while no commission allocation exists; the route chain's cancellation guard must be satisfied in the same batch.
- Customer order history/detail remain read-only and expose no customer cancellation command.

**SUPERSEDED POLICY GATE — HISTORICAL ONLY:** this 2026-11-20 paragraph records the state before the owner approved customer partial cancellation on 2026-11-26. It does not govern new journeys. Apply the current rule in Section 0 and the 2026-11-27 role-journey amendment. The source/runtime acceptance status below remains historical evidence and must not be represented as proof of current implementation.

**Verification status:** source contract only. The new `tests/customer-order-cancellation-boundary.test.ts` is authored but not executed. Runtime SQLite semantics for `changes()`, batch atomicity, race/retry behavior, and Worker/D1 integration remain unverified. No Trade sync, migration, deployment, or financial action.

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
4. While the protected commission launch gate is OFF (default), show no commission preview or payer amount; preserve the merchant-listed price and ordinary order request. Only after explicit owner-authorized protected enablement may the UI disclose the buyer's exact 1.25% TAHAWY share separately from the listed price, with the seller bearing a separate exact 1.25% share.
5. Submit an explicit order request; server validates product ownership, current stock, price, idempotency and the protected launch state. When OFF, preserve commercial/currency snapshots but persist no commission/payer/rate/split/amount or TAHAWY snapshot fields; the order remains unfulfillable under the existing gate.
6. Receive an order reference and clear next state; no claim of payment/settlement unless a separately approved payment path exists.
7. If a stockout route is offered, preserve customer consent, route participant identities, next hop and bounded reroute evidence.
8. View only the customer's own order/account/notification data; handle cancellation, return, dispute and refund states when those workflows are implemented.

**Observed surface:** `/`, `/login`, `/account`.

**Order identity nuance:** `placeOrder` permits guest/public order submission. When a server-derived session belongs to a customer, the order may be linked to that customer; a session is not mandatory for checkout. The GitHub `/account` route currently handles account identity and display-currency preference only; it does not provide order history/detail. The primary Trade checkout also supports guest orders and has no `/account` route at all.


**Gaps to close:** authenticated customer order history/detail; a complete post-order status view; return/dispute/refund journey; customer consent and route explanation; traceable customer-owned referral/entitlement view if policy permits it. Commission disclosure is conditional on the protected default-closed launch gate. While OFF, the GitHub order modal must not preview the commission or payer shares; when explicitly ON, it may show the exact buyer 1.25% TAHAWY share and buyer payable total before the explicit unpaid-order request. Any current source showing the preview while OFF is a policy defect, not accepted behavior.

### 3.2 Merchant

**Target journey**
1. Register/sign in and establish a verified merchant identity and store.
2. Create one canonical product/listing with exact product/specification identity, merchant-listed price and initial stock.
3. Manage available/reserved stock and restock events.
4. Receive an order; inspect immutable commercial/currency snapshots. Commission/payer snapshots are present only when the protected commission launch gate was explicitly ON at order creation; a snapshotless pre-launch order cannot be fulfilled.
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
- The GitHub public order modal may compute and display the exact preview only when the protected commission launch gate is ON.
- While the gate is OFF/missing/invalid, the preview is hidden and no commission/payer/TAHAWY snapshot is persisted; ordinary order creation and commercial/currency snapshots remain available.
- When explicitly ON, it displays merchant subtotal, the buyer's exact 1.25% TAHAWY share of the 2.50% SWENETR commission, and buyer payable total.
- The submit action is explicitly labeled as an unpaid order request; the UI states that no online payment is collected.
- The server independently recomputes the amount from the persisted product price and quantity, verifies the commission basis, and rejects non-EGP order placement before stock reservation.

Important limitation:
- The current server source rejects all order placement for currencies other than EGP with a precision/commission activation message. This is stricter than merely omitting a fee preview: foreign-currency products may be listed/displayed, but cannot currently be ordered through this path.
- The user-approved long-term direction that commission is calculated/paid in the transaction currency is therefore not yet implemented for non-EGP currencies. Do not treat FX display support as foreign-currency checkout or commission support.
- Before enabling additional currencies, define each currency's minor-unit precision, rounding policy, maximum safe amount, snapshot schema, commission allocation conservation, display/settlement semantics and migration/replay behavior. Add currency-specific property and D1 tests before activation.

Status: commission preview/snapshot behavior is gated by Issue #79 and must remain OFF by default. PR #202 and PR #204 currently have exact-source gate conflicts tracked by Issue #207; do not treat their CI success as acceptance. Non-EGP order/commission support is BLOCKED / NOT IMPLEMENTED in the inspected path.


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


### 7.8 Owner-confirmed referral pools and eligibility — 2026-11-18

**Owner clarification received 2026-11-18; this resolves the prior 20%-versus-40% referral-pool ambiguity.** The commission remains allocated as 50% project, 20% horizontal referral, 20% vertical referral, and 10% Association. The two referral mechanisms are independent pools; the earlier interpretation of a single 20% total referral pool was incorrect.

**Horizontal referral — 20% of the commission**
- Applies to a transaction routed from one merchant to another, whether initiated by a merchant or by system rerouting to save the transaction.
- The horizontal pool is shared equally among eligible merchant referrers/participants in that transaction's referral route.
- A merchant or customer who is a party to the underlying transaction is not eligible to receive horizontal or vertical referral commission for that transaction.
- Horizontal referral is transaction-route attribution, not a customer referral-code mechanism. There are no horizontal customer referrals.

**Vertical referral — 20% of the commission**
- Split into two independent 10% pools, one associated with each transaction party's account/referral tree.
- For each party's 10% pool, eligible ancestors are weighted root-to-nearest-executor as 1:2:4:8: the root receives weight 1; the next ancestor weight 2; then 4; and the first level above the transaction executor receives weight 8.
- The customer or merchant who is a party to the transaction is excluded from receiving either vertical or horizontal referral commission for that transaction.
- The current rule is root-to-leaf 1:2:4:8:...; 1:2:4 is its three-ancestor prefix, not a conflicting alternative. The inverse 4:2:1 rule is historical only. New orders must snapshot the current immutable weighting version.

**Implementation boundaries still requiring design, not owner-policy reinterpretation**
1. Preserve all historical order/enrollment snapshots, settled rewards, ledger entries and replay behavior under their original versions; never rewrite them to 1:2:4:8.
2. Inventory every snapshot writer, allocation reader, replay verifier and settlement consumer before implementing the new version.
3. Specify deterministic behavior where a vertical tree has fewer than four eligible ancestors, where an ancestor is also a transaction party, or where one side has no eligible ancestor. Do not invent a fallback recipient or redirect an unallocated vertical pool to the horizontal pool (or vice versa) without an explicit policy.
4. Specify deterministic behavior where no eligible horizontal referrer remains after excluding transaction parties; do not silently redirect that pool.
5. Define integer minor-unit rounding and residual assignment for both equal horizontal shares and weighted vertical shares; prove exact conservation.
6. Add unit, replay, idempotency and isolated D1 integration tests for new-version enrollment and settlement, while retaining historical-version replay tests.

The previous Section 7.8 stop condition on the total referral denominator is **RESOLVED by owner clarification**. Financial implementation is still gated by the edge-case, versioning, rounding, source-parity and test requirements above. No financial code, migration, reserve or ledger was changed in this documentation update.

Status: OWNER POLICY CONFIRMED / SOURCE IMPLEMENTATION NOT YET VERIFIED / FINANCIAL WRITERS STILL BLOCKED.


### 7.9 Referral-policy implementation gap — source audit after owner confirmation — 2026-11-18

The owner policy is confirmed in Section 7.8. A follow-up source read of `registration-referral-weighting.ts`, `referral-channel-allocation.ts`, `referral-v3-settlement-plan.ts`, `referral-v3-enrollment-writer.ts`, `referral-v3-fulfilled-order-evidence.ts`, `referral-v3-order-evidence.ts`, migration `0165` and migration `0166` found the following gaps:

1. **Weighting depth/version:** the existing V1 allocator computes weight (2^{depthFromRoot}). For exactly four eligible ancestors this yields 1:2:4:8, but for three it yields 1:2:4 and for five it yields 1:2:4:8:16. V2 reverses the geometric direction. The owner wording specifies 1:2:4:8 but does not yet establish whether eligibility is capped at exactly four ancestors or the doubling pattern continues beyond four. Do not assume either behavior. V3 enrollment currently accepts only V1/V2 identifiers; it has no distinct policy identifier for the confirmed owner rule.
2. **Vertical party pools:** current V3 divides the vertical pool equally between merchant and customer ancestry when both are verified present; if only one is present it assigns the full vertical pool to that one; if both are absent it assigns the pool to Budget Surplus; if either is unverified it holds the full vertical pool. This broadly resembles the 10% + 10% rule when both exist, but the one-sided and cross-mechanism fallback behavior must be explicitly checked against the confirmed policy before activation.
3. **Cross-mechanism transfer:** current V3 transfers the entire vertical pool to horizontal when both vertical subpaths are authoritatively absent and horizontal is not absent; it also transfers horizontal to vertical when horizontal is absent and at least one vertical subpath is not absent. The owner's confirmation establishes separate 20% horizontal and 20% vertical pools but did not explicitly restate whether this cross-pool transfer remains authorized. Keep activation blocked until this disposition is confirmed; do not silently rely on the code's current V3 behavior.
4. **Transaction-party exclusion:** current V3 recipient validation rejects a subpath's own principal as a beneficiary, but the inspected validation does not cross-exclude both order parties from every vertical ancestry list and the horizontal merchant route. The owner requires neither the merchant nor customer transaction party to receive either referral type. A new authoritative filter and immutable evidence snapshot must exclude both party IDs from all eligible beneficiary sets while preserving valid ancestry depth semantics.
5. **Horizontal arithmetic:** current V3 equal-share code floors each merchant share and sends the residual minor units to Budget Surplus. The older compatibility splitter leaves the residual undistributed. The final policy must choose and test a single deterministic remainder treatment; no amount may disappear.
6. **Evidence/enrollment:** V3 order evidence currently has three paths (vertical merchant, vertical customer, horizontal merchant). Migration 0166 and the enrollment writer accept only the existing V1/V2 tree versions. No code change was made during this audit.

Required next steps: determine the four-level cap/extension rule and cross-pool absent-path disposition; inventory all snapshot writers and readers; design a new immutable weighting-policy version or formally prove the existing V1 version is semantically identical for all permitted chain depths; implement both-party exclusion in evidence and route eligibility; define minor-unit residual handling; add unit, populated-migration, replay, idempotency, and isolated D1 tests. No financial code, migration, ledger, reserve, or payout changed.

Status: SOURCE-OBSERVED / OWNER POLICY DOCUMENTED / IMPLEMENTATION BLOCKED ON REMAINING SEMANTIC GATES.


### Snapshot writer/reader inventory — 2026-11-18 follow-up

A targeted read of migration `0161_registration_tree_weighting_version_snapshots.sql`, `commerce.functions.ts`, the legacy settlement planner/evidence validator, and V3 enrollment/replay code establishes:

- New order placement in `commerce.functions.ts` explicitly writes `REGISTRATION_TREE_RULE_V2` (4:2:1), while migration 0161 defaults omitted version values to V1 (1:2:4 for a three-level chain). The V1 default is a historical compatibility default, not the currently selected new-order policy.
- Fulfillment copies the order's persisted tree rule into the commission allocation; replay checks order/allocation equality. The legacy settlement evidence validator requires the order, allocation and attribution versions to match, and the legacy settlement planner dispatches using the persisted version.
- The legacy compatibility settlement entry point and `referral-distribution.ts` deliberately pin V1. Explicit versioned planner/attribution entry points exist, but callers must provide the persisted version.
- V3 enrollment writer and migration 0166 accept only V1 and V2; V3 settlement reads the enrollment snapshot and passes it into the planner. The V3 planner independently accepts only V1/V2 and uses the same geometric allocator for merchant/customer vertical subpaths.
- Therefore the current new-order writer selects 4:2:1, directly conflicting with the owner's confirmed 1:2:4:8 direction. V1 happens to yield 1:2:4:8 at exactly four ancestors but is not equivalent for all chain lengths. Do not simply switch new orders to V1 or relabel old V2 records; first define the four-level/longer-chain semantics and create a distinct future policy version with a complete migration/writer/reader/replay path.

No application code, migration, order, allocation, reward, settlement, reserve or ledger was changed. No tests were run.


### 7.10 Owner decision — unbounded geometric ancestry weights — 2026-11-18

The owner has resolved the remaining chain-depth question: **weights continue doubling for every ancestor, with no business/policy maximum number of levels**. For root-to-nearest-executor order, weights are (1,2,4,8,16,32,64,…), i.e. weight at depth (d) is (2^d). The first ancestor above the executor has weight 8 when four ancestors exist; if the chain is deeper, each additional ancestor farther toward the root receives the next lower power of two. The transaction executor remains excluded. The same weighting rule applies independently to each party's 10% vertical pool.

This is a policy-level unbounded rule, not permission to truncate ancestry. Current source has operational caps of 64 in both `registration-referral-weighting.ts` and ancestry loaders; those caps are not the owner's policy and must be reconciled in implementation. The future implementation must support every finite valid ancestry chain within explicitly documented platform resource limits, detect cycles/corrupt edges, fail closed on incomplete ancestry rather than silently settle a truncated tree, and use exact BigInt arithmetic for powers, total weights, products and largest-remainder apportionment. Database traversal, response payload, execution-time and integer/storage constraints must be designed and tested; never silently clip a chain to a fixed business depth.

A distinct immutable rule version is still required because current V1/V2 identifiers have historical meanings. Preserve historical V1/V2 snapshots and settlements. Update order writer, migration checks, allocation, V3 enrollment, settlement planners, evidence/replay and tests together before activating the new rule. Other previously documented gates remain: both transaction-party IDs must be excluded from every referral beneficiary set; cross-pool absent-path transfer must be reconciled with the two independent 20% pools; and horizontal remainder treatment must be deterministic and conserved.

Status: OWNER POLICY CONFIRMED / IMPLEMENTATION NOT YET ACTIVE / NO CODE OR FINANCIAL DATA CHANGED.


### 7.11 Additional source guard finding — 2026-11-18

The V3 ancestry batch guard independently rejects any ancestry path with more than 64 edges (`edgeFactsRootToLeaf.length > 64`). This is a third explicit fixed-depth guard in the settlement path, in addition to the 64-step loaders and weighting primitive. It must be removed/replaced by a complete-chain strategy with bounded operational resource handling that fails closed rather than truncating. The V3 evidence validator binds each subpath to its own order principal, but the batch guard must also be proven to exclude both transaction-party IDs from all beneficiary sets, not merely prevent a principal from receiving rewards from its own subpath. No source changes or tests were made.


## 7.12 Existing vertical-referral path consolidation — 2026-11-18

The owner directed that all vertical distribution behavior be consolidated into the existing financial lifecycle rather than implemented as another route. V1's existing geometric weighting already matches 1,2,4,8,... from root to nearest executor; V2 remains preserved for historical order snapshots. The active order writer must not switch to V1 until merchant and customer ancestry paths are both loaded, evidenced, allocated, persisted, and replayed atomically.

Both legacy and V3 attribution planners now reject the buyer or executing merchant from any vertical or horizontal beneficiary set. The legacy API passes both principal IDs. The common operational ancestry budget is 1024 edges with complete-terminal-query proof and fail-closed behavior; it is not a policy depth limit. Focused tests are changed but unexecuted.

The current integration gap remains: legacy fulfillment/settlement carries one vertical ancestry path; V3 models two role-bound vertical subpaths but is not yet consolidated into the legacy writer and replay. Do not activate V3 or alter financial snapshots until this gap is closed.


## 8. Customer order-history vertical slice — 2026-11-20

The GitHub target branch now has a first implemented customer post-order account slice:

- `getMyOrders` is a read-only customer query. It derives the principal from the authenticated session, rejects missing/non-customer actors, and scopes every row by `orders.customer_user_id = actor.id`.
- The projection is bounded to the latest 50 rows and omits customer phone, delivery address and other contact fields. It returns order identity, current product title, quantity, order status, stored merchant total, and the immutable buyer-commission/payable snapshot fields where present.
- `/account` now renders order history and the recorded buyer commission/payable total alongside the account's display-only currency preference.
- Guest orders remain unlinked unless the server recorded a customer session at placement; the UI explicitly avoids claiming that earlier guest orders belong to the account.
- The customer account navigation no longer links to the internal `/agent-approvals` reviewer surface.

**Status:** CODED on the GitHub working branch only. Focused source-boundary test added; Bun execution, TypeScript, lint, browser/Worker integration and hosted D1 remain unverified. This is not Trade source parity and does not authorize a Trade sync, migration, deploy or public release.

**Next vertical-slice dependency:** add customer order detail and cancellation eligibility as read-only/guarded projections only after the order lifecycle and return/cancellation policy are reconciled; do not expose a customer cancellation command until its exact transition and inventory restoration contract is proven.


## 9. Supplier role registration gate — 2026-11-20

- Registration UI now presents Supplier as planned and disabled until the supplier/business onboarding, verification and workspace journey exists.
- Registration search validation no longer accepts `role=supplier`; the server registration validator also accepts only customer and merchant, so the browser control is not the security boundary.
- Existing supplier accounts are not deleted or rewritten. Their operational journey remains unimplemented and must not be inferred from the legacy role value.
- Added source-boundary regression assertions alongside the customer order-history boundary checks.

**Status:** CODED / SOURCE-READBACK REQUIRED; Bun, TypeScript, lint and browser validation remain unrun. No schema migration or existing account mutation.


## 10. Customer order-detail and lifecycle timeline slice — 2026-11-20

- Added `getMyOrderDetails`, accepting an order ID only as a lookup key while requiring exact ownership through `orders.customer_user_id = authenticated actor.id` in the same query.
- The detail projection is privacy-minimized: it excludes customer phone, delivery address, merchant identity and internal actor identifiers. A deleted/unavailable product does not erase access to the order because both history and detail projections left-join the product with a safe fallback title.
- The timeline exposes only `created`, `accepted`, `fulfilled` and `cancelled` lifecycle events, ordered deterministically and capped at 20. Internal commission allocation and guard events, event notes and actor IDs are not exposed.
- `/account` now expands order details on demand and displays the lifecycle timeline. It is read-only; no customer cancellation endpoint or button was introduced because the existing cancellation command is merchant-owned and customer cancellation policy is not yet evidenced.

**Status:** CODED on the GitHub working branch. Source-boundary regressions added; Bun, TypeScript, lint, browser/Worker integration and hosted D1 remain unverified. No Trade sync, production migration, deployment or financial action.




## 0C. Canonical role-journey policy reconciliation — 2026-11-27

This addendum overrides conflicting dated role-journey text below. The policy authority is [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md); the domain/UI/agent contracts are in [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127.md).

- **Customer checkout:** disclose merchant gross separately from the buyer's 1.25% share; seller bears a separate 1.25%. Indicative FX is display-only and never changes payable/accounting amounts.
- **Customer referral:** no horizontal referral commission for links or product suggestions. Customer's only referral attribution is the verified registration ancestry path attached to the buyer side, excluding the buyer principal.
- **Merchant route:** horizontal referral is limited to eligible prior merchants on the persisted transaction route; the final executing merchant is excluded. Enforce three-sale eligibility, per-product/restock entitlement limits and the maximum three reroutes.
- **Customer and merchant cancellation:** both roles may initiate partial cancellation, but permissions, eligible states, timing, validation and user-facing actions differ by role. A cancellation is a separate append-only delta, not an edit to the original order. Update remaining quantity, stock, commission effect and audit record atomically/idempotently. Refund/payment movement is not implied; it remains a separate capability and legal/payment gate. The older customer-read-only statement in the dated merchant-cancellation section is superseded as a policy gate; source implementation and UI acceptance must still be verified.
- **Merchant Association:** show eligibility only for exact canonical product/specification matches and at least three qualifying completed sales; stockout excludes eligibility.
- **Owner console:** show 50% project share separately from Association, horizontal, vertical and Budget Surplus; do not treat pending entitlement as cash or project surplus.
- **Status disclosure:** all roles distinguish estimated, pending/held, funded, settled, reversed and unavailable; no UI action bypasses server authorization.

This is a target-journey amendment, not a claim that every listed screen or command is implemented or accepted in the primary Trade source.


## 7.9 Protected commission launch-gate journey — 2026-11-28

- **Visitor/customer, gate OFF:** product discovery, listed price/currency display and ordinary order submission remain available. No commission preview, buyer/seller payer split, commission rate, commission total, TAHAWY amount or commission snapshot is shown or persisted. The order response must not imply that commission has been charged or reserved.
- **Visitor/customer, gate ON:** only the protected server setting can enable the preview. Show the exact buyer 1.25% TAHAWY share separately from the merchant-listed price and the exact buyer payable total. The seller's separate 1.25% responsibility must not be added to the buyer's amount.
- **Stale page:** the server compares the client-observed gate state with the protected setting for new submissions and rejects a mismatch; resolve an already-committed idempotent retry first so a lost response cannot duplicate the order.
- **Merchant:** snapshotless pre-launch orders retain their commercial/currency facts but have no commission/payer snapshots and cannot be fulfilled. Do not expose a fulfillment action that bypasses the existing server/database guard.
- **Owner/reviewer:** show gate state as OFF unless the protected configuration is explicitly and validly true. Viewing a preview, editing documentation or completing CI does not enable it.
- **Acceptance:** UI, server/API, migration insert guard, idempotency replay and fulfillment guard must agree. The current source conflict is tracked in Issue #207; a forward-only migration must replace the unconditional 0296 insert requirement without editing 0296 or weakening fulfillment protection.

This section translates Issue #79 and the canonical policy baseline into role journeys. It does not authorize gate enablement, collection, settlement, payout, production migration or deployment.
