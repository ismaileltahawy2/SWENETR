# SWENETR — Current Architecture Execution Control Index

**Checkpoint:** 2026-11-21  
**Repository:** `ismaileltahawy2/SWENETR`  
**Control branch:** `docs/execution-control-index-20261120` (PR #77; current live pointer is recorded in section 23)  
**Base review ref:** `docs/core-architecture-boundary-map-20261114`  
**Base HEAD:** `ae23c314d8c64e82fe089fff0dd3b480ca22121f`  
**Main HEAD observed:** `bd7f6a834b3f740dc40969461a0b5c6925824135`

## 1. Purpose and authority

This index is the short operational entry point for architecture execution. It does not replace the Master Plan, Architecture Governance, Architecture Execution Order, Execution Register, Error Triage, or domain contracts. Those remain the detailed records. This index resolves which records control the current queue and distinguishes current facts from historical snapshots.

The owner-approved product direction remains a unified smart trade network implemented initially as a modular monolith. Product-domain authority remains separate from PDSE engineering orchestration and the AI control plane. One authoritative owner is required for each business fact; other contexts consume explicit contracts and scoped read models.

## 2. Exact repository checkpoint

| Item | Observed value | Qualification |
|---|---|---|
| Review branch | `docs/core-architecture-boundary-map-20261114` | Isolated architecture review branch |
| Review HEAD | `ae23c314d8c64e82fe089fff0dd3b480ca22121f` | Exact GitHub branch ref at checkpoint |
| Main HEAD | `bd7f6a834b3f740dc40969461a0b5c6925824135` | Exact GitHub branch ref at checkpoint |
| Compare status | `diverged` | GitHub compare endpoint |
| Ahead / behind | 8,019 / 60 | Commit counts only; not useful-work counts or a merge plan |
| Merge base | `b1e08979cee61f11e893c2d81a5cc980ea30956b` | Exact compare response |
| Review HEAD CI | `pending` | `ci/circleci: verify`, observed 2026-11-18 09:07:21 UTC |
| PR #76 | Draft, open, unmerged | Core architecture reconciliation; head branch is the review branch |
| PR #75 | Draft, open, unmerged | AI agent runtime branch; subordinate control-plane work |

CI target for the review HEAD: https://app.circleci.com/workflow/835bce55-951c-427e-8151-72d3b348633d/job/7fa1770b-fb6e-42e5-996d-01ef911d4f32

A pending check is neither success nor failure. No current local Bun, typecheck, lint, build, Wrangler local-D1, hosted-D1, or production acceptance is claimed by this checkpoint. Re-check status on the exact commit being considered; do not transfer CI results between SHAs.

## 3. Canonical records and their roles

| Record | Authority |
|---|---|
| `docs/SWENETR-MASTER-PLAN.md` | Full product vision, owner decisions and historical project record |
| `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` | Change intake, approval state, dependency order and no-false-completion rules |
| `docs/ARCHITECTURE-EXECUTION-ORDER.md` | Sequential architecture execution queue; Phase A–G reset from 2026-11-18 controls over older historical next-task wording |
| `docs/EXECUTION-REGISTER.md` | Evidence ledger, owner decisions, exact verification observations and next actions |
| `docs/ERROR-TRIAGE.md` | Active defect index; historical issues remain dated until re-confirmed |
| `docs/SWENETR-ARCHITECTURE-COMPREHENSIVE-INVENTORY-AND-PRIORITY-RESET-20261118.md` | Current domain inventory, material gap register G-01 through G-14, and reordered Phase A–F plan |
| `docs/SWENETR-CORE-BOUNDARY-RECONCILIATION-20261114.md` | Product core boundaries and source-facing route/function reconciliation |
| `docs/SWENETR-CORE-COMMAND-WRITE-OWNERSHIP-MATRIX-20261114.md` | Command-to-writer, transaction, guard, readback and test ownership evidence |
| `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md` and `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` | Currency precision source, lineage and registry design/inventory; no registry release or activation |

If two detailed records disagree, retain the dated history and resolve the conflict through the governance intake rule. This index does not silently supersede owner decisions or domain contracts.

## 4. Current controlling priority

The 2026-11-18 comprehensive inventory reset supersedes older immediate-next-task wording. Do not resume broad AI Mission DAG/policy-release expansion, new integrations, broad test-matrix growth or UI feature breadth until the core product and financial authority gaps below are closed.

1. **G-01 — Baseline and decision index:** this control index records the exact branch/HEAD/CI pointer and canonical document roles. Remaining closure: reconcile stale pointers in all controlling records and link superseded snapshots without erasing history.
2. **G-02 — Core product architecture:** owner review is still required before freezing system context, bounded-context ownership, aggregate IDs and command/query/event vocabulary. Candidate IDs remain provisional and non-runtime.
3. **G-03 — Identity and authorization:** close the 38 server-export actor/resource boundaries in the reviewed baseline, then reconcile six additional Budget Surplus correction exports introduced on PR #78 (44 exports on that feature branch); include customer-contact data-purpose rules, helper transaction evidence and residual DTO/migration checks. Do not introduce a universal authorization framework or modify handlers during evidence closure.
4. **G-04/G-05 — Product, inventory and order authority:** complete canonical identity/listing, inventory writer/reader ownership, order/route/fulfillment/cancellation/return/refund/dispute and unknown-outcome lifecycle contracts.
5. **G-06 — Currency provenance:** obtain dataset-specific reuse-rights clarification and byte-preserving official source evidence; complete release identity lineage through every amount-bearing descendant and consumer. Legacy rows without evidence remain `legacy_unknown`; never infer current release identity.
6. **G-07/G-08/G-09 — Financial truth and persistence:** reconcile commission, attribution, reserves, Association, TAHAWY, Budget Surplus, compensation and migrations; prove exact conservation, idempotency, replay and migration order without enabling payout or money movement.
7. **G-10/G-11 — Read models and runtime acceptance:** map contracts to API/DTO/UI/journeys, then prove exact local Worker/D1 recovery and security behavior in a supported environment. Hosted/production claims remain separate.
8. **G-12 onward — AI, supplier, integrations and broad Store OS:** subordinate to the core gates and separate owner/legal/release approvals.

## 5. Owner-approved invariants that must remain intact

- Official founding milestone: **2026-10-01 — ولادة الفكرة واختيار الاسم**. Do not replace it with a later Git initialization date.
- New eligible sale commission: **2.5% (250bp) of eligible gross sale value**, separate from merchant-listed price and borne by the buyer under the approved checkout policy.
- **Rate-only change / architecture-preservation invariant (owner clarification, 2026-11-21):** replacing the former 1% rate with 2.5% changes only the commission-rate value and its approved allocation percentages. It must not alter, invalidate, rebuild, reorder, or regress any previously approved procedure, domain boundary, data model, aggregate, command/query/event contract, route, authorization rule, inventory/order lifecycle, idempotency/replay behavior, atomic D1 batch, ledger separation, reserve/hold/claim/reversal state machine, audit evidence, or other architecture already built. Preserve all existing behavior and interfaces; touch only rate-dependent constants, calculations, policy labels, allocation arithmetic, and directly coupled tests where necessary. Any proposed structural or behavioral change discovered to be necessary is a separate architecture change and must be documented, dependency-reviewed, and explicitly approved before implementation. Do not infer that the rate replacement authorizes redesign or cleanup outside this narrow scope.
- Split: **50% project / 20% registration-referral tree / 20% merchant transaction referral / 10% Merchant Association**. Owner confirms no sales have occurred; apply 2.5% from public launch beginning with the first transaction. No retroactive difference, buyer/project liability, population scan, or financial adjustment is required or authorized. Historical 1% references are non-operative compatibility evidence only.
- Customer horizontal referrals are excluded. Horizontal transaction referrals are merchant-only and tied to verified route evidence.
- Registration referral tree and merchant transaction referral are separate attribution paths.
- Held reserve, earned entitlement, claim, reversal/compensation and payout are separate states. No payout, reserve release, external transfer or production settlement is enabled.
- TAHAWY, SWENETR units, live-currency wallets and Budget Surplus remain separate accounting concepts and ledgers. No buying/selling or issuance/mining activation.
- FX remains reporting/comparison only, not commission-report input or settlement authorization.
- Exact canonical product specification matching is required; no fuzzy matching.
- Historical facts and snapshots are immutable; corrections use linked append-only evidence.
- Free-first / zero-cash-spend approach. No public production publication or deployment before build, design, security and release gates plus explicit owner authorization.

## 6. Currency evidence and legal gate

SIX Group / ISO 4217 Maintenance Agency remains the selected factual source authority, but the complete List One dataset reuse rights are not established. The 2026-11-12 legal-use review found that public availability/free download does not prove permission to copy, transform, retain, redistribute or commercially use the complete curated dataset. The official XML retrieval attempt returned an unsupported `application/xml` response to the prior extraction interface; no original bytes, byte length, response metadata or SHA-256 were captured.

Until dataset-specific written clarification and byte-preserving source evidence are obtained:
- Do not vendor raw SIX XML/XLS files or publish a complete derived table.
- Do not create or seed currency registry/source-artifact tables or rows.
- Do not create or activate a new EGP release or assign release IDs to historical rows.
- Keep current EGP-only product-write behavior and all existing snapshots unchanged.
- Keep unknown legacy provenance explicit and fail closed for new precision-dependent operational paths.

The approved D5 work is limited to continued legal/source evidence gathering and capture attempts. It does not authorize registry schema, seed, import, activation, runtime precision-writer changes, historical backfill or financial behavior changes.

## 7. Execution state vocabulary

Every deliverable must carry one evidence-backed state:
- `NOT STARTED`
- `IN PROGRESS`
- `CODED`
- `TESTED`
- `CI-VERIFIED` (exact SHA and named workflow)
- `PRODUCTION VERIFIED` (only with permitted production evidence)
- `BLOCKED`

A document or test definition is not implementation or test execution. A successful unit test is not D1 concurrency proof. A local D1 result is not hosted D1 proof. A green CI run proves only the commands that actually ran.

## 8. Explicit non-actions at this checkpoint

No merge, rebase, cherry-pick, force-push, branch deletion, migration execution, production database write, payout, reserve release, money movement, deployment or public publication was performed or authorized. No tests were run in this documentation checkpoint.

## 9. Immediate next execution packet

Continue with the Phase A closure and the P0 evidence work already authorized:
1. Update stale branch/HEAD/CI pointers in the controlling execution records while preserving historical snapshots.
2. Finish the 38-export baseline actor/authorization and delegated helper evidence gaps; the six PR #78 correction exports are now traced in matrix section 18, with RPC execution/audit still fail-closed and evidence/identity gaps open.
3. Continue the SIX/ISO written-use-rights request and byte-preserving official source capture; record exact failure/success evidence.
4. Complete the remaining monetary writer/read-model/export/UI descendant inventory and exact amount transport/aggregation review.
5. Only after those dependencies close, prepare the coordinated currency release and core architecture implementation packet for separate owner review.

No runtime or financial behavior is to be changed merely to make this checklist appear complete.


## 10. Observed feature-branch delta — 2026-11-20

A source-level comparison was performed between `docs/core-architecture-boundary-map-20261114` and `feat/budget-surplus-linked-corrections-20261120` for `src/lib/api/commerce.functions.ts`.

- The reviewed core baseline contains 38 exported server functions.
- PR #78 adds six exports: `getMyBudgetSurplusCorrectionSources`, `getBudgetSurplusCorrectionWorklist`, `requestBudgetSurplusCorrectionServer`, `decideBudgetSurplusCorrectionServer`, `executeBudgetSurplusCorrectionServer`, and `auditBudgetSurplusCorrectionServer`.
- The PR #78 feature branch therefore contains 44 exported server functions. The six additions have been reconciled into section 18 of the command ownership matrix; this closes the inventory omission only, not authorization or runtime acceptance.
- Static inspection confirms that the execution and audit RPCs return `execution_disabled`; the worklist is disabled. Sections 18 and 19 of the command ownership matrix record the six PR #78 correction exports and the first 13 baseline exports, including actor/resource/data-purpose boundaries, write/readback behavior, test-source references and residual gaps. Merchant source-read/request and owner decision endpoints are source-inspected; evidence-reference provenance, owner-binding lifecycle, merchant/supplier onboarding verification, customer contact-data purposes/retention and the remaining 25 baseline exports remain open.
- PR #78 latest observed head: `13b798e2ab7b632a55c4426d963042b64925c2fc` (the six-handler source trace is pinned to reviewed snapshot `3a173d77ce3bbc2c0c8582ff1ff0b404105a987c`; the feature branch advanced afterward). Its `ci/circleci: verify` status is currently `pending`; GitHub Actions returned no associated PR workflow runs for this exact head. The six handlers were re-fetched at source-review snapshot `3a173d77ce3bbc2c0c8582ff1ff0b404105a987c`; PR #78 subsequently advanced to `13b798e2ab7b632a55c4426d963042b64925c2fc`, so intervening changes still require a fresh diff review. No tests, build, migration replay or runtime acceptance are claimed by this source comparison.
- PR #78 remains Draft/open/unmerged. This addendum does not authorize merge, migration execution, production writes, execution/audit activation, payout, deployment or public release.

The 38-export baseline count remains historically accurate for the reviewed baseline only; use 44 when reviewing the PR #78 feature branch.


## 11. G-03 baseline progress — 2026-11-20 continuation

The command ownership matrix now contains section 19: a source-level actor/resource/data-purpose trace of the first 13 of the 38 server exports in the exact reviewed baseline `docs/core-architecture-boundary-map-20261114`. The trace covers registration, login/logout, self-account read, public catalog/route/merchant projections, merchant product creation/restock/soft-delete, order placement and customer order history/timeline.

Important unresolved controls from this tranche:
- Registration accepts a caller-selected `customer`, `merchant` or `supplier` role; the separate merchant/supplier verification and approval lifecycle remains to be traced.
- Registration-code ancestry is recorded without a role gate in this handler; downstream vertical referral reward eligibility must be checked against the approved role policy, especially the rule that customers do not earn referral commission.
- Public order placement stores caller-supplied customer name, phone and address; merchant order access, purpose limitation and retention must be traced before G-03 closure.
- Guest order placement is permitted, but this handler does not bind anonymous orders to a customer account history.
- Public catalog/merchant/route reads are narrow projections; route IDs are revalidated at order placement and are not authorization tokens.

G-03 progress is **13/38 baseline exports source-inspected**, plus six PR #78 exports inventoried in section 18. This is not 19/44 completed authorization reviews: endpoint-level helper, DTO, migration and test evidence is still incomplete, and several items above remain open. No tests, build, migration replay, D1 runtime acceptance or CI success is claimed.


## 12. G-03 baseline progress — AI read and supplier prepare (2026-11-20)

The command ownership matrix section 20 now traces baseline exports 14–15: `readAiCommerceResource` and `prepareAiSupplierWorkspace`, including their session-bound task factory, capability registry, authorization preflight, read projections and persisted task-result/replay behavior.

Key boundaries recorded:
- AI commerce read capabilities are human-session-only, role/resource scoped and statically `executionEnabled:false`; the adapter persists task/audit/result records but does not mutate commerce resources.
- Merchant order read projections omit customer phone, name and delivery address; SQL repeats merchant ownership. Customer history/timeline queries repeat customer ownership and restrict event types.
- Supplier workspace preparation is supplier-role-only, profile-only and prepare-only. It persists task evidence, not a supplier commercial profile; offers, inventory and order actions remain blocked.
- Agent principals remain rejected by the current task authorization boundary until separately verified delegation identity exists.

G-03 baseline progress is now **15/38 exports source-inspected**. This count is a source-inspection count, not a complete authorization review or test count. The remaining 23 exports and supporting helper/DTO/migration paths remain open. No tests, build, migration replay, D1 runtime acceptance or CI success is claimed.


## 13. G-03 baseline progress — owner/financial read and TAHAWY choices (2026-11-20)

The command ownership matrix section 22 now traces baseline exports 21–25: public aggregate stats, owner-only Budget Surplus read, owner project-share exception metadata update, own TAHAWY aggregation status and own TAHAWY aggregation-choice write.

The review surfaced a material policy reconciliation item: `recordMyTahawyAggregationChoice` checks authenticated beneficiary ownership and held source entitlement but does not check the actor's role. The approved business rules exclude customers from referral commission and reserve Association for eligible merchants. Trace reward issuance and enforce/verify role eligibility at both creation and claim boundaries before any release. The handler currently rejects direct-live choice and keeps issuance/settlement disabled.

G-03 baseline progress is now **25/38 exports source-inspected**. This is not 25 fully closed authorization reviews; owner-binding lifecycle, role-level TAHAWY eligibility, DTO/data-purpose controls and supporting migration/helper/test evidence remain open. No tests, build, migration replay, D1 runtime acceptance or CI success is claimed.


## 14. G-03 baseline progress — stockout, notifications and held reserve (2026-11-20)

The command ownership matrix section 23 traces baseline exports 26–31: stockout route creation, candidate reads, merchant route history, recipient notifications, notification read acknowledgement and held referral reserve settlement.

The trace confirms:
- Route creation is merchant-owned and checks the source/receiver sales thresholds, verified canonical identity, exact chain continuation, max-three-hop boundary and two-recipient notification evidence.
- Candidate/history projections are not authority; the route-creation command revalidates and the order path revalidates submitted route IDs again.
- Notification reads and updates are recipient-scoped.
- Held referral reserve settlement independently checks merchant role and fulfilled-order ownership, derives all financial/attribution facts from persisted evidence, and verifies exact reclassification/destination conservation. This remains held accounting, not payout.

G-03 baseline progress is now **31/38 exports source-inspected**. The remaining seven exports are AI approval and task-history/audit operations. This count does not close the role-level TAHAWY eligibility, owner/admin binding lifecycle, public-message inbox access/retention, dashboard field minimization or full helper/DTO/migration/test review. No tests, build, migration replay, D1 runtime acceptance or CI success is claimed.


## 15. G-03 baseline export inventory — 38/38 source-inspected (2026-11-20)

The command ownership matrix section 24 completes the declaration-level source trace of the seven remaining baseline AI governance exports. Across sections 19–24, all **38/38 baseline server exports** have now been visited at least once; the six additional PR #78 correction exports remain separately inventoried in section 18.

This is an **inventory/source-inspection milestone only**, not authorization closure. The remaining work is now narrower and evidence-driven:
1. Trace helper-level authorization and every SQL writer/read model beyond the top-level exports, including DTO projection and migration/trigger contracts.
2. Resolve the owner/admin binding lifecycle and audit access to global Budget Surplus/AI task data.
3. Reconcile customer contact-data purpose/retention and the merchant dashboard wildcard projection.
4. Verify merchant-only Association/referral/TAHAWY entitlement eligibility at both creation and claim boundaries.
5. Map public-message inbox read access, processing purpose and retention.
6. Build endpoint-level positive/negative authorization tests and run them against a supported D1/SQLite migration set; then require exact-head CI evidence.

The AI approval endpoint and global approval/audit views are bound to the configured admin ID, but the current capability registry remains read/prepare-only and all capabilities are disabled for execution. Approval evidence does not enable dispatch. Service-principal schema does not yet provide authenticated agent identity.

**State:** baseline export inventory CODED/source-inspected; G-03 authorization closure IN PROGRESS; endpoint-level tests NOT VERIFIED; D1 runtime acceptance NOT VERIFIED; CI exact-head PENDING as last observed. No tests/build/migration replay or runtime acceptance is claimed.

## 16. G-03 helper trace — referral authority and test-source reconciliation (2026-11-20)

The command ownership matrix section 25 now traces the held referral reserve helper chain from source eligibility through merchant-only ancestry resolution, stockout route snapshot validation, deterministic tree/horizontal distribution, held destination creation and exact readback.

The trace confirms at source level that:
- Customer ancestry is not loaded into the vertical referral beneficiary set; resolved ancestry accounts must be merchants.
- Horizontal beneficiaries are source merchants in the exact fulfilled route snapshot; the terminal executor is excluded unless it was a source on an earlier hop. Sales threshold and three-per-restock-epoch entitlement checks are performed from persisted route/order facts.
- Settlement requires a server-authenticated merchant actor who owns the fulfilled order. No client financial facts are accepted. The D1 batch creates held rewards, evidence, surplus remainders, reclassification and audit; it does not pay beneficiaries.
- The SQLite/Bun test source contains replay, race, lost-acknowledgement, rollback, actor rejection, customer-ancestry exclusion, payout-disabled and conservation scenarios. The suite was not run in this work session.

Additional G-03 blockers recorded: owner/admin protected binding lifecycle is not evidenced; public-message inbox read/review was not found and master-plan evidence says it is not implemented; merchant dashboard wildcard order projection still includes contact fields; TAHAWY claim role check remains defense-in-depth work.

**State:** 38/38 baseline exports inventoried; referral-settlement helper chain source-traced; G-03 closure still IN PROGRESS; tests NOT RUN; migration replay/runtime acceptance NOT VERIFIED; exact-head CI remains unverified/pending as last observed. No financial release, payout, merge or deployment.

## 17. G-03 owner/admin identity boundary — helper-level confirmation (2026-11-20)

The command ownership matrix section 26 records the exact owner/admin binding mechanism. Owner Budget Surplus access uses authenticated session ID equality with protected `SWENETR_OWNER_USER_ID`; AI approval/global audit paths use authenticated session ID equality with protected `SWENETR_ADMIN_USER_ID`. Missing bindings fail closed. The helper does not implement role fallback or client-supplied identity.

The operational provisioning, rotation, revocation, compromise response, step-up/MFA and break-glass lifecycle remain undocumented in the inspected source. G-03 stays open until those controls and the remaining data-purpose/DTO/test evidence are resolved.

## 18. G-04/G-05 initial product, inventory and order authority trace (2026-11-20)

The command ownership matrix section 27 records the initial source trace of the public catalog, merchant inventory, product creation, canonical identity normalization, merchant restock, soft-delete and order placement/stock reservation.

Confirmed source boundaries:
- Merchant ownership is derived from the authenticated session for product creation, restock and soft-delete; public and merchant inventory reads use separate bounded projections.
- Canonical identity matching is conservative exact-key normalization; new identities begin unverified. Listing creation and identity creation are separate writes, so orphan identity lifecycle is open.
- Restock is event-ledger based with merchant/product/quantity idempotency and exact event readback. A database trigger applies the stock increment; its migration/trigger crosswalk is still pending.
- Order placement derives seller and price/stock facts from the product row, validates active ownership and stock, then batches stock decrement, order, creation event and optional route snapshots behind rollback sentinels and exact replay checks.
- Product stock remains physically on `products.stock`; inventory is a logical authority in this baseline. Order placement is a cross-domain write and needs a complete G-05 transition/trigger review.

**State:** G-04 initial source trace IN PROGRESS; G-05 order-reservation trace IN PROGRESS; migration/trigger review NOT VERIFIED; tests NOT RUN; runtime acceptance NOT VERIFIED. No implementation change to runtime commerce code was made in this tranche.

## 19. G-05 order lifecycle source trace — state transitions and held accounting (2026-11-20)

The command ownership matrix section 28 now traces the merchant order lifecycle in `updateOrderStatus` across acceptance, cancellation and fulfillment, including the fulfillment recovery helper and held referral settlement boundary.

Confirmed from source:
- Acceptance is owner-scoped and conditional on `pending`, with one actor-bound audit event and a rollback sentinel. Its batch-error path currently has no exact primary readback; lost acknowledgement remains an open recovery gap.
- Cancellation is owner-scoped and limited to `pending/accepted`; status, one-time stock restoration and one cancellation event are batched. Replay requires exactly one matching event by the same merchant, and ambiguous outcomes are reconciled before any second stock mutation.
- Fulfillment is owner-scoped and limited to `accepted`; it derives financial facts from the order snapshot, creates the unique commission allocation, four held component accruals and route evidence, then validates exact accounting/route readback. Ambiguous batch outcomes use the fulfillment recovery helper; retry is limited to held referral settlement.
- Referral settlement remains held accounting with merchant-owned fulfilled-order attribution and conservation checks. No payout is enabled by this path.

**State:** G-05 lifecycle source trace ADVANCED, NOT CLOSED. Acceptance lost-acknowledgement handling, order/stock/allocation migration-trigger crosswalk, failure-injection/concurrency tests, contact-data purpose/retention and exact-head runtime/CI evidence remain open. No test execution, build, D1 runtime acceptance or payout is claimed.

## 20. PR #78 migration guard trace — correction accounting and AI workload identity (2026-11-20)

The command ownership matrix section 29 now records the 0209/0210 migration source evidence.

- Migration 0209 defines four append-only correction ledgers and 13 guards. Requests are tied to the exact original Budget Surplus entry, allocation, amount, currency, fulfilled order and owning merchant. Owner approval, executor and auditor are separated; only the latest independent `verified` audit contributes a linked negative entry to the correction-aware effective-entry view.
- The new effective-entry view is not yet proven to be consumed by existing Budget Surplus balance/read models. Evidence-reference strings are not proof of attachment integrity or durable evidence retrieval.
- Migration 0210 defines six append-only service-principal/delegation tables, three active views and 19 guards. The bearer verifier checks digest, validity, revocation and active principal status, but does not provision credentials, issue/revoke grants or dispatch AI tasks.
- Correction worklist/execution/audit RPCs remain deliberately fail-closed. Do not substitute ordinary user identities for dedicated accounting executor/auditor principals.

**State:** source/migration trace ADVANCED; migration replay, test execution, balance-reader integration and exact-head CI NOT VERIFIED. No financial correction execution or AI task execution is enabled.

## 21. G-05 acceptance recovery — source implementation recorded (2026-11-20)

The acceptance lost-acknowledgement gap identified in section 28 was addressed in source:
- Acceptance replay now requires exactly one `accepted` audit event bound to the authenticated owning merchant.
- The handler reads from the first-primary session and reconciles an ambiguous D1 batch rejection before returning success.
- A concurrent state change with zero affected rows is reconciled by the same exact evidence predicate; duplicate acceptance events are not created.
- Regression cases were added for commit-then-lost-ack, pre-commit failure, unavailable readback and incomplete/foreign/duplicate evidence.

Migration crosswalk: baseline 0002 constrains the status vocabulary but does not itself enforce the transition graph or audit-event cardinality. Stock restoration is a direct product stock update in the cancellation batch; a dedicated stock movement audit and DB-level order transition graph remain open. Migration 0116 is a route-recipient role guard, not an order lifecycle trigger.

**Verification:** source changes committed; tests authored but not run. Typecheck/build/D1 replay and exact-head CI remain unverified. G-05 remains OPEN.

## 22. G-04/G-05 migration crosswalk and restock readback hardening (2026-11-20)

Corrected the earlier migration assessment: order lifecycle DB transition enforcement already exists in migration 0010, supplemented by merchant/product consistency guard 0011 and allocated-order cancellation guard 0012.

Added matrix section 31 for the durable inventory event model:
- Migration 0172 owns explicit merchant restocks, validates prior stock and restock epoch, applies stock from an append-only event, and excludes cancellation restores by design.
- Migration 0173 binds new stockout route snapshots to durable source restock epochs.
- Migration 0174 enforces the three horizontal entitlements per merchant/canonical product/restock epoch with exact route/fulfillment evidence.
- Migration 0178 prevents referral settlement commit without the exact entitlement and route evidence.
- Hardened `replenishMerchantProductStock` so a failed post-write or recovery readback returns a controlled fail-closed result rather than allowing the readback exception to escape. The response warns against retrying until the product ledger is checked.

The SQLite integration test source covers epoch sequencing, cross-listing canonical identity, stale stock races, idempotency, immutability, cancellation separation and rollback. It has not been run here.

**State:** migration and application source crosswalk advanced; Bun/SQLite integration, D1 migration replay, typecheck/build and exact-head CI remain unverified. G-04/G-05 remain OPEN.


## 23. G-04 product creation identity atomicity — source correction (2026-11-20)

The merchant `createProduct` path previously committed a canonical identity in one standalone write and inserted the owned product in a later standalone write. If product insertion failed after identity creation, the canonical identity could remain without a corresponding product. The path now:
- Resolves the optional canonical key before persistence and writes identity creation plus product insertion in one D1 batch.
- Resolves the canonical identity ID inside the product INSERT statement, so a product cannot be committed with a missing canonical identity when a key was supplied.
- Reads the generated product ID back from the first-primary session and compares owner, title, description, category, price minor units, EGP precision, stock and the exact canonical identity ID before returning success.
- On batch error, treats the acknowledgement as ambiguous and attempts primary readback; if readback is unavailable or incomplete, returns a fail-closed message instructing the merchant to inspect the product list before retrying.

A focused static regression assertion was added to `merchant-product-primary-write.test.ts`. It is authored but NOT EXECUTED. No Bun test, typecheck, build, D1 migration replay or exact-head CI success is claimed.

**Remaining G-04 work:** product update/price-currency snapshot path, restore semantics, soft-delete retention and order-history references, canonical identity review/merge/orphan lifecycle, and database/runtime failure-injection coverage. G-04 remains OPEN.


## 24. G-04 product lifecycle gap — soft deletion without update/restore authority (2026-11-20)

Additional source trace confirms the current merchant product lifecycle is incomplete:
- `deleteMerchantProduct` is an owner-scoped soft-delete write: it sets `status='paused'` and `deleted_at`, and rejects a second delete when `deleted_at` is already populated.
- Public catalog and merchant inventory read models exclude rows with non-NULL `deleted_at`.
- No merchant product update or restore server function was found in the inspected `commerce.functions.ts` exports. This is a scoped source inspection, not proof that no alternate write path exists elsewhere.
- Migration `0013_product_owner_immutable_after_orders.sql` protects merchant ownership after orders exist; it does not establish product restore, price/currency update snapshots, deletion retention or historical reference cleanup.

**Decision boundary:** do not add restore or destructive cleanup yet. Restore must explicitly define whether stock, status, canonical identity verification, active stockout routes and order history can be reinstated. Product edits must preserve existing order price/currency/precision snapshots and cannot rewrite historical order facts.

**State:** delete path SOURCE-INSPECTED; update/restore path NOT LOCATED in the inspected API module; retention and restoration invariants NOT DESIGNED/VERIFIED. G-04 remains OPEN.


## 25. G-04 merchant product editing — current-offer update with immutable order history (2026-11-20)

Added `updateMerchantProduct` as a merchant-owned, first-primary write path:
- The command accepts only product ID, title, description, category and positive EGP price. It does not accept owner, currency, currency precision, canonical identity, stock, status or deletion fields.
- The UPDATE is scoped to the authenticated merchant and excludes soft-deleted products. Currency and precision remain the existing EGP snapshot; stock continues to be changed only through the inventory authority.
- The handler reads the product back from first-primary and reports success only when owner, active record state, requested content, exact minor-unit price, EGP code and two-digit precision match.
- An ambiguous write is reconciled by exact readback. An unavailable or mismatching readback returns a controlled non-success response.
- Existing order commercial facts remain protected by migrations 0062/0098 and product/order currency precision by 0184. The edit changes only the current product offer; it does not update historical orders.

A static regression test asserts owner scoping, allowed columns and exclusion of currency/precision, canonical identity, stock and deletion mutations. Test authored but NOT EXECUTED.

**Remaining G-04:** no restore operation is introduced; soft-delete retention, canonical identity orphan/review/merge lifecycle and full DB failure-injection tests remain open. G-04 remains OPEN.


## 26. G-04 merchant dashboard product editor wiring (2026-11-20)

The merchant inventory UI now exposes the snapshot-safe edit command:
- Each product row can open a bounded edit form for title, category, EGP price and description.
- The UI does not offer currency, currency precision, canonical identity, stock or deleted-state editing. Stock remains on the separate restock workflow.
- The form submits through `updateMerchantProduct`; success closes the editor, refreshes the primary-backed dashboard and explains that existing order snapshots remain unchanged.
- A static UI regression assertion was added to `merchant-inventory-restock-ui.test.ts`; it has NOT been executed.

**State:** server command and dashboard wiring committed; no browser interaction test, Bun test, typecheck, build or exact-head CI pass is claimed. Restore remains unavailable by design pending explicit lifecycle rules.


## 27. G-04 merchant product soft-delete — ambiguous acknowledgement recovery (2026-11-20)

The `deleteMerchantProduct` command previously treated `meta.changes === 0` as the only outcome signal and returned success immediately after the write call. That could misclassify a lost acknowledgement or a concurrent delete. It now:
- Authenticates the merchant and performs a first-primary ownership/active-row preflight.
- Attempts an owner-scoped soft delete, setting `status='paused'` and `deleted_at` without physically removing the product.
- Reads the exact product back from first-primary and reports success only when the same owner/product is paused and has a durable deletion timestamp.
- Returns a controlled non-success response if preflight or readback is unavailable or the resulting state does not match. No blind retry instruction is given when outcome is uncertain.

The existing `merchant-product-primary-write.test.ts` now asserts the preflight/readback and fail-closed behavior. Test authored but NOT EXECUTED.

**Lifecycle boundary:** stockout route chains/hops and order snapshots are append-only and reference product IDs. Soft deletion preserves those rows but may affect a route's ability to progress; there is no explicit route cancellation/closure lifecycle established in the inspected schema. Do not physically purge product rows or introduce restore until route continuation/closure, retention, historical foreign-key and audit requirements are defined. G-04 remains OPEN.


## 28. G-04 canonical identity review — ambiguous batch reconciliation (2026-11-20)

The owner-only `reviewCanonicalProductIdentity` path previously returned an unconditional failure when `db.batch` threw. That was unsafe because a lost acknowledgement can follow a committed identity-state transition and audit event. The handler now:
- Keeps the existing protected `SWENETR_ADMIN_USER_ID` gate and first-primary session.
- Treats a thrown batch as an ambiguous acknowledgement, not proof of rollback.
- Reads the identity and the exact review event back from first-primary, matching event ID, identity ID, actor, previous status, requested new status and exact note.
- Reports success only when the current identity state equals the requested state, the verified timestamp agrees with the requested state, and exactly one matching audit event exists.
- Returns a controlled unresolved outcome if readback is unavailable or the exact state/event pair cannot be proven; the message instructs the operator to inspect the audit log before retrying.

A static assertion was added to `canonical-product-identity.test.ts`. It is authored but NOT EXECUTED. This does not establish identity merge, duplicate resolution, orphan retention or full reviewer lifecycle. G-04 remains OPEN.


## 29. G-04 canonical identity lifecycle — immutable specification and orphan visibility (2026-11-20)

Migration `0211_canonical_product_identity_lifecycle_guards.sql` establishes a conservative database boundary:
- Canonical specification fields and `canonical_key` cannot be edited in place. A corrected specification requires a new identity, preventing reinterpretation of existing product/order references.
- Physical deletion is blocked while any product, order or review event references the identity.
- The `canonical_product_identity_lifecycle` view exposes product, order and review-event reference counts and classifies identities as `historically_referenced`, `listing_referenced`, `reviewed_unreferenced` or `orphaned_unreferenced`.
- Existing unique `canonical_key` remains the duplicate-key prevention boundary. This migration does not merge identities, rewrite references, or delete orphan rows.

A focused static regression test was added at `tests/canonical-product-identity-lifecycle.test.ts`. It is authored but NOT EXECUTED. Migration replay, SQLite/D1 trigger behavior, typecheck/build and exact-head CI are NOT VERIFIED. The lifecycle view is an inventory aid, not a cleanup or merge authorization. G-04 remains OPEN.


## 30. G-04 protected canonical identity lifecycle inventory (2026-11-20)

Added `getCanonicalProductIdentityLifecycle` as a read-only reviewer endpoint:
- Requires the configured `SWENETR_ADMIN_USER_ID` actor and reads through `first-primary`; missing/mismatched reviewer identity fails closed.
- Returns at most 250 identity specification records, lifecycle reference counts and lifecycle classification, ordered to surface unreferenced rows first.
- Returns aggregate counts by lifecycle state separately.
- Does not expose customer contact/address or order-level details and does not mutate, merge, reassign or delete identities.
- Database/read failures return a controlled non-success response.

Static API regression tests were authored in `tests/canonical-product-identity-lifecycle-api.test.ts`; NOT EXECUTED. This is an inventory/triage surface only, not an identity merge or cleanup workflow. G-04 remains OPEN.


## 31. G-04 suspected duplicate identity evidence — no automatic merge (2026-11-20)

Added migration `0212_canonical_identity_duplicate_candidate_evidence.sql` and reviewer endpoint `submitCanonicalIdentityDuplicateCandidate`.
- Only the configured reviewer may submit a suspicion; both identity IDs must exist and must differ.
- The pair is stored in deterministic ID order with one unique record per pair and immutable reason/submitter evidence.
- Database triggers prohibit update and delete. The API never changes canonical identities, products, orders, verification status or route references.
- Re-submission does not overwrite the original evidence; exact readback is required before success is reported.

Static regression test `tests/canonical-identity-duplicate-candidate.test.ts` authored, NOT EXECUTED. This records a human suspicion only; it does not establish that the pair is truly duplicate and does not authorize merge. A separate independent adjudication and migration design is still required. G-04 remains OPEN.


## 32. Independent duplicate identity adjudication evidence (2026-11-20)

Added migration `0213_canonical_identity_duplicate_independent_adjudication.sql` and static test `tests/canonical-identity-duplicate-adjudication.test.ts`.
- Adjudication outcomes are constrained to `duplicate_confirmed`, `not_duplicate`, or `insufficient_evidence`.
- The database rejects an adjudicator whose user ID equals the original candidate submitter.
- Adjudication records are append-only; the review-queue view exposes the latest decision while retaining all evidence.
- An adjudication does not merge identities or rewrite products, orders, stockout routes, or historical snapshots.

**Boundary:** no adjudication API or UI is enabled yet. The current single configured admin identity is not sufficient to safely represent two-person review. A separately governed reviewer authorization/allowlist and its lifecycle must be designed before an endpoint can write adjudications. Static test authored, NOT EXECUTED; migration runtime NOT VERIFIED. G-04 remains OPEN.


## 33. Independent reviewer authorization and adjudication activation (2026-11-20)

Added migration `0214_canonical_identity_reviewer_authorization.sql`, API commands `setCanonicalIdentityReviewerAuthorization` and `adjudicateCanonicalProductIdentityDuplicate`, and static test `tests/canonical-identity-reviewer-authorization.test.ts`.
- Only the configured owner-admin can append grant/revoke events; self-grant is rejected.
- Reviewer authority is derived from the latest append-only event. Ordering uses SQLite `rowid` rather than second-resolution timestamps, avoiding ambiguous same-second event order.
- Database trigger independently requires active reviewer authority when an adjudication is inserted; a reviewer cannot adjudicate their own submitted candidate.
- Adjudication outcomes and rationale are appended and read back exactly. They do not merge identities or alter product/order references.

**Verification:** tests authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending. Owner-admin remains a single configured authority and reviewer identities must be explicitly provisioned. G-04 remains OPEN; no merge/reassignment workflow is enabled.


### 33.1 Referential-integrity hardening

Follow-up schema hardening adds foreign-key references from duplicate-candidate submitters, adjudicators, reviewer grantees and owner-admin grant actors to `users(id)`. Reviewer grants can no longer be recorded for nonexistent account IDs, and reviewer/adjudicator evidence remains tied to actual account records. Static assertions updated; tests remain NOT EXECUTED and migration runtime remains NOT VERIFIED.


## 34. Duplicate identity impact inventory (2026-11-20)

Added migration `0215_canonical_identity_duplicate_impact_inventory.sql`, API `getCanonicalProductIdentityDuplicateImpactQueue`, and test `tests/canonical-identity-duplicate-impact-inventory.test.ts`.
- Read-only view joins each candidate with both identities and their lifecycle projections.
- Exposes each side's canonical key, verification state, product/order reference counts, lifecycle state, and latest adjudication.
- Endpoint is limited to owner-admin or currently authorized independent reviewers; maximum 100 rows.
- Response excludes customer names, phone numbers, addresses, and email; no order-level PII is exposed.
- Summary counts pending, confirmed, rejected, and insufficient-evidence cases.

**Boundary:** this is impact assessment only. A confirmed duplicate does not merge or redirect identities; no product/order/route/commission snapshot is rewritten. Test authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending. G-04 remains OPEN.


## 35. Duplicate case disposition governance (2026-11-20)

Added `migrations/0216_canonical_identity_duplicate_disposition_governance.sql`, API `recordCanonicalIdentityDuplicateDisposition`, and `tests/canonical-identity-duplicate-disposition.test.ts`.
- A disposition is a separate append-only record after an adjudication: `close_no_change`, `request_more_evidence`, or `requires_separate_migration`.
- The disposition reviewer must be active and distinct from both the original submitter and the adjudicator.
- Database guard requires the exact latest adjudication for that candidate. A separate-migration referral is allowed only after `duplicate_confirmed`.
- API verifies the exact first-primary readback, including after an ambiguous insert acknowledgement.
- Case-state view exposes the latest disposition; it does not execute it.

**Hard boundary:** no identity merge, canonical-key rewrite, product/order reassignment, route rewrite, commission rewrite, or historical snapshot mutation. A migration referral is only a governance hand-off requiring a separately reviewed migration. Test authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending. G-04 remains OPEN.


## 36. Unified duplicate-case workflow read model (2026-11-20)

Extended `getCanonicalProductIdentityDuplicateImpactQueue` to join `canonical_product_identity_duplicate_case_state` and expose the latest independent disposition alongside identity impact and adjudication evidence. Summary now distinguishes awaiting adjudication, awaiting disposition, and referrals requiring a separately reviewed migration. The bounded 100-row limit and PII exclusions remain. This remains a read-only projection; no case disposition triggers data migration or identity merge. Test assertion added to `canonical-identity-duplicate-impact-inventory.test.ts`; test NOT EXECUTED; migration runtime NOT VERIFIED; CI pending.


## 37. Duplicate disposition idempotency (2026-11-20)

Added migration `0217_canonical_identity_duplicate_disposition_idempotency.sql` with a unique constraint on `adjudication_id`: one immutable disposition per adjudication. The disposition API now uses `ON CONFLICT(adjudication_id) DO NOTHING` and reads back by adjudication ID. An exact retry by the same reviewer with identical disposition/rationale returns the existing record; a different payload cannot overwrite it and requires a new adjudication. This prevents duplicate disposition rows after retries and preserves append-only evidence. Test authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending.


## 38. Duplicate-review write-path lost-ack reconciliation (2026-11-20)

Hardened the duplicate candidate submission, reviewer grant/revoke, and independent adjudication APIs. Each insert now continues to exact first-primary readback after an ambiguous write acknowledgement rather than immediately reporting failure. Candidate submission verifies the canonical pair, submitter, and original reason; authorization verifies immutable event ID, actor, action, and reason; adjudication verifies immutable ID, candidate, reviewer, outcome, and rationale. Added static assertions in the corresponding tests. These remain authored tests, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending.


## 39. Latest-adjudication disposition scope (2026-11-20)

Added migration `0218_canonical_identity_disposition_latest_adjudication_scope.sql` to rebuild the duplicate case-state view so a disposition is visible only when it references the candidate's current latest adjudication. A later adjudication therefore resets the case to awaiting disposition instead of incorrectly inheriting a previous disposition. Test assertion added; NOT EXECUTED. Migration runtime NOT VERIFIED; CI pending.


## 40. Confirmed duplicate identity — new-listing admission hold (2026-11-20)

Added migration `0219_canonical_identity_confirmed_duplicate_listing_hold.sql` and test `tests/canonical-identity-confirmed-duplicate-listing-hold.test.ts`.
- The latest independent adjudication outcome `duplicate_confirmed` blocks creation of NEW product listings that reference either identity in the candidate pair.
- Database triggers enforce the hold on product INSERT and on reassignment of an existing product to a held identity; the rule is not dependent on API-only checks.
- Existing product offers are not paused/deleted/rewritten. Existing orders, route snapshots, commission records, prices, and historical identity references are untouched.
- The admin impact queue exposes each side's new-listing admission state.
- This is a reversible-by-new-evidence admission restriction, not an identity merge. A future correction/release process requires separate adjudication and reviewed migration; no automatic release is provided.

**Verification:** test authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending. G-04 remains OPEN.


### 40.1 Listing admission integration test

Extended `tests/schema.test.ts` with an in-memory migration-chain scenario: create two identities, authorize two independent reviewers, submit a candidate, confirm duplicate, assert a new listing against either identity is rejected, verify a pre-existing listing remains present, then append a later `not_duplicate` adjudication and assert new listing admission is restored. This exercises the actual ordered migration chain when the test suite runs. Test is authored but NOT EXECUTED in this session.


## 41. Confirmed duplicate — stockout route admission hold (2026-11-20)

Added `migrations/0220_canonical_identity_duplicate_stockout_route_hold.sql`.
- New legacy stockout route attempts, normalized route chains, and route hops are rejected when their canonical identity is under the confirmed-duplicate admission hold.
- This closes a bypass where an existing active listing could otherwise seed a new stockout route after the identity pair was adjudicated as duplicate.
- Existing route attempts, chains, hops, order snapshots, orders, fulfillment evidence and financial records are not modified or deleted.
- Static coverage added to `canonical-identity-confirmed-duplicate-listing-hold.test.ts`; NOT EXECUTED. Migration runtime NOT VERIFIED; CI pending.


## 42. Duplicate identity financial exposure inventory (2026-11-20)

Added migration `0221_canonical_identity_duplicate_financial_impact_inventory.sql` and extended `getCanonicalProductIdentityDuplicateImpactQueue`.
- Read-only, PII-free per-candidate/per-identity aggregation: products, orders, commission allocations, gross sales, commission totals, Association pool, Association rewards, Association reserves, and Association Budget Surplus.
- Calculates the live-currency minor-unit Association amount not yet represented by rewards, reserves, or surplus. This is an exposure indicator, not a correcting journal entry or proof of settlement.
- TAHAWY exposure is represented by reward/surplus row counts only. No numeric coercion is applied to its precision-preserving decimal text.
- The endpoint returns the aggregates for both identities; no customer names, phone numbers, addresses, or email are selected.
- No financial rows are changed, no reserve is released, no surplus is posted, and no historical order is rewritten.

**Verification:** static tests authored, NOT EXECUTED; migration runtime NOT VERIFIED; CI pending. Any financial correction remains a separate approved append-only workflow. G-07 remains OPEN.


### 40.2 Merchant-facing admission check

`createProduct` now checks the existing canonical key against `canonical_product_identity_listing_admission` before constructing the D1 batch. A confirmed duplicate returns a specific fail-closed response; an admission read failure prevents creation. The database INSERT trigger remains authoritative against races between precheck and write. Static assertion added to `canonical-product-identity.test.ts`; NOT EXECUTED.


## 43. Confirmed duplicate Association financial hold (2026-11-20)

Added migration `0222_confirmed_duplicate_association_financial_hold.sql` and updated fulfillment allocation:
- Fulfillment reads the latest independent adjudication for the order's canonical identity. A latest `duplicate_confirmed` result excludes every merchant candidate from Association reward discovery and marks the Association pool as requiring review.
- Live-currency Association rewards and TAHAWY Association rewards are independently guarded again at their INSERT boundaries against the latest confirmed duplicate decision.
- Association live-currency Budget Surplus and TAHAWY Budget Surplus INSERTs are blocked for a confirmed-duplicate order. The application also prevents the no-eligible-merchants TAHAWY branch from posting surplus while identity is under review.
- Corrected the no-eligible TAHAWY surplus reason from unsupported `no_eligible_merchants` to schema-supported `confirmed_unearned`.
- Existing Association rewards and financial records are not rewritten. Existing reward remains held; no payout, reserve release, correction or identity merge is enabled.
- Added static Association fulfillment contract coverage and a SQLite migration-chain integration test proving new reward/surplus rejection and preservation of a pre-existing held reward.

**Verification:** tests authored, NOT EXECUTED. D1 migration runtime NOT VERIFIED; exact-head CI pending. G-04 and G-07 remain OPEN.


### 43.1 Unresolved adjudication outcome handling

Financial Association eligibility treats a candidate with no adjudication, `duplicate_confirmed`, and `insufficient_evidence` as unresolved holds. Only a latest `not_duplicate` adjudication clears the duplicate-review hold (subject to the identity remaining `verified`). This is deliberately distinct from listing admission: listing admission and financial entitlement both remain held while the candidate is unadjudicated or its latest outcome is `duplicate_confirmed` or `insufficient_evidence`; only a latest `not_duplicate` adjudication clears the hold, subject to canonical verification remaining valid. Database triggers and fulfillment query use the same two unresolved outcomes.


- Pending-evidence refinement: a submitted duplicate candidate is itself an unresolved review state before any adjudication exists. New listings, new stockout routes, Association rewards, and Association surplus remain blocked until the latest independent outcome is `not_duplicate`; pre-existing listings and financial facts remain untouched.


- Identity-integrity refinement: database-level Association surplus guards also reject orders with a missing canonical identity or an identity whose verification status is not `verified`. A verified identity with no unresolved duplicate candidate can still route genuinely unearned Association value to Budget Surplus. The TAHAWY no-eligible branch uses the existing schema-supported `confirmed_unearned` reason.


- Association reward guard alignment: both the live-currency reward ledger and TAHAWY reward ledger now reject a missing canonical identity, a non-`verified` identity, an unadjudicated duplicate candidate, or a latest `duplicate_confirmed` / `insufficient_evidence` outcome. The fulfillment SQL predicates were aligned with the same unresolved-outcome policy; database triggers remain the final write boundary. Existing reward rows remain immutable and payout remains disabled.


## 32. Currency-safe duplicate financial exposure — 2026-11-21

- Migration `0224_canonical_identity_duplicate_financial_currency_scope.sql` adds a per-candidate/per-identity currency-scope view. It counts distinct allocation currencies and exposes their identifiers without converting or combining amounts.
- The duplicate-impact API now returns each identity's currency count and currency list. It suppresses all minor-unit monetary totals when more than one currency is present; counts remain available. This prevents EGP minor units and any future foreign-currency minor units from being presented as one additive balance.
- Regression assertions were added for the scope view and the API's mixed-currency suppression. Tests are authored but NOT EXECUTED; SQL/D1 runtime acceptance remains NOT VERIFIED.
- This is a reporting-safety guard only. It does not alter allocations, rewards, reserves, surplus, historical orders, FX rates, or settlement behavior.
\n\n## 33. Allocation-grain Association ledger evidence — 2026-11-21\n\n- Added migration `0225_association_allocation_grain_ledger_evidence.sql`, a read-only view emitting source evidence rows per candidate, canonical identity, and commission allocation. It distinguishes the live-currency pool/reward/reserve/surplus from the exact-TAHAWY pool/reward/surplus.\n- The view does not SUM monetary values, cast TAHAWY text, or combine currency units. It exposes each source row's currency and original amount representation, plus the latest adjudication outcome. Reviewers can therefore reconcile each allocation in its native unit and inspect reward/reserve/surplus evidence without losing precision.\n- Candidate overlap remains intentionally repeated per case; the existing overlap count remains mandatory context. Do not add repeated case rows into a single identity balance.\n- A `not_duplicate` outcome is evidence in the read model only. It does not rewrite historical ledgers, release reserves, change reward states, or authorize payout.\n- Static regression test authored; NOT EXECUTED. Migration replay, D1 runtime, typecheck, lint, build, and CI acceptance remain NOT VERIFIED.\n\n- Added reviewer-only GET endpoint `getCanonicalIdentityAssociationLedgerEvidence`. It validates that the requested identity belongs to the candidate, reads from first-primary, returns at most 500 PII-free source rows, and marks truncation. It preserves native minor-unit versus TAHAWY-text representations and exposes no mutation operation.\n\n\n## 34. Association evidence lifecycle/provenance completion — 2026-11-21\n\n- Added migration `0226_association_ledger_evidence_state_and_provenance.sql`, replacing the 0225 read view with an expanded projection that preserves source status and reason for live rewards, reserves, surplus, TAHAWY rewards, and TAHAWY surplus.\n- Distinguishes live and TAHAWY pool snapshots (`pool_ceiling`) from ledger consumption rows. Adds the exact `commission_component_accruals` Association row as a paired TAHAWY pool-accrual projection; this row is evidence of the allocation snapshot, not an additional amount to sum with it.\n- The API returns status/reason/reconciliation role fields; the reviewer endpoint remains read-only, first-primary, bounded to 500 rows, and PII-minimized.\n- No amount aggregation, TAHAWY numeric coercion, reserve release, historical correction, or payout is introduced. Static tests authored only; NOT EXECUTED. D1 runtime and migration replay remain NOT VERIFIED.\n\n\n## 35. Exact per-allocation Association conservation — 2026-11-21\n\n- Extended `getCanonicalIdentityAssociationLedgerEvidence` to compute a bounded reconciliation per allocation from the native source rows. Live-currency pool, rewards, Association reserves, and Association Budget Surplus are represented in minor units and summed using BigInt after safe-integer validation.\n- TAHAWY pool, component accrual, rewards, and Association surplus remain decimal strings and are compared/summed using BigInt; no SQLite REAL, JavaScript Number conversion, or cross-currency arithmetic is used. The component accrual is checked against the pool snapshot, not added to it.\n- Results distinguish `balanced`, `unallocated`, `overallocated`, and missing pool snapshot; mixed currency rows are flagged. If the evidence exceeds the 500-row bound, reconciliation is withheld rather than returning partial totals.\n- This is a read-only diagnostic. It does not repair, release, reverse, or pay any entry. Static regression assertions authored, NOT EXECUTED; typecheck/build/D1/CI remain NOT VERIFIED.\n\n\n## 36. TAHAWY reversal-state admission guard — 2026-11-21\n\n- Added migration `0227_tahawy_association_reversal_insert_guards.sql`. It blocks inserting Association TAHAWY rewards or TAHAWY component accruals directly in `reversed` state, and blocks a component accrual's first transition to `reversed`. The existing paired Association reward update guard remains in force.\n- This closes a state-admission gap: update-only reversal guards do not prevent a caller from inserting a new row already reversed. No historical rows are changed and no compensation, reserve release, or payout is enabled.\n- Added static regression assertions; NOT EXECUTED. D1 migration replay/runtime, typecheck, build, and CI remain NOT VERIFIED.\n\n\n## 37. Association reconciliation semantic precision — 2026-11-21\n\n- Clarified that the reviewer endpoint computes gross append-only recorded-evidence totals against immutable allocation snapshots; it does not compute settlement balances or net reversals. Fields are now named `recordedMinor` / `recorded`, and result basis is explicitly `gross_append_only_recorded_facts_not_settlement_balance`.\n- Exposes allocation status and source-row status counts per allocation so reviewers can see pending/held/terminal state composition rather than interpreting gross totals as payable or net balances. State labels explicitly use `gross_recorded_*`.\n- This avoids implying that cancelled/reversed/released states have been netted or that the sum is a settlement-ready balance. No payout, reserve release, or reversal is enabled. Static assertions authored, NOT EXECUTED.\n\n\n## 38. Linked Budget Surplus correction scope disclosure — 2026-11-21\n\n- The Association gross-evidence endpoint now explicitly returns `correctionLedgerIncluded: false` and names `budget_surplus_effective_entries` as excluded. The linked correction ledger is currently defined on separate draft PR #78 and is not available in this branch's evidence view.\n- This prevents the Association evidence response from being misread as the correction-aware effective Budget Surplus balance. Until the correction schema and Association evidence view are integrated and jointly accepted, gross source rows remain diagnostic only.\n- Static assertion authored, NOT EXECUTED. No correction netting, balance mutation, payout or settlement is enabled.\n\n\n## 39. Reviewer-write retry idempotency — 2026-11-21\n\n- Added migration `0229_canonical_identity_review_write_idempotency.sql`: nullable historical-compatible `idempotency_key` columns and partial unique indexes for reviewer authorization events and duplicate adjudications. Historical rows remain unchanged with NULL keys.\n- Both write APIs now require a caller UUID key, read exact prior evidence before inserting, and resolve ambiguous insert acknowledgements by reading the same key from first-primary. Exact retries return the original event ID with `replayed=true`; key reuse with different actor/target/action/outcome/reason/rationale fails closed.\n- A retry after an unavailable readback must reuse the same key, preventing duplicate append-only decisions after a lost acknowledgement. Static assertions authored, NOT EXECUTED. Synthetic SQLite smoke test verified legacy NULL preservation and unique-key rejection; this is not D1 runtime acceptance.\n\n\n## 40. Concurrent reviewer retry receipt correctness — 2026-11-21\n\n- Refined migration-0229-backed reviewer authorization/adjudication retries: when concurrent identical requests race on one idempotency key, the losing request reads the winning immutable event and reports `replayed=true` by comparing the saved event ID with its locally generated candidate ID.\n- Duplicate adjudication now resolves an exact prior receipt before checking current reviewer authorization. This permits a previously authorized reviewer to retrieve the receipt for an already-committed identical decision after a later revocation, without permitting a new adjudication; new writes still require active reviewer authorization and the database trigger remains authoritative.\n- Conflicting payload reuse remains fail-closed. Static regression assertions authored, NOT EXECUTED.\n\n\n## 41. Reviewer authorization test crosswalk correction — 2026-11-21\n\n- Updated the dedicated reviewer-authorization test file to match migration 0229 and the caller-keyed idempotency implementation. Removed stale assertions for the superseded generated-ID-only readback path.\n- Added regression assertions for both nullable idempotency columns, both partial unique indexes, UUID validation, same-key readback, accurate replay receipts, and prior-receipt lookup before active-reviewer validation.\n- Tests remain authored, NOT EXECUTED.\n\n\n## 42. Canonical identity review transition idempotency — 2026-11-21\n\n- Added migration `0230_canonical_product_identity_review_event_idempotency.sql`: nullable historical-compatible `idempotency_key` on canonical identity review events and a partial unique index. Existing audit events remain unchanged.\n- `reviewCanonicalProductIdentity` now requires a caller UUID key, checks for an exact prior event before creating a new transition, writes the key atomically with the state update and audit event, and resolves ambiguous batch acknowledgements by first-primary readback using the same key. Concurrent identical requests return the original event receipt; conflicting reuse fails closed.\n- Readback relies on the immutable event proving the atomic state transition, rather than requiring the identity's current status still to equal this event's status (a later legitimate review may have superseded it). No duplicate review event is appended on retry.\n- Synthetic SQLite smoke test verified legacy NULL-key preservation and unique-key enforcement. Static regression test authored, NOT EXECUTED; D1 batch semantics remain unverified.\n\n\n## 43. Merchant product creation retry idempotency — 2026-11-21\n\n- Added migration `0231_product_creation_idempotency.sql`: nullable `products.creation_idempotency_key` with a partial unique index scoped to `owner_id`. Legacy products remain unchanged; the same opaque key may be used by different merchants without collision.\n- `createProduct` requires a UUID key, checks for an exact prior product before current duplicate-admission checks, writes the key in the same D1 batch as canonical identity/product creation, and reconciles ambiguous batch acknowledgements by merchant + key. Exact retries return the existing product; conflicting payload reuse fails closed.\n- Merchant dashboard keys are derived from the exact submitted payload, retained in memory and session storage across reloads after an ambiguous result, and cleared only after confirmed success. A changed payload receives a different key.\n- Synthetic SQLite smoke test verified legacy NULL preservation, per-merchant uniqueness, and cross-merchant key isolation. Static API/UI tests authored, NOT EXECUTED; D1 batch/runtime and browser tests remain NOT VERIFIED.\n\n\n## 44. Full product-creation payload binding — 2026-11-21\n\n- Added migration `0232_product_creation_payload_fingerprint.sql` with nullable `products.creation_payload_hash`. The API stores a SHA-256 fingerprint of the complete normalized creation request, including optional specification fields that may not produce a canonical identity when brand/model are absent.\n- Exact idempotent replay now requires both the stored product fields/canonical identity and the full payload fingerprint to match. The post-batch readback selects and verifies the fingerprint; this prevents a reused key with changed optional specs from being misclassified as the same creation.\n- Synthetic SQLite execution validated the product INSERT bind shape and readback projection against synthetic canonical identity/product tables. Static regression assertions authored, NOT EXECUTED; D1 acceptance remains unverified.\n\n\n## 45. Merchant product edit/delete retry receipts — 2026-11-21\n\n- Added migration `0233_merchant_product_mutation_idempotency.sql`: immutable `merchant_product_mutation_events`, merchant-scoped unique idempotency keys, mutation type, SHA-256 request fingerprint and result snapshot. Update/delete evidence cannot be updated or deleted.\n- `updateMerchantProduct` and `deleteMerchantProduct` now require caller UUID keys. Each mutation and its receipt are committed in one D1 batch; a receipt is inserted only when the guarded product UPDATE changed one row. First-primary readback resolves ambiguous acknowledgements. Exact retries return the original receipt; a key reused for another product, operation or payload fails closed.\n- Dashboard stores pending edit/delete keys in session storage and clears them only after confirmed success.\n- Synthetic SQLite transaction smoke test passed for edit receipt atomicity, soft-delete receipt atomicity, and immutable evidence guards. Static regression test authored, NOT EXECUTED; D1/runtime/browser/CI acceptance remains NOT VERIFIED.\n\n\n## 46. Restock retry continuity across reloads — 2026-11-21\n\n- Merchant dashboard now persists the existing restock idempotency key in session storage, scoped to the exact product + quantity request. It restores the same key after reload and clears it only after the API confirms the prior/new restock event.\n- This closes the UI continuity gap where an ambiguous response followed by a page reload could otherwise generate a fresh key and add stock twice. API/database restock idempotency remains the authoritative control.\n- Static assertion added, NOT EXECUTED; browser and D1 runtime behavior remain NOT VERIFIED.\n\n\n## 47. Stockout referral retry continuity — 2026-11-21\n\n- Dashboard now persists stockout-referral idempotency keys in session storage, scoped to the exact original product, receiving product and route-chain ID. A reload after an ambiguous response reuses the same key rather than generating a second reroute.\n- The key is removed only after the API confirms the route, its final status and both participant notifications. API-side exact-key readback remains authoritative; this change does not alter the maximum-three-hop route policy or merchant eligibility.\n- Static regression assertion added, NOT EXECUTED; browser/D1 runtime remains NOT VERIFIED.\n\n\n### Retry-key scope correction — 2026-11-21\n\n- Tightened the stockout referral retry key identity to the original-product / receiving-product pair, deliberately excluding the route-chain ID. For a first-hop request, the server creates the chain during the initial attempt; if its acknowledgement is lost and the page reloads, the recovered UI now finds the same key even though the chain ID is now visible. The API still validates a supplied chain ID against the stored route before replay.\n- Regression assertion updated to lock this behavior. Static test remains NOT EXECUTED; browser/D1 runtime remains NOT VERIFIED.\n\n- Regression assertion now also verifies that the client identity excludes the generated chain ID while the server still rejects a supplied chain ID that does not match the stored route. Static test authored, NOT EXECUTED.\n

## 48. Merchant-only TAHAWY aggregation claim boundary — 2026-11-21

A role-boundary gap was found in `recordMyTahawyAggregationChoice`: the handler authenticated the beneficiary and verified the held source entitlement, but did not require the account to be a merchant. That could allow a legacy or otherwise malformed customer-owned referral entitlement to be claimed into the TAHAWY aggregation book, contrary to the approved rule that customers are purchasers only and do not earn referral commission.

Implemented on this isolated control branch:
- Added an authenticated API guard requiring `actor.role === "merchant"` before any source read or claim write.
- Added migration `0234_tahawy_aggregation_claim_merchant_only.sql`, enforcing the same rule at the database INSERT boundary for every claim, including writes outside this API.
- Added a migration-chain regression in `tests/tahawy-aggregation-book.test.ts` proving a customer-owned source cannot create a claim, plus a source-contract regression in `tests/tahawy-aggregation-claim-readback.test.ts`.
- Ran a bounded in-memory SQLite smoke test against the new trigger: merchant claim accepted; customer claim rejected; no customer claim row persisted.

**Verification boundary:** the isolated SQLite trigger smoke test passed. The Bun migration-chain tests and full test suite have NOT been executed; D1 migration replay/runtime, typecheck, lint, build, browser acceptance and production behavior remain NOT VERIFIED. Exact code HEAD before this documentation-only update was `dd85981ea64f57d8ba97424afcb9b11f3291d899`; `ci/circleci: verify` was PENDING. No historical source entitlement, reward, TAHAWY balance, reserve, Budget Surplus entry or wallet was changed. No payout, issuance, conversion or settlement was enabled.


## 49. Merchant dashboard customer-contact data minimization — 2026-11-21

The merchant dashboard read model used `orders.*`, returning customer phone and delivery address even though the dashboard UI renders only the customer name, order ID, quantity, total, currency precision and status. This was an unnecessary exposure in the server response.

Implemented on the isolated control branch:
- Replaced the wildcard order projection in `getMerchantDashboardReadModel` with an explicit field allowlist for the current dashboard consumer.
- Removed `customer_phone` and `delivery_address` from the merchant dashboard order DTO, along with unused unit-price and open-ended index-signature fields.
- Preserved merchant ownership scoping and the customer name needed by the current order queue UI.
- Extended `tests/merchant-dashboard-queries.test.ts` to reject wildcard/contact-field projections and assert those fields are absent from returned rows.
- Ran a bounded in-memory SQLite query smoke test: the merchant-scoped row returned the required order fields and did not include customer phone/address; a mismatched merchant row was excluded by the join.

**Verification boundary:** the isolated SQLite query smoke test passed. Bun tests, typecheck, lint, build, D1 runtime and browser acceptance have NOT yet been executed for this change. The preceding code-only commit for the TAHAWY role guard had a successful exact-SHA CircleCI check; that result does not cover this later dashboard change. No customer data was changed, copied or disclosed. No production data or deployment was touched.


## 50. Stockout referral ceiling resets after verified restock — 2026-11-21

A lifecycle mismatch was found in `createStockoutReferral`: the maximum of three routes was counted across every historical route for the original product. That permanently blocked further referrals after the first three, even when the source merchant restocked and became eligible again under the approved rule.

Implemented on the isolated control branch:
- Scoped the route-count query to both `original_product_id` and the current `source_restock_epoch`.
- Preserved prior route rows and their audit evidence; no historical route is rewritten or deleted.
- Added a regression contract test proving the count uses the current restock epoch and binds the source epoch read from the primary session.

**Verification boundary:** code and regression test are committed; Bun tests and full CI for these latest commits have not yet been confirmed. No stock, order, route, commission, reward or wallet data was changed. This enables a fresh three-route window only when the existing restock-epoch mechanism advances; it does not weaken the three-prior-sales, exact-identity, in-stock receiver or three-route-per-epoch requirements.


## 51. Historical route lineage no longer blocks a renewed source restock epoch — 2026-11-21

A second lifecycle defect remained after scoping the three-route counter: the initial-chain guard rejected any product that had ever appeared as a root, source, or receiving product in any historical route chain. Consequently, a merchant could restock and later qualify again, but could still be blocked forever by the old lineage record.

Implemented on the isolated control branch:
- Replaced the all-history lineage lookup with a source-hop lookup scoped to the product's current `source_restock_epoch`.
- A product may begin a new route chain after its verified restock epoch advances; a second parallel chain in the same source epoch remains blocked.
- Preserved the active-chain continuation rule: when the product is the last receiving product in a chain with fewer than three hops, it must continue that chain rather than start a parallel route.
- Completed historical chains and old source epochs remain immutable and auditable without permanently disabling future eligibility.
- Added a regression contract covering both renewed source epochs and active incoming-chain continuity.
- Corrected the previous route-limit regression's endpoint boundary string so the test isolates the intended server handler rather than scanning the remainder of the source file.

**Verification boundary:** changes are committed; CI for the latest two commits is pending at the time of this note. The prior commit `1481e7b` had a successful CircleCI check. No production inventory, route history, orders, commissions or wallet balances were changed. New eligibility still requires the source product to be active, out of stock, verified, exactly identified and backed by at least three fulfilled sales; the receiver must remain a different eligible merchant with matching identity, available stock and three prior fulfilled sales.


### Restock route-chain renewal — exact-head CI verification — 2026-11-21
- CircleCI `ci/circleci: verify` completed successfully for code + regression-test commit `c6d2a33db299c4aa9713567780da45f190c2d6a0`.
- Verified the branch head matched PR #77's head at the time of the status read.
- This is CI evidence for that exact SHA only. No deployment, production migration, route mutation, financial settlement, or PR merge is implied.


### Restock lineage query SQLite regression — 2026-11-21
- Added a SQLite-backed regression that extracts and executes the exact lineage SQL from `createStockoutReferral`.
- It distinguishes an old source epoch from a renewed source epoch, confirms an active incoming chain blocks a parallel route independent of the receiver's next source epoch, and confirms a completed three-hop chain does not block future route creation.
- CircleCI `ci/circleci: verify` passed for test commit `1608a7e9e511818b0238e7a42321c8da8eb9043f`.
- This verifies the exact query fixture and repository CI at that SHA; it does not constitute a production migration or live inventory test.


### Cross-workstream integration boundary — PR #78 — 2026-11-21
- Compared the current execution branch with `feat/budget-surplus-linked-corrections-20261120`: the histories are diverged (current branch 374 commits ahead of the common base; PR #78 branch 130 commits ahead of that base and 374 behind current).
- The workstreams overlap in `src/lib/api/commerce.functions.ts`, `src/routes/dashboard.tsx`, `src/routes/developer.tsx`, and execution documentation. PR #78 currently reports `mergeable=false`.
- No rebase, cherry-pick, merge, conflict resolution, or branch rewrite was attempted. Its correction workflow remains separate and fail-closed; do not treat its changes as integrated into this branch.
- Current branch CI passed for documentation commit `9c2754bd559a05f508c964343c80d6e8f8a2d2f5`. PR #77 remains an open draft.

## 52. Budget Surplus linked-correction review checkpoint — 2026-11-21

Reviewed PR #78's migration 0209, correction workflow, server RPC boundaries, owner read model, and focused SQLite test source without changing the PR #78 branch.

- The schema defines immutable original entries and append-only request, approval, full-amount correction, and sequential audit records. Database guards bind a request to the exact original entry/allocation/amount/currency and fulfilled merchant order; require owner approval before execution; separate requester, approver, executor and auditor; and prevent duplicate correction of the same original entry.
- The effective-entry view offsets an original only when the latest audit decision is `verified`. An `exception` or missing audit leaves the original entry effective. The owner read model groups totals by currency, bucket and minor-unit precision rather than combining unlike currencies.
- Request and owner-approval RPCs are present. Execution and audit RPCs deliberately return `execution_disabled`; the correction-operations route is a shell, not an operational accounting console. The AI service-principal/delegation migration is persistence groundwork only and does not itself enable authenticated execution.
- Static review found no basis to enable execution or settlement. The workflow and migration have authored regression coverage, including exact request replay, approval lost-ack recovery, distinct actors, immutable audit history, exception/re-audit behavior and effective-view balance transitions. Those tests have NOT been executed in this session; D1 migration replay, typecheck, lint, build and browser acceptance remain NOT VERIFIED.
- Audit sequence uniqueness is enforced at the database boundary. A concurrent different-key re-audit that loses the same sequence fails closed; the caller must retry with its original idempotency key after the winning audit becomes visible. No balance mutation or duplicate audit is authorized by this conflict.
- PR #78 is still divergent: 130 commits ahead and 375 behind the current branch, with common base `4eea8fda4e8c42ca154cc49d77ff56d7dbdeec59`. Its exact head `1a2e537499435313fd7619257d9b9c687771878e` has CircleCI `pending`. PR #77's exact head `7ac107ce23622bfb9821bb1d273b9b5dcf6f9e90` has CircleCI `success`.
- No rebase, cherry-pick, merge, production migration, execution, payout, reserve release or settlement was performed. PR #78 remains a separate draft until divergence is reconciled and the full integration boundary is reviewed.

## 53. Budget Surplus correction retry receipt recovery — isolated PR #78 — 2026-11-21

A focused review found that `requestBudgetSurplusCorrection` checked the source order's current `fulfilled` status before looking up an existing idempotency receipt. That ordering could make an already-persisted request unrecoverable by exact retry if the original acknowledgement was lost and the order later moved to another lifecycle state.

Implemented only on PR #78's separate branch:
- Reordered the workflow to authenticate/validate the merchant payload, read the idempotency key, and return an exact immutable prior request before checking mutable source eligibility for a new request.
- Conflicting key reuse still fails closed; new requests still require the merchant's own fulfilled order and database-level exact source matching.
- Added a regression that persists the request, transitions the fixture order from `fulfilled` to `accepted`, retries the exact payload, and asserts the original receipt is returned with exactly one request row.
- CircleCI `ci/circleci: verify` passed for exact test HEAD `5263ca6c4df25bbff1656fff9039bea36145e8ca`. A subsequent documentation-only commit `3a0c3f8399da103c71257a0f803c0e17feab0f52` records the correction; its CI status must be checked independently.
- PR #78 remains separate and draft. After these commits, comparison with the current branch reports 132 commits ahead and 376 behind the common base `4eea8fda4e8c42ca154cc49d77ff56d7dbdeec59`; it remains `mergeable=false`.

No merge, rebase, cherry-pick, production migration, correction execution, payout, reserve release or settlement was performed. D1 production behavior remains NOT VERIFIED.

## 54. Budget Surplus approval idempotency-key collision guard — isolated PR #78 — 2026-11-21

A follow-up review found a classification gap in owner approval retries: because approval idempotency keys are globally unique, reusing a key already committed for a different correction request caused the database insert to fail, but the workflow's request-specific readback found no row and reported `unverified`. The persisted receipt actually proves a deterministic key conflict.

Implemented only on PR #78's separate branch:
- The owner decision workflow now reads an existing approval by idempotency key before attempting a new decision.
- An exact prior receipt for the same request, owner, decision and reason is returned as a replay; a key attached to another request or a different payload returns `idempotency_conflict`.
- Added a regression with two eligible source entries and two correction requests: after approving the first, reusing its approval key for the second is rejected and the second request remains pending.
- Updated the correction-ledger implementation note with the key-scope rule.
- Commits: workflow `ea517423d5e874616b4e31e1337316ca9e556c38`; regression `d9394dbac8f2fd0a9e986577991042aec5aa9ef6`; documentation `f9ed882ac093f9d46010d1497efbd58a81d21176`.
- CircleCI `ci/circleci: verify` passed for exact PR #78 HEAD `f9ed882ac093f9d46010d1497efbd58a81d21176`. This is repository CI evidence only; no independent local Bun run or production D1 acceptance is claimed.
- Latest comparison: PR #78 is 136 commits ahead and 377 behind `docs/execution-control-index-20261120`, with common base `4eea8fda4e8c42ca154cc49d77ff56d7dbdeec59`; GitHub still reports `mergeable=false`. PR #77 remains open/draft at `83a519eb209b986d2c534ca28fa0a60cc9ccd5c7`, with CircleCI success for that exact SHA.

No rebase, cherry-pick, merge, conflict resolution, production migration, correction execution, payout, reserve release or settlement was performed. Execution/audit RPCs remain fail-closed pending authenticated service-principal/delegation integration.

## 55. Service-credential revocation chronology guard — isolated PR #78 — 2026-11-21

Security review of migration 0210 found that credential revocation evidence was append-only and unique per credential, but the database did not prevent a revocation timestamp earlier than the referenced credential's creation time. Added `trg_ai_service_credential_revocation_binding`, which requires the revocation to reference an existing credential and `revoked_at >= created_at`. Added a regression test that attempts a timestamp strictly before credential creation and verifies the insert aborts without persisting a revocation row.

Implemented only on PR #78 branch:
- Migration commit: `24955b677b1d24e56301fcb31ecc4dfdf5706ea8`.
- Test commit: `09b3a6d8bcdc0dc81525c9112522fe9714149188` (also corrected the test fixture to use a genuinely earlier timestamp).
- Documentation commit: `c93fab47a2bbcfbf793a0a824f77d2d97f4eefc2`.
- CircleCI `ci/circleci: verify` passed for exact PR #78 HEAD `09b3a6d8bcdc0dc81525c9112522fe9714149188`; the later documentation-only HEAD is subject to its own status check.
- The guard does not implement credential provisioning/rotation, a dispatcher, delegation execution, or any financial capability.

No changes were transferred between PR branches; no rebase, cherry-pick, merge, deployment, production migration or financial operation was performed.

## 56. Service-principal status chronology guard — isolated PR #78 — 2026-11-21

Extended the append-only workload identity review: contiguous status sequence numbers did not prevent a later status event from carrying an earlier `occurred_at` timestamp. Migration 0210 now enforces nondecreasing event timestamps per principal. A regression test appends a suspended event one second before the existing active event and verifies rejection with no additional status row.

Implemented only on PR #78:
- Migration commit: `38a3a71b9eb167c0aaea8c7980f7123d973bd0a1`.
- Test commit: `7b7ef46bdeccf7af20eff7f856ee6a815777ef1d`.
- Implementation note: `5aab871d1ca5c6ca223b375917865ada7414e877`.
- Exact-head CircleCI `ci/circleci: verify` passed for PR #78 HEAD `5aab871d1ca5c6ca223b375917865ada7414e877`.
- PR #77 execution-index HEAD `073041bd151f039d3f0ae22067a90db51c2f06fe` has CircleCI success.

No branch integration, rebase, cherry-pick, merge, deployment, production migration, service-principal execution or financial operation was performed.

## 57. Strict timestamp validity for service-principal and delegation evidence — isolated PR #78 — 2026-11-21

A SQLite-specific edge case was found in the chronology guards: `julianday(invalid_text)` returns NULL, and a comparison against NULL does not evaluate to true. Therefore monotonicity alone did not reject malformed timestamp strings. Migration 0210 now explicitly requires valid SQLite date/time values for:
- service-principal status event `occurred_at`;
- credential `not_before`, `expires_at`, and `created_at`;
- credential revocation `revoked_at`;
- delegation grant `issued_at` and `expires_at`;
- delegation revocation `revoked_at`.

A regression test attempts malformed status-event, credential, and delegation-grant timestamps and checks that no corresponding rows persist. Test fixture was corrected to seed a single root task/principal pair before the three negative cases.

Implemented only on PR #78:
- Migration: `30335e768e00b85aa84e5f837e96c05b275522bb`.
- Test: `12b9dee333a6172d73ad335c734ecaeed8e0aa21`.
- Implementation note: `00f62c4106562abeaf51682a7b6831c7dbf58185`.
- Exact-head CI for this new test/migration change is pending; prior PR #78 HEAD `5aab871d1ca5c6ca223b375917865ada7414e877` passed CircleCI.
- PR #77 prior execution-index HEAD `64f2b7032a30c709926fcd16ad1abe58fa8a7c02` passed CircleCI; its latest documentation update must be checked independently.

No branch integration, production migration, service execution, correction execution, payout or settlement was performed.

## 58. Delegation scope JSON shape validation — isolated PR #78 — 2026-11-21

The V2 delegation-grant database guard now requires every capability identifier to be non-empty text and every resource scope member to be an object containing non-empty text `type`, `id`, and `tenantId` fields. Resource tenant binding and duplicate-resource rejection remain enforced. Missing JSON properties are rejected explicitly with `IS NOT` checks because SQLite JSON extraction returns NULL for absent properties and a `<>` comparison against NULL does not evaluate true.

Regression coverage attempts:
- resource object missing `tenantId`;
- scalar value in the resource array;
- whitespace-only capability identifier;
and verifies no grant row is persisted.

Changes remain isolated to PR #78:
- Migration guard: `014cb99110a9ac55ada4f1eb56b2fcb03234d286`, tightened missing-field handling in `3beb89bd9a4396c457ebdfa274e0221e2e84c6d6`.
- Regression test: `43c32a3567f54f7db817ebb8ff672b2170ddc41b`.
- PR #78 documentation: `b33ee1ef5d5c1faaf6b29eae9560a6f1506ede05`.
- Exact-head CircleCI verification is pending.

No merge, production migration, dispatcher activation, financial execution, payout, or settlement was performed.


## 59. Terminal task-state invalidation regression coverage for delegation — 2026-11-21

Extended the isolated PR #78 delegation lifecycle test coverage for the existing ai_active_delegation_grants read model. The new tests create a valid persisted grant, confirm it is active, then transition (a) the parent task to cancelled and (b) the child task to succeeded; each transition must immediately remove the grant from the active view. This verifies both ends of the task relationship fail closed when a task reaches a terminal state.

- Test-only commit on PR #78: 9fe257c71acf6599c0382c8afd9004187478bdea.
- Exact-head CircleCI status at the time of recording: pending; no pass is claimed.
- PR #78 remains open/draft and GitHub reports mergeable=false.
- PR #77 was open/draft at ea2b04ae70aa7c4bf94ea00f73ed92e4b250a68e; CircleCI ci/circleci: verify passed for that exact SHA before this documentation update.
- The tests do not add a dispatcher, lease, execution endpoint or financial capability. Runtime/D1 acceptance and authenticated dispatch remain unimplemented/unverified.

No branch integration, rebase, cherry-pick, merge, deployment, production migration, correction execution, payout, reserve release or settlement was performed.


## 60. Delegation revocation evidence binding regression — 2026-11-21

Added a PR #78 regression test for the existing delegation-revocation database guard. It verifies that a revocation row is rejected when its revocation reference differs from the immutable reference reserved by the grant, and when its timestamp predates grant issuance. Both rejected attempts must leave the revocation ledger empty and the grant visible as active; no invalid revocation evidence is persisted.

- Test commit on PR #78: a30a5021a938006b887ca25f0bc4c817930a60c4.
- Exact-head CircleCI status when recorded: pending; success is not claimed.
- This is database guard regression coverage only. It does not create a dispatcher, atomic execution lease, revocation/dispatch serialization protocol, or financial execution path.
- No merge, rebase, cherry-pick, deployment, production migration, correction execution, payout, reserve release or settlement was performed.


## 61. Revocation-versus-dispatch race boundary — 2026-11-21

Reviewed the current delegation persistence boundary for the time-of-check/time-of-use race between reading ai_active_delegation_grants and performing an external side effect. The current active-grant view correctly filters revoked/expired grants, inactive principals, stale parent versions and terminal task states, but a read from that view is not an execution lock and cannot by itself serialize a later external action against a concurrent revocation.

Required invariant before any future dispatcher is enabled: an execution claim/lease must be acquired through a single database write transaction that revalidates the full ancestor grant chain, current principal status, task identity/version/state, expiry, revocation evidence, tenant, capability and resource scope. Revocation and claim acquisition must contend on the same serialized write boundary. A dispatcher must revalidate/consume the claim immediately before side effects, use a stable idempotency key for downstream operations, and fail closed on uncertain transaction/acknowledgement outcomes. The exact crash/recovery semantics and treatment of already-claimed work require a separately reviewed policy decision; this note does not silently choose whether revocation cancels an in-flight external action.

Current state: no dispatcher, execution-lease schema, external side-effect adapter, or authenticated execute mode is implemented by this change set. No code path is authorized to infer execution permission from the active-grant view alone. This is an explicit safety boundary, not a completed execution feature.

Verification snapshot: PR #78 exact HEAD a30a5021a938006b887ca25f0bc4c817930a60c4 has CircleCI ci/circleci: verify success. PR #77 exact HEAD df7fa0b8f1384cbd0f27891787f36ffaf3f218df has CircleCI success and GitHub reported mergeable=true at inspection. PR #78 remains mergeable=false. The documentation update itself requires a new exact-head CI check.

No merge, rebase, cherry-pick, deployment, production migration, dispatcher activation, correction execution, payout, reserve release or settlement was performed.


## 62. Delegated-principal revocation regression — 2026-11-21

Added PR #78 regression coverage for revoking the workload principal at a nested delegation edge. The test builds a valid root and nested grant, confirms both are active, then appends a terminal revoked status event for the nested delegate principal. The active-grant view must retain the still-valid ancestor grant while excluding the nested grant. This verifies revocation is applied at the affected delegation edge without deleting historical grants or incorrectly removing an unaffected ancestor.

- Test commit on PR #78: ec21994d98d46d41bee28e0307a76e7c0fbe1428.
- Exact-head CircleCI status is pending until checked; no test pass is claimed in this entry.
- No dispatcher, execution lease, authenticated execute mode or external side-effect capability is introduced.
- No merge, deployment, production migration, correction execution, payout, reserve release or settlement was performed.


## 63. Restore controlling architecture priority — 2026-11-21

Reconciled the opening execution checkpoint in `docs/ARCHITECTURE-EXECUTION-ORDER.md` with the controlling comprehensive inventory dated 2026-11-18. The active queue is Phase A/B closure: canonical document/pointer and context/aggregate ownership reconciliation, followed by identity, authorization and commerce authority contracts. AI Mission DAG, policy-release, dispatcher, broad test-matrix, UI and integration expansion remain subordinate until those gates close.

The service-principal/delegation persistence work on PR #78 is an isolated experimental foundation; it does not replace or reorder the controlling Phase A–G plan. Its existing commits and tests remain preserved; no rollback or branch rewrite was performed.

- Architecture-plan update commit: `c34b16925d7fba82c26cbfae592f01458725a97c`.
- Exact-head CI for the documentation branch must be checked after this commit.
- No merge, rebase, cherry-pick, deployment, production migration or runtime activation was performed.


## 64. Architecture-plan pointer and branch metadata reconciliation — 2026-11-21

Updated the architecture execution plan's document header to identify `docs/execution-control-index-20261120` (PR #77) as the current documentation branch, and advanced its reconciliation date to 2026-11-21. The plan's opening checkpoint now explicitly directs work to Phase A/B closure and treats the prior review-branch SHA/compare data as historical evidence rather than current instructions.

- Metadata/checkpoint commit: `ab6a7add04019f93f6701849508ee4e70e902107`.
- PR #77 exact head at verification: `5aabe89cef5e2c71f3327d5065361f0bb560507a` before this metadata commit; current head must be checked separately.
- CI was pending on the immediately preceding SHA; no pass is claimed for this update.
- No implementation/runtime or schema changes were made.


## 65. Core gap-to-evidence matrix consolidated — 2026-11-21

Created `docs/SWENETR-CORE-GAP-TO-EVIDENCE-MATRIX-20261121.md` (SWN-ARCH-CORE-014), mapping G-01 through G-11 to existing source artifacts, domain owners, architecture contracts, test-source references, route/read-model surfaces and remaining acceptance proof. It explicitly distinguishes static source inspection, test-source presence, exact-SHA CI, runtime acceptance and authorization.

Updated:
- `docs/ARCHITECTURE-EXECUTION-ORDER.md` to link the matrix while preserving the 2026-11-18 comprehensive inventory as the controlling dependency order.
- `docs/EXECUTION-REGISTER.md` to identify the current documentation branch/PR separately from the historical architecture-source baseline and record the matrix.

Key closure findings preserved:
- The 38-export direct SQL/delegated-write inventory is not a complete repository writer closure; helper bodies, triggers, re-exports, dynamic SQL and DTO internals remain.
- Existing tests are evidence sources only until mapped to named invariants and exact writer/reader paths and executed on a known SHA/environment.
- The identity model remains primarily session + coarse account role + handler-specific ownership, not a completed multi-business membership/capability system.
- Product/offer/inventory, order/route, currency/financial lineage and read-model/UI mappings remain partial and must close in Phase A–E order.

Commits:
- Matrix: `4aa944abd82dde8f9a3b59b58d01f7e2522cc971`.
- Architecture-plan pointer: `dcb8b52cb8df1faffb504ee327c78559cf2a0c66`.
- Execution-register reconciliation: `c82c0bd8e9ec4df25cc8f53b58174e1baed34e0b`.

Documentation only. No runtime code, tests, schema, migrations, financial rules, UI behavior or role model changed. No merge, rebase, cherry-pick, deployment, production migration, AI dispatch, payout, reserve release or settlement was performed.


## 66. Current server-export surface refresh — 2026-11-21

A static scan of current documentation-branch source `src/lib/api/commerce.functions.ts` found 46 `createServerFn` exports in blob `4f6d42f077bdc379474f989b5b65cc43b5ee8303`, compared with the historical 38-export inventory tied to blob `2d787526d320582e9b404977b825fc8c76ab94d2`.

Eight added exports were identified and classified in the refreshed actor-authorization and direct-SQL/delegated-write map addenda. Key finding: canonical-identity reviewer APIs exist in the server layer, but no route/component consumer was found in the inspected developer/dashboard routes. The reviewer journey is therefore backend-only in the inspected UI and remains open. `updateMerchantProduct` is the only one of the eight additions found imported by the inspected product routes.

Commits:
- Actor/authorization refresh: `00a92af1918f24e68c7e8f925ac622d8d1cc7d4c`.
- Direct SQL/delegated-write refresh: `a7ae790401aba603f2d5b621596c5f001f6f0aa2`.
- Core matrix current-source addendum: `b01434553fe2435793435249e8f79c80379cd717`.
- Execution-register note: `b9adcf4b5f940d265607699e0edc482afb509362`.

This is static inspection only. It does not prove route-tree reachability, all authorization predicates, helper/trigger SQL closure, tests run, D1 runtime behavior or reviewer UI acceptance. No runtime code, schema, financial behavior, reviewer grant, duplicate merge, UI exposure, deployment or release was performed.


## 67. Canonical identity reviewer route-consumer scan — 2026-11-21

Extended the UI consumer check from the developer/dashboard files to every route source listed by the checked-in `src/routeTree.gen.ts` (13 paths) plus `src/routes/developer.tsx`. None imports or calls the seven canonical-identity reviewer endpoints. The `build` and `typecheck` scripts run `tsr generate`, therefore the checked-in route tree is not treated as final reachability proof; this is a route-source consumer finding only. A dedicated reviewer UI journey remains open.

The merchant mutation `updateMerchantProduct` is imported by `src/routes/dashboard.tsx`; its current server handler fixes currency to EGP and derives precision server-side, which remains a policy/source contract to verify before broadening.

- Core matrix refinement commit: `935833680be651e9621deea6a78728181d74fb87`.
- Actor map route-scan refinement commit: `e91bd346fc0e9a13d3fab076cd4a9e218146fdd5`.
- No UI, route, source, schema or policy changes were made.


## 68. Canonical governance document pointer reconciliation — 2026-11-21

Reconciled two cumulative governance documents with the active execution/evidence pointers:
- `docs/ERROR-TRIAGE.md` now labels its 2026-10-28 branch/head/status rows as historical snapshots and directs current branch/CI/priority lookup to the execution-control index and current gap matrix.
- `docs/SWENETR-MASTER-PLAN.md` now links the current execution-control index, controlling Phase A–G inventory, G-01–G-11 gap matrix, architecture execution order, execution register and error triage. It reiterates the existing no-public-release authorization boundary.

Commits:
- Error-triage pointer reconciliation: `d290287b813ef6dea4f3b529e865b273f4905dce`.
- Master-plan current evidence pointer: `bb1197d560fe8d8c31099245c013b3fc8a79ac94`.

No historical decisions or milestone dates were deleted or rewritten. No runtime, source, schema, financial or UI behavior was changed.


## 69. Canonical identity review migration linkage scan — 2026-11-21

Statically inspected migrations 0211–0227 and 0229–0234 on the current documentation branch and linked their schema objects to the 46-export source refresh. The migration sequence adds canonical identity lifecycle protection, duplicate candidate/adjudication/reviewer/disposition evidence, listing and stockout-route holds, duplicate financial impact/currency scoping, Association ledger evidence, reversal guards, product creation/update idempotency and merchant-only TAHAWY claim enforcement.

The consolidated migration-to-endpoint/acceptance map is in Section 6 of `SWENETR-CORE-GAP-TO-EVIDENCE-MATRIX-20261121.md`. The critical boundary remains: duplicate adjudication and disposition are evidence/process controls, not merge or financial correction commands. Confirmed/unresolved duplicate cases guard new listing/route/Association writes; historical product/order/financial facts are not rewritten by these migrations.

- Matrix migration-linkage update: `2cda414278436213ad0ca5cae810872845863eee`.
- Static SQL inspection only; no migration replay, local D1, hosted D1, or runtime test was performed.
- No product merge, listing reassignment, financial backfill, reserve movement, payout, or deployment was performed.


## 70. Architecture decision index established — 2026-11-21

Created `docs/SWENETR-ARCHITECTURE-DECISION-INDEX-20261121.md` (SWN-GOV-ADR-001). It distinguishes:
- explicit owner-approved decisions;
- designed architecture baselines that still require owner review before contract freeze;
- unresolved decisions that must not be inferred or implemented;
- superseded historical rules; and
- blocked/not-authorized implementation or activation.

The index preserves the official 2026-10-01 milestone, 2.5% gross-sale commission and 50/20/20/10 split, separate financial books, TAHAWY restrictions and explicit no-public-release guard. It records unresolved choices for business membership, supplier operating model, multi-seller orders, Route/Fulfillment aggregate boundaries, retention and in-flight revocation semantics.

Linked from:
- `docs/ARCHITECTURE-EXECUTION-ORDER.md`
- `docs/SWENETR-MASTER-PLAN.md`
- `docs/EXECUTION-REGISTER.md`

Commit SHAs:
- Decision index: `cca543f0ecc5eebe1b4978d6a6847d46b611810c`.
- Architecture execution plan link: `e93d16369a1e6dfe063e927a0c72ca56d9f888e0`.
- Master plan link: `bba85c24db73579b180ecc9d7008496fc37ee0e1`.
- Execution register link: `45b64d26b370e246cc86deae5a0a9965f60ee524`.

This is a governance consolidation only. It does not approve the baseline contracts, resolve open owner decisions, or authorize code, schema, financial, AI execution, deployment or release changes.


## 71. Full 46-export declaration inventory recorded — 2026-11-21

Added a complete ordered 46-export/method/high-level actor-class inventory to Section 4 of `SWENETR-38-SERVER-EXPORT-ACTOR-AUTHORIZATION-MATRIX-20261118.md`, tied to current source blob `4f6d42f077bdc379474f989b5b65cc43b5ee8303`. The historical 38-row source-line matrix is preserved as a dated baseline; current line numbers and full row-level authorization predicates must be refreshed before extraction or policy-engine work.

- Inventory commit: `7491c2d98fd20072df2f01abaf9bfd6406bb2824`.
- The inventory explicitly labels public, session, merchant, customer, supplier, owner/admin, active-reviewer and AI-preflight access classes.
- It is not proof of route registration, full SQL/trigger/helper coverage, DTO privacy or runtime authorization acceptance.
- No code, route, schema, policy, reviewer grant or financial behavior changed.


## 72. Identity-review test-source mapping completed — 2026-11-21

Read the current identity-review test sources and linked them to the new endpoint/migration surfaces in the core gap matrix:
- lifecycle API protection/read minimization;
- duplicate candidate append-only evidence and ambiguous-ack readback;
- owner-admin reviewer grants/revocations and active-reviewer DB enforcement;
- independent adjudication and latest-case projection;
- bounded PII-free impact queue and allocation-grain Association evidence, including exact live/TAHAWY arithmetic and multi-currency suppression;
- separate disposition reviewer, latest-adjudication scope and one disposition per adjudication.

The exact test-source names and covered invariants are recorded in Section 6 of `SWENETR-CORE-GAP-TO-EVIDENCE-MATRIX-20261121.md`. Test source exists; no separate local execution is claimed. Exact PR #77 CI must be checked against the final HEAD.


## 73. Current 46-export source line index added — 2026-11-21

Added Section 5 to the server-export actor/authorization matrix with the current line number, export name, HTTP method and high-level actor class for all 46 handlers in source blob `4f6d42f077bdc379474f989b5b65cc43b5ee8303`.

- Commit: `476443e1a32b6a9451d8c6facd681700d6e246b6`.
- This replaces stale line-number navigation for the exact current source blob only.
- The matrix explicitly warns that line numbers and actor classes do not prove transitive helper authorization, generated route reachability, DTO privacy or runtime acceptance.
- No code, route, schema, role, financial or AI execution behavior changed.


## 74. Duplicate-review hold predicate/message reconciliation — 2026-11-21

## 75. Canonical identity review workspace implementation — 2026-11-21

Added an owner/reviewer-gated file route `/admin/product-identity-review` using the existing server contracts for identity lifecycle, duplicate candidate intake, reviewer authorization, independent adjudication, separate disposition, impact queue and Association source evidence. Added an owner-admin-only reviewer roster endpoint that returns the latest append-only authorization event per reviewer account. Linked the workspace from the AI task center and admin approvals page.

Commits:
- Workspace route: `3119adf755708a319e8849f18d417021d1bd7958`.
- Route cleanup: `cafcd29f7406be07fd77f9cc7a4152862f28d81b`.
- Reviewer roster endpoint: `cfe382b01e8bd1b54696e8ff6869d7e7385d386f`.
- Reviewer roster UI: `b8572b2e8ddba77d3da269286af848c0c0649746`.
- Workspace regression test: `06f7888b4e70a6884cb9628ee0d8d3f04be6b12f`; roster assertion update: `d5fe2a6c5d2eab141124757434eb2ae7974fbf8f`.
- Navigation links: `f149ecb6f1404479bb646d7e9dac31721b127a1f`, `3bb689ed210af086266277e70b9a029d267831b4`.
- 47-export actor/line inventory refresh: `984e5b555b9f0fd9170a0ad3b8402ec3026c8d36`.

The route's owner-only forms are rendered only when the owner-only lifecycle endpoint succeeds; reviewer queue/evidence and independent reviewer actions still rely on server-side authorization. Grant/adjudication idempotency keys are retained for ambiguous acknowledgement retries. No merge, reassignment, financial write, settlement or payout capability was added.

Status at documentation time: authored source/tests only. Exact-HEAD CI, TypeScript/build, generated route registration, browser behavior, and Worker/D1 integration remain pending verification.

Cross-checked migrations 0219/0220 against the current test source. The shared listing-admission view blocks new listing/reassignment and stockout-route inserts for unadjudicated candidates, latest `duplicate_confirmed`, and latest `insufficient_evidence`; a latest `not_duplicate` adjudication releases the hold. Historical listings/orders/routes/financial snapshots are not automatically rewritten.

Found a wording mismatch: migration 0220 comments and abort messages say “confirmed duplicate hold,” while its shared-view predicate also blocks unadjudicated and insufficient-evidence cases. The test names this correctly as an unresolved-review hold. Recorded in the core matrix. Existing migration 0220 was not rewritten; any message correction requires a separate forward migration and regression test.

- Matrix note commit: `3e3c4392d184d9e5ad78084e7b1191aa9f61c4b5`.
- Static SQL/test-source inspection only; no D1 replay or test execution.


## 76. Reviewer roster and follow-up adjudication hardening — 2026-11-21

Added owner-admin reviewer roster readback from the latest immutable grant/revoke event per account and exposed it in the identity-review workspace. A completed disposition now permits a later append-only follow-up adjudication, while the current adjudication must receive its own separate disposition before the case can be closed again.

- Reviewer roster endpoint: `cfe382b01e8bd1b54696e8ff6869d7e7385d386f`.
- Reviewer roster UI: `b8572b2e8ddba77d3da269286af848c0c0649746`.
- Follow-up adjudication UI: `789f6cf2fe2067236f7d6f564a7753bf85810973`.
- Regression test additions: `d5fe2a6c5d2eab141124757434eb2ae7974fbf8f`, `02731eef14760d56af0cd2b7d939dd42515e0a9b`.

The endpoint uses the same latest-event ordering as the active-reviewer view and returns at most 100 reviewer accounts. The then-current 47-export inventory was recorded in the authorization matrix and has since been superseded by the 48-export inventory. No authorization policy, historical evidence, product/order references or financial state was changed.


## 77. Reviewer roster read-model security regression strengthened — 2026-11-21

## 78. Identity-review workspace exact-HEAD CI acceptance — 2026-11-21

CircleCI `ci/circleci: verify` reports **success** for PR #77 HEAD `2e93f358fcbb28628fc71363fda22912b6259979`. GitHub reports PR #77 open and mergeable at the time of this check.

This verifies the repository's configured CircleCI job for that exact HEAD, including the newly added identity-review route and regression source as included in the commit graph. It does not independently prove hosted D1 state, production route deployment, browser-level manual interaction or external financial behavior. No merge or deployment was performed.

Extended the identity-review route test to assert that the reviewer roster endpoint:
- explicitly enforces the configured owner-admin identity;
- is read-only (no INSERT/UPDATE/DELETE statement);
- excludes email, phone and address fields;
- returns the latest event per reviewer using the same rowid ordering as the active-reviewer view; and
- caps the result at 100 reviewer accounts.

The test regex boundaries were corrected in a follow-up test-only commit. Latest test commit: `4a3a2eb6fcda8b10c030dfc9f1d1fea06f98fcea`. This remains authored test coverage until exact-HEAD CI confirms it.


## 79. Complete duplicate-case history read model and UI — 2026-11-21

Added `getCanonicalProductIdentityDuplicateCaseHistory`, an owner/active-reviewer-only, case-scoped read model that returns the immutable candidate record plus adjudication and disposition histories in append order. Each history ledger is bounded to 100 rows and reports truncation explicitly. It returns no email, phone or address fields and performs no writes.

Connected the endpoint to `/admin/product-identity-review` with a full-history panel showing the original submission, every adjudication and its reviewer/rationale, and every disposition linked to its adjudication. The UI explicitly labels the history as evidence only; it cannot merge identities or alter products, orders or balances.

- History API commit: `91fec1e2d9a367c6d1934dad52d66aa91dc12c33`.
- History UI commit: `20564ba7767643ad53bcc482aab3aa50059255d2`.
- Regression test commit: `34a5615cf83860dd58e5f66cacf1f43fae7db05c`.
- Updated 48-export inventory commit: `abdd81dbce21902a3fc875b34da845d9b1d5e68a`.
- Updated decision index: `eb0acb946623b258979dd95af81f6cac20d77f74`.
- Updated core gap matrix and historical reviewer-journey reconciliation: `dbdb912b21722a7cbb58ce03e993e22379bdea35`, `60a16ece9c64c26459e6f436b5c1829d7643bf06`.
- Updated execution register: `2f51e3116877513134bac5be746157e6538c6aed`.

These new source/test commits have not yet been verified by CircleCI on their exact HEAD. The previously successful route-containing SHA remains `2e93f358fcbb28628fc71363fda22912b6259979`; this newer history feature must not be described as CI-passed until its exact current PR #77 HEAD reports success.


## 80. Case-history window and source-map refresh — 2026-11-21

Refined the duplicate-case history read model to return the **latest 100** adjudications and latest 100 dispositions per case, presented in chronological order within each returned window. This avoids a bounded history panel silently showing only the oldest records when a case grows beyond the cap; the total counts and `truncated` flag remain explicit. The original candidate submission is always returned separately.

- Latest-window SQL change: `47153459267260b11ab77ab5a538be56d4b24ce4`.
- Latest-window regression assertion: `687e388ddb7f3814e2618586bfee4c073f713e1c`.
- History panel now displays both canonical identity IDs: `d7c81ab82654b4e45a22779485ee065de0714e87`.
- Refreshed 48-export source/line map for source blob `ffe42ff3c5a36f2854548d0ae73f2cbb47f19e70`: `4a2b98cbf296a123aa3c75fa5168dfb54926b126`.
- Refreshed decision index, core matrix and execution register source pointers: `9cfe9a0872795fd3070479b51b5a805c86efd902`, `91dbf9e0289ccbff0fc9cb3dc17f19560a286714`, `688615807392ec0352537a1707ea3ff6291425ab`.

The current history implementation and regression tests are included in PR #77 HEAD `479ba31afae0786d9918899c70fa7e6a59c07a7e`; CircleCI `ci/circleci: verify` reports **success** for that exact SHA, and GitHub reports the PR open and mergeable at the time of verification. This verifies the configured CI job only; it does not establish hosted D1 migration replay, production deployment or manual browser acceptance.


## 81. Merchant inventory restock-epoch read model surfaced in workspace — 2026-11-21

Extended the merchant dashboard product read model with the latest restock epoch, event kind and event timestamp for the merchant + canonical-product identity scope. The query uses the same scope as migration 0172 and `INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL`; it selects the latest append-only event by rowid, while retaining the dashboard's merchant-owned, non-deleted product filter. The merchant inventory UI now labels the shared canonical identity epoch and distinguishes a zero-to-positive restock-epoch start from an ordinary positive-stock replenishment.

Regression coverage was added to the existing SQLite-backed `tests/merchant-dashboard-queries.test.ts`: a newer event on a deleted duplicate listing in the same merchant/canonical identity group must be reflected on the remaining active listing, while a newer event from another merchant must not leak into that read model. `tests/merchant-inventory-restock-ui.test.ts` verifies the UI labels and fields.

- Read-model implementation: `06d78c1fbf2e40e1c3d03a2746622cfebf8fc728`.
- Inventory UI: `03dd013819abf446d32216957b5280acc1f6f624`.
- SQLite read-model regression: `7c687d44f571ac469006442e676e8d44b0c2deff`.
- UI regression: `01d41e92ca37636abe43225a17796c70e317c155`; follow-up scope-label correction and linked/unlinked UI assertion: `5bd3025b36f82a15685b2251b98ebe80ddd1e8f9`, `2090baf2873d7531c274f7d080636c12d71f718a`.
- Removed redundant static-only test after folding coverage into the existing SQLite suite: `b087b939f4fc8eded418b96e1ee161e31900f5cb`.

At the time of this entry, CircleCI verification for the latest PR #77 HEAD is pending. No schema migration or write-path behavior was changed; this is a read-model/UI projection of existing append-only restock evidence. Hosted D1 and browser acceptance remain separate.


## 82. Isolate restock history for listings without canonical identity — 2026-11-21

A focused review of section 81 found a null-identity grouping defect: SQL `IS p.canonical_product_id` treats every unlinked listing owned by the same merchant as one null-key group. That could expose one unlinked listing's restock epoch on another listing. Corrected all three dashboard projections so verified/canonical listings share history by merchant + canonical identity, while listings without a canonical identity read only their own `product_id` event history.

Expanded the existing SQLite dashboard regression fixture with two unlinked listings and distinct restock events (epochs 1 and 4), asserting each listing receives only its own event. The test also asserts the dashboard product count includes both active unlinked listings. No schema or mutation behavior changed.

- Query isolation fix: `be0a9da04c35e0d7d67b2c3d3c8148be27ca1f41`.
- SQLite regression: `57fc55363a0a748745c6b75906bb204e58a587fe`, with stats expectation correction in `fa3ac874b8b27d4bb7ae1e8fe4bc70f71db008fa`.
- Exact latest PR #77 HEAD CI status must be recorded only after CircleCI returns a terminal result. No merge, deploy, or hosted D1/browser acceptance is implied.


## 83. Stockout candidate discovery aligned with current restock epoch — 2026-11-21

The merchant candidate-list endpoint had drifted from the authoritative `createStockoutReferral` guard: it treated any historical participation in a route as a permanent block and counted all prior origin routes, even after a later verified restock epoch. This contradicted the existing route-hop epoch snapshot model and prevented the UI from presenting valid candidates when eligibility resumed after restock.

Aligned candidate discovery with the create endpoint:
- Count the three-origin-route cap only for the current source restock epoch.
- Block a new chain when the product is already a source in that same epoch.
- Block a parallel chain when the product is the last receiver of an active chain with fewer than three hops, requiring continuation of that chain.
- Do not let a completed historical chain or an older source epoch permanently suppress a new eligible epoch.
- Retain receiver requirements: active in-stock verified-canonical product, different merchant, and at least three fulfilled sales; existing chain participants remain excluded.

Added a regression contract in `tests/stockout-referral-eligibility.test.ts` to ensure candidate discovery carries the current epoch into both route-count and lineage checks and no longer applies the blanket all-history lineage predicate.

- Candidate query/guard correction: `8e97c9663bc18e3a80c3a944c7db19e2e4b97d54`.
- Regression contract and boundary correction: `1c3d61601cdefe4eb5511f9ee6289cc299c33b52`, `4818523d89c5c975b371eeedb3019cde1d212dd8`.
- Exact latest PR #77 HEAD CI remains pending at the time of this entry; no route write, financial, or payout behavior was changed.


## 84. Exact-head CI verification for inventory and stockout epoch corrections — 2026-11-21

CircleCI `ci/circleci: verify` reports **success** for PR #77 exact HEAD `11ff5a549b702483af58e2b3e227a3a118c3151a`. This SHA includes sections 81–83: merchant restock-epoch dashboard visibility, isolation of unlinked listing restock histories, and stockout candidate discovery aligned to the current restock epoch. GitHub reports PR #77 open and mergeable at this check.

This is evidence for the configured CI job only. Hosted D1 migration replay and browser-level acceptance remain unverified. No merge, deployment, or financial execution was performed.


## 85. Active stockout lineage now checks the receiving merchant as well as product — 2026-11-21

The create-route guard and candidate-discovery guard now use the same active-incoming-chain identity: both the last receiving product ID and receiving merchant ID must match the current actor. This is a defensive consistency check around the immutable product-owner relationship and prevents a malformed or inconsistent hop from being treated as the current merchant's continuation point.

Updated the lineage SQLite regression fixture to include receiving merchant IDs and an explicit active two-hop incoming chain, alongside historical source epochs and a completed chain. The regression now exercises the merchant-bound guard rather than relying on an incomplete fixture.

- Create-route guard: `2b6dd4f0e267ba3846b4a9c0376af6506efd5d52`.
- Test guard and SQLite fixture: `7984fec332ca73cfa952d72750815c424f96646d`, `992d6cd98e9024f9fe2ab4483ad9085ce04afed3`.
- CI on the exact latest PR #77 HEAD is pending; no financial or route write semantics changed.


## 86. Exact-head CI verification after stockout lineage hardening — 2026-11-21

CircleCI `ci/circleci: verify` reports **success** on PR #77 exact HEAD `66da8f321da098bd29c44b990bed93a0c264ef2ad`. The verified SHA includes the current-restock-epoch candidate-discovery correction, merchant-bound active-lineage guard, updated SQLite lineage fixture, and execution documentation. GitHub reports PR #77 open and mergeable at this verification.

An earlier CircleCI attempt on this same SHA reported failure; subsequent checks for the same SHA completed successfully and the combined status is now success. This is the current final CI state, not a claim that the failed attempt never occurred. Hosted D1 and browser acceptance remain unverified; no merge, deployment, or financial execution occurred.


## 87. Database-level restock-epoch compatibility gap identified — 2026-11-21

A cross-layer review of stockout routing found that the application-level current-epoch logic is not yet fully supported by the historical database constraints. The mismatch is concrete:

- Migration 0108 defines UNIQUE (original_product_id, attempt_no) without a restock-epoch dimension.
- Migration 0109's trg_stockout_route_sequential_attempt compares attempt_no with the count of all historical routes for the original product and rejects any receiving merchant already used by that product, also across all history.
- Migration 0147 adds a unique index on stockout_route_chains(root_product_id) and rejects products that participated in any prior chain when creating a new chain or hop. These guards are not scoped to a restock epoch.
- Migration 0173 adds source_restock_epoch snapshots and validates that new route rows use the current durable source epoch.
- Migration 0174 adds the three-entitlement cap by beneficiary merchant + canonical product + restock epoch, but it does not replace the global route-attempt uniqueness, sequential-attempt trigger, receiver-history exclusion, or global product-chain exclusivity.

The current createStockoutReferral preflight and listStockoutReferralCandidates count attempts within the current source restock epoch. Consequently, after a restock, the application can calculate a fresh attempt number and expose candidates while the older database constraints can still reject the route or chain. This is a correctness gap between the UI/API admission model and the authoritative D1 write boundary.

Evidence inspected on PR #77 branch docs/execution-control-index-20261120:
- API source blob: acf25cc3d7aa6186d7aa1574d55b2f0f3426a91c.
- Migration 0108: 28d2269a9e87a42cb5f46a650054216fddedaff8.
- Migration 0109: 3e26154e77bf21da03765bcef29db3895808a55a.
- Migration 0147: 8522fb9161f5966833c9e1af15a8a6e5f81e7cdd.
- Migration 0173: 97365bb4241bd0cfaec996c8ef624900fd49a5d7.
- Migration 0174: b063208608067a0a0b2c1a6334e7cff4903f7f95.
- Existing stockout regression test blob: af9877d4569f1ab6158f40fa00d6ef6059673da8.

No schema or application code was changed for this finding. Do not describe restock-based route-chain renewal as end-to-end implemented until a forward-only migration and regression suite reconcile the legacy route uniqueness, sequential attempt, receiver reuse, and chain-product exclusivity constraints with the intended epoch model. Historical route/hop/entitlement evidence must remain immutable; no migration replay, D1 runtime acceptance, merge, or deployment was performed.

## 88. Stockout route restock-epoch renewal — implementation gate (2026-11-21)

- Added `docs/SWENETR-STOCKOUT-RESTOCK-EPOCH-RENEWAL-DESIGN-20261121.md` on this branch at commit `4a4750d7be5d8ab6be1570b5347802b6adc9d545`.
- Confirmed the mismatch between source-epoch-scoped API counting and global legacy route uniqueness/sequential/receiver constraints in migrations 0108, 0109, and 0147.
- Confirmed migration 0173 stores source epoch only; receiver epoch is not captured by the current `createStockoutReferral` write path.
- Confirmed migration 0174's entitlement proof depends on immutable route/hop/legacy-link evidence and must remain intact.
- The design specifies both-side epoch snapshots, epoch-aware chain/attempt/receiver admission, preservation of all historical references, and a full migration-chain SQLite regression matrix.
- **No schema or API implementation was changed.** The exact migration dependency inventory (including the chain-foundation migration and all downstream FK/trigger/view references) is still required before selecting a safe rebuild/v2 strategy.
- Tested: prior CircleCI success was observed on parent SHA `461727fe6f5a095f6366e29d1d9696b934f6458c`; this is not a CI result for the new design commit. Untested: design commit CI, migration replay, D1 runtime, typecheck, lint, build, and browser acceptance.
- No merge, deployment, hosted D1 replay, or financial operation.

## 89. Stockout route dependency inventory and epoch grain (2026-11-21)

- Expanded `docs/SWENETR-STOCKOUT-RESTOCK-EPOCH-RENEWAL-DESIGN-20261121.md` at commit `7c2f36eb9727027f6f7bb8069e2c9d997bb5ebfd`.
- Enumerated direct route-table FK dependents: legacy hop links, route order intents, fulfilled route evidence, and horizontal entitlements.
- Enumerated chain/hop/order snapshot/fulfillment composite-FK graph and the 0174/0176/0178 exact entitlement proof joins.
- Corrected the epoch model: migration 0172 defines epoch by merchant + canonical identity, not individual product listing. New receiver epoch must be captured at that same grain, and the next source hop must match the prior hop's receiver epoch.
- Confirmed that table-level `UNIQUE(original_product_id, attempt_no)` requires a safe rebuild or compatibility redesign before epoch-scoped attempt numbers can work; additive indexes alone cannot solve it.
- No schema/API changes. Migration strategy remains gated on preserving stable legacy route IDs and all FK targets. No D1 replay, typecheck, lint, build, browser acceptance, merge, or deployment.

## 90. Stockout route parent-table rebuild assessment (2026-11-21)

- Expanded the renewal design at commit `ab81f4be740f7b84766f88f73a390c8e0cda3140`.
- Assessed the controlled rebuild of `stockout_referral_routes` as the smallest conceptual path because the four direct child relations can retain stable route IDs/table name if FK integrity is proven.
- Rejected a partial v2 sidecar as the default: existing order-intent, fulfilled-evidence, notification, and entitlement/settlement proof paths hard-reference the legacy route ledger; a partial parallel path risks split authority and weakened proof.
- Added a full-chain prototype matrix requiring pre-existing rows in every direct child, unchanged route IDs, `PRAGMA foreign_key_check`, append-only/no-replace regression, legacy NULL-epoch preservation, same-epoch duplicate rejection, cross-epoch renewal, and settlement-entitlement proof.
- Found the candidate API has a second global receiver exclusion: it rejects a receiver appearing in any historical route for the origin product, regardless of source epoch. This must change together with the database guard.
- Implementation remains blocked pending a disposable migration prototype that proves parent-table rebuild/FK behavior under the actual migration runner. No schema/API implementation, D1 replay, merge, or deployment.

## 91. SQLite rebuild spike and full route-graph renewal boundary (2026-11-21)

- Expanded the restock-epoch renewal design at commit `88c2bbc0e4429b0b705f5e4fff596f4e17529e67`.
- Executed a disposable SQLite FK experiment: a parent-table replacement/drop/rename sequence does not commit with child FKs present, even with `PRAGMA defer_foreign_keys=ON`. A clean in-transaction `foreign_key_check` did not establish commit safety.
- Rejected the simple legacy-parent-only rebuild as unproven.
- Identified additional global chain blockers: 0147 root-product unique index and product-chain exclusivity triggers; missing receiver epoch on hops; global legacy attempt count/uniqueness and notification sequencing; global candidate receiver exclusion.
- Reframed the renewal model around root epoch, source epoch, receiver epoch, exact epoch handoff between consecutive hops, three-hop chain limit, and unchanged epoch-scoped financial entitlement proof.
- Status: documentation and disposable SQLite experiment only. No production schema/API changes, no D1 migration replay, no CI claim, no merge/deploy.
- Next: prove D1 migration transaction/foreign-key behavior or build a full dependency-aware disposable graph rebuild prototype before authoring the production migration.

## 92. Route rebuild FK safety regression guard (2026-11-21)

- Added `tests/stockout-route-rebuild-migration-safety.test.ts` at commit `c0bcc617a67d5cfd1ef59bdbbf479aefbfe00578`.
- The Bun SQLite regression codifies that a referenced-parent drop/recreate/rename does not commit with dependent child rows even under deferred FK checking; it also verifies that `PRAGMA foreign_keys=OFF` cannot be applied inside an active transaction.
- The test asserts rollback preserves original parent/child rows and leaves `PRAGMA foreign_key_check` clean.
- Design note updated at `9828587acbb15467e7150fe681eadadc1dc0b566`.
- Status: test authored, not yet executed; no production schema/API migration. Await exact-SHA CI before calling this guard verified.

## 93. Dependency-ordered route evidence rebuild prototype (2026-11-21)

- Extended `tests/stockout-route-rebuild-migration-safety.test.ts` at commit `895e2dc2b1623b11d1ef439b57bd53737987998a`.
- Added a positive disposable SQLite case that snapshots a parent + four dependent evidence tables, drops FK leaves before parents, recreates the parent, restores dependents in FK order, and asserts all legacy IDs/links survive with zero FK violations.
- Design updated at `541095cbc2df59b034a71d8d4538e9f73cda70d2`.
- This validates a generic SQLite dependency-ordered rebuild pattern only. It does not prove the complete production dependency graph, trigger/index recreation, or D1 migration-runner acceptance.
- Test status: authored, awaiting exact-SHA CI. No production migration or API behavior changed.

## 94. Exact-SHA CI verification — route rebuild safety tests (2026-11-21)

- CircleCI `ci/circleci: verify = success` on exact code SHA `81d675d3f36105874f67b78014094848f3f828c5`.
- Run: https://app.circleci.com/workflow/b6b8b735-1951-41eb-b6d2-9c7f464a1eee/job/ec416b16-7821-4e57-b47b-f2f5306ed8de
- The successful verify job includes `bun run test` and `bun run test:d1:local`; the new SQLite parent-rebuild rejection, in-transaction FK pragma, and dependency-ordered generic rebuild cases are therefore verified on that exact SHA.
- This verifies only the disposable test patterns and full local migration smoke. No production route-graph migration was implemented; hosted/remote D1 behavior remains unverified.
- Design evidence updated at `5b8e1a984b8e491c13c5e8a83ebd13d41e9a8b9e`.

## 94. Reproduced legacy cross-epoch route uniqueness blocker (2026-11-21)

- Added a full-migration-chain regression in `tests/stockout-referral-routes-migration.test.ts` at commit `ac6402a4e66ab533b77ddb24eb34636dc4d55291`.
- The test inserts a route at source epoch 0, records a valid restock epoch 1, then attempts attempt 1 in epoch 1 for the same origin product.
- The real repository schema rejects the new route due to migration 0108's global `UNIQUE(original_product_id, attempt_no)`, despite epoch-scoped API attempt numbering.
- Design evidence updated at `eb46b8ded15708ee6dd1181c99a6834ddba04189`.
- This confirms route renewal cannot be enabled by API-only changes or by changing only candidate discovery. The legacy route table constraints and full dependent evidence graph require a coordinated migration.
- Test authored; exact-SHA CI pending. No production schema/API change, D1 hosted replay, merge, or deployment.

## 95. Legacy attempt-trigger dependency inventory (2026-11-21)

- Reviewed migrations 0113, 0115, 0123, 0146, and 0202 in addition to the previously inventoried route/evidence schema.
- Migration 0113 requires the preceding global attempt number to be notified; renewal requires epoch-scoped predecessor lookup while retaining legacy history.
- Migration 0115 interprets attempt 3 as terminal for the legacy route path; migration 0146 supersedes new-chain behavior with hop sequence but retains legacy compatibility behavior for unlinked rows.
- Migration 0146's immutable chain, hop, snapshot, snapshot-hop, and fulfillment-evidence tables/triggers must retain IDs and full DDL during any rebuild. CREATE TABLE AS SELECT is insufficient because it drops constraints/indexes/triggers.
- Design detail updated at `87adf1479f299c21785d0161904ed18302e16058`.
- No production schema/API changes. The cross-epoch regression and dependency inventory await exact-head CI.

## 96. Exact route evidence-child DDL and settlement proof graph inventoried (2026-11-21)

- Confirmed the complete direct legacy-route child definitions: legacy hop links (0146), order intents (0120), fulfilled evidence (0120), and horizontal entitlements (0174/0176).
- Confirmed their immutable/no-delete/no-replace triggers, unique constraints, and FK dependencies. The 0178 settlement guard traverses the complete entitlement → fulfillment evidence → order snapshot → snapshot hops → hop → legacy link → legacy route proof graph and cross-checks the route participant snapshot.
- A route rebuild must preserve all identifiers, FKs, indexes, and triggers without weakening entitlement or settlement proof guards.
- Full detail recorded at `8c8ea28af257d59c0a9d569a56670f981de5d1d6`.
- No production migration or API behavior changed.

## 97. Full-migration evidence dependency regression added (2026-11-21)

- Added `tests/stockout-route-epoch-rebuild-dependency.test.ts` to assert, against the complete repository migration chain, the four direct legacy-route dependent tables, transitive chain/hop/order-snapshot/fulfillment-evidence foreign keys, and immutable/append-only guards that a rebuild must preserve.
- The initial test draft had an over-escaped migration filename regex; corrected it in commit `34ca28c76a5c63bba0f1c64c982723610038bb56` and verified the literal source now matches numbered SQL migration filenames.
- The immediately preceding test commit `c4555b9f0d7ac7216d28c6b4f88cb449b38656a0` reported CircleCI failure. Its job output is not exposed through the connected GitHub interface, so the precise failing assertion is not yet established. The corrected head has no CI status reported yet.
- This is a schema-dependency regression, not yet a populated graph rebuild prototype. No production migration/API change or financial-evidence mutation was made.

## 98. Rebuild dependency inventory hardened; epoch scope extends beyond legacy routes (2026-11-21)

- Expanded `tests/stockout-route-epoch-rebuild-dependency.test.ts` to discover every table with a direct FK to `stockout_referral_routes` and assert the exact four-table set, plus unique-index column inventories for chains, hops, order snapshots, snapshot hops, fulfillment evidence, and horizontal entitlements.
- Commit: `977c671a30e8972d9c05e242b383e2a3b24cc5cd`. CircleCI `ci/circleci: verify` was pending at the time of inspection; no pass/fail conclusion is recorded.
- Migration inspection confirms the epoch-renewal problem is not isolated to `stockout_referral_routes`: migration 0147 adds a global unique index on `stockout_route_chains(root_product_id)` and global product-exclusivity triggers across chains/hops; 0146 adds per-chain receiver uniqueness and exact lineage; 0173 stores only each hop's source epoch, leaving no durable receiver-epoch snapshot. Migrations 0109 and 0113 also enforce legacy attempt sequencing/notification using historical global attempt numbers.
- Therefore a production change limited to the legacy route table would remain blocked by chain-level global exclusivity and could not safely establish a receiver's epoch at the time it was routed. The rebuild design must evaluate coordinated scope for legacy routes, chains, and hops, and preserve every order/evidence child table and settlement proof path. Do not relax 0174/0176/0178 entitlement or settlement guards.
- No production migration, API change, or data rewrite has been made. The new regression is still schema inventory, not yet a populated data-preservation rebuild prototype.

## 99. Prior dependency inventory CI passed; explicit chain epoch blocker regression added (2026-11-21)

- CircleCI `ci/circleci: verify` returned **success** for commit `717ec0aca40a6ed8259fe624b58f3287c72592e4`. This confirms the test suite on that exact SHA only.
- Added a focused regression to `tests/stockout-referral-routes-migration.test.ts` documenting the remaining chain-level schema gaps: `stockout_route_chains.root_restock_epoch` is absent; `stockout_route_hops.receiving_restock_epoch` is absent while `source_restock_epoch` exists; chain root uniqueness remains global; and legacy route attempt uniqueness remains global.
- New commit: `8996f2d0569dfa57a59413aeea0b39e990e136c2`. No CI status had been reported for this new SHA at documentation time.
- This is a schema-contract regression, not a completed populated-data rebuild. The coordinated rebuild prototype remains outstanding; production migrations and APIs are unchanged.

## 100. Reproduced chain renewal rejection after a real restock epoch (2026-11-21)

- Added a migration-harness regression that creates an epoch-0 route chain and first hop, records a durable `restock_epoch_started` event for the root product at epoch 1, then attempts to create a fresh chain for that same root.
- The current schema rejects the second chain at the global unique index on `stockout_route_chains(root_product_id)`, despite the durable epoch advancing to 1. The test asserts the epoch event remains present and only the original chain exists.
- New test commit: `2f204483d0120beec55d433caed9503f84b178b4`. CI status was not yet reported for this SHA at documentation time.
- This confirms the chain-root global uniqueness blocker with populated migration-harness rows. It does not implement the fix or establish a safe multi-table rebuild. No production migration/API behavior was changed.

## 101. Restock-chain regression fixture corrected and rerun (2026-11-21)

- The first CI run after adding the populated epoch-1 chain renewal regression failed on commit `bfb406df309b3b180386bb78ea28e52c57472b4b`.
- Inspection of migration 0172 identified a fixture-order mismatch: the restock event's `previous_stock` must equal the product's current stock, and the migration trigger applies `resulting_stock` itself. The test had prematurely set stock to 5 before inserting an event whose previous stock was 0.
- Corrected the fixture to let the durable restock-event trigger apply stock 5. Correction commit: `8dfd430d99746b306c68a635d4819dbc0eba62ea`.
- CircleCI status for the corrected SHA: **pending** at time of this entry. The prior failure remains recorded; the corrected test is not yet declared passing.

- Follow-up verification: CircleCI `ci/circleci: verify` returned **success** for the corrected test commit `8dfd430d99746b306c68a635d4819dbc0eba62ea`. The subsequent documentation-only commit `48fd412ce93c9eb5165ca07d987a021b2187fc28` was still pending at the latest poll.

## 102. Epoch rebuild protocol documented; chain-root blocker regression verified (2026-11-21)

- Added `docs/SWENETR-STOCKOUT-RESTOCK-EPOCH-REBUILD-PROTOCOL-20261121.md` with the current FK dependency order, candidate epoch-scoped constraints, legacy NULL preservation, and populated-data acceptance gates.
- The document explicitly treats the proposed constraint changes as candidates only. No production migration, API update, financial change, or hosted D1 operation was made.
- CircleCI `ci/circleci: verify` returned **success** for commit `668676aa69f3dfbe1aeac591b31ee7b367048420`, which includes the corrected populated epoch-1 chain-renewal regression and its execution-log evidence.
- New protocol document commit: `fc705deb7c95bcacbd677be6352e6b1ea0e82614`. Exact-SHA CI status for this documentation addition is pending/not yet reported.


## 103. Real-migration route-graph DDL rebuild prototype added (2026-11-21)

- Added `tests/stockout-route-epoch-rebuild-ddl-prototype.test.ts` to replay the complete migration chain, inspect the live `PRAGMA foreign_key_list` declarations for the ten route/evidence graph tables, and validate the proposed child-first drop order against those declarations.
- The prototype captures each table's actual `sqlite_master` CREATE TABLE SQL plus explicit indexes/triggers, drops the graph in child-first order, recreates it parent-first, restores any captured rows, and checks exact index/trigger definitions plus `PRAGMA foreign_key_check`.
- The initial migration filename matcher was over-escaped and was corrected in commit `50d6ef93306a25ea111e930dddf422b8ca75505f`. The follow-up commit `8f85b547de74ccde47b54b5c89b5c82566070df7` clarified that this first pass is a schema/DDL round-trip with an empty graph; it is not the required populated evidence-preservation prototype.
- Exact-head CircleCI status for `8f85b547de74ccde47b54b5c89b5c82566070df7`: pending at the time of this entry. Do not claim the test passed until CI reports success on this SHA.
- Remaining gates: execute the test successfully; add linked populated route/chain/hop/order/allocation/snapshot/fulfillment/reward/entitlement fixtures; verify IDs and values survive the rebuild; exercise immutable evidence and fail-closed settlement guards. No production migration, API change, hosted D1 operation, merge, deployment, or financial operation was made.


## 104. Rebuild prototype source correction (2026-11-21)

- Re-inspected the exact source after the previous CI success and found that the explanatory comment and the `tableDdl` declaration had been accidentally written as one physical line containing literal `\\n` sequences. This commented out the declaration and means the prior CI success must not be treated as proof that the intended rebuild test body executed correctly.
- Split the comment and declaration into actual source lines in commit `71a3885b3cf0adacf2168462060f018d336324c6`.
- Exact-head CircleCI for `71a3885b3cf0adacf2168462060f018d336324c6` is pending at this entry. The corrected test remains unverified until this exact SHA completes successfully.
- This correction does not add populated route/evidence fixtures. The prototype still covers an empty migration-created graph and schema/DDL round-tripping only. Do not claim populated data preservation, settlement-guard execution, or restock-epoch renewal acceptance.


## 105. Populated stockout route evidence rebuild regression (2026-11-21)

- Added a populated child-first DDL rebuild regression in `tests/stockout-referral-routes-migration.test.ts`.
- The fixture persists a legacy route, normalized chain, hop, compatibility link, order intent, fulfilled order, commission allocation, route-fulfillment evidence, immutable order snapshot, ordered snapshot-hop row, and order-fulfillment evidence before rebuilding the ten-table dependency group.
- The test captures each table's rows and DDL plus explicit index/trigger SQL, drops the graph child-first, recreates tables parent-first, restores rows and schema objects, and checks row equality and `PRAGMA foreign_key_check`.
- Exact code/test commit: `b4bbd8ae35c7c9dc8d7609e8b76f96dce2cf9d68`; CircleCI `ci/circleci: verify` reported success for this exact SHA.
- Scope limit: the fixture does not populate `stockout_horizontal_entitlements` or its linked reward rows. It therefore proves preservation for the populated route/order/fulfillment evidence subset only; it does not yet prove entitlement/reward preservation, settlement guard execution after rebuild, or epoch-renewal migration acceptance.
- No production migration, API behavior, hosted D1, merge, deployment, payout, or financial operation was changed or performed.


## 106. Sequential full-suite CI verification for populated rebuild immutability guards (2026-11-21)

- Exact PR #77 head: `6e3f4826bf2087459fa465e651d778df32ba4a2d`.
- CircleCI combined status `ci/circleci: verify`: **success** on this exact SHA. The configured single-job pipeline runs the checks in sequence: dependency install; UI and adaptation contracts; ESLint; TypeScript typecheck; CircleCI test selection; the complete `bun run test` suite; local D1 migration smoke test; PDSE inventory/source-map/financial-lineage and plan/synchronization checks; production build; server transport verification; and AI client/server boundary verification.
- Repository tree at this SHA contains 163 files matching `tests/*.test.ts`; `bun run test` expands to that complete glob, with no selective test skipping in the pipeline's explicit full-suite step.
- The populated stockout route rebuild regression now also asserts that rebuilt chain, hop, order-intent, snapshot, snapshot-hop, route-fulfillment, and order-fulfillment immutability triggers still reject updates. The successful exact-head CI run verifies the configured test and build pipeline including these assertions.
- Scope remains bounded: this does not establish populated horizontal-entitlement/reward preservation, successful post-rebuild settlement-guard acceptance, hosted D1 acceptance, browser acceptance, or restock-epoch renewal. No merge, deployment, payout, or production financial operation was performed.


## 107. Populated horizontal entitlement/reward rebuild and settlement-guard acceptance (2026-11-21)

- Extended the populated child-first rebuild fixture to include a complete held referral reserve, exact tree and transaction reward reclassification destinations, a transaction referral reward marked `horizontalEntitlementRequired`, and its automatically recorded `stockout_horizontal_entitlements` row.
- The fixture now captures and restores the entitlement row together with the ten-table route/evidence graph, including its reward, allocation, order, beneficiary, source product, canonical identity, source restock epoch, legacy route, chain, hop, order snapshot, and fulfillment evidence identities.
- After rebuilding, the test verifies the entitlement values and foreign keys survive. It temporarily removes only the entitlement delete guard in the synthetic SQLite fixture, removes the entitlement, and proves migration 0178 rejects settlement commit while the settlement remains `preparing`. It then restores the exact entitlement, reinstates the delete guard, and proves the same settlement can commit.
- The rebuilt entitlement is also verified immutable and append-only. The fixture conserves the full held referral pool: 50 minor units to the tree reward and 50 to the transaction reward against a 100-unit reserve and allocation referral share.
- Exact code/test SHA: `7af04af6d8543cd21589d59e298876016e1beecb`; CircleCI `ci/circleci: verify`: **success** on this exact SHA.
- Scope: this is synthetic SQLite migration-chain acceptance. It does not prove hosted D1 behavior, execute real payouts, authorize financial operations, or resolve the separate cross-epoch schema-renewal blockers. PR #77 remains draft/open/unmerged; no deployment.


## 108. Restock-epoch scoped route-chain membership and legacy route attempt rebuild (2026-11-21)

- Migration `0221_stockout_route_chain_membership_restock_epochs.sql` adds nullable `root_restock_epoch` and `receiving_restock_epoch` snapshots. New chain roots must match the current durable source merchant + canonical identity epoch; new hops must match both the source and receiving merchant epochs. Cross-chain merchant/product membership is now compared within the matching epoch. Existing NULL membership epochs remain unknown and block reuse rather than being backfilled from current inventory.
- Migration `0222_stockout_route_attempts_scoped_to_restock_epoch.sql` rebuilds `stockout_referral_routes` without the old global `UNIQUE(original_product_id,attempt_no)` constraint. It creates epoch-scoped attempt uniqueness and sequencing, retains a separate legacy NULL uniqueness fence, and persists both source and receiving epochs. The migration preserves route IDs and all four direct dependent evidence tables (order intents, fulfilled evidence, legacy hop links, and horizontal entitlements), restoring their rows before reinstating their immutable/validation triggers.
- Server route creation now writes root, source-hop, receiving-hop, and legacy-route epoch snapshots. Candidate discovery scopes historical merchant participation to the current merchant/canonical epoch and treats unknown legacy receiver epochs conservatively.
- Regression coverage proves: new chain creation after source restock; rejection of a stale receiver epoch; route attempt 1 renewal only after both source and receiver epochs advance; rejection of renewal when a historical source epoch is NULL; route/evidence graph round-trip; and preservation of existing entitlement/settlement guard tests.
- Exact PR #77 head `ab41aba809e7dc5f58c310fecface45bd6e16e31`: CircleCI `ci/circleci: verify` **success**. This is repository CI evidence on the exact SHA, including the sequential full test/build pipeline.
- Boundaries: hosted D1 production acceptance, live browser acceptance, production data migration, merge, and deployment remain unperformed. PR #77 remains draft/open/unmerged.


### Additional legacy NULL-epoch renewal fences (2026-11-21)

- Added a migration-order regression that seeds a genuine pre-0173 route chain/hop, then applies migrations 0173–0221. It proves the historical chain root, source hop, and receiving hop retain NULL epoch snapshots and that a new root chain is rejected after a later restock because the legacy membership epoch is unknown.
- Added a route-parent rebuild regression that seeds a pre-0222 legacy route with NULL source epoch, applies migration 0222, and proves a new-epoch attempt for that same original product remains rejected. The legacy row is preserved with both epoch snapshots NULL.
- Added a receiver-epoch stale-snapshot assertion for legacy route insertion. The valid route is accepted only after the receiver's own durable epoch advances.
- Exact code/test SHA `4d83a8b4d086af458057714c34b13cc787fef0c9`: CircleCI `ci/circleci: verify` **success**.


## 109. Route read-model epoch identity and immutable epoch snapshots (2026-11-21)

- Public route options and order-intent revalidation now require null-safe exact equality between each legacy route's source/receiving restock epoch snapshots and its linked hop snapshots. A mismatch hides the route from both read paths.
- Route creation/candidate-discovery contract tests verify root/source/receiver epoch persistence, current-epoch receiver participation checks, and conservative blocking for unknown legacy epochs.
- Route ledger tests now prove source and receiving epoch snapshots are immutable after insertion.
- Exact code/test SHA `d9b093c92f808d1c0d0695ffbceb0cc638d9b8ca`: CircleCI `ci/circleci: verify` **success**.


### Final route epoch compatibility test pass — 2026-11-21
- Tightened the legacy route/hop link error wording without weakening exact source/receiver epoch equality. Updated the compatibility test to satisfy the existing predecessor-notification prerequisite before testing a mismatched route/hop link.
- Exact PR #77 code/test head `bc874aaae89910d9186a2bc86d42d7043a05392d`: CircleCI `ci/circleci: verify` **success**, including the complete `bun run test` suite and local D1 migration smoke test.


## 110. Restock-epoch renewal final D1 schema smoke coverage (2026-11-21)

- Extended the isolated local-D1 smoke harness to assert the final migrated schema contains `root_restock_epoch`, source/receiver hop epochs, and source/receiver legacy-route epochs.
- The harness now verifies all six epoch-scoped route/chain indexes and the critical root/receiver epoch, chain-membership, route-sequencing, predecessor-notification, compatibility-link, entitlement, and no-delete triggers.
- It also verifies the four rebuilt direct child tables retain exactly one `route_id` foreign key to `stockout_referral_routes`: order intents, fulfilled route evidence, legacy hop links, and horizontal entitlements.
- Exact code/test SHA `af7b556b082963ecd8ad5de9734b569329451c76`: CircleCI `ci/circleci: verify` **success**. This includes the repository's isolated clean local-D1 migration replay and schema smoke script; it does not establish hosted D1 or production acceptance.
- No remote migration, merge, deployment, settlement, or payout was performed.


## 111. Restock-epoch identity exclusivity and snapshot immutability regressions (2026-11-21)

- Added explicit assertions that `stockout_route_chains.root_restock_epoch` and both `stockout_route_hops.source_restock_epoch` / `receiving_restock_epoch` remain immutable after insertion.
- Added a cross-chain receiver-reuse regression: a receiving merchant already used in canonical identity epoch 0 cannot be reused by a different chain in that same epoch, while a different eligible receiver remains available.
- Added a root identity-grain regression: two separate product listings owned by one merchant cannot start parallel chains for the same canonical identity in the same epoch; the same merchant/canonical identity may start a new chain after its durable epoch advances.
- Extended the isolated local-D1 smoke harness to assert the original source-epoch guards are still installed alongside the new receiving/root epoch guards.
- Exact code/test SHA `8cda9a02dbf7a1be32e47d9fb27f47a1d0b874a0`: CircleCI `ci/circleci: verify` **success**, including full Bun tests and isolated local-D1 migration replay/smoke.
- Hosted D1, production migration, merge, and deployment remain unperformed.


## 112. Remove obsolete 1% commission calculation paths (2026-11-21)

- Removed the deprecated 100bp / 50-40-10 `calculateCommissionAllocation` routine and its legacy constants from the operational commission module. New fee arithmetic remains 250bp gross-sale with the fixed 50/20/20/10 split.
- Removed the deprecated 1% TAHAWY calculator and its 1,000,000-per-minor-unit rate constant. The active TAHAWY calculation remains exact 2.5% arithmetic using integer `bigint` and the existing 50/20/20/10 split.
- Replaced the old 1% arithmetic test suite with current-policy assertions and source guards that fail if either legacy calculator/rate constant is reintroduced.
- Exact code/test SHA `d5a595dc8de5c28636350b6938d1ef5794d79533`: CircleCI `ci/circleci: verify` **success**.
- **Corrected financial boundary (owner confirmation 2026-11-21):** there have been no sales or completed transactions. There are no historical production 1% allocation rows, buyer liabilities, project liabilities, 1.5% differences, or retroactive financial adjustments to preserve or post. Any 1% values retained in migrations or synthetic test fixtures are compatibility/test evidence only and are non-operative. The old retroactive analyzer is not part of the active workflow and must not be used to create a historical population scan or financial-correction process. No financial rows were rewritten because no historical sales exist.


### Current commission policy D1 admission verification — 2026-11-21

- Extended the isolated D1 smoke harness to require the migration-0171 `trg_commission_allocations_current_policy_admission` trigger and inspect its SQL for the exact 250bp rate version and 50/20/20/10 split version.
- The harness also continues to verify the independent rate arithmetic and split triggers, so a present-but-stale admission trigger is not sufficient evidence.
- Exact code/test SHA `624d641f21d5ea4a65a86c32bfca75269d16809b`: CircleCI `ci/circleci: verify` **success**, including the isolated clean local-D1 migration replay and schema smoke.
- No historical ledger correction was executed; the read-only analyzer is not exposed as an API command and does not authorize financial action.


## 16. Owner clarification — commission policy effective from launch (2026-11-21)

The owner confirms that no sales or completed transactions have occurred. The approved **2.5% (250bp) of eligible gross sale value** is the sole current commission policy and becomes operational from SWENETR public launch, applying from the first transaction. The allocation remains **50% project / 20% registration-referral tree / 20% merchant transaction referral / 10% Association**. No historical 1% sale exists to correct; no buyer receivable, project liability, 1.5% difference, retroactive adjustment, reserve change, or collection is authorized or required. All active policy, product, checkout, allocation, reporting and future operational procedures must use 2.5% and the current split. Old 1% references may remain only where required to preserve dated historical decisions, immutable schema/migration compatibility, or explicit regression evidence; they must be clearly labeled historical/non-operative and must never be used for new calculations or new transactions.

## 17. Rate-only commission replacement — architecture preservation invariant (2026-11-21)

The owner explicitly confirms that replacing 1% with 2.5% is a rate/allocation-value replacement only. It must not alter, invalidate, rebuild, reorder, or regress previously approved procedures or architecture. Preserve domain boundaries, tables, aggregates, order and inventory lifecycles, route/attribution state machines, D1 atomic batches, idempotency/replay/recovery contracts, authorization rules, ledger separation, reserve/hold/reversal behavior, audit evidence, read-model contracts and UI journeys. Changes are limited to rate-dependent constants, arithmetic, policy labels and directly coupled tests. Any structural change is a separate architecture decision requiring dependency review and explicit owner approval.

Recorded in the execution-control index and architecture execution order. Documentation commits in this pass: cffa95ae1e13d9c667482092104410376c2b0db7 (invariant), ea262a4d92074d9ad0dd4739fa94aa3edba3068f (FX/AI source trace), 83be0237c43e6445556325a6273d8185d7ec4c7d (gap matrix), and subsequent currency-rights updates below. No commerce source, schema or migration was changed by this pass.

## 18. Next priority — currency-definition release provenance and source-use gate (2026-11-21)

- Closed the static source trace for createOrderReportingConversion and persistCurrencyConversion: authenticated merchant + owned fulfilled order; source amount/currency/precision derived from immutable order; immutable rate snapshot; exact integer arithmetic; 64-bit storage bounds; exact retry/readback; reporting-only purpose; settlement blocked by writer and SQL. Remaining FX gaps: selected snapshot is not joined to authenticated provider evidence; target precision remains runtime-derived and is not bound to a currency-definition release; no deployed Worker/D1 acceptance is claimed.
- Rechecked official SIX and ISO pages on 2026-11-21. SIX confirms its Maintenance Agency role and free online List One access. Current SIX Terms of Use restrict reuse/commercial use of website content but do not expressly classify the XML/XLS download. ISO's currency-code page states free-of-charge code use, while the ISO End Customer Licence Agreement updated 2026-05-29 restricts reproduction/distribution/adaptation/digital integration and public availability of code collections absent applicable additional rights. Exact List One scope remains unresolved; no blanket dataset licence is inferred.
- Official XML retrieval again failed because the web retrieval interface rejects application/xml; a direct byte download also failed in the working environment due DNS resolution. No original bytes, SHA-256, byte length or response headers were captured.
- Prepared docs/CURRENCY-DATASET-LICENCE-CLARIFICATION-REQUEST-DRAFT-20261121.md. It is internal and **not sent**. External contact, licence acceptance/payment, registry import, seed, migration, currency release or activation requires separate owner authorization.
- Updated docs/PDSE-SIX-LIST-ONE-LEGAL-USE-EVIDENCE-REVIEW-20261112.md §8 and docs/CURRENCY-PRECISION-REGISTRY-PLAN.md. The gate remains OPEN/BLOCKED pending written rights clarification and byte-preserving official artifact capture. Keep current EGP-only write behavior and all historical snapshots unchanged.

## 19. Current documentation pass — verification boundary (2026-11-21)

The branch received documentation-only updates to the direct SQL/delegated writer map, core gap-to-evidence matrix, SIX/ISO rights review, currency registry plan, and a not-sent rights inquiry draft. No application source, migration, schema, user data, financial record, UI behavior, or deployment setting changed in this pass. No tests were executed by this documentation pass. CircleCI status must be checked against the final exact branch HEAD; earlier successful CI on prior SHAs does not imply success for the new HEAD. PR #77 remains draft/open/unmerged; no merge or deployment was performed.

## 20. Public read models and notification inbox ownership regression (2026-11-21)

- Completed static source trace for public catalog, public merchant directory, aggregate public stats and their AI allow-list projections. The public catalog returns only active/non-deleted offers, bounded to 60; merchant directory returns display name + active listing count, bounded to 100; public stats return aggregate counters only. AI projection tests explicitly exclude unexpected account/contact and internal fields.
- Traced the merchant notification inbox end-to-end: first-primary authenticated session, user_id-scoped newest-first bounded query, mark-read predicate binds notification ID + authenticated actor ID, route notifications are created atomically with route evidence, and migrations 0118–0128 preserve stockout notification identity/content while permitting read-state changes and preventing deletion/reclassification.
- Added tests/user-notification-inbox-security.test.ts at commit 5d531af72255e85baf2e0b8cb54462670ee5feae. It asserts that the API source retains the exact user-scoped query and owner-scoped update, then exercises cross-account inbox isolation and mark-read denial in SQLite. Existing tests/stockout-referral-routes-migration.test.ts already covers route notification recipient pair, atomicity, content/identity immutability, no-delete and read-state changes.
- This is a source-linked SQLite regression, not a full Worker handler integration or deployed D1 acceptance. No application source, schema, migration or UI behavior was changed.
- Exact documentation/test branch HEAD before this index update: 370789342e1a56174fedd05623c313e347ec76d4; CircleCI ci/circleci: verify was pending on the latest check at time of recording. An earlier status observation was failure, then a newer status for the same SHA returned pending; final result must be rechecked against the final HEAD.
- Next work: run the new regression and existing full-chain notification migration tests in CI; complete public stockout-route options and remaining AI DTO purpose/tenant mapping. Keep the separate currency-definition release gate blocked pending written rights clarification and official byte-preserving artifact capture.

## 21. Direct stockout route-ID epoch revalidation correction (2026-11-21)

- Found a mismatch between two read paths: public stockout route options required null-safe equality for both source and receiving restock epochs between route and linked hop, but direct route-ID revalidation did not.
- Corrected src/lib/commerce/stockout-route-queries.ts by adding both exact null-safe predicates to findValidStockoutRouteIntent. This preserves the existing route/order architecture and fails closed for stale or unknown legacy route/hop pairs.
- Added tests/stockout-route-queries.test.ts regression at commit a60609e8d0cf468e3016f37a36b4698df582a535. It independently checks source epoch mismatch, NULL receiving epoch mismatch, and nonmatching receiving epoch. No migration/schema change.
- Source fix commit: f8cc0264310f8702a0674783b86810ab4f0e8dc1. Documentation crosswalk: direct-SQL writer map §7.8 and core gap matrix G-05.
- No local Bun execution was available in the working environment. CircleCI ci/circleci: verify is pending on exact pre-index SHA da588e9eda2f6a878618c43f537cb1be48359589; recheck the final HEAD after this index commit. No hosted D1, merge, or deployment.
- Next priority: complete public stockout-route consumer and remaining AI operations DTO purpose/tenant mapping, then run the exact-head CI and supported local/Worker-D1 verification. The currency-definition rights/source gate remains blocked and separate.
## 22. AI read capability and DTO source trace (2026-11-21)

- Completed source trace for registered AI read capabilities and supplier prepare-only capability: capability registry, task authorization, read adapter, projection allow-lists, result persistence/recovery, owner-scoped task history/events/results, and admin-only task audit endpoints. Exact source and test references are in direct-SQL writer map §7.9.
- Confirmed no execute-mode capability is registered; every capability has executionEnabled=false. The read adapter requires a first-primary human session, a single registered capability/resource, matching principal/tenant, role/resource-owner checks and exact owned-order preflight for timelines. Private query adapters receive actor.id; public reads use bounded public projections.
- Result readback allows terminal succeeded/failed/rejected tasks, but only successful mode-matched outputs are returned. Failed/rejected results expose explanation/warnings without output. The test tests/ai-task-result-api.test.ts had stale assertions requiring only succeeded state; aligned them to the actual terminal-state contract in commit 0634765e13ebeaf0243ed8f356a378448ddfb794.
- Existing tests cover capability roles/scope/execution denial, task authorization, PII/internal-field projections, and isolated SQLite read-task lifecycle. No live Worker or deployed D1 acceptance is claimed. Keep AI execution disabled; approval revocation remains an activation prerequisite.
- Documentation crosswalk: direct-SQL writer map §7.9 and core gap matrix G-10. This pass changed one test file and documentation only; no commerce source, schema, migration, UI, financial behavior or production configuration changed.
- Next priority: run exact-head CI for notification inbox, stockout route-intent epoch and AI result DTO tests; then close non-AI owner financial DTO mapping and supported Worker handler integration. Currency definition release remains blocked pending written rights clarification and official byte-preserving source capture.
## 23. Owner financial read-model and TAHAWY DTO trace (2026-11-21)

- Completed static trace of owner-only Budget Surplus ledger, per-currency/bucket/minor-digit totals, exact TAHAWY decimal-string rows, project-share policy metadata/audit, account-scoped TAHAWY aggregation status, merchant-only TAHAWY claim choice, and owner/authorized-reviewer Association evidence projection. Full details and exact blob/test references are in direct-SQL writer map §7.10.
- Confirmed owner ledger access fails closed unless authenticated actor exactly matches configured SWENETR_OWNER_USER_ID; TAHAWY aggregation status binds account_user_id to actor.id and refuses to display non-empty legacy books because they lack trusted currency-definition release lineage. Direct-live-currency choice, issuance, settlement and market trading remain disabled.
- Added tests/owner-financial-read-model-contract.test.ts (commit cb34544586f447c6d60e96c31dc29e1dc32b291f) for owner primary-session authorization, precision-separated totals, exact TAHAWY strings, non-empty-book fail-closed behavior and disabled settlement/issuance.
- No source/schema/migration/financial data changed; only tests and documentation. No local Bun execution was available. Exact pre-index SHA e673fbe4c4a322daa1cc0d77535351302e5ee8e4 had CircleCI ci/circleci: verify pending; recheck final branch HEAD after this index commit.
- Next: run notification, stockout epoch, AI result and owner financial DTO regressions in CI; continue Worker handler acceptance and full source-family reversal coverage. Currency-definition release remains blocked pending written rights clarification and byte-preserving official source capture.
## 24. Exact-head CI verification after current test and source corrections (2026-11-21)

- CircleCI ci/circleci: verify returned **success** for exact branch HEAD `c38e6c271848c9a88b7af2b71575e666f7b2422f` at 2026-11-21T03:49:57Z.
- This exact SHA includes the direct stockout route-intent null-safe source/receiver restock-epoch predicates and regression; the notification inbox ownership regression; the AI result API terminal-state test alignment; the owner financial/TAHAWY DTO contract test; and the corresponding documentation/matrix/index updates.
- This confirms the repository CI pipeline on that exact SHA. It does not establish hosted D1 or production migration acceptance, browser/manual acceptance, payout or settlement readiness, or deployment authorization.
- PR #77 remains draft/open/unmerged. No merge, deploy, public launch, financial posting, reserve release, TAHAWY issuance or external licence inquiry was performed.
## 25. Real Worker RPC coverage for route epoch rejection and TAHAWY status (2026-11-21)

- Expanded scripts/test-http-rpc-security.mjs to exercise two critical boundaries through the actual built Worker and isolated local D1.
- Stockout route: after a valid route/hop is established, test-only D1 mutation temporarily bypasses the route-row immutability trigger, independently changes source and receiver epoch snapshots, and submits fresh direct placeOrder RPC requests. Both must fail as invalid route before order/stock/intent mutation. The harness restores original route epoch values and recreates the exact trigger definition extracted from migration 0222 before continuing.
- TAHAWY status: actual GET RPC denies unauthenticated access, returns planning-only/disabled operational flags for an empty authenticated account, and refuses to display a non-empty legacy book pending trusted currency-definition provenance.
- Test implementation is committed in scripts/test-http-rpc-security.mjs at commit bafc0cce544ea304a3274db668082caf97614e80; integration-plan and gap-matrix crosswalks were updated. No production source, migration or schema changed.
- Exact branch head when these changes were first pushed had CircleCI pending; final exact-head status must be checked after documentation commits. No hosted D1, merge or deployment.
## 26. Association reviewer evidence Worker/RPC boundary (2026-11-21)

- Added actual GET RPC coverage for getCanonicalIdentityAssociationLedgerEvidence in scripts/test-http-rpc-security.mjs (commit 2c1f321d3fffccd7966db3b2e7530be7ac703c33). The harness creates one disposable duplicate-candidate record linking the two existing test canonical identities, then verifies anonymous denial, ordinary merchant denial, configured-admin denial for a non-member identity, and configured-admin success for the exact pair.
- Successful DTO must carry PII exclusion, separate monetary units, correction-ledger scope metadata, and allocation-grain live_pool_snapshot evidence. No identity merge, product/order mutation, correction posting, or settlement is performed.
- Candidate row exists only in temporary local D1. Integration-plan and gap-matrix crosswalks are updated. Exact-head CI remains the acceptance gate; no hosted D1 or production access.
## 27. Exact-head CI acceptance of Worker RPC expansion (2026-11-21)

- CircleCI `ci/circleci: verify` reports **success** on exact commit `7985232898d6278f57712ed546c283bc9da77b71` at 2026-11-21T03:56:50Z. This SHA contains the source/receiver stockout epoch mismatch RPC regressions, TAHAWY status RPC empty/non-empty/unauthenticated cases, and Association evidence RPC reviewer/admin/candidate-membership cases.
- CI run: https://app.circleci.com/workflow/a5c60a1a-332b-4991-a105-7210b6bdd96f/job/00215d08-e22e-4999-b2e2-c6d28dd2704a
- Scope is actual built Worker RPC + isolated temporary local D1 in CI. It is not hosted Cloudflare D1 or production acceptance. No production migration, payout, reserve release, merge or deployment.
- The exact-head result is recorded in REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md. This index-only follow-up does not alter the tested application code.
## 28. Reviewer grant/revoke lifecycle verified through Worker RPC (2026-11-21)

- Extended the Association evidence Worker integration test: temporary admin grant to a merchant reviewer allows evidence access; a subsequent append-only revoke event immediately removes access for the same session. The endpoint therefore follows the latest reviewer authorization event.
- Exact code/test SHA `1520c3dbe057f6f86255fea03c4cab06f46be45d` passed CircleCI `ci/circleci: verify` at 2026-11-21T03:58:01Z. Run: https://app.circleci.com/workflow/3750c27a-0012-4f9b-8804-3d8ae5648689/job/211176b7-2ce6-4c98-a27e-a4ec517ab6a0
- Evidence is actual built Worker RPC + disposable local D1 only. No persistent reviewer grant, real reviewer assignment, production ledger or live customer data was changed.
## 29. Current-branch financial reversal gate refresh (2026-11-21)

- Rechecked the production commerce API, pure partial-ledger validator, source-family migrations and prototype tests. No production partial-reversal endpoint/writer or production persistence path using validatePartialLedgerReversal was found. The minor-unit and TAHAWY partial-reversal SQL tests remain disposable prototypes.
- Migration 0227 installs three additional fail-closed guards: reversed Association TAHAWY INSERT, reversed component accrual INSERT, and first transition of a component accrual to reversed. Added a complete-migration-chain regression asserting all three named triggers and their predicates in tests/commission-reserve-terminal-states.test.ts.
- Exact code/test SHA `a531863ec1f39a0750eb31b5f47a39a25d675166` passed CircleCI `ci/circleci: verify` at 2026-11-21T04:00:45Z. Run: https://app.circleci.com/workflow/ad69f340-1aaf-42f2-bbfb-703a8d813abd/job/46c2476d-6acc-4785-9865-6a652eef9a3e
- Documentation refreshed: `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`, `docs/SWENETR-FINANCIAL-REVERSAL-COMPENSATION-TRACE-20261114.md`, and the core gap matrix.
- This closes trigger-installation evidence only. Source-family compensation, beneficiary/owner authorization, currency-definition provenance, paired Association projections, Referral Tree path children, Transaction Referral route-role children, reserve destination accounting, exact replay/readback, and hosted D1 concurrency remain blocked. Preserve migrations 0029, 0072, 0079, 0156, 0157, 0160, 0179 and 0227; do not add a generic reversal writer.
## 30. Source-family reversal test matrix and guard regressions (2026-11-21)

- Added `docs/SWENETR-REVERSAL-SOURCE-FAMILY-TEST-MATRIX-20261121.md`, mapping each source family to its production guard, existing test evidence and remaining gap. It explicitly separates production writer evidence from synthetic partial-reversal prototypes.
- Expanded `tests/commission-reserve-terminal-states.test.ts` to assert the 0157 Association paired-projection guard, 0179 Referral Tree/Transaction Referral status-only insert/update and terminal-immutability guards, and all three 0227 Association/component reversed-insert/update guards after the complete numbered migration chain.
- Exact code/test SHA `8d7917e1e4c22abd981091acf4130afbaf582156` passed CircleCI `ci/circleci: verify` at 2026-11-21T04:03:30Z. Run: https://app.circleci.com/workflow/a82c4ab8-3a96-4d4c-bd67-e23707a4c46b/job/313c9078-f326-4d85-85c6-dbad78977536
- This closes migration-guard installation evidence only. No production partial-reversal endpoint/writer exists. R0–R4 technical gates and source-family-specific compensation remain open; no source status, balance, reserve or destination was changed.
## 31. Currency release provenance — official artifact acquisition retry (2026-11-21)

- Retried byte-preserving capture of the exact official SIX List One XML URL. Direct download failed; `curl -L` exited 6 because the current execution environment could not resolve `www.six-group.com`.
- No HTTP response headers, status, byte length, ETag/Last-Modified, original XML bytes or SHA-256 were obtained. No artifact-integrity evidence is claimed.
- Updated the currency registry plan, release-provenance gap and core gap matrix. No extracted text, mirror, or guessed checksum was substituted.
- Registry migration/seed/activation remains blocked by two separate gates: official byte-preserving source capture and written dataset-specific reuse-rights clarification. No source-code, schema, currency release or financial record changed.
## 32. Transaction Referral 0179 first-transition and direct-insert regression (2026-11-21)

- Added a focused full-chain SQLite regression that removes only the overlapping 0156 guards in a disposable database and independently verifies that 0179 blocks both direct `reversed` insertion and the first `held → reversed` transition. The rejected insert creates no row; the held source remains unchanged.
- Exact code/test SHA `3a04ef65f5fe55ad8af4a5e46fbaab78973e6496` passed CircleCI at 2026-11-21T04:07:12Z. Run: https://app.circleci.com/workflow/87bdc606-4c90-4241-b07c-60aa087e8bd6/job/6c81d927-1fad-4741-90da-b5d41bb7a52c
- This closes a source-family guard regression gap only. Transaction Referral remains non-reversible in production pending its aggregate reward, route-role child, reserve/destination, authorization and exact readback compensation contract.

## 33. User-supplied List One XML artifact inspection (2026-11-21)

- Received and parsed the user-supplied `list-one.xml` as valid UTF-8 XML. Embedded `Pblshd`: 2026-09-17; size: 47,491 bytes; SHA-256: `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`.
- Parsed 280 country/territory entries, 277 currency-bearing rows, 178 distinct currency codes and 3 rows without currency codes. EGP is present as numeric 818 with minor-unit exponent 2.
- This closes the local artifact-availability/inspection gap only. The file is user-supplied; no independently authenticated SIX response or official checksum has established byte identity or chain of custody. Dataset-specific reuse rights remain unconfirmed.
- Updated `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md`, `docs/CURRENCY-RELEASE-PROVENANCE-IMPLEMENTATION-GAP.md`, and the core gap matrix. No production registry, seed, schema, precision behavior, product/order snapshot, FX, commission, financial record, or deployment changed. Keep release and integration blocked pending official-source authenticity/integrity and written rights clearance.


## 34. Worker integration commission expectations aligned to the active policy (2026-11-21)

- Refreshed `docs/REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md` so both the required fulfillment integration case and the stockout-routed fulfillment fixture assert **2.5% of gross sale value** and the **50/20/20/10** project / registration-referral tree / merchant transaction-referral / Association split.
- Added an explicit current-policy invariant: the 2.5% policy applies from the first transaction after public launch; no completed pre-launch sales exist, so historical 1% delta receivables, buyer charges, project liabilities, restatement previews or financial corrections are not applicable.
- Preserved the existing order, reserve, ledger and domain architecture. This is a test-plan/documentation correction only; it does not claim a source-code, migration, Worker, D1, or CI change.
- Documentation commit: `3901898097ddcd56506938296df9d342e154fa89`. Exact-head CI for the resulting documentation HEAD must be checked separately.
- The active documentation branch's `commerce.functions.ts` does not expose the historical rate-restatement endpoints. The separate code branch still contains those exports in its source snapshot; do not merge or activate that branch until the cross-branch source/route audit confirms those procedures are excluded from the active architecture. No restatement API was enabled or invoked in this pass.


## 35. Active 2.5% commission path — source-to-Worker evidence refresh (2026-11-21)

- Current source helper `src/lib/commerce/commission-allocation.ts` exposes only `calculateCurrentCommissionFee` at 250 basis points with version `commission-rate-v2-250bp`; the active module has no 100-basis-point calculator or v1 split calculator. Its fixed allocation helper is the sole active 50/20/20/10 split.
- The active fulfillment handler in `src/lib/api/commerce.functions.ts` calculates the fee from `order.commission_basis_minor`, applies the fixed four-component split, and persists the 250-basis-point rate/version with the allocation. This leaves the merchant-listed sale total unchanged and keeps the fee separate.
- The actual built-Worker + disposable local-D1 suite in `scripts/test-http-rpc-security.mjs` asserts a fulfilled 1,000-minor-unit EGP order persists exactly: gross 1,000; commission 25; project 13; referral tree 5; transaction referral 5; Association 2; referral reserve 10; Association reserve 2; four component accruals. It also verifies fulfillment retry, concurrent duplicate fulfillment and atomic rollback on an injected component write failure.
- Exact source/test branch HEAD `0ff04a831abe9c8afd3df78402c1d971e70139de` reports CircleCI `ci/circleci: verify = success` at 2026-11-21T04:21:57Z. This is actual built Worker + isolated local D1 CI evidence, not hosted D1 or production acceptance.
- The active documentation branch's commerce API does not export historical rate-restatement preview endpoints, and the old standalone commission API module is absent on this branch. No historical 1% adjustment, buyer charge, project receivable/liability, or collection flow is applicable because no pre-launch sales exist.
- This evidence confirms the current commission calculation path without changing order lifecycle, reserve ownership, ledger schema, referral architecture, or production settings. PR #77 remains draft/open/unmerged; no merge, deployment, public launch, payout, or settlement was performed.


## 48. Owner-authorized raw ISO 4217 List One artifact committed — 2026-11-21

- Per the owner's explicit instruction and acceptance of legal responsibility, added the original raw `list-one.xml` to `data/reference/iso-4217/list-one.xml` on this branch. The owner states it was downloaded from the specialist official site, offered free of charge, and that republication/use/commercial integration is permitted under applicable intellectual-property law. Record this as owner authorization/attestation, not as an independent legal opinion.
- Exact artifact: 47,491 bytes; embedded publication date `2026-09-17`; SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`; Git blob SHA-1 `1b8df1bec436592b955286d4e39c72518be9e444`.
- Byte-preservation verified: the committed Git blob SHA-1 was compared with a Git blob hash recomputed from the original materialized uploaded file bytes; they match exactly. No XML normalization or content edit was introduced.
- This supersedes the previous project-level no-vendoring disposition for this owner-authorized repository inclusion. It does not activate a currency registry release, production seed, migration, runtime currency-definition writer, or FX behavior. Historical order snapshots and existing architecture remain unchanged.
- File commit: `c260f15ba3888b2b72d1b28cfae3e0fed329d8bc`. Exact-head CI must be checked after this and subsequent documentation commits. PR #77 remains draft/open/unmerged; no merge or deployment.


## 49. Owner-authorized ISO 4217 List One source integration checkpoint — 2026-11-21

- Added the exact raw source file at `data/reference/iso-4217/list-one.xml` and source/integrity/owner-authorization notes at `data/reference/iso-4217/README.md`.
- Owner explicitly instructed repository inclusion and accepted legal responsibility, stating the file was downloaded from the specialist official site, offered free of charge, and may be republished, used and commercially integrated under applicable intellectual-property law. This is recorded as owner authorization, not as an independent legal opinion or a claim of a separate SIX-issued licence.
- Verified source artifact: 47,491 bytes; embedded publication date 2026-09-17; SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`; Git blob SHA-1 `1b8df1bec436592b955286d4e39c72518be9e444`. Recomputed Git blob hash from the original uploaded bytes matches the committed blob, preserving exact bytes and original CRLF line endings.
- Updated the registry plan, migration contract, provenance gap and writer inventory to supersede the previous project-level no-vendoring disposition. Earlier rights-risk analysis remains historical evidence and no longer acts as an active prohibition against the owner's explicit instruction.
- Technical work remains: deterministic XML parser/importer and schema validation; row normalization and classification (funds, precious metals, special-purpose, N.A. and non-currency rows excluded from ordinary commerce); immutable release and event design; full product→order→allocation→descendant/FX/TAHAWY tuple propagation; read-model and UI adoption; populated migration-tail compatibility; and explicit owner activation.
- No currency-definition release was created or activated; no registry seed, new-currency enablement, EGP/2/egp-v1 rewrite, historical backfill, FX settlement, payout or financial movement occurred.
- Relevant commits: raw artifact `c260f15ba3888b2b72d1b28cfae3e0fed329d8bc`; README `a319a562045e68d513b90d4b365720b0affc8359`; current documentation HEAD before this index update `2288bab59c974daa4573b9aebfc96ef7a86b0075`. Exact-head CircleCI is pending at time of writing.


## 50. Offline List One XML structural validator — 2026-11-21

- Added `scripts/validate-iso4217-list-one.py`, a standard-library-only offline inspection utility. It does not seed a database, create a release, enable currencies, or change runtime behavior.
- Validation rules: maximum artifact size; expected SHA-256/date options; no DTD/entity declarations; XML root/table/row shape; unique field names per row; country names; three-letter currency codes; three-digit numeric codes; minor-unit syntax; no conflicting repeated currency definitions; and exact EGP 818/2 check.
- Classification is deliberately preliminary: candidate rows are reported for review only; funds, precious-metal/special-purpose codes, N.A. precision and missing metadata are excluded. It is not a supported-currency allowlist.
- Ran an equivalent local validation against the original uploaded bytes: success; 47,491 bytes; SHA-256 matched; publication date 2026-09-17; 280 rows; 277 rows with a currency code; 178 distinct codes; 155 distinct candidate codes for review; no conflicting repeated definitions; EGP row 818/2. Exclusions reported: 10 fund rows, 3 missing code/numeric rows, 7 N.A. rows not already classified as special, and 6 special/precious-metal codes.
- The validator was reviewed and corrected for regex escaping and exclusion precedence before recording. This local Python execution does not claim CircleCI execution of the Python utility; exact-head repository CI is checked separately.
- No normalized dataset was generated, no currency row was seeded, no registry release/activation occurred, and no production code or financial record changed.


### Validator hardening follow-up

The offline validator now also validates the publication date as a real calendar date (not only a YYYY-MM-DD-shaped string). The corrected validator was re-run locally against the original uploaded XML with the expected SHA-256 and publication date; it returned the same 280-row / 178-code / 155-candidate summary and exact EGP 818/2 evidence. Latest validator commit: `cfd16ba04f253d9419e2c5fd01bc6fd743c00cdb`. No database import or runtime activation.


## 51. ISO 4217 validator hardening and CircleCI integration — 2026-11-21

- Hardened `scripts/validate-iso4217-list-one.py`: strict allowed XML row fields and `CcyNm` attributes; real calendar-date validation; repeated alpha-code definitions must agree on currency name, numeric code, precision and fund marker; numeric codes cannot map to multiple alpha codes; existing XML size/DTD/entity/code/precision/EGP checks remain.
- Added the offline validator to `.circleci/config.yml` in the verify job, pinning the exact artifact SHA-256 and publication date. This step performs no database writes and does not seed or activate currencies.
- Updated the active registry plan to remove stale no-vendoring/licensing prerequisites that were superseded by the owner's explicit authorization, while preserving the technical release gates and separate owner activation decision.
- Exact-head CI is pending until the current commit status is queried. Do not claim the validator CI step passed before CircleCI completes.
- No schema/migration, currency row seed, runtime resolver, product/order writer, historical record, FX behavior, TAHAWY behavior, commission calculation, payout, deployment, merge or production activation changed.


## 52. Immutable currency-release schema and activation contract — 2026-11-21

- Added `docs/CURRENCY-REGISTRY-IMMUTABLE-RELEASE-SCHEMA-DESIGN-20261121.md` as a detailed additive schema proposal.
- It separates immutable source release headers, release-scoped canonical definitions, purpose-specific eligibility, append-only review events and append-only purpose-scoped activation events. Active release is derived from an authorized event, never a mutable `active` flag or mere import completion.
- It defines exact currency tuple propagation, legacy-unknown handling, separate FX source/target releases, TAHAWY claim/reversal lineage, migration order, and invariants to preserve 0183/0184 and current commerce/commission behavior.
- This is design only. No registry schema, migration, resolver, seed, active release, or runtime behavior was added. Existing EGP-only product creation, existing EGP precision snapshots, 2.5% commission policy, historical orders and financial ledgers remain unchanged.
- CircleCI for the exact previous source/doc commit was pending at last query; final CI must be checked on the latest branch HEAD.


## 53. Deterministic normalized currency review manifest — 2026-11-21

- Extended the offline List One validator with optional `--manifest-output`. It emits deterministic JSON normalized to one record per distinct alphabetic code, retaining numeric code, name, minor digits (NULL for N.A./missing), source classification, sorted source country/territory names, source-row count, and review-only candidate flag.
- Classification separates funds, precious metals, special-purpose codes, N.A./missing precision and ordinary-currency candidates. Every row explicitly has `eligible_for_commerce=false`; manifest metadata states no release creation, DB seed or activation.
- CircleCI now generates `artifacts/currency/list-one-review-manifest.json` and stores it as a build artifact after validating the exact pinned source checksum/date. This provides a reproducible review deliverable without checking a second derived copy into source control or introducing a production allowlist.
- This CI path is read-only with respect to application databases and financial state. It does not change EGP-only product creation, existing order snapshots, FX/TAHAWY, or the 2.5% commission policy.
- Exact-head CircleCI execution must pass before this manifest-generation step is considered verified; pending status is not success.


## 54. Currency validator regression tests added to CI — 2026-11-21

- Added `tests/test_iso4217_list_one_validator.py` using Python standard-library unittest and temporary XML fixtures.
- Coverage: deterministic one-code normalization across repeated country rows; zero-digit versus N.A. distinction; 3-digit precision; fund/precious-metal/special-purpose classification; candidate-only/no-commerce-eligibility manifest; source row count; repeated alpha-code definition conflict; numeric-code collision; DTD/entity rejection; expected-checksum mismatch.
- Corrected the fixture to preserve the validator's EGP singleton assertion while using repeated JPY country rows for the normalization test.
- Added the unittest discovery command to CircleCI immediately after generating/storing the review manifest.
- The suite is committed but not yet claimed passed; exact-head CircleCI must finish. No Bun tests, application DB, registry schema, runtime currency writer or financial state were changed by this test addition.


## 55. Superseded unsent dataset-rights inquiry draft — 2026-11-21

Marked `docs/CURRENCY-DATASET-LICENCE-CLARIFICATION-REQUEST-DRAFT-20261121.md` as an unsent historical draft. The owner's explicit repository/use authorization supersedes it as a prerequisite for retaining or integrating the artifact within SWENETR. Do not send or reopen the same inquiry without a new owner instruction or materially contradictory evidence. This is not an independent legal opinion or a SIX-issued licence. Technical release and activation controls remain separate.


## 56. Pure immutable currency-release resolver implemented — 2026-11-21

- Added `src/lib/commerce/currency-definition-registry.ts`. This pure TypeScript domain module resolves a purpose-scoped active currency definition from a trusted server-loaded snapshot; no database adapter or production call site exists yet.
- It validates release hash/date, canonical code shapes, definition uniqueness, numeric-code uniqueness, purpose eligibility, event sequence uniqueness and complete precision. It has no Intl/ICU fallback and no client-supplied release ID input.
- Activation events require an exact approval-event reference. A later suspension/re-approval makes the old activation stale; a new explicit activation event is required. Deactivation is a terminal latest event for that purpose until a later explicit activation.
- Added `tests/currency-definition-registry.test.ts` for active resolution, release supersession, suspension/re-approval, deactivation, fund/N.A. exclusion, zero-digit currency, invalid calendar date, numeric collision and accessor safety.
- No DB schema, migration, seed, activation writer, product/order integration, historical backfill, FX settlement, TAHAWY cash settlement, payout, commission change, deployment or merge occurred. Existing EGP-only behavior and 2.5% commission remain unchanged.
- Exact-head CircleCI must pass before treating the new Bun tests and resolver as verified. Local Bun execution is unavailable in this environment.


## 57. Exact-head CI verification for currency artifact pipeline and resolver — 2026-11-21

- Exact commit tested: `d6a65bbfcb91f1be3bfe64d83f7dfd784d204b35`.
- GitHub commit status: `ci/circleci: verify = success`, updated 2026-11-21T04:46:57Z. The successful verify job includes the pinned ISO XML validation + review-manifest generation, Python unittest regression suite, Bun test suite (including the new resolver tests), lint, typecheck, local D1 migration smoke test, and configured build/transport checks.
- This exact-head CI success verifies the code and configuration at SHA `d6a65...`. Subsequent documentation-only commits below are not yet CI-verified until the current HEAD receives its own status.
- CI success does not prove a hosted/deployed D1 migration, production registry release, production currency activation, external deployment or public launch.
- PR #77 remains open, draft and unmerged. No merge/deploy/activation was performed.


## 58. Release-isolation regression and latest CI confirmation — 2026-11-21

- Extended `tests/currency-definition-registry.test.ts` to prove that two verified EGP definitions with the same currency code and exponent but different immutable release IDs produce different `getVerifiedMoneyGroupKey` values.
- Exact commit `e141fd4328d4cddc4aa8dcb5b2acc9c3b22d085a` reports `ci/circleci: verify = success` at 2026-11-21T04:48:22Z. This includes the validator + manifest generation, Python validator regression suite, Bun resolver/release-isolation tests, full Bun tests, lint, typecheck and configured local migration/build checks.
- PR #77 remains open, draft and unmerged. No hosted D1 deployment, registry seed/activation, merge or public launch.


## 59. Currency writer-inventory status reconciliation — 2026-11-21

- Appended a current superseding status to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`, distinguishing completed source artifact/validator/resolver evidence from the remaining full schema/writer/read-model/fixture work.
- The current status closes the owner's artifact-inclusion/use authorization, exact byte preservation, offline parser/manifest pipeline, validator regression tests, pure resolver and same-code/same-exponent/different-release grouping test.
- Remaining P0 work is explicit: complete semantic table/writer/read-model/trigger inventory; populated pre-registry migration-tail fixture; immutable registry tables and activation writer; tuple propagation through all financial descendants, FX/gold and TAHAWY; read-model and UI adoption; separate hosted D1 evidence.
- Exact current HEAD `d35f32298400908f2933525a7c172ea2c6bb7884` reports CircleCI verify **success** at 2026-11-21T04:49:40Z. PR #77 remains draft/open/unmerged.
- No production schema, currency seed, release activation, historical backfill, financial behavior, 2.5% commission logic, merge, deployment or public launch changed.


## 60. Historical currency-definition resolver and lifecycle regression — 2026-11-21

- Added `resolveHistoricalCurrencyDefinition` to the pure registry module. It resolves an exact persisted release/currency/purpose tuple using prior approval and prior purpose activation evidence; it does not consult the current active pointer.
- Historical lookup deliberately continues to interpret records after release suspension, retirement, supersession or deactivation. New-write resolution remains fail-closed unless the latest purpose activation is active and references the latest approval event.
- Added tests proving historical interpretation survives suspension/retirement/deactivation, while the active resolver rejects the same release for new writes; tests also reject missing approval or activation evidence.
- No DB adapter, schema/migration, release seed, activation writer, production call site, backfill or currency enablement was added.


## 61. Historical currency resolver CI verification — 2026-11-21

- The active and historical resolver paths plus their lifecycle tests are included in `c44985ee4da12c19ba0b01458ee6c8752f63967f`.
- CircleCI `ci/circleci: verify` succeeded on that exact SHA at 2026-11-21T04:51:53Z. This includes the validator/manifest generation, Python regression suite, Bun tests for active and historical resolver behavior, lint, typecheck and configured local migration/build checks.
- Historical resolver tests prove a retired/deactivated release remains interpretable for an existing persisted tuple while the active resolver rejects it for new writes.
- No production database schema, release seed, activation writer, product/order integration, historical backfill, hosted D1 operation, merge or deployment.


## 62. Runtime precision lookup call-site map — 2026-11-21

- Traced direct `getCurrencyMinorDigits` production calls in the inspected commerce modules: product create, product price update, TAHAWY/reporting FX target precision in `commerce.functions.ts`, and reporting conversion target precision in `currency-conversion-writer.ts`.
- Product/order source precision is currently EGP-only and is snapshotted by migrations 0183/0184; the target FX legs still use runtime Intl. Future replacement is purpose-scoped: `commerce_transaction` for product price writes and `fx_target_display` for target display legs. FX source precision must inherit the immutable source order tuple.
- This is a focused call-site trace, not a claim that every repository import was exhaustively AST-searched. No runtime code or product currency policy changed.
- Validator + resolver tests passed in CircleCI on exact code commit `82cbae254d104a1df10a7b5d999f507df91c044a` at 2026-11-21T04:53:22Z.


## 63. Latest registry pipeline verification — 2026-11-21

- Exact branch HEAD before this index note: `592180f31391613f8acbe9aebd56a159344d264d`.
- CircleCI `ci/circleci: verify` reports **success** at 2026-11-21T04:54:17Z on that exact SHA. It includes offline List One XML validation, deterministic review-manifest artifact generation, Python validator regression tests, Bun active/historical currency resolver tests (including same-code/same-exponent/different-release grouping and historical supersession), full Bun tests, lint, typecheck and configured local migration/build checks.
- No hosted D1 execution, production registry storage/seed/activation, additional currency enablement, historical backfill, FX settlement, TAHAWY cash settlement, payout, merge or deployment.
- PR #77 remains open, draft and unmerged.


## 64. Exact current HEAD CI confirmation — 2026-11-21

- Commit `930dca60ef431ffbd981624a4d3ffb4353d9f705` reports `ci/circleci: verify = success` at 2026-11-21T04:54:44Z.
- This exact commit includes all current List One artifact, validator, review-manifest, Python regression, immutable-release resolver, historical resolver, resolver tests and documentation updates.
- PR #77 remains open, draft and unmerged. No production registry seed/activation, hosted D1 deployment, merge or public launch.


## 65. Offline review-manifest → typed candidate adapter — 2026-11-21

- Added `src/lib/commerce/currency-definition-candidate.ts` and `tests/currency-definition-candidate.test.ts`.
- The strict adapter validates the pinned List One manifest and emits a review-only typed candidate, not a `CurrencyRegistrySnapshot` or operational release. No release ID, purpose policy, approval event, activation event, DB write or production call site is possible through this adapter.
- It verifies artifact provenance shape, calendar date, manifest state, source row-count reconciliation, distinct alphabetic/numeric codes, EGP numeric 818/exponent 2, sorted country provenance, and all activation flags remain false. It preserves zero and source exponents above the current operational range without coercion; N.A./missing precision remains NULL with source classification retained.
- Regression cases cover successful normalization, 0 precision, N.A. classification, source exponent 5, activation-claim rejection, row-count drift, duplicate numeric mappings, invalid EGP provenance, path traversal and accessor-backed properties.
- CI for exact commit `f04703ea6e0da788e208694b4bb2a0b6b775ce23` was pending at initial status check. Do not claim tests pass until exact-head status reports success.
- No migration, schema, release seed, currency enablement, historical backfill, financial behavior, commission policy, merge or deployment changed.


## 66. Actual List One manifest adapter integration verified — 2026-11-21

- Added `scripts/test-currency-review-manifest-adapter.ts` and wired it into CircleCI immediately after Python validation generates `artifacts/currency/list-one-review-manifest.json`.
- CircleCI now parses the actual pinned List One manifest (not only a synthetic fixture) through `parseCurrencyDefinitionReviewCandidate`, verifies EGP numeric code 818/exponent 2, distinct definition count and review-only/non-operational state.
- Tightened candidate parsing: canonical repository-relative paths reject traversal and Windows separators; unassigned source rows are structurally validated; total source rows reconcile across assigned and unassigned rows; ordinary review candidates require a numeric code and supported exponent; source exponents above four remain preserved as non-operational source facts.
- Added regression coverage for unassigned row preservation and malformed unassigned-row evidence.
- Exact commit `737eca6ecf30e06907abe3787c74e01153946d98` reports CircleCI `ci/circleci: verify = success` at 2026-11-21T05:03:44Z. This includes the actual manifest adapter step, Python validator suite, Bun test suite, lint, typecheck and configured local migration/build checks.
- No currency registry DB schema/seed/release activation, historical backfill, product/order/FX/TAHAWY runtime wiring, commission or order lifecycle change, merge or deployment.


## 67. Pinned source provenance checked end-to-end in CI — 2026-11-21

- Extended the real-manifest adapter check to pin the exact source path, SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`, byte length 47,491 and publication date 2026-09-17.
- Exact commit `1098720135e9602f8ce4860e320b9999460af14c` reports CircleCI `ci/circleci: verify = success` at 2026-11-21T05:04:55Z. This validates the full chain: pinned raw XML → offline validator → generated review manifest → strict typed review candidate.
- No operational release, purpose eligibility, approval/activation, DB migration/seed, runtime currency behavior, commission behavior, merge or deployment.


## 68. Populated currency precision migration compatibility test — 2026-11-21

- Added `tests/test_currency_precision_migration_upgrade.py` and a CircleCI step using Python unittest discovery.
- The test executes the actual migration SQL from 0183 and 0184 against populated pre-migration tables for products, orders, Association minor rewards, Association TAHAWY rewards and Referral Tree rewards.
- Verified invariants: existing price/amount, stock, currency, order status, timestamps and source records remain unchanged; the documented EGP product/order precision snapshot is 2; non-EGP and mismatched-order precision remain NULL; old reward source precision remains NULL; later precision/currency rewrites are blocked; unsupported non-EGP precision and orders without a source precision are rejected.
- Exact commit `0606523e8017fe54ca226ca2cc4ac00e10d6364b` reports CircleCI verify **success** at 2026-11-21T05:06:54Z.
- Scope is deliberately bounded to actual migrations 0183/0184. Full pre-registry migration-chain replay and preservation of every historical table remain open. No registry DDL, release seed/activation, release-ID backfill, financial runtime behavior, commission logic, merge or deployment.


## 69. Commission policy non-interference added to currency migration fixture — 2026-11-21

- Extended the populated 0183/0184 fixture with a commission allocation record and exact preservation assertions for commission basis, amount, rate `250` bp, rate version `commission-rate-v2-250bp`, split version `commission-split-v2-50-20-20-10`, and status.
- This makes currency precision migrations explicitly prove they do not rewrite or reinterpret the active 2.5% commission policy or its allocation snapshot.
- Exact commit `2ad511da4734f26ab74326d0bc072b5a9e844738` reports CircleCI verify **success** at 2026-11-21T05:08:53Z.
- No commission source code changed; no registry schema/seed/activation, historical release backfill, merge or deployment.


## 70. FX and TAHAWY preservation added to populated precision fixture — 2026-11-21

- Expanded the 0183/0184 populated upgrade fixture with pre-existing immutable exchange-rate snapshots, reporting currency conversions, and TAHAWY aggregation claim rows.
- The fixture now asserts these FX and aggregation records are unchanged, including source/target currencies, amount minor units, both precision exponents, rate snapshot reference, rounding/conversion rule, TAHAWY source amount/currency/exponent and claim identity.
- Existing assertions continue to preserve product/order and reward rows and the sole active 250bp commission snapshot.
- Exact commit `11cd672fcfb8938cc678988d9c3b6b39b7ed4df2` reports CircleCI verify **success** at 2026-11-21T05:11:45Z.
- Scope remains the targeted 0183/0184 migrations on a populated fixture, not a full historical migration-chain replay or hosted D1 test. No release ID is inferred and no runtime currency/FX/settlement or commission behavior is changed.


## 71. Existing 0171 commission policy guard and test-harness correction — 2026-11-21

- Reinspection found the production database already has the INSERT-only current-policy guard in \`migrations/0171_commission_allocation_current_policy_admission.sql\`. It requires new allocations to carry 250bp, \`commission-rate-v2-250bp\`, and \`commission-split-v2-50-20-20-10\`. Migration 0151's 100bp/v1 defaults are historical compatibility defaults; migration 0171 rejects any new insert that inherits or explicitly selects them. Migration 0151 separately validates exact gross-basis arithmetic and matching rate/version.
- The apparent bypass was test-only: \`tests/commission-basis-invariants.test.ts\` explicitly excluded migration 0171. Removed that exclusion so the invariant suite now exercises the actual current schema.
- Removed the synthetic post-migration 1% allocation fixture from the current commission invariant suite. Added \`tests/commission-current-policy-guard.test.ts\` to seed a synthetic historical 100bp row before 0171, apply 0171 and the complete migration tail, verify exact preservation, and test all legacy rejection cases plus a valid current 250bp allocation.
- A temporary duplicate 0235 migration was removed; no additional production schema change was needed. The populated currency migration-tail fixture continues to use 2.5% current allocations and asserts that 250bp amount/split snapshots survive 0183/0184 unchanged.
- Owner clarification remains controlling: no actual pre-launch sales exist; 2.5% applies from the first transaction after launch. No historical adjustment, receivable, liability, buyer charge, reserve change, payout, merge or deployment occurred. PR #77 remains draft/open/unmerged.
- Exact branch HEAD `3ca058298d413465ba32eb36febdc2af36c0f721` reports CircleCI `ci/circleci: verify = success` at 2026-11-21T05:30:41Z after the full-tail FX/gold fixture and documentation updates.
\n\n## 72. Full migration-tail fixture now preserves FX and gold currency lineage — 2026-11-21

- Extended the populated migration-tail test in `tests/migration-historical-backfill.test.ts` with an EGP→USD exchange-rate snapshot, reporting conversion, paired EGP/USD gold reference prices, gold-reference conversion, and a TAHAWY claim carrying the exact FX snapshot ID/source/rate/effective timestamp/context.
- The test seeds these records before the 0078 checkpoint and applies the remaining numbered migrations through the current tail. It asserts source/target currency and precision, FX/gold rule versions, immutable quote facts and TAHAWY claim FX provenance remain unchanged.
- This complements the existing full-tail assertions for product/order precision, 250bp commission allocation, Association/Referral rewards and TAHAWY source claims. The full-tail fixture is broader but remains curated rather than exhaustive across every currency-bearing table.
- Exact commit `b1ae76f097f0fc18ce847a2a5d4a577795f984ff` reports CircleCI verify **success** at 2026-11-21T05:29:18Z.
- No registry DDL/seed/release activation, inferred historical release ID, FX settlement, TAHAWY settlement, payout, merge or deployment.


## 73. Exact owner Budget Surplus totals and currency-separated merchant sales read model — 2026-11-21

- Merchant dashboard review confirmed fulfilled sales are grouped by `currency,currency_minor_digits` and rendered as separate currency/precision rows; no cross-currency scalar aggregation is performed. Existing query tests cover EGP and JPY with different precision.
- Found a precision hazard in the owner-only Budget Surplus read model: individual entries are bounded by migration 0081, but SQLite SUM over multiple safe-integer entries can exceed JavaScript's safe-integer range. The prior D1 result type was a JS number and could lose minor units.
- Added `src/lib/commerce/exact-minor-totals.ts`: source amounts are read as decimal text, grouped by currency/bucket/precision, and summed using BigInt. The API returns exact `amount_minor_exact` decimal strings; `amount_minor` remains a number only when safe, otherwise NULL. No TAHAWY values are converted or mixed into this live-currency aggregation.
- Integrated this helper into the owner-only `getOwnerBudgetSurplusLedger` read path. Source rows are fetched in deterministic 500-row pages until exhaustion, avoiding silent truncation at D1 result limits. It remains read-only and primary-session/owner-authorized; no ledger writes, settlement, payout or policy changes.
- Added `tests/exact-minor-totals.test.ts` and strengthened `tests/owner-financial-read-model-contract.test.ts` for grouped exact totals, values above Number.MAX_SAFE_INTEGER, invalid inputs, and removal of SQL SUM.
- The initial exact aggregation implementation passed CircleCI on its then-current head; the later pagination correction requires separate exact-HEAD verification.


## 74. Budget Surplus lifetime aggregation is paginated and exact — 2026-11-21

- Corrected a completeness issue in the first exact-total implementation: D1 `.all()` without pagination could be subject to result-size limits and silently omit later ledger rows.
- `getOwnerBudgetSurplusLedger` now fetches all matching source rows in deterministic 500-row pages (`LIMIT ? OFFSET ?`) until a short page is returned, then aggregates the full set with the BigInt helper. The visible recent-entry list remains intentionally capped at 500; the lifetime totals are not.
- Strengthened the owner read-model contract test to require pagination and reject SQL `SUM(e.amount_minor)`. The helper separately tests grouping by currency/bucket/precision, exact totals beyond JS safe integer, and invalid values.
- Exact HEAD `0a76fc7f86e300c5b6851e78e46f2c0d5a153e3a` passed CircleCI `ci/circleci: verify` at 2026-11-21T05:43:54Z.
- No financial writes, settlement, payout, policy change, merge or deployment. PR #77 remains draft/open/unmerged.



## 105. Populated route rebuild fixture now carries fulfilled allocation evidence — 2026-11-21

- Extended the populated child-first route-graph rebuild test on branch `test/populated-stockout-rebuild-20261121` to include a fulfilled order, its immutable 250bp / `commission-rate-v2-250bp` allocation snapshot, legacy `stockout_route_fulfilled_evidence`, and `stockout_route_order_fulfillment_evidence`.
- The existing row-snapshot/DDL-round-trip assertions now preserve and compare both fulfillment-evidence rows through the rebuild, in addition to the route, chain, hop, compatibility link, order intent, order snapshot and snapshot-hop evidence.
- Exact code HEAD `e16e6006607c4f5dcbc6762d0e95830abdd4abd2` passed CircleCI `ci/circleci: verify` at 2026-11-21T17:17:43Z.
- This remains a disposable SQLite migration-harness test. The fixture does not yet populate horizontal entitlements or transaction-referral reward rows, does not execute the complete settlement guard after rebuild, and does not prove hosted D1 migration-runner behavior. The production route-graph migration remains unauthorized and unimplemented.
- No commission policy, production schema, ledger balance, payout, settlement, merge or deployment changed.


## 106. Populated rebuild also asserts external order/allocation immutability — 2026-11-21

- Extended the populated route-graph rebuild fixture to snapshot the complete `orders` row and its `commission_allocations` row before the child-first DDL round-trip, then assert exact row equality afterward.
- This proves the rebuild fixture preserves the external order and allocation records referenced by the route fulfillment evidence, in addition to preserving all ten route/evidence graph tables and their captured schema objects.
- Exact code HEAD `3b5a6cdaceff8fb265bfec4b10faf3e1243d9136` passed CircleCI `ci/circleci: verify` at 2026-11-21T17:18:39Z.
- Remaining populated-fixture gaps are horizontal entitlement and transaction-referral reward rows, explicit post-rebuild settlement-guard replay, and hosted D1 migration-runner acceptance. The current work remains test-only; no production route schema/API change is authorized or implemented.
- No commission policy, production ledger, financial balance, payout, settlement, merge or deployment changed.


## 107. CI/test-harness provenance discrepancy discovered — 2026-11-21

- A separate source audit found a mismatch that prevents treating the green CircleCI status as conclusive proof that the stockout migration fixture executed: the tracked repository tree on `test/populated-stockout-rebuild-20261121` contains only four SQL files under `migrations/` (`0001`–`0004`), and none defines `stockout_referral_routes`, `stockout_route_chains`, or the dependent evidence tables.
- `tests/stockout-referral-routes-migration.test.ts` builds its database exclusively by enumerating `../migrations/`, then immediately inserts the stockout route graph. The source tree and test setup therefore do not reconcile with the observed green CircleCI status.
- Exact-head statuses remain recorded as CircleCI success for `e16e6006607c4f5dcbc6762d0e95830abdd4abd2` and `3b5a6cdaceff8fb265bfec4b10faf3e1243d9136`; however, without the job's test-discovery/log evidence or an identified migration source, do not claim this specific test file was executed.
- PR #81 remains Draft. Next gate: inspect CircleCI test-discovery output and reconcile the migration source/path before extending or accepting this fixture. Do not merge or rely on this test as migration-preservation proof until resolved.
- No production schema/API, financial record, commission policy, payout, settlement or deployment changed.



## Live branch and verification pointer — 2026-11-21

This section supersedes only the live branch/PR/CI pointers in older checkpoint sections. Their source-review counts, historical comparisons and dated verification statements remain preserved as historical evidence.

| Item | Current observed value | Qualification |
|---|---|---|
| Control branch | `docs/execution-control-index-20261120` | PR #77; draft/open/unmerged |
| PR #77 latest verified head before this index update | `7665e2fbf992c005d3d5f776807b8968473b8eef` | Exact GitHub head inspected; latest CircleCI status success |
| PR #77 exact-head CI | `ci/circleci: verify = success` | CircleCI workflow ran the checked-in validation job; see exact-head verification addendum in PR #77 |
| PR #81 | Draft/open/unmerged; base `main`; head `3b5a6cdaceff8fb265bfec4b10faf3e1243d9136` | Focused populated stockout rebuild test; not retargeted or merged |
| PR #81 exact-head CI | `ci/circleci: verify = success` | Does not establish production migration or deployment acceptance |

The populated route/order/commission/fulfillment rebuild test is already present in the cumulative PR #77 branch in `tests/stockout-referral-routes-migration.test.ts`; its coverage is more extensive than the corresponding test file on PR #81. PR #81 has been annotated with this reconciliation. Do not retarget it to the cumulative architecture branch: the branch histories are substantially divergent, and a base change risks pulling unrelated architecture history into the focused PR.

The PR #77 CircleCI configuration includes UI/adaptation checks, ISO artifact validation, Python currency-validator tests, lint, typecheck, the automated test selection, the complete `bun run test` suite, local D1 migration smoke test, PDSE evidence/plan checks, production build, server-transport verification and AI client/server-boundary verification. A green status proves only the configured commands on the exact SHA. It does not prove hosted/production D1 behavior, authenticated browser acceptance, legal approval, payment collection, deployment or release readiness.

**This index update is a new documentation commit.** Its resulting exact SHA and CircleCI status must be checked after the commit; the preceding `be57fbc` success must not be copied to the new SHA. No merge, rebase, cherry-pick, production write, payout, deployment or public release is authorized by this pointer update.


### Current continuation — test preservation and TAHAWY provenance (2026-11-21)

- The populated route-graph rebuild regression now snapshots and compares the exact rows of the referenced order, 250bp commission allocation, held commission reserve, referral settlement header, reserve reclassifications, Referral Tree reward and Transaction Referral reward across the ten-table route/entitlement DDL round-trip. The test also retains the horizontal-entitlement evidence and settlement-commit guard checks.
- The exact PR #77 head `ad67ba391c888fb15655a2a49f20a3ec1ffde6ef` passed `ci/circleci: verify`. This is SQLite migration-harness evidence, not hosted/production D1 acceptance.
- A fresh source trace corrected the currency writer inventory: `recordMyTahawyAggregationChoice` copies `source_minor_digits` from the held reward/paired Association source and rejects unknown/invalid precision; it does not call runtime Intl to reconstruct the claim's source exponent. The missing immutable currency-definition release ID remains an open provenance gap.
- The follow-up documentation commit `7665e2fbf992c005d3d5f776807b8968473b8eef` also passed `ci/circleci: verify`. No production migration, ledger write, settlement, payout, deployment or merge occurred.

**This index update is a new documentation commit.** Check its resulting SHA independently; neither preceding exact-head CI success transfers automatically to the new SHA.


## Owner decision gate — vertical referral path grain (2026-11-21)

**BLOCKED before financial writer acceptance.** The owner-approved policy separates vertical registration ancestry from horizontal stockout transaction routing; horizontal route order must not change vertical referral weights. The active geometric weights are root-to-deepest `1:2:4:8…`, merchant-only, with customer rewards excluded.

The current implementation resolves merchant registration ancestry for every merchant in the horizontal route and divides the 20% vertical pool across all active merchant ancestry paths. This makes the vertical pool allocation dependent on the number of route merchants. The implementation and tests encode this behavior, but the retrieved owner decisions do not explicitly approve this path grain.

The likely route-independent interpretation is to allocate the vertical pool only through the final executing merchant's registration ancestry; the horizontal route continues to determine only the transaction-referral beneficiaries. This interpretation is documented as a proposal, not an approved or implemented change. Do not modify the writer/schema or mark referral settlement policy closed until the owner confirms the subject of the vertical registration chain.


## 2026-11-21 — Owner-approved vertical referral allocation grain

The owner explicitly approved the third allocation model. The vertical registration-tree pool is now divided equally in a first stage among distinct source/referring merchants in the verified stockout route. Each merchant's share is then distributed only inside that merchant's own verified merchant registration ancestry using root-to-leaf weights 1:2:4:8… . The vertical cohort is independent of the horizontal three-entitlement reward cap; that cap continues to govern only horizontal transaction-referral rewards.

The terminal receiving/executing merchant is excluded from the vertical cohort unless it independently sourced an earlier hop. When no stockout route exists, the fulfilled seller is the sole vertical subject, preserving the ordinary seller-ancestry path. A source merchant with no active verified ancestry keeps its first-stage share in referral Budget Surplus rather than redistributing it to another merchant's tree. Equal-split and geometric minor-unit remainders also go to Budget Surplus under their respective reasons. Customer ancestry remains excluded.

Implementation checkpoint: src/lib/commerce/referral-settlement-plan.ts now accepts a separate verified vertical cohort, and src/lib/commerce/referral-settlement-writer.ts derives it from route source roles (or the seller when no route exists). tests/referral-settlement-plan.test.ts was updated for the two-stage split, path independence, no-ancestry retention, terminal executor exclusion and vertical/horizontal eligibility separation. These tests are authored but are not yet executed on the current head. Exact-head CI and full writer integration verification remain pending. No migration, schema, reserve, payout, commission-rate or production-data behavior was changed.


### Exact-head CI verification for owner-approved vertical referral allocation — 2026-11-21

The exact PR #77 head `573130614c4a8afbeb72fd0fe86a06e67907a683` reports `ci/circleci: verify = success`. The checked-in `.circleci/config.yml` at that ref runs dependency installation, UI contract checks, lint, typecheck, CircleCI Smarter Testing, the complete `bun run test` suite without selective skipping, `bun run test:d1:local`, and production build. The new planner/writer cohort and regression changes are therefore included in the successful exact-head verification workflow.

This is CI evidence for the configured checks at that exact commit. No local Bun run is claimed; the D1 smoke test is local-emulator CI evidence, not hosted/production D1 acceptance. No production migration, financial settlement, reserve release, payout, merge, deployment or public release occurred. PR #77 remains draft/open/unmerged.


## 2026-11-21 — Product creation idempotency replay correction

A current-source review of `createProduct` found that exact retry reconciliation compared the stored creation payload with mutable live product fields, including current stock and price. This could reject a valid retry after the creation had committed and the listing was subsequently edited, sold from, replenished or soft-deleted.

The correction introduces a dedicated pure replay contract: same merchant, same immutable creation payload fingerprint, and exact expected canonical-identity binding. Mutable listing/inventory state is excluded from replay equality. Migration `0235_product_creation_receipt_immutability.sql` requires the idempotency key and SHA-256 fingerprint to be inserted together and prevents either receipt field from changing; legacy products retain NULL/NULL and ordinary product edits/restocks remain allowed.

Regression coverage includes the pure helper, API source-contract checks, and a full ordered-migration SQLite test for receipt immutability, mutable listing/stock behavior, incomplete receipt rejection and legacy compatibility. Exact code/test head `6d2a2966edf0988ed8e90acfc35335889286d046` reports CircleCI `ci/circleci: verify = success`, including the complete Bun test suite, local D1 migration smoke, lint, typecheck and build. No local Bun run or hosted D1/browser acceptance is claimed.

No historical order, inventory balance, commission, referral, Association, TAHAWY or Budget Surplus fact was changed. Commission remains 2.5% from public launch. No payout, settlement, production migration/write, merge or deployment occurred.


## 2026-11-21 — G-02 bounded-context dependency semantics audit

A static parse of the provisional 16-record bounded-context registry found no dangling dependency IDs but did find two strongly connected components: a ten-context commerce/financial component (Identity & Access, Merchant & Business Workspace, Supplier Workspace, Product & Catalog, Inventory & Availability, Order Management, Route & Fulfillment, Pricing & Currency, Attribution & Commission, Financial Ledger) and a two-context Governance & Trust ↔ Independent Assurance component. Demand & Customer is not in the ten-context cycle.

These cycles may describe legitimate interactions, not implementation prerequisites. Because the registry's dependency edges are currently untyped, they must not be interpreted as an acyclic execution graph or passed to a topological scheduler. G-02 remains open for owner review of context boundaries and explicit edge semantics (interaction/fact consumption, authorization, command coordination, strict implementation prerequisite). No candidate context was deleted/merged, and no registry/schema/runtime or module boundary changed.


## 2026-11-21 — G-03 current 48-export authorization source map

Current source scan of `src/lib/api/commerce.functions.ts` found 48 server-function declarations (39 commerce/core + 9 AI-support) at blob `07bf497d50ce585fd26f5fa4baf5b52198598e23`. The actor/authorization matrix now has 48 rows with current line numbers, and the direct-SQL map adds the ten exports absent from its historical 38-export baseline.

The nine canonical-identity reviewer/admin endpoints preserve separate trust anchors: configured `SWENETR_ADMIN_USER_ID` for owner/admin lifecycle and reviewer authority administration; active independent-reviewer grants for adjudication, case evidence, impact review and disposition. Submitter, adjudicator and disposition actor separation remains explicit. Route-source scan correction: all nine canonical-identity review endpoints are imported/called by `src/routes/admin.product-identity-review.tsx` and covered by `tests/admin-product-identity-review-route.test.ts`. No navigation link from `developer.tsx` or `dashboard.tsx` was found. `build`/`typecheck` run `tsr generate`; deployed browser role-session acceptance remains open. in the reviewed route set; a reviewer backend API is not a completed UI journey.

This is static source mapping only. G-03 remains open for full SQL predicate/helper/trigger/DTO closure, generated route reachability, cross-tenant adversarial tests and Worker/D1 acceptance. No role schema, route/UI, identity merge, financial correction, payout or production change was made.
