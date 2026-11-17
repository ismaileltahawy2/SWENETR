# SWENETR Trade — Primary Source Capability Baseline
**Inspection date:** 2026-11-17  
**Source:** SWENETR Trade, Higgsfield website ID `75b56649-0425-45ef-b485-699f2f8b2ad3`  
**Exact source revision:** `7ae6d363287fcc5c0c81b4484eb39532dc918ba7` (`main`, 2026-11-15)  
**Purpose:** State what the owner-designated primary source actually contains before designing or adopting the broader GitHub branch architecture.

## 1. Evidence boundary

This is a read-only source-code and migration inventory. The checkout was clean. No Trade code, database, deployment, access setting, secret, or production resource was changed. This document does not recheck the live D1 migration ledger or prove the deployed site's current HTTP status.

Trade checkout facts:
- 654 tracked files total.
- 165 files under `app/src`, 5 tests, 5 migrations, 7 docs and 427 package/workspace files.
- 13 commerce server-function exports in `app/src/lib/api/commerce.functions.ts` (187 lines / 18,371 bytes).
- Routes: `/`, `/app`, `/dashboard`, `/login`, `/about`, `/contact`, `/policies`, `/suggestions`, plus root/robots/sitemap.
- Database objects in the five migration files: users, sessions, products, orders, order_events, rate_limits, public_messages and associated indexes/triggers. There are no Trade-source commission-allocation, reserve, referral-tree, stockout-route, Association, TAHAWY, notification, or agent-runtime tables in this inspected migration set.

## 2. Current route and API surface

| Route | Observed source responsibility | API functions | Current source status |
|---|---|---|---|
| `/` | Scroll-scrub landing page, public products/merchants/stats, guest order form | `listProducts`, `placeOrder`, `getPublicStats`, `listPublicMerchants` | Basic public storefront/order request source exists |
| `/login` | Register/login for customer, merchant or supplier role | `registerAccount`, `loginAccount`, `getAccount` | Basic email/password account entry exists |
| `/dashboard` | Merchant product create/delete, dashboard read, accept/fulfill/cancel orders, logout | `createProduct`, `deleteMerchantProduct`, `getMerchantDashboard`, `updateOrderStatus`, `logoutAccount` | Basic merchant operations source exists |
| `/app` | Generic Higgsfield CustomTemplate preview/surface | No commerce API | Not the unified Store OS |
| `/about`, `/contact`, `/policies`, `/suggestions` | Public informational/communication content | `submitPublicMessage` for contact/suggestion | Content routes exist; legal acceptance not established |
| Account/order history | No dedicated customer account route | None | Not present in inspected Trade route set |
| Owner/developer console | No dedicated route | None | Not present |
| Agent/reviewer console | No dedicated route | None | Not present |

## 3. Primary-source domain capability matrix

Status meanings:
- **PARTIAL / SOURCE PRESENT:** some code/schema exists, but the full domain lifecycle or acceptance is absent.
- **NOT PRESENT IN TRADE CHECKOUT:** no corresponding implementation was found in the inspected source/migrations; this does not prove absence from every external service or unpublished artifact.
- **UNVERIFIED:** requires a separate authorized runtime/platform check.

| Domain | Trade evidence | Status | Architecture implication |
|---|---|---|---|
| Identity/session | Email/password registration/login/logout; `swenetr_session` cookie; PBKDF2 hash; D1 session lookup; roles customer/merchant/supplier | PARTIAL / SOURCE PRESENT | Keep identity as a bounded context; add phone/alternate phone, multi-role and verified business profiles only through explicit design |
| Merchant/business | Merchant role and merchant-owned products; no full business entity/profile/document verification workflow | PARTIAL | Supplier/business onboarding is a separate missing context |
| Product/catalog | Public product listing, merchant create/delete, title/category/description/price/stock; no canonical identity moderation | PARTIAL | Canonical product identity and exact-spec matching are not in Trade |
| Inventory | Integer stock stored on product; order placement decrements stock in a D1 batch; cancellation restores stock in a batch | PARTIAL | No dedicated inventory ledger, adjustment reason, restock event or stockout episode |
| Order/fulfillment | Guest order creation; pending→accepted→fulfilled/cancelled transitions; order events; buyer name/phone/address stored | PARTIAL | No customer order history; no explicit order idempotency key in inspected API; no separate returns/disputes lifecycle |
| Commission | Order has `referral_code` and `commission_status` columns only | NOT PRESENT as financial allocation | No 2.5% immutable order snapshot, component allocation, beneficiary entitlement or commission reserve ledger in Trade migrations |
| Registration referral | Registration validator has no referral-code input; order accepts an optional referral-code string but no ancestry ledger or verification flow exists | NOT PRESENT as referral tree | No vertical referral ancestry/eligibility/settlement |
| Transaction referral / stockout routing | No stockout route API or route tables in Trade | NOT PRESENT | No merchant-to-merchant route chain, reroute cap, participant evidence or horizontal referral entitlement |
| Merchant Association | No Association membership, canonical product identity, reward or pool tables in Trade migrations | NOT PRESENT | Exact identity, 3-sale qualification and Association 10% allocation remain target architecture only |
| TAHAWY | No TAHAWY unit, source accrual, aggregation, hold or compensation tables/APIs | NOT PRESENT | Must not imply wallet or SWENETR unit support exists in Trade |
| Budget Surplus / owner finance | No owner-only finance ledger or owner policy API | NOT PRESENT | No owner financial console in Trade |
| FX display | No customer display-currency preference, CBE quote or display conversion API in Trade | NOT PRESENT | Keep as read-only future presentation context; no financial conversion |
| Notifications | No notification ledger or notification API; public_messages is a contact/suggestion inbox | NOT PRESENT as notification system | In-app notifications and external delivery remain future work |
| AI agent control plane | No registry, mission/task runtime, capability grants, approvals, dispatch/lease, effect or verifier tables/APIs | NOT PRESENT | Agent architecture exists only in the separate GitHub development line at this snapshot |
| POS / Store OS / channels | No POS, barcode/QR channel adapter or unified inventory/order channel implementation identified | NOT PRESENT | Store OS is a future bounded context, not the current Trade app |
| Payment / payout / shipping | No provider connector or payment/shipping/payout flow identified | NOT PRESENT | Do not collect/settle money or claim shipment integration |
| Legal/security governance | Basic session, password hashing, IP rate limits, role checks, integrity triggers, SSR error normalization and security-header middleware exist | PARTIAL / SOURCE PRESENT | Not a legal review, security certification, KYC or production assurance acceptance |
| Hosting / data | Cloudflare Worker + D1; manifest declares DB; R2/KV/Container optional in binding type but not proof of provisioned resources | PARTIAL / UNVERIFIED | Verify exact platform binding and runtime separately; no credentials or live database writes |

## 4. Important Trade source behavior

- `placeOrder` is a public/guest flow. It stores customer contact details but does not require a customer account or link a server-authenticated customer ID.
- The order command checks product status and stock, then batches stock decrement, order insert and order event. It verifies that the order exists after the batch. This is not the same as a durable idempotency-key contract.
- The merchant dashboard can create/delete products, read own products/orders and update order status. The Trade source does not expose the GitHub branch's `restockMerchantProduct` API.
- `registerAccount` accepts full name, email, password and role. It does not accept registration referral code in the inspected validator.
- The optional `referral_code` order field is only stored as an order field in the inspected source; it does not establish a verified referral path or an entitlement.
- The Trade source's `0002_commerce_core.sql` inserts three design/demo products. GitHub's `0002` omits those inserts and a later GitHub migration removes those exact IDs under reference guards.
- Trade `0005_integrity_guards.sql` adds reference/status triggers; it is not the GitHub `0005_merchant_association_pool.sql`.

## 5. Ordered primary-source architecture gaps

1. **A0 — Source lineage and migration map:** complete file/route/schema parity and decide the future source-adoption model without changing Trade.
2. **A1 — Identity and business boundaries:** define account, active role, merchant, supplier and legal business identity; do not infer supplier operations from a role enum.
3. **A2 — Product, inventory and order invariants:** canonical product identity, inventory ledger/restock/stockout episode, immutable order snapshots and idempotency.
4. **A3 — Finance and commission:** buyer-paid 2.5% fee, 50/20/20/10 allocation, referral and Association eligibility, reserves, TAHAWY and Budget Surplus as separate ledgers.
5. **A4 — AI control plane:** capability/grant/approval/mission/task/effect/verifier boundaries and domain-owned adapters.
6. **A5 — Role journeys:** customer account/order history, merchant Store OS, supplier/business onboarding, owner/reviewer/agent controls.
7. **A6 — Integrations and operations:** Worker/D1, providers, notifications, payments, shipping, backups and recovery.
8. **A7 — Legal/security/release:** jurisdictional review, privacy/consumer/agency/payment analysis, threat model, operational evidence and explicit owner release.

This order is architectural dependency order, not an instruction to add every feature to Trade immediately.

## 6. Release and verification status

- Source checkout and code inventory: **SOURCE-OBSERVED** at the exact commit above.
- Automated build/tests: **NOT RUN** in this inspection; no result is claimed.
- Trade live D1 migration ledger: **NOT RECHECKED** in this pass. The prior 2026-11-15 read-only observation is retained in the Master Plan as a dated snapshot.
- Live public HTTP access: last documented 2026-11-15 as HTTP 401; not re-probed in this pass.
- Network backup: not modified or read in this pass.
- Source sync, migration, production write, deploy, public access change, schedule, payment or financial action: **NOT PERFORMED / NOT AUTHORIZED**.

**Conclusion:** Trade is the primary product/source, but its inspected application is a basic commerce storefront. The advanced GitHub branch is a materially larger development line, not a mirror. The architecture must explicitly separate current Trade capabilities from target capabilities and require a reviewed, evidence-backed adoption plan before they are combined.
