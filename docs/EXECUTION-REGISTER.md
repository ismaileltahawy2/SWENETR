# SWENETR — Master Execution Register
**Baseline checkpoint:** 2026-10-20  
**Status:** Living execution ledger; additive to the Master Project Plan.  
**Owner constraints:** zero-cash unless separately approved; preserve every accepted requirement and its provenance; no public Higgsfield gallery publishing; do not delete project versions; do not merge to `main`, deploy, change production secrets/data/DNS/access controls, or move money without the required explicit authorization.

## Operating rules
1. This register orders execution; it does not cancel, replace, or downgrade approved ideas.
2. Each task must carry a status: `NOT STARTED`, `IN PROGRESS`, `CODED`, `TESTED`, `BLOCKED`, or `PRODUCTION VERIFIED`. A green CI run is not production verification.
3. No work item is complete without evidence appropriate to the claim: code/commit, tests, review, and (where relevant) authenticated production evidence.
4. New owner-approved requirements are recorded with approval date and source; assistant proposals remain unapproved until the owner accepts them.
5. Money, legal eligibility, user identity, attribution, and commission changes fail closed when ambiguous. Reserve/hold rather than guess or pay.
6. Financial isolation is a permanent architecture invariant: each approved sales scheme has its own ledger, eligibility rules, versioned rates, reversals, reconciliation and settlement; any allowed scheme stacking requires an explicit owner-approved rule.
7. Every change must preserve the historical milestone **“ولادة الفكرة واختيار الاسم” — 1 October 2026**.

## Priority order

### P0 — Preserve, inventory, secure, and establish a truthful baseline
- [x] Keep the GitHub source repository and living Master Project Plan.
- [x] Record the permanent financial-isolation principle in architecture, master plan, and adapter status docs (2026-10-20).
- [ ] Inventory every open PR/branch, base/head relationship, code overlap, checks, and merge conflicts. No PR is merged by this register.
- [ ] Establish one dependency-aware change queue; identify duplicated or superseded branches without deleting them.
- [ ] Reproduce and document the public Higgsfield access failure for `swenetr-network.higgsfield.app` and `swenetr-trade.higgsfield.app` (`/`, `/login`, `/api/health`, `/favicon.ico` previously returned HTTP 401 `unauthenticated`). Diagnose from platform/edge evidence; never disable protection based on guesswork.
- [ ] Verify the complete source/config/platform-binding migration from Higgsfield into GitHub; current README says migration is incomplete.
- [ ] Keep secrets, customer records and production database exports out of source control.
- [ ] Keep zero-cash constraints, no community gallery publication, and no deletion of project versions.

### P0 — Security and release gate
- [ ] Review and consolidate the security fixes represented by draft PRs #9, #10, #11, #12, and #13 without losing any fix. Resolve branch dependencies and rerun checks on the final candidate.
- [ ] Verify authentication/session lifecycle, role checks, password handling, login/registration rate limits, edge-IP trust boundaries, owner-scoped products, and guest/public endpoint throttles.
- [ ] Add/verify tests for server-side authorization, direct object references, concurrent requests, duplicate order submission, stock reservation/restoration, rollback and invalid state transitions.
- [ ] Separate demo/seed inventory from genuine merchant offers and make demo status unmistakable.
- [ ] Validate UI contract, lint, TypeScript, full automated tests, standard production build, Cloudflare build, dependency/adaptation checks and migration/schema tests.
- [ ] Test actual authenticated production flows only when access is available and safe. Do not create destructive or unnecessary live test data.

### P1 — Financial constitution and isolated commission architecture
- [x] Owner approved the 1% gross-sale commission split: 50% project, 40% referral participant, 10% Merchant Association pool (2026-10-20).
- [x] Add an integer-minor-unit calculator, deterministic allocation and Association distribution helper on the draft branch; CI passed on code commit `d1a1b51e5ae9d50cc278f00531872c5dd3bcbdef`.
- [x] Add draft schema for scheme allocation, Association rewards, reserves and canonical product identity.
- [ ] Enforce genuinely separate ledgers for direct sales, referral/affiliate, agency, Association, alternative routes and future schemes; shared orchestration must not mean shared or mutable balances.
- [ ] Add immutable transaction-level scheme attribution and effective-dated configuration versions. Existing transactions must keep their original rules after future configuration changes.
- [ ] Add owner-authorized change governance for percentages, caps, stacking priorities and new commission-bearing schemes; fail closed without authorization.
- [x] Add initial database triggers preventing edits/deletes to Association allocation/reward/reserve monetary facts and canonical identity review events; status-only lifecycle updates remain allowed. Added tests. Broader per-scheme ledger and compensating reversal entries remain pending.
- [ ] Extend database-enforced append-only audit/accounting coverage across all scheme ledgers and add safe compensating entries for reversals.
- [ ] Verify exact commission conservation, rounding, caps, zero/odd minor units, large safe values, multi-scheme conflicts, retries, concurrent fulfillment and replay.
- [ ] Build independent accounting reconciliation and second-level audit evidence; no agent may approve its own output.
- [ ] Build role-scoped financial screens: show each participant only their own attributable amount, basis, scheme, status, reserve/hold reason and settlement history.
- [ ] Keep all rewards held/not payable until identity, attribution, legal, reversal, reconciliation and payout gates are met.

### P1 — Close Association and referral eligibility gates
- [ ] Implement verified referral-code ownership/attribution and buyer identity, anti-self-referral, fraud checks and attribution windows. Until then the 40% share remains reserved.
- [ ] Implement authorized Association product-identity review UI and securely configure the admin binding; identities remain unverified by default.
- [ ] Add exact-product/specification matching tests and moderation for duplicate/incorrect identities, seller exclusion, active Association membership, deleted/hidden/inactive listings, and merchant deduplication.
- [ ] Implement cancellation, refund, return, chargeback, dispute and reversal lifecycles with auditable compensating entries.
- [ ] Implement payout approval, reconciliation, reserve release rules, payout idempotency and lawful/tax treatment before any actual payout.
- [ ] Verify migration compatibility and batch/transaction semantics against an isolated real D1 test database before any production migration.

### P1 — Core commerce readiness and production access
- [ ] Verify merchant registration/login/logout and role-aware redirects.
- [ ] Verify create/edit/delete own product; reject deletion/modification of another merchant's products.
- [ ] Verify customer order lifecycle, merchant acceptance/fulfillment/cancellation, stock decrement/restoration and duplicate submissions.
- [ ] Diagnose the validation error `value must be <=` using a reproducible request and exact field; add a regression test.
- [ ] Verify product prices cannot round down to zero minor units.
- [ ] Verify merchant-specific accounting and order history without leaking other merchants' data.
- [ ] Do not call the website production-ready until live login and commerce flows are authenticated and externally tested.

### P2 — Responsible pilot, policy, legal and operational support
- [ ] Complete privacy notice, terms, contact/support, data retention/deletion and complaint/dispute handling.
- [ ] Review customer phone/address access and data minimization.
- [ ] Define merchant/supplier terms, referral/agency/Association terms, consumer disclosures, tax/accounting and jurisdiction-specific requirements with qualified review.
- [ ] Establish manual supplier/order confirmation, inventory freshness, fulfillment evidence, cancellations and customer communications.
- [ ] Review business verification thresholds and obligations; do not turn a discussion example into a legal rule without jurisdiction-specific review.
- [ ] Establish backup/restore procedures and test restoration before launch.

### P2 — Approved storefront and brand requirements
- [ ] Preserve premium cinematic scroll-reactive design, black/gold Egyptian/Arabic identity, mobile-first responsive behavior and equivalent feature parity on mobile.
- [ ] Verify public counters, product search, merchant search, compact product cards and “Store/المتجر” naming.
- [ ] Verify category hierarchy plus merchant-controlled new category creation.
- [ ] Verify merchant-only product deletion, footer links (Contact, About, Suggestions, Terms), wordmark styling and curved controls.
- [ ] Implement and test global language selector and font fallback per language/role; verify Arabic RTL and English and all supported languages.
- [ ] Keep login/join choices consistent with approved flow; do not add a separate sign-in button if it conflicts with the approved join design.
- [ ] Treat welcome music as a future original branded audio feature; respect autoplay/browser restrictions and user controls. No third-party soundtrack copying.
- [ ] Re-run accessibility, performance, responsive and visual QA after implementation; no generic/basic placeholder design presented as final.

### P3 — Approved commerce differentiators and integrations
- [ ] Referral links/affiliate sales with verified attribution, separate books, anti-fraud and reversals.
- [ ] Agency model, alternate supplier/route fallback and customer consent where required; one active order route at a time unless explicit policy says otherwise.
- [ ] Dropshipping, alternative suppliers, Local Brand Launchpad and supplier onboarding.
- [ ] Opportunity Exchange, Reverse Marketplace, Collective Buying, Dead Stock Recovery, Product Substitution Graph, Digital Twin, Deal Passport, Offline Continuity, Unified Platform Bridge, exportable merchant data, safe testing, cost/feasibility engine.
- [ ] Authorized external commerce/social/job/service/investment connectors only where legal and technically permitted; prioritize by value, cost and permission.
- [ ] ContactCars-style vehicle lead/sales routes and other verticals only with verified data/consent and a clear partner model.
- [ ] Preserve merchant choice for named partner/system route/disable settings and auditable referral-after-sale rules.

### P3 — Unified Store OS and AI governance
- [ ] Unified product, inventory, order, merchant and channel core; product entered once and propagated only through authorized connectors.
- [ ] POS, QR/barcode, online/in-store sales, merchant accounting, daily reporting and sales/profit/channel dashboards.
- [ ] Multi-activity Adaptive Store OS and role-aware interfaces for customer, merchant, factory, importer, farmer and other approved roles.
- [ ] Executive AI Office and distinct accounting, legal/commercial, development, quality, reviewer, second-level reviewer and administrative agents.
- [ ] Zero-Trust privacy/security/transaction integrity; configurable autonomy, least privilege, human approvals for high-impact actions, logs and emergency stop.
- [ ] Government/trade gateway and global legal/regulatory/dispute workflows only after authoritative sources and jurisdiction are defined.

### P4 — Scale, resilience and globalization
- [ ] Select and verify independent hosting path only after full source/config/bindings, cost, account access and D1 migration readiness are established.
- [ ] Custom domain only when DNS access and cost are confirmed; no unapproved paid services.
- [ ] Internationalization, currencies, localized taxes, legal terms, suppliers, shipping/payment providers and dispute processes.
- [ ] Performance, accessibility, backups, restore drills, incident response and post-release monitoring.
- [ ] Ongoing daily/weekly release review: compare accepted requirements, source code, tests, production evidence, outstanding risks and versioned decisions.

## Current repository snapshot (2026-10-20)
Open draft PRs observed: #13 Association pool; #12 minimum product price/referral commission fixes; #11 and #10 IP-wide login limiter; #9 auth/public commerce security; #8 documentation/account network/referral economics; #7 role-aware auth redirect; #5 and #4 AI agent governance/architecture; #2 isolated Cloudflare adapter. All remain unmerged at this checkpoint. PR #4 and #2 were reported as not mergeable in the initial snapshot; inspect actual conflict details before changing them. No branch or PR should be deleted as a cleanup shortcut.

## Immediate next work order
1. Inspect and reconcile PR dependency graph and branch diffs; preserve fixes and avoid duplicate/conflicting changes.
2. Audit migration `0005_merchant_association_pool.sql`, accounting write paths and order transitions; add focused schema/accounting isolation tests.
3. Add database enforcement/tests for immutable audit events and idempotent allocations without blocking legitimate status transitions.
4. Implement verified attribution and reversals before marking any commission payable.
5. Re-run full CI on the final candidate branch and report exact run IDs and remaining gates.
6. Continue investigating Higgsfield 401 from platform evidence while core source work continues.


## Execution checkpoint — 2026-10-20 06:32 UTC
- Created this register on `feat/merchant-association-pool` (commit `ee554cdc458fcdcdf0330056f44c240feeec21cf`).
- Added database triggers in `migrations/0005_merchant_association_pool.sql` to reject updates/deletes to identity-review events, reject deletes of commission allocations/rewards/reserves, and prevent rewriting their monetary/attribution facts while allowing lifecycle status changes.
- Added regression test `financial facts and identity-review evidence cannot be rewritten or deleted` in `tests/schema.test.ts`.
- CI run `39380875718` completed successfully on code commit `6b64dcc506fd571b72bd4df2655080c5a47f9137`: UI contract, adaptation contract, TypeScript, automated tests, Cloudflare Worker bundle and production bundle all passed. The later commits only update documentation; no live D1 integration or production test is implied.
- Feature PR #13 remains draft/open/unmerged, based on `fix/minimum-product-price`; no live migration, deployment, payout, or production change was performed.


## Follow-up checkpoint — 2026-10-20 06:41 UTC
- Added a database-level constraint requiring `commission_minor = round(gross_minor × 1%)` using integer minor units, in addition to requiring the three allocation components to sum exactly to the commission.
- Added a schema regression test that rejects a 99-minor commission for a 10,000-minor gross order and accepts the correct 100-minor amount with a 50/40/10 split.
- CI passed for the database constraint commit `48a4337842f61a72da37720b41c01f2e42754d00` (run [39381679866](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39381679866)) and the new regression-test commit `596f4be810c718f1c4129cd3cc7737b874c713b1` (run [39381698519](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39381698519)). Both completed successfully including automated tests, Worker bundle and production bundle.
- PR #13 remains draft/open/unmerged on `feat/merchant-association-pool`, based on `fix/minimum-product-price`; mergeable at the last status check. No production migration or payout occurred.
- PR inventory check: #2 remains non-mergeable; #4, #5, #7–#13 are open drafts and unmerged. PRs #10/#11 overlap in login-IP limiter and workflow coverage and need dependency/diff reconciliation; do not merge both blindly. #9 is based on `main`; #10–#13 depend on the adapter/price-fix stack. Keep all branches intact pending review.


## Further fail-closed work — 2026-10-20 06:47 UTC
- Added database triggers that block commission allocations from entering `eligible`, `payable` or `paid` states, block Association rewards from entering those states, and block reserve release until verified attribution, reconciliation and payout controls exist.
- Added schema tests for blocked payout/release transitions. CI runs for this code were still in progress at the time of this note; do not call these latest changes verified until their runs finish successfully.
- Replaced inline product identity-key generation with `src/lib/commerce/canonical-product-identity.ts`. Matching now uses Unicode NFKC normalization, whitespace/case normalization for textual specifications, and includes the barcode while preserving leading zeros. This intentionally favors a missed match over incorrectly matching unlike products.
- Added tests for normalized equivalent specs, different model/memory/region, missing barcode and significant barcode leading zeros. CI is still pending for these commits at this checkpoint.
- A source review found PR #10 and PR #11 have the same successful-login IP limiter fix in their handler. PR #11 also syncs the fix to the adapter workflow. Updated PR #10's description to document the overlap; neither PR was merged or closed.
- Production remains unchanged. No actual payout, reserve release, live D1 migration or deployment occurred.


## Independent continuation checkpoint — 2026-10-20 14:33 UTC
- Re-read the current Association design addendum, migration 0005, commission allocator, and execution register on `feat/merchant-association-pool`.
- Confirmed safeguards present in source: integer-minor-unit 1% commission calculation; conservation of the 50/40/10 allocation; unique allocation per order; unverified canonical identities by default; seller exclusion and merchant deduplication in the distribution helper; explicit reserve for unallocated referral/Association amounts; immutable financial facts and audit evidence; payout/release blocked until required controls exist.
- Confirmed unresolved release blockers: referral code is not yet verified to a user; refund/return/chargeback reversal and reconciliation/payout lifecycle are incomplete; handler-level production-D1 atomicity and concurrency are not proven by isolated SQLite tests; legal/tax/payment review is still required before real-money activation. Therefore allocations/rewards must remain held and no payout, live migration, or deployment is authorized by this checkpoint.
- Branch comparison against `main` reports `feat/merchant-association-pool` diverged (157 commits ahead and 15 behind at comparison time). Do not merge it directly. First reconcile the branch dependency stack and changed files against the current base; preserve all existing branches and PR history.
- UI review of `hosting/cloudflare-staging-prep/src/landing-content.ts` found explicitly marked template/demo copy and a shared template preview asset. Treat that branch as staging preparation, not a finished SWENETR landing page. Replace only on an isolated UI branch after checking the actual route and responsive behavior; do not publish a community gallery as a workaround.
- This is a documentation-only checkpoint. It does not claim new tests were run, does not claim production was tested, and does not modify `main`, production D1, secrets, DNS, or deployment.

## Independent order/commission lifecycle review — 2026-10-20 14:36 UTC

**Status: REVIEWED STATICALLY; NO NEW TESTS RUN; NOT PRODUCTION VERIFIED.**

Reviewed `src/lib/api/commerce.functions.ts`, `src/lib/commerce/commission-allocation.ts`, `migrations/0005_merchant_association_pool.sql`, and the pure allocation tests on `feat/merchant-association-pool`.

### Confirmed safeguards in the inspected code
- Order creation checks that the product is active, merchant-owned, and has enough stock; the stock decrement and order insert are submitted in a database batch.
- Merchant status changes are owner-scoped and enforce pending → accepted → fulfilled; cancellation is limited to pending/accepted and attempts a single stock restoration.
- Fulfillment is conditional on the order still being accepted; the allocation is unique per order and guarded by an idempotency key/unique constraints.
- Commission arithmetic uses integer minor units, records the rule version, and the migration constrains the 50/40/10 shares to conserve the commission amount.
- Unverified canonical product identities do not produce Association candidates. Referral share is currently reserved rather than paid; Association rewards are created as held, and migration triggers block payable/paid/released states.

### Concrete release blockers / next test targets
1. **No integration evidence for D1 batch semantics.** The flow relies on `changes()` in subsequent statements, transaction rollback, and `results[0/1].meta.changes` to coordinate stock/order/allocation/event writes. Build an isolated D1 integration suite proving all-or-nothing behavior for insufficient stock, concurrent order attempts, concurrent fulfillment, duplicate retries, and injected statement failures before trusting the money path.
2. **Cancellation/fulfillment race and stock conservation need concurrency tests.** Confirm exactly one state transition wins, stock is restored exactly once, and no order can be fulfilled after cancellation under real D1 concurrency.
3. **Referral attribution is intentionally incomplete.** Fulfillment currently stores `referral_user_id` as NULL and reserves the referral share; it does not resolve a referral code to a verified owner. Keep the share reserved; do not imply it has been credited to a referrer.
4. **Reversal lifecycle is absent from this path.** Refunds, returns, chargebacks and post-fulfillment disputes require compensating entries and a tested reconciliation path before any payable status or actual transfer.
5. **Association eligibility snapshot needs hardening.** Candidate products/memberships are queried before the fulfillment batch; verify against D1 whether a membership/listing status change between read and commit can make the snapshot stale. Prefer transactional eligibility revalidation or an immutable, auditable snapshot captured consistently with the winning fulfillment.
6. **Migration compatibility remains unverified.** Migration 0005 uses `ALTER TABLE ... ADD COLUMN` without `IF NOT EXISTS`; confirm the migration runner applies each migration exactly once and test upgrade from a clean copy of the prior schema. Do not apply to production.
7. **Static tests cover arithmetic only.** The inspected `commission-allocation.test.ts` covers allocation/distribution helper behavior, not the server-function order lifecycle or real database transaction semantics.

### Guardrails
No code or schema changed in this review. No branch merge, main update, production migration, deployment, secrets change, live order, or money movement was performed. Next execution item: add/execute isolated database integration tests and fix any reproduced defect on a dedicated non-main branch; keep all payouts blocked.

## Follow-up verification attempt — 2026-10-20 14:40 UTC

- Re-read `package.json` and `tests/schema.test.ts`. The repository test command is `bun test tests/*.test.ts`; schema tests use Bun's in-memory SQLite and manually wrap representative SQL in transactions. This is useful schema/SQL coverage but is **not** a test of the deployed Cloudflare D1 batch runtime or the actual server-function handler.
- Existing schema tests already cover insufficient stock, one-time cancellation restoration in a sequential scenario, ownership/state guards, unique allocation, conserved 50/40/10 allocation, matching active merchants on verified canonical identity, immutable financial facts, and blocked payout/release states.
- Queried workflow runs associated with documentation commit `ae76342daeb5eee729befede598206f96809b274`; no associated PR-triggered run was returned. Therefore no CI result is claimed for this documentation checkpoint.
- No code change made: the highest-value remaining test is an isolated Cloudflare D1 integration test exercising the real server-function batch behavior under statement failure and concurrent requests. Bun SQLite tests alone cannot establish that runtime guarantee.
- Production deployment, live D1 migration, payouts, and main-branch changes remain prohibited until these release gates are satisfied.

## Order/Association eligibility race review — 2026-10-20 14:41 UTC

**Scope:** read-only review of `src/lib/api/commerce.functions.ts`, `migrations/0005_merchant_association_pool.sql`, `tests/schema.test.ts`, `package.json`, `.github/workflows/verify.yml`, `app.manifest.json`, and GitHub Actions metadata. No production access or data mutation.

- The order-fulfillment handler reads the order, canonical identity verification state, and Association candidate merchants/products **before** submitting the fulfillment/allocation batch. The later batch conditionally transitions the order and writes rewards using that precomputed candidate set.
- This is a concrete stale-eligibility risk: a membership/listing can be suspended, deleted, hidden, or otherwise changed after the candidate query but before the batch commits. The reward rows can then reflect a candidate who no longer qualifies at commit time. Current `eligibility_snapshot` stores canonical identity ID, rule version, and seller-exclusion flag, but not the exact eligibility facts used to select each candidate.
- **Required remediation before any reward can become payable:** revalidate candidate eligibility inside the same transactional database operation as fulfillment/allocation, or use a database-enforced eligibility snapshot/epoch that is atomically checked. Persist enough evidence to reproduce the exact product identity, active listing, active membership, seller exclusion, and rule version. If this cannot be guaranteed by D1 batch semantics, keep the reward held and do not settle it.
- The current test command is `bun test tests/*.test.ts`; existing schema tests run migrations on Bun's in-memory SQLite. `app.manifest.json` opts into D1, but `wrangler.jsonc` explicitly documents its binding IDs as placeholders and warns that preview and production share a database in the deploy path. Therefore, do **not** use that configuration to run a supposedly isolated D1 test until a genuinely separate database is provisioned and verified.
- GitHub Actions returned successful runs for several Association/product-identity commits (including exact-product identity matching); however, `/commits/c641804eabd6c7218b0a6185a3da2896bf3bbb30/check-runs` returned zero check runs. Do not label that documentation commit as CI-verified from this evidence.
- **Next execution gate:** establish a dedicated disposable D1 database and an explicit local/test binding configuration, then test: fulfillment racing with membership suspension/listing deletion; two concurrent fulfill attempts; cancellation racing fulfillment; batch statement failure/rollback; duplicate submission/idempotency; and exact persisted eligibility snapshots. Until those tests pass, Association rewards remain held and no live migration, payout, or deployment is authorized.



## Test harness inventory and settlement invariant — 2026-10-20 14:44 UTC

- Re-read all test names in `tests/schema.test.ts` and the complete `.github/workflows/verify.yml` step list. The suite has 13 named tests covering migration shape, membership enrollment, order creation/cancellation, stock guards, allocation conservation, exact verified identity matching, immutable financial facts, the 1% rate, and payout blocking.
- No Cloudflare D1/Vitest Workers harness or actual `D1Database` test binding is present in the inspected test file or workflow. Existing tests are valuable SQLite-level tests but cannot establish Cloudflare D1 transaction behavior or exercise the real `createServerFn` handlers.
- The workflow includes UI/adaptation checks, typecheck, Bun tests, and build steps. The latest returned successful runs are for earlier source commits; the documentation-only checkpoint does not have its own check run. No claim is made that tests were executed in this session.
- Implementation invariant for the next code change: if a candidate becomes ineligible between discovery and fulfillment, the batch must not pay/create an Association reward for that candidate **and must preserve the corresponding amount in a held reserve**. A guard that merely skips the reward insert is insufficient because it can break the conservation of the Association pool. Eligibility validation, reward writes, and reserve accounting must share a transactionally consistent snapshot; test the sum of rewards + reserve against the allocation's Association pool.
- Do not implement a superficial test-only SQL guard or claim an emulated SQLite test proves D1 semantics. First establish a disposable local/remote D1 test database configuration that cannot resolve to the shared preview/production database, then exercise actual server-function/database behavior. Keep payouts disabled until refund/reversal and reconciliation flows also exist.



## D1 integration-test execution gate recorded — 2026-10-20 14:49 UTC

- Opened GitHub Issue [#14](https://github.com/ismaileltahawy2/SWENETR/issues/14) to track isolated Cloudflare D1 integration coverage for actual fulfillment/cancellation handlers, concurrency, statement-failure rollback, stock conservation, idempotency, migration repeatability, and Association eligibility races.
- Added a linked execution-gate comment to draft PR [#13](https://github.com/ismaileltahawy2/SWENETR/pull/13). The PR remains unmerged and draft; no code or production configuration was changed in this step.
- Current test inventory remains unchanged: Bun in-memory SQLite schema tests exist, but no verified isolated D1 integration harness has been established. No tests were run as part of this checkpoint, and no new CI pass is claimed.
- Acceptance invariant: for every allocation, persisted Association rewards plus Association reserves must equal the allocation's Association pool. Eligibility checks, reward writes and reserve accounting must not allow stale candidates or lose amounts during a race/failure.
- Next safe action: inspect Wrangler/runtime options and repository CI constraints, then design a disposable D1 test setup with explicit non-production isolation. Do not use placeholder/shared bindings, run migrations against production, release reserves, pay rewards, merge PRs, or deploy.


## Fulfillment batch failure-path review — 2026-10-20 14:50 UTC

**Scope:** read-only review of the current `updateOrderStatus` fulfillment handler in `src/lib/api/commerce.functions.ts` and the migration's uniqueness constraints. No application code or runtime data changed.

- **Additional integrity risk to cover in Issue #14:** the fulfillment batch first conditionally changes an accepted order to `fulfilled`, then inserts the commission allocation with `INSERT ... SELECT ... AND NOT EXISTS`. If the insert affects zero rows because an allocation already exists or the predicate no longer holds, this is a no-op rather than necessarily a SQL error. The handler checks `results[1].meta.changes` only *after* the batch returns and reports an error, but that post-batch check does not itself undo a previously committed order transition. This can leave an order marked fulfilled without a newly recorded allocation if the no-op path is reachable.
- **Required fix/test:** make the order transition and exactly-one allocation all-or-nothing using a database operation whose failure rolls back the whole state change; explicitly test a pre-existing allocation/idempotency conflict and assert the order remains in its prior state if allocation creation cannot occur. Do not assume a conditional zero-row statement automatically rolls back a D1 batch.
- The same D1 integration harness must establish actual transaction/rollback behavior for SQL errors versus conditional no-op statements. Until proven and fixed, treat fulfillment/commission conservation as blocked; no payouts or production migrations.


## Fulfillment no-op reproduction — 2026-10-20 14:52 UTC

**Reproduction scope:** isolated, disposable in-memory SQLite experiment only; not Cloudflare D1, not the application handler, and not production.

- Seeded an order in `accepted` state and an existing commission allocation for that order.
- Executed the same essential SQL shape used by the reviewed fulfillment path: conditionally update `accepted` to `fulfilled`, then `INSERT ... SELECT` guarded by `changes()=1` and `NOT EXISTS`.
- Observed: order update affected 1 row; allocation insert affected 0 rows; after commit, order remained `fulfilled` while the pre-existing allocation was the only allocation. This demonstrates that a conditional zero-row insert is not itself a rollback signal in SQLite.
- This is a concrete SQLite reproduction of the no-op failure shape, **not proof of identical Cloudflare D1 batch behavior**. Issue #14 still requires the same case against an isolated D1 runtime and the real handler.
- Safety note: the experiment used a fresh in-memory database and no repository or production data. The repository's Wrangler config still cannot be used as a safe D1 integration target because its bindings are placeholders and preview/production may share a database.
- Workflow check: the current CI workflow ignores documentation-only pushes, and the available GitHub connector actions do not expose a workflow-dispatch operation. No CI run is claimed for this documentation checkpoint.

**Required implementation direction to evaluate:** enforce an all-or-nothing database invariant for the fulfilled state and its commission allocation, so a missing/duplicate allocation causes a database error that rolls back the whole batch rather than merely producing a zero-row insert. Design and test the invariant against actual D1 semantics before changing handler ordering or adding triggers. Keep PR #13 draft/unmerged and payouts/reserve releases disabled.


## Fulfillment atomicity guard implementation — 2026-10-20 15:00 UTC

**Isolated code branch:** `fix/fulfillment-allocation-atomicity`  
**Draft review:** [PR #15](https://github.com/ismaileltahawy2/SWENETR/pull/15), targeting `feat/merchant-association-pool`; not merged and not targeting `main`.

- Added migration `0006_fulfillment_allocation_invariant.sql`. Database guards reject a new transition to `fulfilled` unless a commission allocation already exists, and reject allocation inserts for orders outside the accepted/fulfilled states.
- Reordered the fulfillment handler to insert the unique commission allocation before updating the order to `fulfilled`. A duplicate order/idempotency conflict therefore raises a database error before the order state transition. The order-state trigger also blocks any alternate code path that tries to fulfill without an allocation.
- Added a reward-insert eligibility trigger that rechecks the order's verified canonical identity, active Association membership, active/non-deleted exact-identity listing, and seller exclusion. A stale candidate causes the reward insert to fail closed; the batch must roll back, and a retry recomputes current eligibility before creating rewards or reserves.
- Added regression tests for fulfillment without an allocation, duplicate allocation conflict preserving the accepted state, and stale/suspended Association membership. Adjusted existing fixtures to represent a valid exact-product reward.

**CI evidence:** GitHub Actions run [39444348125](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39444348125) passed UI contract, adaptation contract, TypeScript, automated tests, Cloudflare Worker bundle, and production bundle on code tree commit `8a496ef98ca3ef6b85f4f081f2c2aff74e933722`. The later `876309e6f70a1ea493adfcac5e3170f30368a9d3` commit has no file diff and preserves the same tree.
- These are Bun in-memory SQLite regression tests, not proof of real Cloudflare D1 semantics. The current eligibility guard deliberately fails the batch when stale eligibility is detected; retry must re-query eligibility and create the corresponding current rewards/reserve. Issue #14 remains the gate for real isolated D1 batch rollback, concurrency, cancellation-vs-fulfillment, migration upgrade and exact reward-plus-reserve conservation.
- No production D1 migration, deployment, payout, reserve release, or merge was performed. Keep PR #15 draft until D1 integration evidence and review are complete.


## Local D1 migration smoke gate — 2026-10-20 15:06 UTC

- Added `wrangler.test.jsonc` with a dummy database ID reserved for local tests, plus `scripts/test-d1-migrations.sh`. The script refuses to continue if the dummy ID changes, invokes every migration explicitly with Wrangler `--local`, and verifies that the fulfillment/allocation and Association eligibility guard triggers exist.
- Added the smoke test as a CI step after the Bun suite. It does not reference `wrangler.jsonc`, a live D1 ID, or any remote database; all commands explicitly use `--local`.
- CI run [39445274176](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39445274176) passed the isolated local D1 migration smoke test, all 44 automated tests, UI/adaptation checks, TypeScript, Cloudflare Worker build, and production build.
- Scope limitation: this validates the migration chain and trigger installation in Wrangler's local D1 runtime, but does **not** yet execute the actual server handlers or prove production D1 concurrency semantics. Issue #14 remains open for a handler-level isolated D1 test harness. No production database was touched, and no deployment, payout, reserve release, or merge occurred.


## Local D1 Worker-runtime batch tests — 2026-10-20 15:12 UTC

- Expanded the isolated local D1 test harness with `tests/d1/atomicity-worker.ts`, launched only through the test-only `wrangler.test.jsonc` and Wrangler `--local`.
- The Worker test now uses the D1 binding and `DB.batch()` to verify that a later duplicate-allocation SQL error rolls back an earlier `accepted → fulfilled` update; it also verifies the safe allocation-first fulfillment sequence and that a suspended Association member cannot receive a stale reward.
- The observed response was `{"ok":true,"d1BatchRollback":true,"allocationFirstFulfillment":true,"staleAssociationEligibilityRejected":true}`. This exercises Wrangler's local D1/Worker runtime rather than only Bun's SQLite connection.
- Full CI passed on commit `070c74784ba16de642a122e4ab6f62190fd610f7`: 44 automated tests, isolated local D1 migrations and Worker-runtime assertions, UI/adaptation checks, TypeScript, Cloudflare Worker build, and production build. Run: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39446067794
- Remaining gate: the test Worker exercises the database invariants directly, not the actual TanStack `updateOrderStatus` server handler. Issue #14 remains open for handler-level tests and concurrent cancellation/fulfillment and stock scenarios. No production data was touched; no deployment, payout, reserve release, or merge occurred.

## Association pool conservation regression assertion — 2026-10-20 16:49 UTC

- Added an assertion to `tests/d1/atomicity-worker.ts` that the Association pool in the successful no-eligible-merchant path equals Association rewards plus Association reserves exactly.
- Commit: `4b71a3be50f6f7ad902cf90b107a36c2e1d54c5b`, on isolated branch `fix/fulfillment-allocation-atomicity`; draft PR #15 remains open and unmerged.
- Validation status for this new assertion: **CODED — CI result not yet observed**. The previous CI success applies to code-tree commit `070c74784ba16de642a122e4ab6f62190fd610f7`, not this newer test-only change.
- No production database, deployment, payout, reserve release, or `main` branch was changed.


## HTTP/session security release gate documented — 2026-10-20 18:26 UTC

- Reviewed `src/server.ts`, `src/lib/api/commerce.functions.ts`, `tests/commerce-security.test.ts`, `wrangler.test.jsonc`, and the verification workflow on branch `fix/fulfillment-allocation-atomicity`.
- Confirmed the current security tests include source-contract assertions, while the isolated Worker harness calls D1/service-level logic; neither alone proves the real TanStack Start server-function HTTP boundary rejects missing/expired sessions and cross-merchant requests.
- Added `docs/HTTP-SESSION-SECURITY-GATE.md` at commit `70ce8f9728a70b19a27525bf5a3970c465a327ef`, defining nine required local-only HTTP/session, ownership, replay, checkout-race, and cancellation-vs-fulfillment scenarios plus database-state acceptance criteria.
- Workflow caveat: `.github/workflows/verify.yml` has `paths-ignore: docs/**`, so documentation-only commits do not trigger the push workflow. No CI result is claimed for the documentation commit. The latest observed successful run, [39473406165](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39473406165), validates earlier code commit `72a87744d36bb25544fb23abb60c8574ed981c43`, not the documentation-only commit.
- Status: **RELEASE GATE OPEN**. Actual HTTP-boundary tests are not yet implemented or validated. PR #15 remains draft and unmerged; no production D1, deployment, payout, reserve release, or `main` change was performed.

## Security source-contract checks and latest CI — 2026-10-20 18:37 UTC

- Added three source-contract assertions in `tests/commerce-security.test.ts` for session token/expiry and hardened cookie/logout behavior, owner-scoped merchant product deletion, and merchant-only order mutation.
- Latest observed CI run [39475616673](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39475616673) passed on head `4b94d43f39952307594e21f32fc0088ea32f26b6`, including UI/adaptation checks, typecheck, automated tests, isolated local D1 migration/runtime checks, Cloudflare Worker build, and production bundle build.
- These new auth-related tests are **static source-contract assertions**, not real HTTP/session integration tests. The HTTP/session security release gate remains **OPEN** until requests traverse the actual TanStack Start server-function transport and assert both responses and local D1 state.
- Outstanding coverage includes authenticated HTTP role/ownership checks, session invalidation/replay, concurrent limited-stock checkout, and clean migration-0005 upgrade/idempotency coverage. Do not mark Issue #14 complete until relevant handler-level integration tests pass.
- PR #15 remains draft/open/unmerged. No production database, deployment, payout, reserve release, or main-branch change was performed.


## Registration session-cookie regression assertion — 2026-10-20 18:42 UTC

- Added a focused source-contract regression test asserting the registration handler persists the session row first, issues the matching 30-day session cookie afterward, and only then returns success.
- Test commit: `fe1addfb84ee9ffbfc5d0aa2ec9f1fed2ca24fe6`; strengthened ordering assertion commit: `ae764389e50e3a2a9e642c5ab505fe38ce107cdf`.
- The latest PR head was refreshed to `ae764389e50e3a2a9e642c5ab505fe38ce107cdf`. The GitHub workflow-run lookup returned no run for the new commit, and combined commit status returned no checks. Therefore **CI has not been verified for these new commits**; do not infer that the test passed.
- This is still a source-level test, not a real HTTP integration test. The HTTP/session release gate remains **OPEN**; continue with a local harness that exercises TanStack Start's actual server-function transport before making any release claim.
- PR #15 remains draft/open/unmerged. No production D1, deployment, payout, reserve release, or `main` change was performed.


## Built Worker HTTP-entry smoke harness — 2026-10-20 18:46 UTC

- Added `wrangler.http-test.jsonc` with the built Worker entry `dist/server/server.js`, client assets from `dist/client`, and only a dummy D1 ID (`00000000-0000-0000-0000-000000000001`).
- Added `scripts/test-http-entry.sh`. It refuses to run if the dummy ID or built artifacts are missing, creates a disposable local persistence directory, applies migrations with explicit Wrangler `--local`, starts the built Worker on loopback, and asserts that `GET /` returns HTML containing SWENETR.
- Wired this smoke test after the Cloudflare Worker build in `.github/workflows/verify.yml` for the isolated branch/build configurations.
- Commits: config `15e30ee72bc12007663d13add8e0fda4b1980432`; script `2126fa27c3e7d566781a6db3fe3a644904ddfc9e`; workflow `89e0467dfc18bea78d9774d56270f2c466df23e0`.
- **Not yet executed/validated in CI.** The harness checks that the real built Worker entry can serve the homepage with isolated local D1. It does not yet invoke TanStack server-function POST transport and is not a session/authorization integration test.
- Next gate: run CI on this exact branch head, repair any build/harness issue shown by logs, then derive the actual server-function transport from generated build output and add request/response + persisted-state auth tests. Keep PR #15 draft/unmerged and do not deploy or use production D1.


## CI trigger coverage for PR #15 base — 2026-10-20 18:49 UTC

- Found a workflow coverage gap: PR #15 targets `feat/merchant-association-pool`, but the `pull_request.branches` filter did not include that base branch. Push-triggered runs may exist, but the available commit-run wrapper only returns pull-request-triggered runs, so its empty result did not prove no workflow had run.
- Updated `.github/workflows/verify.yml` to include `feat/merchant-association-pool` as a pull-request target, so future PR updates can trigger the verification workflow for this actual base.
- Workflow change commit: `4ea1a3f96532c5dff3446f30b0a6410030403e24`.
- This fixes the PR-trigger configuration gap; it is **not evidence that CI has passed**. Recheck the PR and exact head checks after GitHub Actions starts. The HTTP-entry smoke test remains limited to GET /; server-function HTTP session/authorization coverage is still open.
- PR #15 remains draft/open/unmerged. No production database, deployment, payout, reserve release, or `main` change was performed.


## Verification run result and unconditional Worker checks — 2026-10-20 18:52 UTC

- Workflow run `39478241894` for commit `d25b900972f3f60cf5160ab4dd2b25829e254a02` completed with overall success. UI contract, adaptation contract, typecheck, automated tests, isolated local D1 migration tests, and the normal production bundle build succeeded.
- Important qualification: the Cloudflare Worker build and built-Worker HTTP smoke test steps were **skipped**, despite being expected for this branch. Therefore that run does not verify those two checks.
- Updated both steps to use `if: ${{ !cancelled() }}`, so they run on all non-cancelled verification events rather than depending on branch-context expressions. Change commit: `ee469fa35c457fb310464eee91f8b2443931765b`.
- Await a fresh run on this exact commit and inspect the Worker build + HTTP smoke test outcomes. The HTTP smoke test still covers only `GET /`, not TanStack server-function sessions or authorization.
- PR #15 remains draft/open/unmerged; no production changes.


## Built Worker HTTP-entry smoke gate passed — 2026-10-20 18:58 UTC

- Verification run [39479179955](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39479179955) completed with **success** on exact head `6b36cb437175359bb46bd122f68f5ad495cfd0ef`.
- Confirmed all steps passed: UI contract, adaptation contract, TypeScript typecheck, automated tests, isolated local D1 migrations, Cloudflare Worker bundle build, built-Worker HTTP-entry smoke test against disposable local D1, and existing production bundle build.
- The Worker HTTP smoke test now passes using the corrected built entry `dist/server/index.js`. This verifies only that the built Worker serves `GET /` with expected HTML locally; it does **not** verify TanStack server-function POST transport, authenticated sessions, role/ownership enforcement, checkout races, or production login.
- Next gate remains open: derive the actual TanStack Start server-function transport from generated build output and add local-only HTTP request/response plus persisted-D1-state tests. Continue to keep PR #15 draft/open/unmerged and do not touch production D1, deploy, release rewards, or pay out.



## Generated server-function transport confirmed — 2026-10-20 19:45 UTC

- Verification run [39486026225](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39486026225) completed with **success** on exact commit `7743ac71e539c3972e914c3daddf1dfa77e05e7e`.
- The generated-bundle inspector now extracts these actual `createServerRpc` IDs from `dist/server/index.js`:
  - `loginAccount`: `6230e0f03e2a4d6e2dd7e65595648e2cf664944ed17a92ba153a30074e130348`
  - `logoutAccount`: `28acfbaea77e69acb969f4dbaf3ede2129c8b84a84b4dc7a518211401f7d4b1d4`
  - `updateOrderStatus`: `59c1ec2dc44bc1ee6575011430670d766b2fa952a398b020d5a0bdc2e3036819`
- The same generated bundle confirms JSON POST payload parsing and the server-function transport's `x-tsr-serverFn` marker. The isolated D1 invariants reported success for batch rollback, first-fulfillment allocation, stale association eligibility rejection, cancellation/fulfillment stock conservation, and concurrent checkout stock conservation.
- Built Worker `GET /` smoke test and existing production bundle build also passed in this run.
- **Release gate remains OPEN.** No real HTTP invocation of the three server functions has yet been asserted with persisted state across auth/ownership/replay cases. Next implement an isolated harness against the actual TanStack Start Worker transport; derive request URL/headers/body from generated client/server output, not assumptions.
- PR #15 remains draft/open/unmerged. No production database, deployment, payout, reserve release, or `main` change was performed.


## Real HTTP session and commerce-transition gate passed — 2026-10-20 23:10 UTC

- Verification run [39512944484](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39512944484), run 553, completed with **success** on commit `cc6445dca6ef04ea7fc2805cbde4ebf967630af8`.
- Confirmed the full workflow passed: UI/adaptation contracts, TypeScript typecheck, automated tests, isolated D1 migrations, Cloudflare Worker build, generated server-function transport inspection, built Worker HTTP smoke test, real HTTP session/security test, and production bundle build.
- The real HTTP test log explicitly confirms: logout/replay denial passed; concurrent checkout reserved only available stock and created one order/event; isolated cancellation restored stock exactly once with no allocation; isolated fulfillment retained reserved stock with one commission allocation; cancellation-vs-fulfillment race produced exactly one consistent winner. In this run, fulfillment won and the order remained fulfilled with reserved stock and one commission allocation.
- This is CI evidence for the tested commit and local disposable D1 only. It is not a production deployment/login test and does not authorize production migration, payouts, or reserve releases.
- PR #15 remains draft/open/unmerged pending review. Keep production untouched.

## Real HTTP security and production-build gate passed — 2026-10-20 23:13 UTC

- GitHub Actions run [39513252334](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39513252334) completed with **success** on the PR code tree plus this documentation checkpoint. All workflow steps passed, including typecheck, automated tests, isolated local D1 migration checks, Cloudflare Worker build, generated server-function transport inspection, Worker HTTP-entry smoke test, real HTTP session/security and commerce-transition tests, and the existing production bundle build.
- The real-HTTP test covered missing/unknown/expired sessions, role and merchant-ownership rejection, owner order acceptance and replay denial, logout/session replay rejection, limited-stock concurrent checkout, isolated cancellation and fulfillment, and cancellation-vs-fulfillment race invariants. These are local disposable D1 tests, not production-site validation.
- The commission helper explicitly calculates a **1% gross-sale commission** (`COMMISSION_RATE_BASIS_POINTS = 100`) and then apportions that commission internally using the 50% project / 40% referral / 10% Association split. The split is therefore not 50%/40%/10% of the gross sale. Preserve this distinction in product copy and any future merchant agreement.
- The overall release gate remains **OPEN**. PR #15 remains draft/unmerged. Outstanding work includes review of referral attribution, reversals, reconciliation and payout controls; clean upgrade/re-run coverage for migration 0005 and the full schema path; and separate live-site validation of the previously reported sign-in loop. No production D1, deployment, payout, or reserve release was used or authorized.

## Follow-up review finding — Association eligibility evidence remains incomplete

- Review of `src/lib/commerce/fulfillment.ts` found that each Association reward currently stores an `eligibility_snapshot` containing only `canonicalProductId`, `ruleVersion`, and `sellerExcluded`. The database guard checks current canonical identity verification, active product status, merchant role, and active Association membership at insertion time, but the persisted snapshot does not record those qualifying facts or the matched product identity/verification state as immutable evidence.
- This does not negate the passing stale-membership race test: the trigger correctly aborts the batch if membership becomes suspended before reward insertion. It does leave an auditability gap for explaining historical eligibility after later status changes. Before the Association pool is release-ready, expand the immutable snapshot or add an append-only eligibility evidence record that captures the exact qualifying product, verified canonical identity, active membership/policy version, seller exclusion, and decision timestamp/version; add tests that assert this evidence survives subsequent status changes.
- Keep all Association rewards and referral shares held; no payout or reserve release until the evidence, attribution, reversal, and reconciliation controls are reviewed.


## Owner-approved financial rule — 2026-10-20 23:27 UTC
- **Decision:** Any monetary amount, however small, that is confirmed not to be owed to any party to the transaction or project must flow directly to SWENETR **budget surplus**. No separate unclaimed-money reserve may be used as the final destination.
- **Implementation guardrail:** Direct surplus routing applies only after entitlement is determined. Unverified identity, disputed attribution, or other unresolved entitlement stays held for review until a decision is made; uncertainty alone does not mean no one is owed.
- **Code work on `fix/fulfillment-allocation-atomicity`:** migration `0007_budget_surplus_ledger.sql` adds a dedicated append-only ledger; fulfillment routes unclaimed referral shares and verified/no-eligible Association amounts plus indivisible remainders directly to surplus. Unresolved Association eligibility remains held for review. A D1 integration assertion checks the 40-minor referral share and 10-minor Association share both land in surplus when no recipient is entitled.
- **Status:** CODED on isolated PR branch; must pass CI/runtime tests and review. No production migration, deployment, merge, or money movement is authorized by this change.


## Budget-surplus implementation CI verified — 2026-10-20 23:32 UTC

- GitHub Actions run [39515556145](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39515556145) completed with **success** on exact code head `576ed959807fa8d9e4d2613cf874c2a5a8d6c1b7`.
- All workflow steps passed: dependency installation; UI/adaptation contracts; TypeScript; automated tests; isolated local D1 migrations; Cloudflare Worker build; generated TanStack server-function transport inspection; built Worker HTTP-entry smoke test; real HTTP unauthenticated-mutation/session/commerce-transition tests; and existing production bundle build.
- The surplus-specific D1 tests verify that when a verified product identity has no eligible Association merchants, the 40-minor referral share with no referral code and the 10-minor Association pool go to `budget_surplus_entries`; a supplied but unverified referral code remains held for review. The append-only ledger rejects direct UPDATE/DELETE.
- Status: **CI VERIFIED on this exact branch head; PR #15 still draft/open/unmerged.** This is isolated CI evidence, not live-site verification. No production migration, deployment, payout, reserve release, or main-branch change occurred.
- Current `fulfillment.ts` writes a richer Association eligibility snapshot including decision timestamp, seller exclusion, matched merchant/product, canonical identity verification status/time, membership status and policy version. The earlier auditability note above describes an earlier code state; review that snapshot against the database trigger and tests before any release decision.
- Remaining financial release gates: verified referral attribution, reversals/refunds/chargebacks, reconciliation, safe payout approval, legal/tax review, and production sign-in-loop diagnosis. Rewards remain held; no actual money is moved by the surplus ledger.


## Owner clarification — referral covers commercial deals, not buyer-only events (2026-10-20 23:37:58 UTC)

- **Approved scope clarification:** In SWENETR, a referral may introduce a buyer, seller, supplier, merchant, factory, distributor, service provider, or connect multiple parties to a commercial opportunity. It is not limited to a customer buying a product.
- The referral mechanism may use a referral URL, referral code, or another authorized attribution method. The attribution record must identify the referred party/parties, referring participant, qualifying commercial opportunity/deal, applicable policy version, and evidence/time of attribution.
- Referral eligibility must be evaluated against the actual qualifying deal lifecycle and settlement rules—not merely a link click, signup, listing, buyer purchase, or seller introduction. The deal may involve buying, selling, supply, services, or other approved commercial transaction types.
- **Scope boundary:** the current commission implementation is wired to fulfilled eligible product orders. This owner-approved broader referral scope is a product/architecture requirement, **not yet implemented or tested** for every deal type. Before expanding accruals, define each qualifying deal type, its commission basis, party roles, attribution window, duplicate/self-referral rules, reversals, stacking/isolation, and settlement evidence. Do not infer a new rate or change the approved 1% gross-sale model without explicit approval.
- Referral claims that remain unresolved stay held for review; amounts confirmed not owed to any party flow directly to budget surplus under the existing approved rule.

## Large-value commission arithmetic — CI verified (2026-10-20 23:35 UTC)

- Replaced intermediate Number multiplication/division with BigInt in commission and weighted-share calculations to avoid precision loss for valid large safe-integer inputs.
- Added a regression test for Number.MAX_SAFE_INTEGER gross minor units and exact commission/conservation.
- GitHub Actions run [39515974799](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39515974799) completed successfully on exact head eb1a82b0f4f2db62e14ffa66c4ff8d5fd1002c96; all verification steps passed, including typecheck, automated tests, isolated D1 migration smoke test, Worker build/HTTP smoke tests, security/commerce HTTP checks and production bundle build.
- PR #15 remains draft/open/unmerged. This is CI verification only; it does not prove live-site behavior or authorize production migration, deployment, payout or reserve release.


## Owner clarification — two distinct 40% referral mechanisms (2026-10-20 23:44:12 UTC)

The owner clarified that SWENETR has two distinct business mechanisms that can each be associated with the approved 40% share of the 1% commission, depending on the qualifying case. They must not be conflated as one generic buyer referral:

1. **Sequential-generation earnings (شجرة الأجيال / ربح متسلسل):** person A introduces person B, B introduces C, and so on, forming a traceable generation tree. Eligibility follows the separately defined generation-tree policy and its qualifying activity; it is not automatically earned merely because a link was clicked or an account registered.
2. **Sale-by-referral / alternative merchant fulfillment (البيع بالإحالة):** a customer places an order with Merchant A, but the product is unavailable. Merchant A or SWENETR routes the opportunity to Merchant B who can fulfill it. If the resulting deal qualifies and is completed under policy, Merchant A—the originator of the customer/order opportunity—receives the 40% referral share of the commission for preserving and redirecting the sale. This is distinct from generation-tree earnings.

**Accounting guardrail:** both mechanisms need explicit scheme/attribution types, evidence, eligibility windows, idempotency, reversals and independent audit records. They must not each claim the same 40% bucket on the same deal by default; no implicit stacking or double allocation is permitted. If a deal qualifies under both, hold the conflict for review until an owner-approved, versioned priority/stacking rule defines the outcome. This clarification does not change the 1% gross-sale commission or the 50% project / 40% referral / 10% Association split.

**Implementation status:** requirements documented; generation-tree attribution/payout logic and cross-merchant sale-routing attribution remain to be implemented and tested end-to-end. Current code path only wires allocation to fulfilled eligible product orders and does not prove either complete mechanism is production-ready. Rewards remain held; no payout or production deployment is authorized.


## Owner-approved overlap rule — generation tree + merchant reroute (2026-10-20 23:47:37 UTC)

The owner clarified that overlap between the two referral mechanisms is expected and approved a deterministic split of the existing 40% referral portion of the platform commission:

- **20 percentage points of the platform commission** are allocated to the eligible generation-tree mechanism.
- **20 percentage points of the platform commission** are allocated to the original merchant who initiated the sale opportunity and whose unavailable product/order was rerouted to an alternative fulfilling merchant.
- These are each 20% of the **platform commission**, not 20% of gross sale value. The total referral bucket remains exactly 40% of the platform commission; do not allocate 40% to each mechanism.
- The platform commission remains 1% of gross sale, with the overall commission split unchanged at 50% SWENETR / 40% referral mechanisms / 10% Merchant Association.
- This owner-approved rule supersedes the earlier pending-conflict wording for this specific overlap: when both mechanisms are valid for the same eligible deal, split the referral bucket 20/20 rather than holding solely because both apply. Each mechanism still requires verified attribution, qualifying-event evidence, idempotency, reversal handling, and audit.
- This is an approved business rule, **not proof of implementation**. Code, schema, arithmetic/conservation tests, concurrency/idempotency tests, and end-to-end verification remain pending. Rewards stay held; no payout, production deployment, or live migration is authorized.

### Precision-unit helper prototype — coded, verification pending (2026-10-21)
- Added `src/lib/commerce/precision-units.ts` with exact BigInt arithmetic and canonical decimal-string outputs for the approved 100,000,000 internal units per minor currency unit.
- Added tests to `tests/commission-allocation.test.ts` for EGP-style scale conversion, values beyond Number's safe integer range supplied as strings, malformed/fractional inputs, and exact dual-mechanism split conservation at internal-unit precision.
- The helper is intentionally not connected to fulfillment, existing `*_minor` columns, D1 writes, monthly close, or payouts. It is a pure arithmetic prototype only.
- Commits: helper `a545fddb14213cde21ca1f5bf86a063f1eb590b2`; tests `a6650022842b38be04e11e8a2f2edf3023792ae9`.
- Status: CODED; automated CI status has not yet been confirmed for this exact test commit. Do not label it tested until the matching run passes.

### Precision-ledger schema prototype — coded, verification pending (2026-10-21)
- Added additive migration `migrations/0008_beneficiary_precision_ledger.sql` with append-only beneficiary ledger facts, currency exponent/scale version, mechanism and rule attribution, idempotency key, and compensation linkage.
- High-precision amounts are stored as canonical decimal TEXT, not SQLite INTEGER, because the D1 JavaScript binding cannot accept BigInt and Number cannot represent every value at the approved scale. Application code must perform arithmetic using BigInt and pass validated strings.
- Migration does not change legacy `*_minor` columns or connect the new ledger to fulfillment. It does not implement monthly close or payout.
- Commits: migration `f1bdd5605b1cca3d1c1bb1b5437663d210c6d7ac`, zero-value validation `0018318524cd626b89725a877aa9560cdad2e05b`.
- Status: CODED; isolated D1 migration and schema-constraint tests plus CI verification are still required before calling this migration validated.

### Reversal-link integrity guard — coded, CI verification pending (2026-10-21)
- Added a D1 trigger in `migrations/0008_beneficiary_precision_ledger.sql`: a `reversal` must reference an existing `earning` for the same beneficiary, currency, minor-unit exponent, units-per-minor-unit and scale version. It cannot point at a reversal or another person's/currency's entry.
- This guard validates reference consistency, but does not yet prove cumulative reversals stay within the original earning; the monthly pure calculator rejects a period whose aggregate reversals exceed available balance. Atomic ledger integration and end-to-end reversal accounting remain pending.
- Commit: `9957cc0734f97f1043d9dbbbc066f632db3f6a20`. D1 migration smoke test is pending for this commit.

### Exact monthly carry-forward calculator — coded, CI verification pending (2026-10-21)
- Added `src/lib/commerce/beneficiary-period.ts`: pure BigInt-based calculation of opening + earnings - reversals using canonical decimal strings, with fail-closed rejection if reversals exceed available balance. It performs no database writes and cannot initiate payouts.
- Added `tests/beneficiary-period.test.ts` for carry-forward, large values beyond Number.MAX_SAFE_INTEGER, independent calls, over-reversal rejection, malformed inputs and empty periods.
- Important boundary: callers must group entries by beneficiary + currency + exponent + scale version and deduplicate by ledger idempotency key before calculation. This helper does not yet implement D1 monthly close or enforce deduplication itself.
- Commits: calculator `6f0d1d0dac0b990a17723b29cded2d75e2d0794d`; tests `1bb7caf77397cc94e8a257b139a485ae01c9c1d1`.
- Verification: CI is pending; not integrated into fulfillment, not deployed, and no payouts are authorized.

### Currency exponent test correction (2026-10-21)
- CI run `39521809809` failed in the new currency-exponent test because two expected values were incorrectly calculated in the test (the helper's returned values were consistent with 100,000,000 internal units per minor unit).
- Corrected the expectations for a zero-decimal currency and a three-decimal currency in commit `37a9f8ac2f117a37e1bf06c642c2d270253f5751`.
- Re-run is queued: [CI run](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39521969845). Do not call the corrected test passing until that run completes successfully.

### Monthly beneficiary carry-forward schema — coded, verification pending (2026-10-21)
- Added `migrations/0009_beneficiary_ledger_periods.sql` to record beneficiary-specific monthly opening/earned/reversed/closing balances using canonical decimal strings and explicit currency/scale/rule versions.
- Unique beneficiary/currency/period and close-idempotency constraints are intended to prevent duplicate monthly close records. Status can be `open`, `closed`, or `review_required`; closed periods require a close timestamp. A trigger now prevents changing a closed period; corrections must use a new corrective period/entry.
- This is a ledger-period record only: no automatic payout, no balance release, and no assumption that a small balance is budget surplus. The period-close computation and reconciliation tests remain to be implemented.
- Commit: `4c7347f19ee1c7f641ca75e1149a42611c5c384b`. Isolated D1 migration/constraint verification is pending.

### P1 — Precision-aware fractional beneficiary ledger (owner-approved design principle, 2026-10-21)
- [x] Owner approved a Bitcoin-inspired global precision target: 100,000,000 internal units per currency minor unit, applying to EGP, USD, EUR and other currencies SWENETR may support. Currency metadata must define the minor-unit exponent explicitly; do not assume every currency has 2 decimal places.
- [x] Record the precision and carry-forward design without changing existing money columns or historical financial facts: [Fractional Ledger Design](FRACTIONAL-LEDGER-DESIGN.md). Approval is for the design principle, not for a production migration, deployment or payout.
- [x] Initial official-docs review confirmed a key constraint: D1 internally supports signed 64-bit SQLite INTEGER, but its Workers Binding API does not currently accept JavaScript BigInt, and Number integers are safe only through Number.MAX_SAFE_INTEGER. See [D1 binding docs](https://developers.cloudflare.com/d1/worker-api/) and [SQLite 64-bit range](https://sqlite.org/c3ref/int64.html). At 10,000,000,000 units per major currency unit (for 2-decimal currencies), the Number-safe range covers only about 900,719 major units per amount.
- [ ] Validate exact D1 binding/read-back behavior in isolated D1 and choose a safe representation—likely canonical decimal-string TEXT with app-side BigInt arithmetic and strict validation, unless another representation is proven safe. Prevent lossy BigInt-to-Number conversion; do not rely on SQLite numeric coercion/aggregation beyond exact integer bounds.
- [ ] Add additive precision-aware ledger schema, integer-only helpers, explicit currency/scale/rule versions, beneficiary-specific carry-forward balances and idempotent monthly close.
- [ ] Integrate dual attribution into transactional fulfillment only after each mechanism's entitlement is verified; keep unresolved entitlements held.
- [ ] Add conservation, boundary/overflow, reversals, retries, monthly-close, D1 migration and payout-gate tests. Legacy `amount_minor` rows retain their old scale. No real payout or production migration before review and separate authorization.



### Beneficiary reversal validation helper — coded, CI pending (2026-10-21)
- Added `src/lib/commerce/beneficiary-ledger-validation.ts`, a pure BigInt validator for a loaded ledger slice. It rejects duplicate entry IDs/idempotency keys, missing or mismatched reversal targets, cross-beneficiary/currency-scale reversals, non-canonical amounts, and cumulative reversals above the original earning.
- Partial reversals are allowed, but the aggregate cannot exceed the original earning. Adjustment entries fail closed until an explicit adjustment policy exists.
- Added `tests/beneficiary-ledger-validation.test.ts` covering partial reversals, over-reversal, missing/wrong targets, beneficiary/currency mismatch, duplicates, invalid amounts and unresolved adjustments.
- Commits: helper `4d41863f2eec3e69f931efb012edc2c9e411e258`; tests `e71f69b8cb2950d34cb4a770a713683507a54076`.
- **Boundary:** this validates only the complete ledger slice passed by its caller. It is not yet wired to D1 reads/writes, does not by itself make a multi-row write atomic, and cannot replace D1 uniqueness constraints or transaction-level reconciliation. CI and isolated D1 migration checks are pending. No payout, production migration or deployment.


### Approved rule: referral-link type is independent of account role (2026-10-21)
A merchant may sign up through a customer referral link and a customer may sign up through a merchant referral link; same-role links are also valid. The account role remains authoritative and is not changed by the link type. Signup link type alone creates no commission entitlement and does not change commissions on online or direct/offline deals. Existing qualifying-deal, verification, attribution, idempotency, reversal and 1% / 50-40-10 commission rules remain in force. This is an approved rule; implementation and end-to-end tests are still pending. No payout or production change is authorized.


### Financial policy consistency gate — reversal rules (2026-10-21 03:49 UTC; rechecked 03:50 UTC)
- **OPEN / BLOCKING:** the current branch version of `src/lib/commerce/beneficiary-ledger-validation.ts` and `tests/beneficiary-ledger-validation.test.ts` enforce exactly one full reversal per earning; tests reject a partial reversal and reject a second reversal for the same earning.
- This conflicts with the earlier entry in this register describing a helper/tests that allow partial reversals under a cumulative ceiling. That earlier entry is stale relative to the current fetched source and must not be treated as evidence of current behavior.
- Migration `0008_beneficiary_precision_ledger.sql` validates reversal target identity and matching beneficiary/currency scale, but does not enforce exact amount equality for a full reversal, nor a cumulative ceiling for partial reversals. The application validator is a pure helper for a caller-provided slice and does not provide transactionality or guarantee the slice is complete.
- The approved fractional-ledger design establishes precision and carry-forward principles but does not itself settle full-vs-partial reversal policy. Keep the policy unresolved until the owner explicitly chooses it; then align code, D1 constraints/triggers, concurrency/idempotency handling, tests, and documentation.
- If partial reversals are chosen, enforce an exact cumulative cap safely under concurrent inserts for canonical decimal-string TEXT amounts; do not rely on SQLite numeric coercion or JavaScript Number for arbitrary precision.
- **Status:** source files and migration were inspected; no new test run or D1 migration test was performed in this recheck. No code/schema change, deployment, payout, or production migration was performed.


### Owner decision and partial-reversal implementation — 2026-10-21 03:53 UTC
- **OWNER APPROVED:** partial reversals are permitted only when the cumulative reversed amount never exceeds the original earning; every reversal must be a separately recorded immutable ledger entry referencing the original earning. This decision supersedes the unresolved-policy note above.
- Updated `src/lib/commerce/beneficiary-ledger-validation.ts` to sum all reversals per earning with exact BigInt arithmetic and reject cumulative over-reversal. The helper requires the complete slice for each original earning.
- Updated unit tests for multiple partial reversals, exact exhaustion of the original earning, cumulative over-reversal, and values beyond JavaScript's safe-integer range.
- Added migration `0017_partial_beneficiary_reversals.sql` to replace the legacy full-once trigger with a trigger allowing partial rows while rejecting any single reversal above the original earning and preserving beneficiary/currency-scale matching. Updated ordered migration and schema tests accordingly.
- **Important remaining gate:** because `amount_units` is arbitrary-precision decimal TEXT, SQLite numeric aggregation cannot safely enforce the cumulative sum by itself. The migration's database trigger enforces each reversal row's individual ceiling, while the pure validator enforces the cumulative ceiling on a complete slice. A transactional D1 writer that loads the complete history and serializes/checks/inserts reversals is **not implemented yet**. Therefore the cumulative rule is not yet protected against concurrent/direct ledger inserts at the database boundary, and this is not production-ready.
- **Status:** code, unit tests, schema tests, and migration authored on the isolated draft branch; CI and isolated migration test execution are pending. No merge, deployment, production migration, reserve release, or payout occurred.


## Verification checkpoint — 2026-10-21 04:02 UTC

- CI run `39541419649` completed successfully on the isolated fulfillment/allocation branch.
- Confirmed green in that run: UI contract, SWENETR adaptation contract, TypeScript, automated tests, isolated local D1 migration smoke test, Cloudflare Worker bundle, generated TanStack server-function transport inspection, built Worker HTTP entry smoke test, unauthenticated server-function mutation over real HTTP, and existing production bundle build.
- This is automated isolated-environment evidence only. It is not proof of live-hosting behavior, production migration safety, or production authorization behavior.
- PR #15 remains draft and unmerged. No production migration, deployment, payout, or reserve release occurred.
- Owner-approved partial-reversal policy (2026-10-21): multiple append-only partial reversal rows may point to one original earning, with idempotency per reversal; the cumulative reversal total must not exceed the original earning. The pure BigInt validator enforces this only when given the complete earning/reversal slice. Migration 0017 checks a single reversal against the original earning but does not enforce the cumulative total at the database boundary. Therefore the cumulative/concurrent reversal writer remains BLOCKED and must not be represented as production-safe.
- Next financial gate: design and test a D1-safe atomic cumulative-reversal guard/writer without SQLite numeric casts or SUM over arbitrary-precision `amount_units` TEXT. Also still blocked: trusted sale-level evidence for generation-tree and merchant-reroute entitlements, ledger integration, reconciliation, legal/tax review, and payout controls.


## Owner-approved partial beneficiary reversals — 2026-10-21 04:04 UTC

- [x] Record the owner-approved rule: multiple partial reversals are permitted; the cumulative amount for an original earning must not exceed that earning; each reversal is append-only and idempotent, and must match the original beneficiary, currency scale, allocation, and mechanism.
- [x] Reconcile the referral-ledger integration plan so earlier full-only reversal statements are explicitly marked historical/superseded.
- [x] Recheck CI run `39541419649`: all 14 workflow verification steps completed successfully.
- [x] Confirm source-level gap: `fulfillAcceptedOrder` writes allocation/fulfillment and unresolved referral holds, but no completed beneficiary-ledger earning/reversal writer was identified in that path.
- [ ] Implement a transaction-safe reversal writer after locating the authoritative original-earning creation path and confirming the D1 atomicity/serialization boundary.
- [ ] Enforce cumulative reversal cap under concurrent requests using exact integer arithmetic; never use SQLite `SUM/CAST` on arbitrary-precision `amount_units` text.
- [ ] Add exact-head tests for partial reversal, exact cumulative total, over-cumulative rejection, duplicate idempotency/retries, simultaneous reversals, and full batch rollback.
- [ ] Rerun CI on the exact implementation head. No merge, production migration, reserve release, or payout is authorized by these checklist items.


## Ledger validation identity hardening — 2026-10-21 04:06 UTC

- [x] Extended the pure beneficiary-ledger slice validator to require an allocation ID and a recognized mechanism on every entry.
- [x] Added reversal-to-original equality checks for allocation and mechanism in addition to beneficiary and currency scale.
- [x] Added regression cases for mismatched allocation and mechanism.
- [ ] CI for these latest validator/test commits has not yet been observed; do not mark this change tested until a run for the exact branch head completes.
- [ ] This is slice-level validation only. No D1 reversal writer, concurrency-safe cumulative cap, or payout path has been implemented or authorized.


## Reversal validator test assertion correction — 2026-10-21 04:07 UTC

- [x] During review, found two test assertions still expected the validator's previous mismatch message after the allocation/mechanism checks expanded it.
- [x] Updated those assertions to match the current shared validation error text.
- [ ] CI run 39542253555 was in progress on the preceding commit when inspected; it does not include this follow-up assertion fix. Confirm a CI run for the resulting branch head before calling tests green.
- [ ] No D1 reversal writer or concurrency-safe cumulative cap has been added. No merge, deployment, production migration, or payout.


## Database-boundary regression coverage — 2026-10-21 04:08 UTC

- [x] The earlier CI run reported the automated test step failed because two validator assertions still expected the previous error message; those assertions were corrected.
- [x] The subsequent run (run 917, commit before the newest migration-coverage additions) passed typecheck and automated tests; isolated local D1 migration smoke test was still running when inspected.
- [x] Expanded tests/schema.test.ts to apply both 0017_canonical_ledger_currency.sql and 0018_reversal_allocation_mechanism_match.sql, and added a regression test proving a reversal with a different mechanism is rejected by the D1 trigger.
- [x] Expanded scripts/test-d1-migrations.sh to assert migration 0018's identity guard exists after reapplication.
- [ ] These newest schema/smoke-test additions still need their own CI result; do not treat them as verified until that run completes.
- [ ] Cumulative partial-reversal concurrency protection and the D1 writer remain unimplemented. No payout, merge, or deployment.


## Exact-head CI verification — 2026-10-21 04:16 UTC

- [x] CI run `39542770027` completed successfully on the current isolated fulfillment/allocation branch.
- [x] All workflow verification steps passed: UI contract, SWENETR adaptation contract, TypeScript, automated tests, isolated local D1 migration smoke test, Cloudflare Worker bundle, generated TanStack server-function transport inspection, built Worker HTTP entry smoke test, unauthenticated server-function mutation over real HTTP, and existing production bundle build.
- [x] This run includes the correction in `tests/schema.test.ts` so partial reversals use the same `generation_tree` mechanism as their original earning, satisfying migration `0018`'s allocation/mechanism matching guard.
- [ ] Still blocked: implement and test a D1-safe, concurrency-safe cumulative partial-reversal writer with exact `BigInt` arithmetic, idempotent retries, and full rollback tests. The current migration caps each reversal individually; the pure validator only caps cumulative reversals when given the complete slice.
- [ ] Still blocked: authoritative sale-level entitlement evidence, ledger integration, reconciliation, legal/tax review, and payout controls.
- PR #15 remains draft/open/unmerged. This successful CI run is isolated automated evidence only; it is not production verification and does not authorize merge, production migration, deployment, reserve release, or payout.


## Exact-head CI verification — 2026-10-21 (run 927)

- [x] CI run `39543303267` completed successfully for tested head `823cfc39094d4353ec7588f3d8b642938e3274e8`.
- [x] Confirmed all steps succeeded, including the real-HTTP unauthenticated server-function mutation test and the existing production bundle build, in addition to typecheck, automated tests, isolated D1 migrations, Worker bundle, transport inspection, and Worker HTTP entry smoke test.
- [x] Scope boundary: this is isolated automated CI evidence for the tested commit, not production verification and not evidence that cumulative partial reversals are concurrency-safe.
- [x] A subsequent documentation-only commit `19d5c65df66361b68a45e6690040e76c36ca1faf` clarifies D1 batch semantics: a conditional update affecting zero rows does not itself fail the batch, so the reversal insert must be independently guarded at the database boundary. This later documentation commit has no separate CI result; the successful run above is for `823cfc39094d4353ec7588f3d8b642938e3274e8`.
- [ ] Still blocked: implement and run the isolated concurrency-safe cumulative-reversal writer/test matrix, including CAS zero-row behavior, database-enforced token gating, idempotency, and full rollback.
- [ ] Still blocked: authoritative sale-level entitlement evidence, ledger integration, reconciliation, legal/tax review, and payout controls.
- PR #15 remains draft/open/unmerged. No production migration, deployment, reserve release, or payout is authorized.


## Exact-head CI verification — 2026-10-21 (run 928)

- [x] CI run `39543512632` completed successfully; the `verify` job conclusion is `success`.
- [x] All verification steps passed, including UI and SWENETR adaptation contracts, TypeScript, automated tests, isolated local D1 migrations, Cloudflare Worker bundle, generated TanStack server-function transport inspection, built Worker HTTP entry smoke test, unauthenticated server-function mutation over real HTTP, and the existing production bundle build.
- [x] This closes the pending result noted earlier for run 928: steps 13 and 14 both completed successfully.
- [ ] This CI run does **not** prove live hosting/login behavior or production migration safety, and does not implement or prove concurrency-safe cumulative partial reversals.
- [ ] Still blocked: implement and repeatedly test the database-enforced, idempotent cumulative-reversal writer with exact integer arithmetic, stale compare-and-swap/token gating, direct-bypass rejection, and full rollback on failure.
- [ ] Still blocked: trusted persisted sale-level evidence for referral mechanisms, evidence-backed entitlement-to-ledger integration, reconciliation, legal/tax review, and payout controls.
- PR #15 remains draft/open/unmerged. No production migration, deployment, reserve release, or payout is authorized.

## Reversal write-path audit — 2026-10-21 04:28 UTC

- [x] Re-read `src/lib/commerce/fulfillment.ts`: fulfillment creates commission allocation and referral-decision/reserve facts, but does not insert `beneficiary_ledger_entries` earnings or reversals.
- [x] Re-read `src/lib/commerce/cancellation.ts`: cancellation is restricted to `pending`/`accepted` orders and restores inventory; it does not write a beneficiary-ledger reversal. It is not a refund/chargeback workflow for fulfilled sales.
- [x] Re-read migrations `0008`, `0013`, `0017_partial_beneficiary_reversals.sql`, and `0018`: ledger rows are append-only; adjustments fail closed; an individual reversal is bounded by its original earning and must match allocation/mechanism, beneficiary and currency scale.
- [ ] Open implementation gap: no reviewed transactional D1 writer was found in these audited commerce paths; cumulative cap is still not enforced by the SQL triggers. Do not describe partial reversals as operationally available.
- [ ] Next gate: define one trusted write boundary and implement a single idempotent reversal service with database-enforced concurrency guard/token lifecycle, then exercise the full concurrency and rollback matrix against isolated D1/Worker. No production writes, payout, merge or deployment.


## Reversal test-surface audit — 2026-10-21 04:30 UTC

- [x] Re-read `tests/beneficiary-ledger-validation.test.ts`: current cases cover complete-slice cumulative arithmetic with `BigInt`, over-cap rejection, target/identity mismatch, idempotency-key uniqueness in the supplied slice, canonical amount/schema validation, and fail-closed adjustments.
- [x] Re-read `tests/d1/atomicity-worker.ts`: existing isolated D1/Worker atomicity coverage proves rollback for a failing batch in fulfillment and tests fulfillment/reserve/surplus invariants, but the inspected section contains no beneficiary-ledger reversal writer or concurrent reversal requests.
- [x] Re-read migration `0008_beneficiary_precision_ledger.sql`: the schema rejects zero amounts and non-digit characters, makes ledger entries append-only, and checks reversal target identity/scale; migration `0017` adds a per-entry upper bound, and `0018` adds allocation/mechanism matching.
- [ ] Confirmed missing proof: current tests do not establish cumulative reversal safety at the D1 boundary, simultaneous-request serialization, token-gated direct-insert prevention, same-key/different-payload conflict behavior, or rollback of guard state together with a failed reversal insert.
- [ ] Next step remains implementation design—not enabling writes: specify the smallest DB-enforced guard/token schema and exact statement/result checks, then add disposable D1 tests before implementing the production-facing service. Keep reversal writes unavailable until the race and rollback matrix passes on the exact head.
- [ ] No code/schema changes, merge, deployment, production migration, reserve release, or payout were performed in this audit.


## Reversal guard protocol review — 2026-10-21 04:31 UTC

- [x] Refined the implementation protocol around a critical D1 edge case: a conditional statement affecting zero rows does not fail a batch, and an `INSERT ... SELECT ... WHERE ...` that inserts zero rows can also resolve successfully. Therefore the protected reversal insert must be an attempted ordinary `INSERT ... VALUES` whose database trigger rejects a missing/stale active operation token; do not rely on a zero-row insert to abort the batch.
- [x] Proposed one guard row per original earning, holding canonical decimal-string `reversed_units`, a monotonically increasing version, and short-lived pending-operation fields (unique token, reversal ID, idempotency key, amount, and proposed next total). Compute proposed totals with `BigInt` only; never use SQLite numeric aggregation for these TEXT amounts.
- [x] Required batch shape: (1) compare-and-swap guard update conditioned on expected version and no active token, storing the proposed cumulative total and pending token; (2) unconditional reversal INSERT with trigger-enforced exact token/earning/amount/next-total checks; (3) clear pending fields conditioned on the same token and expected new version. A failed trigger must roll back the guard update and reversal together. The service must inspect each statement's `meta.changes` and reject unexpected counts.
- [x] Retry rule: after an ambiguous result, look up the same idempotency key first. If it already exists with the exact same earning/beneficiary/allocation/mechanism/scale/amount, return the deterministic existing result; if the payload differs, conflict. Never retry a financial operation with a fresh key.
- [ ] Security boundary still requires proof: database triggers can prevent an ordinary direct reversal INSERT without a token, but SQLite triggers do not authenticate which application code updated the guard. All guard mutations must therefore be confined to one reviewed service/API boundary, and the isolated tests must exercise both stale-CAS and direct-insert paths. Do not claim resistance to arbitrary code already holding unrestricted D1 write access.
- [ ] Before implementing: verify how guard rows are initialized/reconciled from complete existing earning history, and how an earning insert and guard creation are made atomic. Do not silently initialize a guard from an incomplete ledger slice or repair discrepancies automatically.
- [ ] No writer, migration, test, merge, deployment, production write, reserve release, or payout was performed by this protocol review. It is a concrete candidate design, not a validated implementation.


## Reversal migration precondition audit — 2026-10-21 04:32 UTC

- [x] Re-read the migration runner: `scripts/test-d1-migrations.sh` applies all numbered SQL files in filename order against a fresh disposable local D1 database; `tests/schema.test.ts` separately applies the enumerated migration list to in-memory SQLite.
- [x] Confirmed migration ordering detail: the two `0017_*.sql` files currently sort as `0017_canonical_ledger_currency.sql` then `0017_partial_beneficiary_reversals.sql`; preserve that order or deliberately resolve it when introducing a later migration.
- [x] Re-read current commerce write paths: `fulfillment.ts` writes allocations/reserves/decisions/rewards/surplus, not beneficiary earnings/reversals; `cancellation.ts` restores inventory and records order events, not beneficiary-ledger reversals. These facts do not prove the ledger is empty, because direct SQL/manual inserts or another unsearched writer could exist.
- [ ] Migration safety precondition: before seeding per-earning guards, establish whether any existing earning/reversal rows exist and reconcile each earning's exact cumulative reversal total using arbitrary-precision application code. Do not initialize every historical guard to zero unless the complete ledger proves no reversal history exists.
- [ ] Test layers must stay distinct: in-memory SQLite migration tests check trigger/schema behavior; disposable local D1/Worker tests must check actual D1 batch rollback, result metadata/change counts, and concurrent requests. Neither layer alone proves the full protocol.
- [ ] No schema or runtime code changed. This audit only narrows the migration prerequisites; partial reversal remains non-operational pending verified backfill, DB guards, writer, and isolated D1 race/rollback tests.


## Reversal fixture and writer-surface review — 2026-10-21 04:33 UTC

- [x] Inspected `tests/schema.test.ts`: its in-memory migration fixture inserts a beneficiary `earning` row, but there is no guard table in the current schema and no test that reconciles historical reversals before guard initialization.
- [x] Inspected `tests/beneficiary-ledger-validation.test.ts`: the pure validator has useful BigInt complete-slice cases, but those tests do not exercise a database writer or D1 serialization.
- [x] Re-checked the branch's currently known fulfillment/cancellation services: neither writes `beneficiary_ledger_entries`. Repository search did not return usable indexed matches, so this is not treated as proof that no other writer exists.
- [ ] Migration gate decision: do not silently seed guard rows at zero for historical earnings. Before adding the guard migration, either (A) perform a verified complete-history reconciliation and deterministic backfill with an explicit fail-closed mismatch report, or (B) reject/abort the migration if any ledger rows exist and require a separately reviewed backfill procedure. The migration must not use SQLite SUM/CAST over `amount_units`.
- [ ] New earning gate: once guard rows are introduced, any future earning creation path must create its guard in the same atomic D1 transaction/batch, or a DB-enforced earning-insert trigger must create it. Pick one after locating every ledger writer; do not add a trigger before proving it cannot conflict with historical backfill and trigger order.
- [ ] The immediate implementation prerequisite is a repository-wide authoritative inventory of every insert path for `beneficiary_ledger_entries`, followed by a migration/backfill fixture containing: no historical rows, one earning with no reversals, multiple historical partial reversals at exact cap, and an over-cap/inconsistent legacy slice that must fail closed.
- [ ] No runtime code or SQL migration changed. The cumulative cap is still not enforced transactionally, and partial reversals remain unavailable for settlement.


## Targeted beneficiary-ledger writer inventory — 2026-10-21 04:34 UTC

- [x] Inspected the full repository tree for this branch and read the relevant commerce API/service files: `src/lib/api/commerce.functions.ts`, `src/lib/commerce/fulfillment.ts`, `cancellation.ts`, `commission-allocation.ts`, `order-referral.ts`, `referral-entitlement.ts`, `beneficiary-period.ts`, `precision-units.ts`, and `signup-attribution.ts`.
- [x] No insert into `beneficiary_ledger_entries`, no `entry_kind='earning'` writer, and no reversal writer were found in those targeted application paths. Existing helper modules explicitly describe themselves as pure/design-only or require callers to persist ledger facts separately.
- [!] Scope qualification: this is a targeted source review, not a formal proof that every repository file or external/manual database writer is absent. The schema test directly inserts an earning as a fixture. No production beneficiary-ledger writer was found in the inspected commerce paths.
- [ ] Consequence: do not build the guard trigger on the assumption there is already a centralized earning writer. The implementation must introduce one explicit service boundary (or another demonstrably atomic earning+guard path) and prevent reversal writes outside it within the application's own write surface.
- [ ] Before implementation, define migration behavior for historical ledger rows and add D1 integration tests for the new service. No source runtime code or migration changed in this pass; no test run, merge, deployment, or payout was performed.


## Historical ledger initialization decision — 2026-10-21 04:36 UTC

- [x] Re-read the current ledger table and reversal migrations plus the in-memory migration fixture.
- [x] Confirmed the table stores `amount_units` as canonical decimal TEXT, and existing reversal triggers enforce single-row cap plus original identity/allocation/mechanism, but not the cumulative cap across rows.
- [x] Confirmed the existing `tests/schema.test.ts` fixture seeds an earning directly and currently has no per-earning guard table; it is a schema fixture, not evidence of a production writer.
- [ ] Migration must not silently initialize a cumulative guard to zero for existing earnings. Historical initialization needs a complete scan of each earning and every reversal, exact BigInt reconciliation, and fail-closed handling of any missing target, mismatched identity/scale, duplicate idempotency key, malformed amount, or over-cap history.
- [ ] Because SQLite cannot safely sum arbitrary-precision decimal TEXT and no production ledger writer was found in inspected application paths, do not add a guard migration until the exact decimal comparison/update protocol and single write boundary are tested together.
- [ ] The next implementation unit should be an isolated D1 integration test harness for historical reconciliation and atomic guard updates. It must exercise a clean database, existing earning with no reversals, several partial reversals summing exactly to the original, inconsistent/over-cap legacy history, stale compare-and-swap, and rollback after injected insert failure.
- [!] No migration or runtime writer changed in this pass. This is a reviewed safety boundary, not a claim that partial reversals are concurrency-safe; no settlement/payout is enabled.


## Partial-reversal exact-cap fixture — 2026-10-21 04:37 UTC

- [x] Extended the in-memory ordered-migration schema test to insert two valid partial reversals (60 + 40 internal units) against a 100-unit earning, with matching beneficiary, currency scale, allocation, mechanism and distinct idempotency keys.
- [x] The fixture also retains the existing rejection assertion for a reversal with a mismatched mechanism.
- [!] This is a positive exact-cap fixture only. It does not prove the database rejects cumulative over-cap reversals or handles concurrent writers. The current SQL trigger is known to enforce each reversal row individually, not the aggregate.
- [x] Change committed to the existing draft PR branch; PR remains open and draft. Commit SHA: `1af848a6ffe217f740fbbd97adae83c6434bd1a7`.
- [!] A workflow run was not returned for this commit at the time checked; therefore the test has not been reported as executed or passed.


## CI run 940 completion — 2026-10-21 04:39 UTC

- [x] CI run `39544946799` completed successfully on its tested commit, including UI/adaptation contracts, TypeScript, automated tests, isolated local D1 migration smoke test, Cloudflare Worker build, generated TanStack transport inspection, disposable-D1 Worker HTTP smoke test, unauthenticated server-function mutation over real HTTP, and production bundle build.
- [x] The run validates the current test suite and build at that run's commit only; it is not evidence of live production behavior.
- [!] The partial-reversal schema fixture covers a valid exact-cap split (60 + 40 against 100) and rejects an allocation/mechanism mismatch. It does not yet prove cumulative over-cap rejection under concurrent requests, idempotency payload-conflict behavior, or atomic guard/ledger rollback.
- [ ] Keep the reversal writer, payout, merge, and deployment blocked until the isolated D1 concurrency/rollback matrix passes on the exact tested head.


## CI run 39545246721 completion — 2026-10-21

- [x] Re-queried the exact GitHub Actions run after it had been pending: run `39545246721` completed with conclusion `success`.
- [x] All 14 verification steps completed successfully: setup/checkout/dependencies, UI contract, SWENETR adaptation contract, TypeScript, automated tests, isolated local D1 migration smoke test, Cloudflare Worker bundle, generated TanStack server-function transport inspection, disposable-D1 Worker HTTP smoke test, unauthenticated server-function mutation over real HTTP, and existing production bundle build.
- [!] This run validates only the tested commit and current test suite. It does not prove live deployment behavior or concurrency-safe cumulative partial reversals.
- [ ] Continue to block cumulative reversal writes, settlement/payout, merge, and deployment until the isolated D1 race/idempotency/rollback test matrix passes on the exact tested head.


## Next-step test boundary — 2026-10-21 04:48 UTC

- [x] Re-read the exact schema test and isolated Worker harness on the current branch.
- [x] Confirmed `tests/schema.test.ts` uses Bun's in-memory SQLite (`bun:sqlite`) and applies migrations sequentially. It is suitable for schema/trigger fixtures, but it does not model independent concurrent D1 Worker requests or prove D1 batch compare-and-swap behavior.
- [x] Confirmed `tests/d1/atomicity-worker.ts` is an existing Worker entry harness for disposable local D1 and currently exercises fulfillment/cancellation-related atomicity, not beneficiary-ledger reversal races.
- [!] Do not label the schema fixture as a D1 concurrency test, and do not claim the existing atomicity Worker covers reversal writes.
- [ ] Next implementation task: extend the disposable-D1 Worker harness with dedicated earning/guard/reversal fixtures and concurrent HTTP request orchestration; add a fail-closed historical reconciliation test path before adding any production guard migration.
- [ ] Keep runtime reversal writes, settlement/payout, merge, and deployment blocked until the exact-head D1 matrix passes.


## CI trigger scope clarification — 2026-10-21 04:49 UTC

- [x] Inspected `.github/workflows/verify.yml`: pushes to the feature branch trigger verification, but paths under `docs/**` are explicitly ignored.
- [!] Therefore the successful CI run `39545246721` validates the source commit that triggered it, not the later documentation-only commits `a9507b47cd0b68911e4dc29ac4bac4c9d4061fee` or `a9648904ab691062a6941ff12924a566bb9caa74`. These commits changed documentation only; they did not change runtime code or migrations.
- [x] Reconfirmed PR #15 remains open and draft; no merge or deployment occurred.
- [ ] When code changes are eventually made for the cumulative-reversal guard, verify CI against the exact code head and preserve the resulting run/commit pair in this register. Documentation-only CI silence must not be described as a code verification failure or as fresh passing evidence.


## Pure cumulative-reversal validator tests and CI — 2026-10-21 04:51 UTC

- [x] Added tests to the existing `tests/schema.test.ts` file for the pure `validateBeneficiaryLedgerReversals` helper: exact cap (60 + 40 against 100), aggregate over-cap rejection (60 + 41), large canonical decimal amounts beyond JavaScript Number's safe integer range, identity/allocation/mechanism mismatch, and duplicate idempotency keys.
- [x] Commit tested: `0dd201e448663ae0c6f6501767ebad63810b1598`.
- [x] GitHub Actions push run `39546275354` (run 946) and pull-request run `39546279697` (run 947) both completed successfully on that exact commit. The workflow's automated test, typecheck, migration smoke, Worker build/HTTP smoke, and production bundle steps passed.
- [!] These tests exercise the pure validator; they do not prove database-side cumulative enforcement or concurrent D1 request safety. Existing SQL trigger still enforces a single reversal's cap, not the cumulative sum across reversals.
- [ ] Next gate remains an isolated-D1 Worker test harness for guard initialization/reconciliation, atomic guard-token-gated reversal insertion, concurrent aggregate-overrun races, same-key retries/payload conflicts, and full rollback on insert/trigger failure.
- [ ] Keep reversal writes unavailable for settlement, payouts blocked, and PR #15 open/draft. No merge, deployment, or payout was performed.


## Reproduced cumulative reversal database gap — 2026-10-21

- [x] Reproduced the current SQL guard behavior in an isolated in-memory SQLite fixture using the same schema and trigger logic as migrations `0008` and `0017`: inserted earning `100`, then reversal `60`, then reversal `41`; both reversal inserts were accepted.
- [x] This confirms the individual-reversal trigger does not enforce the cumulative ceiling. It is a controlled schema-level reproduction, not a Cloudflare D1 Worker concurrency test.
- [!] Do not treat this as an acceptable state or as proof the future writer is safe. No writer, guard table, or production migration was added in this step.
- [ ] Next implementation gate: introduce a fail-closed guard/token schema and writer together with isolated D1 tests, then prove aggregate-overrun, exact-cap, stale compare-and-swap, duplicate idempotency, payload-conflict, direct-bypass rejection, identity mismatch, and whole-batch rollback. Verify statement metadata/change counts explicitly.
- [ ] PR #15 remains open/draft; no merge, deployment, or payout.


## Guard/token ordering prototype review — 2026-10-21

- [x] Reviewed the candidate token/guard sequence and exercised a disposable in-memory SQLite prototype (not repository runtime code and not a Cloudflare D1 concurrency test).
- [x] The prototype accepted 60 against earning 100, rejected a following 41 without changing durable state, accepted 60 followed by 40, rejected a direct reversal insert without an active matching token, and rejected a stale-version attempt without changing the guard/ledger.
- [!] The prototype only validates candidate transaction ordering and selected SQL trigger conditions. It does not prove actual D1 batch metadata, concurrent Worker scheduling, historical guard initialization/reconciliation, or every retry/failure path.
- [x] Added the protocol ordering and its limitations to `docs/FRACTIONAL-LEDGER-DESIGN.md` in commit `0abb92b32647d4e1f04b83aeb8e90599aed24f78`.
- [ ] Next gate remains implementation of the guard/token schema and trusted BigInt writer together, followed by repeated isolated D1 concurrency/retry/rollback tests on the exact code head.
- [ ] PR #15 is still open/draft/unmerged. No merge, deployment, or payout.


## CI runner failure retry — 2026-10-21 05:07 UTC

- [x] Re-ran failed jobs for workflow run `39547486331` on the unchanged commit `aa408ff636b62b60e871eb44b47f69d7d4283ff5` to distinguish a transient runner startup failure from a code/test failure.
- [x] The retry again completed as `failure` with an empty step list; the job has no runner name/ID and no downloadable log blob. The available evidence therefore still does not identify a source-code failure, but it also does not prove the cause is infrastructure.
- [!] Do not change workflow configuration or code to mask this result. A future clean run must report its exact commit and actual executed steps.
- [ ] Resume the substantive gate with the isolated D1 guard/token writer and race/rollback tests. No runtime reversal writer, payout, merge, or deployment is authorized by this checkpoint.


## CI retry result confirmation — 2026-10-21 05:08 UTC

- [x] Checked the retry of run `39547486331` after it left the queue: the run again concluded `failure`; its replacement job `119049754319` also has an empty step list and no downloadable log blob.
- [!] The repeated pre-step failure remains unexplained by the available GitHub job payload. This is not evidence that application tests failed, nor enough evidence to label it a GitHub infrastructure incident.
- [ ] Do not retry indefinitely or change workflow policy to hide the result. Keep the code head unchanged while deciding whether to wait for a naturally triggered run or continue the isolated-D1 implementation review. Runtime reversal writes, payouts, merge, and deployment remain blocked.


## Additional pure reversal-validator edge cases — 2026-10-21 05:10 UTC

- [x] Extended the existing `tests/schema.test.ts` pure-validator suite to reject a reversal whose earning is missing from the supplied history slice, a reversal with a mismatched scale version, non-canonical decimal strings with leading zeroes, and unapproved adjustment entries.
- [x] Change committed as `532775b89beedab4c7aacb9c494ec89335eb5e33`.
- [!] PR check run `39548076651` on that exact SHA again failed before any workflow step; job `119050694332` has `steps: []`, no runner ID/name, and no logs URL. This leaves the test changes unverified by this run; do not infer a source-code test failure from a job that never began steps.
- [ ] The substantive runtime gate remains open: no D1 cumulative-reversal guard/writer, no concurrent reversal test, and no payout, merge, or deployment.


## Canonical ledger amount encoding edge cases — 2026-10-21 05:11 UTC

- [x] Extended the existing pure-validator tests to reject zero, negative, decimal-formatted, and whitespace-padded amount strings, plus duplicate ledger entry IDs.
- [x] Commit: `c080f3f5fd176c24223a4c14df625ed54fc80784`.
- [!] Recent PR runs `39548076651` and `39548100740` have failed before executing any workflow steps (empty step arrays; runner ID/name absent on the inspected job). The new test commit itself must not be reported as verified until a run on its exact SHA executes steps and passes.
- [ ] Still outstanding: actual D1 guard/token migration and trusted writer, cumulative reversal concurrency and rollback tests, and a clean full CI run. PR #15 remains draft/open; no payouts or deployment.


## Reversal-link order independence — 2026-10-21 05:12 UTC

- [x] Added a pure-validator test proving a reversal can appear before its referenced earning in the supplied complete slice; links are resolved from the full set, not array order.
- [x] Commit: `dd81a2562b80823dfabd8258d653045660e37a08`.
- [!] This is a test-only change and is not verified by a successful CI run. The latest observed PR runs on earlier code heads failed before any workflow steps; no test result should be inferred for this commit.
- [ ] D1 guard/token migration and trusted writer, true concurrent overrun/rollback tests, and successful CI on the exact head remain open. PR #15 stays draft/open; no payout or deployment.


## Execution checkpoint — 2026-10-21 15:44 UTC
- Updated `scripts/test-http-session-security.mjs` in commit `7d907681ae267636353b1ecd7643ce393be21beb` to seed `http-product-checkout-race` before starting the local Wrangler Worker, rather than mutating the same persisted local D1 database through the Wrangler CLI while the Worker is running.
- Rationale: avoid a test-fixture write competing with the live local Worker and make setup deterministic; the test still exercises two simultaneous real HTTP checkout requests against disposable local D1.
- Verification status: change confirmed in the GitHub commit diff and file re-read. No CI run was returned for this commit by the available PR-run query; the HTTP integration script has **not** been executed locally in this turn. Do not mark the test or release gate as passed until CI evidence is available.
- PR #15 remains draft/open/unmerged. No production database, deployment, payout, or billing setting was changed.


## CI observation — 2026-10-21 15:45 UTC
- [x] A PR-triggered workflow run was subsequently returned for the test-fixture commit: run `39628377468`, tested head associated with documentation checkpoint commit `a6df904f9dc371d56c7ff648a70d765d12a1f023`.
- [!] The run concluded `failure`, but the GitHub job endpoint returned no step summaries and no job log artifact was available (BlobNotFound). Therefore the failure stage and cause remain unknown; it is not evidence that application tests failed, nor proof of a platform outage.
- [ ] Do not retry repeatedly or change billing/workflow settings to force a result. Re-check Actions later for a run that actually starts steps; if a job with logs becomes available, diagnose its first failing step before changing source.
- [ ] The deterministic HTTP fixture change remains unverified by a successful run on its exact code head. PR #15 remains draft/open/unmerged; no production DB, deployment, payout, or billing setting was changed.
