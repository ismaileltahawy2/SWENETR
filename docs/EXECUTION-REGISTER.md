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


## Test failure follow-up — 2026-10-23 23:20 UTC

- Updated `tests/landing-contract.test.ts` to assert the approved homepage section identifier `id="store"` instead of the retired `id="catalog"`.
- Updated `tests/commerce-ledger-sqlite.test.ts` to skip only the known comment-only historical placeholder `migrations/0001_init.sql`; any other migration with no executable SQL now fails with a named error.
- Commits: [`34d935a`](https://github.com/ismaileltahawy2/SWENETR/commit/34d935a1b66e44944b81658658024617e31a9559), [`381d2c7`](https://github.com/ismaileltahawy2/SWENETR/commit/381d2c7df6b3af6d4a5b4c4386b684b9d74047f8), and follow-up guard [`2245104`](https://github.com/ismaileltahawy2/SWENETR/commit/22451041a01d25983ff38aeed288ae84398898f9).
- The repository's returned commit status for `22451041a01d25983ff38aeed288ae84398898f9` reports **`ci/circleci: verify — success`**, linking to [CircleCI run #39](https://circleci.com/gh/ismaileltahawy2/SWENETR/39). This confirms the configured CI run associated with that commit reported success; it does not establish production correctness or Cloudflare D1 concurrency/rollback semantics.
- The SQLite tests remain an isolated SQLite-level check. Issue #14's real isolated D1 integration gate, the fulfillment all-or-nothing risk recorded above, and payout/reversal/reconciliation gates remain open. Do not mark commerce financial integrity production-verified on the basis of this CI status.


## Competing-allocation fulfillment regression test — 2026-10-23 23:22 UTC

- Added a focused SQLite regression test in `tests/commerce-ledger-sqlite.test.ts` for the case where an order already has an allocation under a different ID.
- The test mirrors the current guarded handler ordering: attempted creation of the expected allocation is conditional on no allocation already existing, and the order may transition to `fulfilled` only if that exact newly generated allocation exists.
- Expected invariant: a competing existing allocation makes the attempted insert a no-op and the order remains `accepted`; the test also asserts the original allocation remains the only one.
- Commit: [`e4e34c7`](https://github.com/ismaileltahawy2/SWENETR/commit/e4e34c7591df098a16e5fb950662e0d0e360e837).
- The recorded `ci/circleci: verify` status for this commit was **pending** at the time of inspection. The test has been committed and re-read, but it has not been claimed as passing until CircleCI reports a final result.
- Scope limitation: this is an isolated SQLite regression test of the SQL guard shape, not an actual Cloudflare D1 concurrency/rollback test. The D1 integration gate and Association reward-plus-reserve conservation checks remain open.


## Association-pool conservation and reserve guard regression tests — 2026-10-23 23:23 UTC

- Added SQLite-level regression coverage in `tests/commerce-ledger-sqlite.test.ts`:
  1. verifies a fixture's Association reward total plus Association reserve total equals the allocation's Association pool;
  2. verifies reserve release is rejected while settlement is disabled, and reserve financial amounts cannot be rewritten.
- Commit: [`ca9825f`](https://github.com/ismaileltahawy2/SWENETR/commit/ca9825f6dd75ab5cc78b4ef5190bf2c04b5ab5f1).
- Re-read the saved file and confirmed both tests are present. The `ci/circleci: verify` status was **pending** at inspection time; no pass is claimed yet.
- Scope: these are SQLite schema/fixture regression tests, not proof that the production handler always creates a balanced reward/reserve ledger or that D1 batches have the same concurrency semantics. Handler-level invariant and isolated D1 integration coverage remain required.


## Association ledger fixture semantic correction — 2026-10-23 23:24 UTC

- Corrected the SQLite conservation-test fixture to use a real merchant account and a product owned by that merchant, rather than using a customer as the reward recipient.
- Code/test commit: [`0394a77`](https://github.com/ismaileltahawy2/SWENETR/commit/0394a77645c4af28b501319961045350593468bf).
- Re-read the saved test file and confirmed the fixture correction. CircleCI status at inspection was **pending**; execution is not claimed successful.


## Cancellation inventory idempotency regression test — 2026-10-23 23:25 UTC

- Added SQLite regression coverage mirroring the cancellation inventory update: the first valid cancellation restores the ordered quantity; repeating cancellation must not restore stock again.
- Code/test commit: [`0fd7b8d`](https://github.com/ismaileltahawy2/SWENETR/commit/0fd7b8da85f18f08fa12ca622ee19ce689cfb4b2).
- Re-read the saved test file and confirmed the test is present. CircleCI `verify` was **pending** at the latest status check. No execution pass is claimed.
- Scope limitation: this SQLite test validates the SQL transition pattern in isolation; it does not replace a test of the deployed D1 adapter's batch semantics.


## Cancellation audit-event idempotency coverage — 2026-10-23 23:26 UTC

- Extended the cancellation regression test to assert that the order-event audit record is written exactly once alongside the one-time stock restoration.
- Test commit: [`7fd6b15`](https://github.com/ismaileltahawy2/SWENETR/commit/7fd6b159d1602b4566d489bcff519dbd04331e5c).
- Confirmed the saved test contains the event-count assertion. CircleCI `verify` was **pending** at last status check.
- The preceding cancellation test commit `0fd7b8d` has `ci/circleci: verify — success`; this success does not yet cover the newest audit-event assertion.


## Fulfilled-order cancellation guard regression — 2026-10-23

- Added SQLite regression coverage that first fulfills an order through a commission allocation, then attempts the cancellation SQL used by the handler.
- Expected invariants: the fulfilled order stays fulfilled, inventory stays unchanged, and no cancellation event is written.
- Test commit: [`6856166`](https://github.com/ismaileltahawy2/SWENETR/commit/685616613e73cb54945e5275765e61df40fbb550).
- The saved test was re-read and confirmed present. CircleCI status had not yet appeared when recorded; no test success is claimed for this commit.


## Referral commission state on order cancellation — 2026-10-23

- Added SQLite coverage that cancelling an order with a referral code marks its referral commission status `cancelled`, preserves the referral code for audit, and does not create a commission allocation for the cancelled sale.
- This test does not change the approved 1% gross-sale commission rule.
- Test commit: [`2aa2413`](https://github.com/ismaileltahawy2/SWENETR/commit/2aa24130c3075ceb0c91536001fd2571125f16e6).
- Saved test presence was confirmed. CircleCI result is pending/not yet available; no success is claimed for this commit.


## Commission allocation requires an accepted order — 2026-10-23

- Added migration `0008_commission_allocation_requires_accepted_order.sql` with a database trigger that rejects creation of a commission allocation unless its order is currently `accepted`.
- Added a SQLite regression test proving a cancelled order cannot receive a new allocation and remains cancelled without a ledger row.
- Migration commit: [`0791108`](https://github.com/ismaileltahawy2/SWENETR/commit/0791108c5eb00d8d467bcea542862892f70cbbd1).
- Test commit: [`c49247b`](https://github.com/ismaileltahawy2/SWENETR/commit/c49247b3de33ead0ce32f8e25f4ec92c61ac5483).
- CircleCI `verify` for the test commit is pending: [open CircleCI job](https://app.circleci.com/workflow/1e09fb4a-60ba-4120-accd-b867b09f968b/job/b6fc6d22-5380-4661-a78b-d457f35aff29). Do not treat this change as verified until it completes.


## Reject allocations after fulfillment — 2026-10-23

- Added a regression test that first creates the valid allocation, fulfills the order, then verifies a retry cannot create another allocation for the already fulfilled order.
- Expected invariant: the order remains fulfilled and exactly one allocation remains linked to it.
- Test commit: [`77a2b46`](https://github.com/ismaileltahawy2/SWENETR/commit/77a2b465f8139ee020e7092e97fef79a1ee5317a).
- CircleCI status was not yet available at documentation time; verify before treating the test as passed.


## Gate commission side effects on completed order transition — 2026-10-24

- Tightened the fulfillment batch so referral reserves, association reserves/rewards, and the `commission_allocated` audit event are inserted only when the matching allocation belongs to an order whose status is already `fulfilled`.
- Added a SQLite regression test proving a pending allocation cannot independently create a reserve or audit event while the order is still `accepted`.
- Implementation commit: [`8bf52f5`](https://github.com/ismaileltahawy2/SWENETR/commit/8bf52f53a2aab9735392ecee5ebe0ff0f8f037dc).
- Test commit: [`fbd80f0`](https://github.com/ismaileltahawy2/SWENETR/commit/fbd80f08ff81f3925fba442987bc6b98d16788d8).
- CircleCI verification was pending when recorded: [open CircleCI job](https://app.circleci.com/workflow/d14037b9-7524-4aed-9a1e-e3ec52dc0ffa/job/70a6c3e6-54c4-48f2-a480-82c13e59421a).


## Require compensation before cancelling allocated orders — 2026-10-24

- Extended migration 0008 with a database trigger that rejects direct cancellation when a commission allocation already exists; such cases must use a future reviewed compensating workflow.
- Added a SQLite regression test proving the order remains accepted and the allocation remains intact when direct cancellation is attempted.
- Migration change: [`e7509f3`](https://github.com/ismaileltahawy2/SWENETR/commit/e7509f35ac823322aaf779dacedb2f89551b54f9).
- Test change: [`37d8536`](https://github.com/ismaileltahawy2/SWENETR/commit/37d85367b87c884068d3e2d7ef40c9e2638d8d27).
- CircleCI verification was pending when recorded: [open CircleCI job](https://app.circleci.com/workflow/83f7efcf-11ec-4132-97a2-a6653d1a7753/job/aacfeae9-b31b-4d55-af42-874b94e2076c).


- Follow-up hardening: cancellation handler now checks for an existing allocation and returns a clear Arabic domain error before attempting cancellation; the database trigger remains the final defense against a concurrent change.
- Handler commit: [`893f153`](https://github.com/ismaileltahawy2/SWENETR/commit/893f153dc4e3673e5c9fc3fee37a2af2ff1c0050).
- CircleCI result for this handler commit was not available at documentation time.


## Atomic rollback when cancellation conflicts with an existing allocation — 2026-10-24

- Added a SQLite regression test that mirrors the cancellation batch inside a transaction after a commission allocation exists.
- The test verifies the guard aborts the operation and the transaction leaves the order accepted, stock unchanged, the allocation intact, and no cancellation audit event behind.
- Test commit: [`c7521ac`](https://github.com/ismaileltahawy2/SWENETR/commit/c7521acf1b936f7c9b614e2c11320272a7a69239).
- CircleCI verification was not yet available at the time of this record.


## Competing order attempts cannot oversell inventory — 2026-10-24

- Added a SQLite regression test that runs two order-creation attempts against a product with one unit remaining.
- The test checks that stock reaches zero, exactly one order is created, and exactly one corresponding creation event exists; the losing attempt leaves no orphan order/event.
- Test commit: [`59e1b2e`](https://github.com/ismaileltahawy2/SWENETR/commit/59e1b2ebecd2cec05c77c9cef699935f831f6beb).
- CircleCI verification was pending when this record was added.


## Idempotent order acceptance — 2026-10-24

- Added a SQLite regression test for duplicate acceptance attempts and attempts to accept an order after it has already been fulfilled.
- The test verifies only a pending order can transition to accepted and only the successful transition creates an acceptance event; duplicate attempts do not add duplicate events or reverse fulfillment.
- Test commit: [`5d9763c`](https://github.com/ismaileltahawy2/SWENETR/commit/5d9763c5fe4b0d9479e51dede25267a277ad95fd).
- CircleCI verification was pending when this record was added.


## Commission ledger immutability and payout fail-closed checks — 2026-10-24

- Added a SQLite regression test confirming commission allocation gross amount, commission amount, and allocation shares cannot be rewritten after creation.
- The test also confirms the ledger refuses transitions to `payable` or `paid` until verified attribution, reconciliation, and payout controls are implemented and reviewed.
- Test commit: [`b69c900`](https://github.com/ismaileltahawy2/SWENETR/commit/b69c9000f7dfb5f47cda57ddcd4ae48649671ab8).
- CircleCI verification succeeded: [view CircleCI job](https://app.circleci.com/workflow/334476b0-1e3e-485d-98f1-8ac00dbf9966/job/a8ac810d-b431-473a-9a16-21245dcd3eeb).


## Duplicate financial ledger entry guards — 2026-10-24

- Added a SQLite regression test confirming the database rejects a second commission allocation for the same order, a duplicate reserve bucket/reason, and a second association reward for the same order and merchant.
- The test checks each original record remains singular after the rejected retries.
- Test commit: [`bec334f`](https://github.com/ismaileltahawy2/SWENETR/commit/bec334fb0545080a2f633e11ac0031f1d7aca918).
- CircleCI verification was pending when this record was added.


## Association reward and reserve append-only protections — 2026-10-24

- Added a SQLite regression test that attempts to rewrite reward amounts/merchant attribution and delete reward, reserve, and allocation records.
- The test verifies each rejected mutation leaves the original amount, attribution, status, and ledger records intact.
- Test commit: [`4173400`](https://github.com/ismaileltahawy2/SWENETR/commit/4173400a9c4270d4e0640b1aa79c510a9d804c3b).
- CircleCI verification was pending when this record was added.


## Association reward payout-state fail-closed test — 2026-10-24

- Added a SQLite regression test that attempts to transition a held association reward into `eligible`, `payable`, and `paid`.
- The test verifies every transition is rejected and the reward remains held with its original amount.
- Test commit: [`24dace6`](https://github.com/ismaileltahawy2/SWENETR/commit/24dace61eedec7f16e2d0c0bda03be6dff2cd39d).
- CircleCI verification was pending when this record was added.


## Commission allocation requires an accepted order — 2026-10-24

- Added a SQLite regression test that tries to create a commission allocation after an order is cancelled and after it is fulfilled.
- Both attempts must be rejected by the database guard, with no allocation row left behind.
- Test commit: [`f7a0676`](https://github.com/ismaileltahawy2/SWENETR/commit/f7a0676b7ea0a899f6e8cd9c944054fcbf15864e).
- CircleCI verification was pending when this record was added.


## Fulfilled orders cannot be reopened — 2026-10-24

- Added migration `0009_fulfilled_order_cannot_reopen.sql`, which blocks ordinary transitions from `fulfilled` back to `pending` or `accepted`.
- Added a SQLite regression test confirming both transitions are rejected and the order remains fulfilled.
- Migration commit: [`5ff6311`](https://github.com/ismaileltahawy2/SWENETR/commit/5ff6311ce15d685a22fd78032697d84a7a8695e1).
- Test commit: [`abee1d0`](https://github.com/ismaileltahawy2/SWENETR/commit/abee1d0c10e5a9aec27ca6e7ece8a43a64eb0669).
- CircleCI passed for the migration; the regression-test run was pending when this record was added.


## Database-enforced order state machine — 2026-10-24

- Added migration `0010_orders_valid_state_transitions.sql` enforcing ordinary transitions at the database layer: `pending → accepted/cancelled`, `accepted → fulfilled/cancelled`; `cancelled` and `fulfilled` are terminal for the ordinary workflow.
- Updated the commission-allocation regression test to assert that a cancelled order cannot be changed to fulfilled, remains cancelled, and cannot receive an allocation.
- Migration commit: [`a14673b`](https://github.com/ismaileltahawy2/SWENETR/commit/a14673b11ec07b53c9850957bf7ae35b39fda0b9).
- Test commit: [`8b4cfe8`](https://github.com/ismaileltahawy2/SWENETR/commit/8b4cfe8fea8820a76aa54d06e1e0c25cdcba9941).
- CircleCI checks were pending when this record was written. This records source changes only; it does not claim live database verification.


## Append-only order audit evidence — 2026-10-24

- Added `migrations/0011_order_events_append_only.sql`: ordinary SQL updates and deletes of `order_events` are rejected; corrections must be new events.
- Added a regression test that verifies both operations fail and the original event remains unchanged.
- Migration commit: [`e6eebfa`](https://github.com/ismaileltahawy2/SWENETR/commit/e6eebfa32f78ab55d6b1b7eecb8f43c98b293e4a).
- Test commit: [`28f9bf9`](https://github.com/ismaileltahawy2/SWENETR/commit/28f9bf97bafe929f6f2fef24bd7c1ce0abbcdc55).
- CircleCI passed for the migration. The test commit's status was not yet available at recording time.


## Align acceptance idempotency test with the enforced lifecycle — 2026-10-24

- Corrected the acceptance idempotency test to create its own `pending` order fixture rather than forcing the shared `accepted` fixture backwards to `pending`, which is now correctly rejected by migration 0010.
- Corrected event-count queries to scope by `order_id` rather than confusing the event primary key with the order ID.
- Test commit: [`2a22ff3`](https://github.com/ismaileltahawy2/SWENETR/commit/2a22ff31cf768d00a615fa8a7ca2d31a6a5c0c5e).
- CircleCI was pending when this note was written.
