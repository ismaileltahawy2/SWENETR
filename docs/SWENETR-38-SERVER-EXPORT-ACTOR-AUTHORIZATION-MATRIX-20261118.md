# SWENETR — 48 Server Export Actor & Authorization Matrix

**Review date:** 2026-11-21  
**Branch:** `docs/execution-control-index-20261120`  
**Source file:** `src/lib/api/commerce.functions.ts`  
**Source blob at review:** `07bf497d50ce585fd26f5fa4baf5b52198598e23`  
**Source line count:** 4,064  
**Export inventory:** 48 functions (39 core + 9 AI-support)  
**Related artifacts:** `SWENETR-IDENTITY-AUTHORIZATION-SOURCE-MATRIX-20261113.md`, `SWENETR-SERVER-FUNCTION-BOUNDARY-INVENTORY-20261114.md`, `SWENETR-SERVER-FUNCTION-DIRECT-CALLER-INVENTORY-20261114.md`, `SWENETR-TANSTACK-ROUTE-AND-SERVER-TRANSPORT-BOUNDARY-AUDIT-20261114.md`.

## 1. Purpose and evidence limit

This document expands the prior 38-export baseline to all 48 exported `createServerFn` declarations in the reviewed source blob. It records the observed principal class, access boundary and operation category. It is a static source inventory, not a penetration test, complete SQL predicate audit, runtime HTTP proof or authorization acceptance.

The line numbers below refer to the exact source blob above. They must be refreshed if the file changes. The current model is primarily session + coarse account role + handler-specific ownership/privileged binding. It is not the proposed multi-business membership, scoped staff, universal policy decision point or verified-entity model.

## 2. Complete export matrix

| # | Export (source line) | Method | Actor / access class observed | Protected resource / write boundary | Remaining closure item |
|---:|---|---|---|---|---|
| 1 | `registerAccount` (117) | POST | Public registration; role input constrained to customer/merchant/supplier | Creates account and initial session; optional referral ancestry is validated server-side | Business verification, membership lifecycle and abuse/rate-limit acceptance |
| 2 | `loginAccount` (156) | POST | Public credential authentication; rate-limited by IP and account/IP | Creates session after credential verification | MFA/step-up, device/session inventory and global revocation policy |
| 3 | `logoutAccount` (183) | POST | Current cookie/session holder | Deletes current token's session row | Explicitly not global device/session revocation; expiry and concurrent logout acceptance |
| 4 | `getAccount` (189) | GET | Current authenticated session via `currentUser` | Returns own account projection | DTO minimization, membership selection and stale-session behavior |
| 5 | `listProducts` (190) | GET | Public | Public catalog projection | Query-specific privacy, hidden/deleted listing and currency snapshot correctness |
| 6 | `listPublicStockoutRouteOptions` (194) | GET | Public | Read-only route discovery | Ensure output is discovery only; never grants route/stock authority |
| 7 | `createProduct` (199) | POST | Authenticated user with role `merchant` | Listing insert bound to authenticated `owner_id`; optional canonical identity + listing + initial stock are inserted in one first-primary D1 batch with a merchant-scoped immutable creation receipt | Physical stock remains on `products`; logical Inventory ownership and all stock writer/trigger boundaries remain under G-04 review |
| 8 | `updateMerchantProduct` (336) | POST | Authenticated merchant role on first-primary session | Owner-scoped update of non-deleted product; caller-keyed immutable mutation receipt; writable fields limited to title, description, category and EGP price | Delegated staff/business membership scope and browser/Worker end-to-end acceptance |
| 9 | `replenishMerchantProductStock` (413) | POST | Authenticated merchant | Owner-scoped product; idempotency key and durable restock event; trigger applies quantity | Verify all trigger/readback and concurrency conditions at exact Worker/D1 runtime |
| 10 | `deleteMerchantProduct` (507) | POST | Authenticated merchant | Soft-delete update includes product ID + authenticated owner ID | No full listing lifecycle/reactivation or delegated staff scope |
| 11 | `listPublicMerchants` (562) | GET | Public | Bounded merchant display projection | Privacy and aggregation regression coverage |
| 12 | `placeOrder` (565) | POST | Public checkout; optional current customer session is attached only when role is customer | Server derives seller/price/currency/precision/stock; idempotency key; guarded batch for stock/order/event/route evidence | Public checkout abuse, contact-data privacy, D1 concurrency and exact ambiguous-ack readback |
| 13 | `getMyCustomerOrders` (748) | GET | Authenticated customer role | Customer account-scoped order projection | Cross-customer isolation, page/limit and DTO minimization |
| 14 | `getMyCustomerOrderTimeline` (758) | GET | Authenticated customer role | Timeline is scoped to own order | Cross-customer IDOR and disclosure matrix for all event types |
| 15 | `readAiCommerceResource` (777) | POST | Authenticated human principal; required role, order ID, tenant/resource scope and `authorizeAiTask` preflight | Allow-listed read adapter; task/request idempotency and resource owner mapping | Prove all resource types and tenant/owner maps; no general application authorization engine |
| 16 | `prepareAiSupplierWorkspace` (1088) | POST | Authenticated supplier role; human principal must match current actor; `authorizeAiTask` | AI task preparation only; not supplier offer/inventory/order write | Supplier verification/tenant membership and no accidental commercial authority |
| 17 | `getMerchantDashboard` (1318) | GET | Authenticated merchant role | Merchant-scoped products/orders/dashboard projection | DTO minimization for customer contact/delivery fields and currency-safe aggregation |
| 18 | `updateOrderStatus` (1325) | POST | Authenticated merchant role | Order read/update constrained by order ID + `merchant_id`; server state machine; cancellation/fulfillment and downstream finance coordination | Full actor/transition matrix, terminal replay, D1 atomicity and downstream source-family recovery |
| 19 | `createOrderReportingConversion` (1808) | POST | Authenticated merchant role | Fulfilled order must belong to same merchant; reporting-only conversion | Confirm currency provenance and ensure no path can be represented as settlement |
| 20 | `reviewCanonicalProductIdentity` (1874) | POST | Privileged reviewer; configured `SWENETR_ADMIN_USER_ID` binding | Compare-and-set canonical identity review plus actor-attributed immutable event | Admin identity lifecycle, separation from owner authority and missing direct UI route |
| 21 | `submitPublicMessage` (1961) | POST | Public | Contact/suggestion insert with bounded validated input and abuse controls | IP/rate-limit behavior, spam resistance, retention/privacy and public-write isolation |
| 22 | `getPublicStats` (1972) | GET | Public | Aggregate counters only | Ensure counts and caching disclose no private/account-level data |
| 23 | `getOwnerBudgetSurplusLedger` (1982) | GET | Authenticated actor plus exact configured `SWENETR_OWNER_USER_ID` check | Owner-only Budget Surplus read projection | Full currency-definition provenance, least-privilege DTO and independent assurance |
| 24 | `updateOwnerProjectShareException` (2060) | POST | Authenticated exact configured owner | Versioned/idempotent owner policy metadata update and audit event; not a money movement | Dual-control/independent approval and policy effective-time contract |
| 25 | `getMyTahawyAggregationLedgerStatus` (2162) | GET | Authenticated account actor | Actor-scoped TAHAWY source/claim status | Exact owner/beneficiary relation and currency-release lineage; no direct UI route |
| 26 | `recordMyTahawyAggregationChoice` (2217) | POST | Authenticated account actor; source and paired Association evidence revalidated server-side | Idempotent claim/source consumption and paired Association checks; no issuance or live-currency settlement | Concurrent claims, exact readback, partial compensation and no direct UI route |
| 27 | `createStockoutReferral` (2412) | POST | Authenticated merchant role | Source merchant/product ownership, eligible receiving merchant/product, canonical identity, prior sales, stock, route sequence, cap and idempotency | Cross-merchant adversarial cases and exact restock epoch/reward lineage |
| 28 | `listStockoutReferralCandidates` (2744) | POST | Authenticated merchant role | Source product must belong to actor; candidate seller/product constrained by route eligibility | Candidate privacy and read/write race with route creation |
| 29 | `listMyStockoutReferrals` (2896) | GET | Authenticated merchant role | Route history limited to origin/recipient participation | Full route participant visibility and cross-merchant isolation |
| 30 | `listMyNotifications` (2943) | GET | Authenticated current account | Notifications filtered by actor identity | Tenant/membership future scope and notification privacy |
| 31 | `markMyNotificationRead` (2960) | POST | Authenticated current account | Notification update is actor-owned | Cross-account IDOR and replay semantics |
| 32 | `settleMyFulfilledReferralReserve` (2979) | POST | Authenticated merchant role | Actor supplies allocation ID; server derives route/allocation facts; held reserve reclassification only | No direct UI route; exact source-family readback and clarify "settle" naming is not payout |
| 33 | `approveAiTask` (2995) | POST | Authenticated configured admin principal; exact admin binding | Records approval evidence for bounded task/action digest | Approver/action separation, revocation and approval replay/expiry acceptance |
| 34 | `listMyAiTaskRuns` (3076) | GET | Authenticated task owner | Actor-scoped task-run list | Tenant and membership scope evolution |
| 35 | `listMyAiTaskStateEvents` (3112) | GET | Authenticated task owner | State events scoped to actor-owned task | Event disclosure classification and replay consistency |
| 36 | `getMyAiTaskResult` (3128) | GET | Authenticated task owner | Result retrieval tied to actor-owned task and task evidence | Result privacy, exact replay/readback and versioned policy release integration |
| 37 | `listPendingAiTaskApprovals` (3181) | GET | Authenticated configured admin principal | Privileged approval queue | Separation of duties and least-privilege queue projection |
| 38 | `getAiTaskAudit` (3239) | GET | Authenticated configured admin principal | Privileged AI task audit read | Audit actor/tenant scope, sensitive input minimization and independent review |
| 39 | `listRecentAiTasks` (3360) | GET | Authenticated configured admin principal | Privileged recent-task operational read | Scope/retention and safe operational projection |
| 40 | `getCanonicalProductIdentityLifecycle` (3415) | GET | Exact configured `SWENETR_ADMIN_USER_ID` principal on first-primary session | Bounded read-only identity lifecycle inventory (max 250) with product/order/review reference counts and lifecycle state | Owner/admin identity governance, route/UI access and independent review workflow remain separate |
| 41 | `getCanonicalIdentityReviewerRoster` (3456) | GET | Exact configured `SWENETR_ADMIN_USER_ID` principal on first-primary session | Latest append-only reviewer grant/revoke event per account; bounded to 100 | Dual-control, reviewer lifecycle and privileged roster DTO acceptance |
| 42 | `getCanonicalProductIdentityDuplicateCaseHistory` (3488) | GET | Owner-admin or currently authorized independent reviewer; first-primary session | Candidate-scoped bounded append-only adjudication/disposition history | Reviewer visibility, case retention and cross-reviewer disclosure acceptance |
| 43 | `submitCanonicalIdentityDuplicateCandidate` (3563) | POST | Exact configured `SWENETR_ADMIN_USER_ID` principal on first-primary session | Submits a normalized identity pair as a suspicion record; no product/order merge or mutation | Separate submitter/adjudicator controls; duplicate-pair retry semantics and admin UI |
| 44 | `setCanonicalIdentityReviewerAuthorization` (3618) | POST | Exact configured `SWENETR_ADMIN_USER_ID` principal; self-grant prohibited | Append-only, caller-keyed reviewer grant/revoke event with exact readback | Independent reviewer onboarding/revocation, dual control and reviewer scope |
| 45 | `adjudicateCanonicalProductIdentityDuplicate` (3676) | POST | Authenticated active independent reviewer; submitter cannot adjudicate own candidate | Append-only, caller-keyed adjudication; duplicate outcome does not itself merge or rewrite identities | Reviewer independence, adversarial race and financial hold/reopen behavior |
| 46 | `getCanonicalIdentityAssociationLedgerEvidence` (3741) | GET | Owner-admin or currently authorized independent reviewer; first-primary session | Candidate/identity membership validated; read-only allocation-grain evidence bounded to 500 rows; mixed currencies remain separated | Evidence truncation, currency/TAHAWY pairing and reconciliation acceptance |
| 47 | `getCanonicalProductIdentityDuplicateImpactQueue` (3875) | GET | Owner-admin or currently authorized independent reviewer; first-primary session | Bounded (100) identity-pair impact queue with listing/order/financial evidence and PII exclusions | DTO minimization, mixed-currency suppression and cross-reviewer authorization |
| 48 | `recordCanonicalIdentityDuplicateDisposition` (4000) | POST | Authenticated active independent reviewer; must differ from submitter and adjudicator | Append-only disposition tied to exact adjudication; separate migration referral requires confirmed duplicate outcome | Independent disposition, duplicate retry, and no implicit merge/migration authority |

## 3. Export categories

| Category | Count | Members |
|---|---:|---|
| Public reads | 4 | `listProducts`, `listPublicStockoutRouteOptions`, `listPublicMerchants`, `getPublicStats` |
| Public writes/auth entry | 3 | `registerAccount`, `loginAccount`, `submitPublicMessage` |
| Current-session account operations | 2 | `logoutAccount`, `getAccount` |
| Merchant operations | 11 | `createProduct`, `updateMerchantProduct`, `replenishMerchantProductStock`, `deleteMerchantProduct`, `getMerchantDashboard`, `updateOrderStatus`, `createOrderReportingConversion`, `createStockoutReferral`, `listStockoutReferralCandidates`, `listMyStockoutReferrals`, `settleMyFulfilledReferralReserve` |
| Customer operations | 3 | `placeOrder`, `getMyCustomerOrders`, `getMyCustomerOrderTimeline` (placement is public checkout with optional customer association) |
| Privileged reviewer/owner | 13 | `reviewCanonicalProductIdentity`, `getOwnerBudgetSurplusLedger`, `updateOwnerProjectShareException`, `approveAiTask`, `getCanonicalProductIdentityLifecycle`, `getCanonicalIdentityReviewerRoster`, `getCanonicalProductIdentityDuplicateCaseHistory`, `submitCanonicalIdentityDuplicateCandidate`, `setCanonicalIdentityReviewerAuthorization`, `adjudicateCanonicalProductIdentityDuplicate`, `getCanonicalIdentityAssociationLedgerEvidence`, `getCanonicalProductIdentityDuplicateImpactQueue`, `recordCanonicalIdentityDuplicateDisposition` (admin and independent-reviewer scopes are distinct) |
| Account TAHAWY | 2 | `getMyTahawyAggregationLedgerStatus`, `recordMyTahawyAggregationChoice` |
| Account notifications | 2 | `listMyNotifications`, `markMyNotificationRead` |
| AI actor/admin reads and preflight | 8 | `readAiCommerceResource`, `prepareAiSupplierWorkspace`, `listMyAiTaskRuns`, `listMyAiTaskStateEvents`, `getMyAiTaskResult`, `listPendingAiTaskApprovals`, `getAiTaskAudit`, `listRecentAiTasks` |
| AI approval write | 1 | `approveAiTask` is already counted in privileged reviewer/owner above; category totals overlap by authority, not additive |
| **Total exports** | **48** | 39 core + 9 AI-support |

## 4. Cross-cutting controls and unresolved issues

### Observed controls
- All 48 handlers use server-side validation or a typed no-input contract; this is input validation, not authorization.
- Authenticated handlers generally use `currentUser` over a `first-primary` D1 session.
- Merchant resources use merchant role and/or explicit owner/merchant predicates.
- Customer order reads use customer role and account-scoped predicates.
- Owner and admin are separate configured identity bindings: `SWENETR_OWNER_USER_ID` and `SWENETR_ADMIN_USER_ID`.
- AI task operations apply separate actor/tenant/resource/capability/approval checks; they do not confer commerce authority.
- Public reads are bounded projections; public writes are limited to registration/login/contact and checkout paths.

### Closure gaps
1. The table is based on direct handler inspection and the existing boundary inventory. It does not enumerate every SQL statement, trigger, nested helper, D1 binding choice or return DTO for all 48 exports.
2. No single typed principal model distinguishes human account, business membership, owner, reviewer/admin, service principal and agent principal across every handler.
3. The current role model cannot represent multiple businesses, staff delegation, location scopes, verification level, membership revocation or step-up.
4. The 2026-11-18 baseline directly exercised six RPC/HTTP functions, not the complete export set. Refresh the exact transport-test list against all 48 current declarations and inspect canonical build output before treating route reachability as accepted.
5. The checked-in generated route tree is known to omit four route source modules in the inspected snapshot; canonical route generation/build is required before treating those pages as reachable.
6. Several sensitive functions have no direct route caller in the bounded route scan: reporting conversion, canonical identity review, TAHAWY status/choice and held referral reserve reclassification.
7. No cross-tenant/cross-business/cross-customer adversarial acceptance suite has been run on the exact current head.
8. Test files listed in other inventories are authored source only unless an exact successful run is recorded. This review ran no tests.

## 5. Required next closure sequence

1. Convert the 48-row map into a line-level authorization evidence worksheet with exact SQL predicates, D1 session/consistency choice, helper calls, triggers and test anchors for each export. Do not introduce a universal authorization evaluator yet.
2. Resolve whether the configured admin principal is a reviewer-only identity, an admin role, or a membership-backed permission; preserve its distinction from owner.
3. Define the launch identity model: person, business, membership, role/capability, tenant/location scope, session and revocation.
4. Map each export to generated route/transport IDs after a canonical build; until then keep reachability status unresolved.
5. Select one low-risk read-only operation for any future authorization extraction only after its caller, DTO and exact behavior are fully mapped. No handler refactor is approved here.

## 6. Explicit non-authorization

This document authorizes no role/membership schema, permission evaluator, runtime handler refactor, financial action, D1 migration, production write, AI dispatch, branch merge, deployment or public release. Existing source behavior remains unchanged.


## 3. Current documentation-branch refresh — 2026-11-21

A later static refresh of `src/lib/api/commerce.functions.ts` on `docs/execution-control-index-20261120` now finds **48** exported `createServerFn` declarations. This supersedes the intermediate 46-export snapshot below and the historical 38-export baseline above. Current source blob: `07bf497d50ce585fd26f5fa4baf5b52198598e23` (255,045 characters; 4,064 lines). The historical 38-export inventory remains valid only for its recorded source blob `2d787526d320582e9b404977b825fc8c76ab94d2`.

Ten current exports were absent from the historical 38-export inventory:

| Export | Method | Observed principal / boundary | Read/write classification | Test-source evidence | UI/route evidence |
|---|---|---|---|---|---|
| `updateMerchantProduct` | POST | `first-primary` current session; merchant role; update predicate binds product ID + `owner_id`; mutation event binds merchant + idempotency key + request hash | Product listing write plus immutable mutation evidence; batch then exact primary readback | `tests/merchant-product-primary-write.test.ts`; product mutation/schema tests must be linked to exact invariants | Imported and called by `src/routes/dashboard.tsx` |
| `getCanonicalProductIdentityLifecycle` | GET | `first-primary`; exact configured `SWENETR_ADMIN_USER_ID` match | Bounded read-only lifecycle inventory, max 250 | `tests/canonical-product-identity-lifecycle-api.test.ts` | Dedicated consumer: `src/routes/admin.product-identity-review.tsx`; not linked from developer/dashboard navigation |
| `getCanonicalIdentityReviewerRoster` | GET | `first-primary`; exact configured `SWENETR_ADMIN_USER_ID` match | Latest append-only reviewer grant/revoke event per account, bounded to 100 | Reviewer authorization/schema tests | Dedicated consumer: `src/routes/admin.product-identity-review.tsx`; no dashboard/developer navigation link observed |
| `getCanonicalProductIdentityDuplicateCaseHistory` | GET | `first-primary`; owner-admin or currently authorized active reviewer | Candidate-scoped bounded append-only adjudication/disposition history | Reviewer authorization/adjudication/disposition tests | Dedicated consumer: `src/routes/admin.product-identity-review.tsx`; no dashboard/developer navigation link observed |
| `submitCanonicalIdentityDuplicateCandidate` | POST | Configured admin identity; both canonical identities must exist; self-pair rejected | Append-only suspicion evidence; canonical pair sorted; exact pair readback; no merge | `tests/canonical-identity-duplicate-candidate.test.ts` | Dedicated consumer: `src/routes/admin.product-identity-review.tsx`; no dashboard/developer navigation link observed |
| `setCanonicalIdentityReviewerAuthorization` | POST | Configured admin; cannot grant/revoke self; caller-supplied idempotency key | Append-only reviewer grant/revoke event; exact readback | `tests/canonical-identity-reviewer-authorization.test.ts` | Dedicated consumer: `src/routes/admin.product-identity-review.tsx`; no dashboard/developer navigation link observed |
| `adjudicateCanonicalProductIdentityDuplicate` | POST | Active reviewer view; reviewer must differ from candidate submitter | Append-only adjudication; idempotency key; exact readback | `tests/canonical-identity-reviewer-authorization.test.ts`; `tests/canonical-identity-duplicate-adjudication.test.ts` | Dedicated consumer: `src/routes/admin.product-identity-review.tsx`; no dashboard/developer navigation link observed |
| `getCanonicalIdentityAssociationLedgerEvidence` | GET | Owner admin or active reviewer; candidate membership must include selected canonical identity | Bounded read-only evidence, max 500; PII excluded; live-currency and TAHAWY units kept separate | Association evidence tests must be mapped to per-allocation conservation and truncation behavior | Dedicated consumer: `src/routes/admin.product-identity-review.tsx`; no dashboard/developer navigation link observed |
| `getCanonicalProductIdentityDuplicateImpactQueue` | GET | Owner admin or active reviewer | Bounded reviewer queue, max 100; combines listing, order, allocation and currency-scope impact evidence | `tests/canonical-identity-duplicate-impact-inventory.test.ts`; listing/financial impact guard tests | Dedicated consumer: `src/routes/admin.product-identity-review.tsx`; no dashboard/developer navigation link observed |
| `recordCanonicalIdentityDuplicateDisposition` | POST | Active reviewer; disposition actor must differ from both submitter and adjudicator; separate migration requires confirmed duplicate | Append-only disposition; one disposition per adjudication; exact primary readback | `tests/canonical-identity-duplicate-disposition.test.ts` | Dedicated consumer: `src/routes/admin.product-identity-review.tsx`; no dashboard/developer navigation link observed |

### Refresh findings and unresolved risks

1. The canonical-identity review endpoints expand the privileged surface beyond the prior 38-export matrix. All nine are imported/called by the dedicated file route `src/routes/admin.product-identity-review.tsx`, with a route-contract test in `tests/admin-product-identity-review-route.test.ts`. The source uses two distinct trust anchors: the configured owner/admin identity for lifecycle/roster/candidate intake/reviewer-authority administration, and an append-only active-reviewer grant for independent adjudication/evidence/impact/disposition. The separation is intentional and must be retained in any refactor.
2. The review sequence is submitter → independent adjudicator → separate disposition actor. Source checks and migration triggers are intended to enforce separation of duties; acceptance still requires adversarial tests for self-review, revoked reviewer, stale/latest adjudication, duplicate submissions, ambiguous acknowledgements and cross-case evidence access.
3. The dedicated reviewer route is wired to all nine endpoints and has a route-level source-contract test. It is not linked from the inspected `developer.tsx` or `dashboard.tsx` navigation, and no browser end-to-end/role-session acceptance is claimed. The checked-in `src/routeTree.gen.ts` does not list this route, but both `build` and `typecheck` run `tsr generate` before compilation; the exact implementation checkpoint passed the configured build. Direct route reachability in a deployed environment remains unverified.
4. `updateMerchantProduct` is merchant-owned and idempotent, but its current handler pins `EGP` and precision from server configuration. Verify that this is an explicit product policy and that updates cannot silently rewrite historical order snapshots; tests must cover immutable order snapshots and exact mutation replay.
5. The current export count is a static declaration count, not route reachability, generated route-tree proof, complete authorization proof, or runtime acceptance. The current API source differs from the historical architecture baseline; all 48 entries require current full matrix/SQL/DTO review before endpoint extraction or policy-engine design.

This refresh is static inspection only. It does not authorize role expansion, migration, reviewer grants, duplicate merging, listing reassignment, financial correction, UI exposure, deployment or publication.


### Route-consumer scan refinement — 2026-11-21

Expanded the route-source scan to include `src/routes/admin.product-identity-review.tsx`. This dedicated route imports and calls all nine canonical-identity reviewer endpoints and is covered by `tests/admin-product-identity-review-route.test.ts`. No link to this route was found in `developer.tsx` or `dashboard.tsx`. The checked-in `src/routeTree.gen.ts` does not yet contain the route, but `build` and `typecheck` run `tsr generate` before compilation; the exact code checkpoint passed the configured build. This is source/build evidence, not deployed route reachability or browser role-session acceptance. `updateMerchantProduct` remains imported by `src/routes/dashboard.tsx`.


## 4. Complete current declaration inventory — 48 exports — 2026-11-21

The following is the complete export-name/method inventory observed in current source blob `07bf497d50ce585fd26f5fa4baf5b52198598e23`. Actor labels are high-level classifications from handler inspection, not a substitute for row-level SQL/tenant/DTO review. The historical 38-row source-line matrix remains bound to its older source blob; current line numbers are in Section 5.

| # | Export | Method | Observed access class |
|---:|---|---|---|
| 1 | `registerAccount` | POST | Public registration; validated role selection |
| 2 | `loginAccount` | POST | Public credential authentication; rate-limited |
| 3 | `logoutAccount` | POST | Current cookie/session holder |
| 4 | `getAccount` | GET | Current authenticated account |
| 5 | `listProducts` | GET | Public catalog |
| 6 | `listPublicStockoutRouteOptions` | GET | Public route discovery |
| 7 | `createProduct` | POST | Authenticated merchant; own listing |
| 8 | `updateMerchantProduct` | POST | Authenticated merchant; own listing + mutation idempotency |
| 9 | `replenishMerchantProductStock` | POST | Authenticated merchant; own stock/listing |
| 10 | `deleteMerchantProduct` | POST | Authenticated merchant; own listing |
| 11 | `listPublicMerchants` | GET | Public merchant summary |
| 12 | `placeOrder` | POST | Public checkout; optional customer-session binding |
| 13 | `getMyCustomerOrders` | GET | Authenticated customer; own orders |
| 14 | `getMyCustomerOrderTimeline` | GET | Authenticated customer; own order timeline |
| 15 | `readAiCommerceResource` | POST | Authenticated human + AI task authorization preflight |
| 16 | `prepareAiSupplierWorkspace` | POST | Authenticated supplier + AI task preflight |
| 17 | `getMerchantDashboard` | GET | Authenticated merchant; merchant-scoped read model |
| 18 | `updateOrderStatus` | POST | Authenticated merchant; order ownership/state guard |
| 19 | `createOrderReportingConversion` | POST | Authenticated merchant; own fulfilled order; reporting-only FX |
| 20 | `reviewCanonicalProductIdentity` | POST | Configured privileged reviewer/admin |
| 21 | `submitPublicMessage` | POST | Public intake |
| 22 | `getPublicStats` | GET | Public aggregate read |
| 23 | `getOwnerBudgetSurplusLedger` | GET | Configured owner only |
| 24 | `updateOwnerProjectShareException` | POST | Configured owner only |
| 25 | `getMyTahawyAggregationLedgerStatus` | GET | Authenticated account-scoped read |
| 26 | `recordMyTahawyAggregationChoice` | POST | Authenticated merchant; source-beneficiary claim rules |
| 27 | `createStockoutReferral` | POST | Authenticated merchant; route eligibility/ownership |
| 28 | `listStockoutReferralCandidates` | POST | Authenticated merchant; candidate scope |
| 29 | `listMyStockoutReferrals` | GET | Authenticated merchant; participant-scoped history |
| 30 | `listMyNotifications` | GET | Authenticated account; own notifications |
| 31 | `markMyNotificationRead` | POST | Authenticated account; own notification |
| 32 | `settleMyFulfilledReferralReserve` | POST | Authenticated merchant; held reserve reclassification only |
| 33 | `approveAiTask` | POST | Configured privileged approver; approval evidence only |
| 34 | `listMyAiTaskRuns` | GET | Authenticated task owner |
| 35 | `listMyAiTaskStateEvents` | GET | Authenticated task owner |
| 36 | `getMyAiTaskResult` | GET | Authenticated task owner; result binding |
| 37 | `listPendingAiTaskApprovals` | GET | Configured privileged approver/admin |
| 38 | `getAiTaskAudit` | GET | Configured privileged audit actor |
| 39 | `listRecentAiTasks` | GET | Configured privileged operations actor |
| 40 | `getCanonicalProductIdentityLifecycle` | GET | Configured admin identity only |
| 41 | `getCanonicalIdentityReviewerRoster` | GET | Configured owner admin; latest immutable reviewer grant/revoke event per account |
| 42 | `getCanonicalProductIdentityDuplicateCaseHistory` | GET | Configured owner admin or active reviewer; case-scoped append-only history, latest 100 per ledger |
| 43 | `submitCanonicalIdentityDuplicateCandidate` | POST | Configured admin identity only |
| 44 | `setCanonicalIdentityReviewerAuthorization` | POST | Configured admin identity only |
| 45 | `adjudicateCanonicalProductIdentityDuplicate` | POST | Active independent reviewer |
| 46 | `getCanonicalIdentityAssociationLedgerEvidence` | GET | Configured owner admin or active reviewer; case-side scoped, bounded read |
| 47 | `getCanonicalProductIdentityDuplicateImpactQueue` | GET | Configured owner admin or active reviewer; bounded impact read |
| 48 | `recordCanonicalIdentityDuplicateDisposition` | POST | Active independent reviewer, distinct from submitter/adjudicator |

**Important scope limit:** this table is a declaration inventory and high-level actor classification. It does not prove route registration, complete ownership predicates, SQL helper/trigger closure, DTO privacy, exact D1 execution, or adversarial authorization acceptance. Generated route reachability and complete transitive authorization remain separate acceptance items.

## 5. Current source line index — 48 exports — 2026-11-21

Line numbers below were regenerated from current source blob `07bf497d50ce585fd26f5fa4baf5b52198598e23`. They supersede prior Section 5 line numbers only for this exact blob. Actor class is a concise manual classification; inspect the handler and delegated helpers for the actual predicate before changing it.

| # | Current line | Export | Method | Actor class |
|---:|---:|---|---|---|
| 1 | 117 | `registerAccount` | POST | Public registration; validated role selection |
| 2 | 156 | `loginAccount` | POST | Public credential authentication; rate-limited |
| 3 | 183 | `logoutAccount` | POST | Current cookie/session holder |
| 4 | 189 | `getAccount` | GET | Current authenticated account |
| 5 | 190 | `listProducts` | GET | Public catalog |
| 6 | 194 | `listPublicStockoutRouteOptions` | GET | Public route discovery |
| 7 | 199 | `createProduct` | POST | Authenticated merchant; own listing |
| 8 | 336 | `updateMerchantProduct` | POST | Authenticated merchant; own listing + mutation idempotency |
| 9 | 413 | `replenishMerchantProductStock` | POST | Authenticated merchant; own stock/listing |
| 10 | 507 | `deleteMerchantProduct` | POST | Authenticated merchant; own listing |
| 11 | 562 | `listPublicMerchants` | GET | Public merchant summary |
| 12 | 565 | `placeOrder` | POST | Public checkout; optional customer-session binding |
| 13 | 748 | `getMyCustomerOrders` | GET | Authenticated customer; own orders |
| 14 | 758 | `getMyCustomerOrderTimeline` | GET | Authenticated customer; own order timeline |
| 15 | 777 | `readAiCommerceResource` | POST | Authenticated human + AI task authorization preflight |
| 16 | 1088 | `prepareAiSupplierWorkspace` | POST | Authenticated supplier + AI task preflight |
| 17 | 1318 | `getMerchantDashboard` | GET | Authenticated merchant; merchant-scoped read model |
| 18 | 1325 | `updateOrderStatus` | POST | Authenticated merchant; order ownership/state guard |
| 19 | 1808 | `createOrderReportingConversion` | POST | Authenticated merchant; own fulfilled order; reporting-only FX |
| 20 | 1874 | `reviewCanonicalProductIdentity` | POST | Configured privileged reviewer/admin |
| 21 | 1961 | `submitPublicMessage` | POST | Public intake |
| 22 | 1972 | `getPublicStats` | GET | Public aggregate read |
| 23 | 1982 | `getOwnerBudgetSurplusLedger` | GET | Configured owner only |
| 24 | 2060 | `updateOwnerProjectShareException` | POST | Configured owner only |
| 25 | 2162 | `getMyTahawyAggregationLedgerStatus` | GET | Authenticated account-scoped read |
| 26 | 2217 | `recordMyTahawyAggregationChoice` | POST | Authenticated merchant; source-beneficiary claim rules |
| 27 | 2412 | `createStockoutReferral` | POST | Authenticated merchant; route eligibility/ownership |
| 28 | 2744 | `listStockoutReferralCandidates` | POST | Authenticated merchant; candidate scope |
| 29 | 2896 | `listMyStockoutReferrals` | GET | Authenticated merchant; participant-scoped history |
| 30 | 2943 | `listMyNotifications` | GET | Authenticated account; own notifications |
| 31 | 2960 | `markMyNotificationRead` | POST | Authenticated account; own notification |
| 32 | 2979 | `settleMyFulfilledReferralReserve` | POST | Authenticated merchant; held reserve reclassification only |
| 33 | 2995 | `approveAiTask` | POST | Configured privileged approver; approval evidence only |
| 34 | 3076 | `listMyAiTaskRuns` | GET | Authenticated task owner |
| 35 | 3112 | `listMyAiTaskStateEvents` | GET | Authenticated task owner |
| 36 | 3128 | `getMyAiTaskResult` | GET | Authenticated task owner; result binding |
| 37 | 3181 | `listPendingAiTaskApprovals` | GET | Configured privileged approver/admin |
| 38 | 3239 | `getAiTaskAudit` | GET | Configured privileged audit actor |
| 39 | 3360 | `listRecentAiTasks` | GET | Configured privileged operations actor |
| 40 | 3415 | `getCanonicalProductIdentityLifecycle` | GET | Configured admin identity only |
| 41 | 3456 | `getCanonicalIdentityReviewerRoster` | GET | Configured owner admin; latest immutable reviewer grant/revoke event per account |
| 42 | 3488 | `getCanonicalProductIdentityDuplicateCaseHistory` | GET | Configured owner admin or active reviewer; case-scoped append-only history, latest 100 per ledger |
| 43 | 3563 | `submitCanonicalIdentityDuplicateCandidate` | POST | Configured admin identity only |
| 44 | 3618 | `setCanonicalIdentityReviewerAuthorization` | POST | Configured admin identity only |
| 45 | 3676 | `adjudicateCanonicalProductIdentityDuplicate` | POST | Active independent reviewer |
| 46 | 3741 | `getCanonicalIdentityAssociationLedgerEvidence` | GET | Configured owner admin or active reviewer; case-side scoped, bounded read |
| 47 | 3875 | `getCanonicalProductIdentityDuplicateImpactQueue` | GET | Configured owner admin or active reviewer; bounded impact read |
| 48 | 4000 | `recordCanonicalIdentityDuplicateDisposition` | POST | Active independent reviewer, distinct from submitter/adjudicator |

The current `commerce.functions.ts` export inventory is limited to these 48 declarations. The line index is a navigation aid, not proof of generated route registration or complete transitive authorization. `build` and `typecheck` regenerate TanStack's route tree; route reachability must be checked from generated build output, not inferred from server exports.

