# SWENETR — Core Gap-to-Evidence Matrix

**Document ID:** SWN-ARCH-CORE-014  
**Version:** 0.1.0  
**Date:** 2026-11-21  
**Status:** Consolidated static evidence index; owner review and source refresh required before contract freeze  
**Working documentation branch:** `docs/execution-control-index-20261120` (PR #77)  
**Controlling inventory:** `SWENETR-ARCHITECTURE-COMPREHENSIVE-INVENTORY-AND-PRIORITY-RESET-20261118.md`  
**Purpose:** Link each P0 architecture gap to existing source evidence, owning contract, test evidence, user-journey/read-model surface and the missing acceptance proof. This consolidates pointers; it does not claim that the underlying artifacts are complete, current at this branch HEAD, executed, or accepted.

## 1. Evidence semantics

- **SOURCE-INSPECTED:** source was statically inspected at the exact baseline named by its artifact.
- **DESIGNED / PROPOSED:** a contract or target model exists but is not frozen.
- **TEST-SOURCE:** a test file exists; execution is not implied.
- **CI-VERIFIED:** only an exact SHA with a reported successful CI check qualifies; it does not imply production/runtime acceptance.
- **PARTIAL / OPEN:** the evidence is incomplete, stale, or does not prove the full invariant.
- **NOT AUTHORIZED:** no implementation, migration, activation, money movement, deployment or publication is authorized by this matrix.

All source maps referenced below were inspected on historical architecture refs and must be refreshed before a source-changing implementation is based on them. No artifact name or test file is treated as proof of runtime behavior.

## 2. P0 gap-to-evidence matrix

| Gap | Authoritative domain / fact owner | Existing source evidence | Contract / architecture evidence | Existing test evidence (source only unless exact CI is cited) | Journey / read-model surface | Remaining closure proof |
|---|---|---|---|---|---|---|
| G-01 Canonical architecture pointers and decision status | Architecture Governance / Execution Register | `docs/ARCHITECTURE-EXECUTION-ORDER.md`; `docs/SWENETR-MASTER-PLAN.md`; `docs/EXECUTION-REGISTER.md`; `docs/ERROR-TRIAGE.md` | `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md`; this inventory; this matrix | Not a runtime test | No product UI; internal project governance | Reconcile branch/HEAD/PR/CI pointers across all canonical docs; identify approved/proposed/superseded/blocked decisions; ensure one active queue and no stale “current” pointer. |
| G-02 Bounded contexts, aggregate ownership and canonical vocabulary | Each domain owns its facts; Order is transaction anchor | `src/lib/api/commerce.functions.ts`; `src/lib/commerce/*`; migrations; routes, as inventoried by CORE-012/013 | `SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md`; `SWENETR-CORE-AGGREGATE-CATALOG-20261113.md`; `SWENETR-CORE-ENTITY-AGGREGATE-CATALOG-20261113.md`; `SWENETR-CORE-BOUNDARY-RECONCILIATION-20261114.md` | `tests/core-architecture-contracts.test.ts` (structural only; not a complete aggregate proof) | Customer discovery/orders; merchant dashboard; supplier landing; owner/developer view | Owner review of person/account/business/membership, product/offer, inventory position, order, route, attribution and ledger identities; freeze exactly one writer per fact and cross-context coordination boundaries. The provisional 16-record registry contains a ten-context strongly connected component and a Governance & Trust ↔ Independent Assurance cycle; its untyped dependency edges are interaction evidence, not a valid execution DAG. Classify edge semantics before using the registry for topological planning. |
| G-03 Identity, principal and endpoint authorization | Identity & Access; privileged owner/reviewer bindings remain separate | `registerAccount`, `loginAccount`, `logoutAccount`, `getAccount`, protected handlers in `src/lib/api/commerce.functions.ts`; `src/lib/auth/*`; `src/lib/ai/task-authorization.ts` | `SWENETR-IDENTITY-AUTHORIZATION-SOURCE-MATRIX-20261113.md`; `SWENETR-38-SERVER-EXPORT-ACTOR-AUTHORIZATION-MATRIX-20261118.md`; CORE baseline | `tests/commerce-security.test.ts`; `tests/merchant-product-primary-write.test.ts`; `tests/owner-policy-settings.test.ts`; AI authorization tests | Login/account; merchant dashboard; customer orders; supplier landing; owner/developer; AI-support views | Refresh all 48 exports against the current source; the updated actor matrix and 10-export direct-SQL addendum now cover the full declaration count. Preserve the distinction between configured owner/admin and active independent reviewers across the nine canonical-identity review endpoints; enumerate principal, session source, role, tenant/resource predicate, data sensitivity, audit, idempotency and tests; define multi-business membership and staff delegation without expanding roles prematurely. |
| G-04 Canonical product identity, merchant offer and inventory lifecycle | Product & Catalog owns canonical identity/listing; Inventory & Availability owns stock/restock facts | `createProduct`, `replenishMerchantProductStock`, `deleteMerchantProduct`; `product_inventory_restock_events`; migration 0172 trigger; stock/identity helpers | CORE-012 boundary map; CORE-013 command write ownership matrix; product/inventory sections of comprehensive inventory | Existing product identity, inventory restock, stockout and product-write tests; product-creation replay now uses immutable owner + payload-fingerprint + canonical-identity evidence and has DB-enforced receipt pairing/immutability, with pure, API-contract and migration-chain regression coverage (exact-head CircleCI success recorded in the execution register) | Public catalog; merchant product/inventory dashboard; stockout candidate view | Complete all stock writers/readers, trigger and migration linkage, restock-epoch semantics, reservation/consumption/release, exact canonical-spec eligibility, initial product/listing/stock transaction behavior and readback/concurrency proof. Product-creation retries must compare the immutable original request receipt, not mutable current listing or stock fields; preserve the receipt across later edits, restocks, sales and soft deletion. |
| G-05 Order, route, fulfillment, cancellation and recovery lifecycle | Order Management coordinates; Inventory, Route, Attribution and Ledger retain fact ownership | `placeOrder`, `updateOrderStatus`, `createStockoutReferral`; order/route snapshot and event tables | CORE-012 sections 5–6; CORE-013 command traces for five priority commands; `0010_order_state_machine.sql`; route lifecycle artifacts; direct-SQL writer map §7.8 | Existing order idempotency, state machine, stockout route, cancellation, fulfillment and reserve tests; direct-route intent now has both SQLite regression and actual Worker RPC rejection for source/receiver epoch mismatches; exact statement-to-test links remain partial | Storefront checkout; customer order history/timeline; merchant order dashboard; stockout referral journey | One source-backed transition matrix for each actor and state; one-active-route invariant; consent, 3-hop reroute, restock epoch, cancellation/return/refund/dispute, terminal replay, transaction boundary, idempotency, ambiguous-ack readback and compensation. |
| G-06 Currency definition provenance and amount lineage | Currency & Pricing owns definitions/quotes; each source family owns immutable amount ancestry | Currency helpers, order snapshots, FX conversion writer `persistCurrencyConversion`, dashboard and owner monetary queries | Currency precision migration contract; monetary read-model contract; financial read-model/DTO closure; comprehensive inventory; direct-SQL writer map §7.4 | FX reporting writer source trace is closed; writer/SQLite tests cover ownership scope, immutable retry, integer bounds and settlement denial. Full source-to-descendant acceptance matrix remains open. | Catalog price display; customer order; merchant dashboard; owner financial view; reports/exports | Close official source-byte integrity/reuse-rights gate and immutable currency-definition release lineage; propagate `(currency, minor_digits, currency_definition_release_id)` through every amount descendant and read model; authenticate FX provider evidence before trusted valuation. FX remains reporting/display only, not commission settlement. |
| G-07 Commission, attribution, reserve, Association, TAHAWY and reversals | Attribution & Commission owns eligibility/allocation; Financial Ledger owns postings/liabilities; Association and TAHAWY remain distinct books | `updateOrderStatus`; commission allocation/accrual/reserve tables; `settleHeldReferralReserve`; TAHAWY and surplus writers | Business Model / commission policy; CORE-013 fulfillment/reserve trace; financial read-model/DTO closure; direct-SQL writer map §7.10 | Existing commission conservation, referral ancestry, held-reserve settlement, Association and TAHAWY tests; owner/TAHAWY read DTO source contract test; actual Worker RPC for TAHAWY status and Association reviewer grant/revoke; migration-tail regression asserts all three 0227 reversal guards; owner-approved vertical referral model 3 is implemented in the pure planner/writer and exact implementation checkpoint passed CircleCI; full source-family reversal and writer integration coverage remains open | Merchant order/earnings views; owner Budget Surplus; TAHAWY account/aggregation status | Complete per-source-family allocation and reserve conservation, eligibility, duplicate/replay, held→reward/surplus reclassification, reversal/compensation, and launch-time 2.5% writer/read-model consistency. For vertical registration referral, preserve the owner-approved two-stage rule: equal split across distinct verified route-source merchants, then each share only within that merchant's own ancestry; this cohort is independent of the horizontal three-entitlement cap, terminal executor is excluded unless an earlier source, and no-route sales use the fulfilled seller. Owner Budget Surplus and TAHAWY read DTOs are source-traced; Worker RPC now verifies TAHAWY status and Association reviewer/admin evidence access, including grant/revoke. Migration 0227 guard installation is regression-tested. No production partial-reversal writer exists; preserve source-family blockers and complete source-to-destination/authorization/provenance mapping before any implementation. Owner confirms no prior sales: no historical population scan, retroactive adjustment packet, buyer receivable, project liability, or financial correction workflow is applicable or authorized. Preserve all existing ledger/state-machine architecture; change only rate-dependent values and arithmetic. No payout or settlement activation. |
| G-08 Migration order and schema ownership | Each bounded context owns its tables; application coordinators preserve cross-context atomicity | `migrations/*.sql`, triggers, indexes, foreign keys and migration runner | CORE-012 migration-linkage gap; CORE-013 command-specific migration references | Local D1 smoke and migration tests exist; exact full-chain replay remains unverified in this matrix | Not directly user-visible; impacts every journey | Build semantic table→context→writer→trigger/FK/index→migration-order inventory; prove clean isolated replay and exact applied migration inventory on the supported Worker/D1 environment. |
| G-09 Cross-context command/query/event and audit semantics | Domain command owner; audit evidence append-only; outbox only for concrete delivery needs | Order events, route evidence, notifications, AI task state/audit ledgers, AI approval/consumption records | CORE baseline; CORE-012 event-boundary analysis; CORE-013 command write map; direct-SQL writer map §7.5 | Existing event/state/notification tests; AI approval tests cover exact manifest binding and atomic one-time consumption. Worker RPC regressions now cover direct stockout epoch rejection, TAHAWY status and Association evidence authorization; exact-head CircleCI pass recorded for code SHAs. AI revocation event/overlay and complete dispatch acceptance remain open; no active domain command is registered. | Customer timeline; merchant notifications; owner and AI audit projections | Define versioned command/query/event contracts, actor/resource scope, idempotency, replay/deduplication, ordering, retention and audit purpose. Before any AI command activation, add append-only revocation/suspension evidence checked atomically at consumption and domain-owned command execution contracts. Do not relabel order_events as a platform event bus. |
| G-10 Read models, DTOs, UI and role journeys | Each domain owns its read contract; UI consumes scoped projections only | `getMerchantDashboardReadModel`, customer order queries, public catalog/merchant summaries, public stats, user notification inbox, owner ledger query and AI query adapters | CORE-012 route/consumer gaps; financial read-model/DTO closure; direct-SQL writer map §§7.3, 7.6–7.9; core role-journey design | Customer/merchant query scope, public projection allow-lists, AI PII exclusions and notification inbox SQL ownership have source/SQLite test coverage. Full Worker handler integration, generated route reachability and deployed privacy acceptance remain open. | `/`, `/login`, `/dashboard`, `/orders`, `/orders/$orderId`, `/supplier`, `/developer` | Run notification inbox and direct stockout route-intent epoch regressions with the full-chain migration suite; complete non-AI owner financial DTO mapping and Worker handler integration; then map every remaining DTO field to source predicate, role, tenant, purpose and rendered consumer. AI read capability/DTO mapping is source-traced; keep execution disabled and revocation prerequisite open. |
| G-11 Worker/D1 concurrency, recovery, security and release evidence | Runtime platform boundary and each owning domain | D1 batches, primary-backed session usage, trigger guards, idempotency/readback paths | CORE-012 atomicity seams; CORE-013 command trace; repository release gate | Exact Bun/Worker/D1/CI results must be recorded by SHA and environment; test source alone is insufficient | All consequential checkout, merchant, owner and AI-support journeys | Run supported clean local Worker/D1 replay; prove final-stock concurrency, cancellation/fulfillment race, ambiguous acknowledgement, rollback, tenant isolation, CSRF/origin/session and backup/restore; keep hosted and production claims separate. |

## 3. Cross-cutting source-to-test closure rules

1. The 38-export inventory is a starting boundary, not a complete SQL writer inventory. The delegated helper bodies, trigger effects, re-exported functions and dynamic SQL must be included.
2. For every write statement record: actor/session source; tenant/resource predicate; owning aggregate; exact table/columns; trigger/constraint; transaction/batch; idempotency key; readback; compensation; test source; runtime acceptance.
3. For every read DTO record: source query/helper; owner predicate; tenant boundary; sensitive fields; API consumer; route/component; purpose and retention; cross-owner negative test.
4. For every migration record: table/context owner; create/alter/drop; FK/index/trigger; predecessor dependency; clean replay evidence; exact applied inventory.
5. A test is not “covered” merely because it shares a domain name. It must map to a named invariant and the exact writer/reader/trigger it exercises.
6. A green CI result is valid only for the exact SHA and workflow commands shown by the check. It is not proof of hosted D1, production state, user journey acceptance or deployment readiness.

## 4. Ordered closure sequence

1. **Phase A / G-01:** reconcile canonical pointers, document roles, branch/PR/CI state and decision statuses.
2. **Phase A / G-02:** owner-review bounded-context and aggregate vocabulary; resolve duplicate or competing definitions without deleting history.
3. **Phase B / G-03:** refresh identity and authorization evidence across every server export.
4. **Phase B / G-04–G-05:** close product/inventory and order/route state-machine ownership and transaction seams.
5. **Phase C / G-06–G-07:** close currency lineage and financial source-family contracts.
6. **Phase D / G-08–G-11:** prove migrations, concurrency, recovery, security and exact environment acceptance.
7. **Phase E / G-10:** synchronize DTOs, APIs, UI surfaces and role journeys against frozen contracts.
8. **Phase F/G:** resume subordinate AI orchestration, integrations and release work only after their prerequisites and approvals.

## 5. Current disposition

- This matrix is a **documentation consolidation**, not a frozen domain contract.
- It does not claim that the source artifacts were refreshed against the current implementation branch or that every test was executed.
- The service-principal/delegation work on PR #78 remains an isolated experimental persistence foundation; it does not replace G-01 through G-11.
- No schema/runtime code, financial logic, role model, UI behavior or business policy was changed by this document.
- No merge, rebase, cherry-pick, deployment, production migration, public publication, AI dispatch, payout, reserve release or settlement was performed.
- The official founding milestone remains **2026-10-01 — «ولادة الفكرة واختيار الاسم»**.


## 6. Current-branch source refresh addendum — 2026-11-21

A later scan of the current documentation branch's `src/lib/api/commerce.functions.ts` (blob `ffe42ff3c5a36f2854548d0ae73f2cbb47f19e70`) found 48 exported server functions, including the owner-admin reviewer roster and bounded duplicate-case history read models. The earlier 47-, 46-export scans and historical 38-export maps are dated snapshots. The refreshed 48-export actor map and write-scope addendum are recorded in:
- `SWENETR-38-SERVER-EXPORT-ACTOR-AUTHORIZATION-MATRIX-20261118.md` (current-branch refresh addendum).
- `SWENETR-38-SERVER-EXPORT-DIRECT-SQL-AND-DELEGATED-WRITE-MAP-20261118.md` (current-branch export-count and closure addendum).

The ten additional exports relative to the historical 38-export inventory are `updateMerchantProduct`, `getCanonicalProductIdentityLifecycle`, `getCanonicalIdentityReviewerRoster`, `getCanonicalProductIdentityDuplicateCaseHistory`, `submitCanonicalIdentityDuplicateCandidate`, `setCanonicalIdentityReviewerAuthorization`, `adjudicateCanonicalProductIdentityDuplicate`, `getCanonicalIdentityAssociationLedgerEvidence`, `getCanonicalProductIdentityDuplicateImpactQueue`, and `recordCanonicalIdentityDuplicateDisposition`.

This changes the current G-03/G-10 evidence status:
- G-03 now has a known 48-export static declaration count and a first-pass classification for ten additions relative to the historical 38-export baseline, but is **not closed**: generated route reachability, every authorization predicate, helper/trigger closure and adversarial acceptance remain open.
- G-10's earlier reviewer UI gap is addressed at source level by `src/routes/admin.product-identity-review.tsx` (`/admin/product-identity-review`), which now consumes the lifecycle, reviewer roster, bounded case history, candidate, adjudication, disposition, impact and Association evidence APIs. It is linked from the AI task center and admin approval page. CircleCI `verify` passed on source-containing PR #77 HEAD `2e93f358fcbb28628fc71363fda22912b6259979`; browser-level and hosted D1 acceptance remain open.
- Product mutation pins EGP and server-derived minor-unit precision in the handler; confirm this policy and historical order snapshot isolation before changing or broadening the mutation contract.

The 48 count is a static scan of the exact source blob above, not proof of complete SQL writer coverage. The remaining 38-export inventory is not to be relabeled as current without a complete row-by-row refresh.


### Reviewer journey source scan refinement

Historical source-scan finding at the time of the 46-export snapshot: none of the then-inspected route sources consumed the seven canonical-identity reviewer endpoints. This finding is superseded by the dedicated route and current endpoint consumers documented above. The generated route tree is regenerated by `build` and `typecheck` (`tsr generate`); CI verification on the route-containing SHA is evidence of build-time route generation, but does not replace browser-level acceptance.

The eighth added export, `updateMerchantProduct`, is imported by `src/routes/dashboard.tsx`. Its handler fixes currency to EGP and derives minor-unit precision server-side; its update predicate only matches EGP listings with the expected precision. This is a source-observed restriction requiring policy confirmation, not an approved expansion to multi-currency editing.


### Migration-to-new-export linkage scan — 2026-11-21

Static inspection of the current branch migrations confirms the following schema-side dependencies for the newly observed surface:

| Migration range | Objects / contract introduced or tightened | Related endpoint or domain | Acceptance still required |
|---|---|---|---|
| 0211 | Canonical specification immutability, referenced-identity no-delete, lifecycle view | Lifecycle inventory; product identity | Lifecycle count/readback consistency and all product/order references |
| 0212–0214 | Duplicate candidate evidence, independent adjudication, append-only reviewer grant/revoke and active-reviewer view | Candidate intake, reviewer administration, adjudication | Self-review, revoked/stale reviewer, pair replay and concurrent grant/revoke cases |
| 0215–0218 | Duplicate impact/review/case-state views, append-only disposition, one disposition per adjudication, latest-adjudication scoping | Impact queue and disposition | New adjudication must not inherit prior disposition; ordering and concurrent retries |
| 0219–0220 | New-listing admission view/guards and confirmed-duplicate holds on stockout route chain/hop writes | Product admission and Route & Fulfillment | All listing and route writers, historical references and restock/route recovery |
| 0221–0224 | Duplicate financial impact, Association financial holds, overlap counts and currency scope | Financial impact queue and Association hold | Multi-currency totals must remain suppressed; prove all reward/surplus writer paths are guarded |
| 0225–0227 | Allocation-grain Association ledger evidence, state/provenance refinement, TAHAWY/commission reversal insert guards | Association evidence and financial lineage | Full source-family join completeness, reversal acceptance and no double counting |
| 0229–0230 | Idempotency uniqueness for reviewer authorization/adjudication and canonical identity review events | Reviewer and identity review writes | Exact replay, conflicting replay, concurrent request and lost-ack readback |
| 0231–0233 | Product creation idempotency/fingerprint and merchant product mutation event ledger | Product create/update | Historical order snapshot isolation, duplicate replay and owner-scoped mutation |
| 0234 | Merchant-only TAHAWY aggregation claim guard | TAHAWY aggregation | Customer/non-merchant denial and source beneficiary binding |

Migration files 0211–0227 and 0229–0234 were read statically from the current documentation branch. This is not a clean migration replay, applied-schema inventory, or Worker/D1 execution result. The missing numeric prefix 0228 is not inferred to be a defect; migration numbering alone is not semantic evidence.

The key safety boundary in this schema family is that duplicate adjudication/disposition records are evidence and process controls, not merge commands. The reviewed migrations do not authorize product/order reassignment, financial backfill, reserve movement or payout. Confirmed or unresolved duplicate cases add listing/route/Association write holds while preserving historical facts.


### Current identity-review test-source mapping — 2026-11-21

### Identity-review administration UI implementation — 2026-11-21

### Merchant inventory restock epoch read model — 2026-11-21

The merchant dashboard now reads the latest `product_inventory_restock_events` event by merchant + canonical product identity and exposes `latest_restock_epoch`, `latest_restock_event_kind` and `latest_restock_at`. The product list remains scoped to the authenticated merchant and excludes soft-deleted listings. The UI labels the epoch as shared by canonical identity and distinguishes epoch start from ordinary replenishment.

SQLite coverage in `tests/merchant-dashboard-queries.test.ts` verifies that a later event on a deleted duplicate listing in the same identity group is visible for the remaining listing, while a later event from another merchant is excluded. UI coverage is in `tests/merchant-inventory-restock-ui.test.ts`. The exact latest PR #77 HEAD still requires CI confirmation; hosted D1/browser acceptance remains open.

The workspace now also exposes the full append-only case history through `getCanonicalProductIdentityDuplicateCaseHistory`: original candidate, all adjudications and all dispositions, bounded to 100 rows per ledger with an explicit truncation flag. The endpoint is restricted to the configured owner admin or an active reviewer and is read-only. Test coverage is in `tests/admin-product-identity-review-route.test.ts`; the history additions are included in PR #77 HEAD `479ba31afae0786d9918899c70fa7e6a59c07a7e`, for which CircleCI `verify` passed. Browser-level and hosted D1 acceptance remain open.
The bounded query selects the latest 100 rows from each event ledger and reorders that window chronologically; the total counts and truncation flag prevent the latest-window excerpt from being misrepresented as the entire history.

**Verification update:** CircleCI `ci/circleci: verify` passed on exact PR #77 HEAD `2e93f358fcbb28628fc71363fda22912b6259979`. The route is therefore CI-verified on that SHA. Hosted D1 migration replay, production deployment, live account-role interaction and browser acceptance remain unverified.

Added the file-based route `src/routes/admin.product-identity-review.tsx` at `/admin/product-identity-review`. It connects the existing candidate, reviewer authorization, adjudication, disposition, impact-queue and Association evidence APIs. It also adds an owner-admin-only latest reviewer authorization roster read model (`getCanonicalIdentityReviewerRoster`) sourced from append-only grant/revoke events, and links the route from the AI task center and approval page.

Regression source: `tests/admin-product-identity-review-route.test.ts`. The page gates candidate intake, reviewer grants and roster behind the owner-only lifecycle/read authorization response; independent reviewer actions remain protected by server-side endpoint checks. Grant/adjudication retries retain their caller idempotency key after ambiguous acknowledgements. Association evidence is bounded and explicitly labeled as gross source evidence, not a settlement balance.

The route and test are authored but not yet CI-verified. Build-generated route registration, browser interaction, server transport and live D1 authorization remain unverified until the exact current HEAD passes CI and the runtime-specific acceptance suites.

The following test-source coverage was confirmed by reading the current documentation-branch test files, not merely by filename inference:

| Surface | Test source | Confirmed test-source themes |
|---|---|---|
| Lifecycle inventory | `tests/canonical-product-identity-lifecycle-api.test.ts` | Configured admin identity, bounded read-only output, no customer phone/address fields, lifecycle counts and fail-closed read errors |
| Duplicate candidate intake | `tests/canonical-identity-duplicate-candidate.test.ts` | Existing identity references, sorted unique pair, append-only evidence, configured reviewer, no merge/rewrite, exact readback after ambiguous acknowledgement |
| Reviewer grant and adjudication | `tests/canonical-identity-reviewer-authorization.test.ts` | Append-only latest grant/revoke, active reviewer required by DB trigger, owner-admin grant/revoke, independence, idempotent retry and ambiguous acknowledgement |
| Adjudication history | `tests/canonical-identity-duplicate-adjudication.test.ts` | Independent reviewer, constrained outcomes, append-only evidence and latest-adjudication projection |
| Impact queue and Association evidence | `tests/canonical-identity-duplicate-impact-inventory.test.ts` | Reviewer-only bounded PII-free queue, both identity impacts, no cross-currency addition, overlap labeling, allocation-grain Association evidence, exact live/TAHAWY arithmetic, provenance, truncation, explicit exclusion of linked correction projection, gross evidence not settlement balances, and retry/revocation receipt behavior |
| Process disposition | `tests/canonical-identity-duplicate-disposition.test.ts` | Latest adjudication scope, independent active disposition reviewer, confirmed-duplicate requirement for separate migration, append-only evidence, no commerce-history mutation, ambiguous acknowledgement readback and one disposition per adjudication |

These tests provide meaningful authored coverage for the new endpoint/migration family. They do not prove the tests ran on a specific SHA, a clean D1 replay, Worker/RPC transport, generated route reachability, or a complete reviewer UI journey. The exact current PR #77 CI check remains the authoritative repository workflow evidence for its exact HEAD only.


### Duplicate-review hold semantics — source/test cross-check

The source and test cross-check confirms that `canonical_product_identity_listing_admission` blocks a canonical identity when a duplicate candidate has no adjudication yet, or when the latest outcome is `duplicate_confirmed` or `insufficient_evidence`. A latest `not_duplicate` adjudication removes that hold. The same admission view is consumed by the new-listing/reassignment triggers and by the stockout-route insert triggers. Existing listings, orders, route history and financial snapshots are not automatically rewritten.

The test `tests/canonical-identity-confirmed-duplicate-listing-hold.test.ts` explicitly labels the route behavior as an unresolved-review hold. However, the comments and abort messages in migration 0220 say “confirmed duplicate hold” even though its predicate also blocks unadjudicated and insufficient-evidence cases. This is a wording/operational-diagnostic mismatch, not evidence that the hold predicate is weaker. Preserve the existing migration; if the message is changed, do so only with a forward migration and regression test, not by rewriting 0220.

### Restock history scope correction — 2026-11-21

The dashboard restock-event subqueries now avoid treating all NULL canonical identity values as one group. Canonical identity listings share events only within the same merchant + canonical identity; unlinked listings are scoped to their own product ID. The SQLite regression fixture verifies two unlinked listings do not inherit each other's event or epoch and that both active listings count in dashboard stats. Implementation/test commits: `be0a9da04c35e0d7d67b2c3d3c8148be27ca1f41`, `57fc55363a0a748745c6b75906bb204e58a587fe`, `fa3ac874b8b27d4bb7ae1e8fe4bc70f71db008fa`. Exact-head CI is pending.

### Stockout candidate epoch consistency — 2026-11-21

Candidate discovery now uses the current durable source restock epoch for the three-route cap and lineage guard. A product that is a source in the current epoch cannot start a parallel chain; a product at the end of an active chain must continue that chain; historical source epochs and completed chains do not permanently block renewed eligibility. Receiver eligibility remains gated by three fulfilled sales. Implementation/test evidence: `8e97c9663bc18e3a80c3a944c7db19e2e4b97d54`, `1c3d61601cdefe4eb5511f9ee6289cc299c33b52`, `4818523d89c5c975b371eeedb3019cde1d212dd8`. CI on latest PR head is pending.

### Exact-head CI evidence — 2026-11-21

CircleCI `ci/circleci: verify` succeeded on PR #77 exact HEAD `11ff5a549b702483af58e2b3e227a3a118c3151a`, which includes the restock epoch and candidate-discovery changes above. Hosted D1 and browser acceptance remain open; no merge or deployment occurred.

### Merchant-bound stockout lineage guard — 2026-11-21

Create-route and candidate-discovery guards now both require the last receiving product and receiving merchant to match the current merchant context. The SQLite fixture explicitly models a two-hop active incoming chain and merchant handoff. Evidence: `2b6dd4f0e267ba3846b4a9c0376af6506efd5d52`, `7984fec332ca73cfa952d72750815c424f96646d`, `992d6cd98e9024f9fe2ab4483ad9085ce04afed3`. Exact latest-head CI is pending.

### Final CI result for stockout lineage hardening — 2026-11-21

CircleCI combined status is **success** for code/test SHA `66da8f321da098bd29c44b990bed93a0c264ef2ad`; PR #77 was open and mergeable at that check. An earlier attempt failed, then subsequent runs succeeded. Hosted D1 and browser acceptance remain unverified.


### Database constraint conflict in stockout restock-epoch renewal — RESOLVED IN REPOSITORY CI SCOPE (2026-11-21)

The earlier finding below is retained as historical evidence, but its implementation gate has since been closed on PR #77. Migrations 0221–0222 add immutable root/source/receiving restock-epoch snapshots, rebuild epoch-scoped chain/attempt membership while preserving legacy NULL-epoch rows and stable route IDs, and restore the four direct route-evidence child tables with their constraints and guards. The server route-creation and candidate-discovery paths persist and compare both source and receiving epochs. Route read models and order-intent revalidation require exact null-safe equality with linked hop snapshots.

Verification recorded in execution-control index sections 108–111: CircleCI `ci/circleci: verify` succeeded on exact code/test SHAs `ab41aba809e7dc5f58c310fecface45bd6e16e31`, `4d83a8b4d086af458057714c34b13cc787fef0c9`, `d9b093c92f808d1c0d0695ffbceb0cc638d9b8ca`, `bc874aaae89910d9186a2bc86d42d7043a05392d`, `af7b556b082963ecd8ad5de9734b569329451c76`, and `8cda9a02dbf7a1be32e47d9fb27f47a1d0b874a0`. This includes the sequential full test/build pipeline and isolated clean local-D1 migration replay/schema smoke on the cited exact SHAs. It does not establish hosted D1 or production migration acceptance.

Current status: **CI-VERIFIED for repository tests and isolated local D1; hosted/production D1, production migration, browser acceptance and release remain NOT VERIFIED / NOT AUTHORIZED.** No historical NULL epoch is guessed or backfilled. Do not reopen this gap unless new evidence contradicts the verified contract.

Historical discovery trail (preserved, superseded by the implementation and verification above): the earlier cross-layer inspection found that migrations 0108/0109/0147 enforced global attempt/receiver/chain constraints while application preflight was epoch-scoped. The finding led to the dependency-ordered rebuild and epoch-snapshot work documented in sections 87–111 of the execution-control index.


### FX reporting writer and AI approval boundary cross-check — 2026-11-21

The direct-SQL map sections 7.4–7.5 now contain the exact source/test trace for the authenticated FX reporting writer and AI approval/consumption boundary. This is a documentation/source-inspection closure only:

- FX reporting conversion: authenticated merchant + own fulfilled order; amount/currency/source precision derived from the order; immutable rate snapshot and exact arithmetic validation; exact retry/readback; settlement blocked by both writer and SQL. Remaining blockers are client-selected/unverified rate provenance and target precision not bound to a canonical currency-definition release.
- AI approval: reviewer session is server-bound; task/resource/manifest digest and expiry are revalidated; approval evidence is append-only; one-time consumption advances the task atomically. The command registry is empty and no API dispatch call was found. Keep execution disabled. Approval revocation has no append-only event/overlay yet; this is a prerequisite before any command activation, not permission to mutate immutable approval evidence.

No source or schema was changed, no tests were executed in this pass, and no hosted D1 or production acceptance is claimed. The next domain priority remains G-06 currency-definition release provenance, subject to the already documented official-source integrity and legal/reuse gates.

### Public read-model and notification inbox source trace — 2026-11-21

The direct-SQL writer map sections 7.6–7.7 now record the public catalog, merchant directory, public stats, AI allow-list projections, and authenticated user notification inbox source paths. Static review confirms public endpoints expose bounded public projections; AI projectors drop unexpected/internal fields; notification listing is first-primary and user-scoped; mark-read binds both notification and authenticated user; route notifications are inserted atomically with route evidence and protected by scoped immutable audit triggers.

This does not close G-10. New `tests/user-notification-inbox-security.test.ts` (commit `5d531af72255e85baf2e0b8cb54462670ee5feae`) ties the exact handler SQL to SQLite assertions for per-user inbox isolation and cross-account mark-read denial. Existing route migration tests cover immutable content/identity and read-state updates. Full Worker handler integration and deployed D1 privacy acceptance remain open. Public stockout-route options and remaining AI operations DTO mapping also remain open. No source code or schema was changed in this documentation pass; no tests were executed.

### Direct stockout order-intent epoch revalidation — 2026-11-21

The source trace found that public stockout route discovery enforced exact null-safe source and receiving restock-epoch equality between legacy route and linked hop, but direct route-ID revalidation omitted both predicates. The direct helper has now been aligned with the public read contract; a regression independently tests source-epoch mismatch, unknown NULL receiver epoch, and receiver-epoch mismatch. See direct-SQL writer map §7.8 and code/test commits f8cc0264310f8702a0674783b86810ab4f0e8dc1 / a60609e8d0cf468e3016f37a36b4698df582a535.

This is a narrow validation correction preserving the existing route/order architecture and database contracts. No schema or migration change was required. Tests are committed but not yet locally executed; exact-head CircleCI remains the verification gate.
### AI read capability and result DTO trace — 2026-11-21

Direct-SQL writer map §7.9 records the registered AI read/prepare capability set, human-session and tenant/resource checks, role-owned timeline preflight, explicit read projections, idempotent result recovery, terminal-state result readback, and admin-only audit endpoints. Existing tests cover capability registry, authorization, projection PII exclusions and isolated SQLite task lifecycle. The API result-boundary source test was corrected in commit 0634765e13ebeaf0243ed8f356a378448ddfb794 to match the implemented terminal states (succeeded/failed/rejected) and the current owner-safe readback contract.

AI execution remains disabled. This source trace does not authorize a command registry entry, dispatch, supplier record mutation, financial action or deployment. Remaining G-10 work is focused on non-AI owner financial DTO mapping and supported Worker handler integration.
### Owner financial read DTO source trace — 2026-11-21

Direct-SQL writer map §7.10 now records the owner-only Budget Surplus read model, precision-separated live totals, exact TAHAWY decimal-string display, fail-closed non-empty TAHAWY book pending currency-definition release lineage, merchant-only TAHAWY claim choice, and owner/authorized-reviewer Association evidence projection. Added tests/owner-financial-read-model-contract.test.ts (commit cb34544586f447c6d60e96c31dc29e1dc32b291f) for the owner/TAHAWY source DTO contracts.

No source, schema, migration or financial records changed. Tests are committed but not locally executed; deployed Worker/D1 acceptance remains open. The currency-definition release gate remains blocked.
### Worker/D1 integration expansion — 2026-11-21

The real built-Worker RPC harness now includes (pending exact-head CI at time of writing) direct `placeOrder` rejection for a stockout route whose source epoch or receiving epoch differs from its linked hop. It temporarily alters the route row only in disposable local D1, restores exact values and the immutable trigger, and verifies no order, stock decrement or route intent was added. The harness also calls the TAHAWY aggregation status GET endpoint: unauthenticated denial, empty-account planning-only flags, and non-empty legacy-book fail-closed behavior. See `docs/REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md`.

This is stronger than source/SQLite helper tests because requests pass through the built Worker RPC transport and persisted local D1. It remains local-emulator evidence, not hosted D1 or production acceptance.
### Association evidence reviewer Worker/RPC regression — 2026-11-21

Added actual GET RPC coverage for `getCanonicalIdentityAssociationLedgerEvidence`: anonymous and ordinary merchant callers are denied; the configured admin is denied for an identity outside the candidate pair; the configured admin can read the exact pair's bounded PII-excluded evidence DTO, preserving live/TAHAWY unit separation and `live_pool_snapshot` evidence. The disposable candidate is inserted only into the temporary local D1 database. See `docs/REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md` and harness commit `2c1f321d3fffccd7966db3b2e7530be7ac703c33`. Exact-head CI is pending.
Association reviewer delegation now has actual Worker RPC grant/revoke coverage: a merchant with a latest grant can read the PII-excluded evidence projection; after a later append-only revoke event, the same session is denied. Exact implementation and CI success are recorded in `docs/REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md`; tested code SHA `1520c3dbe057f6f86255fea03c4cab06f46be45d` passed CircleCI.
### Financial reversal guard refresh — 2026-11-21

Current-branch review found no production partial-reversal API/writer or production persistence table for the generic validator. Migration 0227 explicitly installs three fail-closed guards for reversed Association TAHAWY inserts and reversed TAHAWY component-accrual inserts/updates. Added a full-migration-chain test asserting these three trigger names and predicates; exact code/test SHA `a531863ec1f39a0750eb31b5f47a39a25d675166` passed CircleCI. This confirms guard installation, not reversal readiness. See `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md` current-branch refresh and `docs/SWENETR-FINANCIAL-REVERSAL-COMPENSATION-TRACE-20261114.md`.
### Official currency source artifact retry — 2026-11-21

The exact SIX List One XML URL was retried for byte-preserving capture. Direct download failed; `curl` exited 6 (`Could not resolve host: www.six-group.com`). No headers, original bytes or SHA-256 were obtained. Rights and artifact-integrity gates remain open; no registry source or release was seeded. See `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md` and `docs/CURRENCY-RELEASE-PROVENANCE-IMPLEMENTATION-GAP.md`.

### User-supplied currency source artifact — 2026-11-21

Inspected the supplied `list-one.xml`: valid UTF-8 XML, embedded publication date 2026-09-17, 47,491 bytes, SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`; 280 country/territory rows and 178 distinct currency codes; EGP numeric 818 / exponent 2. This provides a locally fingerprinted user-supplied artifact, not authenticated SIX-origin byte capture. Rights clarification remains open; registry release/seed/activation stays blocked. See the currency registry plan and release-provenance gap record.
