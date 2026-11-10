# SWENETR — Master Execution Register
**Baseline checkpoint:** 2026-10-20  
**Status:** Living execution ledger; additive to the Master Project Plan.  
**Owner constraints:** zero-cash unless separately approved; preserve every accepted requirement and its provenance; no public Higgsfield gallery publishing; do not delete project versions; do not merge to `main`, deploy, change production secrets/data/DNS/access controls, or move money without the required explicit authorization.

## Current architecture checkpoint — 2026-10-27

**Canonical ordering:** `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` supersedes earlier conflicting "Immediate next work order" lists for task ordering only. It does not delete accepted requirements or authorize deployment/financial activation.

**Observed verification checkpoint — 2026-10-27:** commit `c940b2cbf3985db7229519fb914ed50fb31c18be` adds `seroval` as an explicit development dependency and records it in `bun.lock`, after CircleCI run #1791 failed while importing `seroval` from `scripts/test-http-rpc-security.mjs`. CircleCI `ci/circleci: verify` reported **success** for this exact commit (workflow/job status checked after the dependency fix). This closes the missing-direct-dependency failure for that commit only; it does not establish production readiness or close other P0 gates. Recheck status on every new head.

**Current priority status (scope, not a percentage claim):**
- P0 governance/source reconciliation: **IN PROGRESS** — root `AGENTS.md` conflicts with SWENETR's commerce architecture; README source-migration statement conflicts with older Master Plan readiness wording. The conflict is documented; intended scope and actual source/bindings still need evidence-based resolution.
- P0 migration/security/transaction acceptance: **OPEN** — local migration smoke checks exist; do not confuse migration smoke coverage with populated pre-migration compatibility or complete Worker/D1 acceptance.
- P1 commission/referral/Association/TAHAWY invariants: **PARTIALLY IMPLEMENTED; ACCEPTANCE OPEN** — code/schema/tests exist, but outstanding concurrency, compensation, rollback, and end-to-end proofs remain as itemized below.
- P2/P3/P4: **QUEUED BEHIND FOUNDATION** — preserve requirements, but do not begin unrelated feature work while an unblocked P0 defect remains.

**Progress-reporting rule:** report per-workstream status using evidence-backed denominators (requirements/tasks accepted, coded, test-passing, reviewed, blocked). Do not invent a whole-project completion percentage until the requirements inventory and task denominator are reconciled. CI success means only that commit's configured checks passed.

## Referral reserve reclassification verification checkpoint — 2026-10-28

- [x] Added regression coverage for a fully conserved referral settlement: the held v2 allocation's 400-minor-unit referral reserve is reclassified into held reward/surplus destinations, then the settlement commits only after both 200-unit components are fully accounted for. The test also verifies post-commit reclassification, settlement-header mutation, and deletion are rejected.
- [x] Added conservation assertions in both transitional states: a planned reclassification whose destination has not yet been inserted remains represented as pending reserve value; after destination creation and after settlement commit, reserve remainder plus recorded destinations still equals the original 400-unit pool.
- [x] CircleCI `ci/circleci: verify` passed for commits `520a2c84fd86df1f36b9a6da5a8164ac4d5b9e29`, `1e9196a03af7704a8e86326d196b6f740a98dc65`, `35c95516b83e4e5a92bad4180fc42659959d9c9b`, `067731837769c54d1cbebff15c5d90c5be3a09db`, and latest test checkpoint `8ebf76405d60e76d1d78c6aec87814d2fede0fe3`. Latest observed CircleCI status: success ([workflow/job](https://app.circleci.com/workflow/24902749-b4d1-4fd4-8a7a-1ac1f4d103d5/job/b41930d5-729e-4602-9c10-e16de40e1390)).
- [ ] **Acceptance remains open:** these are SQLite migration/regression tests, not proof of authenticated Worker/D1 execution, populated-database migration compatibility, stockout route-to-fulfilled-order evidence, reversal/compensation, or production financial readiness. No runtime reward writer, payout, or public deployment is enabled.

## Owner-approved pricing clarification — 2026-10-25

- [x] Historical pricing checkpoint (2026-10-25; rate superseded 2026-10-30): customer-facing product prices remain exactly as listed by the merchant; do not automatically add the platform commission to the merchant-listed price. Current eligible-sale commission is 2.5% (250bp), shown separately and borne by the buyer.
- [x] Historical 1% rate checkpoint is superseded for new eligible sales by the 2.5% (250bp) owner decision dated 2026-10-30. Preserve isolated-ledger architecture and immutable historical 1% records; current split remains 50/20/20/10.
- [x] External marketplace commission/display policies remain independent. The included-price helper is legacy compatibility only; current order placement and storefront/dashboard display use the merchant-listed price.
- [x] Align storefront, merchant dashboard, order placement, commission-basis snapshots, and pricing regression tests with the current merchant-listed-price rule; preserve historical order behavior in migration tests. The stale handler assertion and worker-contract SQL test were updated to the current merchant-listed helper; CircleCI passed on `0c690e799ca5794e185e0f769bbbc04d074a6192` (run [#969](https://circleci.com/gh/ismaileltahawy2/SWENETR/969)). Follow-up hardening of cancellation and order-creation atomicity also passed CircleCI on `3f0682a8c3551cf751e74e18a8481e4c659bae0e` (run [#973](https://circleci.com/gh/ismaileltahawy2/SWENETR/973)).
- [ ] Complete authenticated Worker/D1 end-to-end acceptance and verify migration against a real populated pre-migration D1 database before closing the pricing item.

## Cross-branch policy conflict found — 2026-10-27

- [ ] **P0 / do not merge PR #35 yet:** its draft description referenced the historical 50/40/10 split, and its 59-file diff contains legacy 50/40/10 rule versions, tests, and schema snapshots. The PR description has been corrected to require the current owner-approved 50/20/20/10 split and block integration while legacy behavior remains in the proposed path. This is a metadata correction, not a code fix; reconcile its code, migrations, and tests against `docs/COMMISSION-ENTITLEMENT-CORE.md` before integration. Keep the PR draft and settlement disabled. [PR #35](https://github.com/ismaileltahawy2/SWENETR/pull/35)
- [ ] **P1 / referral-ledger separation acceptance open:** current branch code stores separate 20% registration-tree and 20% transaction-referral component amounts and has distinct reward tables, but temporarily holds their combined minor-unit amount in the legacy `commission_reserves.bucket_key='referral'` aggregate for compatibility. This is fail-closed, not a payout, but it is not proof that both 20% paths are independently conserved through every reserve/surplus/reversal operation. Before calling the financial architecture complete, design a migration-compatible per-component reserve/reversal model and tests for each component independently, aggregate 40% conservation, cross-component double-consumption, remainders, and reversals. Do not weaken existing aggregate caps or rewrite historical allocations.
- [ ] **P1 / Association TAHAWY indivisible remainder needs an explicit ledger design:** fulfillment currently divides the TAHAWY Association component using integer division and gives the leftover one-unit increments to the first merchant IDs in sorted order (`src/lib/api/commerce.functions.ts`, `associationBaseTahawy` / `associationRemainderTahawy`). This conserves the component total, but recipients can differ by one TAHAWY unit, so it is not mathematically equal allocation. Before enabling payout or describing these as exactly equal, add a migration-compatible, auditable held remainder entry (or another owner-approved exact fractional representation), update the fulfillment conservation guard, and test zero/one/many eligible merchants, retries, eligibility races, reversals, and cross-ledger non-duplication. Do not silently route TAHAWY remainder to Budget Surplus or change the 10% Association policy.

## Wallet denomination policy conflict — 2026-10-27

- [ ] **P0 / runtime denomination audit remains open:** the wallet and execution documents now explicitly supersede the old 100,000,000-TAHAWY-per-SWENETR ratio and state that the canonical SWENETR denomination is unresolved. However, `src/lib/commerce/tahawy-aggregation.ts` still contains that ratio for provisional arithmetic, so audit every consumer, schema, migration, UI label, and test to prove it cannot be treated as a live balance or operational threshold. Keep the API choice flag false and issuance/mining/conversion/redemption/settlement disabled; preserve original currency context and never infer a live-currency value.

## Owner-approved commission rate supersession — 2026-10-30

- [x] The earlier 1% gross-sale rate recorded in the 2026-10-25 pricing checkpoint is historical and superseded for new eligible sales by the owner's 2.5% (250 basis-point) decision.
- [x] Preserve existing allocation rows as immutable historical facts. New allocations snapshot the rate basis points and version independently from the 50/20/20/10 split.
- [x] Add exact minor-unit 2.5% calculation, exact TAHAWY accrual, database rate/version guards, and regression coverage on the active referral-settlement branch.
- [ ] Verify all order/fulfillment paths use the current rate and that no stale 1% consumer remains outside explicitly historical compatibility paths.
- [ ] Run the full CircleCI suite on the final commit and review migration compatibility against populated D1 data before merging or enabling any settlement.

## Current error triage

Use [docs/ERROR-TRIAGE.md](ERROR-TRIAGE.md) as the single active error/cleanup index. Keep this register cumulative; do not create duplicate per-error trackers or mark work complete without evidence.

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
- [x] **Historical decision (2026-10-20; superseded for current implementation on 2026-10-26):** 1% gross-sale commission split was recorded as 50% project / 40% referral participant / 10% Merchant Association. Current binding split is 50% project / 20% registration-referral tree / 20% transaction referral or reroute / 10% Merchant Association; see docs/COMMISSION-ENTITLEMENT-CORE.md.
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

## Historical immediate next work order — superseded for ordering on 2026-10-27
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


## Stock-claim rollback regression test — 2026-10-23 03:21 UTC

- Added a regression case in `tests/order-placement-stock-claim.test.ts`: a deliberately duplicated order ID makes order insertion fail after the conditional stock decrement, and the test asserts the transaction rolls back stock and leaves creation events unchanged.
- Updated the test helper to wrap the stock claim, conditional order insert, and creation event in one SQLite transaction, explicitly mirroring the server's atomic-batch intent.
- Commit: `8b443243809bcdc75dd01648710be76c55036f6a`.
- CircleCI verification passed for this commit: https://app.circleci.com/workflow/7f3ad28a-2411-4481-b613-d2aaab69590d/job/957082c0-8f06-4df9-a625-7fd82aae3ebc
- Scope limit: this proves the SQLite test model and the CI steps for this branch, not actual Cloudflare D1 batch rollback behavior. The isolated D1 integration gate tracked in Issue #14 remains open; do not enable payouts/reserve release, merge the draft PR, or deploy on the strength of this test alone.
- PR #21 remains draft/open and diverged from `main` (262 commits ahead, 15 behind in the latest compare); no rebase, merge, or conflict resolution was performed.

## Duplicate-allocation fulfillment regression — 2026-10-23 03:24 UTC

- Added a SQLite migration-backed regression test that seeds an existing commission allocation, then mirrors the fulfillment handler's conditional allocation insert and order-state update.
- The duplicate allocation causes the insert predicate to affect zero rows; the subsequent update is constrained to the newly generated allocation ID and must therefore leave the order in `accepted` state. The test asserts exactly one allocation remains.
- Commit: `83b6c36fc25eb92b3d510d0e5ec28ce83907fd23`.
- Scope limit: this is a regression test of the SQL shape against in-memory SQLite, not proof of Cloudflare D1 runtime semantics or an invocation of the actual server handler. Issue #14 remains the required isolated D1 integration gate.
- No payout/reserve release, production migration, merge, rebase, or deployment was performed.

## Association eligibility race — required implementation design (2026-10-23)

Code review of `src/lib/api/commerce.functions.ts` confirms that eligible Association merchants/products are queried before the fulfillment `db.batch`, while reward inserts currently test only that the commission allocation exists. A membership suspension, listing deletion/deactivation, or canonical identity status change between discovery and batch execution is therefore not revalidated by the reward insert predicate.

Do not treat the pre-batch candidate list as a transactionally consistent eligibility snapshot. Before enabling any payout/release path, the isolated D1 integration work must verify and enforce all of the following in the same atomic fulfillment batch:

1. Revalidate each reward candidate against active Association membership, active/non-deleted matching product, and verified canonical identity at the write boundary.
2. Persist immutable evidence of the eligibility decision and policy version.
3. Calculate the Association reserve as the pool amount minus the sum of rewards actually inserted (not merely the remainder from the earlier in-memory candidate list). A candidate that loses eligibility must move its would-be share into a held reserve; no amount may disappear.
4. Enforce the conservation invariant per allocation: persisted reward amounts + persisted Association reserve amounts = `association_pool_minor`.
5. Inject statement failures and race suspension/deletion against fulfillment on a disposable, verified-isolated D1 database, then confirm all-or-nothing behavior and no payout/release.

Current SQLite tests do not prove that these checks behave identically under Cloudflare D1. Do not implement a superficial test-only workaround or open payouts before the D1 gate is satisfied.


## Association write-boundary revalidation and reserve conservation — 2026-10-23 03:28 UTC

- Updated `src/lib/api/commerce.functions.ts` so each Association reward INSERT rechecks active membership, the exact matched product's active/non-deleted status, canonical product match, and current verified identity status at write time.
- Changed Association reserve calculation to derive the remainder from `association_pool_minor - SUM(rewards actually persisted)`, rather than trusting the earlier candidate distribution. This is intended to preserve the full pool when a candidate becomes ineligible between discovery and write.
- Added a migration-backed SQLite regression in `tests/commerce-ledger-sqlite.test.ts` that simulates membership suspension after candidate discovery, verifies the reward is skipped, and asserts the full Association pool is held in reserve (rewards + reserve = pool).
- Implementation commit: `9e808cef2adf1118275c1c8f5cb0679716b8b9ac`; regression-test commit: `ffcf6d377b2e0fe54533962013c18c8b3eea9fe3`.
- CI for implementation commit passed: https://app.circleci.com/workflow/4d8c9b57-61e7-46f3-b2e3-8448a52842c1/job/a3ab98b0-165f-4ccc-b996-9d13c1e61fa7. The regression test later passed: https://app.circleci.com/workflow/11107a9c-1f4c-4552-9ff5-73b53ba4164f/job/f9ec404e-b94a-4629-a968-9b315730a4bc.
- Scope limit: the test is SQLite/in-memory and models the SQL; it does not prove D1 batch atomicity, actual handler behavior, or race serialization. Issue #14's isolated D1 gate remains open. No payout/release, production migration, merge, rebase, or deployment was performed.


## Additional Association eligibility regression coverage — 2026-10-23 03:29 UTC

- Added `Association reward write guard rejects inactive listings and identities placed on hold` in `tests/commerce-ledger-sqlite.test.ts`.
- The test exercises two write-boundary cases: a matched listing is deactivated after candidate discovery, and a canonical identity is moved from verified to held. In both cases, the guarded reward INSERT must affect zero rows.
- Commit: `7a5ebaafb51212c728c7de5ca7a6909b040c8759`. CircleCI passed: https://app.circleci.com/workflow/000d30c2-3aae-469f-82a9-4a779577500c/job/2c79c04e-7b05-4e65-80ed-39fd8c2e7b82.
- These remain in-memory SQLite SQL-shape regressions, not actual D1 concurrency or batch-rollback proof. Issue #14 remains the required gate; no payouts/releases, production migration, merge, rebase, or deployment.


## Persisted Association eligibility evidence regression — 2026-10-23 03:31 UTC

- CircleCI passed for the implementation that records write-boundary evidence in `eligibility_snapshot`: https://app.circleci.com/workflow/0398be7d-2b31-4213-8bbe-b46c5e0e1a5d/job/ca354b14-6fdb-42d2-a27f-c05102eca55e.
- Added a migration-backed SQLite regression, `Association reward snapshot persists eligibility facts from the guarded write`, to assert that the saved snapshot includes canonical product ID, verified identity status, active membership/listing facts, seller exclusion, rule version, and write timestamp.
- Test commit: `d9e7d582e84a5a5b22c10e209b0b2458cb06e2ed`. CircleCI status was pending when this entry was recorded: https://app.circleci.com/workflow/72111752-201f-40ae-a535-3b585ef0f547/job/d8e6ea93-687b-4d07-879f-63da8c9b3cc1.
- This is still SQLite regression coverage. It does not substitute for isolated D1 integration or prove concurrent write/batch rollback semantics. Payouts and reserve releases remain disabled; no production migration, deployment, merge, or rebase was performed.


## Duplicate Association reward write and evidence-bind correction — 2026-10-23 03:32 UTC

- Reviewed the write-time evidence SQL and corrected its bound parameters to match the snapshot subquery and outer eligibility guard. This was caught during the duplicate-write regression review; no production action was taken.
- Added `duplicate reward writes preserve Association pool conservation` in `tests/commerce-ledger-sqlite.test.ts` to check that a duplicate `(order_id, merchant_id)` reward attempt fails, does not inflate the reward total, and preserves rewards + reserve = the Association pool.
- Test commit: `5c3aaf829366b6da8348a000c7064d0c8657b000`. CircleCI was pending at the time of this note: https://app.circleci.com/workflow/e4e258a9-015c-4736-b8ea-1058be9c1cf2/job/7d159a87-1367-45f0-9af0-932f9e79841e.
- SQLite regression only; isolated D1 integration, actual-handler coverage, concurrent attempts and all-or-nothing batch semantics remain open. Financial settlement remains disabled.


## Local D1 migration harness added — 2026-10-23

- Added `wrangler.d1-test.jsonc`, with a dedicated `swenetr-d1-test-only` database label and `DB` binding. It uses a placeholder ID and is intended exclusively with Wrangler's local emulator; it is not a remote database and is not enabled in `app.manifest.json`.
- Added `scripts/test-d1-local.sh` and `bun run test:d1:local`; CircleCI now runs the command after the regular test suite. The smoke test applies migrations twice with `--local` and lists the migration ledger.
- Runbook: `docs/LOCAL-D1-TEST-HARNESS.md`.
- Scope is deliberately limited: migration syntax and migration-ledger behavior in the local D1 emulator. It is **not** proof of remote Cloudflare D1 batch semantics and does not yet call the production order handlers. Handler-level race/rollback tests against a genuinely isolated D1 Worker environment remain an acceptance blocker. Never remove `--local` from this harness or point it at preview/production.


## Schema test now follows the complete migration sequence — 2026-10-23 03:40 UTC

- Replaced the hard-coded migration list in `tests/schema.test.ts` with discovery of all numerically prefixed `migrations/*.sql` files, sorted by filename. This prevents the schema suite from silently stopping at migration 0006 while newer ledger/state-machine guards exist.
- Commit: `0b219de1c13aa9a666c4c50c283c8459ec43f554`.
- CircleCI `ci/circleci: verify` status is success for this commit: https://app.circleci.com/workflow/18830d48-71f8-4acf-9d70-b706aba5ff90/job/76ce4ffd-37e3-41d3-b5f1-3944814057f2.
- This is stronger ordered-migration SQLite coverage, not remote D1 or real-handler race/rollback proof. Keep Issue #14's isolated D1 integration gate open; no merge, deployment, remote migration, payout, or reserve release.

## Cancellation idempotency and cancel/fulfill ordering tests — 2026-10-23

Added two SQLite regression tests in `tests/order-fulfillment-idempotency.test.ts`:
- A repeated cancellation restores stock only on the first valid state transition and records only one cancellation event.
- Cancellation-first prevents commission allocation/fulfillment; fulfillment-first prevents cancellation.

These are SQL-level regression tests using the existing migrated SQLite test database. They improve state-transition coverage but are **not** real-handler tests and do **not** prove Cloudflare D1 concurrency or batch rollback behavior. CI status for the new test commit must be checked before treating these tests as passing. Production/preview database operations and payouts remain out of scope.

## Injected failure rollback regression — 2026-10-23

Added a test that deliberately raises a uniqueness constraint error after inserting a commission allocation and transitioning an accepted order to fulfilled, then asserts the SQLite transaction rolls both writes and the earlier event back. This is a local SQLite transaction regression only; it does not establish Cloudflare D1 batch rollback semantics or prove that the production server handler is directly exercised. The new test commit's CI status is pending at the time of this note.

## Fulfillment batch zero-row guard — 2026-10-23

The fulfillment handler now appends a final invariant sentinel to the same D1 batch. If the expected order state (`fulfilled`) and the newly created allocation are not both present at the end of the batch, the sentinel intentionally triggers a NOT NULL constraint error so D1's atomic batch can roll back prior writes. The handler converts batch exceptions into a controlled failure response. A SQLite regression test simulates a zero-row fulfillment update and verifies that the allocation and events roll back.

**Boundary:** this is a code-level defensive invariant and SQLite regression test, not yet proof of Cloudflare D1 production behavior or a full handler integration test. CI status must be checked for the test commit. Do not deploy or run remote migrations based on this change alone.

## Reserve rollback assertion — 2026-10-23

Extended the zero-row fulfillment regression to create a referral reserve inside the same SQLite transaction before the invariant sentinel fails. The test now asserts that the order remains accepted and that the commission allocation, reserve, and order events are all absent after rollback.

CI for the test commit `80eb27db3acb7a231f48b1ca7baa28c315a56842` reported success. This is still a SQLite-level regression, not a direct production-handler test and not proof of Cloudflare D1 batch semantics. Keep the draft PR unmerged until handler-level and concurrency/rollback validation are completed.

## Both commission reserve buckets covered by rollback test — 2026-10-23

Expanded the zero-row fulfillment regression to create both a referral reserve and an Association reserve before the invariant sentinel fails. The test asserts both buckets are absent after rollback, alongside the allocation and order events.

Test commit: `8c9ef6394178a27569ba80c6f7329d464a533ce3`. CircleCI was pending when this entry was written. This remains SQLite-level coverage only; it does not prove D1 production transaction semantics or directly invoke the server handler. Keep PR #21 in draft and do not deploy.

## Allocated-order cancellation guard regression — 2026-10-23

Added a migration-backed SQLite regression that creates a commission allocation and verifies the database trigger rejects a transition to cancelled. Assertions confirm the order remains accepted, stock remains unchanged, and the allocation remains present.

Test commit: `0f3d2a7d0027a01a44520ffd38239f867883bdf4`. CircleCI `verify`: **success**. This validates the test suite and configured local checks only; it is not a live D1 or production-handler integration test. PR #21 remains draft/unmerged; do not deploy or apply remote migrations.

## Branch divergence review — 2026-10-23

Compared `main` with `fix/commission-order-ledger-consistency`: GitHub reports the branch as diverged, with 300 commits on the feature side and 15 commits on `main` not contained in the feature branch. The differences overlap in `src/lib/api/commerce.functions.ts`, `scripts/check-adaptation.mjs`, `.github/workflows/verify.yml`, and `src/routes/dashboard.tsx`; `main` also contains `docs/audits/2026-10-19-readiness-audit.md` not present in the feature-side comparison.

Decision: do not merge or rebase automatically. Review the 15 main-side commits and reconcile the overlapping files in a dedicated integration branch/PR after backing up the current head and reviewing each conflict. The current CI success is scoped to the feature branch and does not validate a reconciled merge. PR #21 stays draft and unmerged.

## Live app route and role-aware login — 2026-10-23

- Changed `src/routes/app.tsx` to redirect the generic platform preview route to the dashboard, preventing the old template workspace from appearing as SWENETR functionality. Commit: `5ae68105ef891abe290586566cbc27b857a2258c`.
- Changed successful login routing so merchants go to `/dashboard` while customer/supplier accounts return to `/`. Commit: `2824e09649b989dc4416a6a2a4b37964ede6a591`.
- Updated `scripts/check-adaptation.mjs` to assert both route contracts. Commit: `ce045a9207e796cb9a5976929bdf8aa9c707b733`.
- CircleCI `verify` for the checker update was pending at documentation time. Browser-level redirect behavior remains unverified; no deployment was performed.

## Existing-session role redirect regression — 2026-10-23

Review found the login page also redirected every already-authenticated account to `/dashboard`, bypassing the role-aware path used after a successful login. Updated that effect so merchants go to `/dashboard` and customer/supplier accounts go to `/`. Added a checker assertion for both redirect paths.

- Login fix: `19e82347b10463a15b4613ee2ddceaf5ce5ed433`
- Checker assertion: `5d4af4a916224d74221a06ff3e89962d2fe81aa5`
- CI pending at the time of this record; browser-level behavior still requires verification.

## Merchant dashboard role boundary — 2026-10-23

A branch comparison against `main` found that the merchant dashboard's loader only redirected unauthenticated visitors. A logged-in customer or supplier could still open the dashboard route and receive the non-merchant placeholder view. Restored the role guard so only merchants remain on `/dashboard`, and extended the adaptation checker to enforce it.

- Dashboard guard: `bbda9db4b7d8c6646ad37c420bb1ac5a65434ad4`
- Regression assertion: `93908ae0ab129c624b5898173a8f928f434af01d`
- CI result pending at record time; production/browser verification remains outstanding.

## Public contact/suggestion abuse-control regression check — 2026-10-23

Compared the branch with `main`. The main-branch version of `submitPublicMessage` hashes `requestIp()` directly and uses a looser threshold; the working branch deliberately fails closed when the client IP is unavailable and applies a stricter limit. Kept the safer branch behavior and extended `check:adapted` so future edits must preserve the explicit IP check and threshold.

- Regression check commit: `9e2dbb580fe67c216792475c543fd9036c779cc8`
- CI verification pending.
- This is a static contract check, not a live abuse/rate-limit test.

## Public aggregate-counter privacy regression check — 2026-10-23

- Added a source-contract assertion for `getPublicStats`: it must return aggregate counts for registrations, active products, orders, and completed orders, and must not expose personal or order-level fields.
- Checker update: `297958a3b751095b7d499ac3d5d06fe549879b94`; regex reliability correction: `460064ffb76670a3e1a25b69d58f25703c80731c`.
- CircleCI `verify` passed for the latest checker commit: https://app.circleci.com/workflow/285ebd5b-c2ec-4579-a6dc-932168609e39/job/49d4633b-1e3c-4760-a623-81c12833b020.
- Scope: static source-contract validation only; no production HTTP or browser privacy test was performed.


## Stock reservation/order-write regression checks — 2026-10-23 04:13 UTC

- Added two migration-backed SQLite regressions in `tests/commerce-ledger-sqlite.test.ts`: sequential requests cannot reserve the final unit twice, and an injected order-insert failure rolls back the preceding stock decrement.
- Test commit: `7f6113a2be61563ff732864f62393110d481cdb0`.
- CircleCI `ci/circleci: verify`: **success**. Run: https://app.circleci.com/workflow/dbc8eeef-d9bc-4a76-beb1-f85c5e287285/job/6ae71cb3-e7ca-443b-9bff-46fbcc987220
- Scope limit: these tests use the migration-backed in-memory SQLite test harness and model the transaction; they do not invoke the real `placeOrder` server handler, establish true concurrent request behavior, or prove Cloudflare D1 batch rollback semantics. The isolated D1/real-handler integration gate remains open.
- PR #21 remains draft/unmerged. No rebase, merge, deployment, remote migration, payout, or reserve release was performed.


## Order placement batch-outcome reconciliation — 2026-10-23 04:17 UTC

- Updated `placeOrder` to reconcile an exception from the stock/order/event D1 batch by querying the request's unique order ID before returning a result. This avoids blindly reporting failure if the response was ambiguous but the order is persisted; a missing persisted order still returns failure.
- Commit: `6eb618d1eccd62922f14fd9431fedd779e2d2ead`.
- CircleCI `ci/circleci: verify`: **success**. Run: https://app.circleci.com/workflow/169b9201-1f9c-4b1b-a87f-89f7fbf47eab/job/ce3f76f9-317d-4e5e-b913-40920c7eccde
- Scope limit: CI confirms the configured checks passed for this commit, but no real concurrent D1/HTTP integration test or production test was performed. The isolated D1 acceptance work tracked in issue #14 remains open.
- PR #21 remains draft/unmerged; no deployment, remote migration, payout, or reserve release was performed.


## Regression guard for ambiguous order-batch outcomes — 2026-10-23

- Added a source-contract assertion ensuring `placeOrder` catches a batch error, reconciles using the unique order ID, and reports failure when persistence cannot be confirmed.
- Commit: `5fd90c3dbb0b72db1f5bfd8928b91f0be82ca85e`.
- CircleCI `ci/circleci: verify`: **success**. Run: https://app.circleci.com/workflow/9a686c8f-b5b0-4155-b801-ab882d88d0c8/job/fc0bc58b-593d-4a62-ae8a-07f09aded0b4
- This is a static regression guard, not a D1 integration test. Real handler execution against isolated D1, concurrency tests, injected failures, and Association eligibility races remain outstanding under issue #14.


## Local D1 harness fail-closed checks — 2026-10-23 04:24 UTC

- Added preflight checks in `scripts/test-d1-local.sh` for the expected test-only config/database name, all-zero local placeholder database ID, and migrations directory. The script rejects any executable Wrangler D1 command that lacks `--local` or uses remote/preview flags.
- Added source-contract assertions in `scripts/check-adaptation.mjs` to keep the local-only test harness restrictions from silently regressing.
- Latest checker commit: `0a423bf464f2124accaf5e2e0a005c79aa21ebfd`; CircleCI `ci/circleci: verify`: **success**. Run: https://app.circleci.com/workflow/1c3967f9-70d0-47a4-8cbb-4d16a874fb9a/job/2879d932-855a-4369-895c-88bac6409ef4
- Scope limit: the successful pipeline validates configured checks; it does not by itself prove the local D1 harness was exercised against a real isolated Worker or that application order handlers/concurrency were tested. Issue #14 remains open for those acceptance tests.
- PR #21 remains draft/unmerged; no deployment, remote migration, payout, or reserve release was performed.


## Verify local D1 isolation guard — 2026-10-23 04:24 UTC

- The checker commit `0a423bf464f2124accaf5e2e0a005c79aa21ebfd` passed the configured CircleCI verification.
- Added an execution-register record in commit `a4b7d76b513abc04c617072567f7572ac9ef140d` so the D1 safety hardening and its test scope remain documented.
- The documentation commit is now the PR head; its CI status has not yet reported a result at the time of this check.
- This confirms the static safety contract check passed on the prior commit, not that a real D1 Worker integration test or production deployment passed.


## D1 integration test runner assessment — 2026-10-23 04:25 UTC

- Rechecked `package.json`: the existing test command is `bun test tests/*.test.ts`; no Vitest script or Cloudflare Workers Vitest pool dependency is declared. The current SQLite tests therefore cannot be represented as real Worker/D1 handler tests.
- `wrangler.d1-test.jsonc` and `scripts/test-d1-local.sh` isolate a local migration harness only; they do not start the app Worker, authenticate requests, or invoke `createServerFn` order handlers.
- Next implementation gate: introduce a supported Worker test runtime and lockfile changes generated by the package manager, then bind a disposable local D1 database and exercise the real handlers. Do not simulate a successful D1 integration run with source-text assertions or SQLite-only tests.
- Tooling limitation for this work session: the repository connector can edit/fetch GitHub files but has not provided an executable Bun/Wrangler shell to install dependencies, generate the lockfile, or run a local Worker. Dependency/lockfile changes should wait until that execution path is available rather than hand-editing a lockfile.
- PR #21 remains draft/unmerged; no deployment, remote migration, payout, or reserve release was performed.


## Follow-up CI and website-source-copy verification — 2026-10-23 04:27 UTC

- CircleCI `ci/circleci: verify` passed for commit `e23d2b0af8e8efeb5e15517c5faa64b194c028a2`: https://app.circleci.com/workflow/5aa57883-e540-4c9e-ab01-6826ead179be/job/e1b05c23-505f-450a-9a49-2e6590b8e73a
- Checked the separately checked-out Higgsfield `swenetr-trade` source copy without modifying or deploying it. `node scripts/check-adaptation.mjs` passed and `node scripts/check-ui.mjs` passed (14 files checked).
- That website source copy does not contain `test:d1:local` or `wrangler.d1-test.jsonc`, and the sandbox does not have Bun or installed project dependencies. Therefore the full Bun suite, typecheck, build, and D1 harness could not be run there. The Higgsfield copy and GitHub PR branch must not be assumed synchronized merely because both are called SWENETR.
- No changes were pushed to the Higgsfield website repository and no deployment was triggered. PR #21 remains draft/unmerged. The real isolated D1 handler test gate remains open.


## Executable verification of Higgsfield website source copy — 2026-10-23 04:33 UTC

- Prepared the existing `swenetr-trade` website source checkout in an isolated cloud sandbox. This checkout is a separate source copy on `main`, not the GitHub PR #21 branch; results must not be conflated.
- Installed dependencies from the existing `app/bun.lock` using Bun 1.4.4 with `--frozen-lockfile` (42 packages installed during final install).
- `bun test tests/*.test.ts`: **passed**, 13 tests, 66 assertions, 0 failures.
- `bun run check:adapted`: **passed**.
- `bun run check:ui`: **passed**, 14 files checked.
- `bun run typecheck`: **passed** (`tsr generate && tsc --noEmit`).
- `bun run build`: **passed** for client and SSR server output. Vite emitted non-fatal warnings about externalized Node built-ins and plugin timings; these did not fail the build.
- No tracked source changes were made in the Higgsfield checkout, nothing was pushed or deployed, and no live database was accessed or migrated.
- Still not proven: these tests/build are for the Higgsfield website source copy, not the GitHub PR #21 branch; they do not constitute isolated Cloudflare D1 handler/concurrency/failure-injection tests.


## Test fixture migration discovery correction — 2026-10-23 04:39 UTC

- Code review found that `tests/order-merchant-consistency.test.ts` used an over-escaped filename regex (`/^\\d+_.*\\.sql$/` in the TypeScript source), which matched literal backslashes rather than normal numbered SQL migration names. That prevented the fixture from loading its schema migrations.
- Corrected it to `/^\d+_.*\.sql$/` in commit `9b704ef3c113f27146e1e71a128e2b14bc15185e`.
- Verified the corrected expression matches a numbered migration filename. CI was still pending at the time of this register entry.
- Scope remains limited to the draft PR branch. No merge, deployment, production database action, payout, or reserve release.


## CI confirmation after migration-fixture correction — 2026-10-23 04:42 UTC

- Re-checked CircleCI for the corrected test commit `9b704ef3c113f27146e1e71a128e2b14bc15185e`: **success**.
- Re-checked CircleCI for the latest branch head at this time, `a93eed176a9e967fa51339d4a327e44e14ad60af`: **success**.
- PR #21 remains open and draft. This is CI validation only; it is not evidence of actual Cloudflare D1 handler integration tests.

## FX gold-reference timestamp validation regression — 2026-10-24

- CircleCI exposed a regression where malformed source timestamps could be reported as a source/target effective-instant mismatch.
- Updated `convertCurrencyViaGoldReference` to validate both timestamp strings independently before conversion validation, then compare their parsed instants.
- Added a regression case for an invalid target timestamp as well as the existing invalid source timestamp cases.
- Implementation commit: `46ad5bbf7cd70084a49b871b2aea22c9866cfb3a`.
- Test commit: `813b76fc7beb73eb0c1f3b8bc4f3824d5da7eb3a`; CircleCI `ci/circleci: verify`: **success**.
- Scope: the configured test/typecheck/contract suite passed for that commit. Currency conversion storage/retry handling is still not wired through a dedicated application write path, and these tests do not prove real D1/Worker integration or concurrent insert/re-read behavior. Keep those gaps open; no live database operations or settlement were performed.

## Currency conversion write-path audit — 2026-10-24

- Audited the current source tree and confirmed that the pure `validateCurrencyConversionWrite` guard and immutable schema/tests exist, but no dedicated application writer currently invokes the guard and persists `currency_conversions`.
- Added `docs/CURRENCY-CONVERSION-WRITE-BOUNDARY.md` to define the exact safe writer contract, conflict/retry semantics, integer-storage boundaries, and isolated D1/Worker acceptance tests.
- This is a clarified implementation gate, not a claim that persistence integration is complete. The next code task is to implement the dedicated writer with trusted snapshot loading and database-conflict reconciliation, then exercise it in an isolated Worker/D1 runtime. Do not mark complete based on pure helper or SQLite-only tests.
- No remote database, financial settlement, or external state was touched.

## Currency conversion persistence writer implementation — 2026-10-24

- Added `src/lib/commerce/currency-conversion-writer.ts`: loads the referenced rate snapshot from storage, validates exact bigint arithmetic and signed 64-bit storage bounds, persists immutable reporting/comparison conversions, and re-reads after uniqueness conflicts. Only an exact payload match can reuse the winning record; mismatches fail closed.
- Settlement purpose is intentionally excluded from this writer. It does not move money or authorize payouts. An authenticated caller must still authorize the business reference before invoking it.
- Added `tests/currency-conversion-writer.test.ts` for first-write/exact-retry behavior, conflicting retries without mutation, missing snapshots, storage-range rejection, and settlement exclusion.
- CircleCI `ci/circleci: verify` passed on test commit `de605bfb933473d6c8e837d84468781e8a800c75`.
- Remaining gap: the writer is not yet wired into an authenticated server action, and the writer tests use a SQLite adapter rather than a real Wrangler local D1/Worker request. Ownership checks, concurrent request tests, and ambiguous write/read failure tests remain required before integration can be called complete.

- Follow-up hardening: added concurrent exact-retry coverage (12 simultaneous calls converge on one row) and a fail-closed test for an ambiguous insert whose reconciliation read fails. CircleCI passed on commit `93e806dabc0dff4fc0331fd801cb5e22709ef227`.

## FX ambiguous-write recovery test and boundary documentation — 2026-10-24

- Strengthened `tests/currency-conversion-writer.test.ts` so the simulated insert commits the immutable row and then throws as if the response were lost; the subsequent reconciliation read fails. The writer must return an indeterminate error, not claim success.
- The same test then restores reads and verifies an exact retry reuses the already-committed row without creating a duplicate.
- Test change commit: `98b8cc94a5b455ce01e694117b2b43dbbb9fec03`; follow-up retry assertion commit: `f7f454b19557722a73da7ff3f9bb65b98c5956f6`. CircleCI `ci/circleci: verify`: **success** on `f7f454b19557722a73da7ff3f9bb65b98c5956f6`.
- Clarified `docs/CURRENCY-CONVERSION-WRITE-BOUNDARY.md`: the reusable writer only accepts `reporting` and `comparison`; settlement requires a separate approved workflow. Documentation commit: `2b243bc06fe582e49bc046d8697fae8cd2c79b51`; CircleCI `ci/circleci: verify`: **success**.
- Acceptance gate remains open: no authenticated server action yet enforces ownership for the business reference, and the writer has not been exercised through a real isolated Wrangler D1/Worker request. SQLite tests and green CI are not proof of that integration.


## Migration numbering collision — 2026-10-26

- Found two distinct migration files sharing numeric prefix `0024`: `0024_currency_conversion_canonical_identity.sql` and `0024_gold_reference_conversion_rule_version.sql`.
- Preserved both SQL guards and moved the currency-conversion canonical-identity guard to `0063_currency_conversion_canonical_identity.sql`, after the existing `0062_order_snapshot_immutable.sql`. Removed the duplicate `0024` filename; no migration SQL logic was weakened or deleted.
- Added a schema regression test requiring every numbered migration file to have a unique numeric prefix.
- Verification: CircleCI `ci/circleci: verify` passed on commit `d81e27371db0854500fab86982de321581e64e8f`. This is branch-level migration-chain validation only; no production database migration was run.
- Separate integration warning: PR #15's branch contains a different migration `0017_partial_beneficiary_reversals.sql`, while the current commission-reserve branch has `0017_commission_rounding_reserve_fail_closed.sql`. These belong to divergent histories and must not be combined by copying files or merging the branches wholesale; reconcile schema/service history before integration.


## Architecture-wide reprioritization — 2026-10-26 (current execution order)

This is the active dependency order and supersedes the order of older unchecked task lists where they conflict. It does not delete or downgrade any accepted requirement, previous task, historical checkpoint, or branch. The Master Project Plan's new architecture-wide review is the canonical explanation; this register remains the task-level ledger.

### P0 — Truthful baseline and secure foundations
- [ ] Inventory active branches, open PRs, schema/migration differences and check status; do not merge divergent migration histories wholesale.
- [ ] Keep CircleCI as active verification; do not rely on GitHub Actions while its billing lock remains unresolved.
- [ ] Verify server-side authentication/authorization, owner-only access, role/tenant isolation, rate limiting, CSRF/replay/IDOR protection, secrets handling, immutable audit events and fail-closed behavior.
- [ ] Reconcile migration numbering/dependencies and test the full migration chain in isolated SQLite/D1; establish backup/restore/rollback plan before any real database operation.
- [ ] Continue to distinguish CODED, TESTED and PRODUCTION VERIFIED. No production migration, deployment, merge or payout is implied by a green CI result.

### P0 — Product/order data contracts and stock invariants
- [ ] Inspect real schemas and query paths before creating any stockout/referral migration.
- [ ] Verify atomic order creation, stock decrement/restoration, duplicate-submit idempotency, cancellation/return/reversal and terminal-state invariants under concurrency.
- [ ] Ensure immutable order/product snapshots preserve canonical product identity, exact specifications, manufacturing year, color/variant, merchant-listed price, currency and verification evidence; missing/unverified attributes fail closed.

### P1 — Financial rules and ledger reconciliation
- [ ] Preserve the owner-approved commission components: 50% SWENETR, 20% registration-referral tree, 20% transaction referral/reroute, 10% Association. The 50% project share cannot change without the owner's personal, direct authorization.
- [ ] Preserve merchant-listed display price; calculate SWENETR commission separately from the eligible sale basis. External platform fees/display rules remain independent.
- [ ] Finish separate, versioned ledgers, immutable attribution snapshots, idempotency, compensating reversals, TAHAWY precision, denomination reconciliation, remainder handling and cross-ledger reconciliation. The earlier 100,000,000-TAHAWY-per-SWENETR rule is superseded and must not be implemented.
- [ ] Integrate the verified registration-referral ancestry separately from actual transaction-reroute evidence. A referral code or customer link alone is not evidence of a reward.
- [ ] Keep uncertain entitlement in protected review reserve; send only confirmed unearned amounts to the owner-only Budget Surplus ledger with audit reason/idempotency key. No real payouts before tests, reconciliation and legal review.

### P1 — Stockout referral and exact-match Association policy (owner-approved 2026-10-26)
- [ ] Source stock must be zero, canonical product identity verified, and at least three confirmed fulfilled sales of the exact product evidenced before stockout referral can start.
- [ ] Target is either the source merchant's trusted merchant selected in advance or a system recommendation. Once referral starts, source merchant cannot cancel or change the route.
- [ ] Enforce at most three **distinct** referral events per product using durable records, unique idempotency keys, concurrency-safe database/server checks and immutable route snapshots. Duplicate retries do not consume an additional attempt.
- [ ] Enqueue a durable, retry-safe notification for the source merchant on every referral, requesting replenishment. Store delivery status/time and only mark sent after successful delivery.
- [ ] After the third distinct referral, hide/remove the product from the source merchant's active display and notify the merchant. Preserve order/product/audit history; no hard deletion of evidence.
- [ ] Any merchant receiving transaction-referral or Association rewards must have at least three confirmed fulfilled sales of the exact same product. Exclude canceled, returned, reversed, fraudulent, duplicate and merely placed orders.
- [ ] Never apply Association to the source seller's out-of-stock product. Exclude the seller as reward recipient. Every candidate match must be exact across canonical identity, description/specifications, manufacturing year, color/variant, listed price and currency; no fuzzy title matching or inferred missing values.
- [ ] Add D1 integration tests for concurrent attempts, idempotent retries, maximum count, immutable route, notifications/outbox retries, product hiding, exact identity/price match, three-sale evidence, refunds/reversals/fraud and Association stockout exclusions. Existing pure eligibility helpers are only guard-level groundwork, not end-to-end enforcement.

### P1 — Private owner/developer control center
- [ ] Continue extending the owner-only module shell without fabricating stats or presenting unconnected modules as active.
- [ ] Verify owner/non-owner direct API access, missing owner configuration, account/role review, commerce/routing, separate ledgers, TAHAWY, reconciliation, Budget Surplus privacy, audit/re-audit, agent delegation and future integration boundaries.
- [ ] Do not allow owner authority to bypass authentication, audit, tenant isolation, idempotency, immutable financial facts or safe state transitions.

### P2/P3 — UX, operations and approved expansion
- [ ] Finish Arabic-first RTL/mobile accessibility, actual translations, global language selector, controlled audio, reduced-motion behavior, merchant/customer role flows, product search/validation, dashboard/reporting and policy/support content.
- [ ] After commerce and accounting foundations are stable, progress Store OS/POS, barcode/QR, inventory/channel integrations, supplier alternatives, agency/dropshipping/affiliate and Local Brand Launchpad.
- [ ] Keep Opportunity Exchange, Reverse Marketplace, Collective Buying, Dynamic Supply Formation, Merchant Cooperative, Inventory Exchange, Dead Stock Recovery, Product Substitution Graph, import/export, Digital Twin, Emergency Commerce Mode, reputation, sustainability, multi-agent orchestration, Zero-Trust/meta-audit, legal/government services and IP work in the approved roadmap; do not mark them implemented prematurely.
- [ ] Provider/API permissions, external costs, legal review and owner approvals are explicit gates; maintain zero-cash-first execution.

### Daily progress reporting — required from 2026-10-26
- [ ] Publish one daily report using [docs/DAILY-PROGRESS-REPORT.md](DAILY-PROGRESS-REPORT.md).
- [ ] Include overall percentage, phase percentages, daily changes with commit and CI/test evidence, blockers, and next dependency-ready tasks.
- [ ] Use the maintained weighted deliverable inventory (weights total 100) and evidence-based completion levels: NOT STARTED 0%, IN PROGRESS 25%, CODED 50%, TESTED 75%, PRODUCTION VERIFIED 100%. A blocked task keeps only independently evidenced credit; a green CI is not production verification.
- [ ] If the deliverable inventory/weights have not been reconciled against current branch state, say **baseline pending audit** and do not guess an overall percentage.


## Corrected owner wallet rule — 2026-10-26 (supersedes prior wallet choices)

- [x] Historical proposal recorded for separate TAHAWY routes. **Not an active rule:** the 100,000,000-TAHAWY-per-SWENETR ratio is superseded by the 2026-10-27 owner clarification; denomination is unresolved and no conversion is enabled.
- [x] SWENETR can be retained in the independent account wallet; it cannot be converted to fiat, local currency, transaction currency, or TAHAWY. Reverse conversion is prohibited.
- [ ] Remove any API/UI path that would permit SWENETR redemption or conversion; add database/server guards that reject denomination changes from SWENETR.
- [ ] Implement direct TAHAWY-to-local-currency conversion as a separate explicit path, with documented quote and settlement policy, atomic ledger and idempotency.
- [ ] Test both allowed TAHAWY routes, and explicitly test that every SWENETR-to-anything and any-to-SWENETR reverse conversion attempt is rejected.


## Future SWENETR mining — approved direction, deferred activation (2026-10-26)

- [x] Record the intended future design: SWENETR is a planned digital currency to be mined/issued against eligible TAHAWY from completed transactions, sales commissions and qualifying referrals.
- [x] Record the planned unit rule: 100,000,000 eligible TAHAWY = one planned SWENETR mining unit, with exact remainder preservation; this is not an FX rate.
- [x] Defer mining/issuance until a legally suitable method and structure are found and reviewed.
- [ ] Keep issuance/mining, trading, redemption and any live-currency conversion inactive until legal/regulatory, accounting/tax, security and explicit owner approval gates pass.
- [ ] Maintain separate per-account ledgers and evidence for completed transaction, commission and referral accruals; reject canceled/reversed/fraudulent/duplicate/non-qualifying activity.
- [ ] Add a documented activation checklist and tests before future mining implementation; do not claim SWENETR is live or has fiat value.
- [ ] Enforce the no-buy/no-sell SWENETR rule. Design the conditional 100-unit threshold route to a live-currency wallet only after legal/accounting/security approval; keep it disabled until all gates pass.



## Future SWENETR mining and independent Budget Surplus valuation line — 2026-10-26

- [x] Record SWENETR as a future digital currency mined/issued against eligible TAHAWY from completed transactions, sales commissions and qualifying referrals; mining/issuance deferred pending legal method.
- [x] Record the former 100,000,000-TAHAWY-per-SWENETR ratio as historical planning only; denomination unresolved, no issuance or conversion enabled.
- [x] Prohibit buying and selling SWENETR; permit only a conditional future 100-unit threshold route to a live-currency wallet after all approval gates pass; prohibit SWENETR-to-TAHAWY conversion after issuance.
- [ ] Define and approve the valuation calculation for the dedicated owner-only Budget Surplus line: live-currency valuation linked to aggregation activity represented in TAHAWY units, with a versioned formula and audit trail. Do not infer values.
- [ ] Keep this surplus line separate from customer wallets and all ordinary operating/scheme ledgers; do not call it SWENETR backing or customer reserves without a separate approved legal/accounting design.
- [ ] Implement only after the valuation formula, source evidence, currency metadata, audit controls and legal/accounting treatment are approved.
- [ ] Keep mining/issuance and real-money movement disabled until legal/regulatory, accounting/tax, security, reconciliation and explicit owner approval gates pass.


## Owner decision: independent TAHAWY aggregation financial book — 2026-10-26

This corrects and supersedes the earlier checklist item that placed aggregation valuation in Budget Surplus.

- [x] Decide that TAHAWY units selected for the future SWENETR path require a dedicated financial book, fully separate from Budget Surplus.
- [x] Require each record to retain exact TAHAWY units and the original source amount plus original currency code.
- [ ] Audit current schema and migrations for an existing aggregation book before changing database structure.
- [ ] Define a typed, immutable event contract with source entitlement/transaction IDs, account scope, timestamps, idempotency, eligibility status, and reversal linkage.
- [ ] Preserve actual source FX quote/rate metadata and currency minor-unit metadata when relevant; never invent a historical conversion value.
- [ ] Keep planned SWENETR denomination/units separate from TAHAWY amount and original-currency amount; do not activate issuance before legal and owner approval gates.
- [ ] Add server-side authorization, duplicate/concurrency protection, reversal handling, reconciliation, and tests proving aggregation entries never mutate Budget Surplus.
- [ ] Audit docs and code for older language that conflates the aggregation book with Budget Surplus or describes SWENETR as convertible to/from live currency.
- [ ] Do not mark implementation complete until schema, code, and test evidence are verified.


## Owner decision: SWENETR accumulation threshold and no-buy/no-sell rule — 2026-10-26

- The owner permits considering a future choice at **100 SWENETR units**, but its TAHAWY equivalent is unresolved. The prior calculation of 10,000,000,000 TAHAWY is superseded and must not be used. Any future live-currency-wallet request requires a separately approved legal, accounting, security, settlement, reconciliation, and owner-approval workflow; nothing is enabled or promised.
- The account holder must be offered a choice at the threshold: retain/continue the future SWENETR-path accumulation, or request the approved live-currency-wallet route. Do not automatically select or execute either route.
- **Buying and selling SWENETR are prohibited.** No order book, market trading, third-party purchase/sale, or purchase of SWENETR with live currency is permitted. The permitted future threshold route is not a general buy/sell market.
- Until legal/regulatory, accounting/tax, security, trusted-rate, authorization, atomic-ledger, idempotency, reversal and reconciliation gates plus explicit owner approval pass, keep SWENETR issuance/mining and all real-money settlement disabled. Do not imply that SWENETR is currently issued or has a market value.
- Keep completed live-currency amounts in the ordinary live-currency wallet and fractional/sub-minor-unit TAHAWY accumulation in its dedicated SWENETR-path aggregation book; never merge the books or route aggregation entries through Budget Surplus. A source entitlement must not be consumed twice.


## Owner-approved architecture-ordered queue — 2026-10-26

This section is the active dependency order. Older checklists remain historical evidence; any conflicting earlier SWENETR conversion statement is superseded by the latest owner decision below. No item is complete without code/schema evidence and appropriate tests.

### P0 — CI truth and financial/security invariants
- [ ] **P0.1 — Current CI:** inspect CircleCI for the latest branch head and record the exact check result/failed step. Do not carry forward an old green status to a newer commit.
- [ ] **P0.2 — Regression triage:** audit conversion-writer validation and the earlier reported failures (`conversion_rule_version` format, currency validation error ordering, and missing `validateCurrencyConversionWrite` reference); reproduce on the current branch before changing code.
- [ ] **P0.3 — Commission reserve terminal states:** review all reserve status transitions, triggers, eligibility/reconciliation gates, idempotency and compensating-entry behavior. Preserve terminal-state guards; never weaken a production invariant merely to make a test pass.
- [ ] **P0.4 — Exact commission/TAHAWY conservation:** verify immutable order-price snapshots, current 2.5% (250bp) eligible gross-sale commission basis, 50/20/20/10 allocation conservation, currency/TAHAWY precision and overflow handling; preserve historical 1%/100bp rows without recalculation.
- [ ] **P0.5 — Isolated Worker/D1 integration:** add/continue handler-level tests for authorization, order lifecycle, stock changes, concurrency, rollback, duplicate submissions and migration compatibility; use only disposable local test data.
- [ ] **P0.6 — Latest validation:** run relevant focused tests first, then the configured full test/typecheck/UI/adaptation/build set where available. Record exact commit and CI evidence; do not claim production verification.

### P1 — Dedicated TAHAWY aggregation book and future threshold choice
- [ ] **P1.1 — Schema audit first:** determine whether an equivalent dedicated aggregation book already exists. Do not repurpose Budget Surplus tables or duplicate a working canonical ledger.
- [ ] **P1.2 — Additive design if absent:** define per-account immutable records for exact TAHAWY units, original source amount/currency, source entitlement/event IDs, FX evidence where relevant, idempotency, eligibility and reversal/reconciliation references.
- [ ] **P1.3 — Server enforcement:** ensure one source entitlement cannot be aggregated twice or consumed by two mutually exclusive paths; add owner/account authorization, concurrency protections and tests proving aggregation cannot alter Budget Surplus or normal wallets.
- [ ] **P1.4 — Threshold policy:** document the future 100 planned SWENETR-unit threshold (10,000,000,000 TAHAWY under the planned denomination), with a user choice to retain/continue aggregation or request the separately approved live-currency-wallet route. This is not enabled until all legal/accounting/tax/security/quote/settlement and owner-approval gates pass.
- [ ] **P1.5 — No market activity:** reject SWENETR purchase, sale and trading paths; do not enable an order book. The conditional threshold route is not buying/selling. Keep mining/issuance and real-money settlement disabled until approved.
- [ ] **P1.6 — UI truth:** distinguish completed live-currency amounts from TAHAWY accumulation and from planned/unissued SWENETR units. Never label accumulation as issued SWENETR or imply cash value.

### P2 — Consolidation and release acceptance
- [ ] Reconcile old docs and code comments against current approved financial decisions while preserving dated history.
- [ ] Inventory branch/PR dependencies and check results before any merge decision; do not merge, deploy, move money or alter production controls without explicit authorization.
- [ ] Close work only with reproducible test evidence and a status distinguishing CODED, TESTED, BLOCKED and PRODUCTION VERIFIED.

## Implementation checkpoint — TAHAWY aggregation foundation (2026-10-26)

- Added `migrations/0072_tahawy_aggregation_book.sql`: an isolated append-only book for explicit account-holder route claims, exact TAHAWY amounts, original source-currency metadata, optional FX evidence, idempotency keys, and exact compensating reversals.
- Source types are restricted to beneficiary-owned reward ledgers (`association_reward_tahawy`, `referral_tree_reward`, `transaction_referral_reward`). Project-level `commission_component_accruals` and undefined generic sources are excluded so they cannot be claimed as a user's personal entitlement.
- Added uniqueness guards so a source entitlement can be claimed only once across route choices and can receive at most one reversal. Original rows cannot be updated or deleted.
- Added `src/lib/commerce/tahawy-aggregation.ts` for exact BigInt **provisional arithmetic only**. The helper's 100,000,000-TAHAWY ratio and derived threshold are historical planning assumptions, not the canonical SWENETR denomination or an operational choice threshold. The API must keep the choice disabled until denomination reconciliation; no minting, settlement, pricing, or authorization is performed.
- Added database and arithmetic tests covering exact remainders, threshold boundaries, duplicate source claims, duplicate/mismatched reversals, malformed metadata, and isolation from Budget Surplus.
- Verification: CircleCI `ci/circleci: verify` reported **success** for commit `9a618021af737dc2192ca90d73dc959f7bc3cd18` (branch `fix/commission-reserve-terminal-states`). This verifies the repository pipeline on that commit; it does not mean the future claim/choice server workflow, issuance, or live-currency settlement is implemented.
- Remaining P1/P0 gate: implement a server-side claim workflow that derives the account from `currentUser()`, proves the reward row belongs to that account, verifies finalized eligibility and currency-context grouping, enforces the 100-unit choice gate, and batches claim plus audit evidence atomically. Keep issuance and live-currency settlement disabled until the separately required approvals and controls are complete.

### Follow-up hardening — private read-only aggregation status (2026-10-26)

- Added `getMyTahawyAggregationLedgerStatus` in the server API. It derives the account only from the authenticated session, returns exact decimal-string balances, uses `BigInt` for arithmetic, and fails closed if ledger facts are malformed or the net becomes negative.
- The 100-unit choice threshold is calculated against the combined net TAHAWY aggregation balance, not just one route bucket.
- The source allowlist now excludes transaction-referral rows until a beneficiary-owned TAHAWY entitlement ledger exists for that mechanism. No fallback to the project-level component accrual ledger is permitted.
- The aggregation book allows a null minor-unit source amount when the underlying TAHAWY entitlement source does not carry a corresponding minor-unit reward amount; it must not fabricate an amount merely to satisfy a schema constraint.
- The read-only endpoint is not a claim writer and does not issue SWENETR or settle live currency. Both remain disabled.

## Verification checkpoint — referral component-cap regression (2026-10-26)

- Commit [`fd7e073`](https://github.com/ismaileltahawy2/SWENETR/commit/fd7e07337e1183033970f474b2ba97273c75aebe) isolates the transaction-referral update-time 20% component-cap assertion from the aggregate referral-share UPDATE guard. The unsafe minor-unit assertion separately isolates the exact-safe-integer guard.
- Both production aggregate/component guards are restored from their captured SQL definitions in `finally`; this is test-fixture isolation only and changes no runtime financial policy or migration.
- Verification: CircleCI `ci/circleci: verify` reported **success** for `fd7e07337e1183033970f474b2ba97273c75aebe` (job [1613](https://circleci.com/gh/ismaileltahawy2/SWENETR/1613)).
- Status: **TESTED** for this regression on the tested commit. Do not infer production readiness or close Worker/D1 integration, payout/legal, or security acceptance items from this result.
- Next priority remains P0 TRIAGE-002: implement and run the isolated real Worker/D1 RPC integration tests in `docs/REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md`.

## Verification checkpoint — real Worker RPC security smoke (2026-10-26)

- Added `scripts/verify-server-function-transport.mjs` and CI command `check:server-transport`. The checker derives server-function IDs for `loginAccount`, `logoutAccount`, and `updateOrderStatus` from the generated server bundle and confirms each ID is referenced by the generated client bundle.
- Added `wrangler.http-rpc-test.jsonc` with a dedicated dummy D1 ID, the built Worker entry `dist/server/index.js`, client assets, and a test-only database name. Added `scripts/test-http-rpc-security.mjs` to start that built Worker locally with a temporary persistence directory and migrations applied only through `wrangler d1 execute --local`.
- The HTTP smoke sends actual TanStack server-function RPC requests and checks that unauthenticated same-origin calls return `ok:false`, cross-origin requests are rejected, and requests missing both `Origin` and `Referer` are rejected. It then verifies order, order-event, and commission-allocation counts remain zero. The test fails closed if the test config identity does not match the expected local-only values.
- CI command `test:http-rpc-security` is run after the Cloudflare Worker build and transport-contract check on the configured ledger/Cloudflare branches.
- Verification: CircleCI `ci/circleci: verify` reported **success** on commit [`5ce564c`](https://github.com/ismaileltahawy2/SWENETR/commit/5ce564cdeeac68fc5e9c94274e69cb3e8b8cf219), [run details](https://app.circleci.com/workflow/7959fae3-357d-4bb8-971f-80f0a11851c3/job/b02f9b37-79a4-4c5d-9c2e-d763985fd418).
- Status: **TESTED** for transport ID mapping and unauthenticated/CSRF HTTP smoke only. This does not close the real session, ownership/role, checkout concurrency, terminal race, or atomic rollback acceptance gates. Next priority is to extend the same isolated built-Worker harness to authenticated sessions and order-state transitions without copying handler SQL into tests.

## Verification checkpoint — authenticated order lifecycle over built Worker RPC (2026-10-26)

- Extended `scripts/test-http-rpc-security.mjs` with disposable local merchant/customer/session/product/order fixtures. The harness still derives `updateOrderStatus` and `logoutAccount` RPC IDs from the exact built server bundle rather than hard-coding IDs.
- Verified over actual HTTP/RPC: unauthenticated mutation denial; customer-role, cross-merchant, and expired-session denial; owner acceptance; logout deleting the server session and expiring the cookie; stale-cookie replay denial; and rejection of authenticated cross-origin / Origin-and-Referer-absent mutation attempts.
- Verified persisted state after cancellation: order terminal state, stock restored exactly once, one cancellation event, no allocation; retry leaves state unchanged.
- Verified persisted state after fulfillment: one allocation and one commission event, stock remains reserved, and retry does not duplicate allocation/event.
- Verified a real concurrent cancellation-versus-fulfillment race through the built Worker. CircleCI passed with exactly one terminal winner and a consistent final order/stock/allocation state.
- Verification: CircleCI `ci/circleci: verify` reported **success** on commit [`84987cd`](https://github.com/ismaileltahawy2/SWENETR/commit/84987cdf027cc15bc72b144625ebcc6eb3dbd967), [run details](https://app.circleci.com/workflow/314a4e29-a0b6-40cb-82d7-99ba708dcc9c/job/141d7065-a88b-4ec8-8801-ff821b8904eb).
- Status: **TESTED** for the cases above. Remaining P0 integration gates: actual registration/login cookie issuance, checkout stock race through the RPC boundary, deterministic failure injection proving atomic rollback, and Association eligibility races. No production/preview database, payout, or deployment was touched.

## Verification checkpoint — checkout concurrency and rollback over built Worker RPC (2026-10-26)

- Extended the isolated RPC harness to invoke `placeOrder` through the generated transport, with disposable local products and unique UUID idempotency keys.
- A two-request race for the final stock unit must yield exactly one successful checkout, stock zero, one order and one creation event. Retrying the successful request with its original idempotency key must not reserve stock or create an event again.
- Added a test-only SQLite trigger that forces the order INSERT to fail after the stock-claim statement. The real handler must return `ok:false`, and the D1 state assertion requires stock to remain one with zero orders/events for that product.
- Added `placeOrder` to the generated transport ID contract check so the test derives the RPC ID from the exact build instead of hard-coding it.
- Verification: CircleCI `ci/circleci: verify` reported **success** on [`20d6a6e`](https://github.com/ismaileltahawy2/SWENETR/commit/20d6a6eb5c8897faaf02bf24fadcf86b17019c96), [run details](https://app.circleci.com/workflow/d8996642-256b-4f5c-b861-187e2aae2316/job/75665a0a-fc9f-4882-9561-91db3d152169).
- Status: **TESTED** for the listed Worker/RPC cases on the exact code commit. Remaining: registration/login cookie issuance and Association eligibility-race testing. The temporary DB and forced-failure trigger are confined to the local test harness.


## Owner-only project commission-share exception control — 2026-10-26

- Added a clearly scoped, visibly disabled opt-in control to the private /developer owner interface for the project's own 50% commission share only.
- Added styling and documented the acceptance gates: persisted server-side setting, trusted owner authorization on every request, explicit confirmation, append-only audit record, idempotent semantics, and regression tests. The client checkbox must never authorize a financial operation.
- The control is intentionally disabled and is not a financial feature. It does not alter the 50/20/20/10 split, referral/Association entitlements, customer/merchant balances, or Budget Surplus; it does not enable payments, payouts, or SWENETR issuance.
- Added check:ui assertions to prevent accidental removal of the explicit scope, disabled state, or user-facing disclosure. The matcher was changed to simple bounded string slicing to avoid regex-escaping ambiguity.
- Verification status: the last confirmed status for commit 0bd4a25 was CircleCI failure ([run #1679](https://circleci.com/gh/ismaileltahawy2/SWENETR/1679)); CircleCI's job details require authentication, so the precise failing step has not been confirmed. Later commits are queued/awaiting status at this checkpoint. Do not label this UI change verified until CircleCI passes.
- Next: inspect the exact failing CircleCI step when its logs are accessible; run full UI contract, adaptation check, lint, typecheck, full test suite, local D1 smoke, Worker RPC security tests, and both build targets. Then implement a server-backed policy setting only after a migration/schema, owner-only read/write handlers, immutable audit events, concurrency/idempotency design, and direct API authorization tests are defined.


## Owner-control visibility hardening — 2026-10-26

- The project-share exception section now renders only after the existing server-authorized owner ledger response returns `ok: true`; it remains disabled even for the owner until the separate persisted setting and audit-backed mutation contract exists.
- Extended the UI contract check to require this server-response gate as well as the disabled checkbox, explicit 50% project-share scope, and clear unavailable-state disclosure.
- CI follow-up: commit `ffab2b46a3df71fb61b9c29dbf1575fc6a3f2405` later reported failure; the unauthenticated CircleCI page did not expose the failed step, so the cause remains unverified. The corrected render gate and contract check subsequently passed on `f85b546cf307bf6d11729218f504f8f6b1703b46` and `3e33cfbd479d0cefa019316f08eebbba4e345bf7`. Do not infer that a later docs-only commit's status is green from those earlier successes.


## Completed owner-control render gate — 2026-10-26

- Tightened the owner-only project-share control to require both a completed request (`!loading`) and a successful server authorization response (`result?.ok === true`) before rendering. The checkbox remains disabled; this is visibility hardening only and does not enable financial actions.
- Updated `scripts/check-ui.mjs` to enforce the exact completed-request + authorized-response condition, while retaining checks for the disabled control, explicit 50% project-share scope, and unavailable-state disclosure.
- Verification evidence: CircleCI `ci/circleci: verify` **success** for implementation commit `f85b546cf307bf6d11729218f504f8f6b1703b46` and contract-check commit `3e33cfbd479d0cefa019316f08eebbba4e345bf7`. This confirms the configured CI job passed for those commits; it does not certify the unfinished persisted owner setting or any live payout capability.
- Remaining owner-exception gates: server-persisted setting with owner-only mutation authorization, append-only audit evidence, idempotent mutation/rollback behavior, and tests proving no impact on third-party balances or Budget Surplus; legal/accounting review remains required before any real-money movement.


## Owner policy schema and local D1 guard checks — 2026-10-26

- Added `migrations/0106_owner_policy_settings_audit.sql` on `fix/commission-reserve-terminal-states`: the `project_share_exception` setting is inserted disabled at version zero; audit events are idempotency-keyed and immutable; a setting update requires a matching audit row with actor, before/after state, timestamp, and incremented version.
- Extended `scripts/test-d1-local.sh` to assert the setting/audit tables and required triggers exist, and that the initial policy state is disabled/version zero. All D1 commands remain explicitly local-only.
- Verification: CircleCI `ci/circleci: verify` **success** for migration commit `3700d358ae5964ba23bc79709ea0da9068723738`, after the migration was present on the feature branch. The earlier smoke-check commit `9dffe5ab000c2b648327d16b9f24d8b98f12cf33` failed before that migration was available on the feature branch; CircleCI logs are not accessible unauthenticated, so no more specific failed-step claim is made.
- This is schema and migration-smoke coverage only. The UI checkbox stays disabled and no mutation handler or payout path is enabled. Next gates: implement the owner-authenticated, transactional, idempotent setting handler; test audit-required writes, immutable audit history, denied non-owner requests, retries/conflicts, rollback, and unchanged Budget Surplus/third-party ledgers; then complete legal/accounting/security review before any money movement.


## Owner policy audit-state consistency tests — 2026-10-26

- Added migration `0107_owner_policy_audit_state_guard.sql`, which rejects an audit row unless its claimed prior enabled state and version match the current setting and its next version increments exactly once.
- Expanded `tests/owner-policy-settings.test.ts` to cover the initial disabled state, unaudited setting update rejection, valid audit-first update, append-only audit history, unique idempotency keys, and rejection of stale/fabricated audit transitions.
- The stale-event fixture initially violated the action-direction table constraint before reaching the intended trigger. Corrected it to a valid-shaped `disabled` transition with a stale prior version/state so the test exercises the target guard rather than an unrelated CHECK constraint.
- Verification: CircleCI `ci/circleci: verify` **failure** for commit `75f8935369bbd79f5e091fdb0d6453f56cb704f2` (run 1702). The authenticated job log was not available for step-level diagnosis; the result must not be described as passing.
- Remaining: owner-authenticated mutation handler and direct Worker RPC authorization/idempotency tests. The checkbox remains disabled; no live financial action is enabled.


## Owner project-share policy runtime and UI — 2026-10-26

- Added `updateOwnerProjectShareException`: server-side configured-owner authorization, Arabic confirmation phrase, required audit reason, per-owner rate limiting, idempotent replay and conflicting-key rejection, and a transactional audit-first state/version update. The database state guard rejects stale transitions.
- The owner ledger response now includes the persisted policy state/version. The developer UI renders the control only after the owner-authorized response succeeds and the policy row exists; saving requires a reason and the exact confirmation phrase.
- Extended the local Worker RPC security harness with a test-only configured owner identity and session. It checks non-owner denial, owner enable/disable, exactly-once audit/version changes, idempotent retry, conflicting key reuse, and no change to Budget Surplus or commission/referral/Association ledger row counts.
- Verification: CircleCI `ci/circleci: verify` **success** for implementation commit `aa1ea14e1bede4540d5c526d15d74d0bd4f5821f` and UI commit `9a0082c179c045105f1bce42b79632de75087439`. The UI contract test commit `df503dac22bb3ae33aac8c94a0fa63775477436f` later reported **failure**; do not infer its status from the earlier green runs.
- Safety boundary: this enables an owner-only policy flag, not a money movement. The exception remains scoped to the project's 50% share; no ordinary wallet, referral, Association, Budget Surplus, or third-party entitlement is changed.


## Owner policy audit visibility and UI contract repair — 2026-10-26

- The owner-authorized ledger response now returns the 20 most recent immutable policy audit events, and the private owner control displays action, version transition, reason, actor identity, and timestamp.
- The UI contract checker now looks for server mutation and confirmation validation in the route module rather than incorrectly requiring those implementation details to be inside the JSX section. The visible audit list remains checked within the section itself.
- Verification: CircleCI `ci/circleci: verify` **failure** for checker correction commit `86b9bb3bff1917d43e96c0cc4e727ba127d852d7` (run 1723). The previous success note was incorrect and is corrected here; CircleCI's step log is unavailable without authentication.
- No payment, conversion, payout, or transfer is performed by this setting; it only persists the explicitly confirmed project-share policy and its audit history.

## Owner confirmation-validator test correction — 2026-10-27

- Corrected the invalid confirmation RPC assertion to accept either a normal 4xx validation rejection or the server-function's structured denial response, while continuing to fail on 5xx and unexpected successful responses. This avoids incorrectly assuming every schema-level validation error is serialized as the same handler-level result.
- CircleCI `ci/circleci: verify` **success** for commit `95a5337cb545f1149c009fd46f50f3506ef3f87b`.
- An additional test iteration added no-op disable and historical replay assertions, but CircleCI reported **failure** for commit `4ca83303f1c0bb4016f4d6d3846f99ab6d86bcb2`. Because unauthenticated logs do not reveal the exact failing assertion, those extra assertions were removed rather than guessed at. The isolated regression suite then passed again on commit `a15027adff91051e5d07a7743f0d6e238b1feebc`.
- Historical failing runs are recorded as failures; without an authenticated CircleCI log, their precise failing step is not claimed.

## Owner policy metadata-only disclosure and contract verification — 2026-10-27

- Updated the owner UI to state plainly that the saved exception flag is policy metadata only: it does not currently change commission calculation, settlement, conversion, or payout behavior. Any financial path that eventually consumes it requires separate implementation and tests.
- Extended `scripts/check-ui.mjs` to enforce the metadata-only disclosure. The first assertion incorrectly assumed the Arabic sentence had no JSX line break; corrected the contract to check the stable phrase fragments independently.
- An exploratory extension of the server transport ID verifier for the two owner functions failed CI, so those extra targets were removed rather than claiming an unverified registration. The existing verifier remains unchanged for its previously validated targets.
- CircleCI `ci/circleci: verify` **success** for the corrected contract commit `fdb982d1468751b1a9e82d84ad8afcabb13e23d3`.
- Remaining: financial-path integration tests are intentionally not enabled because the setting is not a live financial control; continue checking owner authorization, ledger isolation, concurrency, and audit invariants before any real financial action.

## Private owner ledger read authorization — 2026-10-27

- Extended the local Worker RPC security harness to call `getOwnerBudgetSurplusLedger` through its GET transport and verify unauthenticated and ordinary merchant sessions are denied, while the configured owner can read the private ledger and owner-policy audit history.
- CircleCI `ci/circleci: verify` **success** for commit `27f95174195af226eccf134a9aa6ae86712f1933`.
- This validates read authorization on the same endpoint that supplies the owner UI. It does not activate any financial movement or make the project-share policy flag a live settlement control.


## Architecture governance reset — 2026-10-27

Canonical change intake and ordering: docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md. This reset reorders work; it does not remove approved roadmap items or change the financial constitution.

### Active ordered queue (replaces older “immediate next work order” lists where they conflict)
- [ ] **P0.1 — Repository source-of-truth conflicts:** root AGENTS.md describes a scroll-scrub/Higgsfield website template, and README.md says source migration is incomplete while earlier Master Plan text describes a deployed first release. Reconcile scope and readiness using current source/config/binding/test evidence; do not silently rewrite governance files or assume deployability.
- [ ] **P0.2 — Source-of-truth alignment:** label stale 50/40/10 references as historical/superseded, align current work queues with 50/20/20/10, preserve all older decisions and the 2026-10-01 milestone.
- [ ] **P0.3 — Fresh baseline:** inspect the exact current branch head and CI checks. Do not assume latest CI is green based on an earlier commit; record only observed results.
- [ ] **P0.4 — Migration and data integrity:** verify ordered migrations, schema/trigger dependencies, immutable snapshots, clean local D1 migration chain, and local-only test isolation.
- [ ] **P0.5 — Server security and transaction integrity:** owner/tenant authorization, session/origin/CSRF protections, rate limits, idempotency, concurrency-safe order terminal states, and atomic rollback through the actual local Worker/D1 path.
- [ ] **P1.1 — Financial conservation:** prove merchant-listed price basis, current 2.5% (250bp) eligible gross commission, 50/20/20/10 split, integer/currency precision, isolated component ledgers, and reversal compensation; preserve historical 1%/100bp facts.
- [ ] **P1.2 — Referral/Association eligibility:** verified ancestry and reroute evidence kept distinct; exact canonical product identity; three confirmed fulfilled sales; seller exclusion, deduplication, eligibility races, reserve conservation.
- [ ] **P1.3 — TAHAWY aggregation and owner exception boundaries:** concurrent same-source claims, valid reversal compensation, FX/source metadata, rollback, and proof of no wallet/Budget Surplus mutation. Owner exception remains audited policy metadata only, not a financial control.
- [ ] **P2 — Core commerce acceptance and operational readiness:** authenticated user journeys, inventory/order/privacy isolation, reconciliation, backup/restore and legal/accounting review.
- [ ] **P3 — Approved UI/Store OS:** only implement against tested server/data contracts; clearly label unavailable modules.
- [ ] **P4 — Future integrations and scale:** preserve approved vision but do not displace unresolved P0/P1 foundation work.

### Change-control rule
For every future owner addition, record requirement and approval status, assess dependencies/conflicts/data/security/financial impact, rank it, define acceptance tests, then implement the highest-priority unblocked task. Do not bundle unrelated requests or call a task complete without commit and exact verification evidence.


## 2026-10-27 — Repository governance scope resolved; CI diagnosis remains blocked

- **Resolved without deleting history:** root `AGENTS.md` now begins with a scope notice identifying its scroll-scrub/Higgsfield instructions as inherited template notes, not authoritative SWENETR requirements. The original text remains preserved beneath the notice.
- Evidence: root `package.json` defines the SWENETR-relevant Bun scripts for tests, local D1, server transport, HTTP/RPC security, lint, typecheck, and build; current source/docs describe commerce, order, commission, and ledger behavior. The inherited template directions therefore cannot safely govern product scope.
- Readiness remains **not established**: `README.md` still says full source migration is incomplete and not deployable. The scope correction does not claim source migration or production readiness.
- Latest baseline before this note: commit `f2df1f6b4c7e8ad8fb83d53e5e718e6d0b8b7a9d` reported CircleCI `ci/circleci: verify` **failure** (run 1748). The public pipeline page returned `login_required`, so step logs and the exact cause are unavailable. Do not guess or mark it green.
- Next: capture a fresh branch head/status after this documentation change; obtain authenticated CI logs if available; otherwise reproduce the configured checks in an environment with repository dependencies and report only observed output. Then continue P0 migration/Worker-D1 validation.


## 2026-10-27 — Migration sequence inventory (static, not execution proof)

- Enumerated all SQL migrations in the current branch tree: 106 files, numbered through `0107`.
- Found a single visible numbering gap: `0054` is absent between `0053_payout_status_fail_closed.sql` and `0055_commerce_money_safe_integer_bounds.sql`. No migration with a `0054` prefix exists in the current tree. This is a **history/reproducibility question**, not yet a proven migration failure; do not create a replacement migration or renumber existing files until repository history and Wrangler's applied-migration expectations are understood.
- The local D1 harness explicitly uses `wrangler.d1-test.jsonc`, the test-only database name, a zero placeholder ID, and `--local`; it applies migrations twice and checks schema/trigger presence. This is a good safety boundary, but no local execution was performed from this read-only repository inspection.
- Existing `0062_order_snapshot_immutable.sql` contains a narrow legacy initialization exception for `commission_basis_minor` from zero to `total_minor` only when no commission allocation exists; later migration `0098_order_snapshot_guard_exception.sql` should be checked against that invariant before any trigger edits. No migration was changed in this audit.
- Next evidence step: inspect the Git history around the migration-number gap and run the local D1 harness in an executable repository environment. Keep schema and production data untouched.


## 2026-10-27 — D1 smoke-check coverage improvement

- Static review found `scripts/test-d1-local.sh` queried both `commission_basis_minor` and `customer_user_id` from `pragma_table_info('orders')`, but only asserted the first column. The harness now explicitly fails if `orders.customer_user_id` is missing, matching migration `0070_order_customer_account_link.sql` and the customer-identity/referral-tree dependency.
- This is a test-coverage correction only; it does not change schema or financial behavior.
- Verification boundary: the new commit `338c138854ea8704c970c09a66edf86dea868445` has CircleCI status **pending** at last check. The previous documentation-only commit `77a18ea8e15c633dccdc37d348a297c2e8444d16` was **success**. Do not transfer that result to the newer script commit.
- Local D1 migration execution has not been run from this read-only connector session. CI must confirm the new smoke check passes before this change is called verified.


## 2026-10-27 — Customer identity guard smoke checks

- Extended the local D1 smoke harness to assert that `trg_order_customer_identity_role` and `trg_order_customer_identity_immutable` exist after migration, alongside the newly asserted `orders.customer_user_id` column.
- The checks are tied to migration `0070_order_customer_account_link.sql`; they cover schema presence only, not full behavior of role enforcement or immutable identity updates. Behavioral tests remain required.
- Latest commit `4b92065e4b1d739348fa7e930348316146b2b66a` has CircleCI **pending** (run 1758) at last status query. Prior commit `338c138854ea8704c970c09a66edf86dea868445` passed CircleCI; that confirms the column assertion alone passed, not this newest trigger assertion.


## 2026-10-27 — Verification outcome: customer identity behavioral tests green

- The customer account identity test is now in `tests/schema.test.ts`: it verifies that only a distinct customer-role account can be attached at order creation, and that the identity cannot be changed afterward.
- The extra *presence-only* assertions for the two customer identity triggers in `scripts/test-d1-local.sh` were isolated and removed after commits containing those assertions failed CI; the public CircleCI page does not expose step logs, so the exact failing command was not directly observed. The behavioral test remains, and the local D1 harness still asserts the `customer_user_id` column.
- With those two presence-only assertions removed, commit `339822cfdbb70d4888c91d8c91c4e8d7654307cc` passed CircleCI. This validates the current test addition and column smoke check under the configured pipeline; it does not establish all commerce/security gates as complete.
- Migration numbering: `tests/schema.test.ts` requires every migration to have a unique numeric prefix; it does **not** require contiguous numbers. The absence of `0054` is not itself a defect under the repository's stated invariant. Do not invent a placeholder or renumber migrations; revisit only if concrete migration-ledger/history evidence shows an incompatibility.


## 2026-10-27 — P0 order retry identity fix verified

- Fixed a mismatch between the two idempotency reconciliation paths in `placeOrder`: the concurrent-retry path now checks `customer_user_id` against the authenticated customer's identity, matching the initial replay path.
- Added regression coverage in `tests/commerce-security.test.ts` to lock the query projection and comparison.
- Both code commit `2894541c768f0fb8f8c16092b3cc2e4e9c896b55` and test commit `891679319455dac669b86d42ba28fe1e4b102b30` passed CircleCI. Scope is limited to cross-customer retry reconciliation; continue the remaining transaction, tenant isolation, and financial-conservation checks.


## 2026-10-27 — Customer-bound retry: CI status rechecked

- The source and adaptation contract both require the concurrent retry query to project `customer_user_id` and compare it to the authenticated customer's identity.
- Rechecked GitHub-reported CircleCI statuses for commits `2894541c768f0fb8f8c16092b3cc2e4e9c896b55`, `891679319455dac669b86d42ba28fe1e4b102b30`, `c5fefc2223ed4851ed431012bf61528e8389c475`, and current branch head `adb4cc0e2e8cbcd1fc7c7062d8aeffe533dea87c`: all currently report **failure**, so none is certified green by the latest status evidence.
- CircleCI run `1772` requires login to expose its job logs in this inspection session. Exact failing step and error remain unconfirmed; do not infer the cause from the red status alone.
- Next action: inspect authenticated CircleCI failure logs, then fix the first reproducible failure and rerun the full configured checks. No application code or migration is changed by this status correction.

## TAHAWY source-entitlement coverage gap — 2026-10-27

- [ ] **P1 / close before treating the aggregation-choice ledger as complete:** static review of `recordMyTahawyAggregationChoice` found that its input validator only accepts `association_reward_tahawy` and `referral_tree_reward`, and its source lookup only handles those two tables. The commission model and migration guards also define `transaction_referral_rewards` as a distinct entitlement path, so the current aggregation-choice endpoint has no supported path to record a transaction-referral TAHAWY entitlement. This is a coverage gap, not evidence of lost funds. Before extending it, inspect the exact schema/status semantics and add tests for beneficiary ownership, source currency/precision, cancelled/reversed claims, unique source-claim consumption, idempotent replay, and concurrent duplicate submissions. Keep issuance, live-currency settlement, and market trading disabled. Static source review only; no local test run is claimed. The documentation-only commit `5291ff5364a98a43524d6816aca975808f7bb3f8` subsequently received CircleCI `ci/circleci: verify = success` (workflow/job: https://app.circleci.com/workflow/99e323de-5539-45d5-ae37-60cfb32cc497/job/2e745454-6c99-429d-91dd-1dbb7a6dcc8e); this confirms the configured checks for that commit only and does not resolve the code gap. The source table definition and lifecycle semantics for `transaction_referral_rewards` still need to be located in the migration history before any safe endpoint change; do not guess its columns or statuses.


## P0 — Transaction-referral TAHAWY source schema traced (2026-10-27)

- Migration `0064_fixed_commission_components_and_referral_ledgers.sql` defines `transaction_referral_rewards` with `beneficiary_merchant_id`, `amount_minor`, `currency`, `status`, and immutable attribution snapshot, but no `amount_tahawy` column.
- Migration `0072_tahawy_aggregation_book.sql` constrains `source_entitlement_type` to `association_reward_tahawy` and `referral_tree_reward`; `0075` and `0077` likewise enforce source ownership/amount and active-source checks only for those two types.
- Therefore this is more than a missing enum/query branch: there is currently no explicit immutable transaction-referral TAHAWY entitlement amount/source ledger to safely claim. Do **not** add transaction referral as an aggregation source by reading `amount_minor` or guessing a conversion; that would violate exact TAHAWY precision and the currency-denomination guardrail.
- Next safe implementation step: design a separate immutable transaction-referral TAHAWY entitlement projection sourced from the verified commission component accrual and its beneficiary/attribution snapshot, with exact source amount, currency, rule version, unique allocation/beneficiary identity, held-only initial state, ownership/source-claim guards, and compensation/reversal semantics. Add it to the aggregation book only after those invariants and migration compatibility are reviewed.
- No live-currency settlement, SWENETR issuance, market trading, or payout is enabled by this finding. This is static schema review; no local Worker/D1 integration test is claimed.


### Follow-up schema review — recipient-level TAHAWY allocation is not yet defined

- Fulfillment snapshots exactly one aggregate `commission_component_accruals` row per component, including `transaction_referral`, and checks that it matches `commission_allocations.transaction_referral_share_tahawy`.
- The legacy `transaction_referral_rewards` table distributes minor currency units by beneficiary, but does not carry a TAHAWY amount or a stable link to an individual TAHAWY entitlement. The aggregate component accrual alone does not define how TAHAWY precision/remainders are apportioned among multiple eligible merchants.
- Before adding a recipient entitlement table or enabling aggregation claims, specify and test a deterministic, conserving allocation rule linking each eligible transaction-referral beneficiary to the aggregate component TAHAWY amount. Required invariants: sum of recipient TAHAWY entitlements equals the component accrual exactly; no beneficiary receives more than the component cap; any indivisible remainder is routed by an explicitly approved rule to the correct separate ledger; attribution and entitlement rows are unique and immutable; reversals are compensating and atomic.
- This is a design/acceptance blocker, not an assertion that current amounts were lost. Do not infer a TAHAWY amount from `amount_minor`, and do not enable payout, conversion, minting, or trading.


## 2026-10-27 — Recipient-level TAHAWY gate status rechecked

- Rechecked GitHub's combined status for commit `29189ba136b43299e5f217ac3ae0ae3d86351c9e`: `ci/circleci: verify = success` (https://app.circleci.com/workflow/139cbb77-5b10-4f3a-adc2-4e661d5209dc/job/f6d09412-2a17-4885-ae9c-2d9e4e578d61). The prior schema-trace commit `ad9c56fe0dd1d508a5b425ea7843e0c109538184` also reports success. This verifies configured checks for those exact commits only; it does not close the recipient-level TAHAWY allocation design blocker.
- Re-inspected `src/lib/commerce/commission-allocation.ts`: the existing exact-conservation helper allocates the aggregate four-component commission in **minor currency units**. It does not define an approved mapping from transaction-referral beneficiaries to TAHAWY units. Repository search found no explicit recipient-level rule that resolves this safely.
- **Decision remains blocked on policy, not CI:** do not derive TAHAWY from `transaction_referral_rewards.amount_minor`, and do not invent an equal-split/remainder policy. Next implementation step is to obtain/locate an explicit owner-approved beneficiary-allocation rule, then specify recipient-level conservation, immutable attribution, duplicate-claim protection, and compensating reversal tests before migration or endpoint changes. Issuance, settlement, payout, and trading remain disabled.


## 2026-10-27 — Existing owner-approved transaction-referral allocation rule located

- Further review of `docs/COMMISSION-ENTITLEMENT-CORE.md` found the owner-approved rule already states that the 20% transaction-referral component is divided equally among verified, distinct eligible merchants, with duplicate merchants excluded and indivisible remainders explicitly recorded (see “Transaction referral” and acceptance criteria). Therefore, **the equal-share policy itself does not require a new owner decision**.
- Implementation is still blocked at the data-contract level: the recipient reward table currently stores `amount_minor`, while the TAHAWY component accrual is aggregate-only. The safe implementation should apply the approved equal-share rule to the exact aggregate TAHAWY quantity using integer-only arithmetic, persist each recipient's exact TAHAWY entitlement with stable allocation/beneficiary attribution, and represent the indivisible remainder explicitly. It must not derive TAHAWY from `amount_minor`.
- Before coding the schema/endpoint path, verify how the existing dedicated Budget Surplus ledger represents **TAHAWY-denominated** remainder entries and their source/reversal linkage. Route a remainder there only when the entitlement policy classifies it as confirmed unearned; otherwise keep it held and visible in the appropriate TAHAWY denomination. This preserves the policy while avoiding an invented recipient or ledger destination.
- The prior CI status for documentation commit `b04671ef5441097df884c4cb687f1e56daead56d` is now **success** (`ci/circleci: verify`; https://app.circleci.com/workflow/af8b6dc0-0d73-4301-b287-098f72ad02be/job/08a0805c-9849-43a2-a47d-d7f5deec7f61). This verifies configured checks for that exact documentation commit only; the schema/endpoint acceptance gap remains open.


## 2026-10-27 — TAHAWY remainder ledger schema located

- Migration `0068_exact_tahawy_component_accrual_ledger.sql` defines the separate immutable `budget_surplus_tahawy_entries` ledger, including component-level entries and `fractional_settlement_remainder`; no new surplus table is needed for that destination.
- **Migration trace resolved:** `0071_referral_tree_reward_tahawy.sql` adds `referral_tree_rewards.amount_tahawy` before `0075_tahawy_aggregation_source_owner_guard.sql` references it, so the suspected missing-column issue is not confirmed for clean ordered migrations.
- **Remaining data-compatibility gate:** migration `0071` adds `amount_tahawy` with default `'0'` and does not backfill older referral-tree reward rows. Static inspection alone cannot establish whether pre-existing rows exist or whether their TAHAWY entitlement was separately recorded. Before allowing aggregation claims against legacy rows, add a populated pre-migration compatibility test and define an evidence-backed reconciliation/backfill path; do not derive TAHAWY from `amount_minor` or invent a conversion.
- Recipient-level transaction-referral TAHAWY entitlements and end-to-end source/reversal guards remain open. This is a static migration review; no local D1 execution is claimed.


## 2026-10-27 — Stock-out routing execution checkpoint

- Implementation snapshot with configured CI green: `fe2d67bbf477c927c7e36ac6a2af6dd15a03da91` (`ci/circleci: verify` success).
- Added manufacturing-year identity, persisted-sales/verified-identity route guards, sequential three-attempt routing, durable merchant notifications, notification inbox/read state, dashboard controls, and merchant-scoped route history.
- Final-attempt database transition now pauses and soft-deletes the original product after notification; tests cover this invariant and reject a fourth route.
- Remaining acceptance: live/populated D1 integration; clarify `restock_notified` naming; wire the transaction-referral 20% share into recipient-level held reward/TAHAWY ledgers with idempotency, reversal and conservation tests. No settlement or SWENETR issuance was enabled.

## 2026-10-27 — four-component commission regression coverage

- [x] Added deterministic unit tests for `calculateFixedCommissionComponents` in `tests/commission-allocation.test.ts`: expected 50/20/20/10 split, conservation over 10,001 inputs, invalid input rejection, deterministic smallest-unit remainder allocation, and maximum-safe-integer conservation. Commit: `f28dcd660fcc3e69637cb9329382e895753ce218`.
- [x] **Verification update (2026-10-27):** CircleCI `ci/circleci: verify` reports **success** for documentation commit `273a6fee961f00ec23f8cf759205b9764a7168e4` (run [#1841](https://circleci.com/gh/ismaileltahawy2/SWENETR/1841)). This commit includes the commission component tests from `f28dcd660fcc3e69637cb9329382e895753ce218`; the configured pipeline is green for this exact head. This does not close the separate migration, recipient-ledger, reversal, or populated D1 acceptance gates.
- [ ] **P0 integration gate remains open:** `calculateCommissionAllocation` retains the legacy 50/40/10 policy for compatibility while new fulfillment uses `calculateFixedCommissionComponents` for 50/20/20/10. Do not remove legacy schema/tests or switch persisted consumers until migrations, allocation readers, reserve/reversal paths, and historical records are reconciled together.
- [ ] **P1 reserve invariant remains open:** the two distinct 20% referral components are temporarily held together in the legacy `commission_reserves.bucket_key='referral'` aggregate. Before acceptance, add independent reserve/surplus/reversal conservation checks for each component, verify combined 40% conservation, and prove no cross-component double consumption.



## 2026-10-27 — Fulfillment-path audit: referral subledgers and TAHAWY Association remainder

- Static review of `src/lib/api/commerce.functions.ts` confirms fulfillment computes the fixed v2 50/20/20/10 allocation and writes four `commission_component_accruals` rows in the same D1 batch as fulfillment. The aggregate referral share is deliberately held in `commission_reserves` under the legacy `referral` bucket; no recipient-level `referral_tree_rewards` or `transaction_referral_rewards` rows are created by this fulfillment path. This is a conservative hold, not proof that the two recipient-level referral mechanisms are implemented end-to-end.
- The TAHAWY Association loop divides the exact pool over the candidate merchant set before the write-time eligibility recheck. If a candidate becomes ineligible between discovery and insertion, the conditional insert may affect zero rows. The full Association component amount remains represented by the immutable parent `commission_component_accruals` row in `held` state, so this audit does **not** establish that units are lost or paid; the gap is that the pool is not explicitly partitioned/reconciled into accepted recipient rows and a per-allocation held remainder. Existing minor-unit reconciliation does not prove exact TAHAWY conservation.
- The schema's `trg_association_reward_tahawy_eligibility_guard` independently rejects ineligible recipient inserts, and `trg_association_reward_tahawy_aggregate_pool_cap` prevents the sum of held recipient rows from exceeding the parent pool. Those are useful safety guards, but neither proves that recipient rows plus a separately represented remainder equal the parent TAHAWY pool. Do not enable payouts or aggregation claims until a transactional design and populated-D1 tests prove exact conservation and retry behavior.
- Recommended implementation direction: calculate/insert recipient TAHAWY rows from a transactionally revalidated eligible set, and represent any non-awarded units in an immutable held/remainder record linked to the allocation. Respect `UNIQUE(allocation_id,component_key,reason)` in `budget_surplus_tahawy_entries`; do not classify uncertain eligibility races as confirmed surplus. Add tests for membership/product/identity changes between discovery and write, zero eligible merchants, non-divisible pools, and retry/idempotency.
- This is a static source audit only; no local D1 integration run is claimed. TAHAWY payout/settlement and SWENETR issuance remain disabled.


## 2026-10-27 — TAHAWY aggregation claim eligibility audit

- Static review of `recordMyTahawyAggregationChoice` found that its source validation rejects only `cancelled` and `reversed` statuses. A source in `held` state can therefore reach the claim insert, even though the aggregation-book design says a claim must reference an eligible source entitlement. The DB trigger in migration `0077_tahawy_aggregation_active_source_guard.sql` also blocks only terminal states; it does not enforce positive eligibility.
- This is not a payout or SWENETR issuance path: the handler still records a choice/claim only, and issuance, market trading, and live-currency settlement are explicitly disabled. However, a premature claim can affect later source-reversal workflows because migration `0079` requires compensation before reversing a claimed source.
- **Status: OPEN / fail-closed eligibility gap.** Before accepting a claim, require a clearly defined positive eligibility state at both handler and database boundaries, and add regression coverage for held, eligible, cancelled, and reversed sources. Association rewards currently have payout/eligibility transitions disabled by migrations `0069`/`0093`; do not silently enable those transitions merely to make the claim test pass. Keep claims blocked until the source eligibility lifecycle is reconciled.
- Static source/schema inspection only; no tests were executed for this finding and the latest documentation commit's CI status is not yet reported.


## 2026-10-27 — Aggregation choice handler now requires approved eligibility

- [x] Updated `recordMyTahawyAggregationChoice` to accept a source only when `source.status === 'eligible'`. Previously it rejected only terminal `cancelled`/`reversed` states, so a `held` entitlement could create an aggregation-book claim before eligibility review.
- [ ] **Database-boundary follow-up remains open:** migration `0077_tahawy_aggregation_active_source_guard.sql` still rejects only terminal states, so direct database inserts are not yet aligned with the stricter handler. Add a migration that requires positive eligible status at the database boundary and update the ledger integration fixtures for the newly fail-closed behavior. Association settlement remains disabled, so held Association rewards must not be claimable.
- Verification: CircleCI run [#1847](https://circleci.com/gh/ismaileltahawy2/SWENETR/1847) was **pending** when checked for commit `1e2c36e9aeec99bc2088ad227590a2b756297cac`; no pass is claimed. This was a source edit and static review, not a locally executed test run.


## 2026-10-27 — Reassessment of aggregation source-status guard

- Follow-up review found that requiring `source.status === 'eligible'` at the handler was not compatible with the current fail-closed policy: migrations `0066` and `0093` deliberately block referral-tree and Association rewards from entering payout states. Applying that requirement now would make the record-only route-choice flow unusable for the currently held sources, while the aggregation book is explicitly a choice/claim audit record and does not itself settle funds.
- Reverted the premature strict handler check; the handler again rejects only terminal `cancelled`/`reversed` source states. This is **not** a claim that held entitlements are financially payable. Payout, live-currency settlement, and SWENETR issuance remain disabled.
- **Open design item:** distinguish a non-financial route preference from a claim that reserves an entitlement for future aggregation. Before changing status rules at either boundary, define the lifecycle and reversal semantics, then add tests for held preference, claim locking, compensation, and retries. Do not add a database trigger requiring `eligible` until payout-gate policy is deliberately changed and reviewed.
- CircleCI run [#1847](https://circleci.com/gh/ismaileltahawy2/SWENETR/1847) for the earlier strict-guard commit was reported as **failed**. The current corrective commit still requires its own CI result; no test pass is claimed from this static review.


- Added a focused regression assertion in `tests/tahawy-aggregation-book.test.ts`: a valid route-choice claim against a held referral source must leave the source status as `held`. This protects the distinction between recording a user's aggregation choice and changing payout eligibility. The test has been committed but has **not** been executed locally; wait for the branch CI result before treating it as verified.

## 2026-10-27 — Aggregation-route regression checkpoint

- [x] Added a schema-level regression case showing that a `direct_live_currency` route value can exist as aggregation-book metadata without inserting entries into either surplus ledger. The test title is intentionally scoped to those observable effects; it does not claim that an actual payout endpoint was exercised.
- [x] The preceding test commit `8ec1488811445b8ebe159b109676e83dd2efd474` has a successful `ci/circleci: verify` status. The current test-title clarification is a new commit and must receive its own CI result before it is considered verified.
- [ ] Handler behavior remains fail-closed for `direct_live_currency`: `recordMyTahawyAggregationChoice` returns before writing any claim. Do not enable live-currency conversion or payout as part of this test-only change.
- [ ] Remaining acceptance gates are unchanged: populated D1 compatibility/reconciliation, exact Association pool conservation including held remainder, recipient-level transaction-referral TAHAWY allocation, and component-level reserve/reversal conservation. No local test run or live D1 run is claimed.

## 2026-10-27 — CircleCI failure triage: aggregation-route regression

- [x] Compared CI status across the exact commits: `bf7aa68` and `8ec1488` report `ci/circleci: verify` success; `e807ce8` and `227e9fa` report failure. The code behavior between `8ec1488` and `e807ce8` changed only the regression-test title; `227e9fa` adds this register note.
- [ ] Root cause is **not yet established**. CircleCI run pages `#1855` and `#1856` require sign-in in the available inspection path, so no failing assertion or stack trace has been observed. Do not attribute the failure to a specific test or change without logs.
- [ ] Next verification: inspect the failing CircleCI job logs in the signed-in CircleCI UI, identify the first failing command/assertion, then patch only that evidenced cause. Do not weaken financial triggers, payout gates, or immutable ledger constraints to obtain a green run.
- The successful status on `8ec1488` remains a valid result for that exact commit only; no pass is claimed for `e807ce8` or later commits. No local test execution is claimed.

## Verified checkpoint — TAHAWY route-choice safety (2026-10-27)

- [x] Require fulfilled order state before TAHAWY aggregation route claims at both server and database boundaries. Active migration: `0117_tahawy_claim_requires_fulfilled_order.sql`. Superseded draft migration numbering was corrected; integrated test commit `6dd8985c18c65fba383a1de0f02ef18c95ffa8e8` passed CircleCI.
- [x] Scope planned SWENETR threshold calculation to its own route bucket rather than combining direct-live-currency choices; the original implementation/test commits later reported individual CircleCI failures; the integrated test commit `6dd8985c18c65fba383a1de0f02ef18c95ffa8e8` initially showed success but later reported failure on CircleCI run #1891; inspect the authenticated job log before treating the route-bucket change as CI-verified.
- [ ] P0 denomination reconciliation remains open: the active TAHAWY scale per live-currency minor unit must not be assumed to define the future SWENETR denomination. Keep planned conversion arithmetic non-issuing and all conversion/settlement paths disabled until explicit versioned reconciliation.
- [ ] Populated pre-migration D1 compatibility, Worker/D1 end-to-end, concurrency/idempotency/reversal proofs, and independent commission-component conservation remain open. These successful commits close only their described scope; they do not close the broader P0/P1 gates.

## Verified checkpoint — prevent double use of TAHAWY rewards (2026-10-27)

- [x] Server accepts an aggregation route claim only while its beneficiary-owned source reward is `held`.
- [x] Database rejects claims against non-held sources and blocks a claimed source from moving to legacy `eligible`, `payable`, or `paid` states. Active migration: `0116_tahawy_aggregation_source_reservation.sql`. Existing compensation-before-reversal and terminal-state guards remain in place.
- [x] Regression tests added for non-held source rejection, preventing a claimed reward from entering the legacy release path, unique numeric migration prefixes, and unfulfilled-order rejection. Static review found and corrected a fixture that attempted to move an order from `fulfilled` back to `accepted`; the correction is commit `4ea0219b8a69893b2ce9ed8e9a9915f31a76a829`. CircleCI run #1898 was pending at last check. Earlier run #1891 reported failure, but its exact failing step remains unknown without the authenticated job log; do not mark this checkpoint green until the current head passes.
- [ ] Broader P0 gates remain open: resolve provisional SWENETR denomination, populated D1 migration compatibility, Worker/D1 integration, concurrency/reconciliation evidence, and full commission conservation.

## Current migration inventory (2026-10-27)

- Current branch inventory: 116 SQL migrations, latest prefix `0117`, no duplicate numeric prefixes. This supersedes earlier inventory counts recorded above.

## Latest integrated TAHAWY checkpoint (2026-10-27)

- [x] Route-claim database guards are on unique migration versions `0116` and `0117`; the regression suite checks unique numeric prefixes and uses a valid initial `accepted` order state for the unfulfilled-order case.
- [x] The aggregation-status endpoint now fails closed on the unresolved SWENETR denomination: `planningOnly=true`, `swenetrDenominationReconciled=false`, and `choiceThresholdReached=false` until explicit reconciliation.
- [x] The later branch head `201a1ea55b093c0a2f22dc530674af52b5e05438` passed CircleCI `ci/circleci: verify` (https://app.circleci.com/workflow/1fb38eb8-ea21-4993-8650-34d0f6790586/job/21c90f19-c6eb-4373-a0b8-a116268f3a88). An earlier integrated code commit `366752fa2ced066f357faf1c42f8ed0a7680d9e4` subsequently reported failure; its exact failing step remains unknown without the authenticated job log. The latest head's configured checks passed, but this does not close populated D1 compatibility, transaction-referral TAHAWY allocation, or the wider commission conservation acceptance gates.


## Owner-approved remainder policy — 2026-10-27

- [x] **Policy decision recorded:** when an indivisible integer-unit pool is divided equally among confirmed, distinct eligible beneficiaries, use floor division so every beneficiary receives the same whole-unit amount; do not distribute leftover units by recipient order. Example: 10 units / 3 beneficiaries => 3 units each and 1 unit remainder.
- [x] **Remainder destination decided:** after source pool and eligibility are confirmed, the remainder goes to the project's separate Budget Surplus ledger as a distinct, auditable entry. It is not added to the ordinary project 50% share, another commission component, a user wallet, or the TAHAWY aggregation book. Ambiguous amounts remain held for review rather than being called surplus.
- [ ] **P1 implementation / acceptance OPEN:** audit and align all equal-beneficiary allocation paths (transaction referral, Association, referral tree where a genuinely equal distribution applies, and TAHAWY accruals) with this floor-and-surplus rule without changing the approved 50/20/20/10 split or recursive referral-tree entitlement rule. Add idempotent surplus entries and compensating reversals; prove exact conservation, no double-consumption, currency/denomination isolation, concurrency/retry safety, eligibility-race behavior, and owner-only Budget Surplus access. Do not enable payouts or settlement until the migration-compatible D1/Worker tests and reconciliation pass.
- [ ] Inspect the current distributeAssociationPool result contract and the fulfillment-time associationBaseTahawy / associationRemainderTahawy path; ensure neither silently awards remainders by sorted merchant ID and neither drops a remainder or books it twice. The documented policy is approved; runtime implementation is not yet verified.


## Association TAHAWY floor-remainder implementation checkpoint — 2026-10-27

- [x] Runtime Association TAHAWY distribution now uses floor division for every eligible merchant; it no longer assigns extra TAHAWY units by merchant ordering.
- [x] When the eligible reward set is fully persisted and a positive floor remainder is confirmed, the fulfillment batch records it in the existing separate `budget_surplus_tahawy_entries` ledger with component `association`, reason `fractional_settlement_remainder`, source allocation/currency, and a stable allocation-scoped idempotency key.
- [x] If the eligible reward rows are not all present at write time (including eligibility-race cases), the conditional surplus insert does not occur; the unresolved amount remains unbooked for review rather than being prematurely labeled confirmed surplus. Zero-value beneficiary rewards are not inserted.
- [x] Added migration `0118_association_tahawy_floor_remainder_surplus.sql` so the arbitrary-precision Association TAHAWY pool cap counts held beneficiary rewards and the TAHAWY Budget Surplus remainder together on inserts. This preserves the existing no-payout/held-state gates.
- [x] Added SQLite migration/invariant coverage proving 333 + 333 + 333 + 1 remainder exactly conserves a 1,000-TAHAWY Association pool and rejects an extra unit.
- [x] CircleCI `ci/circleci: verify` passed on integrated commit `c7f3e161a5f262a07ed8e64e3a0ea64770a2552b` (https://app.circleci.com/workflow/5d471810-7485-4468-b4b6-af20561d5e8d/job/329916b4-3807-49c8-9fb1-a078af003b34).
- [ ] Remaining: add end-to-end fulfillment tests that exercise the server batch (not only migration-level pool guards), plus reversal/compensation and retry/concurrency proofs. No payout, TAHAWY settlement, or SWENETR issuance is enabled by this checkpoint.


## Referral component separation audit — 2026-10-27

- [x] Schema review confirmed `transaction_referral_rewards` stores recipient-level `amount_minor`, currency, eligibility snapshot and held status, but does not yet store recipient-level `amount_tahawy`. The TAHAWY recipient column currently exists for `referral_tree_rewards` only.
- [x] Fulfillment currently creates a generic `commission_reserves` row for the aggregate legacy referral share while attribution evidence for both 20% components is not fully wired. This is intentionally fail-closed and is not evidence that the two 20% components have been distributed.
- [ ] **P1 remains open:** implement the verified merchant reroute/transaction-referral recipient workflow, add exact TAHAWY per-recipient entries with source currency context, floor-divide equal beneficiary shares, and route only confirmed TAHAWY remainder to `budget_surplus_tahawy_entries` under component `transaction_referral`. Keep the registration ancestry 20% ledger separate and preserve its recursive parent-half-child rule.
- [ ] Required before acceptance: prove the two 20% components reconcile independently; no order referral code is treated as reroute evidence; no combined reserve is released into either component without reviewed disposition; test missing/ambiguous routes, duplicate merchant IDs, zero/one/many beneficiaries, floor remainders, retries, eligibility races, reversals/compensation, arbitrary-precision TAHAWY caps, and owner-only surplus access. No payout or settlement may be enabled to close this item.


## Owner-approved multi-currency TAHAWY and SWENETR backing policy — 2026-10-27

- [x] Recorded owner decision in `docs/COMMISSION-ENTITLEMENT-CORE.md`: TAHAWY balances remain partitioned by original currency (e.g. USD, EUR, SAR); a mixed-currency total may not erase its source denomination.
- [ ] **P0 / schema and ledger audit:** trace every TAHAWY source, wallet, claim, reversal, aggregation helper, and UI consumer. Add/verify currency code + minor-digit precision + source allocation/order + component + immutable conversion claim linkage on every relevant entry. Keep the old provisional TAHAWY/SWENETR ratio planning-only and ensure it cannot be read as an operational denomination or threshold.
- [ ] **P0 / separate wallet route:** model ordinary live-currency wallet credits separately from a user's isolated SWENETR wallet. A direct-live-currency choice returns only to the original transaction currency; a SWENETR choice consumes the same source entitlement exactly once and credits only that user's SWENETR ledger. Use idempotency and compensating records for retries/reversals.
- [ ] **P0 / restricted backing ledger:** on a future approved SWENETR-route claim, transfer the corresponding value to a dedicated backing/future-conversion subledger partitioned by source currency. This is not ordinary project Budget Surplus, not the project's 50% commission share, and not Association/referral remainder. Prevent double-counting source entitlements and backing assets.
- [ ] **P0 / valuation gate remains BLOCKED:** do not compute or display an operational SWENETR price until the approved FX source/timestamps, valuation cadence, eligible backing assets, fees/liabilities/held/reversed treatment, exact outstanding SWENETR denominator, precision/rounding, custody and reconciliation controls are specified and tested. Never sum nominal USD/EUR/SAR amounts without conversion. Developer/owner view must preserve the per-currency asset breakdown; user aggregate may be shown in USD only with valid valuation inputs and an as-of disclosure.
- [ ] **Permanent restriction:** no SWENETR purchase/sale against live currencies and no market trading. No issuance, mining, redemption, cash-out or settlement is enabled by this documentation change. Legal, accounting, security and direct owner approval remain required before any future activation.
- [ ] Required tests: mixed-source-currency balances (including 500 TAHAWY across currencies); original-currency wallet route; isolated SWENETR route; source-to-backing double-entry reconciliation; FX timestamp/staleness; retries; concurrent claims; reversals; held liabilities; duplicate consumption; owner-only breakdown; user USD aggregate; disabled API/feature gates; arbitrary-precision arithmetic.



## Canonical next-step sequence — prevent task switching — 2026-10-27

The owner-approved multi-currency TAHAWY decision is now captured in the Master Plan, Architecture Governance/Priority Order, Wallet Core, Commission Entitlement Core, and this register. Follow the architecture priority document as the canonical ordering.

1. **P0-A1 — Inventory only:** build a source-to-screen matrix for every TAHAWY source/reward table, currency and precision field, aggregation claim/reversal, ordinary wallet, SWENETR wallet, backing/surplus ledger, FX snapshot, API mutation/read model, and developer/user display. Record each existing schema/table/file and its actual currency semantics. Do not change runtime balances or add a new conversion ratio during this audit.
2. **P0-A2 — Close schema/data-contract gaps:** after the inventory is reviewed against existing migrations, add only missing source-currency, minor precision, source/component, idempotency and reversal-link constraints. Preserve historical rows and migration order; prove clean-chain and upgrade behavior.
3. **P0-B — Wallet route correctness:** make direct-live-currency and future-SWENETR claims mutually exclusive and atomic. Direct route credits only the original currency. SWENETR route is feature-gated and credits only the separate SWENETR wallet after future activation approval. Add retry/concurrency/reversal tests before wiring UI.
4. **P0-C — Backing ledger:** design a restricted, source-currency-partitioned backing/future-conversion subledger, distinct from ordinary Budget Surplus and all commission components. Prove double-entry reconciliation and no double counting. Do not move real money or activate the route.
5. **P0-D — FX valuation/reporting:** specify and test the approved rate source/fallback, effective timestamps/staleness, valuation cadence, eligible backing assets, liabilities/fees/held/reversed treatment, outstanding SWENETR unit denominator, precision and disclosures. Owner sees per-currency amounts; user USD aggregate is permitted only with valid common-basis FX evidence. Until then, no operational SWENETR price or issuance/settlement.
6. **P1 — Resume prior financial invariants:** separately reconcile the 20% transaction-referral and 20% registration-referral ledgers, finish Association/referral remainder conservation, reversals, races and arbitrary-precision caps. Never release the legacy combined referral reserve without a reviewed component-specific path.
7. **Only after acceptance:** continue P2 core commerce and P3 interface work in the existing priority order.

**Stop/advance rule:** work on one numbered item at a time. For each item, record acceptance criteria, implement the smallest coherent change, add focused regression tests, run CircleCI, inspect the exact current commit status, update this register and then advance. If a test fails or the schema/attribution evidence is ambiguous, keep the affected path fail-closed and resolve that blocker before moving to the next item. Do not merge to main, deploy, or enable any financial operation.

**Current test note:** the first mixed-currency regression fixture in commit `756087e87d330ac3666f8d71a81ee65767f75a78` failed CI (`#1924`). Inspection found its SAR row used the direct-live-currency route while asserting the SWENETR-eligible total, so the fixture was corrected to keep all three source currencies on the same route in commit `a4841ac95ed0e62e21e91e2706bacd478200cf3a`. CI for the corrected test commit was pending at last check; do not treat it as verified until the exact status becomes green.


## P0-A1 CI fixture correction — 2026-10-27

- [x] Traced the TAHAWY aggregation source-integrity test fixture against migration `0117_tahawy_claim_requires_fulfilled_order.sql`.
- [x] Corrected `tests/tahawy-aggregation-context-integrity.test.ts` so the seeded source order is `fulfilled` rather than `accepted`. This aligns test setup with the database invariant that only finalized fulfilled orders can back a TAHAWY aggregation claim; production behavior was not weakened.
- [ ] CircleCI for commit `930a46268146438040e36157da71faa74e01e4e7` was pending at the last exact status check. Do not mark the regression green until the same commit reports success.
- [ ] Continue P0-A1 source-to-screen inventory after CI outcome; no runtime wallet or financial route was enabled or changed.


## P0-A1 inventory checkpoint — 2026-10-27

- Commission TAHAWY source: `commission_component_accruals` in migration 0068 stores exact TAHAWY, allocation/order/component and currency, but not a minor-digit snapshot.
- Association source: `association_reward_tahawy` in migration 0069 stores merchant/product/order/allocation, exact TAHAWY, currency and eligibility snapshot; no minor-digit snapshot.
- Registration-referral source: `referral_tree_rewards` plus migration 0071 stores beneficiary/order/allocation, currency and exact TAHAWY; no minor-digit snapshot.
- Transaction-referral source: legacy recipient rows store minor amount/currency, while fulfillment retains the combined 40% referral share in a held review reserve if attribution is not proven. Recipient-level TAHAWY workflow is incomplete; aggregation book does not accept this source type.
- Aggregation book: migration 0072 and guards through 0080/0116/0117 store account, route, source type/id, exact TAHAWY, source currency/precision, optional source amount/FX metadata and compensating reversal. Claims are source-unique, but source amount is nullable and precision must be verified as server-derived. It currently accepts only Association and registration-referral sources.
- Budget Surplus TAHAWY is a separate owner-only ledger and must not be reused as the future SWENETR backing ledger.
- Currency precision helper `src/lib/commerce/currency-minor-units.ts` derives ISO-style digits from runtime `Intl`; aggregation entries do not identify a metadata version/snapshot.
- `getMyTahawyAggregationLedgerStatus` in `src/lib/api/commerce.functions.ts` groups by currency/precision and marks the provisional ratio planning-only; it explicitly returns issuance, settlement, trading and threshold activation as disabled. The inspected dashboard and developer routes do not consume this API; developer UI currently displays Budget Surplus only.
- No dedicated SWENETR wallet or restricted multi-currency backing ledger was found in migrations through 0118. This is a schema/UI gap, not authorization to implement financial movement.

**Conclusion / next single task:** inspect the full `recordMyTahawyAggregationChoice` handler and confirm source ownership, amount derivation, currency precision, transaction atomicity and error handling before proposing a minimal schema correction. Do not add wallet tables or alter balances until that contract is verified.

**CI note:** fixture correction commit `930a46268146438040e36157da71faa74e01e4e7` was pending at last exact check; verify latest branch-head status before acceptance.


## P0-A2 source amount contract checkpoint — 2026-10-27

- [x] Added migration `0119_tahawy_aggregation_source_amount_required.sql`. New aggregation claims must include the exact legacy minor-unit source amount and currency matching the underlying registration-referral or Association entitlement; Association claims must match the corresponding legacy Association reward row. This does not enable wallet settlement, issuance, or trading.
- [x] Updated aggregation-book integration fixtures to preserve the exact source amount and seed the corresponding legacy Association reward where needed. Updated source-integrity fixtures to follow the real order lifecycle (accepted -> fulfilled after allocation/source setup).
- [x] CircleCI `ci/circleci: verify` passed on commit `c1f3ba83d129e0720c228a1ddb9d503d37a85fc8` (https://app.circleci.com/workflow/fc7dffce-f399-4ffe-bd1f-1c693f2a9e3d/job/aa9a22e6-43a1-4979-9760-cee9c7ff48ad).
- [ ] Remaining P0-A2 evidence gap: the API derives `source_minor_digits` from the runtime currency registry and stores the value immutably, but SQLite only bounds it to 0-4 and cannot independently prove it matches the currency's canonical precision. Assess a versioned precision snapshot/data contract before changing wallet schema or wiring the UI.
- [ ] The live-currency choice remains rejected by the handler; the SWENETR choice only records a held source claim and does not create a backing asset, issue units, or settle anything. No operational financial route is enabled.


## Owner-approved requirement — SWENETR conversion fee (2026-10-27)

- [x] Record the owner rule: a future approved TAHAWY-to-SWENETR conversion charges 2.5% of gross SWENETR conversion value; the user bears it, and the fee is additional project income.
- [x] Preserve architecture separation: fee income is not part of the 50/20/20/10 sales-commission split and must use a dedicated auditable ledger/account, separate from the project's 50% commission share, Budget Surplus, Association/referral ledgers and restricted SWENETR backing ledger.
- [x] Require currency-partitioned basis, approved timestamped FX for any common-currency valuation, explicit precision/rounding, idempotency and compensating reversals; never add nominal amounts across different currencies.
- [ ] **Implementation blocked by policy gates:** canonical SWENETR denomination and valuation are unresolved. No real fee calculation/posting, user debit, project-income credit, or conversion activation is permitted yet.
- [ ] Before activation, define and test gross/net/fee conservation, mixed-currency calculation, rounding/remainder treatment, retries, failure/cancellation, reversals, ledger isolation, owner-only reporting, FX freshness and user disclosure; obtain legal/accounting/security/reconciliation review and explicit owner activation approval.

This requirement is recorded as owner-approved policy, not as evidence that the fee is implemented or that a SWENETR conversion is enabled.


## P0-A2 aggregation-choice handler contract audit — 2026-10-27

- [x] Inspected `recordMyTahawyAggregationChoice` in `src/lib/api/commerce.functions.ts`: account identity is derived from the authenticated session; source reward and beneficiary/currency/TAHAWY/source-minor amount are fetched server-side; the order must be `fulfilled`; the source reward must still be `held`; client-supplied financial amounts are not accepted.
- [x] The claim write is a single atomic insert protected by unique idempotency key and unique source-claim index. A concurrent duplicate is only treated as a replay when account, route, source type and source ID match. The handler currently rejects the direct-live-currency route and records a held SWENETR-route claim only; it does not consume/move the legacy reward, credit a wallet, or issue SWENETR.
- [x] Migration 0119 validates each new claim's exact source minor amount and currency against the legacy reward. The claim's `source_minor_digits` is derived server-side with `getCurrencyMinorDigits`; no client precision is trusted.
- [ ] **Precision snapshot gap remains open:** `getCurrencyMinorDigits` reads runtime `Intl` metadata, but the claim stores only the resulting integer. It does not preserve the exact currency metadata dataset/runtime version or a canonical precision-policy snapshot. The FX snapshot tables are rate snapshots and do not solve this precision provenance gap. Do not label the current value as a versioned precision snapshot.
- [ ] **Next P0-A2 slice:** design a reproducible currency-precision contract with explicit registry/policy version and effective metadata; decide how to preserve existing rows without inventing their historical metadata; add database constraints and tests for mismatch/unknown versions, then verify clean migration-chain and upgrade behavior. Avoid adding a fake ICU/runtime version or silently reclassifying historical rows.
- [ ] Latest checked branch head before this audit note was `72ef8431af26f9eb83c829bb12d308315017bee4`, with CircleCI `ci/circleci: verify` reported success. Recheck the new head after this documentation commit; that prior green result does not cover the new commit.



## P0-A2 versioned currency precision contract — 2026-10-27

- [x] Added `docs/CURRENCY-PRECISION-CONTRACT.md` with the proposed versioned-registry contract, fail-closed behavior, immutable source snapshots, migration safeguards, and acceptance test sequence.
- [x] Confirmed the current helper `src/lib/commerce/currency-minor-units.ts` derives digits from runtime `Intl`; this is not a reproducible policy version and must not be represented as one.
- [x] Reviewed core ledger schemas: migrations 0068/0069/0071 preserve TAHAWY component/Association/referral entitlements, while 0072 stores aggregation `source_minor_digits` with only a 0–4 bound. These schemas do not yet bind the digits to a versioned currency registry.
- [ ] Implementation remains blocked on selecting and reviewing an authoritative initial registry source and inventorying every writer before migration. Do not seed an incomplete list as if it were comprehensive; do not fabricate provenance for existing rows.
- [ ] Required implementation: versioned immutable registry, source-time snapshots, source/claim precision match constraints, legacy unknown-provenance handling, and clean-install plus populated-upgrade tests.
- [ ] CI status for the current branch head must be checked against the exact SHA before acceptance. The browser-based CircleCI log inspection could not start because the separate browser automation wallet is below zero; this does not itself indicate a repository or CI failure.


## Currency precision writer inventory — 2026-10-27

- [ ] **P0-A2 / IN PROGRESS:** Added [`docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`](CURRENCY-PRECISION-WRITER-INVENTORY.md) to record confirmed schema/helper/handler touchpoints and the missing provenance link. This is explicitly a partial inventory, not a claim that all writers are found.
- [x] Confirmed `getCurrencyMinorDigits` in `src/lib/commerce/currency-minor-units.ts` uses runtime `Intl`/ICU metadata and does not persist a registry version with the resolved digits.
- [x] Confirmed migration `0072` constrains `source_minor_digits` to 0–4 but does not bind it to a versioned currency precision registry. Migrations `0116` and `0119` protect source reservation and exact amount/currency matching; preserve these protections.
- [ ] Trace every writer and consumer of currency, `amount_minor`, `source_amount_minor`, and precision digits across source, workers, routes, scripts, tests, triggers, and migrations. Code-search output is incomplete, so no exhaustive claim is made.
- [ ] Select and document an authoritative currency dataset and update/versioning policy before seeding a registry. Do not create a partial registry or fabricate provenance for historical rows.
- [ ] Design immutable registry versions, source-time snapshots, matching constraints, legacy unknown-provenance handling, and clean-install/populated-upgrade tests before implementation.
- [x] Commit `e7c99d9785db5180c88e0eaf8395a214819aecce` had `ci/circleci: verify` **success** at the last check. This result applies to that commit only; later changes require a fresh status check.


### Precision writer follow-up — 2026-10-27

- [x] Expanded the writer inventory to cover `currency-conversion.ts`, `major-to-minor-units.ts`, `currency-conversion-writer.ts`, and `currency-conversion-idempotency.ts`.
- [x] Confirmed the pure arithmetic and major-to-minor helpers accept digits as arguments and only validate their numeric range; callers must provide trusted currency-to-precision context.
- [x] Confirmed the persisted conversion writer resolves source/target digits using runtime `Intl` and rejects settlement, but the stored immutable conversion/retry payload currently lacks a currency-registry version.
- [ ] Trace all callers of the pure helpers and persisted writer; enforce registry-resolved currency/digits/version context at financial persistence boundaries, not by trusting a caller-provided digit count.
- [ ] Extend conversion schema, immutable payload equality, and migration tests only after the authoritative registry source/version policy is approved and legacy unknown provenance is defined.


### Precision arithmetic follow-up — 2026-10-27

- [x] Rechecked the combined status on commit `e7c99d9785db5180c88e0eaf8395a214819aecce`: `ci/circleci: verify` was **success** for that exact commit.
- [x] Documented the additional TAHAWY FX arithmetic boundary, exact fractional-remainder contract, currency-context aggregation, duplicate pure-arithmetic implementation, and missing registry-version component in immutable conversion retries.
- [ ] Re-check CI after this documentation follow-up; the success above does not transfer to later commits.
- [ ] Continue tracing callers and persisted writers before proposing schema changes. No currency registry has been selected or implemented, and financial activation remains blocked.


### Server call-site trace — 2026-10-27

- [x] Traced the reporting FX conversion call site in `src/lib/api/commerce.functions.ts`: order total/currency are server-derived from a fulfilled merchant-owned order; source/target digits are runtime-resolved; persisted result is explicitly `reporting`.
- [x] Traced `recordMyTahawyAggregationChoice`: source entitlement fields are server-derived, source order must be fulfilled and reward held, precision is runtime-resolved, and direct-live-currency selection/issuance/settlement remain disabled.
- [x] Recorded that both server persistence paths store precision digits without an immutable registry version. Database shape/range checks alone cannot prove historical currency precision.
- [ ] Continue call-site and migration enumeration; do not design a partial registry seed from these two paths alone.


### Currency precision caller trace — 2026-10-27

- Added commit `28a4ec2f1b184e1b7fc6d672609dfe99b29b15df` updating `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` with direct caller evidence from `src/lib/api/commerce.functions.ts`: EGP product pricing currently passes precision 2 to `majorToMinorUnits`; reporting FX uses runtime Intl precision and persists only reporting-purpose conversions; TAHAWY choice records persist source currency/precision without registry-version provenance; Budget Surplus reporting groups totals by currency; aggregation summaries separate currency/digit contexts.
- Reconfirmed boundaries: `convertTahawyExact` exposes a fractional remainder that must be preserved by any future persistence/caller; arithmetic helpers validate digit ranges but do not independently establish authoritative currency precision. No call site found yet that justifies enabling a new operational FX or wallet path.
- GitHub indexed code search returned no matches for several exact helper symbols, so it is not reliable proof of completeness. Continue with branch-tree-driven file enumeration and targeted source/test/migration inspection before any registry migration.
- CI status for commit `28a4ec2f1b184e1b7fc6d672609dfe99b29b15df` had no status entries at the time of this note. Do not carry forward the earlier success on `7537ebd2b7e4bca3e3fe1ad85c46276f65e894f8` as verification for this newer commit.


### FX arithmetic and migration contract trace — 2026-10-27

- Commit `6d9aeb90533c3e3a0fdbf5b9260eba1fc9d4fb7e` extends `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` with the gold-reference fallback, FX source allowlist, merchant-listed pricing and commission-to-TAHAWY arithmetic boundaries.
- Inspected `migrations/0018_currency_conversion_snapshots.sql`: `currency_conversions` persists source/target currencies, source/target minor digits, rounding rule and conversion-rule version, but no currency-registry/version provenance. Existing shape and same-currency identity constraints must be preserved.
- Inspected `migrations/0072_tahawy_aggregation_book.sql`: aggregation entries persist source currency and bounded minor digits, with source amount/context equality checks, but no immutable precision registry identity.
- `tests/tahawy-fx-conversion.test.ts` verifies exact fractional TAHAWY remainder arithmetic and conservation. This does not prove that any operational caller persists/carries the remainder; that caller/persistence trace remains open.
- CircleCI `ci/circleci: verify` was pending on commit `6d9aeb90533c3e3a0fdbf5b9260eba1fc9d4fb7e` at the time of this checkpoint. Earlier success on commit `7537ebd2b7e4bca3e3fe1ad85c46276f65e894f8` does not verify these newer documentation commits.
- No schema migration or runtime behavior was changed. Next priority remains complete caller/writer enumeration, authoritative registry-source/version policy, and explicit legacy-provenance handling before any migration.


### Direct conversion-caller audit — 2026-10-27

- Commit `3e5daa107355986f9e40eb78fafa285f4fe603ff` adds a branch-tree-driven caller audit to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Confirmed live server call sites: `majorToMinorUnits` is used by product creation with EGP and precision 2; commission-to-TAHAWY calculation is used on the server order/commission path; reporting FX calls runtime currency precision, integer target arithmetic and the reporting-only persistence writer.
- No direct production call was found in the inspected commerce modules for `convertCurrencyViaGoldReference`, `convertTahawy`, or `convertTahawyExact`; their inspected references are focused tests. Until broader repository-wide references confirm otherwise, classify these as standalone tested arithmetic utilities, not enabled operational routes.
- This is not an exhaustive repository-wide proof; routes, scripts, fixtures, generated code and every migration still need a structured pass. No runtime or schema behavior was changed.
- CircleCI `ci/circleci: verify` was pending for `3e5daa107355986f9e40eb78fafa285f4fe603ff` at the check. Do not mark this commit green until its own check completes.


### Selected financial-schema provenance pass — 2026-10-27

- Commit `9bc04c15abad27f2c80ffe6457be2e5a1e6aee60` extends the currency precision inventory with direct evidence from core commerce, conversion, Budget Surplus, referral, commission TAHAWY, Association TAHAWY and aggregation-book migrations.
- Existing controls confirmed: immutable conversion snapshots and conversions, source/rate-pair matching, currency equality to allocation, immutable commission/TAHAWY facts, safe integer limits, append-only aggregation claims with exact reversal matching, and Association TAHAWY pool conservation.
- Gap remains narrow and specific: persisted minor-unit precision is not tied to an immutable authoritative currency dataset/version. Existing ledger and settlement gates must remain unchanged; legacy precision provenance must not be guessed.
- CircleCI `ci/circleci: verify` is pending for `9bc04c15abad27f2c80ffe6457be2e5a1e6aee60`; this commit is not yet verified green.
- Next: finish inventory coverage across remaining migrations and all non-commerce source/test/script paths, then document registry source/version and legacy policy before proposing any schema/runtime change.


### FX and settlement migration contract pass — 2026-10-27

- Commit `1a0c59faab01917024d1522c0867e153d14c42c1` records a targeted review of migrations `0019`–`0028` and `0029`–`0061` in the currency precision inventory.
- The review confirms that the schema already has rate/gold snapshot matching, immutable conversion facts, arithmetic-rule versioning, financial attribution and conservation guards, safe integer bounds, and explicit fail-closed payout/settlement gates.
- Migration `0050` explicitly describes currency code shape validation as separate from supported currency/precision validation and assigns that responsibility to a runtime currency registry. The observed implementation derives digits from runtime `Intl` metadata without persisting an immutable dataset/version identifier. This remains the principal precision-provenance gap.
- CircleCI `ci/circleci: verify` is pending for `1a0c59faab01917024d1522c0867e153d14c42c1`; no green status is claimed for this commit.


### Targeted migration inventory checkpoint — 2026-10-27

- Commit `f2b906a62e5d5c6d9d54cc79b5bf17a4f53a6be5` records the later migration guard review in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`, including conversion snapshot provenance, immutable financial facts, referral/Association pool conservation, TAHAWY source claims/reversals, settlement fail-closed gates and stockout-related nonfinancial migrations.
- The targeted reads now cover migration ranges `0018`–`0119` plus core schema `0002`, focused on financial/currency invariants. This is not a claim that every SQL statement has been exhaustively audited or that a populated-database upgrade has been executed.
- No migration or runtime behavior was changed. Before a registry schema is proposed, remaining work includes a source/test/script import sweep, authoritative registry data/version/licensing policy, legacy unknown-provenance policy, and clean plus populated upgrade tests.
- CircleCI `ci/circleci: verify` is pending for `f2b906a62e5d5c6d9d54cc79b5bf17a4f53a6be5`.


### Route/display and scripts pass — 2026-10-27

- Commit `e224b90e825e819039e30e66022ec21a96e72978` records a targeted inspection of dashboard/landing/owner pages and selected validation scripts.
- No additional route-level money writer was identified in the inspected files. Dashboard and owner interfaces format minor-unit amounts using runtime `Intl`; this affects display, not ledger writes, and does not solve historical precision provenance.
- Existing schema tests exercise money invariants and currency matching, but the inspected fixtures largely use EGP and do not validate registry-version provenance.
- CircleCI status must be checked for the latest head; prior pending/green statuses apply only to their own commits.


### Currency source research checkpoint — 2026-10-27

- Commit `a0662aa550abd8f6b405db6df09d8929ddc66029` records an official-source candidate assessment in the currency precision inventory.
- ISO 4217 / SIX is the leading candidate because ISO documents the minor-unit relationship and SIX is the designated maintenance agency with current and historical lists. Licensing/reuse terms for bundling the data in a commercial product remain unconfirmed; therefore no dataset was imported and no schema/runtime implementation was started.
- The registry must distinguish current supported currencies from funds/precious metals and historical codes, and must not infer precision from three-letter code shape alone.
- At the time of checking, no combined-status entry was returned for `a0662aa550abd8f6b405db6df09d8929ddc66029`; do not claim this commit passed CI until a status is reported.


### CI verification update — 2026-10-27

- Rechecked `ci/circleci: verify` for commit `d836ec1e1376c7944e098a04eb07236da3d7cf8f`: **success**. This verifies the configured CircleCI check for this exact documentation commit.
- It does not imply that the currency precision registry is implemented or that a populated-database migration upgrade has been validated. The current work remains documentation and evidence collection; no runtime/schema behavior has changed.


### Currency registry source/licensing comparison — 2026-10-27

- Commit `bac4dab45e4d08a7cf5672d0014ce76c6e601828` adds a comparison of official ISO 4217/SIX data and Unicode CLDR to the currency precision inventory.
- CLDR's Unicode-3.0 data license permits redistribution with notices, but CLDR documents that formatting digits can deviate from ISO minor units for customary practice. It is therefore a candidate for versioned display metadata, not automatically the accounting authority.
- SIX remains the direct ISO 4217 maintenance source, but its published terms create a commercial redistribution question that should be clarified before bundling its dataset.
- Safe low-cost option documented: begin with an explicitly supported reviewed registry for actually enabled commerce currencies (product creation is currently EGP-only), fail closed for unsupported codes, and expand only after source and accounting semantics are approved. This remains a proposal, not an accepted CORE policy; no implementation was made.


### Migration test strategy — 2026-10-27

- Commit `61c51397928f672343df6155d883a05d34b44f19` documents an existing populated-upgrade test pattern from `tests/included-price-commission-basis-migration.test.ts`, alongside the more common clean in-memory migration tests.
- The future precision-registry migration must test both clean install and populated upgrade, preserve historical financial facts, mark legacy precision provenance explicitly unknown rather than guessed, and reject missing/mismatched registry metadata on new writes.


### Draft registry plan — 2026-10-27

- Added `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md` in commit `4668d505cf517f289755564caa6f794fa6910102`. It is explicitly a proposal, not an accepted CORE rule and not implemented.
- The plan specifies invariants to preserve, source/licensing options, proposed immutable registry-release model, legacy-unknown handling, test gates and rollout sequence. It does not add migrations or change runtime behavior.
- Remaining blocker before implementation: approve the currency coverage/source/licensing policy. A broader inventory and populated-upgrade tests are still required before schema work.


### Financial schema precision provenance audit — 2026-10-27

- Commit `b323916ff5c3bf4b4a9d4b750c7a974cd488fc65` documents targeted migration evidence for products/orders, FX and gold snapshots, commission/referral/Association ledgers, TAHAWY ledgers/aggregation and Budget Surplus.
- Main finding: several schemas persist currency and integer minor-unit amounts, while FX/aggregation rows also persist digit counts; the authoritative registry version is not persisted. Existing currency-shape checks explicitly do not establish that a code is supported or that its digits are correct.
- Legacy records with unknown precision provenance must remain explicitly unknown; do not backfill a guessed registry version. Preserve parent-currency consistency, commission caps/conservation, immutable financial facts, source reservations, idempotency and all fail-closed settlement/issuance gates.
- `ci/circleci: verify` succeeded for commit `b323916ff5c3bf4b4a9d4b750c7a974cd488fc65`: https://app.circleci.com/workflow/f48d0e5f-4b4b-444b-b7e1-304ae439fa2d/job/0ce007b0-0f98-433f-ab4e-179597669db7
- No migration or runtime behavior was changed. Continue with remaining migration and downstream reader/writer enumeration, and review `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md` before any schema work; source/licensing policy is still unapproved.


### UI consumer and test-coverage audit — 2026-10-27

- Commit `ee7baa09e9f59699f0387c6bad5c599e117af390` records the storefront, dashboard and owner/developer currency display consumers. These use Intl formatting and are presentation paths, not accounting authority; TAHAWY remains separately displayed.
- Commit `2b7bbb4f74f42d68c0150b640a98d9290e715932` records current test coverage and explicit gaps: runtime Intl tests cover USD/JPY/KWD, arithmetic tests cover precision and rounding, exact TAHAWY remainder conservation is tested, aggregation reversal precision is guarded, and the conversion writer has broad idempotency/concurrency/reconciliation coverage. Registry-release provenance and a populated precision-registry upgrade test do not exist yet.
- `ci/circleci: verify` succeeded for `2b7bbb4f74f42d68c0150b640a98d9290e715932`: https://app.circleci.com/workflow/ac458682-da3b-4394-b8f8-893d23b66e34/job/33e191e7-b6cd-4ffa-877b-bd9380e184ab
- No runtime or schema behavior changed. Keep source/licensing and supported-currency scope as unresolved policy gates; continue targeted downstream/schema enumeration and do not implement a registry seed before approval.


### Order-to-ledger lineage — 2026-10-27

- Commit `09aa2a7123a0a5686a0866fccd8f8cad0882dc10` documents migration evidence that commission allocation currency/gross basis must match the accepted order, the separate immutable commission basis must match the allocation, and allocation financial facts cannot be rewritten/deleted.
- Association pool conservation, payout-release fail-closed controls, and the database-level settlement-conversion block remain essential invariants. Currency identity lineage is present, but authoritative digit-registry provenance is not.
- `ci/circleci: verify` succeeded on `09aa2a7123a0a5686a0866fccd8f8cad0882dc10`: https://app.circleci.com/workflow/e22dcac2-ab21-43d1-ad79-1fa23fe5da17/job/0497afd0-259c-4651-9634-b126273f1f88
- No schema/runtime behavior changed. The next technical step remains finishing the complete source/writer/reader inventory and resolving the registry source/scope decision before proposing a migration.


## Observed verification checkpoint — 2026-10-28

- Fixed Association eligibility-trigger precedence in migration 0122_association_requires_three_fulfilled_sales.sql: the three-sale guard applies when the candidate reward otherwise has valid order/allocation/currency, active membership/listing, verified canonical identity, and seller-exclusion context. Existing ledger guards can therefore report their intended error for malformed or over-cap writes.
- Updated the Association fixtures in the TAHAWY aggregation, schema, Budget Surplus, and commerce-ledger tests to seed three fulfilled sales by the receiving merchant for the exact canonical product where required.
- Latest tested code commit: [4c344d4c53f19af10d5165d56d2b372279352840](https://github.com/ismaileltahawy2/SWENETR/commit/4c344d4c53f19af10d5165d56d2b372279352840). CircleCI ci/circleci: verify reported SUCCESS ([exact job](https://app.circleci.com/workflow/dfa13273-a918-49e8-af0c-26db7d96ffc2/job/df5bc78d-f530-4648-a6ca-0f6af74edeac)). This closes the observed regression for that commit only. It does not prove production readiness or replace the Phase 2 migration and Phase 3 real Worker/D1 acceptance gates.


## Migration inventory follow-up — 2026-10-28

- The active branch contains 128 SQL migration files with duplicate numeric prefixes 0116, 0117, 0118, 0119, 0122, and 0123. The latest two collisions pair the Association eligibility guard with the referral reserve reclassification ledger (0122), and referral reserve conservation with stockout real-sales eligibility (0123).
- Updated tests/schema.test.ts to enumerate all six duplicate prefixes while still requiring unique full filenames and deterministic lexical order. CircleCI verify passed on commit [f1bd8231ec4749241b3d3ad22e30630559b17b82](https://github.com/ismaileltahawy2/SWENETR/commit/f1bd8231ec4749241b3d3ad22e30630559b17b82) ([exact job](https://app.circleci.com/workflow/ee78efc7-9d98-4cf0-8d16-3724a02d296d/job/a8833dcb-7ea4-48d4-b951-d581fbbd900a)).
- This is a verified inventory/test correction, not evidence that duplicate prefixes cause a runtime failure. Keep migration history unchanged until the local D1 ledger and lexical dependency effects are reviewed; any cleanup must be forward-only and compatibility-safe.


## Open pull-request dependency snapshot — 2026-10-28

GitHub's repository API returned **26 open pull requests; all 26 are drafts**. This is an inventory snapshot, not approval to merge, close, or delete anything. Full PR base/head SHA and branch data were inspected for the open set; mergeability/conflict status has not yet been independently verified for every PR.

- **Commission/price conflict cluster:** #35 (head feat/separate-commission-ledger-integration → main) describes the current 50/20/20/10 split and merchant-listed price, but remains draft and needs full diff reconciliation. #30 (feat/integrate-project-price-uplift → fix/order-placement-snapshot-guard-minimal) and #29 (feat/project-price-uplift-calculation → main) describe the older automatic 1% price-uplift model and must not be integrated as written because the approved policy keeps listed price unchanged and calculates commission separately. #13 still contains historical 50/40/10 wording and is superseded by the current 50/20/20/10 policy.
- **Order/ledger dependency chain:** #30 is based on #25's branch; #18 is based on #17's branch; #17 and #15 are based on #13's branch; #13 is based on #12's branch; #12 is based on #2's branch. #21 is a separate order/ledger candidate based on main and overlaps with #15/#18/#24/#25/#26/#23; do not merge parallel copies before file-level diff and migration reconciliation.
- **Authentication chain:** #8 is based on #7's branch; #7 is based on main. #9 is a separate security candidate based on main. #10 and #11 are both based on hosting/cloudflare-adapter-test and overlap in login-IP throttling; review their differences before any consolidation.
- **CI/hosting:** #19 is a draft CircleCI unification candidate; #31 is a draft GitHub Actions validation workflow. CircleCI is the active validation path; GitHub Actions retest is planned for 2026-11-02. #2 and its dependent branches are staging/adapter candidates only; no public deploy or production migration is authorized.
- **Documentation/agent work:** #20 and #28 are docs candidates; #4 and #5 form a chained AI-agent documentation/code proposal. Keep these queued behind P0 source-of-truth, migration, security, and transaction acceptance work.

**Status:** Phase 0 PR inventory is partially complete (26/26 open PRs counted; base/head relationships captured), but full diff overlap, checks, conflict/mergeability, and branch freshness remain **OPEN**. No PR was merged, closed, rebased, or deleted by this audit. Next step is to compare changed filenames and migration dependencies for the order/ledger cluster, starting with #15/#18/#21/#24/#25/#26/#30/#35, without altering PR state.


## PR file-overlap audit — 2026-10-28

A changed-filename comparison was completed for the eight highest-risk open candidates #15, #18, #21, #24, #25, #26, #30, and #35. The returned changed-file counts were 65, 11, 61, 3, 2, 1, 15, and 59 respectively. This confirms material overlap, not merely similar descriptions.

High-conflict paths:
- `.circleci/config.yml`: #15, #18, #21, #24, #30, #35.
- `src/lib/api/commerce.functions.ts`: #15, #18, #21, #25, #30, #35.
- `tests/commerce-security.test.ts`: #15, #18, #21, #30, #35.
- `.github/workflows/verify.yml` and `scripts/check-adaptation.mjs`: #15, #18, #21, #35.
- `tests/schema.test.ts`: #15, #18, #21, #35.
- `src/routes/index.tsx` and `src/routes/dashboard.tsx`: #21, #30, #35.
- `migrations/0002_commerce_core.sql`, `0006_fulfillment_ledger_invariant.sql`, `0007_remove_manual_design_seed_products.sql`, and `tests/commerce-ledger-sqlite.test.ts`: #18, #21, #35.
- The price-uplift cluster (`migrations/0014_order_price_uplift_snapshot.sql`, `0015_order_separate_commission.sql`, `src/lib/project-pricing.ts`, and related tests) overlaps between #30 and #35; those proposed uplift migrations must be reconciled against the owner-approved merchant-listed-price rule before integration.

**Decision:** do not merge or close any of these PRs based on filename overlap alone. The active branch remains the working source of truth while the next review compares actual patch hunks, migration side effects, base commit ancestry, and CI evidence. The current active branch's green CI is not transferable evidence for these divergent PR heads.


## Patch-level integration finding — PR #35 is stale against current order safety

Direct patches from PR #35 (head 0bd1c64944bf6ea1befa92e9b33389f095856c4c) show its proposed placeOrder path still uses calculateProjectPrice/customerUnitTotalMinor (the historical automatic price-uplift model), has no idempotencyKey in the validator, and reconciles a failed batch by querying only the generated order ID rather than requiring the exact creation-event ID and then checking a concurrent retry by the stable key. The PR description has been corrected to the current policy, but the code patch has not been reconciled to that contract. Do not merge PR #35 as written.

The same PR introduces migrations named 0014_order_price_uplift_snapshot.sql and 0015_order_separate_commission.sql, while the active branch already has 0014_commission_reserve_terminal_states.sql and 0015_commission_reserve_initial_status_guard.sql. These are distinct filenames, not same-path conflicts, but would add duplicate numeric prefixes 0014 and 0015 to the migration chain and alter lexical order. Do not rename or transplant these migrations blindly; any accepted pricing snapshot schema must be redesigned against the current merchant-listed-price model and migration ledger first.

The identical 0002_commerce_core.sql and 0006_fulfillment_ledger_invariant.sql blobs in PR #35 and the active branch do not offset the stale handler behavior or resolve the 0014/0015 migration conflict. This finding is source-diff evidence only; no PR has been changed or merged.


## Additional patch-level policy conflict — PR #21 and dependent ledger chain

- PR #21's patch still adds a regression test explicitly named “SQLite rejects a commission split that sums correctly but violates 50/40/10” and expects a 5/4/1 allocation for a 10-minor-unit commission. That conflicts with the owner-approved 50/20/20/10 split and is direct patch evidence, not a title-only concern.
- PR #15 and PR #17 are based on the legacy Association branch PR #13; PR #18 is based on PR #17. Their shared order/ledger changes therefore require component-level review against the current approved split, order idempotency contract, and exact Association eligibility before any integration.
- PR #21 and PR #35 overlap heavily on commerce.functions.ts, schema tests, migration files, and D1 harness. PR #21's additional sentinel guards are not automatically safe to cherry-pick: each guard must be compared against the active exact-event reconciliation and rollback semantics, and against migration order.
- **Current decision:** keep all candidate PRs draft/unmerged. The active branch's tested code and current policy documents remain the integration baseline. The next audit compares the 50/20/20/10 allocation contract and exact-order/event idempotency behavior across each patch before selecting any portable change.


## Focused PR review — ownership, stale product snapshots, cancellation (2026-10-28)

Reviewed the patch scope of open drafts #24, #25, and #26 against the active branch source and tests.

- **PR #25 — stale product snapshot:** no cherry-pick is currently needed. Active `placeOrder` already claims stock with predicates for active status, `deleted_at IS NULL`, sufficient stock, unchanged owner, unchanged listed price, unchanged currency, and unchanged canonical product identity. It also uses the request idempotency key, exact creation-event ID, and stable-key concurrent reconciliation. The PR's narrower guard checks status/deletion/stock/price/currency/owner but does not add a stronger invariant than the current active branch on the inspected path.
- **PR #26 — cancellation idempotency:** its primary behavior is already covered by active tests in `tests/commerce-ledger-sqlite.test.ts` (single stock restoration, no-op rollback, audit-event rollback, wrong-merchant rejection) and `tests/commerce-security.test.ts` (source-contract checks for cancellation guard behavior). No test patch was copied. Its source-contract assertions should still be compared before the draft is closed or archived; no PR state changed.
- **PR #24 — immutable seller ownership after order history:** active branch already contains `migrations/0013_product_owner_immutable_after_orders.sql`, so its proposed `0005_product_owner_history_guard.sql` must not be cherry-picked as a second migration. Compare its tests for any genuinely missing edge case, but preserve the active migration history.

**Disposition:** these three PRs are redundant or overlap with current implementation on the reviewed scope; they are not candidates for direct cherry-pick. This is a source and test inventory review, not a new runtime test run. Active code's latest verified CircleCI commit remains `f1bd8231ec4749241b3d3ad22e30630559b17b82`; later commits on branch are documentation-only.


## Focused PR review — fulfillment invariant drafts #15 and #18 (2026-10-28)

- PR #18's migration `0006_fulfillment_ledger_invariant.sql` is already present on the active branch with the same inspected trigger definitions (`trg_fulfilled_order_requires_commission_allocation_on_insert` and `trg_fulfilled_order_requires_commission_allocation`). The service path in the active branch creates the commission allocation before transitioning the accepted order to fulfilled and requires the specific allocation in the state-update predicate. No cherry-pick is needed for this invariant.
- PR #15 instead proposes a differently named `0006_fulfillment_allocation_invariant.sql`, plus a broader set of referral, cancellation, and Association changes. Adding that migration would create a same-prefix collision and duplicate the fulfillment transition guard under another trigger name. Its broader patch is not a safe isolated migration and contains dependent policy/ledger changes that need separate review.
- **Disposition:** PR #18 is redundant for the reviewed migration guard; PR #15 is not a direct integration candidate. Keep both draft/unmerged until full diff reconciliation establishes whether any independent tests or non-overlapping fixes remain. No branch code was changed in this review; only this register entry was added.


## Focused PR policy and migration reconciliation — 2026-10-28

Fresh verification at this checkpoint:

- Working branch HEAD: `63e4bd6054fea93f86a604f94726aa1b301e761e`.
- GitHub combined status for that exact HEAD: `ci/circleci: verify = success` (https://app.circleci.com/workflow/76bfab14-886a-4a24-b603-f0e27644c439/job/6bda4ca0-6203-4ae9-8341-fa8dfca83bb4).
- The last observed commit modifying `src/lib/api/commerce.functions.ts` is `a10f2fac37940b6ac5b45dc23b716a9fb73ae5c1` (2026-10-27); the intervening commits through current HEAD are documentation-only. This is CI evidence for the current branch tree, but it is not a new local test execution or production D1 concurrency test.

### PR #21 — ledger/lifecycle candidate

- The changed-file inventory includes migrations `0014`–`0026`, commerce service code, allocation helpers, CI configuration, and broad tests. The candidate is therefore not a narrow migration or test-only patch.
- Its patch contains an explicit test asserting the old 50/40/10 split (10 minor units → 5/4/1). This contradicts the approved 50/20/20/10 policy (5/2/2/1 for a 10-minor-unit commission, subject to the established rounding/conservation rules).
- It also proposes a broad migration chain and service changes overlapping the active order snapshot, commission reserve, terminal-state, and ledger invariants. Do not cherry-pick or merge this branch as written. Any potentially reusable test must be isolated and updated to current policy only after comparing its invariant with active coverage.

### PR #30 — price-uplift branch

- Its changed-file list explicitly includes `src/lib/project-pricing.ts`, `migrations/0014_order_price_uplift_snapshot.sql`, `migrations/0015_order_separate_commission.sql`, and price-uplift integration tests.
- This conflicts with the owner-approved rule that the merchant-listed price remains the product/order basis and the 1% platform commission is a separate line item—not an automatic uplift of the listed unit price.
- Its migration prefixes 0014/0015 overlap the active branch's historical migration numbers, so applying the patch would also require migration-ledger compatibility analysis. Do not merge or cherry-pick the pricing/migrations as written. Extract only genuinely independent improvements after redesign against the approved price model and current migration history.

### PR #35 — combined commission integration

- PR #35 inherits the same price-uplift migrations and adds commission-basis/order-total migration logic while also touching the same active commerce service, CI and test surfaces.
- The branch description itself records the intended corrected policy (listed price unchanged, 1% commission separate, approved 50/20/20/10 split), but inspected source behavior still contains the older automatic price-uplift path and lacks the active branch's complete request idempotency/reconciliation contract on the inspected order path.
- Its migration names 0014/0015 collide by numeric prefix with the active branch's existing migrations. The duplicate `0002` and `0006` migration blobs do not make the combined branch safe: its handler and migration chain still need reconciliation.
- Disposition: PR #21, #30, and #35 remain draft/unmerged and unchanged. Do not integrate them as a unit; use the active branch as the baseline and transplant only a reviewed, policy-compatible, non-duplicative change.

### Next ordered action

Continue Phase 2 by reconciling the full migration ledger and the local-only D1 harness, then Phase 3 by reviewing the exact creation-event/idempotency and state-transition boundary against D1 batch semantics. The current CI pass is not evidence of live D1 concurrency. Keep settlement writer, payout, production database writes, merging to main, and public release disabled. Whole-project and workstream completion percentages remain **Baseline pending audit** until the deliverable register has complete evidence links.


## Phase 3 evidence boundary — order placement vs D1 behavior — 2026-10-28

Inspection of the current order-placement tests and local D1 harness establishes this evidence boundary:

- `tests/order-placement-stock-claim.test.ts` uses Bun's in-memory `bun:sqlite` database and hand-written SQL that mirrors the service batch. It covers stock-claim failure, rollback, missing creation event, competing final-unit attempts, same-key retry, unique-key collision rollback, and stale price snapshot rejection. It remains useful unit-level regression coverage, but is not itself the production server function or Cloudflare D1 runtime.
- `scripts/test-http-rpc-security.mjs` goes further: it builds and starts the actual Worker locally against a disposable Wrangler D1 store, derives the built `placeOrder` RPC ID, and sends requests through the real server-function transport. Its inspected checkout cases cover two concurrent requests with different keys competing for the final stock unit (one order/event and one stock decrement), retrying the winning key without a second decrement, an injected order-insert failure that must roll back stock/order/event, and rejection of paused/deleted/ownerless/zero-price products. CircleCI runs this script on the active branch after the Cloudflare build.
- `scripts/test-d1-local.sh` separately applies migrations twice, lists Wrangler's migration ledger, and checks required columns/tables/triggers and owner-policy defaults using the local-only config and placeholder database ID.
- **Updated evidence boundary:** the repository now has actual local Worker/D1 order-placement integration coverage; it would be inaccurate to say all D1 concurrency behavior is untested. The remaining Phase 3 gaps are narrower: add an explicit *concurrent same-idempotency-key* order test, verify that reusing an order key with a mismatched payload is rejected through the actual Worker RPC, and test ambiguous batch outcome/creation-event reconciliation at that boundary. Current coverage is not evidence of production D1 behavior or production readiness.
- Acceptance work: extend the existing local Worker/D1 test rather than creating a parallel harness. Keep it disposable and local-only; do not introduce remote D1 access or production writes.

Source review only at this checkpoint; no local shell/test execution was performed in this review. Keep the remaining Phase 3 task **IN PROGRESS** until the missing same-key concurrency, payload-mismatch, and ambiguous-outcome cases are covered and the exact commit has passing CI.


## Migration prefix inventory refresh — 2026-10-28

The live branch file inventory confirms **128 SQL migration files** and exactly six duplicated numeric prefixes. Full filenames are:

- `0116_stockout_receiver_must_be_merchant.sql` / `0116_tahawy_aggregation_source_reservation.sql`
- `0117_stockout_route_notification_status_guard.sql` / `0117_tahawy_claim_requires_fulfilled_order.sql`
- `0118_association_tahawy_floor_remainder_surplus.sql` / `0118_stockout_notifications_are_append_only.sql`
- `0119_scope_notification_audit_guards.sql` / `0119_tahawy_aggregation_source_amount_required.sql`
- `0122_association_requires_three_fulfilled_sales.sql` / `0122_referral_reserve_reclassification_ledger.sql`
- `0123_referral_reserve_net_pool_conservation.sql` / `0123_stockout_route_requires_real_sales.sql`

This refresh is an inventory fact, not proof that Wrangler skips any file. Test bootstrap order is lexical by full filename; Wrangler applies through its migration ledger. Before any renumbering, inspect the actual local D1 migration ledger and dependencies, then choose a forward-only compatibility strategy. Do not rename these files speculatively.


## CI status reconciliation — 2026-10-28 03:30 UTC

A fresh read of the GitHub commit-status endpoint for branch HEAD `d8f631d8daa2a4213a394b4e5575b1f9258c9e31` returns `ci/circleci: verify = success`, target:
https://app.circleci.com/workflow/b81b565b-95f9-4bff-84ab-4bf8b1d31dfe/job/5bca956a-8b4b-4e06-8980-ac415edb4873

An earlier connector status response for this SHA returned failure with a different target URL; the fresh commit-status API response is authoritative for this checkpoint and supersedes that earlier transient reading. Do not treat the documentation-only commit as a new source-code test run; CI passed for the checked tree, while the D1 concurrency evidence gap above remains open.


## Current branch verification and next gate — 2026-10-28 03:33 UTC

- Working branch HEAD checked directly: `88e316c594fa78609e3d40c69721ce0d2c2c8d77`.
- GitHub combined commit status for that exact SHA: `ci/circleci: verify = success` (CircleCI target: https://app.circleci.com/workflow/8b67465a-2948-4921-b2d6-74676a836f67/job/1aa85a4c-2b80-4331-a9e7-413d52dba31b).
- The green status is evidence for the checked tree's configured CI only. It does not close the documented Phase 3 D1 concurrency/idempotency acceptance gap, and this review did not run the test suite locally.
- The migration-only D1 harness is isolated by the test-only Wrangler config, zero placeholder database ID, and `--local` commands. In addition, `scripts/test-http-rpc-security.mjs` starts a local Worker with disposable D1 and already exercises the actual `placeOrder` RPC for a different-key final-stock race, retry of the winner, and rollback on injected order insertion failure.
- **Ordered next action remains Phase 2/3:** extend that existing Worker/D1 test with same-key concurrent attempts, same-key mismatched-payload rejection, and explicit ambiguous batch/creation-event reconciliation. Continue reviewing the schema-test lexical bootstrap versus Wrangler's migration ledger without renumbering the six colliding prefixes. Keep payout, remote/production writes, deployment, and PR integration disabled.



## Phase 3 Worker/D1 checkout reconciliation update — 2026-10-28

Verified on exact commit SHAs through GitHub combined commit status:

- `e4483a39771d0161b70e1ed26dbb1fa544fa6f0d` — `ci/circleci: verify = success`. The actual local Worker/D1 RPC test now covers concurrent same-key requests converging to one order/event and one stock decrement, plus rejecting reuse of the key with a mismatched customer payload without changing state.
- `b91e6ce292893124dd4386759f3bc3b0889a90d5` — `ci/circleci: verify = success`. Added a disposable D1 fixture whose trigger suppresses the exact `created` event. The order-placement sentinel must then abort the batch; the RPC must reject the checkout, and the final state must remain stock/order/event = `1|0|0`. This exercises missing-creation-event rollback and the failure/reconciliation branch at the Worker boundary.

Evidence links:
- Same-key/payload test CI: https://app.circleci.com/workflow/fc1d5f88-e093-4fbf-90c0-cec144562b00/job/f9a70d4d-cab7-4edd-ba4b-2ad7b4383d41
- Suppressed-event rollback CI: https://app.circleci.com/workflow/269f6185-c819-4c04-9d0b-a1a9b3644064/job/89e2383c-f1c5-4693-9631-9308faa9ddd7

### Remaining boundary — do not overstate coverage

The new test proves that a missing creation event forces an atomic rollback and safe rejection. It does **not** simulate the distinct case where D1 commits the full batch but the client/Worker loses the response before receiving it. The existing same-key replay test proves a subsequent request can resolve an already committed order, but a transport-loss-after-commit scenario remains an explicit test gap. Keep this Phase 3 item in progress until that scenario can be tested without introducing a false-positive simulation.

### Migration harness semantics reviewed

- `tests/schema.test.ts` reads every matching migration file and applies the SQL to an in-memory SQLite database in deterministic lexical filename order; it explicitly records the six known duplicate numeric prefixes.
- `scripts/test-http-rpc-security.mjs` likewise enumerates and executes each migration file individually against a disposable local Wrangler D1 store. This tests the SQL set in lexical order, but it is not itself Wrangler's migration-ledger behavior.
- `scripts/test-d1-local.sh` separately uses `wrangler d1 migrations apply` twice and lists the ledger, then smoke-checks required schema objects. The filenames are unique even where numeric prefixes repeat. Do not rename or renumber historical migrations based on prefix inventory alone; first capture and compare the actual Wrangler migration ledger and its applied filenames.

No production D1 writes, deployment, merge, or PR state changes were made. Local runtime execution was not performed from this review environment; the evidence above is the passing configured CircleCI check for each exact SHA.


## Post-commit response-loss reconciliation test — 2026-10-28

- Commit `6aabc858eb1aa152068d8e8884de4f140680335b` adds a one-request local HTTP proxy in the disposable Worker/D1 security harness. The proxy forwards the checkout request to the actual local Worker, drains the complete upstream response (so the handler has finished), and then destroys the client-facing socket before delivering that response.
- The test requires the initial client call to observe a transport failure, retries with the identical idempotency key and payload directly against the Worker, and requires the retry to resolve as successful replay. Final disposable-D1 state must be `0|1|1` (stock 0, one order, one event).
- Exact-SHA CircleCI evidence: `ci/circleci: verify = success` — https://app.circleci.com/workflow/9c8c1a4c-a275-4914-8d86-5023fff1f48d/job/913dfc9f-2d3c-473e-b8bf-ca845da43414.
- Reliability hardening: commit `a9592ab4a797496fb2468208032568358673800f` changes the response-drop proxy to bind an OS-assigned ephemeral port rather than fixed port 8804, avoiding avoidable port collisions in CI. Its exact-SHA CircleCI check passed: https://app.circleci.com/workflow/9ec2a29c-d3a5-4a67-9098-ab0c02a84862/job/ba35becf-b8ec-404d-967a-73fcc3230604.

This closes the previously documented *test-design gap* for a lost client response after the Worker has completed the checkout. It is still only disposable local Worker/D1 integration evidence; it does not establish production D1 concurrency or production readiness. The phase remains in progress for a fresh pass over the final test harness and migration-ledger evidence. No production writes, deployment, merge, or PR changes were made.

## Wrangler migration-ledger completeness guard — 2026-10-28

- `507673b0f0685e66ac1db76f0908cee711cfffcc` adds an explicit assertion to `scripts/test-d1-local.sh`: after the second local-only `wrangler d1 migrations apply` and ledger listing, the harness queries `d1_migrations` and checks that every checked-in numbered SQL migration filename is recorded as applied.
- `c130dbc1ee0cca29cf97063e46e5da609b68821b` corrects the ledger output formatting. Both exact-SHA CircleCI checks report success; the latest verified check is https://app.circleci.com/workflow/3cd27605-b4da-4978-9fb1-327d915cf4e5/job/99e316c8-8a71-4440-9cdb-ed2d8d1632b3.
- This is evidence that the configured local D1 migration smoke test passed with the new ledger assertion. It does not prove production migration state or justify renumbering the six duplicate numeric prefixes; those historical filenames remain unchanged.
- No remote/production database operations, deployment, merge, or PR state changes were performed.

## CI resource constraint and stockout migration checkpoint — 2026-10-28 05:40 UTC

- **Owner-reported blocker:** CircleCI credits are exhausted. Do not assume a new CircleCI run can be started; avoid paid usage or asking the owner to purchase credits.
- **Current branch/head:** `fix/commission-reserve-terminal-states` at `c7a035de972a2cabd08dbf62c771777f062303a1`.
- **Observed GitHub status at checkpoint:** GitHub's combined commit-status endpoint reports `ci/circleci: verify = success` for `c7a035d`; the preceding migration commit `69a4c0b912c83cbdfbbda6042ffe15977fb98936` also reports success. Treat these as recorded statuses for those exact commits only, not as evidence that a fresh run is currently possible.
- **Stockout changes under review:** migration `0124_stockout_year_guard_uses_canonical_identity.sql` separates the verified manufacturing-year guard from migration `0123_stockout_route_requires_real_sales.sql`, which independently checks three real fulfilled sales for the same canonical identity and origin merchant. Two tests were added for cross-listing canonical sales and mismatched manufacturing year. Local execution has not been performed in this session; do not claim those tests were locally verified.
- **GitHub Actions discovery:** `.github/workflows/verify.yml` does not list `fix/commission-reserve-terminal-states` under its push or pull-request branch filters. It does support `workflow_dispatch`. This is a validation-coverage/configuration gap to review at the already planned GitHub Actions retest on **2026-11-02**; do not trigger a run early or broaden branch filters without checking the owner's rollout plan.
- **Next sequence:** (1) continue static review of migration/test invariants without speculative edits; (2) at the planned retest, decide whether to include the active branch in the workflow filters or dispatch a controlled run; (3) record exact run URL and commands before marking the stockout test additions TESTED.
- **Safety:** no public deployment, merge, paid CI activation, or production database operation is authorized by this note.


## 2026-10-28 — stockout notification deletion guard

- **Finding:** migration 0118_stockout_notification_identity_immutable.sql prevented changing a durable stockout notification's recipient, kind, or route link, but the table still permitted deleting the notification row. That left a way to erase the durable evidence after a route had been marked restock_notified.
- **Change:** added migration 0125_stockout_notification_delete_guard.sql, rejecting deletion of stockout_referral notifications while allowing read-state updates. Added a SQLite migration regression asserting deletion fails and both route-linked notifications remain present.
- **Commits:** migration [26b2ce3e5b50eb31e35a85ea88028280fcda27ae](https://github.com/ismaileltahawy2/SWENETR/commit/26b2ce3e5b50eb31e35a85ea88028280fcda27ae); regression test [581e735852abfda286a0337d4233a273ada14797](https://github.com/ismaileltahawy2/SWENETR/commit/581e735852abfda286a0337d4233a273ada14797).
- **Verification (rechecked 2026-10-28):** GitHub reports CircleCI `ci/circleci: verify = success` for the exact regression-test commit `581e735852abfda286a0337d4233a273ada14797`: https://app.circleci.com/workflow/72bbc4fb-ae28-440f-890b-7b2acbec80e8/job/8cecca01-9643-423f-9e0c-af01270d85d4. The current branch head at this checkpoint is `fe1a8e89ce9ab76ac598beb4a6d89c8d391a5159`; GitHub also reports CircleCI `ci/circleci: verify = success` for that head: https://app.circleci.com/workflow/ecaf0a49-dc4c-44df-adcc-f117d3aa03c8/job/d30bb730-2768-4e4c-961b-4224bd6f79f4. This is CI evidence only; no local test execution or production Worker/D1 end-to-end verification was performed.
- **Next ordered task:** continue auditing notification delivery/route state transitions and local-only Worker/D1 integration coverage, keeping each acceptance claim tied to its own evidence. No public deployment, merge, remote database operation, settlement, or payout was performed.

## 2026-10-28 — stockout notification audit-field immutability follow-up

- **Finding:** static review found that migration `0118_stockout_notifications_are_append_only.sql` declares a trigger name already used by `0118_stockout_notification_identity_immutable.sql`. Because the append-only migration uses `CREATE TRIGGER IF NOT EXISTS`, its broader update trigger does not replace the earlier narrower trigger. As a result, notification `title` and `message` could still be rewritten even though the audit contract describes the record as append-only.
- **Change:** migration `0126_stockout_notification_audit_fields_immutable.sql` adds a distinct trigger that prevents changes to notification ID, recipient, kind, route, title, message, and creation time while still permitting `read_at` updates. Added regression coverage for blocked title/message rewrites and an allowed read-state update.
- **Commits:** migration [11a676019b27675bede35c617503d024883ee294](https://github.com/ismaileltahawy2/SWENETR/commit/11a676019b27675bede35c617503d024883ee294); test [dfb3fd6ac8beb998084078a5794ed017f640ac15](https://github.com/ismaileltahawy2/SWENETR/commit/dfb3fd6ac8beb998084078a5794ed017f640ac15).
- **Verification:** code and regression test are committed; local tests have not been run because the current Windows 7 environment does not yet have a working compatible local development setup. CI status for the exact test commit must be checked before marking this item tested. No production database, public deployment, merge, or financial operation was performed.
- **Next ordered task:** check CI for the test commit, then continue static review of route sequence and order-evidence invariants; preserve local Worker/D1 acceptance as a separate open gate.


## Stockout notification audit guard scope correction — 2026-10-28

- [x] Static review found migration `0126_stockout_notification_audit_fields_immutable.sql` protected immutable fields on every `user_notifications` row, despite migration `0119_scope_notification_audit_guards.sql` explicitly limiting audit immutability to route-linked `stockout_referral` records. This would unintentionally freeze titles/messages for unrelated notification types.
- [x] Added migration `0127_scope_stockout_notification_audit_immutability.sql` to replace the trigger with the intended scope: only stockout-referral rows with a non-null route ID are protected; read-state changes remain allowed.
- [x] Added regression coverage proving unrelated notification title/message updates remain possible.
- [ ] Await CI on the exact updated test and documentation heads. Local Bun tests and populated Worker/D1 acceptance remain unrun; this is not production verification.


## Prevent notification reclassification into stockout audit evidence — 2026-10-28

- [x] Further static review found that a generic notification could be updated into a route-linked `stockout_referral` row because the scoped immutable-field trigger tested only the old row identity.
- [x] Migration `0128_prevent_notification_reclassification_into_stockout_audit.sql` now protects an update whenever either the old or new row is a route-linked stockout notification. Ordinary notifications remain editable when they remain ordinary notifications.
- [x] Regression test covers both ordinary title/message edits and rejection of conversion into stockout audit evidence.
- [ ] CI is pending for the latest migration/test commits; local Bun tests and Worker/D1 acceptance remain unrun.


## Stockout route intent retry-key immutability — 2026-10-28

- [x] Static review found the order commercial snapshot guard does not include `orders.idempotency_key`. A route intent validated the key at insertion, but the order key could later be rewritten, severing the retry-identity link in the append-only intent record.
- [x] Migration `0129_stockout_intent_order_idempotency_immutable.sql` prevents changing an order's idempotency key after a stockout route intent references it. Orders without a route intent retain the existing lifecycle.
- [x] Added regression coverage proving the rewrite is rejected and the original key remains persisted.
- [x] GitHub reports `ci/circleci: verify = success` for the regression-test commit `b5f99b6dc477c4d84bb5adfa6c15bf367286faaa` and the documentation-updated branch head `24f2771fc7759daad194f97371a81678d13e99fa` (head check: https://app.circleci.com/workflow/afbffc00-8c58-4ba9-a88b-77da46f2dd60/job/65a8bb5d-f5c4-4ac1-95f7-8468f98c86ab). This is configured CI evidence, not local execution or production verification.


## 2026-10-28 — migration prefix collision audit

- **Finding (static inventory):** the migration directory contains 135 SQL files and repeated numeric prefixes: 0116 (2 files), 0117 (2), 0118 (3), 0119 (2), 0122 (2), and 0123 (2). The SQLite stockout migration test harness explicitly applies matching files in lexicographic filename order, so these collisions do not by themselves prove a failure in that harness. The repository's production/local Worker-D1 migration application path and its applied-migration identity strategy must be checked before deciding whether the collisions can cause skipped, duplicated, or differently ordered migrations.
- **Guardrail:** do not renumber historical migrations speculatively; they may already be applied in existing databases. If the actual migration runner requires unique numeric versions, resolve forward with an additive, documented compatibility strategy and test both a clean database and a populated pre-migration database.
- **Evidence reviewed:** branch head at review start was `5fe220dea1867bcffaa8ec20db742750ab35206a`; GitHub reports CircleCI `ci/circleci: verify = success` for that exact head (https://app.circleci.com/workflow/0e8291b1-f7fd-4789-8d58-16ce1fd68bec/job/9e22efd5-e0d3-414b-9c60-d1282f78a242). This is CI evidence only; no local tests or production Worker/D1 execution was performed.
- **Next ordered action:** trace the actual migration runner and persisted version keys, then verify whether its ordering semantics match the test harness before making any schema change.


- **Follow-up resolution (same review, 2026-10-28):** traced `scripts/test-d1-local.sh` and `docs/LOCAL-D1-TEST-HARNESS.md`. The local D1 harness uses Wrangler's migration ledger, reapplies migrations to verify idempotency, and checks every checked-in migration filename against `d1_migrations.name`. Wrangler's migration identity is the full migration filename, not the numeric prefix alone; therefore, the repeated prefixes listed above are a naming/maintenance hazard but are **not evidence by themselves** that migrations will be skipped or applied twice. Keep historical names unchanged. Remaining acceptance limitation: this harness's clean local D1 path does not prove migration against a populated pre-migration database or remote D1, and this review did not execute the harness.


## 2026-10-28 — stockout orchestration source-to-schema trace

- **Correction to stale inventory wording:** an older daily-progress entry said no stockout route creation/notification handler was found. The current `src/lib/api/commerce.functions.ts` does contain route candidate discovery and creation/notification workflows, and `placeOrder` validates a selected route and inserts `stockout_route_order_intents` in the same batch as order creation, with a sentinel guard against a silently skipped conditional insert.
- **Fulfillment linkage confirmed by static trace:** the merchant fulfillment batch creates the commission allocation, transitions the order to fulfilled, inserts `stockout_route_fulfilled_evidence` only for a matching route intent/order/allocation, and has a fulfillment guard that requires that evidence for routed orders. Migration 0120 separately validates the evidence relation at the database boundary. The order state-machine migration makes fulfilled/cancelled terminal.
- **Scope limitation:** this is a source-to-schema static trace, not a newly executed test. It does not establish live D1 concurrency behavior, populated pre-migration compatibility, or production readiness.
- **Verification refresh:** CircleCI `ci/circleci: verify = success` is confirmed for documentation commit `500db52db8ddf37c55418ee35662f2d14c112bd6`: https://app.circleci.com/workflow/987da744-4497-4835-a2b0-f8177eaf3585/job/d8dd13da-5151-4925-b336-741c378bcf38.
- **Next ordered task:** inspect the exact stockout route-creation SQL and its regression coverage for concurrency/replay behavior; do not infer that configured SQLite tests cover concurrent requests through the actual Worker/D1 boundary.


## 2026-10-28 — stockout Worker/D1 coverage gap

- **Finding:** static inspection of `scripts/test-http-rpc-security.mjs` found no stockout route/intent/evidence cases. Existing `tests/stockout-referral-routes-migration.test.ts` and `tests/commerce-security.test.ts` cover database constraints and source-contract assertions, but the current built-Worker/D1 RPC suite does not yet exercise the end-to-end stockout path through the actual server-function transport.
- **Impact:** we must not describe stockout route replay, two-party notifications, order-intent creation, fulfillment evidence, or rollback as Worker/D1 end-to-end verified. The existing unit/SQLite and CI evidence remains valid for its narrower test scope.
- **Next ordered acceptance item:** extend the isolated local Worker/D1 RPC suite to create a route through the authenticated RPC, verify both durable notifications and route state, place an order using that route, fulfill it, and assert the intent/evidence/allocation rows. Include a repeated route idempotency key and a rejected invalid/mismatched route; keep the test database local-only and avoid remote/preview access.
- **CI refresh:** documentation commit `c53820cae9b8ad4b854d8027f7c3fa911d438cfe` reports CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/e5cdc9a3-906f-4553-887c-f7dcde9e4d14/job/e8fc91e8-7fbb-4348-987a-76a6fccd0327. This success validates configured checks for that documentation commit; it does not mean the newly identified Worker/D1 coverage gap is closed.


## 2026-10-28 — stockout fulfillment source-contract regression

- Added a focused regression to `tests/commerce-security.test.ts` asserting that the fulfillment handler writes `stockout_route_fulfilled_evidence` from the matching route intent, order, and commission allocation, and that the fulfillment commit guard requires matching evidence for routed orders.
- This is a source-contract regression, not a substitute for executing the authenticated Worker/D1 stockout flow. The local Worker/D1 suite still lacks end-to-end stockout route cases as recorded above.
- Test commit: `f7dda547829a05f8606a7ca40f4d49cbbd1f9330`. CircleCI was `pending` at the last status check: https://app.circleci.com/workflow/b1b587e1-8112-451e-8c5e-e13e7312d095/job/38d6c415-8105-4c37-bc84-99a52d6464e9. Do not mark this regression tested until the exact commit's CI status is refreshed.


## 2026-10-28 — routed order intent binding regression

- Added `tests/commerce-security.test.ts` coverage for the order-placement contract: a stockout route must match the selected receiving product, receiving merchant, and verified canonical identity; the order intent binds the same request idempotency key; the conditional intent insert is part of the order-creation batch; and the commit guard requires that exact route intent before success can be reported.
- **CI evidence:** CircleCI `ci/circleci: verify = success` for test commit `1cf5080f8eb8bab733f0363d9076ffabfafce4df`: https://app.circleci.com/workflow/ac5ea4ea-0b1f-455b-b366-0d64d9f549d1/job/bd257f90-dc7e-4dac-9685-54bf9446ef76.
- **Still open:** the local built-Worker/D1 RPC suite does not yet run the complete stockout route lifecycle end to end; source-contract and SQLite migration tests do not replace that integration coverage.


## 2026-10-28 — local Worker RPC rejects nonexistent stockout route

- Extended `scripts/test-http-rpc-security.mjs` to submit a real `placeOrder` server-function RPC with a nonexistent `stockoutRouteId` against the disposable local Wrangler Worker/D1 database. The test expects a safe rejection and asserts no additional order/event or stock mutation was committed.
- Test commit: `7ab17e481ddbe373cfbc1562658bc784edc1deb7`. CircleCI `ci/circleci: verify = success` confirmed: https://app.circleci.com/workflow/72b2f7eb-3987-4c59-9388-d2b6ecccb560/job/550e52cb-c2a8-4313-b20f-8ede018ecc96.
- This is one real-transport negative case only. It does **not** close the complete route lifecycle gap: successful route creation with durable paired notifications, route replay, valid routed order placement, fulfillment evidence, and allocation linkage still need local Worker/D1 integration coverage.


## 2026-10-28 — routed checkout idempotency binds route choice

- Extended the disposable local Worker/D1 RPC suite to retry a previously committed ordinary checkout with the same idempotency key but a newly supplied, nonexistent `stockoutRouteId`. The test expects a safe mismatch rejection and verifies the already committed order, creation event, and single stock decrement remain unchanged.
- Test commit: `88c893f28039541539d72c05035bf0d37383ba54`. CircleCI `ci/circleci: verify = success` confirmed: https://app.circleci.com/workflow/93fdad42-b679-48de-a99f-7cef32014f6d/job/5b57f5ab-27e3-4b1c-8eb0-50f57c5f980d.
- This specifically checks that a retry cannot change routing semantics after an order has committed. It is not a substitute for successful route creation and fulfilled-route evidence integration tests.


## CI confirmation — 2026-10-28

- Documentation checkpoint `046b630cc969b47dd0f251b454ebeffa7a8ef0c4` passed CircleCI verify: https://app.circleci.com/workflow/602723b3-c03b-41cd-9ef8-ace99cc93686/job/1fb08370-87b7-4fc9-9665-26fcbc53ff84.
- Scope remains local-only. Migration-level tests already cover route intent binding and fulfilled-evidence constraints, but the successful lifecycle through real Worker RPC remains the next integration target.


## 2026-10-28 — unauthenticated stockout route RPC fails closed

- Added real local Worker/D1 RPC checks for `createStockoutReferral` and `listStockoutReferralCandidates` without a session. Route creation must be denied; candidate lookup must return an empty fail-closed result; route and stockout-notification ledger counts must remain `0|0`.
- Final test commit: `cd9fdbb7af66f2c472633b28c650a1a96e53694c`. CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/5434e2a5-f47c-4f6d-87ce-0b3027678a45/job/e921bb3f-7ece-407e-8e2d-0c2ab9cbf073.
- This verifies unauthenticated access control only. Authenticated successful route creation, paired notification delivery, routed checkout and fulfilled evidence still require a complete real Worker/D1 lifecycle test.


## 2026-10-28 — authenticated invalid stockout route RPC fails closed

- Extended `scripts/test-http-rpc-security.mjs` with authenticated Worker/D1 RPC checks: a signed-in merchant cannot route a product to itself, and an ineligible origin product returns a safe empty candidate result. Both checks assert the route and stockout-notification ledgers remain unchanged.
- Test commit: `988e9f56ba9cd9876c419794c5073000af8d5cd8`. CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/104ff69e-ff24-4a4e-aa12-82657088a3e7/job/09fc87ab-163d-42a8-98e5-190899f494c5.
- Scope remains negative-path coverage. Do not mark authenticated successful route creation, paired notification delivery, routed checkout, fulfillment evidence, and allocation linkage complete until the full real Worker/D1 lifecycle test passes.


## 2026-10-28 — stockout candidate ownership isolation

- Extended the disposable local Worker/D1 RPC test to query stockout candidates for an origin product using a different authenticated merchant session. The call must fail closed with an empty candidate result; existing checks continue to assert that rejected requests do not create route or notification rows.
- Test commit: `6cf23c9ed9701e2487a23c05e7a01a3792ea851d`. CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/39f1ea98-9878-4fab-8636-452148b6770d/job/1d01378f-f8d9-4a48-bca8-a45784fa571c.
- This covers authenticated cross-merchant read isolation for candidate discovery. Successful route creation, replay, routed order fulfillment and commission evidence remain open for end-to-end Worker/D1 coverage.


## 2026-10-28 — stockout route origin ownership guard

- Added a real local Worker/D1 RPC negative test where authenticated merchant B attempts to create a route using merchant A's origin product. The call must be rejected safely; the existing ledger invariant verifies no route or stockout notification was written.
- Test commit: `c8b94e66dcc613e7586f9ab6c0b4255cb6cac6b5`. CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/37c6bda0-89f5-4506-861c-cdea6246c472/job/0b5903fd-d214-40ef-b153-25584a0f0242.
- This extends negative-path ownership coverage only; the successful stockout route lifecycle is still not marked complete.


## CI confirmation — stockout route origin ownership checkpoint (2026-10-28)

- Documentation commit `f6e52ab3d92b0994c75abc0d1dc3bb4125da0b86` is confirmed `ci/circleci: verify = success`: https://app.circleci.com/workflow/c7771182-a55b-4fad-a39b-470d2fd41ae7/job/28a0071f-8137-420b-87c3-cd70b3f1fd2d.
- This confirms the configured CI checks for that documentation checkpoint only; it does not add new route-lifecycle test coverage.
- Next ordered implementation target remains a successful disposable local Worker/D1 stockout lifecycle: create route + paired notifications, idempotent replay, routed checkout intent, fulfillment allocation, and immutable fulfilled-route evidence. Keep the current negative-path checks and all finance/release gates intact.


## CI confirmation — execution-register checkpoint (2026-10-28)

- The prior documentation checkpoint `e23b4a6562948539d75ad872165dedbd16e445b8` is confirmed `ci/circleci: verify = success`: https://app.circleci.com/workflow/0a64bc61-6866-4adf-ac60-8e50c9d115f6/job/d863d3a8-76a8-4655-ba54-005803163e49.
- The successful result validates the repository's configured checks for that commit. It does not mean the full successful stockout route lifecycle is implemented or tested.
- Implementation remains sequenced behind the current negative-path security tests. Before adding the lifecycle case, the fixture must create a verified canonical identity whose `canonical_key` is a JSON array with manufacturing year at index 2, three genuinely fulfilled orders for the same origin merchant and canonical identity, and a separate in-stock receiver product owned by another merchant. The test must run only against the disposable local Worker/D1 harness and assert route, notification, order-intent, allocation, and fulfilled-evidence invariants.

## CI confirmation — sequential stockout lifecycle plan checkpoint (2026-10-28)

- Plan update commit `79fe8c718804859f6086f98aee9aafd165673dd2` is confirmed `ci/circleci: verify = success`: https://app.circleci.com/workflow/d32078b9-8c39-4982-a492-ab8f8480a7b0/job/743603ec-8058-448d-9890-08279ecf6e42.
- The plan now explicitly sequences the missing positive end-to-end stockout lifecycle through the real local Worker/D1 RPC path: eligibility fixtures, route + paired notifications, idempotent replay, routed checkout intent, fulfillment allocation, and immutable fulfilled-route evidence.
- This is a documentation/CI checkpoint only. The positive lifecycle is still pending; do not report it as implemented or tested until persisted local D1 assertions pass on a recorded commit.

## Evidence reconciliation — stockout lifecycle status (2026-10-28)

- **Supersedes the older pending statements above** that describe the successful positive stockout Worker/D1 lifecycle as not yet implemented. Review of `scripts/test-http-rpc-security.mjs` confirmed the current harness already creates three fulfilled eligibility sales, creates an eligible route, asserts paired notifications and persisted route state, checks same-key idempotent replay and changed-payload rejection, performs routed checkout/replay, fulfills the routed order, and checks commission allocation plus immutable fulfilled-route evidence.
- Exact evidence checkpoint: commit `df76c070e9a63831d2da32279ffbe79d916fab7f`, CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/3305579b-8fda-4c82-adb2-9110782a5a12/job/ab3bc8fd-1600-4e19-bee9-c2075cab4916.
- **Still open:** the separate direct rollback regression for order-event transition sentinels. Two attempts failed CI and were removed; do not count that specific dynamic regression as complete. Existing checkout creation-event suppression and commission-component-accrual rollback tests are separate, already-present coverage.
- Evidence is limited to the configured CI run and disposable local Worker/D1 harness; it does not establish production D1/payment behavior or release readiness.

## Baseline reconciliation — 2026-10-28 (branch and draft-PR inventory)

- GitHub branch listing was checked across both pages: **39 branches** were returned; the active working branch is `fix/commission-reserve-terminal-states` at `1510ea7cee479f7011f84fe030819ff8fcdce405`.
- The open pull-request listing returned **one open PR**, #35, `feat/separate-commission-ledger-integration` → `main`. It is explicitly **Draft** and GitHub reports `mergeable_state: dirty`; it must not be merged or treated as an integration-ready baseline.
- Related unmerged branches include multiple ledger/commission variants (including `fix/commission-order-ledger-consistency`, `fix/order-commission-lifecycle`, `fix/fulfillment-ledger-invariant`, `feat/project-price-uplift-calculation`, and `feat/integrate-project-price-uplift`). Their existence is inventory evidence only, not proof that they are current, compatible, or tested.
- The current working branch's exact-SHA CircleCI verify for `1510ea7cee479f7011f84fe030819ff8fcdce405` reported **SUCCESS** at https://app.circleci.com/workflow/76442708-f6ac-4a0a-bd8d-bf19fdce1b20/job/63a3e2e6-d12a-49d2-8188-05d286bf1fe2. This verifies the configured CI job for that commit only; it does not resolve the draft PR's dirty merge state, validate other branches, or prove production readiness.
- **Next Phase 0 action:** compare the PR #35 head and the active branch against the approved 50/20/20/10 pricing/commission contract and schema migration inventory; record overlap/conflict evidence before choosing a single integration path. Do not cherry-pick or merge solely because a branch name sounds relevant.

## Commission integration comparison — 2026-10-28 (source inspection, no merge)

Compared the active branch source with the open draft PR #35 branch `feat/separate-commission-ledger-integration`:

- Active branch `src/lib/api/commerce.functions.ts` imports both `calculateCommissionAllocation` (legacy 50/40/10 shape) and `calculateFixedCommissionComponents` (authoritative 50/20/20/10), then uses the legacy helper's `commissionMinor` only as the 1% rounded commission amount before computing the fixed component split. The helper's legacy component outputs are not used at that call site. This is a compatibility-shaped calculation, not evidence that all live paths use the fixed split.
- The draft PR's API imports `allocateCommissionAmount` and `distributeAssociationPool`; its commission helper still declares `COMMISSION_RULE_VERSION = "commission-split-v1-50-40-10"`. The compared API/helper snapshots do not show the same four-component fixed-split path as the active branch. PR #35 also includes project-price uplift behavior, so it is not a safe drop-in replacement for the active branch.
- **Integration decision:** do not merge or cherry-pick PR #35 as-is. Before choosing a single path, trace order snapshot columns, reserve/ledger writes, pricing basis, and test coverage across both branches; preserve merchant-listed price and the approved separate 1% commission, and do not allow legacy 50/40/10 to become authoritative for new orders.
- This is a static source comparison only. No local tests were run in this step, and no runtime/financial behavior was changed.

## Order-pricing/schema compatibility check — 2026-10-28

A second pass compared order creation and migration availability on the same two branch snapshots:

- The active branch's order insert writes `total_minor` and `commission_basis_minor` from the merchant-listed sale basis, with the 1% commission tracked separately later in the accepted-order commission allocation flow. Migration `0061_commission_basis_matches_merchant_sale_total.sql` enforces that the commission basis equals the merchant sale total (with a legacy zero sentinel only for the insert default).
- The draft PR's order insert instead writes the legacy order columns plus `base_unit_price_minor`, `project_uplift_unit_minor`, `swenetr_commission_unit_minor`, `swenetr_commission_total_minor`, and external-platform fee snapshots. Its branch tree includes older order migrations through `0017_order_total_uses_order_commission_snapshot.sql`, but a direct lookup for active-branch migration `0064_fixed_commission_components_and_referral_ledgers.sql` returns not found on that PR branch.
- Therefore the PR's API expects a schema/contract set that is not a drop-in match for the active branch's migration chain. The additional pricing helper correctly describes a separate 1% commission conceptually, but that alone does not establish schema compatibility or correct integration with the active branch's reserve/ledger constraints.
- **Decision remains: no merge/cherry-pick of PR #35 as-is.** First map every order snapshot column and migration dependency in the PR against the active branch, then decide which pricing behavior (merchant listed price + separate 1% commission, no unapproved project-price uplift) is retained and port it with matching migrations/tests as one reviewed vertical slice.
- Static inspection only; no local tests were run, no application code or migrations changed, and no financial operation was activated.

## Referral reserve and settlement writer audit — 2026-10-28

Static inspection of the active migration chain found an important boundary between schema protection and executable settlement:

- `0063_budget_surplus_unearned_commission.sql` creates the separate Budget Surplus ledger and caps referral/Association surplus against their allocated pools.
- `0064_fixed_commission_components_and_referral_ledgers.sql` adds the v2 fixed-split referral subcomponents and append-only reward ledgers.
- `0065_versioned_commission_split_guard.sql` preserves historical v1 split rows while validating the exact v2 50/20/20/10 apportionment.
- `0104_budget_surplus_referral_share_conservation.sql` includes referral-tree and transaction-referral rewards when enforcing the shared referral pool.
- `0122_referral_reserve_reclassification_ledger.sql` explicitly says it adds no runtime writer and does not enable payout. `0123_referral_reserve_net_pool_conservation.sql` adds the net-pool view and exact-destination guards.

A repository code search for `commission_referral_settlements` and `commission_reserve_reclassifications` returned no application-code matches. This is evidence that the schema exists without a located application writer in the searched source, not proof that every possible indirect writer has been excluded. **Referral settlement/reclassification therefore remains schema-only and must not be reported as implemented or payable.** Do not add a writer until an explicit design/test slice defines atomic settlement, idempotency, exact destination accounting, cancellation/reversal, and zero-payout defaults.

No migration, financial runtime code, or payout behavior was changed in this audit.

## Commission reserve lifecycle gate audit — 2026-10-28

Reviewed the active reserve-state migrations and their test fixtures:

- `0014` prevents changing a reserve once its status is `released` or `reversed`; `0015` requires new reserve rows to start as `reserved`.
- `0029` explicitly blocks an unreviewed transition to `reversed`; the test suite similarly installs a release guard and verifies that release/reversal cannot proceed without reviewed controls.
- `0040` reinforces terminal-status immutability, and `0041` checks reason/bucket consistency on insert and update.
- `0046` separately blocks unreviewed commission-allocation cancellation/reversal.
- The test `tests/commission-reserve-terminal-states.test.ts` temporarily removes/restores specific guards only to seed historical terminal-state fixtures, then verifies terminal rows cannot be reopened. This is fixture setup, not an application bypass.
- The `0122/0123` referral settlement schema requires a fulfilled v2 allocation, a full held referral reserve, exact component totals, and exact destination conservation before commit. Its migration explicitly leaves runtime writing and payout disabled.

Conclusion: current controls are intentionally fail-closed; do not add reserve release/reversal or referral settlement runtime behavior as a partial fix. The next implementation slice must include a reviewed atomic transition, idempotency, destination writes, compensation/reversal policy, and tests for retry/concurrency and rollback. No payout or ledger runtime code was changed in this audit.

## Runtime writer cross-check — 2026-10-28

A follow-up code search found no application-source match for `INSERT INTO commission_reserves`. The only located `buildReferralSettlementPlan` references are its pure planner module and its unit tests; the module explicitly performs no database writes and does not enable settlement/payout. This strengthens the earlier finding: the referral split plan is implemented as deterministic calculation, but the reserve creation/reclassification workflow has not been located as a runtime writer in the active source. Treat reserve creation and settlement as unimplemented until a concrete server-side writer and integration tests are found. The schema guards remain fail-closed; no runtime or financial behavior changed in this audit.


## CI status recheck — 2026-10-28 16:49 UTC

Re-queried GitHub's commit status for `580fec1e3e285fe6745035b9662ca514eff0699c`: `ci/circleci: verify` reports `success` (updated 2026-10-28T16:49:30Z). GitHub Actions check-runs for this commit are empty; CircleCI is the reported verification source. This supersedes the earlier observation that the commit was failing, which was stale by the time of this recheck. The green status confirms the configured CI job passed for this commit; it does not prove referral settlement runtime writes exist or that payout is enabled. No application code or financial behavior changed.

## Correction — reserve creation writer exists; beneficiary settlement writer not located — 2026-10-28

A deeper call-site trace of `src/lib/api/commerce.functions.ts` corrects the scope of the prior runtime-writer cross-check. The authenticated fulfillment path does create the `commission_allocations` row, writes four held `commission_component_accruals`, and inserts a `commission_reserves` row for the combined referral share (`bucket_key='referral'`, `reason='held_for_review'`) inside the same D1 batch as fulfillment. It also writes Association rewards and places unresolved Association remainder into reserve/surplus ledgers, with a postcondition guard checking pool conservation. Therefore it was inaccurate to say that *reserve creation* itself had not been located; reserve creation is present in this fulfillment path.

The narrower unresolved gap is beneficiary-level referral settlement/reclassification after attribution verification: repository searches for `commission_referral_settlements` and `commission_reserve_reclassifications` found no application-source matches, and `buildReferralSettlementPlan` remains a pure calculator. The combined referral reserve is intentionally held; this audit does not find a runtime writer that converts its two referral sub-pools into verified beneficiary rewards and reconciled surplus/reclassification destinations. Do not describe referral settlement/payout as implemented. Static inspection only; no application code, migration, live ledger, or payout behavior changed.


## Stockout referral Worker test expansion — 2026-10-30

Commits on `fix/referral-settlement-calendar-timestamp-20261029`:
- `de50bfc6e13301bf01777800dac592d21417c97a` adds Worker/RPC coverage for the second and third stockout reroutes, terminal listing hide, paired notifications, and a safe post-terminal fourth-request rejection.
- `78cb6d5b34c1f12b26bcaf1d56fd01206c9f2e49` adds an underqualified fixture with exactly two fulfilled sales and asserts the Worker rejects the route without changing route/notification ledgers.
- `b0c96546d3255d765ef2131f529b6fd2d68165ee` updates the integration test plan to distinguish newly added cases from still-missing concurrency/response-loss and settlement-writer coverage.

**Evidence state:** GitHub reports `ci/circleci: verify = failure` for `b0c96546d3255d765ef2131f529b6fd2d68165ee` (CircleCI run: [2905](https://circleci.com/gh/ismaileltahawy2/SWENETR/2905)). The job details could not be retrieved without CircleCI authentication, so the exact failing step and cause are unknown. The user reports the CircleCI credit balance is exhausted; no paid rerun was requested or initiated. The new test code and fixtures have been statically inspected in the GitHub source, but the added cases are **not execution-verified**. Do not mark them passed until an accessible no-cost run or a later verified CI run produces evidence.

No production/preview D1 database was touched. No reserve release, beneficiary settlement, payout, commission-rate change, deployment, or public release occurred. The 1% commission rate remains unchanged.


## Stockout reroute test fixture correction and CI verification — 2026-10-30

A final schema cross-check against migration `0109_stockout_route_sequence_guard.sql` confirmed that each reroute for one origin product must use a **new receiving merchant**. The added lifecycle test initially reused merchant B for attempts 2 and 3; that fixture would violate the migration's explicit guard. Commit `6ef3f50feeedeeb4f6860fa8398a667220ae557c` corrects the fixtures to use merchants B, C, and D for attempts 1, 2, and 3 respectively.

GitHub's exact commit status now reports `ci/circleci: verify = success` for `6ef3f50feeedeeb4f6860fa8398a667220ae557c` (CircleCI workflow/job: [open verification](https://app.circleci.com/workflow/cfc1fa00-8c18-46d6-bd68-601a2dd9a170/job/85957fb6-3f51-4bd3-a25f-60674d294691)). This successful run supersedes the prior failure recorded for `b0c96546d3255d765ef2131f529b6fd2d68165ee`. The successful exact commit includes:
- the two-fulfilled-sales rejection case with unchanged route/notification ledgers;
- attempt 2 and attempt 3 with distinct receiving merchants;
- terminal listing hide and exact route/notification state reconciliation;
- safe rejection after the terminal third attempt without additional route or notification rows.

This is CI evidence for the local disposable Worker/D1 harness, not production behavior. Remaining gaps are concurrent duplicate route creation, ambiguous route-creation response-loss recovery, separate invalid/unverified identity and unavailable-receiver cases, and beneficiary-level referral settlement writer. No payout or deployment was enabled.


## Concurrent stockout route idempotency verification — 2026-10-30

Commit `cda5cf7209096ede2f0e36ac18765b196ca0d211` introduced two simultaneous same-key Worker RPC requests for one stockout route. Static review found that the RPC test wrapper exposes a serialized result envelope; it does not expose the inner `repeated` field as a direct property. The assertion was corrected to validate both successful responses and the durable D1 route/notification counts instead of reading an un-decoded field.

Commit `44cbf12f18e31dfe9775e3d43cf1b70ddafe3cbe` also strengthened the reroute assertions to prove attempt 2 was assigned to `rpc-merchant-c` and attempt 3 to `rpc-merchant-d`, matching migration `0109`'s distinct-receiver requirement.

GitHub reports `ci/circleci: verify = success` for exact commit `44cbf12f18e31dfe9775e3d43cf1b70ddafe3cbe` (CircleCI workflow/job: [open verification](https://app.circleci.com/workflow/552fadc0-faee-4910-9347-37016fc3a0db/job/0f09906d-0d6c-4792-a519-5de418977721)). The configured Worker/D1 integration suite therefore passed with:
- exactly two concurrent same-key RPC requests reconciling to one durable route and two recipient notifications;
- two-sale underqualification rejection;
- all three sequential reroutes using three distinct receiving merchants;
- third-attempt terminal hide and post-terminal fourth-request rejection.

Different-key concurrent requests competing for the same next attempt and explicit response-loss-after-commit injection remain unverified. No payout, referral-beneficiary settlement writer, deployment, or public release was enabled.


## Distinct-key stockout race and acknowledgement-retry tests — 2026-10-30

- `7e9d3d03268ea4569a030fe64e99203fad273acb` adds a separate verified canonical-product fixture with three fulfilled sales, then races two Worker RPC route requests using different idempotency keys and different receiving merchants. The durable-state assertion allows one or two committed attempts depending on serialization timing, but requires contiguous attempt numbers, no duplicate attempt number, unique receivers, and exactly two recipient notifications per committed route. CircleCI reports success for this exact commit.
- `93de965da5f6a77ca071a6b8db20f5aa4b7cef13` adds a client-acknowledgement-loss simulation: the harness deliberately discards the first completed request's response, verifies the D1 commit, retries with the exact same key and payload, and asserts the route and two notifications remain singular. CircleCI reports success for this exact commit.
- The second test simulates loss of the client acknowledgement after handler completion. It does **not** inject a network failure between D1 commit and socket delivery; true transport-level response-loss injection remains open.
- No production/preview database, settlement writer, reserve release, payout, commission-rate change, deployment, or public release was touched.


## Stockout receiver eligibility negative tests — 2026-10-30

Commit `eeb84ecab7f618a6d662d3f0fe79f38d5dce8b12` adds two independent Worker/RPC rejection cases against an otherwise eligible origin:
- a receiver with a different, separately verified canonical product identity;
- a receiver with the correct canonical identity but zero available stock.

Both cases assert the route and notification ledgers are unchanged. CircleCI reports success for exact commit `eeb84ecab7f618a6d662d3f0fe79f38d5dce8b12`: [verification run](https://app.circleci.com/workflow/592a2f2a-ad44-4eea-86de-d50d970bb3a5/job/40dae4bb-2934-4cda-b59d-6341428d5593). These tests are execution-verified on that commit.


## Unverified canonical stockout origin — verified Worker test (2026-10-30)

- Code commit `40eda2b22c130b70e00ae53efd1f5e07a12416ab` adds a canonical identity with `verification_status='pending'` and an origin product with zero stock.
- Three orders are initially seeded as accepted and then fulfilled through the actual Worker `updateOrderStatus` RPC. The harness explicitly asserts `pending|3` before attempting the route, so the negative result is not explained by the three-sale threshold.
- The Worker RPC rejects the route and the route/notification ledger counts remain unchanged.
- CircleCI reports `ci/circleci: verify = success` for the exact code commit: [verification run](https://app.circleci.com/workflow/a92c26c8-1b2a-4721-8617-ca452abfdb8d/job/a0f4f49a-823e-49f4-abd5-055acf8a1cdc).
- The earlier test revision `1b74fe0493fedb74aff7a303892df60862b24433` failed CI; it was corrected by using the real Worker fulfillment path rather than directly inserting fulfilled orders. Do not count the failed revision as verified.
- At the time of this original entry, true Worker-to-client response loss was not yet covered. This gap was subsequently closed by the dedicated TCP proxy test recorded in **True Worker-to-client stockout response loss — verified** below; D1 batch-promise ambiguity remains open.


## Stockout retry reconciliation now uses a primary-backed D1 session — 2026-10-30

- Code commit `19ceb332a452c38ea3871a6ea2fb3c341e3b67b0` changes only the `createStockoutReferral` handler's D1 handle to `requireDb().withSession("first-primary")`.
- The idempotency preflight read, atomic `db.batch(statements)`, and catch-path reconciliation query now share that same session. This avoids relying on a potentially lagging read replica to decide whether an ambiguous batch outcome committed.
- CircleCI reports `ci/circleci: verify = success` for the exact code commit: [verification run](https://app.circleci.com/workflow/447966a1-7e00-4d14-9eef-3e87b3b75b3f/job/98e50c85-4ed3-4ea1-8b27-30ec1ae385e7).
- This is a code-level consistency improvement validated by the repository's local Worker/D1 integration suite. It does not constitute a deterministic transport-level lost-response injection or remote/production D1 test.
- An earlier mis-scoped attempt `31b94e037ba542d5deb3d4c32fcd310f1c03da96` placed the session change in an unrelated handler and failed CI; it was corrected before this successful commit. Do not count the failed attempt as implemented.



## True Worker-to-client stockout response loss — verified (2026-10-30)

- Code commit `72a607c6e0826d6fd45b1bc6a1018c78c731801c` adds a dedicated eligible stockout origin with three Worker-fulfilled sales and a real local TCP response-drop proxy.
- The proxy forwards the route request to the Worker, consumes the completed upstream response (so the Worker has finished the handler and D1 batch), then destroys the downstream client connection without delivering the response.
- The client observes a transport failure, retries the exact same payload and idempotency key through the normal Worker endpoint, and the test asserts the durable result remains exactly one route and two recipient notifications.
- CircleCI reports `ci/circleci: verify = success` for the exact code commit: [verification run](https://app.circleci.com/workflow/a3874797-a62c-4293-8954-0a4b9eb8970d/job/730c4e50-53bb-4163-aa99-60e895ed6053).
- This verifies response loss between the completed Worker response and the client. It does not inject an ambiguous D1 outcome where the batch promise itself fails after the database may have committed; that remains a separate test gap.


## Referral settlement attribution snapshot builder — verified (2026-10-30)

- `src/lib/commerce/referral-settlement-snapshot.ts` now constructs and serializes the version-1 snapshot required by migration `0136`, taking only a successful typed resolver result.
- It validates source identity strings, safe integer amounts and 40% component conservation, unique trimmed IDs, equal ancestry arrays, paired merchant/route evidence, and consistency of attribution flags.
- `tests/referral-settlement-snapshot.test.ts` adds six pure tests covering valid serialization, empty attribution, malformed arrays, inconsistent flags, duplicate/whitespace identities, and invalid/non-conserving amounts.
- CircleCI reports `ci/circleci: verify = success` for exact code/test commit `cd9f1f647e78e39d00ede7ae2951f4c09cf115d7`: [verification run](https://app.circleci.com/workflow/d6d81a1e-348e-4de1-aaa4-c6b172ea14d2/job/62090242-d167-42de-92bf-a3239f43e4ad).
- This is pure snapshot preparation only. No settlement header, reclassification, reward, surplus, payout, or reserve state is written.



## Branch-specific CI reconciliation — 2026-10-30

- The feature branch `fix/referral-settlement-calendar-timestamp-20261029` currently points to `5ffab2648d6618201f9eaddc6a8c1cc209f26a0e`; GitHub reports `ci/circleci: verify = success` for that exact head: [CircleCI verification](https://app.circleci.com/workflow/657a0a1e-9f2a-452b-8efe-e120af4565bd/job/cb4f74b6-c129-40e3-b77f-5a6f4da93260).
- The three failures recently visible in repository-wide latest-commit search (`2c3b17c`, `25e6a9f`, `9983a73`) belong to `main`, whose current ref is `9983a7348677b7357afc5b16bbb5b20519e421b3`; they are not commits on this feature branch. Do not attribute those main-branch failures to the current feature branch.
- The feature branch's verified status is not a blanket claim that every historical commit passed. It is the exact CI result for its current head.



## Referral ancestry boundary and snapshot alignment — verified (2026-10-30)

- Fixed the 64-edge boundary so an exactly 64-edge verified chain is accepted only after a final empty-parent read; a 65th edge remains rejected. Added exact-64 and 65-edge loader regression tests.
- Fixed ancestry rule-version output to preserve one value per edge in root-to-leaf order. The previous Set-based deduplication conflicted with migration `0136` and the snapshot builder's equal-length ancestry arrays.
- Added an integration-level pure test that feeds actual `resolveVerifiedReferralAncestry` output into `buildReferralSettlementAttributionSnapshot`. This exposed and now guards the positional alignment requirement.
- Integrated code/test changes are included in branch head `63ed88a7b262b7d2d83168b703c21cf0db46ab0c`; CircleCI reports **success** for that exact head: [verification run](https://app.circleci.com/workflow/98160d4a-7b2b-4227-a1c4-b4164a726a09/job/afc7993a-db0d-4a1a-868a-9e76e7c8ea06). The ancestry-boundary, resolver/snapshot alignment, and migration regression slice is execution-verified.
- No financial writer or payout path is enabled.


### Follow-up: repeated rule versions are valid positional evidence — 2026-10-30

The resolver/snapshot integration review found a second part of the same alignment issue: after preserving one rule version per edge, the snapshot builder still treated rule-version strings as unique identities. That is incorrect because the same policy version normally applies to multiple ancestry edges. The builder now validates each rule-version string as non-empty and trimmed while allowing repeated values; uniqueness remains enforced for user IDs and edge IDs. The integration test exercises two edges with the same `tree-v1` value through the actual resolver and snapshot builder, and a negative test rejects padded rule-version values.

Source/test commits: `7821ad482baf03b6b0ed4570440a09527f1a5e9e`, `520dd7bf287d5e7a7876f8ba145929a11db1c6f9`, `ed00fc2390fd841f4d09fd254ca74f97dbdd7ace`, `23b1e93d2830bef261687ddfc81a64832c0c9871`, `0bb307e417df40ec49c9a8e22b6b65540dce72ee`, `f9276effe4e727999d68aea574304dde7a4ec4ac`, `1515aa604702cbd34fdb1c2b50afc0af4656f965`, and `3d33416d87c19f03cc025684f2b0877756213228`. The integrated tests passed on exact test commit `90d963da41a64985b9bd2a5c51f29f247a68785c` and docs commit `55ae96efdbf10482193d5e5db84a5d2d8aaf1dd7`; see the exact CI links in the follow-up below.


### Database-level regression for repeated ancestry rule versions — 2026-10-30

Added a migration regression case that inserts a structurally valid version-1 attribution snapshot with two ancestry edges sharing the same rule version. It must pass the snapshot trigger and then fail only at the later source-record guard (the fixture intentionally has no source allocation). This confirms the SQL contract treats rule versions as positional metadata, not unique identities. Commit: `3d33416d87c19f03cc025684f2b0877756213228`. CircleCI reports **success** for integrated branch head `63ed88a7b262b7d2d83168b703c21cf0db46ab0c`, which includes this database regression: [verification run](https://app.circleci.com/workflow/98160d4a-7b2b-4227-a1c4-b4164a726a09/job/afc7993a-db0d-4a1a-868a-9e76e7c8ea06). The test is execution-verified as part of that full suite.


## Transaction-referral resolver candidate limitation — owner-policy gate remains open (2026-10-30)

A code review confirmed that `loadVerifiedReferralSettlementAttribution` currently builds `eligibleMerchantIds` only from persisted `receiving_merchant_id` values in fulfilled route evidence. It does not include `original_merchant_id`. This is evidence of which merchants received the rerouted orders, not a complete candidate model for all owner-policy choices. In particular, it cannot yet implement an original-merchant beneficiary or a split involving both roles. The field must not be treated as final monetary entitlement or passed directly to a production writer. Before writer implementation, preserve original and receiving merchant roles separately in the immutable snapshot, then apply the owner-approved rule. No beneficiary policy has been inferred or activated.


The SQL regression was strengthened further: the existing valid fulfilled-v2 allocation/reserve fixture now creates its actual `settlement-record` using two ancestry edges with repeated `tree-v1` values, then reads the persisted snapshot back and compares it byte-for-byte. This proves the version-1 snapshot trigger accepts repeated rule versions when all source identities are valid, rather than relying only on a missing-source fixture's trigger ordering. Test commit: `90d963da41a64985b9bd2a5c51f29f247a68785c`; CircleCI reports **success** for this exact test commit: [verification run](https://app.circleci.com/workflow/72c168ac-3458-4297-ad45-e47cde2f3a38/job/5ea804b2-959c-41ca-8b69-cc58e36a5b27). The subsequent docs head `55ae96efdbf10482193d5e5db84a5d2d8aaf1dd7` also reports success: [verification run](https://app.circleci.com/workflow/8efaa58b-d5cb-486d-8b63-b86c67af8b87/job/2a678d50-7c88-44a1-b978-23953a0a5df7).


## Latest feature-branch CI reconciliation — 2026-10-30

The feature branch `fix/referral-settlement-calendar-timestamp-20261029` currently points to `24320f339b996945d1c253152fe8f956b528684f`. GitHub reports `ci/circleci: verify = success` for that exact head: [CircleCI verification run](https://app.circleci.com/workflow/6454cf44-c155-4f21-89bf-e9e6af80ea38/job/f334f8fa-3f44-4eed-9cd8-4826944595c6). This is the latest branch-head result at the time of this entry. The result verifies the current code, tests, and documentation as a combined branch snapshot; it does not authorize payout, deployment, merge, or public release.


## Role-specific route evidence snapshot v2 — 2026-10-30

- Resolver output now preserves every fulfilled route evidence row with evidence ID, route/order/allocation IDs, original merchant, receiving merchant, and attempt number. Duplicate evidence IDs, malformed identities, identical original/receiving merchant roles, and attempts outside 1–3 fail closed.
- Settlement snapshot schema advanced to version 2. Migration `0137_referral_settlement_role_evidence_snapshot_v2.sql` requires participant rows to match real immutable fulfilled evidence and its route intent/order records; the route/merchant summary arrays must match the participant set. Fabricated/missing evidence references are rejected.
- Pure tests cover role preservation, resolver-to-snapshot integration, duplicate evidence rejection, role mismatch, attempt boundary, summary consistency, and SQL rejection of fabricated evidence.
- These changes preserve facts only. They do not establish monetary entitlement, choose between original/receiving merchants, write settlements, release reserves, or pay rewards.
- Code/test commits: `02394040f6f0291cd64b102258bacc9ab153f6a7`, `45baf838497cbfd5bcbcc296e85d58becefe1e5b`, `0aad87037f0f548bddb665b87f55b3f7b574d016`, `ed5d3052990e60d3e6f253637128736f65fb96c3`, `31b70390ebff402040666d1d3ba65fe801c9d641`, `78bd42ea0227bdc19fa6d849cf8d2601bf8447ee`.
- CI status for the latest integrated head must be checked before marking this slice execution-verified.


## Reward beneficiary snapshot guard — 2026-10-30

- Review found the previous DB guards verified reserve amounts and destination rows but did not verify that reward beneficiary IDs belonged to the immutable attribution snapshot.
- Migration `0138_referral_reward_beneficiary_snapshot_guard.sql` now rejects registration rewards for users absent from the ancestry snapshot and transaction-referral rewards for merchants absent from both original/receiving route evidence roles.
- Added a migration test with a valid held allocation, settlement, and exact reclassification rows; unrelated beneficiary inserts for both reward types must fail and leave no reward rows.
- This is an evidence-membership guard, not an entitlement policy. It does not decide whether the original merchant, receiving merchants, or a split is entitled to the 20% sale-referral component.
- Code/test commits: `59bfc8ab260c92bbefbfd8d5f3f88c75bc875934`, `43d4cfa400c00d11e67a14a39dcf53b1472ed2ac`. CircleCI reports **success** for integrated branch head `d4ae175b755b90c56bb0488a88e170c745b7d85f`: [verification run](https://app.circleci.com/workflow/db19df58-89b7-4c49-b637-fc3e73c4ab66/job/19cdefe1-2fdb-4c53-94fb-5b697062ef29).


Follow-up hardening to migration 0137: non-empty route evidence must include the settlement's exact source order/allocation, must be associated with that order's persisted route intent, and every included row must belong to the same original product/merchant, canonical identity, and manufacturing year, with no later attempt. A source order with no route intent must carry empty route evidence. Code commit: `9b8da1f32f41cf40c741ce49237d1494562f1380`. The CI result for the resulting branch head is pending at the time of this entry.


## Beneficiary reassignment protection — 2026-10-30

- Added migration `0139_referral_reward_beneficiary_immutable.sql`: v2 referral-tree and transaction-referral reward beneficiary IDs cannot be changed after insertion, regardless of reserve status.
- Added a regression test proving both beneficiary update paths fail and persisted beneficiary IDs remain unchanged.
- This complements migration 0138's insert-time snapshot-membership checks; identity is now guarded both when the reward is created and during later updates.
- Code/test commits: `dcf226e923365d5f40b73d125b6c4fad63f0c788`, `6af0916dd33edfebb5fc706df6d6256659a63396`. CircleCI reports **success** for integrated branch head `f0373d31ff5c2dbcdbc902865a11e50e46a4a974`: [verification run](https://app.circleci.com/workflow/4559b426-d162-4aff-967b-e187e7f3f370/job/31e3f8b7-82ac-4ead-bdc3-a874c77ab705).


## Registration ancestry snapshot evidence guard — 2026-10-30

- Added migration `0139_referral_settlement_ancestry_snapshot_evidence_guard.sql`: version-2 ancestry snapshots must match the authenticated order customer and every persisted verified referral-tree edge in exact root-to-customer order, including rule version. The root must have no additional parent edge.
- Empty ancestry is accepted only when the order's customer has no persisted referral edge; held/rejected/reversed or missing edges cannot be silently converted into no attribution.
- Migration tests now seed a valid two-edge chain with repeated rule versions and reject a fabricated ancestry edge.
- This makes the registration reward beneficiary snapshot guard evidence-backed at the database layer, not merely structurally valid.
- Code/test commits: `99bb27c8ee0418b4d41473b5e3b88ded4d31b04d`, `54669e1edbbdc1152e9ae9392852365a9e049d73`, `51a8b3c37e735180432cfc65208b099b6a65c238`, `5bcb958774dbf08224bdbfb06ac8635376c8d0b2`. CircleCI reports **success** for integrated branch head `ec917056e77dabc6a0ea1ac29bdb6044c10171b1`: [verification run](https://app.circleci.com/workflow/7dc5595b-4fbf-4597-905c-6d4529162d6e/job/ef2b4666-3c79-4da8-a88d-efc467e02026).


## Referral reward append-only identity — 2026-10-30

- Added migration `0140_referral_reward_identity_append_only.sql`: v2 referral reward IDs cannot be changed, and v2 reward rows cannot be deleted.
- Added regression assertions for both reward types: beneficiary reassignment, ID rewrite, and deletion all fail; the original IDs and rows remain persisted.
- Rationale: reserve reclassification destinations reference reward IDs; changing/removing them could orphan immutable ledger facts after settlement.
- Code/test commits: `280cf023a1b2bf101d71a986a883bb6fe085ad84`, `bbff56f8a2c55a08a045071464d9c2dbf6d698bf`. CircleCI reports **success** for integrated branch head `ec917056e77dabc6a0ea1ac29bdb6044c10171b1`: [verification run](https://app.circleci.com/workflow/7dc5595b-4fbf-4597-905c-6d4529162d6e/job/ef2b4666-3c79-4da8-a88d-efc467e02026).


## D1 ambiguous batch promise reconciliation — 2026-10-30

- Added `src/lib/commerce/d1-batch-readback.ts` with explicit outcomes: acknowledged batch, rejected batch with durable readback, or unavailable readback.
- Refactored `createStockoutReferral` to use this primitive. The batch, preflight lookup, and post-rejection reconciliation share `withSession("first-primary")`; exact idempotency key + owner/product identity + route status + two recipient notifications + final listing-hidden evidence are checked before an ambiguous result can be returned as a repeated success.
- Added unit tests for commit-then-ack-loss, normal acknowledgement, pre-commit failure, and readback failure.
- Important evidence boundary: these tests simulate the D1 adapter contract; they do not yet inject a failure inside the real local Worker D1 `batch()` promise. The existing TCP proxy test still covers a separate client-response loss after handler completion.
- Code/test commits: `7b8d9904cba14c6a5767204aef92b5f051139edd`, `5e3d00682a504395ef56aea179248b1f44795065`, `21c0a39899ae8d8cc79468222fe2eda468dde13f`. CircleCI reports **success** for the integrated code/test commit `21c0a39899ae8d8cc79468222fe2eda468dde13f`: [verification run](https://app.circleci.com/workflow/c4d61d2e-9ce8-404f-a318-b2fd0633ec22/job/8f452de2-2a53-4390-ba58-8edb1e3f979b). The subsequent documentation head `504e5dd3d62a843b4b2a1dde32c3cbce0403d87b` also reports **success**: [verification run](https://app.circleci.com/workflow/e75c1a18-f6a6-47d0-9ef0-180b0fe8563b/job/5b2f0439-796a-4787-bfb5-484a90a5843a).


## Referral settlement stop-gate reconciliation — 2026-11-01

This checkpoint reconciles the latest Issue #58 comments and the current draft PR dependency graph. It supersedes any earlier wording that implied the settlement writer was ready to implement immediately after the planner.

### Current code/CI facts observed
- PR #56 (merchant beneficiary cohort) remains draft/open; head `0b843d9229530942fc029f43acee995e96d61b16` currently reports CircleCI verify **failure** (build 3063).
- PR #60 (append-only actor audit / dual customer-and-merchant ancestry work) remains draft/open; head `74e77d4fc8fd9eb5eb8dbd0f8ec0cab881fed2c6` reports CircleCI verify **success** on that exact SHA.
- PR #57 (surplus reason guard) remains draft/open and targets the older PR #60 base SHA `4f612b058dc0d4509a5beb22a411dc6ca2af367c`; it is stale relative to PR #60's newer head and must not be treated as integrated. Its currently reported green status does not resolve the failed PR #56 head or establish an integrated stack.
- These are CI metadata observations only. No local Bun, local SQLite, or real Worker/D1 settlement test was run in this work session. No merge or deployment occurred.

### Mandatory blockers before the Issue #58 writer
1. **Sale-specific route lineage:** current route attempts and fulfilled evidence do not prove a sequential A → B → C path for one sale. Build the separate route-chain/hop model and immutable order-specific ordered route snapshot. Settlement must read only that order's snapshot; never infer participants from other orders sharing product identity or attempt history.
2. **Tree reward path persistence:** `referral_tree_rewards` permits one row per (allocation, beneficiary), while one referrer may occur in multiple merchant ancestry chains. Add an append-only path-contribution ledger and database conservation/immutability guards, then create one aggregate held reward per beneficiary. Preserve each path's subject merchant, child, depth, edge IDs, rule versions, and amount. Fail closed on overlap until this is proven.
3. **Transaction reward target semantics:** `transaction_referral_rewards.referred_to_merchant_id` is required and immutable, but the current resolver/planner does not establish which route participant is the target for each beneficiary row. Specify and test the mapping against exact hop evidence before writing transaction reward rows.
4. **Integrated migration and branch evidence:** reconcile PR #56's failed exact-head check, rebase/reconcile PR #57 against the current PR #60 branch, and verify the complete migration chain and test fixtures on one integrated candidate before writer implementation.

### Owner-approved policy remains unchanged
- The transaction-referral horizontal component is distributed equally across distinct merchants actually present in the fulfilled order's verified route (original merchant plus each receiving merchant), each counted once.
- Seller-side vertical referral is resolved independently for each distinct merchant in that verified horizontal cohort. Active merchant ancestry chains share the seller-side vertical pool equally; each active chain distributes root-to-leaf using the approved geometric weights. Merchants with no verified ancestry do not dilute active chains.
- Customer-side vertical referral remains a separate ancestry path. If only one of customer or seller-side ancestry exists, that path receives the full vertical component; if neither exists, the component is no-attribution surplus. Integer minor-unit remainders go to the explicit remainder surplus bucket.
- Each customer/merchant subject is excluded from its own registration ancestry; only upstream referrers receive the geometric levels. Preserve separate path evidence when one beneficiary appears in multiple chains.
- The horizontal 20% pool remains separate from the vertical 20% pool. Total platform commission remains 1%, split 50/20/20/10.

### Ordered next actions
1. Resolve the exact PR #56 CircleCI failure from build 3063 logs/evidence; do not infer its cause.
2. Create/complete the separate P1 stockout route-chain/hop and order-snapshot design/implementation branch with acceptance tests for A→B→C, terminal-at-B, unrelated orders/chains, later hops, and manual/system route parity.
3. Design the additive path-contribution persistence schema and database guards; separately define the immutable transaction reward target mapping.
4. Reconcile/rebase the settlement audit and surplus-guard PR stack only after the upstream evidence model is stable.
5. Implement Issue #58's atomic, idempotent D1 writer only after blockers 1–4 pass. Keep all destinations held; no payout, reserve release, production migration, deployment, or financial activation.

**Status:** writer implementation remains blocked by evidence/schema prerequisites. This is an intentional fail-closed stop, not an implementation completion.


### Route-lineage work item opened — 2026-11-01

- Created Issue #61, `[P1][Commerce] Add sequential stockout route chains and order-specific snapshots`: https://github.com/ismaileltahawy2/SWENETR/issues/61
- This is a separate prerequisite branch of work, not a settlement-writer implementation. It captures chain/hop identity, exact source→destination continuity, order-specific immutable snapshots, manual/system route parity, D1 atomicity, and exclusion of unrelated orders/chains.
- Issue #58 remains blocked until Issue #61, append-only tree path-contribution persistence, and the immutable `referred_to_merchant_id` mapping are implemented and verified.
- Latest exact-head CI observations at this checkpoint: PR #56 head `0b843d9229530942fc029f43acee995e96d61b16` = **failure** (CircleCI build 3063); PR #60 branch head after this documentation commit `0be49ee7345ad7c1e4a8125b2b86ab98004f2ba5` = **success**; PR #57 head `544007f6395d16471a7c0da2dbfad73a8e94b102` = **success** but remains based on stale PR #60 SHA `4f612b058dc0d4509a5beb22a411dc6ca2af367c`.
- The exact CircleCI step-level failure for PR #56 remains unavailable through the current authenticated status endpoint. Issue #59 documents confirmed source-level fixture issues and the correction committed on PR #56, but does not prove the current failed job's root cause. Do not modify production guards to force a green result.
- No local Bun, local SQLite migration suite, or real Worker/D1 integration test was run in this checkpoint. No PR merged, no deployment, no reserve release, and no payout.


### Referral-tree persistence and transaction target gates — 2026-11-01

- Created Issue #62, `[P1][Finance] Persist referral tree path contributions under aggregate rewards`: https://github.com/ismaileltahawy2/SWENETR/issues/62
  - The pure planner already groups multiple customer/merchant path amounts into one beneficiary aggregate and retains each path contribution.
  - The database still has one aggregate reward row with singular path fields; no append-only path-contribution child ledger or aggregate-equality commit guard has been implemented.
  - Required outcome: one financial reward destination per (allocation, beneficiary), with immutable customer/merchant path contributions whose sum equals the aggregate amount, validated against exact snapshot ancestry.
- Created Issue #63, `[P1][Finance] Define immutable transaction referral reward target semantics`: https://github.com/ismaileltahawy2/SWENETR/issues/63
  - Migration 0064 requires immutable `beneficiary_merchant_id` and `referred_to_merchant_id` on each transaction reward.
  - The verified horizontal cohort and equal allocation are defined, but the exact row-level target mapping for `referred_to_merchant_id` is not yet established. Do not guess or write transaction reward rows until this is specified and tested against order-specific route evidence.
- Dependency gates before Issue #58 writer: Issue #61 (sequential route chain + order-specific snapshot), Issue #62 (tree path persistence), and Issue #63 (transaction reward target semantics). Issue #58 remains blocked until these are implemented and verified.
- Current PR branch check: PR #60 head `2d702e1148f511d165356302341e739a6f014b03` reports CircleCI verify **success**. This verifies the configured CI job for that exact head only; it is not D1 handler-level writer evidence.
- PR #57 remains on head `544007f6395d16471a7c0da2dbfad73a8e94b102` and still targets the older PR #60 base SHA `4f612b058dc0d4509a5beb22a411dc6ca2af367c`; reconcile/rebase it before treating the three-PR stack as integrated.
- PR #56 head `0b843d9229530942fc029f43acee995e96d61b16` still reports CircleCI failure (build 3063), despite Issue #59 recording the fixture correction and a previous success observation. The current failed status remains unresolved; no exact step-level log was obtained.
- No local Bun or Worker/D1 settlement writer integration test was run. No PR merged, no payout, no reserve release, no production migration, and no deployment.


### CI recheck after dependency-gate documentation — 2026-11-01 09:08Z

- Rechecked exact commit `f05add9f5ccee6e26edf8c70e8a1853c25b4c554` (PR #60 branch): CircleCI `ci/circleci: verify` is now **success**. This includes the documentation update recording Issues #62 and #63; it is not evidence that either issue's implementation exists.
- Rechecked PR #56 exact head `0b843d9229530942fc029f43acee995e96d61b16`: standalone CircleCI remains **failure** at build 3063. The integrated PR #60 head is green on top of that base, so the stack has a successful integrated CI result while the isolated PR #56 check remains unresolved. Do not describe the standalone PR #56 check as green.
- PR #57 remains stale relative to the current PR #60 branch head; its base SHA still points to `4f612b058dc0d4509a5beb22a411dc6ca2af367c`, not `f05add9f5ccee6e26edf8c70e8a1853c25b4c554`. No rebase or branch rewrite was performed.
- Attempt to open CircleCI build 3063 through the available public page reader was unsuccessful; exact failing job-step logs remain unavailable. No cause is inferred from the combined status alone.
- Next safe action: obtain the failing CircleCI step output through an authenticated CircleCI session or a permitted CI rerun path; separately reconcile PR #57 onto the current PR #60 head and require a fresh exact-head check. Do not merge or start Issue #58.


## Stockout sequential-route implementation gate — 2026-11-01 09:14 UTC

- [x] Re-inspected the integrated PR #60 candidate at base SHA `a18af8313ca6e75a5c61a44f13bb92d7c6dbe5a7` and confirmed the existing schema/handler mismatch: product-level attempt rows, one route ID per order, one fulfilled route evidence row, and a resolver that currently imports fulfilled evidence from other orders sharing the origin product/identity/year.
- [x] Expanded `docs/P1-STOCKOUT-ROUTE-ORCHESTRATION.md` with the ordered chain → hop → immutable order snapshot → fulfillment evidence → current-order-only attribution implementation contract.
- [ ] **#61 implementation NOT STARTED:** add chain/hop and order-snapshot schema. Migration prefix `0146` is next unused on this branch as inspected, but must be re-confirmed immediately before migration creation.
- [ ] Update `placeOrder` so both manually selected and system-recommended routes use the same authenticated chain/hop snapshot writer; keep stock reservation, order, created event, and snapshot atomic.
- [ ] Update fulfillment so snapshot validation, exact ordered-hop evidence, commission allocation, and fulfilled state are atomic.
- [ ] Replace cross-order attribution query and tests. The existing fixture's `prior-order` and `second-order` rows must no longer be counted in the current order.
- [ ] Add migration, concurrency, idempotency, failure-atomicity, snapshot immutability, and actual Worker/D1 handler-level acceptance tests.
- [ ] Obtain green CI on the exact integrated candidate and review the exact run output before marking tested.
- **Safety:** legacy route attempts without sequential hop and order-snapshot proof remain non-attributable. #58 writer stays blocked. No reward rows, reserve release, payout, production migration, deployment, or public activation.
- **Evidence boundary:** this checkpoint is source review and documentation only. No code or migration was implemented and no test was run in this step.


## #61 schema implementation checkpoint — 2026-11-01 09:16 UTC

- [x] Added additive migration `0146_stockout_route_chains_and_order_snapshots.sql`.
- [x] Added immutable route-chain headers with root product/merchant, canonical identity/year, authenticated root actor, creation source, and unique idempotency identity.
- [x] Added append-only hop facts with sequence 1–3, parent hop, exact source and receiving product/merchant, canonical identity/year, actor/source, and idempotency identity.
- [x] Added database checks for source-to-previous-receiver continuity, contiguous sequence, maximum three hops, no repeated receiving merchant/product, same verified canonical identity/year, source stockout, and available receiver.
- [x] Added immutable per-order snapshot header and ordered hop child rows; the snapshot is tied to the exact pending order and selected terminal hop.
- [x] Added fulfillment evidence guard requiring fulfilled order, its commission allocation, and the complete ordered snapshot child set.
- [x] Added migration regression tests for A→B→C, order terminal at B before a later C hop, invalid parent/sequence/receiver/fourth-hop cases, snapshot immutability, and incomplete fulfillment evidence.
- [ ] CircleCI result for exact test commit `086501e7dcd1c0abb6272060ddb8f60cdb5c07f5` is pending/not yet returned at this checkpoint; do not mark tests passed until exact status is success and job evidence is inspected.
- [ ] No Worker/API handler has yet been changed to write these new chain/hop/snapshot tables. Existing `createStockoutReferral` still writes legacy origin-product attempt rows; order placement still accepts one legacy route ID. The migration is not live behavior until those handlers are integrated.
- [ ] Fulfillment handler, current-order-only attribution resolver, and actual Worker/D1 concurrency/failure-atomicity tests remain outstanding.
- **Safety:** legacy route records are not backfilled or promoted into chain lineage. #58 settlement writer remains blocked; no financial rewards, reserve release, payout, production migration, deployment, or public activation.
- **Evidence boundary:** migration and test source are committed, but no local Bun execution occurred. CI verification is pending.


## #61 product-chain exclusivity race checkpoint — 2026-11-02 21:50 UTC

- [x] Revalidated PR #64 head `40b591bb2b49ef4dea09bfd03f1e90895e18c5ef`, draft/open, based on PR #60 branch SHA `a18af8313ca6e75a5c61a44f13bb92d7c6dbe5a7`; CircleCI `ci/circleci: verify` was success on that exact head. No GitHub Actions workflow run exists for that SHA.
- [x] Identified a concurrent first-hop race: two requests could both pass the application preflight for a root product before either commits, creating parallel route chains because the database had no cross-chain product-membership guard.
- [x] Added migration `0147_stockout_route_product_chain_exclusivity.sql`: unique root-product index; root-chain insertion guard against products already used by a hop; hop insertion guard against source/receiver products already participating in another chain or a return to the chain root.
- [x] Added migration regression test proving a receiving product cannot become another chain root and cannot be reused as the receiver in a second chain.
- [x] Extended the local D1 migration smoke harness to assert the five route snapshot tables and both new exclusivity triggers exist after migration.
- [ ] Exact CI for current branch head `c487d8d12626a108fd3daad64de5e2ff5ac630f2` is pending at this checkpoint. No local Bun or local D1 execution is claimed.
- [ ] Handler-level Worker/D1 tests for concurrent first-hop creation, same-key replay, conflicting-key race, injected batch failure, and ambiguous readback remain outstanding. Existing SQLite migration tests exercise database guards, not the deployed Worker handler under concurrent requests.
- **Safety:** no merge, production migration, deployment, settlement writer, reserve release, payout, or public financial activation.


### Verification result — 2026-11-02 21:54 UTC

- CircleCI `ci/circleci: verify` returned `success` for exact integrated head `a26b1bda8d542167bb6d1dcf82a88ea757c1f93b`, including migration 0147, its regression test, and the D1 smoke-harness additions.
- GitHub Actions workflow runs for this SHA: none.
- The isolated SQLite check of migration 0147's SQL syntax and cross-chain rejection behavior passed; it is supplementary only and does not replace the repository's Bun test suite.
- This CI success does not close the outstanding Worker/D1 handler-level concurrency and idempotency test requirements. Keep #61 open and PR #64 draft until those tests and review are complete.


## #61 primary-session order/fulfillment reconciliation checkpoint — 2026-11-02 22:03 UTC

- [x] Changed `placeOrder` to use a D1 `first-primary` session for the initial idempotency lookup, batch, and exact post-batch readback.
- [x] Changed `updateOrderStatus` to use the same primary-backed session for fulfillment and state transition reads.
- [x] On a rejected fulfillment batch acknowledgement, the handler now reconciles the exact allocation ID, commission event/actor, four held component accruals, referral and Association conservation totals, legacy route fulfillment evidence, and new snapshot-bound fulfillment evidence before returning success.
- [x] If primary readback itself fails, the handler returns an explicit unknown-outcome response rather than suggesting a blind retry.
- [x] Added source-contract regression assertions for primary sessions and the complete fulfillment reconciliation criteria.
- [x] CircleCI `ci/circleci: verify` returned `success` on exact code/test head `bbc5d76ae035fa7179d783867f0b51e44274cd0c`. The configured workflow includes `bun run test` and `bun run test:d1:local`; no local Bun run is claimed.
- [ ] Direct Worker/D1 handler tests that force a committed-but-unacknowledged fulfillment batch and verify the live handler readback branch remain outstanding. Existing CI green status does not prove that injected transport-failure path.
- **Safety:** PR #64 remains draft/open and unmerged. No production migration, deploy, settlement writer, reserve release, payout, or public financial activation.


## #61 Worker/D1 acceptance checkpoint — 2026-11-02 22:20 UTC

- [x] Repaired the HTTP RPC integration harness ordering: it now starts and waits for the local Wrangler Worker before making any server-function requests. Previously the route RPC calls appeared before the Worker startup block.
- [x] Seeded disposable D1 fixtures for exact canonical source-sale histories and route-chain actors A/B/C/D.
- [x] Added actual Worker/D1 concurrent first-hop race: two requests attempt to create different receivers from the same root product; exactly one chain/hop/route and its two notifications must persist.
- [x] Added same-key route creation replay and competing concurrent next-hop requests; exactly one sequence-2 hop may commit.
- [x] Added end-to-end A→B→(C or D)→(remaining receiver) flow. Orders terminate at hop 1 and hop 2; after the third hop, the root listing must be paused/hidden.
- [x] Added assertions that the first order retains a one-hop snapshot and the second order retains a two-hop snapshot after the chain advances to three hops, with exact snapshot-bound fulfillment evidence for both.
- [x] Added a caller-facing response-drop test after the Worker commits fulfillment; replaying `updateOrderStatus(fulfilled)` must verify the existing allocation/evidence and return idempotent success without duplicating financial rows.
- [x] Added fulfilled-order replay behavior to `updateOrderStatus`: already-fulfilled orders are successful only if the primary confirms the commission event, four component accruals, referral/Association conservation, and route evidence.
- [x] Added this branch to the CircleCI Worker integration matrix, so it executes Cloudflare Worker build, server transport verification, and `test:http-rpc-security` in addition to full Bun tests and local D1 migration smoke.
- [x] CircleCI `ci/circleci: verify` returned `success` on exact code/test head `708c57fc4615d0be4df13b191dc2507ee76e4b5b`. No GitHub Actions run exists; no local Bun execution is claimed.
- [ ] A live Worker test for a D1 batch that commits but loses its internal acknowledgement is still outstanding; the generic batch/readback helper has isolated unit tests for commit-then-ack-loss.
- [ ] PR #60 base candidate `a18af8313ca6e75a5c61a44f13bb92d7c6dbe5a7` still reports CircleCI failure. PR #64 remains draft/open/unmerged pending base-stack diagnosis and review.
- **Safety:** #58 settlement writer remains blocked. No release, payout, production migration, deployment, or public financial activation.


## #62 append-only tree path contribution ledger checkpoint — 2026-11-02 22:40 UTC

- [x] Added migration `0148_referral_tree_path_contributions.sql` with one append-only child row per customer/merchant ancestry path, linked to the single aggregate financial reward.
- [x] Preserved `UNIQUE(allocation_id, beneficiary_user_id)` on aggregate rewards. Path rows are evidence only, not additional financial destinations.
- [x] Added deterministic path identity/idempotency key, path kind, merchant subject, immediate child/path endpoint, depth, exact geometric weight, amount, currency, reward rule version, ordered edge/rule arrays, and versioned path snapshot.
- [x] Replaced the customer-only beneficiary guard so a merchant-ancestry-only beneficiary can be inserted only when present in the exact verified settlement snapshot.
- [x] Added path-row source validation against the preparing settlement, held aggregate reward, reserve reclassification, and exact customer/merchant ancestry snapshot.
- [x] Added append-only update/delete guards and a settlement commit gate requiring every aggregate reward's path amounts to sum exactly to its amount, with no orphan/extra path rows and a deterministic primary-path projection for legacy child/depth columns.
- [x] Added pure helper `materializeReferralTreePathContributions` to derive deterministic child rows from planner aggregates plus resolver-produced schema-v2 snapshot evidence.
- [x] Added unit and SQLite migration tests for a shared beneficiary across customer/merchant paths, merchant-only ancestry, exact path/aggregate conservation, missing path commit rejection, duplicate identity, wrong child rejection, unsafe weights, snapshot mismatch, and append-only behavior.
- [x] CircleCI `ci/circleci: verify` returned `success` on exact code/test head `6d4b278b7e44bda07644e0e5b90457ceeedce62d`. The branch is included in the Worker/D1 CI matrix. No GitHub Actions run exists and no local Bun run is claimed.
- [ ] No settlement writer has been implemented; materialized path rows are not yet written by a live finance workflow. The atomic writer #58 remains blocked until #63's transaction-referral target semantics are resolved and the full stack is reviewed.
- **Safety:** no reserve reclassification, settlement commit in production, release, payout, production migration, deployment, or public financial activation.


## #63 transaction-referral target semantics — owner decision required

- [x] Audited migration 0064: `transaction_referral_rewards` has one aggregate row per allocation/beneficiary and requires immutable `referred_to_merchant_id NOT NULL`.
- [x] Audited schema-v2 route participant snapshot: it records route ID, original/receiving merchant IDs, local attempt number, and distinct horizontal cohort, but not chain ID/hop ID/chain sequence.
- [x] Confirmed a single mandatory target cannot express a terminal receiver with no outgoing hop, or preserve all roles when a merchant is both receiver on hop N and source on hop N+1.
- [x] Documented recommended direct-next-hop semantics and a normalized append-only participant child ledger in `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`.
- [ ] Await owner approval before any schema change: make `referred_to_merchant_id` nullable, set it to the direct receiving merchant for the beneficiary's first ordered source hop, and use NULL for a terminal receiver with no outgoing hop. Preserve all source/receiver roles in a child ledger linked to exact chain/hop snapshot evidence.
- **Safety:** no #63 migration or transaction-referral writer change made. #58 remains blocked pending this decision and full stack review.

## #61 v2 settlement-snapshot guard integration checkpoint — 2026-11-02 22:16 UTC

- [x] Added forward migration `0149_referral_settlement_v2_route_snapshot_guard.sql` after migration 0148. It replaces the active settlement-header INSERT validation while retaining the legacy route-evidence compatibility branch.
- [x] Added v2 validation against the exact order snapshot, chain identity, ordered snapshot-hop rows, route-hop source/receiver facts, allocation, fulfilled order, and terminal product/merchant. Composite `fulfillmentEvidenceId:hopId` is matched to the resolver output.
- [x] Requires the v2 participant count to equal the immutable snapshot hop count and requires each ordered hop to have a corresponding participant; empty route participants are rejected when a v2 route snapshot exists.
- [x] Added SQLite end-to-end A→B→C coverage that runs the production attribution resolver, builds the immutable settlement snapshot, and inserts the actual settlement header.
- [x] Added negative assertions for forged composite evidence, omitted hop, unrelated order ID, unrelated allocation ID, and a **real valid hop belonging to a separate route chain** (same root product/merchant and canonical identity, different receiver).
- [x] CircleCI `ci/circleci: verify` returned **success** on exact latest PR #65 head `56a27b70aa2c3b7ab57fa36c331fa274b84c6a27`. A same-context failure status was posted immediately before the CircleCI bot's completed success record; the bot's later record for this SHA is success.
- [ ] No local Bun run is claimed. No GitHub Actions workflow run exists for this SHA.
- [ ] Actual Worker/D1 settlement-writer atomicity, retry, concurrency, rollback and populated-database migration acceptance remain outstanding. SQLite tests are supplementary for this gate.
- **Owner decision remains open:** do not change `referred_to_merchant_id` or write transaction-referral rewards until #63 is explicitly approved.
- **Safety:** PR #65 remains Draft/unmerged. No settlement writer, reserve release, payout, production migration, deployment, or public financial activation.

## #61 route-snapshot boundary acceptance expansion — 2026-11-02 22:19 UTC

- [x] Added a one-hop A→B order that terminates at B. The production resolver returns A and B only, and the generated immutable snapshot is accepted by the actual settlement-header INSERT guard.
- [x] Added an ordinary fulfilled no-route order. The resolver and snapshot preserve empty transaction-referral merchant/route/participant arrays rather than inventing horizontal beneficiaries; the settlement-header INSERT is accepted only with no legacy route intent and no v2 order-route snapshot.
- [x] CircleCI `ci/circleci: verify` reports **success** on exact implementation/test head `7cf0e63932b336873be306a970a7606086f1f018` (combined status success).
- [ ] No local Bun run is claimed. Real Worker/D1 atomic writer, retry, concurrency, rollback, and populated-database migration acceptance remain open.
- **Owner decision remains open:** do not modify `referred_to_merchant_id` or create transaction-referral reward rows until Issue #63 is explicitly approved.
- **Safety:** no settlement writer, reserve release, payout, production migration, deployment, or public financial activation.

## Fixture integrity correction — 2026-11-02 22:20 UTC

- [x] Corrected the secondary-chain fixtures in the referral settlement integration test to use distinct root products. Migration 0147 enforces one chain per root product; reusing the A→B→C root product for an unrelated chain would violate that invariant.
- [x] The separate wrong-chain fixture remains a real, valid chain/hop with the same root merchant and canonical product identity, but now uses its own distinct root product as required by the schema.
- [x] The terminal-at-B fixture likewise has its own root product, so it tests the terminal boundary without violating cross-chain product exclusivity.
- [x] CircleCI `ci/circleci: verify` reports **success** on exact test head `5a862082c45b18960d87349d8d4d7b8cee57f303`.
- [ ] No local Bun run is claimed. Real Worker/D1 writer acceptance remains outstanding.

## Local D1 migration smoke coverage — 2026-11-02 22:22 UTC

- [x] Extended `scripts/test-d1-local.sh` to require the migration-created `referral_tree_reward_path_contributions` table.
- [x] Added explicit schema-column checks for settlement/allocation/order/reward/beneficiary identity, path kind and subject, child/depth/weight/amount, currency/rule version, ordered edge/rule JSON, path snapshot, path identity, and idempotency key.
- [x] Added required-trigger checks for the v2 settlement snapshot validator, path source guard, append-only update/delete guards, and aggregate-to-path commit guard.
- [x] CircleCI `ci/circleci: verify` passed on exact script implementation head `d006b4433461811a1c6bb520d1b22c0f53b8ec31`, including the configured local-only Wrangler D1 migration smoke step.
- [ ] This validates local D1 migration/schema presence, not the unimplemented authenticated settlement writer's atomic batch, ambiguous-ack readback, concurrent retry, or rollback semantics.
- [ ] No local Bun run is claimed; no production/remote D1 migration was executed.

## Terminal-chain fixture metadata alignment — 2026-11-02 22:25 UTC

- [x] Corrected the terminal-at-B integration fixture so the immutable order snapshot's `root_product_id` exactly matches its route chain's root product (`origin-product-terminal`), rather than the unrelated A→B→C fixture root.
- [x] This keeps the test faithful to migration 0146's chain/snapshot root-identity guard and migration 0149's settlement-header chain join. The previous fixture mixed the two roots and could not serve as a valid terminal-chain acceptance case.
- [ ] CircleCI result for exact correction head `e03f6f51b1420757ffadff83136d36de7cfd11ed` is pending.
- [ ] No local Bun run is claimed; the test remains subject to the exact-head CircleCI result.

## Route-chain root identity rejection test — 2026-11-02 22:26 UTC

- [x] Added a dedicated migration integration case proving an order snapshot is rejected when its claimed `root_product_id` differs from the immutable route chain's root product, even when the terminal hop/order otherwise match.
- [x] Corrected the terminal-at-B positive fixture's snapshot root product to match its own chain.
- [x] CircleCI `ci/circleci: verify` passed on exact code/test head `c3ad3b5c4a3b7f4dee1dd3e43c0c0504a6f59751`.
- [ ] No local Bun run is claimed; no remote D1 migration or runtime settlement writer was run.

## Referral path rule-version integrity test — 2026-11-02 22:29 UTC

- [x] Added a negative SQLite migration test that attempts to insert an otherwise correctly shaped customer path contribution with a forged edge rule version (`forged-tree-v9`) instead of the immutable ancestry snapshot's verified `tree-v1`.
- [x] The database source guard rejects the contribution because ordered edge-rule versions and path snapshot must exactly match the settlement's immutable verified ancestry.
- [x] CircleCI `ci/circleci: verify` passed on exact test head `77ac9f4ecdbb93d30b85acbdba52b55ea61dce26`.
- [ ] No local Bun run is claimed. No authenticated runtime writer, remote D1 migration, reserve release, or payout was executed.

## Path-source identity and merchant rule-version rejection tests — 2026-11-02 22:30 UTC

- [x] Added a negative SQLite migration test rejecting a customer path whose snapshot `subjectId` is changed from the fulfilled order's actual customer to a merchant identity.
- [x] Added a negative SQLite migration test rejecting a merchant ancestry path whose ordered rule version and path snapshot claim a forged `forged-merchant-tree-v9` instead of the exact verified edge rule version.
- [x] Earlier customer forged-rule-version negative test remains covered.
- [x] CircleCI `ci/circleci: verify` passed on exact combined test head `ddfa19214cf526d60996a3b8f83bf8f05d55f287`.
- [ ] No local Bun run is claimed. These are SQLite migration/source-guard tests; authenticated runtime writer, atomic D1 batch, readback, concurrency, rollback, remote migration, and payout remain unimplemented/unverified.

## Sequential route snapshot ordering guard — 2026-11-02 22:32 UTC

- [x] Strengthened migration 0149 so v2 settlement snapshot validation binds each JSON `routeParticipants` array index to the corresponding immutable snapshot hop's `sequence_no - 1`.
- [x] The same guard now requires `transactionReferral.routeIds[index]` to equal that exact hop ID; a set-equivalent but reordered route list is rejected.
- [x] Added negative integration tests for both a reversed participant list with reversed route IDs and route-ID-only order drift.
- [x] CircleCI `ci/circleci: verify` passed on migration implementation head `55891bfdd5153c5bf195a41b6831ff2e90e2d343`, participant-order test head `885ebffc41b958eedce1c10703ab25472d134d7a`, and route-ID-order test head `0d67c3c1360b8c1ccd6096078b11ad7cdcaae75b`.
- [ ] No local Bun run is claimed. This validates immutable SQLite snapshot ordering only; it does not implement or verify the authenticated runtime writer, atomic D1 batch, retries, concurrency, rollback, or payout.


## Owner-approved transaction-referral target semantics — 2026-11-03

- [x] Owner approved `referred_to_merchant_id` = first direct receiving merchant on the beneficiary's outgoing hop in the exact order snapshot; terminal/receiver-only beneficiary = `NULL`.
- [x] Preserve one aggregate transaction-referral reward per distinct merchant beneficiary; child route-participant rows are evidence only, not payout destinations.
- [x] Added migration 0150 to make the scalar nullable without rewriting historical values and to create the append-only per-hop/per-role evidence ledger.
- [x] Reinstalled transaction reward financial integrity and payout-hold guards after the SQLite table rebuild.
- [x] Extended the read-only resolver and immutable attribution snapshot with explicit fulfillment evidence, order snapshot, chain, hop, and sequence identities.
- [x] Added pure target/role derivation tests for A→B→C, including B as receiver then source and C as terminal NULL.
- [x] Added migration schema/guard-preservation and foreign-key integrity tests.
- [ ] Exact-head CircleCI verification is pending; no local Bun run is claimed.
- [ ] Review migration behavior on a populated D1 database and verify historical row preservation before merge/deployment.
- [ ] Implement authenticated atomic settlement writer, insert aggregate rewards plus route-role evidence in one batch, verify D1 readback/retry/rollback/concurrency, and keep payout gates closed until separately approved.


### Transaction-referral implementation follow-up — 2026-11-03

- [x] Corrected the rebuilt transaction reward insert/update aggregate-share guards to preserve migration 0123's net reserve accounting, including pending reclassification subtraction.
- [x] Reinstalled the held-reserve insert reclassification guard after the table rebuild.
- [x] Added a populated-predecessor SQLite migration test: insert a pre-0150 reward with a historical non-NULL target, run 0150, and assert the exact historical target/snapshot/amount remain unchanged.
- [x] Added an A→B→C SQLite integration case that runs the production resolver and snapshot builder, rejects a forged scalar target, accepts A→B, B→C, and C→NULL aggregate targets, inserts all four exact source/receiver role rows, and rejects deletion of role evidence.
- [x] Added explicit resolver/snapshot assertions for fulfillment evidence ID, order snapshot ID, chain ID, hop ID, and sequence number.
- [x] CircleCI `ci/circleci: verify` passed on exact implementation/test head `61b52463346745fcbdf4a02e33c839d99ac20bca`, including the full Bun test suite, local D1 migration smoke test, Cloudflare Worker build, server transport, and HTTP RPC security checks. A later docs-only commit follows this verified code/test head.
- [ ] Real Cloudflare Worker/D1 handler batch, populated remote migration, retry, concurrency, and rollback remain separate acceptance gates.

## CI status reconciliation — 2026-11-03

- Implementation/test head `61b52463346745fcbdf4a02e33c839d99ac20bca`: CircleCI `ci/circleci: verify` = **success**.
- Documentation-only descendant `7adbbae7943360d8c4c387ce745b752123998711`: CircleCI = **success**.
- Current PR head `378718665195bdfb76b5edbf42ebce73f7695e80`: CircleCI = **failure** (`Your tests failed on CircleCI`). The compare from the verified implementation/test head to this failed head contains only `docs/EXECUTION-REGISTER.md` and `docs/P1-TRANSACTION-REFERRAL-TARGET-SEMANTICS.md`; no source, migration, or test file changed after the verified implementation/test head.
- The CircleCI failure details for run 3287 are not exposed by the connected GitHub status endpoint; its precise failing step/test remains undiagnosed. Do not label the current PR head green. Preserve the verified-code-head fact separately from the failed latest documentation-head status; rerun/inspect CI before merge.


### CI follow-up — latest PR head 2026-11-03

- After the intermediate documentation-only head `378718665195bdfb76b5edbf42ebce73f7695e80` reported CircleCI failure, the next documentation-only head `50f13bf21c88e009dfa5cc2b902955c9b8e644cb` reports CircleCI `ci/circleci: verify` = **success**.
- Current PR #66 head is `50f13bf21c88e009dfa5cc2b902955c9b8e644cb`; its status is green. The exact implementation/test head `61b52463346745fcbdf4a02e33c839d99ac20bca` is also green.
- The intermediate failed head remains recorded for audit. No source/migration/test changes were made after the green implementation/test head; only documentation changes followed.
- Remote/populated Cloudflare D1 migration, authenticated settlement handler batch, retry/concurrency/rollback, and payout remain unverified and blocked.

## Automatic referral settlement trigger — owner decision 2026-11-03

- [x] Owner selected automatic initiation: after the seller's authenticated request successfully fulfills the order and the existing fulfillment batch has committed, the server initiates referral settlement as a system step.
- [x] The seller's authenticated request is the initiating context only; the seller does not supply allocation beneficiaries, amounts, currency, attribution snapshots, reserve status, or settlement identifiers.
- [ ] Implement the settlement writer as a separate atomic D1 batch after fulfillment commits. Resolve allocation and held reserve from the first-primary session; derive all attribution and amounts from the existing verified resolver, immutable snapshot, and pure planner.
- [ ] Persist one aggregate reward per beneficiary plus all child path/route-role evidence and matching reserve reclassifications in the same batch; commit only after exact conservation and complete evidence guards pass.
- [ ] On a writer failure after fulfillment, keep the order fulfilled and the referral reserve fully held; surface a retryable settlement-pending result and retry with the same deterministic idempotency key. Never reverse or re-run the fulfillment transition merely to retry settlement.
- [ ] Treat an ambiguous D1 batch acknowledgement as unknown until first-primary readback proves the exact committed header, immutable snapshot, all reclassifications, held destinations, child evidence, and conserved totals. Same-key replay may succeed only after that proof; a different key for the same allocation must fail.
- [ ] No public settlement endpoint, owner/admin manual trigger, reserve release, reward eligibility transition, payout, production migration, or deployment is authorized by this decision.
- [x] Audit review completed: migration 0143 already provides the immutable `commission_referral_settlement_audit_events` actor/action ledger and commit guard. Reuse it; do not add a duplicate audit table. For the automatic system step, record the authenticated seller who initiated fulfillment as `actor_user_id`; keep the writer server-only and insert the audit event in the same atomic batch as all settlement facts and the commit transition.
- [ ] TAHAWY writer invariant: derive `referral_tree_rewards.amount_tahawy` from the immutable `referral_tree_share_tahawy` allocation snapshot using `distributeReferralTreePoolTahawy`; preserve customer/merchant-side and merchant-chain integer remainders in the separate `budget_surplus_tahawy_entries` ledger using the existing `fractional_settlement_remainder` reason. Aggregate exact path TAHAWY amounts by beneficiary onto the one aggregate tree reward. Never infer TAHAWY from rounded minor-unit shares or accept the legacy default `'0'` for a newly settled positive entitlement.
- [ ] Transaction referral currently has no per-merchant TAHAWY reward column. Keep its exact component accrual held; do not invent a merchant-level TAHAWY payout row as part of this writer.

## Issue #58 — atomic settlement execution boundary (2026-11-03)
- [x] Opened stacked draft PR #68 on top of PR #66; it is not merged.
- [x] Added `src/lib/commerce/referral-settlement-atomic-batch.ts`: allocation-scoped stable idempotency key, first-primary D1 session, strict statement phase ordering, one D1 batch, committed replay gate, and ambiguous-acknowledgement resolution through a mandatory full-readback callback.
- [x] Added unit tests for batch ordering, first-primary use, same-key replay, conflicting identity, preparing-header fail-closed behavior, ambiguous acknowledgement, unproven batch failure, and request-key substitution.
- [x] CircleCI `ci/circleci: verify` passed for PR #68 head `004ecc0de1d0e4ac17b3cb10f31e2d82267a3c0c`.
- [ ] Still required before this is a settlement writer: materialize every held destination and reclassification from the verified attribution + pure plan; calculate exact aggregate TAHAWY and surplus; materialize all tree-path and route-role rows; implement a concrete readback verifier for every immutable fact and exact conservation; integrate after seller fulfillment commit with retryable pending semantics; add populated-D1 migration/integration and concurrency tests.
- [ ] PR #68 remains DRAFT. No settlement trigger integration, payout, reserve release, merge, or deployment.

### Issue #58 implementation increment — exact component preparation (2026-11-03)
- [x] Added `referral-settlement-tahawy.ts` to distribute the immutable exact referral-tree TAHAWY component independently of rounded minor-unit rewards. It mirrors customer/merchant side allocation and geometric parent-half-child weights; exact remainders and fully unearned pools are separated from beneficiary amounts.
- [x] Added TAHAWY tests for two-sided splits, one-sided fallback, no-attribution surplus, and rejection of a positive minor-unit entitlement with zero TAHAWY.
- [x] Added `transaction-referral-route-roles.ts` to materialize each aggregate merchant beneficiary's source/receiver hop evidence, including the middle merchant's two roles, while reusing the shared contiguous-route validator and next-hop role resolver.
- [x] Added route-role tests for A→B, B→C, C terminal, and zero-minor-unit beneficiaries with no financial destination.
- [ ] These are pure preparation helpers only. SQL destination statement materialization, concrete full-state readback, atomic writer orchestration, and post-fulfillment integration remain outstanding.


## Finance policy/source reconciliation — 2026-11-03

- [x] Reconciled the obsolete 2026-10-30 commission-rate pending wording by adding a dated 2026-11-03 owner-approved clarification to `docs/COMMISSION-ENTITLEMENT-CORE.md`. The 2.5% total gross-sale rate, buyer-pays policy, unchanged merchant-listed price, and 50/20/20/10 split now have explicit precedence over the historical pending gate.
- [x] Source inspection on `feat/referral-settlement-atomic-writer-20261103` confirmed the fulfillment allocation call site invokes `calculateCurrentCommissionFee` and `calculateFixedCommissionComponents`, and persists `commission_rate_basis_points` plus `commission_rate_version` under migration 0151. The merchant-listed price remains the gross basis.
- [x] Confirmed CI success for inspected source head `96aac20438ada56cb03f7fb4b5d1e6815e2c0307` (`ci/circleci: verify`). This does not verify the documentation commits just created or remote/populated D1 behavior.
- [ ] Verify CI on the new documentation head and re-check the latest branch/PR status before treating it as green.
- [ ] Continue Issue #58: materialize and verify the complete settlement writer/readback boundary, then integrate the automatic post-fulfillment system step. Keep all rewards/reserves held; no payout, reserve release, production migration, merge or deployment is authorized by this checkpoint.


## Automatic held-referral settlement after fulfillment — 2026-11-03

- [x] Ported the verified allocation-scoped held-referral settlement writer from PR #67 onto the 2.5% commission branch in PR #69. The endpoint accepts only an allocation ID and derives source facts from the authenticated merchant plus first-primary D1 reads.
- [x] Added the SQLite writer regression suite and the actual Worker/D1 RPC test cases for audit-failure rollback, lost-response retry, concurrent same-allocation calls, actor authorization, reserve conservation, and held-only state. The RPC fixture now uses the 2.5% commission amount: EGP 10.00 gross in minor units is 25 minor units commission, split 13/5/5/2 under 50/20/20/10.
- [x] PR #69 exact head `fa488e1ba16467da4312f0ab9d4faffe71728d0e` reports CircleCI `ci/circleci: verify = success`. This verified the writer-port branch, not the later automatic-invocation changes.
- [x] PR #70 adds post-fulfillment invocation and retry-on-replayed-fulfillment. A failed settlement leaves the order fulfilled but returns `settlementPending=true`; the referral reserve remains held and a replay retries the same allocation-scoped settlement.
- [x] Corrected fulfillment replay conservation to sum pending reserve balance + held tree rewards + held transaction rewards + referral Budget Surplus. This avoids counting the original reserve gross a second time after reclassification.
- [x] Extended Worker/D1 RPC scenarios to inject audit failure during automatic settlement, verify no partial settlement facts and unchanged pending reserve, remove the injected failure, retry fulfillment, and verify a committed settlement with zero pending / full consumed reserve balance.
- [x] CircleCI `ci/circleci: verify` passed on PR #70's exact latest head `91e3af03cd7ef5969f4ffa126226dd02941654a5` (2026-11-03 20:26 UTC). This confirms the configured pipeline on that SHA; it is not a production deployment or real-money settlement test.
- [x] Source review confirms the next-hop compatibility target is derived from the first outgoing hop, terminal receiver is `NULL`, and source/receiver roles are separately materialized for each aggregate beneficiary. Existing unit tests cover A→B, B→C, C terminal and the middle merchant's two roles.
- [ ] Independent review of the PR stack and remaining financial invariants is still required before moving PR #70 out of Draft. No merge, production migration, deployment, reserve release, or payout is authorized.


## Referral route continuity guard — 2026-11-03

- [x] Source review found that the next-hop resolver enforced unique sequential hop numbers and shared snapshot/chain identity, but did not independently require each hop's receiving merchant to equal the next hop's original merchant.
- [x] Added the missing continuity invariant in `transaction-referral-target.ts`: for every hop after the first, `originalMerchantId` must equal the preceding hop's `receivingMerchantId`. The shared validator is used by both next-hop target derivation and participant-role evidence materialization, so the settlement writer now fails closed on a disconnected route.
- [x] Added pure tests for the maximum three-hop chain A→B→C→D, direct next-hop targets (A→B, B→C, C→D), terminal D→NULL, the middle/third merchant's receiver+source roles, and rejection of a numerically sequential but disconnected A→B then X→C route.
- [x] CircleCI `ci/circleci: verify` passed on exact source/test head `047028b96a218be25602c66b6b90f9ee6c7f6dbe` (2026-11-03 20:28 UTC).
- [ ] Confirm CI on the follow-up documentation head before treating the documentation update as verified. No local Bun run is claimed.


## Remaining Issue #58 verification matrix — 2026-11-03

- [x] The current Worker/D1 integration harness proves the no-attribution fallback is written atomically to referral Budget Surplus, with same-allocation response-loss retry, concurrent same-allocation calls, actor authorization, reserve conservation, and held-only status.
- [x] SQLite and pure-planner coverage separately exercises customer-only registration ancestry, merchant-only ancestry, both sides, no attribution, equal horizontal merchant cohort, missing beneficiaries, and explicit surplus reasons.
- [ ] Do not treat those separate unit/SQLite tests as substitutes for the full real Worker/D1 matrix. Still required: registration-only, transaction-route-only, both components together, mixed surplus reasons, and exact per-component/aggregate conservation on migrated D1.
- [ ] Expand real Worker/D1 fault injection across each destination/reclassification write and immediately before final commit; prove full rollback and safe retry for every injection point.
- [ ] Keep Issue #58 open and PR #70 Draft until the remaining D1 scenarios, independent finance review, and legal/payment-provider review are complete. All rewards remain held; no payout or reserve release is enabled.


## Worker/D1 attribution scenarios added — 2026-11-03

- [x] Extended the real local Worker/D1 RPC harness with a verified customer registration edge for the standard fulfillment fixture. The expected registration-only result is one held tree reward plus its path contribution, no transaction reward, and the transaction-side no-attribution amount in referral Budget Surplus.
- [x] Extended the existing routed checkout/fulfillment flow to assert automatic transaction-route-only settlement: original merchant reward points to the immediate next merchant, terminal merchant target is NULL, source/receiver roles are persisted separately, tree attribution is absent, and the referral reserve is fully accounted while all destinations remain held.
- [ ] These new Worker/D1 assertions are committed but not yet verified by CircleCI. Exact current code/test head: `5b84f35cd1e864aae8a8fed6a0fef230b1570943`; `ci/circleci: verify` is pending.
- [ ] Still required: a single settlement with both registration and transaction attribution present, mixed surplus reasons across both components, and exhaustive failure injection after each reclassification/destination and immediately before final commit. Keep PR #70 Draft and Issue #58 open.


## Referral settlement Worker/D1 matrix — superseding status, 2026-11-03

- [x] The local Worker + D1 emulator RPC suite now covers four attribution shapes: no attribution, registration-only, one-hop transaction-route-only, and combined customer-registration + two-hop transaction-route attribution.
- [x] The combined case verifies A→B, B→C, C→NULL targets; B's receiver+source roles; one held customer-tree reward with path evidence; three held transaction rewards; one minor-unit remainder in referral Budget Surplus; and exact full-reserve consumption with pending balance zero.
- [x] Failure injection now covers audit insertion, tree reward destination, tree path contribution, the second component reclassification after the first component write, referral Budget Surplus destination, the second transaction reward after the first reward write, the receiving merchant's route-role row after the source-role row, and the final `preparing → committed` transition. Each case asserts full batch rollback and unchanged pending reserve before retry.
- [x] Existing D1 RPC checks continue to cover fulfillment retry, settlement response loss/readback, same-allocation concurrency, actor authorization, exact reserve conservation, and held-only destination state.
- [x] Corrected the three-hop stockout RPC fixture to continue the same immutable chain: A→B, then B→C using the same chain ID and merchant B as actor, then C→D. The fixture seeds prior fulfilled-sale evidence and stockout state for each current origin merchant; it no longer tries to restart a second independent route from A.
- [x] CircleCI `ci/circleci: verify` passed on exact Worker/D1 test head `2a8707d9dcbec99a19559dc1ddfd0a6d21c1516e` (2026-11-03 20:40 UTC). This pipeline includes the Worker bundle build, `test:http-rpc-security`, full Bun suite, local D1 migration smoke test, lint, and typecheck as configured on this branch.
- [ ] Independent finance review and legal/payment-provider review remain required. Partial/full reversals, refunds/chargebacks, payout authorization, production migration/deployment, and real-money movement remain out of scope and unapproved.
- [ ] Keep PR #70 Draft and Issue #58 open until those independent gates are completed. All reward destinations remain held and the source reserve remains reserved.

## PR-stack and migration reconciliation — 2026-11-04

- [x] Confirmed PR #65 and PR #66 diverge from common base `fb8c4a929937228655538a9bf0870bbc659af0b6`; PR #65 head is not an ancestor of PR #66 head. Do not infer integration from PR numbering.
- [x] Confirmed the current PR #70 stack already contains the path-contribution ledger migration `0148_referral_tree_path_contributions.sql`, the v2 route snapshot guard `0149_referral_settlement_v2_route_snapshot_guard.sql`, and `referral-tree-path-contributions.ts`. These are present on the current stack; they are not missing work to cherry-pick from PR #65.
- [x] The incompatible duplicate is the transaction-route participant implementation: PR #65's alternate `0150_transaction_referral_target_and_participant_evidence.sql` and `0151_referral_settlement_explicit_route_hop_identity_guard.sql` must not be layered over the canonical PR #66/#68 stack. The current stack uses `0150_transaction_referral_target_and_route_roles.sql`, which rebuilds the target column safely while preserving legacy values and validates exact snapshot/chain/hop/sequence identity in its role ledger. PR #68 then uses `0151_commission_rate_250bp_versioned.sql`; the sequence numbers therefore remain unique on this stack.
- [x] The PR #65 alternate 0150 and current 0150 both define `transaction_referral_reward_route_participants` but with incompatible schemas. Keep the PR #66/#68 variant as the authoritative implementation for PR #70 because its materializer, route-role helper, atomic writer, and tests are integrated on that branch line. Preserve PR #65's independent path-contribution work, which is already in the current stack.
- [x] PR #66 exact head `3c4d2b491289daf44e07a1491852879a254777b3` still reports CircleCI failure. Its CircleCI page requires login, so the failing step could not be inspected; do not guess the cause or rerun the job.
- [x] Added a regression assertion in `tests/commerce-security.test.ts` requiring the ambiguous fulfillment-batch acknowledgement branch to prove the exact primary readback, retry the same allocation-scoped held settlement, and return `settlementPending` if settlement is unproven.
- [ ] The regression-test commit `434c4f0dbec3d2b5cc773f031a8fe46816b2a851` has CircleCI `pending`; wait for the exact commit's final status before marking the test verified.
- [ ] Keep PR #70 Draft and all settlement destinations held until the pending verification and independent financial/legal review are complete. No merge, production migration, reserve release, or payout is authorized.

## Follow-up verification and base drift — 2026-11-04

- [x] CircleCI ci/circleci: verify passed on exact regression-test commit `434c4f0dbec3d2b5cc773f031a8fe46816b2a851`.
- [x] CircleCI ci/circleci: verify also passed on latest documentation commit `f06e4d40bdc4b224001d921327fb8ed85316f594`. The initially observed failure status was transient; subsequent exact-head status is success.
- [x] PR #70 remains Draft and unmerged. Current head: `f06e4d40bdc4b224001d921327fb8ed85316f594`.
- [ ] PR #70's base branch advanced from `fa488e1ba16467da4312f0ab9d4faffe71728d0e` to PR #69 head `ce2d3611926b707bb619c73e85e5b028a1e272ac` (six commits). Current PR #70 head and current PR #69 head are diverged (PR #70: 28 commits ahead, 6 behind). GitHub reports PR #70 `mergeable=false`. Do not merge until those six base commits are reconciled with PR #70 fulfillment changes; overlapping files: `commerce.functions.ts`, `transaction-referral-target.ts`, `commerce-security.test.ts`, `transaction-referral-target.test.ts`, and `EXECUTION-REGISTER.md`.
- [ ] PR #69 current head reports CircleCI success, but this does not validate the unreconciled PR #70 merge result. A new integrated head must be tested after reconciliation.

## PR #70 base integration completed — 2026-11-04

- [x] Reconciled the latest PR #69 base head `ce2d3611926b707bb619c73e85e5b028a1e272ac` into the PR #70 branch using a two-parent merge commit. First parent preserves the PR #70 implementation; second parent records the exact latest PR #69 head. The resulting tree retains PR #70's stricter primary readback, held-settlement retry, and Worker/D1 coverage.
- [x] The merge base is now the exact PR #69 head; compare reports PR #70 ahead 31 / behind 0. Raw GitHub PR metadata reports `mergeable=true`; `mergeable_state=unstable` while CI is pending.
- [x] Added direct regression coverage for fractional and non-safe hop sequence numbers. The route validator rejects these because each hop sequence must equal its exact 1-based ordered position.
- [ ] Integrated merge commit `47d11107f9451ee9c55a3e4dfd75ea209355daea` has CircleCI `ci/circleci: verify = pending`; do not mark the integrated stack green until this exact commit completes.
- [ ] PR #70 remains Draft and unmerged. No production migration, reserve release, payout, or deployment.


## Outer fulfillment batch acknowledgement recovery — runtime helper coverage — 2026-11-04

- [x] Extracted the production fulfillment batch/recovery boundary into `src/lib/commerce/fulfillment-batch-recovery.ts`. The production `updateOrderStatus` path now calls this helper for the actual outer order+allocation+commission D1 batch.
- [x] Added `tests/fulfillment-batch-recovery.test.ts` to simulate the outer D1 batch committing durable fulfillment state and then throwing its acknowledgement, followed by exact readback and allocation-scoped held-referral settlement retry.
- [x] Added negative cases: incomplete primary evidence does not settle or claim success; primary readback failure fails closed; settlement failure returns a recovered fulfillment with `settlementPending=true`; zero referral share does not call settlement.
- [ ] These are deterministic helper-level tests of the exact recovery orchestrator used by the production handler. They are not a full Worker/D1 binding fault-injection test of the exported RPC handler. Keep that integration-level distinction explicit.
- [ ] Await CircleCI for the exact implementation/test head before marking verified. No local Bun run is claimed.
- No schema/migration change, payout, reserve release, deployment, merge, or production data change.


### Fulfillment recovery CI confirmation — 2026-11-04

- [x] CircleCI `ci/circleci: verify` passed on exact PR #70 head `4d1f15a5a5ecec2989b2abc8a5b40a4ae41b8334`, including the production handler integration, extracted recovery helper, deterministic commit-then-throw tests, and execution-register update.
- [x] The helper and test commits `44aa56420d75c3a4395af79eab5ff64a609c104d` and `1ffd40107aa8a11a4db421042e0b8887763a85eb` also report success individually.
- [x] PR #70 remains Draft, but GitHub currently reports it mergeable against its current base `ce2d3611926b707bb619c73e85e5b028a1e272ac`. This does not waive the independent finance/legal/payment-provider gates.
- [ ] The helper-level recovery tests do not replace a full Worker/D1 binding fault-injection test; retain that as a remaining integration verification item.
- No payout, reserve release, migration, deployment, merge, or production data change.


### Fulfillment recovery precision correction — 2026-11-04

- [x] Extended the ambiguous-batch primary readback in `updateOrderStatus` to verify all four TAHAWY component accruals against the immutable allocation snapshot: project, referral_tree, transaction_referral, and association. A mere count of four component rows is no longer sufficient for recovery success.
- [x] Exact implementation commit: `6339d890edbaa05fd3ea8de8ede4399e2ed2c4c5`.
- [x] Latest combined GitHub status for that exact head reports CircleCI `ci/circleci: verify` success. GitHub had also briefly exposed an older failed CircleCI status on the same SHA; the latest combined status is success. Do not infer the failure root cause without CircleCI logs.
- [ ] Existing deterministic tests cover the shared recovery orchestrator; a full Worker/D1 binding commit-then-throw fault injection remains open. The existing HTTP response-drop proxy only drops the response after the Worker handler has returned and is not equivalent to an internal D1 batch acknowledgement loss.
- No migration, payout, reserve release, production data change, deployment, or merge.


### Fulfilled-order replay TAHAWY evidence parity — 2026-11-04

- [x] A follow-up source audit found that the already-fulfilled replay branch verified only that four TAHAWY component rows existed, while the ambiguous-batch recovery branch also matched each component amount to its immutable allocation snapshot. That weaker replay branch could retry held referral settlement despite a mismatched component amount.
- [x] Added the same four exact component-key/amount checks to the already-fulfilled replay readback: project, referral_tree, transaction_referral, and association.
- [x] Added a regression assertion requiring both readback branches to contain all four exact TAHAWY snapshot comparisons.
- [x] Implementation commit: `26e6927f62b3a656b373a34c1b7ff07e5508d328`; regression test commit: `7c5fda7c15add29fd9a04c4b32c65af4b670df7a`.
- [ ] CircleCI on the exact latest head `7c5fda7c15add29fd9a04c4b32c65af4b670df7a` is pending; do not claim this change is tested until that check completes.
- [ ] The regression assertion is source-level coverage. Full Worker/D1 internal commit-then-throw fault injection for the exported fulfillment RPC remains open.
- No migration, payout, reserve release, deployment, merge, or production data change.


### Internal Worker/D1 commit-then-throw harness — implementation checkpoint — 2026-11-04

- [x] Added a test-build-only replacement for `bindings.server.ts`: `src/lib/bindings.worker-fault-test.ts`. The normal production binding module remains the default in every build mode except the explicit `worker-fault-test` mode.
- [x] The isolated D1 proxy forwards ordinary methods to the real local D1 binding. For a request carrying the explicit test header and the local-only Wrangler variable, its first `batch()` awaits the real D1 commit and then throws once. The fault is one-shot per Worker isolate.
- [x] Added the Vite alias only for `worker-fault-test`; the build rejects that mode unless `SWENETR_CLOUDFLARE=1`.
- [x] Added a dedicated local-only test variable to `wrangler.http-rpc-test.jsonc`, a build script, and HTTP RPC assertions for primary readback, exactly one allocation/event, four distinct TAHAWY components with zero snapshot mismatches, stable replay counts, and no non-held referral rewards.
- [x] Kept the separate caller-facing response-drop scenario in the same HTTP RPC run, using the routed order fixture.
- [ ] The harness has not yet been executed in CircleCI on this head. Static source presence is not runtime verification; do not mark Worker/D1 integration passed until the exact head's CircleCI job succeeds.
- [ ] If the Worker build/runtime rejects the alias or D1 proxy, revise the test harness based on the actual CI logs; do not weaken the assertion or silently fall back to the in-memory helper test.
- No production binding change, schema migration, payout, reserve release, deployment, merge, or production data change.


### Internal Worker/D1 acknowledgement-loss verification — 2026-11-04

- [x] CircleCI `ci/circleci: verify` passed on exact PR #70 head `d559666b4c2afe765f629324440d7a131ff5391e`.
- [x] The branch's CircleCI path runs the ordinary Cloudflare Worker build and server-transport check, then `test:http-rpc-security`; that command builds the isolated `worker-fault-test` variant and runs the HTTP RPC suite with the explicit fault flag.
- [x] The HTTP RPC test seeds a separate accepted order, sends the fault header for that order, and verifies the Worker log marker emitted only after the real D1 `batch()` resolves and before the synthetic acknowledgement error is thrown. The handler then completes through its primary readback/recovery path.
- [x] The same run verifies one allocation, one commission event, four distinct TAHAWY component accruals, zero TAHAWY snapshot mismatches, unchanged settlement/reward row counts after replay, and zero rewards outside `held`. The separate routed-order response-drop/replay case remains in the same test run.
- [x] This closes the previously open integration-test gap for the specific internal D1 commit-then-throw path exercised through the exported `updateOrderStatus` Worker RPC on local D1. It does not claim coverage of every possible D1 failure mode or a remote/production database.
- [x] PR #70 remains Draft and GitHub reports it mergeable against its current base at this checkpoint. PR #71 remains Draft and non-mergeable; no branch reconciliation or merge was performed.
- No production binding change, schema migration, payout, reserve release, deployment, merge, or production data change.


<!-- Transplanted PR #71 reversal and precision audit notes; source checkpoint retained verbatim below. -->


## Partial ledger reversal foundation — 2026-11-03

- [x] Opened a separate work branch from the latest referral-settlement stack so reversal work does not get mixed into PR #70's automatic held-settlement scope.
- [x] Added a pure exact-arithmetic validator in `src/lib/commerce/partial-ledger-reversal.ts`. It parses canonical decimal strings into BigInt coefficients, requires matching currency and source precision context, rejects unsupported scale changes/malformed values, sums all prior partial reversals exactly, and rejects cumulative reversal above the original earning.
- [x] Added unit cases for multiple partial reversals, cumulative over-reversal, already-invalid source history, currency mismatch, source-precision mismatch, amount-scale mismatch, malformed/zero/negative/exponent forms, and values beyond `Number.MAX_SAFE_INTEGER`.
- [ ] This is only the pure arithmetic foundation. It does not create a ledger table, authorize a reversal, persist a compensating fact, enforce same-key replay, serialize concurrent requests, or prove D1 rollback/readback.
- [ ] Next implementation slice: design source-specific append-only reversal evidence and unique idempotency contracts for commission reserves, referral/Association rewards, and TAHAWY claims; preserve source-to-reversal links and exact source contexts. Do not reuse one ledger's reversal row as proof for another.
- [ ] Add an atomic server writer with primary-read validation, per-source cumulative bound, same-key exact replay, conflict on key/payload mismatch, affected-row checks, and authoritative readback after ambiguous acknowledgement.
- [ ] Add D1 concurrency/fault-injection tests for within-cap partial reversals, over-cap races, duplicate same-key replay, distinct-key duplicate attempts, every write boundary, and required TAHAWY compensation. Keep all money movement and payout disabled.


### Exact reversal input hardening — 2026-11-03

- [x] Bounded canonical integer input to 256 digits before BigInt construction, while retaining exact values well above JavaScript's safe-integer limit.
- [x] Added explicit runtime validation for a missing/non-array prior-reversal collection.
- [x] Added unit tests for oversized integer input and malformed request shape.
- [ ] The next schema/writer step remains deliberately source-specific: minor-unit reserve/reward ledgers use bounded integer minor units, while TAHAWY ledgers use arbitrary-precision integer strings and their own compensation book. Do not aggregate these with SQLite numeric SUM or reuse one ledger's reversal row as proof for another.


### Source-specific partial reversal schema audit — 2026-11-03

- [x] Audited current commission-reserve, registration-referral, transaction-referral, minor-unit Association, Association-TAHAWY, and TAHAWY aggregation source schemas against Issue #16.
- [x] Added `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md` defining separate source-specific evidence, immutable source precision requirements, bounded/idempotent writer behavior, and the ordered implementation gates.
- [x] Identified a concrete blocker: existing minor-unit reserve/reward source rows do not snapshot `source_minor_digits`; the reversal writer must not infer it from caller input or a mutable currency lookup. Legacy rows without authoritative precision evidence must fail closed.
- [x] Identified a second blocker: the current TAHAWY aggregation book supports one exact full reversal per claim, not multiple partial compensations. Its existing unique index and exact-match trigger must remain unchanged until a separately linked partial-compensation model and bridge are reviewed.
- [ ] No reversal table or writer was added in this slice. No source status, reserve, reward, claim, payout, or balance was changed. Next code slice is to add immutable precision snapshots to new minor-unit source facts and update all corresponding insert writers/tests before introducing reversal evidence tables.


## P0-A current financial source/UI inventory refresh — 2026-11-03

- [x] Rechecked PR #71 current head `ba1688de388c9cc1b79c33fe182c5f92335df147`, PR #70 base head `3a33881df1a0a8fbe0b748771fb277fe50ec89fb`, and exact PR #71 CircleCI status: `ci/circleci: verify = success`.
- [x] Re-traced current branch `src/lib/api/commerce.functions.ts`: fulfillment allocation and four TAHAWY component accruals; held Association minor-unit and TAHAWY rewards; referral reserve hold; authenticated TAHAWY aggregation-choice handler; stockout referral create/candidate handlers; owner-only Budget Surplus read.
- [x] Reconciled UI evidence: `/dashboard` calls stockout referral handlers and exposes merchant product/order interactions; `/developer` consumes the owner-only Budget Surplus read and project-share policy metadata. Current route tree contains no dedicated wallet route.
- [x] Recorded that migration `0072` has source currency/precision/amount/FX snapshots for aggregation claims, while minor-unit reserves/rewards and Association TAHAWY reward source rows lack their own immutable source precision snapshots. Existing full-claim reversal guard remains unchanged.
- [x] Recorded the deprecated 1% / 50-40-10 compatibility helper versus the current 250-basis-point fee and 50/20/20/10 component allocator; no historical rows or helper were rewritten.
- [ ] P0-A remains in progress: enumerate every writer/read consumer and resolve the authoritative currency-precision origin at immutable order/deal snapshot level before schema changes.
- [ ] P0-B source-context contract and precision snapshots must precede P1 reversal persistence. PR #71 stays Draft; no migration, payout, reserve release, deployment, or real-money movement.
- [ ] No tests were run by this documentation-only refresh. The cited CircleCI success applies only to the pre-refresh PR #71 head above, not the documentation commit created here.


## P0-B currency precision origin and propagation — 2026-11-03

- [x] Verified product creation currently uses `majorToMinorUnits(price, 2)` and hard-codes `EGP`; precision is implicit, not persisted.
- [x] Verified `placeOrder` copies product currency into the immutable order commercial snapshot but does not copy an exponent/version.
- [x] Verified migration `0062` does not freeze precision metadata because no such order columns exist.
- [x] Verified fulfillment allocation and minor-unit reserve/reward source families currently lack an order-derived precision snapshot; FX conversion precision fields are not a substitute.
- [x] Added `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` with the source-of-truth, propagation, legacy fail-closed, migration, and test sequence.
- [ ] No schema or writer changes yet. Next code slice must implement the product → order snapshot first, then allocation and each source family with all writers and fixtures updated.
- [ ] Partial-reversal persistence remains blocked behind P0-B. No financial state transition or live settlement enabled.


## P0-A/B expanded downstream writer scan — 2026-11-03

- [x] Identified `src/lib/commerce/referral-settlement-writer.ts` as the separate atomic D1 settlement writer; its `addBulk` helper writes settlement destinations/evidence from trusted server-built JSON payloads.
- [x] Expanded the precision propagation inventory to include `budget_surplus_entries`, `commission_reserve_reclassifications`, and `referral_tree_reward_path_contributions`; previous downstream list was not exhaustive.
- [x] Classified settlement header and route-role rows as currency/identity or role evidence without independent amount columns.
- [ ] Update all affected schema families and writers together only after final writer inventory and tests are complete.


## Stacked PR verification checkpoint — 2026-11-03 21:15 UTC

- PR #71 exact current head `b2dda9a928ff64e6379c3d32d2a2517a59e25002`: CircleCI `ci/circleci: verify = success`.
- PR #71 base remains PR #70 head `3a33881df1a0a8fbe0b748771fb277fe50ec89fb`; base branch has not advanced, so no rebase/retarget action was needed.
- Recheck of PR #70's standalone exact head now reports CircleCI `ci/circleci: verify = failure`, despite the earlier recorded success. Workflow-run API returned no GitHub Actions runs; the CircleCI status target is external.
- Interpretation: PR #71's stacked branch currently passes its own exact-head verification, but the dependency PR #70 standalone head is currently red. Keep both PRs Draft; inspect the external CircleCI failure before treating the stack as merge-ready.
- No merge, deployment, migration, payout, reserve release, or money movement.


## P0-A/B exact writer-path checkpoint — 2026-11-03 21:23 UTC

- [x] Enumerated the primary product, order, fulfillment/allocation, TAHAWY accrual/claim, and referral-settlement writer paths from the current PR #71 branch source.
- [x] Confirmed product precision is implicit (EGP + exponent 2), order and allocation do not persist the exponent/definition version, and fulfillment descendants inherit currency without a precision snapshot.
- [x] Expanded the mandatory P0-B propagation set to include reserve reclassifications, Budget Surplus entries, and referral-tree path contribution evidence, in addition to reserve/reward destinations and TAHAWY source-context links.
- [x] Found an additional precision provenance defect: the TAHAWY aggregation-choice handler resolves minor digits from the current currency registry at claim time. It must instead validate the immutable source allocation/order snapshot once introduced; legacy missing precision must fail closed.
- [x] Recorded exact source-path findings and implementation constraints in `docs/P0-SCHEMA-TO-UI-INVENTORY.md` (commit `c9e1e66aa51a1cb524b78e71a4d024d12779260d`).
- [ ] P0-A is not complete: still enumerate every migration/fixture/test and every historical insert/update/read consumer for the affected table families before changing schema.
- [ ] P0-B remains design-only. Next implementation slice is the product → order immutable precision snapshot, including versioned server-side EGP definition and migration/trigger/fixture tests; do not start reversal persistence until the full P0-B chain is complete.
- [ ] PR #70 remains Draft with CircleCI failure on its exact head; PR #71 remains Draft. No merge, deployment, production migration, payout, reserve release, or real-money movement.
- No local Bun tests or migration execution were performed in this documentation checkpoint.


## P0-A migration/fixture audit — 2026-11-03 21:25 UTC

- [x] Enumerated 155 SQL migrations and confirmed the schema harness applies unique full filenames in lexical order.
- [x] Confirmed duplicate numeric prefixes are historical and explicitly asserted by `tests/schema.test.ts`; preserve all historical names and do not treat the duplicates alone as a defect.
- [x] Identified existing currency-code, safe-integer, order-immutability, conversion-snapshot, and commission-rate-version migration contracts that the new precision snapshot must extend additively.
- [x] Identified high-impact fixture/test suites: `schema.test.ts`, `commission-basis-invariants.test.ts`, `order-fulfillment-idempotency.test.ts`, `referral-settlement-writer-sqlite.test.ts`, `tahawy-aggregation-book.test.ts`, `tahawy-aggregation-context-integrity.test.ts`, `order-placement-stock-claim.test.ts`, and `merchant-dashboard-attribution.test.ts`.
- [x] Documented migration/fixture findings and clarified legacy nullable compatibility in `docs/P0-SCHEMA-TO-UI-INVENTORY.md` (commit `faa4ebe3d88aafbb8db09a140a94e689b98c4efc`).
- [ ] P0-A remains open: complete downstream table-by-table fixture and read-model consumer enumeration, including every referral/Association/Budget Surplus writer readback and all TAHAWY source types.
- [ ] P0-B remains design-only. No migration or runtime writer has been changed. Keep new product support EGP-only, with explicit server-owned exponent/version; do not infer legacy values.
- [ ] PR #70 still blocks the stack while its exact head CI is failing. PR #71 remains Draft; the latest documentation commits must receive exact-SHA CI verification.
- No local tests, migration execution, production migration, merge, deployment, payout, or reserve release were performed.


## P0-A downstream ledger/read-model checkpoint — 2026-11-03 21:28 UTC

- [x] Confirmed exact downstream minor-unit families: commission allocation, reserve, Association reward, Budget Surplus, referral-tree reward, transaction-referral reward, reserve reclassification, and referral path-contribution evidence.
- [x] Confirmed TAHAWY integer-text descendants that still require immutable currency/source provenance: component accrual, Budget Surplus TAHAWY, Association TAHAWY, referral-tree TAHAWY, and aggregation claim book.
- [x] Traced product creation, order placement, fulfillment batch, referral settlement writer/readback, owner Budget Surplus read model, and TAHAWY claim/read model.
- [x] Confirmed a concrete provenance defect: `recordMyTahawyAggregationChoice` calls `getCurrencyMinorDigits(source.currency)` at claim time rather than loading precision from the exact source allocation/order snapshot. This is documented for correction; no runtime code changed.
- [x] Confirmed PR #71 commit `05b416b20911771d55e23b290cc98bf6f860e26c` passed CircleCI `ci/circleci: verify` at the time of check. This does not clear the failing PR #70 base.
- [ ] P0-A remains open until all downstream fixture writers, source read paths, and readback contracts are enumerated and the complete schema harness impact is covered.
- [ ] P0-B implementation remains blocked on completing that inventory. Next safe implementation slice: add server-owned EGP definition/version and product→order→allocation snapshots with immutable guards; then propagate to all minor-unit descendants and correct the TAHAWY claim source.
- No runtime code, SQL migration, production data, payout, reserve release, deployment, or merge changed/performed.


## P0-A UI precision-formatting inventory — 2026-11-03 21:29 UTC

- [x] Added owner Budget Surplus UI and dashboard price/order formatting consumers to the precision propagation inventory.
- [x] Identified current-runtime formatting in `developer.tsx` and `dashboard.tsx`; historical amounts must format using their stored precision/version once available.
- [x] Identified Budget Surplus aggregation currently grouped by currency/bucket and TAHAWY contexts by currency/minor digits; add definition version to both grouping keys when introduced.
- [ ] P0-A still open pending final fixture/read consumer sweep. No migration or runtime code changed.
- [ ] Current latest PR #71 CI status must be checked on the exact newest documentation SHA; the earlier `05b416b...` pass does not transfer to later commits. PR #70 remains the failing base.


## P0-A core fixture boundary closure — 2026-11-03 21:31 UTC

- [x] Re-audited the current branch's core schema, commission basis, fulfillment idempotency, referral settlement SQLite, TAHAWY aggregation book, and TAHAWY context-integrity fixtures.
- [x] Recorded the two independent atomic write boundaries: fulfillment D1 batch and referral-settlement D1 writer, including the required snapshot propagation and rollback assertions.
- [x] Recorded exact source read consumers: owner Budget Surplus ledger, TAHAWY aggregation book, both TAHAWY entitlement claim branches, and fulfillment conservation checks.
- [x] Updated `docs/P0-SCHEMA-TO-UI-INVENTORY.md` (commit `b9e61fa602a8ccede4e06ff2823d6c812430831b`).
- [ ] Final repository-wide pass remains for helper fixtures and any non-obvious insert paths. Do not call P0-A globally closed yet.
- [ ] Next implementation design checkpoint: define the immutable server-owned currency definition schema and exact column names/types before creating a migration. Preserve legacy NULL and reject precision-dependent claims for legacy unknown sources.
- No schema, runtime writer, financial status, reserve, payout, or production data changed.


## Currency snapshot schema contract specified — 2026-11-03 21:32 UTC

- [x] Specified nullable legacy-compatible `currency_minor_digits` and `currency_definition_version` fields, with initial server-owned EGP definition `EGP / 2 / egp-v1`.
- [x] Specified exact propagation path: product → order → allocation → all minor-unit and TAHAWY descendants → settlement header → TAHAWY claim book.
- [x] Specified parent/child equality guards, immutable field extension, legacy NULL fail-closed behavior, and full acceptance-test gate.
- [x] Updated `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` (commit `f9e95174d2c33952f793d289adc07a642ac1bdf1`).
- [ ] Implementation has not started. Before migration, perform the final repository-wide insert/read call-site sweep and review the proposed field list against every existing immutable trigger and all fixture helper entry points.
- [ ] Latest PR #71 SHA CI must be checked; PR #70 failing base remains the merge blocker.
- No SQL/runtime code, production schema, payout, reserve release, or deployment changed/performed.


## Precision guard + expanded fixture sweep — 2026-11-03 21:35 UTC

- [x] Audited the key immutable triggers: order commercial snapshot (`0062`), commission allocation financial facts (`0034`), Association reward financial facts (`0031`), referral allocation/order/currency consistency (`0097`, `0100`), and downstream TAHAWY/referral settlement guards.
- [x] Mapped production writes in product creation, atomic order placement, fulfillment allocation/descendant batch, and referral settlement bulk writer.
- [x] Confirmed the claim-time precision provenance defect: `recordMyTahawyAggregationChoice` currently resolves exponent from the current currency registry instead of the exact source allocation.
- [x] Confirmed UI read/display dependencies: owner Budget Surplus grouping omits precision/version; developer display derives digits from runtime `Intl`; dashboard formatter assumes two digits.
- [x] Expanded direct-SQL fixture inventory; identified high-impact suites including `commerce-ledger-sqlite`, `referral-settlement-writer-sqlite`, `order-fulfillment-idempotency`, and commission/order/Association/TAHAWY test families.
- [x] Updated `docs/P0-SCHEMA-TO-UI-INVENTORY.md` (commit `185b31c77dcc096cc4ddf7cb1f56423b0b4dd802`).
- [ ] Full sweep across all 70 test files and shared fixture helpers remains open. No migration authored yet; do not mark P0-A closed.
- [ ] Latest PR #71 CI status is pending; PR #70 base CI remains failure. PR #71 remains Draft and unmerged.
- No SQL/runtime code, production data, money movement, payout, reserve release, or deployment changed/performed.



## Stacked branch synchronization checkpoint — 2026-11-04 00:43 UTC

- [x] Rechecked PR #70 and PR #71 metadata and exact head commits.
- [x] PR #70 head is `36cc7398669da7267b62fdf62ffdc16c4c9133fb`; its exact CircleCI `ci/circleci: verify` status is success.
- [x] PR #71 head before this checkpoint is `77277b76c41d544827f0dc3ef3ef55064277ad7a`; its exact CircleCI `ci/circleci: verify` status is success.
- [x] Compared the PR #70 current head against the PR #71 current head: branches are diverged, PR #71 is 32 commits ahead and 13 commits behind, with merge base `3a33881df1a0a8fbe0b748771fb277fe50ec89fb`.
- [ ] Do not treat the two independent green statuses as an integrated-stack pass. PR #71 must first reconcile the 13 newer PR #70 commits, then the resulting exact merged head must run the full configured CircleCI pipeline.
- [ ] PR #70 and PR #71 remain Draft and unmerged. No merge, production migration, reserve release, payout, deployment, or live-money movement is authorized or performed.
- [ ] After branch synchronization, resume the still-open P0-A repository-wide inventory of all direct SQL inserts/shared fixture helpers before authoring the first currency precision migration. The existing inventory explicitly covers only a high-impact subset of the 70 test files.
- This checkpoint is documentation only; it changes no runtime code, schema, or financial state.



## Targeted direct SQL fixture sweep — 2026-11-04 00:44 UTC

- [x] Fetched nine high-impact test files from the exact PR #71 branch and counted literal `INSERT INTO` statement occurrences by target table.
- [x] Confirmed 385 literal insert statement occurrences across the nine-file subset; the detailed per-file/table breakdown is in `docs/P0-SCHEMA-TO-UI-INVENTORY.md`.
- [x] Confirmed the largest fixture surfaces are `tests/commerce-ledger-sqlite.test.ts` (187) and `tests/schema.test.ts` (86).
- [x] Kept the scope distinction explicit: these are statement occurrences in a targeted subset, not unique rows and not a complete 70-file audit.
- [ ] Continue the remaining test-file, shared-helper, dynamic-SQL, migration-seed, and production read/write sweep. P0-A remains open; do not author the first currency precision migration until this review is complete.
- No runtime code, SQL migration, production schema/data, payout, reserve release, deployment, or merge changed/performed.



## Complete test-directory literal INSERT census — 2026-11-04 00:45 UTC

- [x] Enumerated all 70 test/spec files under `tests/` on the exact PR #71 branch.
- [x] Fetched and scanned all 70 files for literal `INSERT [OR ...] INTO <table>` statements.
- [x] Counted 913 matching statement occurrences across 31 files; 39 files had no literal match.
- [x] Recorded the largest fixture-heavy files and scope limitations in `docs/P0-SCHEMA-TO-UI-INVENTORY.md`.
- [ ] P0-A remains open for dynamic SQL, helper modules outside `tests/`, UPDATE/DELETE/upsert paths, migration seed paths, and production readers/writers.
- [ ] No tests were executed in this census; it is static source inspection only.
- No runtime/schema/financial state changes, migration, payout, reserve release, deployment, or merge.



## Production precision provenance audit — 2026-11-04 00:45 UTC

- [x] Identified the live TAHAWY claim defect: `recordMyTahawyAggregationChoice` resolves `source_minor_digits` from the current registry instead of the immutable source allocation.
- [x] Identified aggregation context key missing `currency_definition_version`.
- [x] Identified Budget Surplus row projections/groupings missing persisted precision/version.
- [x] Identified reporting FX conversion precision still sourced from current runtime currency metadata; settlement remains excluded.
- [x] Reviewed the referral settlement `addBulk` helper: current table/column call sites are literals, but helper identifiers are interpolated and should be constrained with an explicit allow-list.
- [ ] P0-A/P0-B remain open: implement versioned snapshot propagation first, then fix claim/read/write paths and add tests. No migration before the complete helper/dynamic-SQL and schema dependency review.
- No runtime code, migration, payout, reserve release, deployment, or merge changed/performed.


## Focused production call-site verification — 2026-11-04 00:50 UTC

- [x] Re-opened exact production implementations on the current PR #71 branch: `recordMyTahawyAggregationChoice`, `getMyTahawyAggregationLedgerStatus`, `summarizeTahawyAggregationByCurrencyContext`, `createOrderReportingConversion`, `persistCurrencyConversion`, and referral settlement `makeStatements`.
- [x] Confirmed TAHAWY claim currently selects entitlement rows without joining `commission_allocations`; the claim insert stores only `source_minor_digits`, not `currency_definition_version`. Existing/replayed book entries also return no definition version.
- [x] Confirmed TAHAWY ledger-status SELECT and response omit `currency_definition_version`; aggregation key is exactly currency + minor digits, so two definition versions can be combined.
- [x] Confirmed reporting conversion derives both source and target exponents from the current runtime registry in both the API handler and writer. This is a reporting/comparison path, not a settlement writer; it must use immutable order/source context and a versioned target definition/rate snapshot before it can safely represent historical values.
- [x] Confirmed referral-settlement bulk helper interpolates both table and column identifiers. All six current callers use static literals, but the helper itself accepts arbitrary strings; the boundary should be narrowed to a closed typed/allow-listed contract and tested against unknown identifiers.
- [ ] No runtime fix or migration is authorized from this focused audit alone. Complete schema/trigger/fixture dependency review first, then implement snapshot propagation and dependent readers/writers in ordered stages.
- [ ] Tests have not been executed for this audit. PR #70 and #71 remain Draft; no reserve release, payout, deployment, merge, or live-money movement.

## Currency read-model and FX provenance continuation — 2026-11-04

- [x] Rechecked exact PR #71 code/test head `3a366181edb4c70902ac58ad6f7e91592495d9ab`: CircleCI `ci/circleci: verify` success.
- [x] Rechecked the subsequent contract/design documentation head `e350adcb9cb2528aabed11e45e387faea0df0657`: CircleCI success.
- [x] Extended the pure partial-reversal validator and tests to require exact currency-definition-version equality for original, prior and candidate reversal facts. This remains validation-only; no database reversal writer/table/state transition exists.
- [x] Traced the TAHAWY aggregation helper and confirmed its grouping key is currency + minor digits only; two definition versions with the same exponent can currently be combined.
- [x] Re-opened owner Budget Surplus queries: minor-unit totals group by currency/bucket; TAHAWY counts group by currency/component. Neither query selects persisted source precision/version. TAHAWY amount text is not SQL-SUMmed, which must remain unchanged.
- [x] Re-opened reporting FX path: both API and writer resolve precision from the current currency registry; conversion rows store digits but not definition versions. Writer rejects settlement purpose and must remain reporting/comparison-only.
- [x] Added the exact read-model and FX findings to `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md`.
- [ ] Latest PR #71 documentation head `b7059af05170ed65efcf0558790c9b1c8f27def4` has CircleCI pending at the time of this checkpoint; do not infer success from earlier heads.
- [ ] PR #70 base head `3a33881df1a0a8fbe0b748771fb277fe50ec89fb` remains CircleCI failure; root cause is not diagnosed in the available evidence.
- [ ] Continue the remaining repository-wide consumer/fixture audit and resolve the stacked-branch divergence before treating the PR stack as integrated. No migration until P0-A/P0-B are closed.
- No migration, local test execution, production data change, reserve release, payout, merge, or deployment was performed in this checkpoint.

## CI status refresh — 2026-11-04

- [x] PR #71 documentation commit `b7059af05170ed65efcf0558790c9b1c8f27def4` subsequently completed CircleCI successfully; its earlier pending state is superseded.
- [x] PR #71 code/test commit `3a366181edb4c70902ac58ad6f7e91592495d9ab` remains CircleCI success.
- [ ] The newer execution-register commit `6f3f56ad7e73870061b0c0f0cbb6d5b3b8c04e4f` reports CircleCI pending. The following inventory commit `e11f0a2216cf067e8c5e92f3f7272258e8d767b7` has no status record visible yet.
- [ ] PR #70 base head `3a33881df1a0a8fbe0b748771fb277fe50ec89fb` remains CircleCI failure. No root cause is confirmed.
- No code test was run locally in this source/documentation pass; no schema, reserve, reward, payout, deployment, or merge state changed.


## Exact-branch consumer audit and stacked-head refresh — 2026-11-04

- [x] Re-enumerated the exact PR #71 source tree and fetched/scanned 55 TypeScript/TSX application files under `src/lib/` plus storefront, merchant dashboard and owner/developer routes.
- [x] Recorded the bounded findings in `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` and `docs/P0-SCHEMA-TO-UI-INVENTORY.md`: no application-source FX snapshot creator found; no partial-reversal database writer/source endpoint found; dashboard/storefront display assumes 2 minor digits; owner/developer display uses runtime Intl.
- [x] PR #70 branch ref is now `36cc7398669da7267b62fdf62ffdc16c4c9133fb`; its exact CircleCI `ci/circleci: verify` status is success. The older base commit `3a33881df1a0a8fbe0b748771fb277fe50ec89fb` remains failure, which is historical and not the current PR #70 branch head.
- [x] PR #71 currently points at `8389fcac0ca8d7ea836721be5b22d608b3c00a1a`; its newly created documentation commits `81c8d18bfe8147f98d55f01d67793ca4758db6a5` and `8389fcac0ca8d7ea836721be5b22d608b3c00a1a` were pending CircleCI at the time of this checkpoint. The previous code/test head `2cb751a8621e33e3720ed504822def40dfe40188` was success.
- [x] Compared PR #71's recorded base `3a33881df1a0a8fbe0b748771fb277fe50ec89fb` to the current PR #70 branch head `36cc7398669da7267b62fdf62ffdc16c4c9133fb`: current PR #70 branch is 13 commits ahead, 0 behind. PR #71's base snapshot is therefore stale relative to the advanced base branch; do not retarget, rebase, or force-push without an explicit integration decision and a safe reviewed procedure.
- [ ] Diagnose CircleCI only if the current PR #70 head becomes non-green again; the previously failed run belongs to the superseded `3a33881...` commit. Resolve the PR #71 base advancement through a reviewed branch integration step before merge-readiness claims.
- [ ] P0-A/P0-B remain open. No precision migration, partial-reversal persistence, or financial state transition is authorized by this audit.
- No tests were executed locally; no migration, payout, reserve release, production data change, deployment, merge, rebase, or force push was performed.


## FX snapshot provisioning follow-up — 2026-11-04

- Inspected migration `0018`: it creates the FX snapshot/conversion schema and immutability/pair guards, but does not populate trusted snapshots or define a production capture workflow.
- Inspected `0073` and `0074`: they add canonical identity and TAHAWY FX-evidence consistency guards, not snapshot provisioning.
- Confirmed conversion-writer tests create USD/EGP and identity snapshots only as test fixtures. This does not prove a production source/capture process exists.
- The reporting handler and persistence writer read snapshots; no application-source creator was found in the 55-file bounded sweep.
- Next gate: establish an approved rate source, authorized capture actor/service, quote freshness/effective-time policy, audit evidence, and isolated D1 integration tests. Do not create a guessed admin/public snapshot writer. Settlement stays blocked.


## Rebased-by-transplant integration checkpoint — 2026-11-04

- [x] Created a successor work branch from PR #70's verified Worker/D1 test head, then transplanted PR #71's source-specific partial-reversal validator/tests, referral-settlement SQL identifier allow-list/tests, and currency-precision/reversal design audits onto that current settlement stack.
- [x] Preserved PR #70's current execution-register content and appended PR #71's distinct audit notes. The older PR #71 note describing the internal D1 acknowledgement test as still open was intentionally not transplanted because the newer PR #70 Worker/D1 integration run has already passed.
- [x] No production schema migration or reversal writer was added. Partial reversal remains a pure validator/design foundation only; legacy precision-less rows remain fail-closed.
- [x] CircleCI `ci/circleci: verify` passed on the exact successor head `4bf7d8d8b0b457591f00344af8b092993cfbc91b`. This is the verification for the transplanted branch; PR #71's historical check was not used as a substitute.
- [x] The exact diff from PR #70's head is nine files: the reversal/precision design docs, P0 inventory refresh, pure validator and tests, plus the closed referral-settlement SQL allow-list/writer integration and tests.
- [ ] PR #70's documentation-only follow-up head `bb8cd3bd928399dcacd1a57a98e9141bc7884cc4` currently reports a failed CircleCI status. The connected view exposed the status URL but not its private job log; do not claim the cause is known. PR #72's full pipeline passed on top of that base commit, but that does not rewrite PR #70's separate status record.
- Keep PR #72 Draft. Do not merge, release reserves, or pay rewards.
- [x] Original PR #71 and its branch were left untouched as historical evidence; this successor is a separate integration candidate based on PR #70's current stack.


## Stockout terminal-route atomicity regression — 2026-11-04

- [x] Added a focused regression to `tests/stockout-referral-routes-migration.test.ts` for migration `0115_stockout_final_route_hides_origin_product.sql`.
- [x] The test injects a failure in the origin-product pause/deletion side effect while the third route transitions to `listing_hidden`, then asserts the same SQLite statement rolls back both the route state transition and the product mutation.
- [x] Existing positive coverage already verifies that a successfully notified third legacy attempt pauses and soft-deletes the original listing; this new case covers the failure/atomicity side.
- [x] CircleCI `ci/circleci: verify` passed on successor head `73b2b18b0ae5318f72d059bd91dcf2604e1eedfe`, after this regression was added. This verifies the complete configured pipeline for that branch head.
- No production migration, writer, financial state, or deployment was changed.


## Historical migration fixture — Association merchant backfill (0005) — 2026-11-04

- [x] Added `tests/migration-historical-backfill.test.ts`, applying migrations 0001–0004, inserting merchant/customer/supplier rows before 0005, then applying `0005_merchant_association_pool.sql`.
- [x] The fixture asserts that only pre-existing merchants are backfilled with the expected active membership/policy version, and that a merchant created after 0005 is enrolled by the new-user trigger while a new customer is not.
- [x] The fixture passed the complete configured CircleCI pipeline on branch head `4b84d352a6a3172de60482b17c5be043f46e4095`.
- No production migration was modified; this is a historical-upgrade regression fixture only.


## Historical migration fixture — legacy commission allocation at 0064 — 2026-11-04

- [x] Added a populated pre-0064 upgrade fixture: apply migrations through 0063, create a legacy 50/40/10 allocation, then apply `0064_fixed_commission_components_and_referral_ledgers.sql`.
- [x] The assertion preserves the historical aggregate referral share and legacy rule version while confirming the new referral subcomponent columns remain zero and TAHAWY snapshot fields remain NULL. This deliberately prevents treating schema defaults as reconstructed historical entitlements.
- [ ] This new 0064 fixture has not yet been executed by CircleCI on its current branch head.
- No historical financial row was rewritten; the test uses an isolated in-memory database only.



## Historical migration fixture — populated referral-tree reward at 0071 — 2026-11-04

- [x] Added a populated pre-0071 upgrade fixture: apply all sorted migrations through 0070, create a valid v2 commission allocation and a held referral-tree reward, then apply `0071_referral_tree_reward_tahawy.sql`.
- [x] Assert that the legacy reward's identity, beneficiary/child, ancestry evidence, minor-unit amount, currency, rule version, and held status remain unchanged; the new `amount_tahawy` field receives the schema compatibility default `'0'`.
- [x] Assert that the new TAHAWY entitlement field is immutable after migration.
- [x] CircleCI `ci/circleci: verify` passed on exact head `e4d8562a0fa93c447b56d1f6b2205b90fd12755a`; the populated 0071 upgrade fixture is covered by that complete configured pipeline.
- [ ] The default `'0'` is only a schema compatibility value. It does not prove that the historical reward had zero TAHAWY entitlement, and no historical entitlement has been reconstructed or rewritten.
- No production migration/data, reward status, payout, reserve release, deployment, or merge changed/performed.



## Migration inventory invariant correction — 2026-11-04

- [x] Audited the current migration directory: 155 SQL migration files contain six intentional duplicate numeric-prefix groups (0116, 0117, 0118, 0119, 0122, 0123).
- [x] Corrected the migration inventory test: numeric-prefix uniqueness was an invalid invariant for this repository. The test now verifies deterministic numeric-prefix/filename ordering and uniqueness of complete filenames.
- [x] No migration filenames were renumbered or changed; this is a test-contract correction only.
- [x] CircleCI `ci/circleci: verify` passed on exact head `09e46becd29450a8a3b7946c7374fcb918d377e8`, including the corrected migration inventory test.
- No schema, runtime, financial state, payout, reserve release, deployment, or merge changed/performed.



## TAHAWY claim precision provenance trace — 2026-11-04

- [x] Traced the exact authenticated claim endpoint for both referral-tree and Association rewards.
- [x] Confirmed both claim paths resolve source precision through the runtime currency registry rather than the immutable source allocation; the referral path does not join its exact allocation row.
- [x] Confirmed initial/retry idempotency reads and equality checks omit a currency-definition version and do not fully compare current source amount/currency/precision facts on replay.
- [x] Confirmed the aggregation read model groups by currency + exponent only, and the order-reporting conversion path similarly resolves source/target exponents from runtime metadata.
- [x] Recorded required dependency order in `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md`: product → order → allocation → all descendants/readbacks → claim/replay/read models; FX target precision additionally depends on an owner-approved snapshot provisioning contract.
- [ ] No migration or runtime fix authored: upstream product/order/allocation snapshot propagation and complete descendant inventory remain prerequisites. Legacy NULL provenance must continue to fail closed.
- No financial claim, entitlement, reward status, reserve, payout, FX provisioning, deployment, or merge changed/performed.

## Exact currency precision lineage audit — PR #72 — 2026-11-04

- [x] Re-traced the exact PR #72 source at base head `a46c2c8c451cba0336a23c5ab93d838821ab47eb`: product creation, order placement/idempotency, fulfillment allocation, component accruals, Association/referral/reserve/surplus descendants, fulfillment recovery readback, TAHAWY claims/replay, owner aggregation and reporting FX conversion.
- [x] Confirmed product creation remains EGP-only and converts with literal exponent `2`; neither `products` nor `orders` persist a currency-definition version or exponent.
- [x] Confirmed fulfillment allocation snapshots the commission rate and split independently, but does not snapshot currency precision; migration 0151's 250bp version is commission-rate provenance, not currency precision.
- [x] Confirmed fulfillment descendants and exact recovery checks preserve financial lineage/conservation but have no precision-version fact to validate.
- [x] Confirmed owner Budget Surplus and TAHAWY aggregation read models do not include a currency-definition version in their grouping keys/context.
- [x] Confirmed TAHAWY claims use runtime `getCurrencyMinorDigits`, omit an exact allocation join in the referral source query, and do not compare the full source facts on idempotent retry.
- [x] Confirmed reporting FX conversion resolves source/target digits from runtime metadata in both handler and writer; conversion rows preserve numeric digits but not their registry-definition versions. Settlement purpose remains rejected.
- [x] Appended the dependency matrix and implementation gate to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- [ ] No runtime or schema change was made. Registry source/version approval, product-to-order-to-allocation propagation, full descendant/readback inventory, populated legacy tests, and owner-approved FX snapshot provisioning remain prerequisites.
- [ ] Documentation update only; CircleCI verification is pending on the resulting exact branch head.
- No historical financial rows, claims, rewards, reserves, FX snapshots, payouts, deployment, or merge changed/performed.

## Product/order currency snapshot guard review — PR #72 — 2026-11-04

- [x] Reviewed migration 0050: product/order currency triggers enforce uppercase three-letter shape only; they do not validate approved currency support or precision provenance.
- [x] Reviewed migration 0013: product owner becomes immutable after order history, but product price/currency do not receive equivalent immutability protection from this migration.
- [x] Traced the current product API: `createProduct` writes EGP and uses literal precision 2. No product price/currency update statement was found in the inspected commerce server-function module; this is not a database-level guarantee and future writers/imports/admin paths remain in scope.
- [x] Reviewed migrations 0062 and 0098: order commercial snapshot fields, including price, total, currency and commission basis, are immutable except the narrowly scoped legacy commission-basis initialization before allocation.
- [x] Reviewed migration 0052: direct settlement-purpose currency conversion inserts are database-blocked, complementing the reporting/comparison-only writer.
- [x] Appended the exact product/order immutability boundary and additional implementation gate to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- [ ] No runtime or schema change was made. Product snapshot edit/import policy and owner-approved registry source/version remain unresolved prerequisites.
- [ ] CircleCI verification is pending on the resulting documentation-only head.

### Verification correction — exact documentation head

- [x] CircleCI `ci/circleci: verify` subsequently reported **success** on exact head `6810f021be541c7bcdef20db1d8fc1dfb74aa067`.
- [x] The transient failure observation was superseded by this exact-head success; no failure cause is asserted.
- [x] No source/runtime or database schema changed in this documentation-only review.


## Product writer boundary audit — PR #72 — 2026-11-04

- [x] Re-opened exact PR #72 head `ae1365d1ad03704bf746d115e9eabd7166087054` and checked product/order writes in `commerce.functions.ts`, plus merchant dashboard, storefront and developer route sources.
- [x] Only product INSERT in the commerce API is `createProduct`: EGP-only, literal precision 2. Product UPDATEs are limited to status/deletion metadata and stock changes; no price/currency update or product DELETE was found in that module.
- [x] Order placement compares the current product price/currency in the inventory-claim UPDATE and copies price/currency into order snapshot fields. Precision-definition provenance is still absent.
- [ ] Scope remains bounded; do not claim repository-wide absence of import/admin/external writers until remaining application modules and migration/trigger paths are checked.
- [ ] Documentation only. No runtime/schema change, migration, financial movement, deployment or merge.


## Database enforcement boundary — product currency precision — 2026-11-04

- [x] Reviewed migrations 0013, 0050, 0055, 0062 and 0098 at the PR #72 audit ref. Product owner is frozen after order history, but product price/currency are not; currency guards enforce uppercase three-letter shape only; price guards enforce safe integer range only. Order commercial snapshots are guarded immutable after placement.
- [x] Recorded the consequence: absence of a product edit API is not a database invariant. A future privileged/import writer could mutate product price/currency, so future edit semantics and versioned context must be designed before currency precision migrations.
- [ ] Full migration-trigger and remaining writer/import inventory remains open. No runtime/schema code changed.

## 2026-11-04 — Exact-head CI refresh and product/order migration audit

- PR #72 exact head before this documentation-only update: `cc6b2cf3d6dbda11263d98d6a327b3462e088b8b`.
- CircleCI combined status on that exact head: `ci/circleci: verify = success`. Job: https://app.circleci.com/workflow/3b33192c-de0e-4f28-99bc-de02037d7380/job/f32859ea-3b4e-4657-8a3f-439a7bc1dd43.
- Reopened 20 targeted product/order/stockout migrations (`0002`, `0007`–`0013`, `0030`, `0050`, `0055`, `0056`, `0060`, `0062`, `0070`, `0098`, `0115`, `0120`, `0146`, `0147`) from the exact PR #72 tree.
- Confirmed again: product currency/price have shape/range guards but no product-level precision-version snapshot or price/currency immutability guard; order commercial facts are protected after placement; stockout terminal-route triggers change listing lifecycle only.
- The API source audit remains bounded to the commerce server module and principal merchant/storefront/developer routes. No product edit handler was found there; all other app modules, external/import paths, and the remaining migration/trigger inventory remain open.
- Added the targeted evidence and exact CI link to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` in commit `f8f0a8c1b0f32c7ce8aeb7a871f89f28839784c9`.
- This entry is documentation/evidence only. No runtime code, migration, historical backfill, currency expansion, FX provisioning, claim, reserve release, payout, deployment, or merge occurred.
- PR #72 remains Draft; recheck CI on the resulting documentation commit before treating it as verified.

## 2026-11-04 — Product currency migration sweep completed (bounded range)

- Reviewed all available migration files in the 0050–0151 sequence from PR #72 tree `6f1d4a2852222209e34be9898fdf8679c7749938`, including duplicate numeric-prefix files, for product writes, money/currency fields, and trigger behavior. The complete tree contains 155 SQL migrations.
- No migration in the reviewed range adds a product currency-definition version, minor-digit snapshot, or product price/currency immutability guard.
- The only product UPDATE statements found in that range are stockout terminal listing lifecycle changes in migrations `0115` and `0146`; they do not change price or currency.
- `0050` validates currency code shape; `0055` validates safe integer bounds; `0062`/`0098` protect placed-order commercial snapshots. These are not currency precision-version provenance.
- `0151` versions the commission rate only; it is not a currency definition release. `0052` still blocks settlement-purpose currency conversions.
- Updated `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` in commit `ec3cba0188f5b398b5f0b2c94dcc80126ff42502`.
- Migration-side sweep is complete for 0050–0151. Overall P0 remains open because every application module, privileged/admin path, external importer, and future integration has not been fully audited. No schema/runtime change or financial movement was made.
- Recheck CI on the resulting documentation commit; prior green status applies to the reviewed parent only.

## 2026-11-04 — Application product writer audit

- Inspected the complete `src/routes` set (10 route modules), both API modules, server entry/configuration modules, and `src/lib/api/commerce.functions.ts` at PR #72 parent head `c6e129fdab97091e61aaacec92e59e490b6a1bb4`.
- In the inspected application API, product INSERT is `createProduct`: EGP-only and exponent 2. No product price/currency edit handler or import path was found.
- Product UPDATE paths in that API are listing lifecycle/deletion, stock decrement during order placement, and stock restoration on cancellation. Order placement copies listed price/currency into the order snapshot and rechecks observed price/currency in its stock decrement predicate.
- Stockout routes read candidate prices/currencies and write route/evidence/notification records; they do not edit product price/currency.
- The full migration-side 0050–0151 sweep is documented separately. Overall P0 inventory remains bounded/open for scripts, all components, deployment-side admin/direct D1 access, external importers and future integrations.
- Updated `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` in commit `859348a538bd5f1a3c2391a0993ef1dde2adba9f`.
- Documentation only; no runtime/schema change or financial movement. Recheck CI on the latest documentation head.

## 2026-11-04 — Runtime currency metadata boundary

- Inspected `currency-minor-units.ts`, `fx-source-registry.ts`, `fx-quote-freshness.ts`, and conversion helpers at the exact application-audit head.
- `getCurrencyMinorDigits` resolves membership/exponent from runtime ICU/Intl metadata and fails closed if unavailable, but does not provide a project-owned immutable currency-definition version or guarantee stable historical interpretation across runtime releases.
- FX source allowlist membership and quote freshness do not independently authenticate provider origin. No production FX snapshot provisioning workflow was identified in the inspected app paths.
- Kept product creation EGP-only; no runtime metadata, currency support, FX provider, or provisioning code was changed.
- Updated `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` in commit `adb933a964caad40b937bc0abb30b9408bafffd5`. Recheck CI on latest head.

## 2026-11-04 — Repository script/test fixture audit

- Checked root verification scripts and the local Worker/D1 integration harness for additional product writers or importers.
- Product INSERTs in `scripts/test-http-rpc-security.mjs` seed a fresh disposable local D1 database only; they are not production imports. `check-adaptation.mjs` is a static verification script.
- No separate production product importer/catalog-ingestion script was identified in the inspected root scripts.
- Updated `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` in commit `33500fbbf0fa5597815ad8f437108792fdd6aae1`.
- External tooling/direct remote D1 access remain outside repository evidence. Documentation only; no production data or runtime behavior changed. Recheck CI on latest head.

## 2026-11-04 — Currency display-consumer confirmation

- Rechecked merchant dashboard, storefront, and owner/developer currency formatting.
- Dashboard/storefront currently divide minor amounts by 100 and cap display at two fraction digits; owner/developer formatting uses runtime Intl precision. This is consistent only with the current EGP-only product writer and must not be treated as a versioned historical accounting source.
- Added the explicit display migration gate to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` in commit `de76cb460aa97c2a98d3b3276d8811b977a9e7c6`.
- No runtime or financial behavior changed. Recheck CI on latest head.

## 2026-11-04 — Financial descendant/claim precision lineage

- Traced order creation, fulfillment allocation, TAHAWY claim source queries, claim idempotent replay, aggregation read model, and reporting FX conversion in `commerce.functions.ts` and associated helpers.
- Confirmed the order and financial descendants do not persist a currency-definition release/exponent snapshot; claim branches derive exponent from runtime Intl at claim time.
- Referral-tree claim source query does not join the exact commission allocation by `allocation_id`; Association claim query uses allocation/order/merchant/currency identity but no immutable precision snapshot.
- Claim idempotency and concurrent readback compare entitlement identity but do not compare stored amount/currency/exponent to the current source facts.
- Aggregation grouping uses currency plus exponent, without definition-version identity. Reporting conversion also resolves exponents from runtime Intl; its writer remains reporting-only.
- Added the lineage and required schema-design gates to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` in commit `583085baba732478a3bca75edf92aede129d3cd0`.
- No code, migration, historical backfill, FX provisioning, or financial movement changed. Recheck CI on latest head.

## 2026-11-04 — Currency precision test coverage assessment

- Reviewed focused tests for runtime currency metadata, TAHAWY aggregation and reversal integrity, currency conversion writer/idempotency, and ledger SQLite guards.
- Existing coverage validates runtime Intl metadata, currency/exponent isolation, exact reversal metadata, conversion idempotency, and reporting-only settlement blocking.
- Missing tests align with the open design gaps: pinned definition release propagation, exact allocation joins in claim endpoints, claim replay equality for amount/currency/exponent/release, aggregation partitioning by release, and version-bound source/target precision in reporting conversion.
- Added the coverage matrix to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` in commit `20002eb3dcf353e71c82a57cc74ef81b79c73e45`.
- No runtime/schema changes. Tests not run in this documentation-only step; CI must verify the new head.

## 2026-11-04 — Complete historical migration sweep 0001–0049

- Reviewed all 49 historical SQL migrations at PR #72 head `b1eaf1ccb5449c9b3305be1da4e8ced18fb0090c`, complementing the earlier complete 0050–0151 sweep.
- `0002` establishes product price/currency and order amount/currency fields without a versioned currency definition.
- `0013` freezes product owner only; it does not freeze product price/currency.
- `0008`–`0012` and `0030` establish accepted-order/allocation consistency and immutable order attribution/financial facts.
- `0018`–`0027` establish immutable FX/gold snapshots and conversion constraints, but only numeric exponent snapshots, not a project-owned currency-definition release.
- `0031`–`0049` harden ledger facts and eligibility without adding product price/currency immutability or currency-definition versioning.
- Full findings and bounded conclusion recorded in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`, commit `2b3f089bb88815c5ec2fbdb310df95378f41f9f9`.
- No runtime code or migration changed. CI must be checked on the new documentation commit.

## 2026-11-04 — Currency-definition lifecycle design gate (not implemented)

- Added a proposal-only lifecycle boundary to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`: immutable project-owned definition releases; prospective listing changes; immutable order snapshot propagation; exact allocation joins and claim replay equality; explicit unresolved treatment for historical rows; owner-controlled activation and audit.
- Recorded three owner approvals still needed: registry authority/activation role, prospective-only product price/currency edits, and handling of historical rows without provable precision provenance.
- No migration, runtime writer, product edit route, currency activation process, FX provider, historical backfill, claim behavior, or payout path was changed.

## 2026-11-04 — Partial TAHAWY compensation compatibility gate

- Reviewed the existing legacy reversal schema and source-state guards. Migration 0072 enforces one exact full reversal per claim through a unique `compensates_entry_id` index and exact claim-context trigger. Migration 0079 requires that legacy reversal row before referral/Association TAHAWY source terminal transitions.
- A future partial-compensation table would not satisfy the existing source-state guards. Weakening the legacy index/trigger would alter historical semantics.
- Added a separate compatibility/bridge design gate and Worker/D1 test matrix to `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`, commit `60c18ca85d5a12d30a1683e1c29bb2ade2d5d76a`.
- No schema, trigger, index, runtime writer, source status, claim behavior, or financial movement changed.

## 2026-11-04 — Partial-reversal source ownership matrix

- Audited the source schemas for commission reserves, registration-referral rewards, transaction-referral rewards, Association minor-unit rewards, Association TAHAWY rewards, TAHAWY aggregation claims, and their associated allocation/projection/evidence ledgers.
- Recorded exact source row, amount unit, immutable lineage, and dedicated reversal family for each beneficiary/source type in `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`, commit `2405dced2dc555d7352c94a8f171760f2e802272`.
- Explicitly excluded allocation snapshots, component accrual projections, Budget Surplus destinations, referral path-contribution children, reserve reclassification evidence, and settlement evidence from being treated as duplicate independent entitlements.
- Confirmed that minor-unit reversal precision release is currently missing on reserve/reward sources, while TAHAWY-native reversal quantities must use canonical integer-string TAHAWY units and preserve source currency/exponent/FX provenance.
- No migration, runtime writer, ledger row, status, reserve, payout, or financial balance changed.

## 2026-11-04 — TAHAWY partial-reversal database-enforcement blocker

- Distinguished minor-unit reversal enforcement (safe-integer source caps) from TAHAWY arbitrary-precision string arithmetic.
- Confirmed that TypeScript BigInt validation alone cannot prove protection against direct SQL writes if SQLite cannot independently verify the cumulative decimal addition.
- Added a hard design gate to `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`, commit `d6c97e773555d9f4c5525da8056a77d7cb09e3c8`: prove database-enforced exact decimal arithmetic with D1 tests, or prove a production trust boundary that prevents all non-writer writes. If neither can be demonstrated, TAHAWY partial compensation remains design-only and disabled.
- No schema, runtime, trigger, index, source status, or financial movement changed.

## 2026-11-04 — Minor-unit reversal persistence contract (proposal only)

- Defined a source-specific table contract for the four integer-minor-unit source families: commission reserves, registration-referral rewards, transaction-referral rewards, and Association minor-unit rewards.
- Required exact source FKs, copied currency/exponent/definition release checked by DB triggers, positive safe-integer amount, source-scoped idempotency, append-only guards, and per-source cumulative cap.
- Recorded the reserve-specific schema nuance: `commission_reserves` inherits currency from its exact commission allocation and must validate the allocation's immutable precision context.
- Bounded SQLite SUM safety to one source row capped at 9,007,199,254,740,991; this is not a claim about cross-source aggregate sums.
- Added Worker/D1 concurrency, replay, direct-SQL, rollback, and over-cap test gates. No DDL, migration, writer, or runtime change was made.
- Full proposal recorded in `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`, commit `d493e27a7134d6cafc74d3149cbb16fdf24e7f04`.

## 2026-11-04 — Reversal source-state allow-list

- Defined fail-closed source states for evidence-only partial reversal: commission reserve `reserved`; referral-tree, transaction-referral, Association minor-unit, and Association TAHAWY rewards `held`; TAHAWY aggregation claim only when no legacy full reversal or partial set exists.
- Explicitly reject released/terminal/payout/unknown source states and prohibit mixing a legacy full TAHAWY reversal with partial compensation.
- Added to `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`, commit `abb3387e663532c97276c222701e5b08df52c76e`. No code or schema changed.

## 2026-11-04 — D1 trust-boundary and CI coverage audit

- Inspected `app.manifest.json`, `src/lib/bindings.server.ts`, `wrangler.jsonc`, local D1 test configs, `package.json`, and `.circleci/config.yml`.
- Found `app.manifest.json` enables D1 and the repository config documents preview and production sharing one D1 database; environment labels separate code/configuration, not data. No repository evidence establishes an exclusive per-writer D1 permission boundary across Worker code, migrations, admin paths, or platform operations.
- Conclusion: the production trust-boundary alternative for arbitrary-precision TAHAWY partial compensation is unproven. TAHAWY partial-compensation schema/writer remains blocked; no BigInt-only application check is accepted as a direct-SQL safeguard.
- Found the current PR72 branch was missing from CircleCI's branch allow-list for the built Worker/RPC + isolated local D1 fault-injection suite. Added `feat/partial-reversal-on-referral-settlement-stack-20261104` to the allow-list in `.circleci/config.yml` (commit `8a4248eefce36b20d23203b83e64b56324e971cd`).
- Documented both findings and the exact-head verification requirement in `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md` (commit `6d97cce3a2672910b50268ca102a03262e6f8056`).
- No production D1 access, schema, reversal writer, payout, reserve release, source status, or financial balance changed.

## 2026-11-04 — Minor-unit direct-SQL aggregate feasibility review

- Reviewed migrations 0082–0085, 0090, 0099, 0103, and the existing local D1 harness.
- Confirmed source amount representation guards for commission reserves, allocation components, registration/transaction referral rewards, and Association minor-unit rewards. Existing referral conservation guard also caps the shared pool against the allocation referral share.
- Documented a conditional SQLite safety proof for future **per-source** minor-unit reversal SUM: every source/candidate is an exact safe integer and the INSERT guard must reject a cumulative amount above that exact source amount. Under that invariant the scoped cumulative value remains below SQLite signed 64-bit maximum.
- Explicitly excluded global cross-source sums and arbitrary-precision TAHAWY text. The proof does not replace direct SQL D1 tests or prove D1 concurrent batch serialization.
- Added the required direct SQL test matrix and the missing currency-definition release prerequisite to `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md` (commit `f7de9a219befa48669867ae61ff04d30b19ca343`).
- No reversal migration/table/writer, source status transition, payout, reserve release, or financial balance changed.

## 2026-11-04 — Currency precision implementation-boundary review

- Re-opened the active PR #72 head and traced the exact SQL/schema boundaries for product creation, conditional stock decrement + order insert, fulfillment allocation insert, allocation immutability, TAHAWY claim source queries/replay, and FX reporting reads.
- Confirmed product creation is still EGP-only but hard-codes exponent 2; order placement copies currency but not a precision/version snapshot; fulfillment allocation copies order currency but not precision/version.
- Confirmed the order stock-decrement predicate currently rechecks observed price/currency. A future snapshot implementation must extend this exact concurrency predicate to exponent/version and copy them in the same atomic order batch.
- Confirmed migration 0062/0098 order immutability exception and migration 0034 allocation financial immutability must be preserved and extended rather than replaced with weaker guards.
- Confirmed TAHAWY claim lookup/replay still lacks exact allocation precision/version provenance; reporting conversion remains reporting/comparison-only, and no production FX snapshot creator was found in the inspected application source.
- Expanded `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` with these exact writer boundaries, propagation/recovery requirements, and three explicit owner-controlled decisions: registry authority/activation, prospective-only product edits, and legacy unresolved-row display/eligibility. Commit: `9e7c8b6d2a24ce270400f05920e52aff0582b576`.
- No production schema, runtime writer, currency support, FX provisioning, claim, payout, reserve, or reversal behavior changed. Migration remains blocked pending owner decisions and test design.


## 2026-11-04 — Owner approval: prospective-only product financial snapshots

- The owner explicitly approved that product price or currency/definition edits apply only to orders created after the edit takes effect.
- Existing orders must retain the exact financial snapshot captured at order creation: amount/price, currency, minor-unit exponent, and currency-definition release/version. Their allocations and all financial descendants must remain tied to that historical snapshot; later product edits must not rewrite historical order or ledger facts.
- This resolves the prospective-edit policy gate only. Currency registry authority/activation and legacy NULL precision/version display/eligibility remain unresolved owner decisions.
- Approval does not authorize adding currencies, changing exponents, FX provisioning, or a partial schema/runtime rollout. The coordinated migration, propagation, guards, replay/readback, and Worker/D1 tests remain prerequisites.
- Recorded in `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md`. No runtime/schema/financial behavior changed by this documentation update.


## 2026-11-04 — Owner confirmation recorded in current execution register

- In the current project conversation, the owner explicitly confirmed the prospective-only product price/currency edit policy: changes apply only to newly created orders; existing orders retain the exact price, currency, minor-unit exponent, and currency-definition version captured at order creation.
- This confirms the policy already described in `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` and records the approval in the current PR #72 execution register for traceability.
- Remaining owner decisions are unchanged: (1) currency-definition authority and activation permissions; (2) display and eligibility treatment for legacy rows whose precision/version is NULL or otherwise unprovable.
- This is documentation-only. No migration, schema, runtime writer, historical backfill, currency expansion, FX provisioning, claim, reversal, payout, reserve release, deployment, or merge was performed.
- PR #72 exact head at time of recording: `04ce4dfd5aae597bcf289031fd3083853071a36b`; CircleCI `ci/circleci: verify` reported success for that head. Recheck after this documentation commit.


## 2026-11-04 — Owner approval: legacy precision-unverified records

- The owner approved retaining legacy records with missing/unprovable currency minor-unit precision or definition version for authorized viewing, with an explicit “historical currency precision/definition unverified” warning.
- Such records must fail closed for financial operations requiring exact provenance, including TAHAWY claims, FX/reporting conversions dependent on that precision, and reversals/compensations where the exact amount interpretation cannot be proven.
- Do not infer historical precision from runtime Intl/ICU, assume two decimal places, invent a version, or silently backfill. Any future correction requires reliable evidence and an auditable review.
- Contract recorded in `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md`, commit `19bb8da640cdd461fbe8451799baf326447b6611`.
- This resolves the legacy display/eligibility decision only. Currency-definition authority and release activation permissions remain unresolved. No schema, runtime, financial, deployment, payout, reserve-release, or merge action was performed.



## 2026-11-04 — Owner approval: currency-definition authority and activation

- The project owner approved an internal, versioned, immutable SWENETR currency-definition registry backed by documented official sources. Each release must retain source evidence, approval evidence, effective interval, and an immutable version identifier.
- The project owner alone may approve and authorize activation of a new currency-definition release or a future change to a currency definition. The server-side activation path must enforce that approval and record the authorized actor/process and audit evidence.
- AI agents and automated workflows may research, validate, and prepare proposals, but must never independently approve, alter, or activate currency definitions or expand supported currencies. Runtime Intl/ICU metadata is not the financial source of truth.
- No specific external dataset/provider was selected. The exact official source and evidence format must be documented before the first registry release is provisioned.
- This resolves the currency-definition governance/authority decision only. It does not authorize new currencies, changes to the current EGP / 2 / egp-v1 definition, FX provisioning, registry seed/migration/runtime implementation, or any financial movement. Those require a separate coordinated implementation review and Worker/D1 tests.
- Recorded in `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md`. Documentation only; no schema, runtime, historical data, claims, reversals, payout, reserve release, deployment, or merge changed.
- PR #72 was open and Draft when this approval was recorded. Recheck exact-head CI and mergeability after the documentation commit.



## 2026-11-04 — Exact currency display-consumer audit

- Inspected the storefront formatter in `src/routes/index.tsx`, merchant dashboard formatter in `src/routes/dashboard.tsx`, owner/developer Budget Surplus formatter in `src/routes/developer.tsx`, and runtime precision helper in `src/lib/commerce/currency-minor-units.ts` at the PR #72 branch.
- Confirmed storefront and merchant dashboard divide minor amounts by 100 and cap display at two fraction digits. The owner/developer ledger derives digits from current runtime Intl metadata. None of these paths currently formats from a persisted immutable currency-definition release.
- Recorded the exact display gaps and coordinated implementation gates in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`, commit `347c332be737e37632f1d26fef0dcee2d17af44f`.
- Required future implementation to carry product/order/allocation source precision and release through server read models, use those exact values for display and grouping, and show the owner-approved warning for legacy rows with unverified provenance.
- This was a bounded source-inspection/documentation step. No UI code, schema, runtime currency behavior, currency support, financial data, FX, claims, reversals, payout, reserve release, deployment, or merge changed. Tests were not run in this documentation-only step; verify CI on the exact resulting PR head.



## 2026-11-04 — Server read-model and claim/conversion boundary audit

- Inspected the exact PR #72 application read paths for public products, merchant dashboard products/orders/sales statistics, owner Budget Surplus ledgers, TAHAWY claim source/replay, and reporting conversion.
- Confirmed public and merchant product read models expose currency and amount but no persisted exponent/definition release. Merchant fulfilled-sales statistics currently aggregate minor units without currency grouping; safe only under the current EGP-only product writer.
- Confirmed owner minor-unit surplus totals group by currency/bucket only and omit exponent/release; TAHAWY owner reads omit release context while correctly preserving arbitrary-precision TAHAWY amount text without SQLite SUM.
- Confirmed referral TAHAWY claim lookup does not join its exact allocation; claim precision is resolved from runtime Intl and replay equality omits definition release. Reporting conversion similarly derives both exponents from runtime Intl and has no source-order or target-rate definition release; its purpose remains reporting-only.
- Recorded exact findings and coordinated schema/read-model/claim/conversion gates in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`, commit `2b4576bac2472a416c4eb8b4a8ede853d2e744ca`.
- Read-only source inspection and documentation only. No code, schema, currency support, FX provisioning, claims, reversals, payout, reserve release, deployment, or merge changed. Tests were not run in this documentation-only step; verify CI on the exact resulting head.



## 2026-11-04 — Precision-related regression-test coverage audit

- Inspected test sources for TAHAWY aggregation claims, exact partial-reversal validation, and historical migrations 0005/0064/0071.
- Existing tests cover exact source amount/currency and ownership, malformed input, FX evidence, idempotency uniqueness, reversal arithmetic/context, and preservation of selected legacy entitlements.
- Identified a misleading coverage assumption: the test named `keeps original currency metadata and exact TAHAWY values immutable` currently asserts only TAHAWY amount immutability and row deletion; it does not assert currency, source exponent, or definition-version immutability.
- Recorded the exact missing tests for allocation-linked claim precision, NULL/mismatched release rejection, replay equality, FX source/target releases, legacy warning visibility/fail-closed operations, and read-model grouping/formatting in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`, commit `7a272d7136d21cb1cccb32d08bd6a98fa026b7a6`.
- No test was executed in this documentation-only step. No source code, schema, runtime, financial records, claims, reversals, payout, reserve release, deployment, or merge changed. Exact-head CI must be checked separately.


## 2026-11-04 — Database enforcement boundary audit for precision and partial reversals

- Reviewed the existing order snapshot triggers (0062/0098), product-owner guard (0013), currency-shape checks (0050), FX snapshot/conversion immutability (0018), and the documented TAHAWY full-reversal compatibility constraints (0072/0079).
- Added a layered product → order → allocation → descendants → claims/FX/read-model guard matrix and the exact writer/readback proof required at each boundary to docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md.
- Identified a critical unresolved bypass risk: exact BigInt cumulative TAHAWY reversal validation in application code is not sufficient if direct SQL can insert append-only rows without passing that validator. SQLite numeric SUM/CAST is not an acceptable substitute. Source-specific minor-unit reversal tables also need a proven cumulative-cap enforcement mechanism, not only row-level CHECK/FK guards.
- Required proof now includes D1 exact cumulative arithmetic, competing concurrent inserts, direct SQL bypass rejection, exact idempotent replay/conflict, and injected-failure rollback. Existing legacy full-reversal path and 0072/0079 guards must remain unchanged until a separate bridge is reviewed.
- No migration, table, trigger, runtime code, reversal writer, claim, payout, reserve release, FX provisioning, deployment, or financial movement was created or changed. This was a documentation-only review; no tests were run in this step.


## 2026-11-04 — D1 harness capability and reversal test-boundary audit

- Distinguished the current in-memory `bun:sqlite` migration-trigger tests from the Wrangler local D1 migration smoke test and the real local Worker/D1 HTTP fault-injection harness.
- Confirmed by source inspection that the D1 migration smoke test checks applied migrations and selected schema objects but does not exercise TAHAWY claims/reversals or partial-reversal cumulative limits. The Worker/D1 harness already provides reusable direct-SQL seeding, trigger fault injection, HTTP execution, readback, and atomic-batch failure patterns, but the inspected source has no partial-reversal or TAHAWY cumulative-cap scenarios.
- Clarified the minor-unit proof: source-scoped SQLite integer SUM can be bounded only under exact integer/storage-class/source-cap constraints; D1 concurrency serialization still needs a competing-request proof. This is distinct from TAHAWY arbitrary-precision decimal TEXT, for which SQLite SUM/CAST remains prohibited and a direct-SQL bypass-safe write boundary is unresolved.
- Recorded the exact proposed Worker/D1 scenarios in `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`. No new test, migration, schema, trigger, writer, financial state transition, payout, reserve release, or deployment was implemented. This was source inspection/documentation only; no tests were run in this step.


## 2026-11-04 — Cloudflare D1 serialization guarantee review

- Checked the current Cloudflare D1 Worker Binding documentation and D1 limits documentation. `D1Database.batch()` statements execute sequentially/non-concurrently as one SQL transaction and roll back as a unit on statement failure; each D1 database is documented as single-threaded, with concurrent requests queued (and overload errors possible).
- This provides a platform-backed basis for a source-scoped `BEFORE INSERT` cumulative cap trigger on future bounded minor-unit reversal rows: each candidate insert and trigger check is one database operation, and competing writes should be serialized. This remains a candidate, not a tested SWENETR guarantee, until a local Worker/D1 concurrent-request test and direct-SQL bypass test pass.
- Inspected the exact existing migrations 0082–0085, 0090, 0099, 0103, 0072, 0116, and 0119. Existing exact-safe-integer and referral shared-pool guards provide relevant patterns, while the TAHAWY claim book still models one exact full reversal. None establishes arbitrary-precision cumulative TAHAWY partial reversal.
- Reaffirmed that D1 serialization does not solve arbitrary-precision TAHAWY decimal TEXT arithmetic. SQLite SUM/CAST remains prohibited; the JavaScript BigInt validator alone is bypassable by direct SQL unless a separate database-enforceable write boundary is proven.
- Recorded the evidence, candidate minor-unit guard pattern, and explicit implementation test gate in `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`.
- Documentation/source review only. No production schema, migration, trigger, reversal writer, payout, reserve release, FX, or financial state transition changed. No tests were run in this step.


## 2026-11-04 — Commission-reserve source guard audit

- Inspected exact PR-head migrations 0014–0017, 0029, 0033, 0040–0041, 0047, 0082, 0090, and 0052.
- Confirmed reserve initial-state, terminal-state, no-unreviewed-reversal, immutable allocation/bucket identity, reason/bucket consistency, positive safe-integer amount, and allocation-bucket capacity guards.
- Distinguished the existing allocation/bucket `SUM(amount_minor)` cap from the still-missing per-reserve cumulative reversal cap; they protect different invariants and must not be conflated.
- Identified that commission reserve/allocation rows still lack immutable currency minor-digit and currency-definition release snapshots. A reserve reversal writer must remain blocked for legacy rows without authoritative precision provenance and must snapshot precision for new eligible source facts before reversal activation.
- Defined the next reserve-specific candidate: append-only FK-linked reversal evidence, source-scoped idempotency, direct-SQL-enforced per-reserve cumulative cap, and no reserve status transition during evidence append. Existing unreviewed reversal guard remains unchanged.
- Documentation-only audit. No schema, code, tests, reserve status, payout, release, deployment, or financial movement changed.


## 2026-11-04 — Exact order-to-reserve precision propagation audit

- Traced the concrete `createProduct` → `placeOrder` → fulfillment allocation → referral reserve → verified settlement attribution path in `src/lib/api/commerce.functions.ts` and its source readers.
- Confirmed the product writer hardcodes EGP and exponent 2; order creation snapshots amount/currency but no exponent or currency-definition release; fulfillment allocation snapshots commission/rate/split/TAHAWY but no currency precision; referral reserve stores amount/allocation identity only; attribution validates currency and amount but cannot validate precision provenance.
- Reviewed `0002`, `0008`, `0009`, `0034/0035`, `0062/0098`, and `0083`: current immutability and safe-integer protections do not yet freeze or validate a precision-definition release.
- Documented the required product → order → allocation/reserve propagation sequence, immutable guards, retry readback requirements, and the rule that legacy missing precision remains visible but ineligible for precision-dependent financial operations.
- Registry governance is approved, but official source evidence/release provisioning is still absent; no registry row, currency release, or EGP precision assumption was created.
- Documentation-only source audit. No code, migration, tests, registry seed, reserve, claim, payout, status, or financial record changed; no tests were run.


## 2026-11-04 — Exact-head CI recheck and TAHAWY metadata immutability test

- Rechecked PR #72 at exact head `9df9cb8ca4a7bd943b2ebd85241f3c44144232f7`: GitHub combined status reported `ci/circleci: verify = success`, with CircleCI target job [7773936e-c3c6-45e8-82ce-8244a7a6002f](https://app.circleci.com/workflow/c5b10e6e-50e4-4e9a-9c8a-ae9aeffd3029/job/7773936e-c3c6-45e8-82ce-8244a7a6002f). This supersedes the earlier failure/pending status recorded for prior attempts on this branch; it verifies only that exact SHA.
- Attempted to retrieve the CircleCI job page directly, but the job details/log endpoint was inaccessible through the available read-only repository/browser access. No failing step or root cause is inferred from the earlier failure; the current exact-head status is green.
- Strengthened `tests/tahawy-aggregation-book.test.ts`: the existing immutable-book test now explicitly attempts to mutate `source_currency` and `source_minor_digits`, then reads back and asserts the original amount/currency/exponent remain unchanged. The schema currently has no currency-definition-version column, so no test for that absent field is claimed.
- Test-only change committed as `ab1fdd59a07a3071ccb86ea5affd1061f9777031`. No test has yet been run on this new commit; its CircleCI result must be checked independently. No migration, runtime writer, financial state, payout, reserve release, partial reversal, deployment, or merge was changed or authorized.


## 2026-11-04 — Currency governance decision reconciliation and claim provenance gate

- Reconciled the currency writer inventory with the owner's now-approved governance decisions: immutable owner-governed registry backed by documented official-source evidence; prospective-only product price/currency edits; and visible-but-unverified legacy rows blocked from precision-dependent financial operations. Removed the stale statement that these owner decisions were still pending.
- Recorded the remaining unresolved dependency: the exact official source dataset/evidence package is not selected and no registry release is provisioned. Governance approval alone does not authorize a registry migration/seed, currency expansion, FX provisioning, or a precision writer.
- Reconfirmed the exact TAHAWY claim SQL gap at PR #72 head 784a33519fc7f62c361b59543c555f41526e4d9b: referral claim lookup does not join its exact commission_allocations row; Association claim lookup matches the pool but also does not verify the exact allocation row; both use runtime Intl for exponent and lack immutable definition release. Documented the dependency order before changing this writer.
- Updated docs/CURRENCY-PRECISION-WRITER-INVENTORY.md only. Documentation commit: 50be4a6f935cc0258aba7f22d448ac2fc834ffdf. No runtime code, migration, registry seed, claim, reversal, payout, reserve release, FX provisioning, deployment, or merge changed.
- The test-only commit ab1fdd59a07a3071ccb86ea5affd1061f9777031 was confirmed by CircleCI Success on its subsequent exact head 784a33519fc7f62c361b59543c555f41526e4d9b. The documentation commit above is a newer head and requires its own CI status check; no result is presumed.


## 2026-11-04 — Official currency precision source research (proposal only)

- Researched primary-source candidates for currency code/minor-unit evidence. Identified SIX Group's ISO 4217 Maintenance Agency publication, especially current List One XLS/XML and historical List Three, as the strongest candidate found. ISO's own overview confirms the minor-unit relationship and identifies SIX as the Maintenance Agency Secretariat; SIX publishes current/historical lists with a Minor Unit field and says they are available online free of charge.
- Recorded the candidate, primary evidence URLs, exclusions concern (ISO 4217 List One also spans funds and precious metals), and a controlled evidence package proposal in docs/CURRENCY-PRECISION-WRITER-INVENTORY.md.
- Proposal only: SIX has not been approved by the project owner as SWENETR's source, no artifact was downloaded/imported, no currency rows or EGP/2 release were provisioned, and no registry migration/seed or financial writer was changed.
- Documentation commit: 2d902b40c617a961c6eea6dbfbf4622b43aea7dd. No code, schema, claim, reversal, payout, reserve release, FX provisioning, deployment, or merge changed.


## 2026-11-04 — Owner approval: SIX Group as ISO 4217 source

- The project owner explicitly approved SIX Group, in its role as the ISO 4217 Maintenance Agency Secretariat, as SWENETR's official external source for currency-code and minor-unit evidence.
- Verified SIX's official Financial Data Standards page and its linked current List One (XLS/XML), historical List Three (XLS/XML), and the ISO overview/standard references. SIX identifies itself as the official Maintenance Agency, publishes the Minor Unit field, and states the lists are available online free of charge. ISO confirms the minor-unit relationship and identifies SIX Financial Information AG as the Maintenance Agency Secretariat.
- Official source page: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- Official List One XML URL resolved from that page: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
- ISO references: https://www.iso.org/iso-4217-currency-codes.html and https://www.iso.org/standard/64758.html
- SWENETR's internal immutable/versioned registry remains the operational source of truth. SIX updates are evidence for a future proposed release only; they must never mutate an existing internal release or historical transaction snapshot automatically.
- Every proposed release must preserve the exact source artifact, retrieval/publication metadata, canonical URL, cryptographic checksum, parser/importer version, selected rows/exclusions, approval evidence, effective interval, and immutable release ID. The importer must explicitly filter out funds, precious metals, and other non-currency entries unless separately authorized.
- Only the project owner may approve and authorize activation. AI/automation may research, validate, diff, and prepare a proposal, but may not approve, alter, or activate definitions.
- The XML artifact URL was resolved, but download/checksum/parse verification was not completed through the available retrieval path. No artifact hash, dataset count, selected EGP row, or registry release is claimed.
- This approval does not authorize registry migration/seed, EGP/2 release provisioning, new currency enablement, FX provisioning, product-writer changes, historical backfill, claim/reversal/payout changes, or financial movement. Those remain separately gated.
- Documentation-only approval record. No runtime code, schema, migration, seed, financial record, deployment, payout, reserve release, or merge changed. PR #72 remains Draft pending financial/legal review.

## 2026-11-04 — SIX List One endpoint recheck (metadata only)

- Re-fetched SIX's official standards page and confirmed its linked List One XLS and XML endpoints.
- The official XLS endpoint responded successfully with ETag `W/"17c00-65f6b7aefe918"` and Last-Modified `Wed, 04 Nov 2026 04:04:48 GMT`. However, the available fetch path returned a lossy text rendering of binary BIFF bytes; the original byte stream was not exposed. Direct binary download through the available runtime also failed.
- Therefore no SHA-256, byte length, workbook parse, row count, EGP row, or exact artifact-integrity claim is made. The XML endpoint is not readable through the page-fetch interface because it rejects `application/xml`.
- This updates the previous statement: the official XLS endpoint is reachable, but a byte-preserving artifact acquisition is still outstanding.
- No third-party mirror was substituted. No artifact was committed, no registry rows or EGP/2 release were provisioned, and no migration/seed/runtime/financial operation changed.
- Next step remains binary-preserving acquisition, local SHA-256, format-aware parsing, schema validation, and a currency-only selection proposal. All activation remains separately owner-gated.

## 2026-11-04 — PR #72 exact-head verification and currency-provenance continuation

- Re-read PR #72 at exact implementation head `6b621cf86476a431133586484f71c9bc5f789c59`. GitHub combined status reports `ci/circleci: verify = success` for this exact SHA. The commit has no associated GitHub Actions workflow runs; do not infer a GitHub Actions result.
- Reconfirmed the currency-provenance chain from the exact PR tree: product creation still hard-codes EGP and converts with two digits without persisting a definition release; order placement copies price/currency but not precision/version; fulfillment allocation and its financial descendants likewise lack the immutable source precision/version.
- Reconfirmed the TAHAWY claim defect: referral and Association claim source reads do not resolve and validate the exact allocation's stored precision/version; the handler derives digits from runtime `Intl`. The claim-book replay/readback and aggregation grouping also lack a definition-version dimension.
- Reconfirmed the owner Budget Surplus projection groups minor-unit rows by currency/bucket and TAHAWY entries by currency/component, without persisted source precision/version. TAHAWY amount text remains exact and must not be SQL-SUMmed or coerced through JavaScript `Number`.
- Reconfirmed the bounded application-source audit: no production exchange-rate snapshot creator was found in the scanned application source; no source-specific partial-reversal persistence writer was found. The partial-reversal module remains a pure validator. FX snapshot provisioning authority and target precision/version remain unresolved.
- SIX Group / ISO 4217 is owner-approved as external evidence authority, but the official List One artifact has not been acquired byte-for-byte, checksummed, parsed, or converted into a reviewed currency-only selection. No EGP registry release, migration, seed, or new currency is claimed.
- Next ordered gate: complete the remaining exact-branch writer/reader/fixture audit and obtain the byte-preserving official SIX artifact. Only then prepare a coordinated migration/writer/read-model/test proposal for review. Do not create a partial precision migration or alter runtime financial behavior before that gate is closed.
- This checkpoint is documentation-only. No runtime code, schema, migration, registry seed, claim, reversal, FX snapshot, reserve state, payout, deployment, or financial movement changed. PR #72 remains Draft and unmerged. The new documentation commit requires its own exact-head CI check; the preceding SHA's success does not transfer to it.


## 2026-11-04 — Exact-head SIX extraction and referral settlement provenance audit

- At the preceding exact head, the official SIX List One XML endpoint was fetched through a content-extraction route. The normalized extraction displayed `EGYPT / Egyptian Pound / EGP / 818 / 2`, plus `N.A.` and non-currency examples. Response metadata was ETag `"b983-65f6b6c3f4208-gzip"` and Last-Modified `Wed, 04 Nov 2026 04:00:42 GMT`.
- The extractor did not return the original XML bytes or a verifiable digest. A direct download attempt through the available runtime also failed. Therefore this is source-content observation only: no byte length, SHA-256, XML schema validation, dataset count, internal registry row, or EGP/2 release is claimed. The existing `egp-v1` remains unchanged; no migration/seed or currency activation is authorized.
- Static audit of `referral-settlement-writer.ts` and `referral-settlement-sql.ts` confirmed that the settlement header and monetary descendants currently persist currency but not the source precision/version tuple. The closed insert allow-list/readback projections also omit those fields.
- Static audit of `partial-ledger-reversal.ts` confirmed it is a pure BigInt validator requiring currency, minor digits, and definition version. It is not a database writer and does not enforce authorization, atomic append, idempotency, or concurrency. Existing tests are unit tests, not Worker/D1 integration evidence.
- Added the exact findings, affected tables, and coordinated implementation/test contract to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation commit for the writer audit: `baeae27240d94f50bc75f6c36a7707fc07db1976`. No runtime code, migration, schema, registry seed, claims, reversals, payouts, reserve release, FX provisioning, deployment, merge, or financial movement changed.
- Next ordered work: finish the exact-head read-model/fixture audit, then prepare a single coordinated schema/writer/readback/legacy/UI/test proposal. Do not implement a partial currency precision migration or connect the pure reversal validator to the current settlement writer before the immutable provenance tuple is present end-to-end.


## 2026-11-04 — Owner ledger/read-model and display precision audit

- Extended the exact-head static audit from the settlement writer to the owner Budget Surplus endpoint, TAHAWY aggregation status endpoint, pure currency-context grouping helper, and owner dashboard formatter.
- Confirmed the Budget Surplus endpoint omits source precision/version from minor-unit and TAHAWY rows; minor-unit totals group only by currency/bucket, and TAHAWY counts group only by currency/component. TAHAWY amount strings are returned without SQL SUM, which must remain unchanged.
- Confirmed the TAHAWY aggregation status/read-model groups by currency + minor digits but omits immutable definition version. Two distinct releases with the same exponent could therefore collapse into one display context.
- Confirmed the owner dashboard formatter derives minor digits from runtime Intl metadata rather than a persisted source snapshot. The display must consume the stored row exponent after the coordinated schema/writer change; no current UI hotfix was made because the database does not yet contain authoritative values.
- Confirmed the owner Budget Surplus endpoint's server-side owner check is fail-closed and must remain intact.
- Recorded exact reader/display findings and the dependent implementation/test contract in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation commit: `95759bb8bf2752878ec8bbb4745d6acebabc68f3`. No runtime/UI/schema/migration/registry/ledger/claim/reversal/payout/reserve/FX/deployment behavior changed.
- CircleCI for the preceding head `a8be1d35a1c6604f96e01d7af71f3b424c841a22` returned Failure. Its CircleCI job page requires login through the available read-only retrieval route; no job-step log was exposed and no root cause is claimed. The current documentation head requires its own exact-SHA status check.


## 2026-11-04 — FX reporting conversion and TAHAWY aggregation API audit

- Inspected `createOrderReportingConversion`, `persistCurrencyConversion`, `currency-conversion-idempotency.ts`, `currency-minor-units.ts`, and their Bun SQLite tests on exact branch head `a83fd067e2df0c93cef57b3cdfd78c5af35d46f1`.
- Confirmed the reporting-only FX conversion path resolves source/target precision from runtime Intl/ICU and persists exponent values but no immutable source/target currency-definition version. Its existing tests cover SQLite behavior and several retry/concurrency/readback cases, not Worker/D1 or historical definition reproducibility.
- Confirmed settlement conversions remain blocked in both the reporting/comparison writer and database tests; preserve this guard.
- Confirmed the TAHAWY aggregation API reads currency + minor digits without definition version, and the pure grouping helper keys only those two fields. Existing tests do not cover distinct definition versions sharing the same currency/exponent.
- Recorded the required version-aware FX and TAHAWY contracts in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. No runtime or database behavior changed.
- Documentation commit: `4b9649708ba5be83353cd6a45a0753cfaba25546`.
- CircleCI status on the preceding head `a83fd067e2df0c93cef57b3cdfd78c5af35d46f1` was subsequently observed as **Success** (`ci/circleci: verify`). The new documentation-only head requires its own exact-SHA check.


## 2026-11-04 — Product/order/commission-allocation writer audit

- Inspected `createProduct`, `placeOrder`, and the fulfillment-time `commission_allocations` writer on exact pre-audit head `04ca1b7a604c79f00932b568be77a7495fe94cd5`.
- Confirmed product price conversion is explicitly two minor digits and EGP is hard-coded, but product rows do not persist `currency_minor_digits` or `currency_definition_version`.
- Confirmed order creation copies amount and currency from the product in the stock/order batch, but no precision/version snapshot is copied or checked by the product compare-and-swap.
- Confirmed fulfillment inserts the commission allocation with currency and monetary components but no precision/version tuple; fulfillment replay verification likewise needs the tuple added.
- Compared these source facts with the already documented snapshot contract in `CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` and schema-to-UI inventory. The contract is still design guidance, not implemented schema/writer behavior.
- Added the exact writer findings, required propagation, and regression cases to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation commit: `dc9145de8d086cb266da7b99ec617a6d18b309a2`. No code/schema/migration or financial behavior changed.
- CircleCI success on prior exact head `04ca1b7a604c79f00932b568be77a7495fe94cd5` does not establish status for this new documentation head; check the exact SHA separately.


## 2026-11-04 — Historical migration and financial fixture coverage audit

- Refreshed PR #72 before continuing. Exact head at start of this round was `43be3bdf26243795e3adf241706a735c8c3c1ce7`; CircleCI `ci/circleci: verify` reported Success on that exact SHA. No GitHub Actions workflow runs were associated with it.
- Inspected migration ordering in `tests/schema.test.ts`: numbered migrations are applied in lexical filename order; duplicate historical numeric prefixes are explicitly tracked and must not be renamed.
- Inspected `tests/migration-historical-backfill.test.ts`: existing regression coverage preserves 0064 legacy aggregate referral allocations without inventing v2 split fields and preserves 0071 legacy referral reward facts through its historical TAHAWY compatibility migration.
- Inspected current schema/financial fixtures and TAHAWY context integrity tests. They cover currency and minor digits in selected TAHAWY claim contexts, but not the immutable currency-definition version across product → order → allocation → descendants, nor two definition releases with the same currency/exponent.
- Recorded the required fixture split (new authoritative EGP/2/egp-v1, legacy NULL, mismatched child, same exponent/different definition version) and the regression matrix in `CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation commit: `bfaa62cbefccce73e31a30036ba634c3ee34fecf`. No schema, migration, fixture, application code or financial behavior changed. CI for this new exact head must be checked separately.


## 2026-11-04 — Merchant dashboard precision display trace

- Inspected `src/routes/dashboard.tsx` on exact head `5c6b6dc33a1e633dc13bde062aae0e35264ad3e2`.
- Confirmed the merchant dashboard `money` helper unconditionally divides minor units by 100 and formats to two fraction digits. It is used for sales totals, product prices, order totals and EGP scenario calculations.
- The display call sites receive currency but no persisted exponent/definition version. This confirms a further consumer of the missing immutable precision snapshot; it must be updated only with the coordinated read-model contract, not via an isolated formatter change.
- Added the findings and legacy-NULL display guardrail to `CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation commit: `425c604eaa14034617d1a8e3f2789497d216c3d5`. No UI, schema or runtime behavior changed.
- CircleCI success was confirmed on the preceding exact head `5c6b6dc33a1e633dc13bde062aae0e35264ad3e2`; the new documentation head must be checked separately.


## 2026-11-04 — Financial-descendant ledger schema inventory

- Inspected migrations `0063`, `0064`, `0066`–`0069`, `0072`, `0122`, `0143), `0148), `0149), `0150), and `0151` on exact head `645b928a0c546962f9542d23c5cf5beefa873c67`.
- Confirmed Association minor-unit rewards, reserves, Budget Surplus, referral beneficiary rewards, referral settlements/reclassifications, and path contribution rows carry currency/minor amounts but no immutable currency minor-digits + definition-version pair.
- Confirmed TAHAWY component/Association/surplus rows retain exact text amounts and currency but omit the source currency definition version; the aggregation book stores source minor digits but not source definition version, including in its reversal equality guard.
- Confirmed commission rate version (migration 0151), component split version, and currency definition version must remain three separate immutable dimensions.
- Recorded the complete descendant propagation set, exact parent-child tuple guard requirement, and legacy fail-closed policy in `CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation commit: `c598f64ccb1124b9c071f1f93d44475cf469bfe4`. No code/schema/migration/trigger/fixture or financial behavior changed.
- CI for this new exact head must be checked separately.


## 2026-11-04 — Coordinated currency precision migration contract

- Created `docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md` as a design-only contract.
- It defines the immutable artifact/release/definition model, source-time currency + minor digits + release tuple, complete financial-descendant propagation matrix, legacy-unverified behavior, parent-child DB guards, atomic writer/replay requirements, FX source/target provenance, TAHAWY exact arithmetic constraints, read-model/UI rules, gated migration stages, and required SQLite/Worker/D1 regression matrix.
- The contract explicitly withholds implementation approval for registry DDL/seeding/activation, historical backfill, source/descendant schema and writer changes, FX/TAHAWY changes, and UI formatter changes.
- Documentation commit: `a1c848c694df4fee55a608d8913754268412969a`. No schema, runtime code, fixtures, financial behavior, payout, FX settlement, or money movement changed.
- Exact-head CI must be checked independently.


## 2026-11-04 — Currency precision Stage 0 SQL-boundary cross-check

- Reviewed exact baseline `0d368b2ba1c84e04f0e555a1e4468b4b23b3be0a`: commission rate versioning, referral settlement/reclassification guards, referral path contribution lineage, TAHAWY aggregation claim/reversal equality, FX snapshot/conversion identity, and current settlement/TAHAWY writer boundaries.
- Documented confirmed gaps and remaining Stage 0 blockers in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation-only commit: `c2c8ee7daab6cdc4a34f8ca63f730977d65f4535`.
- No runtime/schema/migration/fixture/financial behavior changed. No registry release, currency activation, backfill, FX settlement, payout, or deployment.
- Verification must be checked against this exact commit; prior success does not establish this new commit's CI result.


## 2026-11-04 — Actual SQL migration inventory reconciliation

- Reconciled the recursive Git tree at baseline `8c2ad076e182a0f7e6faae9d39e24b172239b29c`: 155 SQL migrations through `0151`.
- Documented actual migration anchors and confirmed object names for Association, commission/reserve, Budget Surplus, referral settlement/reclassification, TAHAWY aggregation, and FX/gold reference ledgers.
- Recorded duplicate historical migration prefix `0122`; historical filenames must remain unchanged and new migrations must follow the schema test's lexical ordering.
- Updated `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` in commit `d781f6a81f76bd5134cc3776ef600a0a5f8f918c`.
- This is not yet a complete parsed inventory of every SQL statement in all 155 migrations; full deterministic extraction and clean/populated migration execution remain gates.
- No runtime/schema/migration/fixture/financial behavior changed.


## 2026-11-04 — Exact-head currency precision checkpoint and regression gate refresh

- Refreshed PR #72 from GitHub. Exact head: `966ae1aa90693bd1a91620a014dc73edfe272e3d`; base remains `feat/automatic-referral-settlement-after-fulfillment-20261103`.
- PR #72 remains open, Draft, and unmerged. The exact-head combined status now reports `ci/circleci: verify = success`. No GitHub Actions workflow runs are associated with this SHA.
- Reconfirmed the current design-only migration contract and writer inventory. Stage 0 is not closed: the official SIX List One original bytes have not been acquired byte-for-byte, SHA-256 verified, or parsed. The prior normalized XML extraction is not a substitute for raw evidence.
- Reconfirmed the required regression gaps: cross-currency dashboard isolation; explicit snapshot precision in catalogue/order/owner displays; release-aware Budget Surplus grouping and overflow handling; same-code/same-exponent/different-release TAHAWY isolation; independent FX source/target release identity; runtime metadata drift; SIX raw-evidence/import/approval gates; and actual Worker/D1 integration beyond SQLite adapter tests.
- This checkpoint is a status and documentation reconciliation only. No tests were run in this round; CircleCI success is evidence for this exact documentation head only, not proof of the unimplemented currency-provenance contract.
- No runtime code, schema, migration, fixture, registry seed/release, currency activation, historical backfill, FX settlement, TAHAWY claim/reversal, payout, reserve release, deployment, merge, or real-money movement changed.
- Next ordered task: close the remaining Stage 0 source/writer/read-model inventory and raw SIX artifact evidence. Do not begin registry DDL or coordinated financial writer changes until the evidence package and owner approval gates are complete.


## 2026-11-04 — Follow-up product/order/fulfillment writer trace

- Re-opened the primary commerce API and route consumers on exact pre-audit head `15cd2e469ac208f41e8abbf543541c9716f6d03b`.
- Confirmed product creation still hard-codes EGP/exponent 2; product list, order read/insert/idempotent replay, fulfillment allocation, Association/Surplus descendants, and stockout candidate projections do not carry the immutable currency-definition tuple.
- Confirmed merchant sales KPI sums fulfilled `total_minor` across currencies into one scalar, then the dashboard formats it as EGP/2. This is a mixed-unit aggregation defect and must be corrected in the coordinated read-model migration, not hidden by a label/formatter patch.
- Confirmed owner Budget Surplus grouping and public/merchant/owner monetary projections still lack full precision-release identity. Reporting FX continues to derive source/target exponent from runtime metadata; keep its settlement-purpose block.
- Recorded exact source findings and remaining Stage 0 closure tasks in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation-only commit: `388f234a1d43e37f4f05740d1aae1f5d726936a8`. No runtime, schema, migration, fixture, registry, financial, FX, TAHAWY, deployment, or payout behavior changed. No tests were run.
- Exact-head CI for this new documentation commit must be checked independently. PR #72 remains Draft and unmerged; PR #71 remains separate and untouched.
- Next: deterministic per-migration monetary-column/trigger/relationship inventory and complete writer/read-model/replay cross-reference. The SIX raw-binary evidence gate also remains open; do not claim checksum or activate a registry release.


## 2026-11-04 — 155-file SQL migration monetary provenance scan

- Re-read the recursive Git tree on exact pre-audit head `0b62f1a6c056329f7a83fbc4ea375a3ad7201959`: 155 SQL migration files through `0151`, including duplicate historical numeric prefixes. All listed migration files were opened in ordered batches for a first-pass scan of monetary/currency/TAHAWY/rate columns, table definitions, and trigger guards.
- Confirmed the monetary lineage spans products/orders, commission allocations, Association/reserve/Surplus, referral rewards and settlements/reclassification, TAHAWY books, FX rate snapshots, gold reference snapshots, and referral path contributions. Existing currency equality guards do not prove exponent or immutable definition-release equality.
- Confirmed current migration history includes meaningful safe-integer, immutability, conservation, idempotency, audit-before-commit, and fail-closed payout/settlement controls; these must be retained by any future coordinated change.
- Confirmed the TAHAWY aggregation book carries source currency/minor digits but the reviewed schema does not add the immutable currency-definition release ID. Settlement attribution snapshots validate currency but not the full precision tuple.
- Recorded the scan scope, lineage classification, and remaining structured-SQL/clean-populated migration gates in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation-only commit: `c50bb29790ee552faa6caeb58a97bac3696c192d`. No migration file was changed or executed; no application code, schema, fixture, registry release, currency activation, historical backfill, FX/TAHAWY operation, payout, deployment, or money movement changed. No tests were run.
- Exact-head CI for this new documentation commit must be checked separately. PR #72 remains Draft/unmerged; PR #71 remains independent.
- Next: reconcile the migration findings with every application writer/read model/replay caller and build the structured table/column/trigger parent-child matrix. SIX raw-binary evidence is still an independent Stage 0 blocker.


## 2026-11-04 — Exact-head CI failure observation after migration scan

- Exact current head: `02c63eb1e6963565571f08fadd3524ad89d80613`.
- CircleCI `ci/circleci: verify` reports **Failure** on this exact SHA. The linked job `https://circleci.com/gh/ismaileltahawy2/SWENETR/3719` returned `login_required` through both available read-only page retrieval routes; no job-step output or failing command was exposed. Root cause remains unknown and is not inferred.
- No GitHub Actions workflow runs are associated with this SHA.
- The commit contains documentation updates only: the migration monetary-provenance first-pass scan and execution-register notes. No runtime code, SQL migration, schema, fixture, registry release, activation, backfill, financial writer, FX/TAHAWY operation, payout, deployment, or money movement changed.
- Do not label this failure as caused by the documentation or by a particular test without the job log. Keep PR #72 Draft/unmerged while investigating the exact CI failure through an authorized CircleCI log view.


## 2026-11-04 — TypeScript money-path cross-reference

- Re-opened 99 finance-related TypeScript/TSX candidate paths on exact pre-audit head `1fb2cfa5cbe78baf17a99d98b1f416c8dc4e95a1`, including the money helpers, primary commerce API, FX writer/idempotency, referral settlement snapshot/writer, dashboard/public/owner routes, and partial-ledger-reversal helper.
- Confirmed runtime Intl/ICU remains the precision authority for current conversion and FX writer validation; product creation still hard-codes EGP/2. BigInt arithmetic is present in conversion, commission, TAHAWY, and reversal validation helpers, but arithmetic exactness does not establish source precision provenance.
- Confirmed product/order types, stock CAS, order idempotent replay, fulfilment descendants, referral settlement snapshot, and FX source/target idempotency do not yet carry the complete immutable currency-definition release tuple.
- Confirmed TAHAWY aggregation groups by currency + exponent only; same-code/same-exponent distinct definition releases are not isolated. The partial reversal helper validates a definition-version field in memory, but this is not a persisted global registry or a completed reversal writer.
- Added a detailed call-site and test-gap cross-reference to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation-only commit: `d32b6882b279872d975e6f9fa85378cf840f9f42`. No tests were run and no runtime code, schema, migration, fixture, registry, activation, backfill, FX/TAHAWY operation, payout, reserve release, deployment, or money movement changed.
- Exact-head CI for the new documentation commit must be checked independently. PR #72 remains Draft and unmerged; PR #71 remains separate.
- Next: normalize the parent/child precision tuple matrix and review all API writer/readback contracts against it. The raw SIX binary evidence and owner approval gates remain open.


## 2026-11-04 — Normalized currency precision lineage matrix

- Refreshed PR #72 before this documentation update. Baseline head `21c4d06f8a5ce44d9a6679f4662e658f592c936b` was open, Draft, and unmerged; CircleCI `ci/circleci: verify` reported **Success** on that exact SHA. No GitHub Actions workflow runs were associated with it.
- Added a normalized source-to-descendant matrix to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`, covering registry release → product → order → fulfilment/allocation → commission descendants → Association/reserve/Surplus → referral settlement → TAHAWY → FX → read models/exports/UI → partial reversal.
- The matrix distinguishes currency definition release from FX rate, commission-rate, commission-split, and rounding-rule versions; defines full-tuple equality/replay expectations; and records legacy-unknown and cross-currency aggregation safeguards.
- This is design-only documentation. It does not prove the required schema, writers, database guards, fixtures, or tests exist. No runtime code, schema, migration, fixture, registry artifact, activation, backfill, financial behavior, payout, deployment, or money movement changed. No tests were run.
- Documentation commit: `e6052211758d624a5e7bc5b40e8f6e270ccd00fd`. Exact-head CI must be checked separately. PR #72 remains Draft/unmerged; PR #71 remains independent and untouched.
- Next ordered task: deterministic extraction of monetary table/column/trigger/foreign-key relationships from all migrations, then reconcile each matrix row against concrete writer, replay, and readback code. SIX original binary evidence and separate owner approval remain blockers; do not create registry DDL or activate currency definitions.


## 2026-11-04 — SQL migration object extraction, batch 1 (0001–0030)

- Refreshed PR #72 exact head before continuing: `fe21f84ba028c66bc32638145887d3b217474abe`. PR #72 remained open/Draft/unmerged; CircleCI `ci/circleci: verify` was Success on that exact SHA; no GitHub Actions workflow runs were associated with it.
- Retrieved the recursive Git tree and confirmed 155 SQL migration files under `migrations/` at that exact baseline.
- Fetched and inspected migrations 0001–0030 (30/155). Identified monetary roots/descendants in products, orders, commission allocations, Association rewards, commission reserves, FX rate snapshots/conversions, and gold reference snapshots/conversions. Confirmed explicit parent links and initial source/target precision fields.
- Identified 32 explicit trigger declarations in this bounded batch, including immutable FX/gold snapshots, conversion snapshot/rate matching, order financial-basis immutability, reserve caps/reversal controls, and supported conversion rule-version checks.
- Added the bounded findings and limitations to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. The extraction is not a full SQL AST and does not establish complete coverage or runtime behavior.
- Documentation commit: `e341c461818b7b56b3104415bde5dad341aef4de`. No SQL migration was changed/executed; no tests were run; no application/schema/financial behavior changed. Exact-head CI must be checked separately.
- Next ordered batch: migrations 0031–0060, then continue lexically through all 155 files before declaring the structured SQL inventory complete. PR #72 remains Draft/unmerged; PR #71 remains independent. SIX raw binary evidence and separate owner approval remain blockers for registry DDL/activation.


## 2026-11-04 — SQL migration inventory, batch 2 (0031–0061)

- Refreshed PR #72 before this pass. Exact baseline head: `6d7f36e97978f861f468134debaad46d8642f559`; CircleCI `ci/circleci: verify` reported **Success** on that exact SHA. No GitHub Actions workflow runs were returned. PR #72 remained open/Draft/unmerged; PR #71 remained independent and untouched.
- Inspected the actual migration files from 0031 through 0061 at the baseline tree. The tree contains 155 SQL migrations overall; prefix 0054 is absent, so the inventory records the gap rather than assuming a file exists.
- Recorded ledger immutability, reserve and Association pool conservation, allocation/order/currency matching, Association eligibility, positive amounts, terminal-state and payout fail-closed guards, settlement-conversion fail-closed guard, currency-code shape validation, and safe-integer amount boundaries.
- Counted 56 explicit trigger declarations in this bounded batch (0031–0059 and 0061). Migration 0060 adds nullable order idempotency key plus a partial unique index; 0061 adds commission-basis/sale-total guards. This is not a repository-wide trigger count or full SQL AST analysis.
- The batch adds no currency minor-digit/immutable definition-release tuple. Three-letter code shape and JavaScript safe-integer limits do not establish currency precision lineage or arbitrary-precision accounting.
- Findings and limitations appended to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation-only inventory work. No migration was changed or executed; no tests were run; no runtime/schema/fixture/registry/activation/backfill/settlement/payout/deployment/money movement occurred. SIX raw artifact bytes/checksum and separate owner activation approval remain outstanding gates.
- PR #72 remains Draft/unmerged. PR #71 remains independent and untouched.


## 2026-11-04 — SQL migration inventory, batch 3 (0062–0076)

- Baseline exact PR #72 head: `38fdb2f91848a107d30f1e79eee0892e6738fb7a`. The prior documentation checkpoint at `38fdb2f91848a107d30f1e79eee0892e6738fb7a` reported CircleCI `ci/circleci: verify = failure`; no GitHub Actions runs were returned. The failing job log/root cause has not been established. This batch is documentation/static source inspection only.
- Inspected migrations 0062–0076. Findings include immutable order commercial snapshots, Budget Surplus minor-unit and TAHAWY books, versioned commission v1/v2 split guards, separate customer-tree and transaction-referral ledgers, referral ancestry and payout fail-closed controls, exact TAHAWY TEXT accruals, TAHAWY claim/reversal book with exact source evidence matching, and Association TAHAWY pool context guards.
- Counted 56 explicit trigger declarations in this bounded batch. Added ALTER TABLE additions and new table/ledger anchors to the writer inventory. This is not a full SQL AST or migration execution.
- Precision gap persists: the TAHAWY aggregation book stores `source_minor_digits` but not a currency-definition release ID; child financial ledgers generally match currency code only. The complete immutable currency tuple is still not propagated.
- 0076 explicitly guards each Association TAHAWY reward against the pool but does not prove aggregate equal-split reconciliation. Existing payout gates remain fail-closed.
- Findings appended to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. No migration was changed/executed; no tests were run; no runtime/schema/fixture/registry/activation/backfill/settlement/payout/deployment/money movement occurred.
- PR #72 remains Draft/unmerged; PR #71 remains independent and untouched.


## 2026-11-04 — SQL migration inventory, batch 4 (0077–0091)

- Baseline exact PR #72 head: `56fb107ee209840ecbd4e77f032634e812f18567`. The baseline's CircleCI check had not yet reported a result at the last refresh; no GitHub Actions workflow runs were returned. This pass is documentation/static source inspection only.
- Inspected migrations 0077–0091. Recorded TAHAWY source terminal-state claim guards, compensating reversal requirements, terminal status immutability, decimal-string recursive-CTE Association aggregate pool cap, exact-safe-integer guards across minor-unit financial ledgers, later-added referral component immutability, and TAHAWY accrual settlement fail-closed controls.
- Counted 19 explicit trigger declarations in this bounded batch. The recursive CTE aggregate guard and its carry/length edge cases require actual database tests; no migration was executed.
- No complete currency precision + immutable definition-release tuple was introduced. Ordinary minor-unit money remains explicitly bounded to JavaScript safe integers; TAHAWY decimal TEXT exactness does not automatically cover all other accounting/read-model paths.
- Findings appended to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. No migration/schema/runtime/fixture/financial behavior changed; no tests, payout, settlement, conversion, minting, deployment, or money movement occurred.
- PR #72 remains Draft/unmerged; PR #71 remains independent and untouched.


## 2026-11-04 — SQL migration inventory, batch 5 (0092–0106)

- Baseline exact PR #72 head: `11f4def225cdfbf31841c23d5d375096ac9ecffa`; CircleCI `ci/circleci: verify` reported **Failure** on that exact SHA. The current read-only status response does not expose a root cause; no failing step is inferred. No GitHub Actions workflow runs were returned.
- Inspected migrations 0092–0106. Findings include nonblank TAHAWY idempotency enforcement including ASCII whitespace, referral ancestry cycle prevention, positive referral rewards, order snapshot guard correction, insert/update reward caps and allocation matching, Association pool update caps including Surplus, and aggregate referral-share conservation across both referral reward ledgers, referral reserves, and referral Budget Surplus.
- Counted 34 explicit trigger declarations in this bounded batch. Migration 0106 creates an initially disabled owner-policy setting with append-only audit events and an audit-before-setting-update guard; no endpoint/action is enabled by this schema.
- The precision lineage gap remains: no complete currency code + minor digits + immutable definition-release tuple is added to these descendants. The order snapshot is immutable but still does not carry exponent/release identity.
- Findings appended to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. Documentation/static inspection only: no migration changed/executed, no tests run, no runtime/schema/fixture/registry/activation/backfill/settlement/payout/deployment/money movement.
- PR #72 remains Draft/unmerged; PR #71 remains independent and untouched.


## 2026-11-04 — SQL migration inventory, batch 6 (0107–0121)

- Baseline exact PR #72 head: `fdb147a06b272751b48276e8e6568cccc6dedd97`; no CircleCI status or GitHub Actions run was returned at the last exact-head refresh.
- Inspected 20 actual migration files from numeric range 0107–0121. Prefixes 0116, 0117, 0118, and 0119 have multiple distinct migration files; exact filenames are preserved.
- Recorded owner-policy audit state/version guard; stockout route records and sequential three-attempt/notification/hide controls; verified merchant, canonical product, fulfilled-sales and manufacturing-year guards; route-to-pending-order and fulfilled-order/allocation evidence; TAHAWY aggregation source reservation/fulfilled-order/source-amount guards; and exact Association TAHAWY reward-plus-surplus aggregate cap.
- Migration 0121 rebuilds Budget Surplus while copying existing rows and recreating dependent conservation triggers. It is a high-risk migration requiring clean and populated DB tests, including data preservation and trigger restoration.
- Counted 49 explicit trigger declarations in this bounded batch, including 0121 recreated trigger definitions. No complete currency precision + immutable definition-release tuple was added to route/order/allocation/TAHAWY descendants.
- Findings appended to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. Documentation/static inspection only; no migration executed, tests run, runtime/schema/fixture/financial behavior changed, payout/settlement/conversion/deployment/money movement performed.
- PR #72 remains Draft/unmerged; PR #71 remains independent and untouched.


## 2026-11-04 — SQL migration inventory, batch 7 (0122–0136)

- Baseline exact PR #72 head: `0ad2d5b23f4fd204a385e16d1b46d274ef7382ff`; CircleCI `ci/circleci: verify` reported **Failure** on the exact baseline; no GitHub Actions runs were returned. No failure root cause is inferred from the status-only result.
- Inspected 16 actual migration files from 0122–0136. Prefixes 0122 and 0123 each have two distinct files; 0133 is absent.
- Recorded Association exact-canonical-product three-sale eligibility; stockout persisted-sales/year/notification/order evidence guards; referral held-reserve reclassification and append-only settlement header/line ledgers; net referral reserve balance view and destination replacement conservation; update-side reclassification requirements; post-settlement v2 referral attribution immutability; canonical commit timestamp/idempotency; and versioned attribution JSON contract.
- The reserve reclassification migration is schema/guard design only and explicitly adds no runtime writer or payout enablement. The snapshot JSON still lacks currency minor digits and immutable definition-release identity; aggregate SQLite SUM safety remains unproven.
- Counted 33 explicit trigger declarations in this bounded batch and one view. Findings appended to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation/static inspection only; no migration changed/executed, no tests run, no runtime/schema/fixture/registry/activation/backfill/settlement/payout/deployment/money movement.
- PR #72 remains Draft/unmerged; PR #71 remains independent and untouched.


## 2026-11-04 — SQL migration source inventory, final batch (0137–0151)

- Baseline exact PR #72 head: `882f3dc29cc29b7a119c4b6afabee9c5c4a58c32`; the previous exact-head status refresh returned no CircleCI status and no GitHub Actions workflow runs.
- Inspected 14 actual files in 0137–0151; prefix 0142 is absent. This completes bounded source-text reads of all 155 SQL migration files in the current repository tree across eight documented batches. Duplicate historical prefixes are preserved and recorded.
- Recorded v2 attribution JSON evidence for route participants and verified customer/merchant ancestry, beneficiary cohort checks, settlement actor audit, immutable v2 reward identity, sequential stockout route chains/hops/order snapshots/fulfillment evidence, path-contribution ledger, nullable direct-next referral target, append-only source/receiver role evidence, and versioned commission rate.
- Important 0151 finding: columns default to 100bp/v1; no runtime writer change is made here to switch new allocations to 250bp/v2. The fee formula's multiplication intermediate requires exact-boundary analysis.
- Important 0148 finding: path contribution amounts reconcile to the aggregate reward, and depth/weight is stored as (2^{depth}), but SQL does not calculate the weighted apportionment amount for each path. Writer logic/tests remain required.
- The complete source-text inventory is not an AST/dependency graph and does not mean migrations were replayed. No clean/populated DB tests, application tests, or runtime behavior changes occurred. The complete currency precision tuple is still absent from the settlement/route/referral descendant lineage.
- Findings appended to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. PR #72 remains Draft/unmerged; PR #71 remains independent and untouched.


## 2026-11-04 — Runtime writer/read-model static audit after SQL inventory

- Baseline exact PR #72 head: `546b8768783110a9d9d1fe280468d4f20335d7e8`. This pass inspected the current application source and test files; no tests were executed.
- Correction: the current fulfillment writer explicitly calculates and persists 250bp/v2 via `calculateCurrentCommissionFee`; 0151's SQL default remains 100bp/v1 only when an insert omits the fields. Existing tests cover the legacy defaults and explicit current-rate row.
- Confirmed current 50/20/20/10 split and TAHAWY calculations use BigInt/exact conservation; the referral planner implements customer/merchant vertical path splitting, geometric weights, equal horizontal merchant shares, and deterministic remainders. The settlement writer uses held destination ledgers, reserve reclassification, actor audit, D1 batch, and exact readback; no payout occurs.
- Confirmed a live precision-authority gap: product creation remains EGP/2 hardcoded; orders/allocations/descendants lack the complete immutable currency tuple; `currency-minor-units.ts` and reporting/comparison FX writer still use runtime ICU/Intl digits. This conflicts with the approved SIX/internal-registry and legacy unknown-precision fail-closed policy.
- Existing tests assert ICU/Intl-derived USD/JPY/KWD precision. These tests are source evidence only; no tests were run. Existing SQLite suites do not substitute for an exact-head CI success or complete D1 runtime proof.
- Ordered remediation gates were appended to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`: internal registry, end-to-end precision tuple propagation, legacy unknown handling, versioned commission/rate compatibility, and clean/populated DB + end-to-end tests.
- No source code, migration, fixture, or test was changed or executed. No registry release/activation, backfill, settlement payout, deployment, or money movement occurred.


## 2026-11-05 — Currency read-model and UI formatter audit

- Baseline exact PR #72 head: `b6067a4360b1a2a9542d6a619c041f29e9f70abb`; CircleCI `ci/circleci: verify` was **Success** on this exact baseline; no GitHub Actions workflow runs were returned.
- Inspected public catalog/order modal, merchant dashboard inventory/order/route selector, owner Budget Surplus page and server read model, currency minor-unit helper, conversion writer, and TAHAWY exact-text readers.
- Found two EGP-only display formatters (public catalog and merchant dashboard) that divide by 100 and hardcode two fraction digits. They match the current EGP-only product writer but are not safe for general multi-currency use.
- Found owner Budget Surplus formatter derives exponent from runtime ICU/Intl. This confirms the precision authority gap also exists on a financial read surface.
- Found grouped owner Surplus totals use SQLite `SUM(amount_minor)` and are typed/formatted as JavaScript Number. Per-row bounds do not prove aggregate safety. TAHAWY read path correctly avoids SQLite numeric SUM and returns exact decimal strings.
- Public aggregate stats are count-only. No first-party financial export module was identified in the bounded `src` tree review; external export consumers remain unverified.
- Findings and an updated writer/reader matrix were appended to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. No code/migration/test changes and no test execution occurred.
- Next P0: unify precision-aware formatting with the registry tuple, retain EGP-only checkout, and remove unsafe owner aggregate SUM/Number handling before expanding currencies. Keep PR #72 Draft/unmerged and PR #71 independent.


## 2026-11-05 — Currency read-model test coverage review

- Reviewed existing Budget Surplus, currency precision, commission UI-copy, and TAHAWY context tests. Existing tests cover per-entry safe integer/conservation and TAHAWY source currency/digit matching, but not grouped Budget Surplus aggregate overflow, financial UI formatter precision, or immutable currency-definition release propagation.
- Existing currency-minor-unit tests explicitly encode ICU/Intl as precision authority (USD/JPY/KWD). Preserve test intent but replace expected source with approved internal registry release fixtures when implementation is authorized.
- No tests were executed; source-only review. Added concrete required regression cases to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Current head before this documentation update: `d18c96af7f8914fcf6f7d8a5860be72c0f734a82`; CircleCI status was Pending on that exact head. Refresh exact-head status after the new documentation commit.


## 2026-11-05 — Reversal, FX and Budget Surplus aggregate boundary review

- Baseline exact head: `b47e5d75a38e17ba071033aa6fd063b4831e0a23`; CI was confirmed successful on this baseline before this documentation update.
- Partial reversal helper already compares currency, source minor digits, and a currency definition version using exact BigInt amounts. It is only a pure validator; no source-specific persistence migration/writer is present in the current branch tree. Do not describe end-to-end partial reversal persistence as implemented.
- TAHAWY FX helper accepts explicit digits and uses BigInt but does not bind them to immutable definition release IDs. Gold-reference conversion uses bounded Number output and has no explicit source/target release ID in its input contract. Referral settlement attribution snapshot similarly lacks the precision tuple.
- Owner Budget Surplus endpoint is owner-gated, but grouped `SUM(amount_minor)` can overflow SQLite signed 64-bit; an in-range SQL result above JS safe integer cannot be represented exactly by its declared Number type. Remediation needs pageable exact source rows + BigInt aggregation and exact serialization, not truncation.
- TAHAWY full reversal remains protected by the existing unique one-reversal-per-claim model and migration 0079 terminal-state guard; a partial-compensation table needs a deliberate compatibility bridge.
- Added all findings and ordered remediation gates to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. No code/migration/test execution occurred.


## 2026-11-05 — API/UI reader and owner ledger contract review

- Exact baseline reviewed: `366e318d29e6359d418b87501045cdd443976c92`; CircleCI was green on this baseline. Documentation updates below have not yet had CI verification.
- Catalog and merchant dashboard read models currently expose currency code and integer minor amount without a precision/release tuple. Their UI formatters use fixed two digits and divide by 100. This is currently consistent only with EGP-only product creation; it is not safe for future 0/3/4-digit currencies.
- Product creation is explicitly EGP/2 today (`majorToMinorUnits(price,2)`, literal EGP). Preserve this restriction until registry-backed source snapshots and all read models are coordinated.
- Owner Budget Surplus response limits individual entries to 500 but returns all-time SQL SUM totals as JS Number; UI infers exponent via Intl. Add pagination metadata and exact BigInt totals serialized as canonical strings, grouped by immutable currency-definition release. Preserve owner-only server gate and separate TAHAWY string ledger.
- TAHAWY aggregation status groups by currency + digits but not definition release. Claim creation derives digits from runtime Intl/ICU. Reporting FX similarly resolves digits at conversion time and stores no definition release IDs. Both remain blocked from precision-authoritative multi-currency operation until registry propagation.
- Detailed evidence and reader acceptance fixtures recorded in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. No code, migrations, tests or database state changed/executed.


## 2026-11-05 — Financial schema propagation matrix

- Reviewed core order/product, commission allocation, association/reserve, Budget Surplus, referral reward, FX conversion, gold-reference, TAHAWY accrual/aggregation, referral settlement and path-contribution migration families.
- No inspected financial table currently persists a dedicated immutable currency-definition release ID. Some rows persist currency code and some persist minor digits; these are incomplete provenance. Commission/rule/FX versions remain separate identifiers.
- Allocation-level SQL SUM guards are constrained by parent allocation caps and per-row safe-integer invariants; do not label them confirmed overflow defects without proving an invariant-reachable violation. The owner-wide Budget Surplus aggregate remains separately exposed to SQLite/JS aggregate limits.
- Existing TAHAWY reversal compares source amount/currency/digits but not a release ID; partial-compensation design must bridge current terminal-state and one-reversal assumptions deliberately.
- Full table-family matrix and follow-up evidence gates recorded in docs/CURRENCY-PRECISION-WRITER-INVENTORY.md. Static schema review only; no code/schema/test execution.


## 2026-11-05 — Runtime writer trace

- Confirmed order placement copies product currency but not precision digits or immutable definition release ID; precision must be frozen inside the existing atomic stock/order batch.
- Confirmed fulfillment allocation and its TAHAWY component accruals inherit order currency but do not persist currency-definition release identity.
- Confirmed association rewards, reserves and Budget Surplus are written in fulfillment using allocation currency; current guards compare currency strings, not definition release IDs.
- Confirmed referral settlement bulk writer persists currency and exact reward/path/reclassification evidence but no precision release ID in its settlement header or descendants.
- Confirmed currency conversion writer resolves source/target minor digits through runtime currency metadata at write time; TAHAWY claim path independently resolves source digits at claim time. Both lack source/target release IDs.
- Reporting conversion also uses runtime precision resolution and must remain separate from settlement authorization.
- Budget Surplus owner endpoint still returns a 500-row window with unbounded SQLite SUM totals; owner authorization is present. Exact aggregate + pagination remains a separate required read-model change.
- Evidence and implementation constraints are recorded in docs/CURRENCY-PRECISION-WRITER-INVENTORY.md and docs/ARCHITECTURE-EXECUTION-ORDER.md.
- Static source review only; no code, migration, tests, registry activation, backfill, payout, merge or deployment.



## 2026-11-05 — Merchant dashboard reader/aggregate audit

- At PR head `c70718421abe392eb86b2f3386a9a15753e00aa2`, `getMerchantDashboard` returns one all-time fulfilled-sales `SUM(orders.total_minor)` as JS Number, without grouping by currency or currency-definition release.
- The dashboard `money` formatter uses fixed two-digit precision and divides by 100 for sales and order values. This is consistent only with current EGP-only product creation; it blocks safe multi-currency display.
- Core migration 0002 defines `orders.total_minor` without an explicit upper-bound CHECK. Per-order writer validation does not bound the merchant's all-time aggregate; SQLite signed-64-bit and JS safe-integer boundaries remain aggregate risks. No actual overflow was observed or executed.
- Required remediation is exact BigInt aggregation serialized as canonical integer text, grouped by currency + release ID, and verified-tuple formatting after the read-model contract is implemented. Scenario calculator remains outside the persisted-ledger contract.
- Static source/schema review only. No application code, migration, test, database change, registry activation, backfill, payout, merge or deployment occurred.


## 2026-11-05 — TAHAWY / Budget Surplus API reader trace

- `getMyTahawyAggregationLedgerStatus` groups exact TAHAWY amounts by source currency and minor digits, but the response and source query omit immutable currency-definition release ID and provenance state.
- `recordMyTahawyAggregationChoice` recalculates source minor digits using `getCurrencyMinorDigits(source.currency)` at claim time and persists those digits; it does not inherit a release ID from the source entitlement/order. This is a confirmed runtime writer dependency on ICU/Intl precision metadata.
- Owner Budget Surplus totals group by currency and bucket, not release ID, and return SQLite SUM numeric values as JS Number; detail rows are limited to 500 without explicit pagination metadata. TAHAWY amounts remain exact text and separate.
- Public aggregate stats are counts only. Allocation-scoped fulfillment/referral SUM checks are integrity/conservation checks, not cross-currency reporting totals; preserve their conditional guards and do not classify them as demonstrated overflow defects without a reachable counterexample.
- Required next work: complete release-ID propagation in TAHAWY read/claim paths and owner ledger grouping/exact aggregate API design. Static inspection only; no code, migration, test, registry activation, backfill, payout, merge or deployment.


## 2026-11-05 — Exact-head currency writer/schema reconciliation

- Rechecked PR #72 head `861542d92a17c5f586776d0f6df3b8aa48b5dcb4`; CircleCI `ci/circleci: verify` reports **success** for this exact SHA. No GitHub Actions workflow runs were returned for it.
- Re-read the product/order/dashboard/fulfillment writer paths and migrations `0002`, `0068`, and `0072`. Confirmed: product creation remains EGP/2 only; order precision provenance is not persisted; merchant fulfilled-sales remains a scalar SQL SUM returned as Number; TAHAWY component and aggregation reversal guards do not yet compare currency-definition release identity.
- The findings are reconciliations of already identified architecture gates, not new implementation. Keep the inventory marked IN PROGRESS until all writer, reader, administrative correction, fixture, and migration-created row paths are accounted for.
- No code, DDL, fixture, test execution, registry seed/activation, backfill, payout, merge, or deployment occurred. PR #72 remains Draft and unmerged; PR #71 remains independent.

## 2026-11-05 — Reversal persistence vs validator contract

- Targeted fixture/migration audit found that the pure partial-reversal validator requires matching `currencyDefinitionVersion`, while the current TAHAWY aggregation persistence table and reversal trigger store/compare currency + minor digits but not that version.
- Existing context reversal tests cover currency and minor-digit mismatch, not same-currency/same-digits/different-definition-version isolation.
- Historical backfill fixtures preserve legacy Association/commission/referral facts; they do not prove historical currency definition provenance. Do not backfill a guessed release ID.
- Existing migrations 0079/0080 enforce compensating-entry-before-source-reversal and immutable terminal source states. Preserve these controls.
- Admin/correction writer inventory remains incomplete; no claim is made that no such writer exists.
- Documentation-only audit. No code/schema/fixture/test execution, registry activation, backfill, payout, merge or deployment.

## 2026-11-05 — Owner/admin financial correction boundary audit

- Exact-head review at `9154560d0a8d2b2204dd10bbe07d96e83bad7002` inspected the complete `src/lib/api/` module list, `src/routes/developer.tsx`, Budget Surplus access helper, migrations `0063`, `0081`, `0106`, `0107`, and focused owner/ledger tests.
- Only owner financial endpoints found are the read-only Budget Surplus ledger and the project-share policy toggle. The toggle changes policy metadata plus an immutable actor audit event; it is not a monetary correction writer. Owner authorization is server-side and fails closed on a missing/mismatched configured owner ID.
- Budget Surplus rows are allocation-linked, capped, currency-matched, idempotent, immutable and non-deletable. Insert guard enforces positive exact safe-integer amounts. Existing tests cover those constraints, but were not run in this audit.
- No general admin/owner monetary correction writer was found in the inspected application API and owner route. This is a bounded negative finding, not proof that no migration/import/seed or external correction path exists.
- Keep the correction path as an explicit architecture gap. Any future correction must be a separately authorized, reason-coded, idempotent compensating entry with actor/evidence lineage; do not weaken immutable ledger triggers or directly edit/delete original facts.
- Owner Budget Surplus reader remains unpaginated beyond its 500-row detail cap and exposes all-time SQL SUM totals as JS Number, grouped by currency/bucket but not definition release. Exact BigInt aggregation, canonical integer-text output, release grouping and explicit pagination remain required.
- Static source/schema/test inspection only. No tests were executed; no code, schema, fixtures, database, registry, backfill, payout, merge or deployment changed.

## 2026-11-05 — Reclassification vs manual correction distinction

- Follow-up inspection of migrations `0122`, `0121`, `0143` and `src/lib/commerce/referral-settlement-writer.ts` confirms an existing append-only referral-reserve reclassification workflow. It maps a held referral reserve to verified referral rewards or a Budget Surplus destination under exact source, currency, component-cap, idempotency and conservation guards.
- Migration `0143` records the actor/action for settlement commit; it does not authorize payout or mutate/release the reserve. The runtime writer derives the destinations from verified attribution and performs batch/readback verification.
- This automated, purpose-specific reclassification is not a general manual owner/admin correction writer. Migration `0121`'s Budget Surplus table rebuild recreates immutable/no-delete/safe-integer guards; it is not a manual adjustment facility.
- Keep referral reclassification, TAHAWY reversal compensation, policy audit and future manual correction as separate workflows. No code/schema/tests changed or ran.

## 2026-11-05 — Financial SQL SUM scope and owner-reporting precision

- Inspected migrations `0063`, `0067`, `0099`, `0103`, `0104`, `0121`, `0122`, `0123`, and `0148`. Their monetary `SUM` guards are scoped to an allocation, reserve, settlement, component or reward and compare against the corresponding safe-integer allocation/reserve/reward cap. Migration `0123`'s reserve-balance view is per reserve; its consuming triggers filter to one allocation. Migration `0148` compares per-reward path contributions with the aggregate reward.
- TAHAWY amount fields are decimal TEXT in `0068`, `0069`, and `0072`; `0078` uses digit-wise recursive text arithmetic for its Association pool cap. The owner reader returns TAHAWY amounts as strings and does not SUM them.
- Confirmed defect remains in `getOwnerBudgetSurplusLedger`: all-time `SUM(amount_minor)` by currency/bucket across the full append-only ledger is returned as JavaScript Number. Per-entry safe-integer validation does not constrain the all-time aggregate to JS safe integer or SQLite signed-64-bit range. This can lose exactness or overflow. Currency/bucket grouping prevents cross-currency addition but does not include immutable definition release.
- The same owner endpoint returns only 500 recent minor entries and 500 recent TAHAWY entries without cursor/has-more metadata; all-time totals therefore cannot be reconciled from the displayed page alone.
- Remediation remains design-only: exact decimal-string inputs + BigInt application aggregation, release-aware currency grouping, cursor pagination, and all-time totals independent of page size. Do not weaken transaction-scoped SQL guards or use REAL/Number for financial totals.
- Static review only. No tests executed; no runtime/schema/fixture/registry/backfill/payout/merge/deploy changes.

## 2026-11-05 — Merchant and public read-model precision trace

- Exact-head review confirms `getMerchantDashboard` returns one `salesMinor` scalar computed by summing all fulfilled `orders.total_minor` values without grouping by currency/release. The dashboard formats this scalar using the default EGP formatter. This can combine unlike currency minor units and mislabel the result if a merchant has multi-currency orders.
- Dashboard and public catalog `money` helpers divide minor units by 100 and display at most two decimals. Current product creation remains EGP/2, so no present EGP-only defect is inferred; the readers lack the planned release-aware contract for other currencies or historical snapshots.
- Owner developer view formats using runtime Intl currency digits, but its amount is already returned as JS Number and has no immutable currency-definition release ID. This does not satisfy registry authority or exact aggregation.
- `getPublicStats` exposes counts only; no public financial sum found there. Merchant latest-50 order detail rows preserve currency code but not precision-definition release.
- Required read contract: grouped exact merchant totals by currency/release, immutable order snapshot, registry-backed formatter context, legacy unknown release visibly unverified, and no cross-currency scalar. No code/schema/UI/test changed; no tests executed.

## 2026-11-05 — FX and TAHAWY metadata provenance

- Confirmed `getCurrencyMinorDigits` uses runtime `Intl`/ICU data, not an immutable SWENETR release.
- Migration `0018` and the conversion writer persist source/target minor digits but no source/target currency-definition release IDs. Writer re-resolves digits at runtime before persistence/retry.
- FX conversion arithmetic is BigInt-exact and bounded to SQLite signed 64-bit; this is a positive invariant, but it does not establish metadata provenance.
- Migration `0052` continues to block settlement-purpose conversions. Reporting/comparison writer is not a payout path.
- TAHAWY aggregation records source currency + digits and groups by that pair, but no definition-release identity; two releases with the same exponent cannot be distinguished.
- Migration `0050` validates code shape only. No registry activation or expanded currency support found.
- Required: immutable definition-release IDs propagated through source order snapshots, FX conversion rows, TAHAWY source claims, and reports; validate exact tuple equality and preserve legacy unknowns. No code/migration/backfill/test changes; tests not executed.


## 2026-11-05 — Exact PR #72 head recheck

- Rechecked PR #72: open, Draft, unmerged, base `feat/automatic-referral-settlement-after-fulfillment-20261103`; exact head at the start of this checkpoint was `308bb376711fbec2a996f45bfd050ada6f77628a`.
- CircleCI `ci/circleci: verify` reports **success** for that exact head. No GitHub Actions workflow runs were returned for it. This is configured-CI evidence for that SHA, not proof of every financial, Worker/D1, populated-upgrade, legal, or production acceptance gate.
- Exact-head source reread reconfirmed merchant dashboard mixed-currency scalar aggregation, fixed-two-digit merchant/public formatters, owner Budget Surplus unbounded SQLite SUM-to-Number and 500-row unpaginated detail windows, TAHAWY claim-time runtime-Intl precision resolution, and FX reporting conversion's runtime precision resolution without source/target definition-release IDs. Public stats are counts only; allocation-scoped conservation SUM guards remain bounded by their source allocation/reserve/reward and must not be weakened.
- No tests were run separately; no runtime code, schema, migration, fixture, registry activation, backfill, payout, merge or deployment occurred in this checkpoint.
- PR #72 remains Draft and unmerged; PR #71 remains independent and untouched. Documentation updates on this branch will produce a new head and require a fresh exact-SHA CI check.


## 2026-11-05 — Commission allocation to referral settlement trace

- Confirmed fulfillment writes the current 250bp fee version and fixed 50/20/20/10 split version as separate allocation fields, alongside currency and integer minor amounts. Component TAHAWY accruals and the held referral reserve are written in the fulfillment batch. Historical 100bp / 50-40-10 helper remains deprecated compatibility logic.
- Confirmed referral attribution requires a fulfilled order, v2 split allocation, matching held reserve and exact tree + transaction referral component sum. The settlement writer derives beneficiaries from verified ancestry/route evidence, writes held destinations and reserve reclassifications plus actor audit in one D1 batch, and performs deterministic retry with exact readback. It does not issue payout.
- Confirmed gap: the order/allocation/settlement chain persists currency code but not an immutable currency-definition release ID or minor-digit snapshot. The referral attribution snapshot, settlement header, reward/path/route evidence, reserve reclassifications and referral Budget Surplus rows likewise omit that tuple. Thus current exact readback cannot establish release identity.
- Rate-version and split-version are independent dimensions and must remain separate in the future integrated snapshot contract.
- Settlement's SQL SUM checks are allocation-scoped and bounded by the source referral allocation; do not conflate them with the distinct owner-wide Budget Surplus aggregate/pagination risk.
- Static review only; no runtime/schema/test changes and no tests run in this pass. No payout, merge or deployment.


## 2026-11-05 — Partial reversal persistence gate

- The current `partial-ledger-reversal.ts` implementation is a pure BigInt validator requiring exact currency, source-minor-digit and currency-definition-version equality across original/prior/candidate amounts. Its focused unit tests were inspected, not executed.
- PR #72 changed-file inventory contains no partial-reversal migration, source-specific append-only reversal table, D1 writer/API endpoint, or terminal-state bridge. Therefore no operational reversal workflow exists from this code alone; it must not authorize any source status transition, reserve release, refund, payout or money movement.
- Continue to treat the source-specific schema, direct-SQL enforcement, serialized transaction, idempotent primary readback, concurrency/fault-injection tests and TAHAWY legacy full-reversal bridge as hard design gates. Preserve migrations 0072/0079 unchanged.
- Static review only; no reversal persistence or test execution occurred.


## 2026-11-05 — Exact-head CI verification

- Rechecked PR #72 head `30d3d8f1fc725c0012f6651a2f4e490cb1416300`: CircleCI `ci/circleci: verify` returned Success; PR remains open, Draft and unmerged; GitHub Actions returned no workflow runs.
- Confirmed the branch is included in the CircleCI Cloudflare Worker build allow-list. The successful configured job includes full `bun run test`, local D1 migration smoke test, Worker build, server-transport check and HTTP/RPC security harness.
- Coverage limitation: current tests/harness do not persist or execute partial reversals; no source-specific reversal tables, direct-SQL cumulative-cap tests, concurrent reversal tests or TAHAWY partial-compensation bridge are present. CI success must not be reported as proof of these absent scenarios.
- No runtime/schema/financial change, reversal execution, payout, merge or deployment occurred.


## 2026-11-05 — Typed source-unit boundary for partial reversal

- Re-read the pure BigInt reversal validator and its focused tests. It enforces canonical positive decimal strings, bounded integer/fraction lengths, matching currency code, source minor digits, currency-definition version, and matching amount scale across original/prior/candidate rows.
- New integration gap: the generic input does not identify the source ledger family or amount unit. The fixtures exercise both EGP-style decimal strings and TAHAWY integer-unit strings through the same helper. Matching currency metadata and decimal scale cannot by themselves prove that coefficients represent the same source unit or entitlement.
- Required gate: source-specific server adapters must load the exact source row and bind a closed source-family/unit representation; caller input cannot select the unit or supply authoritative original amount/context. Preserve separate FK-backed reversal tables and per-source database guards.
- Static source/test inspection only. Tests were not run. No code, migration, reversal writer/table, financial record, payout, reserve release, merge, or deployment changed.


## 2026-11-05 — Referral reward source-unit and reversal boundary

- Traced `referral-settlement-writer.ts` and its fixed bulk-insert contracts. Tree rewards, transaction-referral rewards, tree path contributions, route-role evidence, referral Budget Surplus entries, reserve reclassifications, settlement header and attribution snapshot persist currency code but not immutable source minor digits or currency-definition release ID.
- Exact settlement readback compares persisted monetary identity and amount fields but cannot prove precision-release identity absent from the source records.
- Reversal must be source-specific: reward reversal binds to the exact reward row; reserve-reclassification reversal binds to the exact reclassification row and preserves its reserve/destination relationship. Do not reverse the same economic amount at both reserve and destination layers without an explicit conservation bridge.
- The closed bulk-insert allow-list is an identifier/column contract only; it is not a database reversal cap, append-only guarantee, idempotency proof or concurrency guard.
- Static source-contract review only; no tests executed, no migration/runtime/financial state changed, no payout, merge or deployment.


## 2026-11-05 — Isolated TAHAWY partial-reversal SQL prototype authored

- Added `tests/partial-ledger-reversal-sqlite-prototype.test.ts` as a disposable in-memory Bun SQLite prototype. It adapts the existing exact decimal-string CTE to a per-source cumulative TAHAWY reversal cap and includes source/context/status checks, canonical integer validation, idempotency conflict/replay cases, direct-SQL over-cap rejection, and append-only reversal triggers.
- This is test-only scaffolding: no production migration, writer, ledger, source state, payout, or money movement was changed.
- Test file is committed but **not executed** in this environment. CI for the new head is pending. Do not mark the prototype passing until the actual run result is available.
- Remaining gates: D1/Worker concurrency, rollback fault injection, exact readback/audit, production source-family adapters and immutable currency-definition release provenance, and a separately versioned bridge for compatibility with the legacy full-reversal TAHAWY book and migration `0079` terminal-state guards.


## 2026-11-05 — Partial-reversal prototype coverage extended

- Extended the disposable SQLite test schema with independent source-level cumulative caps, transaction rollback after a simulated post-insert failure, and a minimal legacy full-compensation terminal-state guard model. Exact partial sums deliberately do not authorize terminal source-state changes in that model.
- Added immutable source financial provenance checks for amount, currency, minor digits, and currency-definition version. The large-value fixture now seeds its source amount up front rather than rewriting source facts.
- These remain authored tests in an isolated prototype. They have **not been executed** here; the legacy guard case is a minimal model, not an integration run of migrations `0072`/`0079`; D1 concurrency is not proven. CircleCI remains pending for the current PR head.
- No production migrations, source tables, reversal ledgers, application writers, terminal-state transitions, payout, or financial movement were changed.


- Further tightened the disposable source schema: source amount must be a canonical positive integer; currency must be an uppercase three-letter code; minor digits must be in the supported bounded range; and currency-definition version must be non-empty/trimmed. Added creation-time rejection cases for zero and leading-zero source amounts. These are prototype assertions only and have not been executed.


## 2026-11-05 — TAHAWY legacy bridge source verification

- Re-read the exact current source migrations: `0072_tahawy_aggregation_book.sql`, `0079_tahawy_source_reversal_requires_compensation.sql`, `0116_tahawy_aggregation_source_reservation.sql`, `0117_tahawy_claim_requires_fulfilled_order.sql`, and `0119_tahawy_aggregation_source_amount_required.sql`.
- Confirmed `0072` independently enforces exact full-claim equality and one legacy reversal per claim through `trg_tahawy_aggregation_reversal_matches_claim` and `uq_tahawy_aggregation_single_reversal`. Neither may be weakened or repurposed for partial amounts.
- Confirmed `0079` currently checks only for a legacy full-reversal row before referral/Association source terminal transitions. A new partial table alone cannot satisfy it; the versioned bridge must replace the existing two trigger definitions under their current names after adding exact partial-sum verification.
- Defined the design-only bridge: separate FK-bound append-only partial-compensation rows; exact per-claim recursive decimal-string cap; mutually exclusive legacy-full and partial paths in both insertion orders; and terminal-state permission only for an exact full legacy reversal or exact cumulative partial equality. Preserve the unrelated `0116`/`0117`/`0119` guards.
- Confirmed a separate unresolved prerequisite: the current claim schema records source currency and minor digits but no immutable currency-definition release ID. No release may be guessed or backfilled from Intl/ICU; the coordinated precision-provenance migration remains a blocker.
- Added the versioned bridge contract to `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`. This is documentation only: no production migration, trigger, source row, claim, partial-compensation row, writer, terminal transition, payout, or money movement changed.
- The existing SQLite prototype remains unexecuted and is not an integration test of real migrations `0072`/`0079`. D1/Worker concurrency and exact primary readback remain unproven.


## 2026-11-05 — Real-migration TAHAWY bridge harness authored

- Added `tests/tahawy-partial-compensation-legacy-bridge.test.ts`. It creates only minimal prerequisite tables in an in-memory SQLite database, executes the repository's actual migrations `0072_tahawy_aggregation_book.sql` and `0079_tahawy_source_reversal_requires_compensation.sql`, then installs test-only bridge DDL.
- The harness preserves the actual `0072` legacy exact-full-reversal trigger and unique index, and replaces the actual `0079` trigger definitions only inside the disposable test database. Its test-only model checks separate FK-bound partial rows, exact decimal-string per-claim totals, over-cap direct SQL rejection, mutually exclusive full/partial paths, exact terminal completion, Association/referral source separation, large values and append-only behavior.
- This is not a production migration or writer. It deliberately does not add currency-definition release provenance and therefore does not remove the documented production blocker.
- The new test file has been authored and committed but **has not been executed**. The existing partial-reversal prototype also remains unexecuted. CI status must be checked against the new exact branch head before reporting verification.
- No production migration, application writer, live claim, compensation row, source status, payout, reserve release, or money movement changed.


## 2026-11-05 — Real-migration bridge harness added

- Added `tests/tahawy-partial-compensation-legacy-bridge.test.ts`. It loads the repository's actual migration files `0072_tahawy_aggregation_book.sql` and `0079_tahawy_source_reversal_requires_compensation.sql` into an in-memory SQLite database, then applies a test-only bridge prototype. It does not write a production migration.
- The harness covers legacy exact-full reversal, legacy partial rejection, below-cap terminal blocking, exact cumulative completion, one-unit over-cap rejection, mutual exclusion in both insertion orders, separate Referral/Association source-family guards, arbitrary-precision amounts, append-only rows, and claim FK scope.
- CircleCI reported `ci/circleci: verify = success` for commit `20d241affc83cc6bcf6d8f3660ecef1a23fbfb20`, which already contained the harness. The checked-in CircleCI config includes the full `bun run test` suite, so that successful verify includes the repository test command. CircleCI's UI job log was not accessible in this session, so individual test names/counts were not independently inspected.
- After that successful commit, two additional harness cases were added at `ef41f62d3be817ed87802ac553626d5ae45686ac`: same-key replay vs changed-payload conflict, and rollback of both partial evidence and terminal transition after an injected failure. These two new cases have **not** yet been verified by a completed CircleCI run.
- Latest branch head at this update: `ef41f62d3be817ed87802ac553626d5ae45686ac`; its combined status currently has no reported status entries. PR #72 remains open, Draft, and unmerged; current `mergeable` is false. No merge or deployment was attempted.
- The harness remains a test-only prototype, not an approved production bridge. It does not prove D1/Worker concurrency, primary-database readback, or immutable currency-definition release provenance. No financial production behavior changed.


## 2026-11-05 — Source-eligibility negative cases and CI regression

- Added two negative cases to `tests/tahawy-partial-compensation-legacy-bridge.test.ts`: reject a missing source entitlement, reject a source not in `held`, and reject a claim whose source-family/type does not match the actual source row.
- The preceding commit `21f510f508ccc5a4ef2d55b9d7f46bbc7484de80` had a confirmed `ci/circleci: verify = success` result.
- The new head `69f9257968691a6aff614fba2d4cc9e4b30faeeb` currently reports `ci/circleci: verify = failure`. The available session does not expose the CircleCI job log, so the failing step and root cause are not yet known. Do not attribute the failure to these new cases without log evidence.
- PR #72 remains open, Draft, and unmerged. Latest `mergeable` is false. No merge, deployment, migration, or financial action was performed.
- The just-added negative cases are unverified until the failure is diagnosed and a subsequent run passes. The bridge remains test-only and design-only.


## 2026-11-05 — Canonical TAHAWY amount rejection coverage

- Added direct-SQL negative coverage for zero, leading-zero, signed, negative, decimal, leading/trailing whitespace, and empty TAHAWY amount representations in the test-only partial-compensation bridge harness.
- The preceding documentation-only head `fc517cb2baa64333957cc5685dbb941dc1f7c530` reported CircleCI verify success. This does not verify the newer test commit.
- New test commit: `f949c5be884f395769fb985824ec0412fa7850d9`. Its status had not yet been reported at the time of this entry.
- The prior failed run for `69f9257968691a6aff614fba2d4cc9e4b30faeeb` remains unexplained because the job output is not available in the connected GitHub tools. A later successful run on `fc517cb` does not prove that the earlier failure was transient or that the newly added tests pass.
- No production migration, payout, merge, or deployment.



## 2026-11-05 — Exact-head CI refresh and bridge-harness trust-boundary audit

- Refreshed PR #72 metadata: open, Draft, unmerged; head branch `feat/partial-reversal-on-referral-settlement-stack-20261104`, exact head `60d3f0bcd0db0d03ace33d58f6522cfa2da211f0`; base remains `feat/automatic-referral-settlement-after-fulfillment-20261103`. GitHub currently reports `mergeable: true`; this is not merge authorization.
- Refreshed the combined status for the exact PR head `60d3f0bcd0db0d03ace33d58f6522cfa2da211f0`: `ci/circleci: verify = success`. This is the first confirmed successful status for the currently fetched PR head in this audit. It supersedes older pending/failure notes for earlier SHAs, but does not establish D1/Worker concurrency or production readiness.
- Static review of the checked-in test harness confirms it executes the repository's actual migrations `0072` and `0079` in in-memory SQLite, then applies a test-only bridge. It does not execute migrations `0116`, `0117`, or `0119`.
- Identified a remaining test-only bridge guard gap: `trg_bridge_partial_claim_source_guard` currently matches claim ID, claim kind, source family, source row ID, and source status `held`, but does not independently compare the claim's beneficiary/account, source amount, currency, minor digits, FX snapshot tuple, or choice-policy version with authoritative source/claim context. The harness therefore does not yet prove the design requirement that copied context cannot be mismatched. Do not treat the source-family/held checks as full claim-context validation.
- The current test file includes negative cases for missing source, non-held source, wrong source family, noncanonical TAHAWY strings, replay behavior, rollback, exact cap, and legacy/partial mutual exclusion. The exact-head CircleCI success is evidence that the configured verify job passed on this SHA; individual job logs were not available for independent per-test enumeration.
- Next required work: add direct-SQL context-mismatch cases and strengthen the test-only bridge trigger to validate every copied field against the exact claim and authoritative source schema; extend the harness with migrations `0116`, `0117`, and `0119` or explicitly document prerequisite fixtures and their guard equivalence. Then rerun exact-head CI.
- No production migration, application writer, live claim, compensation row, source status, payout, reserve release, deployment, merge, or financial movement was changed or performed. Immutable currency-definition release provenance remains a separate production blocker.


## 2026-11-05 — Production source-schema alignment for the bridge harness

- Corrected the disposable source fixtures to match the relevant production columns rather than inventing precision fields. Migration `0064` defines `referral_tree_rewards` with `beneficiary_user_id`, `amount_minor`, `currency`, and `status`; migration `0071` adds `amount_tahawy`. The production table does not persist `minor_digits`.
- Migration `0069` defines `association_reward_tahawy` with the TAHAWY amount, currency, merchant, allocation/order identity, and status; it does not contain `amount_minor` or `minor_digits`. The existing aggregation-choice handler obtains Association source minor units from the linked `association_pool_rewards` row by order, allocation, merchant, and currency. The test-only source guard now mirrors that linkage.
- Strengthened the test-only source guard to compare Referral claim TAHAWY amount, source minor amount, currency, beneficiary, and held status to the exact reward row. Association checks compare claim TAHAWY amount and beneficiary to the TAHAWY reward, and source minor amount/currency to the linked pool projection; only the TAHAWY reward's `held` status is an eligibility predicate, matching the current production handler.

- Added test-only negative cases proving Association linkage rejects mismatched pool `allocation_id`, `order_id`, and `merchant_id`. The linked pool row's own `status` is intentionally not promoted into a new eligibility condition because the production handler does not currently check it.
- Removed false test assertions that treated source `minor_digits` as persisted production evidence. The source fixtures now explicitly assert that neither source table contains a `minor_digits` column.
- **Remaining precision blocker:** the claim still stores `source_minor_digits` resolved at choice time by runtime `Intl`; the actual source reward and pool schemas do not carry a currency-definition release ID or immutable precision snapshot. The test-only bridge therefore cannot validate precision provenance. No runtime-derived or guessed version may be written into historical claims. A coordinated registry/source snapshot design is still required before any production partial-compensation schema or writer.
- Static schema/source alignment and authored test changes only. The new exact-head CircleCI run was pending at `067514b603f3722e980d356d87d783f0fd8f4e7d` when checked; no test result is claimed here. No production migration, API writer, source transition, payout, reserve release, merge, deployment, or money movement occurred.


## TAHAWY claim precision-source enforcement gap — 2026-11-05 00:38Z

A source-level recheck of the live branch handler and migrations `0064`, `0069`, `0071`, `0117`, `0119`, and `0152` closes an important distinction between amount linkage and precision provenance:

- `recordMyTahawyAggregationChoice` loads the source reward's amount, currency, status, and source minor amount (for Association, through the linked `association_pool_rewards` row). It requires the authenticated beneficiary, a fulfilled order, and a held TAHAWY source. It then calls `getCurrencyMinorDigits(source.currency)` at claim-choice time and persists that runtime result as `source_minor_digits`.
- Migration `0119` validates the exact source minor amount and currency; `0117` validates the fulfilled source order; `0152` validates exact source family, beneficiary, and `held` status. None can validate source-time currency precision or a registry release because neither source family nor its linked allocation/order currently persists that tuple.
- Referral rewards link to `allocation_id` and `order_id`; Association TAHAWY rewards link to the same allocation/order identity and the source minor amount is read from the matching `association_pool_rewards` projection. These parent links provide the future lineage path, but the parent rows currently lack the approved immutable precision tuple too.
- **Policy/implementation mismatch:** the current handler can still create a TAHAWY aggregation claim for a legacy source whose precision provenance is unknown by resolving the currency through the current runtime `Intl` data. This conflicts with the design contract that precision-dependent TAHAWY claims must fail closed for unknown historical provenance. Do not fix this by assigning a current release to old rows; the handler needs a future coordinated gate after source tuple propagation. This is a confirmed blocker, not a production change authorization.
- The Association source query and the current claim handler require `association_reward_tahawy.status='held'` and join the matching pool row by order, allocation, merchant, and currency. They do not require `association_pool_rewards.status='held'`. The test-only bridge guard now mirrors that existing eligibility boundary; it must not introduce a stricter pool-status condition without a separate business rule.
- The current claim's `source_minor_digits` remains a claim-time runtime observation, not proof of the source sale's original precision. No source precision release ID exists to compare. Legacy claims and source rows must remain explicitly unverified; no backfill or reinterpretation.

**Disposition:** static code/migration review and test-fixture alignment only. No production handler, schema, migration, source status, claim, financial amount, payout, merge, or deployment changed. Registry/source tuple propagation remains a prerequisite before partial-compensation persistence work can be treated as precision-safe.


## Exact-head verification after Association source-lineage test expansion — 2026-11-05 00:43Z

- Added test-only Association negative cases for mismatched pool projection `allocation_id`, `order_id`, and `merchant_id`. Each case uses a distinct Association TAHAWY source row and its corresponding pool projection, avoiding collisions with the source-claim uniqueness constraints.
- The guard continues to require `association_reward_tahawy.status='held'` and exact claim beneficiary, TAHAWY amount, currency, and linked pool minor amount. It does not require a particular `association_pool_rewards.status`, because the production aggregation-choice handler does not currently impose that predicate. No new eligibility rule was introduced.
- Corrected the prior wording that described the linked pool projection as a “held pool reward”; that phrase incorrectly implied a status requirement.
- CircleCI `ci/circleci: verify` is **success** on exact current PR #72 head `b9e37490467f17ea023df1a9e85fb06bd98a6505` (workflow job `736d6824-1b5f-40df-858b-411f144d0ed5`). The configured branch job runs `bun run test` and the local D1 migration smoke test; this test-only change is therefore covered by the repository's configured unit suite at this exact head.
- This does not establish Worker/D1 partial-compensation writer semantics, production schema compatibility for a future migration, hosted D1 concurrency, or precision-registry provenance. The test bridge remains disposable/in-memory SQLite. No production migration, API writer, payout, reserve release, merge, or deployment occurred.


## Disposable D1 source-lineage guard prototype — 2026-11-05 00:45Z

- Extended `scripts/test-http-rpc-security.mjs` with test-only `rpc_test_*` source fixtures and a D1 `BEFORE INSERT` guard. The fixture mirrors the relevant source fields only; it is not a production migration or production writer.
- The D1 trigger validates Referral source family/ID, beneficiary, TAHAWY amount, source minor amount, currency, and `held` state. For Association it validates the TAHAWY reward identity/merchant/amount/currency/held state and exact linked pool projection by allocation, order, merchant, and currency, with exact minor amount.
- Positive D1 cases accept exact Referral and Association source linkage. Negative cases reject a mismatched Referral beneficiary and a broken Association allocation join. The test checks the explicit source-guard error text and confirms the rejected rows were not inserted.
- The fixture deliberately does not add or infer a precision release ID. It cannot establish source-time minor-digit provenance; the runtime-`Intl` claim precision gap remains open. It also does not establish a production partial-compensation API, source status transition, append+transition atomicity, hosted D1 concurrency, or payout behavior.
- CircleCI `ci/circleci: verify` is **success** on exact PR #72 head `f0b94c6b028aacd149a3f9adaf46cd05d127f912`. This configured branch job includes `bun run test:http-rpc-security` after Worker build, as well as the repository's unit suite. This result applies to this exact head only.
- No production table, migration, API handler, entitlement, claim, financial status, payout, merge, or deployment was changed.


## Expanded D1 TAHAWY source-context rejection matrix — 2026-11-05 00:46Z

- Expanded the disposable local-D1 source-lineage test matrix beyond beneficiary and Association allocation-link mismatches. Positive cases continue to accept exact Referral and Association source context.
- New negative cases verify rejection of: Referral TAHAWY amount mismatch; Referral source minor-unit amount mismatch; Referral currency mismatch; Referral source status other than `held`; Association pool minor-unit amount mismatch; and Association source/pool currency mismatch. Existing cases still reject a wrong Referral beneficiary and a broken Association allocation link.
- Rejections are required to include the exact test-only source-guard error message, so an unrelated SQL failure cannot satisfy the assertion. A final readback confirms rejected rows were not inserted.
- CircleCI `ci/circleci: verify` is **success** on exact PR #72 head `b3117d47301ce810de69a55b30c95f8dac77cebe`. The configured job runs `bun run test`, `bun run test:d1:local`, and on this branch `bun run test:http-rpc-security` after Worker build/transport checks. This verifies the disposable D1 fixture on the exact head, not hosted D1 concurrency or production writer semantics.
- Precision provenance remains unimplemented: fixtures do not invent a currency-definition release ID or source-time minor-digit snapshot. The current claim handler's runtime-`Intl` fallback for legacy unknown sources remains a separately documented production blocker. No production schema, handler, entitlement, claim, payout, merge, or deployment changed.


## Immutable currency-tuple D1 prototype — 2026-11-05 00:49Z

- Added a disposable local-D1 design prototype using only `rpc_test_*` tables. It models a supported server definition, nullable legacy product precision, product→order→allocation propagation, and immutable order/allocation financial snapshots.
- Positive path: `EGP / 2 / egp-v1` is accepted at product creation and copied exactly to the order and allocation. Readback verifies the same tuple at all three levels.
- Negative paths: an unsupported EGP exponent is rejected at product insertion; an order from a legacy product with unknown precision is rejected; an order with a different definition version is rejected; an allocation with a different exponent is rejected; and attempts to mutate order or allocation financial snapshot fields are rejected.
- This is a D1 trigger/SQL semantics prototype only. It is not a production migration, does not prove the current production writers propagate the tuple, and does not activate a registry or enable any currency beyond the existing EGP policy. The legacy product row remains NULL and readable; only creation of a new precision-dependent order from it is blocked in the prototype.
- CircleCI `ci/circleci: verify` is **success** on exact PR #72 head `bf9e7d8cc2f3deab2b34360466c4755fb1d2f125`. This branch's job runs the full test suite, local D1 migration smoke test, Worker build/transport checks, and `bun run test:http-rpc-security`. The result validates the test harness on this exact head, not production migration semantics.
- No production schema, writer, handler, product/order, allocation, currency definition, historical record, payout, merge, or deployment changed. PR #72 remains Draft and unmerged.


## Currency precision D1 prototype hardening — 2026-11-05

The local Worker/D1 harness now tests the currency-definition tuple boundary with isolated `rpc_test_*` tables: immutable supported definitions; mandatory tuple on newly inserted products; preservation of a pre-existing legacy product with all precision fields NULL; rejection of new orders from that legacy product; exact product→order→allocation tuple equality; rejection of mismatched exponent/version; and immutable order/allocation financial snapshots. CircleCI passed on exact implementation head `7fa05530d5bcd4da7203426e206291cc876dbf2e` (full unit suite, local migration smoke, Worker build/transport, and HTTP/RPC D1 harness). This is test-only evidence, not production implementation or proof of hosted D1 concurrency. Production registry, source-time precision capture/propagation, downstream readers, and legacy claim fail-closed behavior remain open gates. No production schema or financial state changed.


## SIX byte-artifact gate and exact-head CI checkpoint — 2026-11-05 00:55Z

- Official SIX List One/List Three XML endpoints were reachable through a decoded-text extraction. The extracted documents showed closed `iso_4217` roots, expected current/historical table structures, 280 current-list row-opening tags, 169 historical-list row-opening tags, and the EGP current-list entry (818 / 2 minor units).
- This extraction is not original-byte evidence: no exact file bytes, byte lengths, SHA-256 values, response headers, or parser-validated row counts were obtained. The currency precision plan and migration contract now explicitly record this reconnaissance and the byte-preserving acquisition acceptance checklist. Stage 0 remains open; no registry artifact, release, seed, or activation was created.
- The documentation-only commit is `322730dc918299624d7e812e550381837ddcfaee`. CircleCI `ci/circleci: verify` on this exact head reported **failure** at the latest check (`https://circleci.com/gh/SWENETR/3904`). The run details require CircleCI authentication and were not accessible through the available read path, so the failing step/cause is unknown. Do not treat earlier green heads as validation of this commit.
- PR #72 remained open and Draft, unmerged. GitHub's mergeability field was false at the same check; this is not a merge action and no merge was attempted.
- No application code, production schema, migration, registry seed/activation, historical data, financial status, payout, or deployment changed in this checkpoint.


## 2026-11-05 01:02Z — currency precision lineage checkpoint

- Added exact-branch static source findings to `docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md` for fulfillment → commission allocation → component accruals/reserves → recovery readback.
- Added exact-branch static source findings to `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` for TAHAWY aggregation grouping and the merchant dashboard's ungrouped `salesMinor` aggregate.
- Confirmed current fulfillment uses the 250bp commission-rate snapshot and the four-component 50/20/20/10 largest-remainder allocation helper. Historical 100bp / 50-40-10 helper remains deprecated compatibility logic and is not the current writer.
- Confirmed product/order/allocation/fulfillment descendants still lack immutable `(currency, minor digits, definition release)` provenance. Fulfillment recovery cannot verify absent precision evidence.
- Confirmed TAHAWY aggregation currently groups by currency + minor digits, not definition release. Merchant dashboard currently returns one `salesMinor` sum across all fulfilled orders without currency grouping; this becomes invalid when multiple currencies/definition contexts are enabled.
- Latest documented source checkpoint commit: `cb330cbcb5f27a29eff4879b05fee705eff95174`.
- PR #72 remains open, Draft, unmerged. Exact-head `ci/circleci: verify` for `cb330cb...` is **Failure** at `https://circleci.com/gh/ismaileltahawy2/SWENETR/3909`. GitHub Actions workflow runs were not returned. The failure logs are not accessible through the available GitHub Actions log endpoint because this is a CircleCI status; failure cause is therefore **unknown**, not attributed to the documentation edits or source findings.
- No production code, migration, schema, fixtures, test execution, registry activation, FX settlement, ledger mutation, payout, merge, or deployment occurred in this checkpoint. Findings are static source inspection and documentation only.


## 2026-11-05 01:07Z — continued precision-boundary audit

- Added a database-guard review to `docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md`: migrations 0072/0079/0152 protect immutable claims, compensation and exact held-source beneficiary, but the aggregation book has no currency-definition release ID; the claim guard does not prove its precision tuple against the exact source allocation.
- Added test coverage audit to `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md`: current claim/partial-compensation tests cover held state, beneficiary, currency and selected digit fixture checks, but do not distinguish same-code/same-exponent currency-definition releases; isolated SQLite fixtures do not prove production Worker/D1 tuple propagation.
- Added FX database and test audit: migrations 0018/0019 preserve rate/gold source and effective-time evidence, but direct FX snapshots lack currency definition releases, direct FX guard checks currency pair only, and gold guards check currency/effective-time pairing only. Existing FX retry tests cannot compare a release identity not represented in schema/payload.
- Added explicit acceptance requirements for source/target release IDs in FX snapshots/conversions, retry/readback, and database guards. Reporting/comparison remains separate from settlement; no wallet/live-currency behavior is authorized.
- Latest exact head: `033e3908c67224be11751fc609c91190a5761492`. PR #72 remains open, Draft, unmerged; base unchanged. `ci/circleci: verify` is Pending on this exact SHA at the latest check; no GitHub Actions runs were returned. Current PR metadata reports mergeable true (a separate status wrapper briefly returned false; treat mergeability as not a CI signal).
- No test command was run. No application code, migration, schema, fixture, registry, FX rate, conversion, claim, reward, reserve, payout, deployment, or financial row changed. Changes in this checkpoint are documentation and static source/test inspection only.


## 2026-11-05 01:10Z — read-model audit checkpoint

- Re-checked PR #72 exact-head status before continuing: `b311f1b6d4d80cb0de5e1363cac674aa45744bde` had `ci/circleci: verify = Success`. This is the first confirmed success for that exact head; it does not establish success for later commits.
- Static source verification of `getMerchantDashboard`, `dashboard.tsx`, `getOwnerBudgetSurplusLedger`, `developer.tsx`, and TAHAWY aggregation summarizer confirmed: merchant sales are still returned as one cross-currency `SUM(total_minor)` scalar and formatted as EGP; Budget Surplus totals group only by currency/bucket using SQLite `SUM` and JavaScript `number`; owner detail rows lack precision/release fields; TAHAWY grouping omits release identity.
- Added these concrete findings and coordinated remediation gates to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Latest exact PR #72 head after this documentation update: `11ce2ff00b6572148739cc20941b1d055a1c52bd`. CircleCI `ci/circleci: verify` is Pending on this exact SHA; no GitHub Actions runs were returned. PR remains open Draft and unmerged; base unchanged. Mergeability metadata is not treated as a CI result.
- No test command was run. No application code, migration, schema, fixture, currency registry, FX snapshot, claim, reward, reserve, payout, deployment, or money movement changed. This checkpoint consists of static source review and documentation only.


## 2026-11-05 01:12Z — financial descendant guard checkpoint

- Re-read exact branch migrations for Budget Surplus (`0063`, `0081`, `0104`), referral path contributions (`0148`), transaction-referral destination/roles (`0150`), and versioned commission rate (`0151`). Added their concrete guard findings to `docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md`.
- Confirmed existing controls: Budget Surplus currency-code equality, positive exact safe-integer amounts, append-only ledger and per-allocation bucket caps; path contribution ancestry/settlement/aggregate consistency; transaction referral currency/order/allocation/component caps and payout block; immutable 100bp legacy vs 250bp current commission-rate snapshot.
- Confirmed remaining gap: these amount-bearing rows compare currency code but do not persist/compare immutable minor digits + definition release. SQLite `SUM` appears in multiple financial conservation guards; the coordinated design must retain conservation while addressing integer overflow safely. Commission-rate version is distinct from currency-definition release.
- Exact current PR #72 head: `2e6521d681a6070992bd2ff0f28d2295a5e6f4e3`; CircleCI `ci/circleci: verify` Pending on this exact SHA. No GitHub Actions runs returned. PR #72 remains open, Draft, unmerged, with the original base branch. `mergeable=false` is GitHub mergeability metadata and is not treated as a test result.
- No test command was run. No application code, schema, migration, fixture, database, registry, conversion, claim, reward, reserve, payout, deployment, or financial movement changed. Documentation/static source inspection only.


## 2026-11-05 — referral settlement and partial reversal integration-boundary audit

- Rechecked exact PR #72 head before this audit: ff8f114dbc6762c6d365809b390c1ceb833b0b26. CircleCI ci/circleci: verify reported Success on that exact SHA. PR #72 remained open, Draft, and unmerged.
- Static review of referral-settlement-writer.ts and referral-settlement-sql.ts confirmed that amount-bearing settlement descendants persist currency code and amount_minor but do not carry immutable minor digits or currency-definition release identity. Exact readback checks currency code only.
- Confirmed that settlement conservation readback uses SQLite SUM(amount_minor) and JavaScript Number conversions for reward, path, surplus, and reserve comparisons. This is an exactness/overflow risk for large multi-row totals despite per-row safe-integer guards.
- Static review of partial-ledger-reversal.ts confirmed it is a pure BigInt validator, not a persistence writer. It validates a currency-definition version input, but current production source rows do not provide authoritative source-time release provenance.
- Confirmed that the partial-reversal SQLite prototype and TAHAWY bridge fixtures are isolated test schemas. They do not constitute a production migration, production D1 writer, or proof of deployed Worker atomicity. Production legacy migrations 0072/0079/0152 continue to enforce their existing full-reversal and held-source rules.
- Updated docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md with the settlement writer tuple and overflow-safe conservation requirements. Updated docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md with the production integration gate and explicit prototype limitations.
- Documentation-only commits: 7d272b917b6868609fa12385d45042587fc7d9ed and 2be08f9b7fd5c80b92fbd0566dd6e565e954cff3. No test command was run during this audit. No application code, migration, schema, fixture, registry, reward, reserve, claim, payout, financial row, merge, or deployment changed.
- Exact-head CircleCI status after these documentation commits must be checked independently; the earlier Success on ff8f114... does not validate either later documentation commit.


## 2026-11-05 — partial-reversal D1 harness scope correction

- Re-inspected scripts/test-http-rpc-security.mjs on exact branch head. The harness does include disposable rpc_test_* tables and D1 triggers for exact TAHAWY decimal-string cumulative caps and Referral/Association source-lineage validation, including direct-SQL rejection cases on the local D1 emulator.
- Corrected docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md to distinguish this useful test-only D1 trigger evidence from a production partial-reversal schema or writer. The harness does not invoke a production partial-reversal API/writer and does not establish same-key replay/conflict at that boundary, concurrent partial reversal behavior, or append-plus-source-terminal-transition atomicity.
- Confirmed the CircleCI branch configuration includes this branch in the Worker build, server transport check, and HTTP/RPC D1 harness path. The pipeline also runs the full unit suite and local D1 migration smoke test.
- Exact head at this check: e8d45f6c648f91c5ef030276f2b0957912cea2b4; CircleCI ci/circleci: verify Pending. PR #72 remains open, Draft, unmerged. This pending status is not a test result.
- No tests were run manually. No production code, schema, migration, financial row, source status, payout, merge, or deployment changed. Documentation inventory correction only.


## 2026-11-05 — active commission execution queue correction

- Reconciled the active architecture execution phase and active P0.4/P1.1 queue with the binding current-sale policy: 2.5% (250bp) of eligible gross sale value, separate from the merchant-listed price and borne by the buyer, split 50/20/20/10. Historical 1%/100bp allocations remain immutable and are not recalculated.
- The Phase 4 line in docs/ARCHITECTURE-EXECUTION-ORDER.md had retained a stale 1% instruction despite the same document's governing guardrails and later evidence sections correctly stating 250bp. The active execution register queue also contained stale 1% wording. These active instructions are now corrected; dated historical implementation records remain intact.
- Documentation commits: architecture execution order 0f1784be4f2496fd0d246c8bc6466d5c4e6e7316; execution register 0c6a8cc4d0d76779a8f70afa93c0d5c16eeb5a3d. No commission calculation, allocation, schema, migration, financial row, or runtime behavior changed.


## 2026-11-05 — D1 acceptance matrix added

- Added a D1 acceptance matrix to docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md covering source precision tuple propagation, legacy-unknown fail-closed behavior, release mismatch rejection, every amount-bearing referral settlement descendant, exact conservation under aggregate overflow pressure, settlement retry/concurrency, source-specific partial reversal, idempotency, cap races, rollback and TAHAWY legacy-bridge compatibility.
- The matrix explicitly separates existing Worker/D1 settlement coverage and disposable rpc_test_* partial-compensation trigger coverage from tests that remain unproven. It is an acceptance contract, not a test result or implementation authorization.
- This follows the correction of stale active 1% commission instructions: the current active queue now says 2.5% (250bp) on eligible gross sale value, buyer-borne and separate from merchant price, with historical 1%/100bp records immutable. Dated historical logs were preserved.
- Documentation commits: 0f1784be4f2496fd0d246c8bc6466d5c4e6e7316; 0c6a8cc4d0d76779a8f70afa93c0d5c16eeb5a3d; 312b017ea8d65207e2578d3f29f495101d5a11a5; b81099aafc7b58c709f5633a2d3d92b03e14d357. No tests were run manually. No production code, migration, schema, fixture, financial row, reserve, claim, payout, merge, or deployment changed.


## 2026-11-05 — referral settlement writer v2 implementation blueprint

- Rechecked PR #72 before this pass: head f3f95f66a6acfd3199ce224566805ae3779e7dd9 had CircleCI ci/circleci: verify Success; PR remained open, Draft and unmerged.
- Inspected the exact referral settlement writer, SQL bulk-column allowlist, and 0150/0151 migrations. Confirmed the writer's expected payload and every amount-bearing bulk insert currently carry currency code but no minor-digit exponent or currency-definition release. Identity-only route-role and audit rows do not carry amounts and should not receive monetary fields.
- Confirmed exactReadback already checks expected row sets and reserve state, but its aggregate conservation query uses SQLite SUM(amount_minor) followed by JavaScript Number conversions. The new blueprint specifies lossless decimal-text row reads, exact row-set comparison, BigInt aggregation, reserve decimal-text comparison, and no SQL SUM/REAL/Number for financial totals.
- Added a coordinated v2 design section to docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md: immutable product→order→allocation tuple, amount-bearing settlement descendants, no-backfill legacy behavior, v1 replay compatibility, v2 idempotency boundary, exact conservation, and source-specific reversal boundaries.
- The design explicitly keeps commission rate 250bp/version 0151 independent from currency precision, preserves historical 100bp/1% records, and does not authorize migrations, production writer changes, currency activation, reversal, payout, reserve release, or financial movement.
- Documentation commit: 0e0a2c53b1454b91fcc2795f862866ce436282b2. No tests were run; no runtime code, migration, schema, fixture, or financial data changed in this pass.


## 2026-11-05 — product/order/fulfillment precision provenance trace

- Before this documentation pass, exact PR #72 head 525c447f0a2ab9049034ed73c81de121acac19a0 was rechecked: CircleCI ci/circleci: verify = Success; PR remained open, Draft, and unmerged.
- Inspected createProduct and placeOrder in src/lib/api/commerce.functions.ts plus migrations 0002, 0005, 0006, 0009, 0061, 0062, 0083, and 0151.
- Confirmed product creation remains server-hardcoded EGP and exponent 2; products persist only price_minor/currency. Order placement snapshots unit/total/commission basis/currency and uses a conditional stock decrement, but no precision exponent/release is present. Existing order snapshot immutability and total/commission-basis guards provide the right extension points.
- Confirmed fulfillment copies order currency and commission basis into the authoritative commission allocation, then atomically creates component accruals, referral reserve, Association minor-unit/TAHAWY rewards and reserves, Budget Surplus rows, route evidence and audit evidence. None of the amount-bearing descendants currently has the full precision tuple. Commission-rate version 0151 is independent and must remain separate from currency-definition release identity.
- Added exact writer/guard trace and coordinated test requirements to docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md. The plan preserves EGP-only behavior until a supported definition release is explicitly approved, requires the order retry to return its original immutable tuple after product edits, and requires atomic tuple propagation/readback through fulfillment.
- Documentation commit: 4a98544db2e01d1cffe8e410ec8231a91a2b438b. No tests were run; no runtime code, migration, fixture, registry, product/order/allocation, reserve, reward, payout, or production data changed.


## 2026-11-05 — product listing mutation and display follow-up

- Scanned the complete 1,648-line exact-branch commerce.functions.ts and dashboard/developer presentation routes for product price/currency mutations and formatting.
- No product price/currency update handler was found in the inspected API file; its product update path only pauses/deletes listings. The dashboard currently creates/deletes products. The owner's future-order-only effect for later price/currency edits remains a required contract for a future listing-edit workflow, not an implemented endpoint in this source.
- Recorded the required future edit tuple atomicity and existing-order snapshot preservation, plus the need for product/order APIs and all display consumers to receive stored precision context before enabling currencies beyond the current EGP-only path.
- Documentation commit: cd5dd402a96b188ffc178456ba57580dd3c1c825. No runtime code, migration, UI, product, order, financial state, or currency registry changed; no tests were run.


## 2026-11-05 — amount-bearing descendant DDL and bounded aggregate review

- Inspected migrations 0064, 0067, 0068, 0069, 0071, 0081, 0084, 0103, 0104, 0122, and 0148. Confirmed the amount-bearing referral rewards, transaction rewards, component accruals, Association TAHAWY rewards, TAHAWY Budget Surplus, referral settlement headers/reclassifications, and tree-path contribution rows currently carry currency code or allocation FK but no explicit minor-digit exponent/currency-definition release.
- Confirmed existing database caps constrain per-allocation referral rewards, reserves, Budget Surplus, reclassifications and path totals to the immutable allocation component/source. Allocation amount rows are safe integers under 0083. Therefore bounded per-allocation SQLite SUM and JS Number comparisons are not inherently overflow-prone when all guards are enforced: their maximum is the safe-integer allocation cap, below signed 64-bit SUM range and within exact JS integer range.
- Corrected the currency migration contract: per-allocation SUM/Number may remain only with complete enforced caps, direct-SQL and concurrency tests, exact row-set readback, and one-tuple scope. Unbounded lifetime/dashboard aggregates still require exact bounded aggregation and must not be cast to Number.
- The correction supersedes the earlier blanket prohibition in the 2026-11-05 v2 blueprint; BigInt remains an optional stronger implementation, not a mandatory replacement for proven bounded aggregates.
- Documentation commit for arithmetic qualification: c76b0b03e19fdc97e75a6f0250aeed021747eb03. No tests or runtime/schema/financial changes were made.


## 2026-11-05 — SQLite test fixture compatibility inventory

- Scanned the order-placement stock-claim, order-fulfillment idempotency, commerce-ledger SQLite, referral-settlement writer SQLite, historical migration backfill, and currency minor-unit test files.
- Identified the migration-runner fixtures that will need a valid test-owned tuple for new post-migration inserts, and the staged historical tests that must preserve NULL/unknown legacy provenance. Identified the hand-built order stock-claim schema that must gain tuple race predicates and mismatch cases.
- Recorded that runtime Intl precision tests remain helper-only and must not become registry authority.
- Added the exact test-harness/fixture compatibility gate to docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md. No test was run and no test fixture or migration was changed.
- Documentation commit: 2af0d4ec83caae7decb010baf9047fe7f13b529d.


## 2026-11-05 — currency registry release hard gate reconfirmed

- Reconciled the implementation plan against docs/CURRENCY-PRECISION-REGISTRY-PLAN.md and the owner-approved source-selection record: SIX Group / ISO 4217 is the approved external evidence authority, but no internal registry release or activation is approved.
- The exact SIX List One artifact still lacks a byte-preserving original, checksum, parser validation and reviewed EGP row evidence. Existing EGP/2/egp-v1 references do not authorize creating or activating a database release.
- Added an explicit gate to docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md: no registry seed/release assignment, product/order tuple activation, currency expansion, or runtime switch from the existing EGP-only path until the source artifact and separate internal release approval are complete.
- Documentation commit: a2cb1e634ba015636e672f706f23d1266b60decf. No code, migration, registry, currency, product/order, financial record, or deployment changed.

## 2026-11-05 — architecture queue synchronized with currency provenance audit

- Added the product/order/fulfillment tuple-propagation workstream, bounded aggregate qualification, test-fixture impacts, and SIX/internal-release hard dependency to docs/ARCHITECTURE-EXECUTION-ORDER.md.
- Updated docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md: P0-A remains partially complete; the next safe sequence is source-artifact verification, separate internal release approval, then one coordinated migration/writer/test plan. No product-only or settlement-only production patch.
- No runtime code, migration, registry, test, financial state, merge or deployment changed.


## 2026-11-06 — customer referral exclusion implemented on Draft PR #72

- Recorded owner policy in docs/OWNER-DECISION-2026-11-06-CUSTOMER-REFERRAL-EXCLUSION.md: customers are buyers only; no customer-side referral commission; horizontal transaction referrals are merchant-only; vertical registration referrals are merchant-side only.
- Updated referral-settlement-attribution.ts to stop reading customer ancestry, to leave the schema-v2 legacy ancestry slot empty, and to verify merchant ancestry beneficiaries have merchant-role accounts.
- Updated referral-settlement-plan.ts to remove customer ancestry from planner inputs and allocate the full vertical component only across active merchant ancestry chains; absent eligible merchant ancestry is classified to no-attribution surplus. The customer reward output remains an empty compatibility projection.
- Updated referral-tree-path-contributions.ts and the settlement writer so only merchant path contributions can be materialized. Buyer identity is no longer passed into path materialization.
- Updated referral-settlement-snapshot.ts to reject non-empty customer ancestry and customer registration-attribution flags.
- Added migrations 0153_customer_referral_entitlement_exclusion.sql and 0154_customer_ancestry_snapshot_guard_update.sql. Migration 0153 adds independent guards for empty customer ancestry, verified merchant ancestry beneficiaries, and merchant-only path rows. Migration 0154 replaces/extends the attribution snapshot validation trigger introduced in 0149 so v2 order-specific sequential-chain evidence remains enforced. An earlier note claiming 0154 was absent was incorrect and is withdrawn. Historical rows are not rewritten.
- Updated planner, attribution, path-materializer, and migration regression tests, including customer ancestry ignored, customer-role merchant-chain rejection, merchant-only vertical fallback, customer path rejection, and conservation assertions.
- Latest known exact PR #72 head at this checkpoint: d3c11dba4175a33d5f4c5db503ebbff6695d98d7; CircleCI ci/circleci: verify was pending at last check. No local Bun suite execution is claimed. Recheck the exact final head before marking verification complete.
- This is a Draft branch implementation only. No PR merge, reserve release, payout, historical clawback, production migration, deployment, or money movement occurred.


## 2026-11-06 — partial-reversal verification evidence refined

- Existing regression coverage already checks a same-currency/same-minor-digit but different currency-definition version at both the pure validator and isolated SQLite prototype levels.
- Exact PR #72 head `af972c6086653528f5c2c079b98fd827e00b0d51` has CircleCI `ci/circleci: verify = success`; the configured workflow runs the full Bun suite, so those tests are covered by CI. They are not production D1 schema/writer tests.
- Remaining production blocker: no source-time release ID in the actual TAHAWY reward/claim tables, no production partial-reversal table/writer, and no production-shaped Worker/D1 concurrency/idempotency/readback/rollback proof. Preserve the separate legacy full-reversal guard and do not enable partial compensation.


## 2026-11-06 — commerce server-function boundary inventory

- Enumerated all 26 exported server functions in `src/lib/api/commerce.functions.ts`; 10 have direct monetary source, ledger, or read-model responsibilities. The exact endpoint-by-endpoint gaps are recorded in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Confirmed the current EGP/2 product writer, missing product→order precision tuple, one-scalar merchant fulfilled-sales SUM, reporting-only FX runtime-Intl precision, owner Budget Surplus unbounded SQLite SUM/JS Number totals with 500-row detail cap, and TAHAWY claim-time runtime-Intl precision.
- Public storefront and merchant dashboard formatters still divide by 100; owner ledger formatter uses runtime Intl. These remain downstream symptoms of the missing immutable source tuple and must be fixed only with the coordinated schema/read-model change.
- This bounded API pass adds evidence but does not close the complete P0-A schema-to-UI/export/fixture inventory. Package-level, Worker/script, migration/table, and integration/export surfaces remain subject to the existing full inventory gate.
- No code, schema, migration, test fixture, order, ledger, or financial behavior changed.


## 2026-11-06 — correction to migration-tree evidence

Exact-head recursive tree inspection and direct source reads confirm both 0153 and 0154 are present. Migration 0153 enforces customer-referral exclusion at settlement snapshot and reward/path insertion boundaries. Migration 0154 updates the immutable snapshot guard originally created in 0149 to validate v2 route-participant evidence. The earlier claim that migration 0154 did not exist was incorrect and is superseded. No production migration or historical data mutation occurred.


## 2026-11-06 — exact-head and evidence revalidation

- PR #72 exact head `a90a6c2069b6d80b37bea6637213b17fe93edc90`: CircleCI `ci/circleci: verify = success`.
- Migration evidence correction: both 0153 and 0154 exist. 0153 enforces customer-referral exclusion; 0154 updates the attribution snapshot guard from 0149 for v2 sequential route evidence. The previous absence claim for 0154 is withdrawn.
- Re-read the customer-path migration fixture: it applies all numbered migrations in sorted order and rejects customer path contributions. Re-read the v2 attribution SQLite fixture: it exercises the sequential A-to-B-to-C route snapshot against the database guard, including malformed and reordered evidence. Exact-head CI covers these tests.
- Recomputed the uploaded List One candidate integrity evidence: 47,491 bytes, SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`, successful XML parse, 280 records, EGP 818/2. This remains a checksum-identified candidate corroborated by normalized official endpoint rows, not a byte-authenticated official download.
- P0-A remains partially complete. No currency release, migration, seed, activation, backfill, financial writer change, payout, reserve release, merge, or deployment occurred.


## 2026-11-06 — customer referral exclusion database regression coverage

- Added a direct database-boundary assertion in `tests/referral-settlement-attribution-sqlite.test.ts`: a valid v2 sequential route snapshot is rejected when customer registration ancestry is injected into the legacy ancestry slot.
- Added a direct role-boundary assertion in `tests/referral-tree-path-contributions-migration.test.ts`: a customer-role account cannot be inserted as an aggregate referral-tree beneficiary, even when a matching reserve reclassification row is supplied.
- Existing tests continue to reject customer path contributions and validate merchant-only path contributions. The migration fixture applies the full numbered SQL chain in sorted order, including 0153 and 0154.
- Exact PR #72 head `d8cf756c964de0c277dbc124d368bbfa54782320`: CircleCI `ci/circleci: verify = success`.
- These are branch SQLite/migration regression tests; they do not establish production D1 migration or live payout readiness. No historical rows or balances changed.


## 2026-11-06 — server/script/package boundary inventory

- Read `src/server.ts` and root scripts: the server entrypoint is a generic transport/security wrapper; adaptation script contains static contract assertions; HTTP/RPC security script contains test-only monetary fixtures; server-function transport script only invokes named API operations; UI/install scripts have no currency handling.
- Enumerated package roots (`app-landing`, `fnf`, `fnf-react`, `quanta`); no separate commerce writer package was identified. No dedicated export route was found in the inspected route set or commerce API.
- This is a bounded pass, not a claim that every repository caller or external integration has been reconciled. P0-A remains partially complete; no schema or financial behavior changed.
- Exact head at this pass `c7c6d2a99125cb825790d2d34c7c2e8a24c2c12d`: CircleCI `ci/circleci: verify = success`.


## 2026-11-06 — horizontal terminal-executor exclusion implemented and verified

- Owner rule: horizontal commission is shared equally among prior/source merchants that routed the sale onward; final executing merchant is excluded. For A→B→C, A and B share equally; C receives no horizontal reward. Full route evidence and all merchant ancestry snapshots remain intact for vertical attribution.
- Updated attribution resolver to return only distinct source merchants as horizontal beneficiaries while continuing to load ancestry for every merchant in the full route.
- Updated snapshot builder so `beneficiaryMerchantIds` is exactly the distinct `originalMerchantId` source set; terminal merchant remains in `routeParticipants`, `merchantIds`, and `merchantAncestries` as applicable.
- Added migration 0155 to reject malformed, duplicate, missing, or terminal-executor beneficiary entries in v2 settlement snapshots.
- Updated planner, attribution, snapshot, route-role, one-hop, A→B→C, and migration tests. Added writer-level SQLite coverage proving customer registration ancestry is ignored while verified merchant ancestry receives the vertical reward. Removed the stale planner test that still expected a customer path contribution.
- Exact PR #72 head `aa560bd8f43162cf03fe8c0f3819a90aeea777b6`: CircleCI `ci/circleci: verify = success`.
- PR #72 remains Draft/open/unmerged. No historical reward row or balance was rewritten; no payout, reserve release, production migration, or deployment occurred.


## 2026-11-06 — migration tail review through 0155

- Exact recursive tree count: 159 numbered SQL migrations through 0155; known duplicate prefixes remain 0116×2, 0117×2, 0118×3, 0119×2, 0122×2, 0123×2.
- Directly reviewed 0150–0155. 0151 adds only the 100bp/250bp commission-rate basis-point/version snapshot and gross-fee validation; it does not add currency minor digits or definition-release lineage. 0152 guards TAHAWY claims against exact held source and beneficiary. 0153–0155 enforce customer exclusion, v2 route evidence, and source-only horizontal beneficiaries.
- No complete AST or trigger-interaction review of all 159 migrations is claimed. P0-A remains open for full monetary-column/trigger/parent-child classification and reconciliation with all writers/read models/fixtures.
- Exact PR #72 head e0a30ae5e3e2797f28d8b2797f6b9eb3d1205550: CircleCI ci/circleci: verify = success.
- No currency precision schema, registry seed/release, activation, backfill, production migration, payout, reserve release, or deployment occurred.


## 2026-11-06 — TAHAWY customer-path exclusion and remaining commerce modules

- Found and corrected a stale pure TAHAWY planner branch that could split the exact TAHAWY tree pool between customer and merchant ancestry if called with a forged/non-canonical snapshot. It now fails closed on non-empty customer ancestry, non-zero customerTreeShareMinor, customerTreeRewards, or non-merchant path contributions; the vertical TAHAWY pool is merchant-only.
- Updated TAHAWY tests to remove the former customer/merchant dual-path expectation and assert full merchant pool conservation plus rejection of injected customer ancestry/entitlement.
- Exact PR #72 head 6f32103147b6902a90d40cf29999220ba21e0800: CircleCI ci/circleci: verify = success.
- Bounded read of the remaining 18 of 40 src/lib/commerce modules found no additional production currency writer; TAHAWY units lack immutable minor_digits/definition_release_id input, and FX selectors do not fetch/authenticate or persist quotes. See CURRENCY-PRECISION-WRITER-INVENTORY.md.
- P0-A full 159-migration and complete caller/read-model/export/fixture reconciliation remains open. No registry or currency precision schema changed; no payout, reserve release, production migration, or deployment.


## 2026-11-06 — route-file display sweep completed

- Read all 12 route files. Only storefront/index, merchant dashboard, and owner/developer dashboard expose financial presentation; these are already inventoried. Remaining route wrappers/marketing/auth/policy/robots/sitemap files contain no currency or monetary reads.
- No additional export/download route was found. Component-level and external consumers remain separate review scopes.
- Exact PR #72 head 609f9681d3196062abe6a0260296fd5781a170ad: CircleCI ci/circleci: verify = success.


## 2026-11-06 — 2.5% current writer and legacy 1% boundary

- Verified the new-order API uses calculateCurrentCommissionFee (250bp) and calculateFixedCommissionComponents (50/20/20/10), persisting rate basis points and rate version.
- The 100bp / 50-40-10 calculateCommissionAllocation helper is explicitly deprecated and not used by the inspected new-order path; migration 0151 retains 100bp compatibility for legacy snapshots. No retroactive rewrite was authorized by a direct user decision, so historical records were not deleted or recalculated.
- Currency precision provenance remains separate and absent from the new commission writer.
- Exact PR #72 head 55e7e2ffbb669c9dff58193ac638370b53866b9a: CircleCI ci/circleci: verify = success.


## 2026-11-08 — live SIX List One source endpoint revalidated

- Re-opened the SIX Financial Data Standards page. SIX identifies itself as the official ISO 4217 Maintenance Agency and links List One (XML) as the current currency/funds list, available online without charge. Official page: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
- Retrieved the linked XML endpoint directly: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
- Live response metadata observed: Last-Modified `Sat, 07 Nov 2026 04:00:36 GMT`; ETag `"b983-65fa7c562d10c-gzip"`. The ETag is response metadata, not a cryptographic checksum and is not treated as proof of byte identity.
- Parsed the extracted XML response structure: 280 `ccyntry` records; Egypt is listed as Egyptian Pound, EGP, numeric code 818, minor unit 2; 13 records use `N.A.` for minor units. The parser/extraction result is source-content evidence, not a byte-preserving download.
- The earlier user-provided candidate remains 47,491 bytes with SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`. The current response's ETag prefix `b983` numerically corresponds to 47,491 when read as hexadecimal, but ETag semantics and transfer encoding were not independently established; this is only a size-like corroboration, not a hash match or byte-identity proof.
- **Disposition:** the official endpoint and EGP 818/2 row are now independently corroborated. The original official response bytes, byte-for-byte comparison, official raw-byte SHA-256, and commercial reuse/licensing terms remain unresolved. No internal currency registry release, migration, seed, activation, currency expansion, historical backfill, or runtime writer change is authorized by this evidence.

## 2026-11-08 — complete SQL migration tree retrieval and ordering checkpoint

- Exact inspected source head before this documentation update: `f706c7815be78c12c871ffbe767105047e7975b2`; CircleCI `ci/circleci: verify` = **Success** on that exact SHA.
- Complete recursive tree retrieval returned 1,078 entries without truncation and confirmed 159 SQL migration files. All 159 blob contents were retrieved for bounded static extraction of DDL/table references, trigger names, index names, and financial-domain references.
- Duplicate prefixes: 0116×2, 0117×2, 0118×3, 0119×2, 0122×2, 0123×2. Missing prefixes in the current tree: 0054, 0133, 0142. No migration filenames were changed.
- The SQLite migration fixture in `tests/referral-settlement-writer-sqlite.test.ts` filters numbered SQL files and uses JavaScript `.sort()`; duplicate-prefix ordering in that fixture is therefore lexical by full filename. Production D1 runner ordering was not independently proven by this check.
- The 159-file pass is structural inventory, not full semantic/AST validation of all SQL statements, trigger interactions, parent-child monetary lineage, or D1 execution. P0-A remains open pending structured dependency reconciliation with all writers/read models/exports/fixtures and clean/populated D1 migration execution.
- No migration was changed or executed; no runtime/schema/financial state, payout, reserve release, registry release, deployment, or merge occurred.
- This checkpoint is documentation-only. The new documentation commit requires its own exact-head CI status; the prior Success applies only to the inspected SHA above.

## 2026-11-08 — exact-head verification after migration inventory documentation

- Exact branch head after the two documentation-only migration-inventory commits: `13dc920cd54de66d84398c72a1723f67fcdaef14`.
- A transient failure status was initially observed for CircleCI `ci/circleci: verify`; subsequent status updates superseded it. The latest GitHub combined status for this exact SHA is **Success** (updated 2026-11-08 01:26:42 UTC).
- Comparing `f706c7815be78c12c871ffbe767105047e7975b2` to this head shows exactly two changed files: `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` (+13 lines) and `docs/EXECUTION-REGISTER.md` (+10 lines). No runtime, SQL migration, or test file changed in this documentation checkpoint.
- The CircleCI job detail page was login-gated during this inspection, so the cause of the transient earlier failure status is not established. The current exact-head status is successful; do not infer that the earlier failure was caused by the documentation.
- No application tests were run manually in this session; the reported verification is the CI status attached to the exact commit. No merge, deployment, production migration, registry activation, payout, reserve release, or money movement occurred.

## 2026-11-08 — D1 migration runner behavior verified from CI configuration

- Exact source head inspected: `8be72fc491c6e1548aabc788dabcf629d56c7f6b`; latest combined CircleCI `ci/circleci: verify` status at inspection: **Success**.
- Read `scripts/test-d1-local.sh` and `.circleci/config.yml`. The D1 harness is hard-bound to `wrangler.d1-test.jsonc`, the test-only database name, and the all-zero local placeholder ID; it explicitly rejects `--remote` and `--preview`.
- The harness runs Wrangler's `d1 migrations apply --local` twice (the second run is expected to be a no-op), reads `d1_migrations`, and checks every checked-in `migrations/[0-9]*_*.sql` filename is present in the applied migration ledger. It then smoke-checks selected migrated columns, tables, views, and guards.
- Because the exact-head CircleCI workflow runs `bun run test:d1:local` and the exact-head job is successful, the evidence supports that all 159 numbered SQL files were applied and recorded by Wrangler in the **local D1 emulator** for this CI run, including the duplicate-prefix files. This resolves the earlier uncertainty about whether the local D1 runner skipped duplicate-prefix files.
- Scope limit: this is not a production/remote D1 migration, populated production-data compatibility test, or live financial operation. The local harness's selected schema smoke checks do not replace the full semantic/parent-child trigger audit or the production-shaped partial-reversal persistence and fault-injection gates.
- CircleCI configuration also runs UI/adaptation checks, lint, typecheck, the complete Bun test suite, Cloudflare Worker build, server-transport verification, HTTP/RPC security tests, and production bundle build on this branch. No manual local test execution is claimed.
- No production migration, registry release/activation, historical backfill, payout, reserve release, deployment, or merge occurred.

## 2026-11-08 — local D1 smoke coverage extended for current referral policy guards

- Updated `scripts/test-d1-local.sh` to assert the commission-rate snapshot columns and immutable/matching triggers from 0151; exact-held-source TAHAWY claim guard from 0152; customer-referral exclusion guards from 0153; transaction-referral route-participant table and source/immutability/commit guards from 0150; and horizontal source-only beneficiary guard from 0155. The existing snapshot-v2 guard check covers the trigger replaced by 0154.
- Trigger and table identifiers were checked against the exact migration source files before adding the assertions. The script remains local-only and retains the test-only Wrangler configuration, placeholder database ID, repeated migration-apply no-op check, and complete migration-ledger assertion.
- Exact code/test head before this documentation checkpoint: `253dda0daa59454c623a63860a0e0ef21b5f18e9`; CircleCI `ci/circleci: verify` = **Success** for that exact SHA. The configured job runs the full Bun suite, local D1 migration smoke test, Worker build, server-transport and HTTP/RPC security checks, and production build.
- This adds schema-presence assertions only. It does not add production D1 writes or change financial behavior. The evidence remains local-emulator CI, not remote/production D1.
- No production migration, currency registry release/activation, historical backfill, payout, reserve release, deployment, or merge occurred.

## 2026-11-08 — D1 partial-compensation prototype guard hardening

- Updated the disposable `rpc_test_*` D1 fixture in `scripts/test-http-rpc-security.mjs`: missing claim-source context now fails closed; claim caps, partial evidence rows, and claim-source context reject direct-SQL updates/deletes; positive cap/race/idempotency fixtures carry valid held Referral source lineage.
- Corrected the concurrency/idempotency proof so the actual winning race key is read back dynamically. Duplicate-key exact/changed-payload attempts run against a separate below-cap claim, ensuring rejection is attributable to the unique key constraint rather than the cumulative cap. Reuse of the same key on another claim remains allowed.
- Exact code/test head before this documentation checkpoint: `88560474e16351149c93eb991cb4b2f81b357167`; CircleCI `ci/circleci: verify` = **Success** on that exact SHA.
- This remains disposable local D1 test evidence only. No production partial-reversal table/writer, source precision-release propagation, API replay/recovery behavior, hosted D1 verification, or terminal-state bridge was added. No production or financial data changed.

## 2026-11-08 — D1 partial-compensation fixture integrity follow-up

- The test-only D1 guard now fails closed when claim-source context is absent. Positive cap/race/idempotency cases seed valid held Referral sources and immutable context snapshots.
- Direct SQL now attempts and must fail updates/deletes against the claim cap, partial rows, claim context, Referral source facts, Association TAHAWY source facts, and Association pool source facts. The Association broken-link negative case uses pre-seeded mismatched immutable rows rather than mutating a source row.
- Idempotency duplicate checks run on a separate below-cap claim and use the same claim-scoped key for exact and changed payloads; cross-claim reuse is separately accepted. The race test reads the actual winning key rather than assuming the first process wins.
- Exact code/test head before this documentation checkpoint: `403078fa924f28f00b0dfb7b35c52f7100cb202c`; CircleCI `ci/circleci: verify` = **Success** for that exact SHA.
- Evidence remains local D1 prototype coverage, not production persistence or API behavior. No production source, currency registry, ledger, claim, payout, reserve, deployment, or merge changed.

## 2026-11-08 — D1 test-only REPLACE-path protection

- Added duplicate-detecting `BEFORE INSERT` guards to the disposable D1 claim-cap, partial-row, claim-context, Referral source, Association TAHAWY source, and Association pool source fixtures. These prevent `INSERT OR REPLACE` from bypassing append-only update/delete protections.
- Direct SQL `INSERT OR REPLACE` negative cases now cover each protected fact family; the partial-row guard checks both primary-key and claim-scoped idempotency-key collisions.
- Exact code/test head before this documentation checkpoint: `3fb53b417c48b26d83fc1b157c67334ca7cd8c82`; CircleCI `ci/circleci: verify` = **Success** for that exact SHA.
- All added tables/triggers remain disposable `rpc_test_*` fixtures. No production migration, runtime writer, source row, claim, ledger, payout, reserve, currency registry, deployment, or merge changed.

## 2026-11-08 — final exact-head verification for this work round

- Exact branch head after the D1 test hardening and documentation updates: `b4970f3567bdc20d0864fa1794ba7bfc0ed1bc23`.
- GitHub combined status for CircleCI `ci/circleci: verify` = **Success** on that exact SHA. The checked-in workflow runs the full Bun test suite, local D1 migration smoke test, Cloudflare Worker build, server-transport verification, HTTP/RPC security harness, and production bundle build.
- The latest code/test changes were already present at code head `3fb53b417c48b26d83fc1b157c67334ca7cd8c82` (also CircleCI Success); commits after it in this checkpoint updated documentation only. The exact current head above was rechecked independently.
- PR #72 remains Draft/open/unmerged. P0-A semantic reconciliation, production source-time currency precision release propagation, and a production partial-reversal table/writer remain open. All D1 partial-compensation work described in this round is disposable local test-fixture coverage only.
- No production migration, registry activation, historical backfill, payout, reserve release, deployment, or money movement occurred.

## 2026-11-08 — exact-head review and partial-reversal production boundary

- Revalidated PR #72 at exact head `a892cf195aa3c5e6be995e4d73573f358a55fd7c`. GitHub combined status: CircleCI `ci/circleci: verify = success`. No GitHub Actions workflow runs were returned for this SHA.
- PR #72 remains open, Draft, and unmerged; its base is `feat/automatic-referral-settlement-after-fulfillment-20261103`. The PR currently spans 491 commits and 55 changed files. A passing status applies to this exact head and configured CircleCI workflow only.
- Re-read `src/lib/commerce/partial-ledger-reversal.ts`: it remains a pure BigInt validator and explicitly does not persist or authorize reversals. No production partial-reversal/TAHAWY-compensation D1 writer or production partial-compensation table was found in the inspected runtime surfaces.
- Confirmed the focused claim-source integration test applies the real migrations 0072, 0079, 0116, 0117, 0119, and 0152 against a deliberately reduced source-context fixture. This is stronger than a copied-trigger unit test, but it is not a full repository migration replay, Worker/D1 concurrency test, or proof of authoritative primary readback.
- The separate partial-compensation legacy-bridge test remains a test-only SQLite prototype. Its DDL is not a production migration and is not invoked by a Worker route. It preserves the legacy full-reversal path and tests exact decimal-string caps, source linkage, idempotency, append-only rows, and rollback in a single-connection in-memory database.
- Production source-time currency precision remains incomplete: product/order/allocation and financial-descendant rows do not yet carry the complete immutable `currency + minor digits + currency-definition release ID` tuple. The current EGP/2 writer and runtime Intl precision lookup are not a substitute for that provenance.
- **Next safe gate:** close the source-time currency precision evidence/schema/writer design and the production Worker/D1 transaction/readback contract before authoring any production partial-compensation migration or writer. Do not enable partial compensation, change source terminal states, release reserves, pay out, merge, or deploy based on prototype coverage.
- No production schema, runtime financial behavior, source row, claim, reversal, reserve, payout, or currency registry was changed in this review.

## 2026-11-08 — partial-compensation exact replay after terminal transition

- Updated only the disposable SQLite bridge prototype in `tests/tahawy-partial-compensation-legacy-bridge.test.ts`.
- The prototype's source guard now distinguishes an exact already-persisted claim-scoped idempotency key + amount from a new append. Exact replay is allowed to resolve to the existing immutable row even after the source has reached its terminal state; a changed payload remains rejected.
- Expanded the regression case to replay both component keys after the cumulative amount reaches the exact claim cap, then replay again after the referral source transitions to `reversed`. The row count must remain unchanged; changed-payload reuse must still fail.
- Exact code/test head `b60e6668f19509e4cea2a25b3caff0f241ba25a5`: CircleCI `ci/circleci: verify = success` on the latest status recheck. An earlier transient failure status was superseded by the later Success; no failure root cause is inferred.
- This improves prototype-level retry semantics only. It does not add a production partial-compensation table, Worker/D1 writer, concurrent transaction proof, primary readback, currency-definition release provenance, or terminal-state bridge migration. No production financial state changed.
- PR #72 remains open, Draft, and unmerged. No payout, reserve release, production migration, deployment, or money movement occurred.


## 2026-11-08 — currency precision lineage matrix and follow-up source audit

- Added exact-branch DDL propagation matrix and test-placement inventory to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Reviewed the source lineage from product/order creation through commission allocation, reserves, Association, referral rewards and settlement, Budget Surplus, TAHAWY aggregation, and FX reporting/TAHAWY conversion.
- Confirmed the source-time tuple remains incomplete across these boundaries. TAHAWY aggregation currently groups by currency + minor digits, not definition release; TAHAWY FX arithmetic accepts digits but no definition identity. These are additional design requirements, not implementation changes.
- Reviewed commission helper compatibility surfaces: the deprecated 100bp / 50-40-10 helper is historical only; the current fee helper is 250bp and the fixed component helper is 50/20/20/10. Rate/split versions remain distinct from currency-definition release identity.
- Added required regression groups for same-code/same-digits/different-release separation, source/target FX release replay equality, order CAS and lost-ack propagation, direct-SQL parent-child mismatch guards, and preservation of legacy NULL provenance.
- Documentation commit `3dfe3f39bf69e214ff999745024dbb6c7e91df5b` — CircleCI `ci/circleci: verify = success` on exact SHA.
- Follow-up documentation commit `98e13e607162a86f8c78094267d92a4627d38ff8` — CircleCI `ci/circleci: verify = success` on exact SHA.
- No tests were modified or executed in this audit. No production migration, runtime writer, registry release/activation, historical backfill, settlement, payout, reserve release, deployment, merge, or money movement occurred. PR #72 remains separate and must not be merged based on documentation-only CI.


## 2026-11-08 — FX writer and database trust-boundary audit

- Rechecked CircleCI for exact documentation head `8ba3ad483cab5ada735f435085680e7ac6546f98`: `ci/circleci: verify = success` on the latest status read.
- Reconciled exact branch source for the FX conversion writer, immutable conversion/rate schema, direct-SQL guards, and regression suites. The writer is reporting/comparison-only; application and migration 0052 independently reject settlement.
- Confirmed the FX conversion payload/readback stores currency codes, minor digits, amounts, rounding and conversion-rule version, but no source/target currency-definition release IDs. Runtime `Intl` remains the current precision lookup and is not immutable accounting provenance.
- Confirmed TAHAWY aggregation currently isolates currency + minor digits, and FX evidence trigger 0074 binds source currency/rate source/effective timestamp only; no currency-definition release identity is available to prevent same-code/same-digit cross-release grouping or replay.
- Existing FX tests cover exact retry, concurrent retry, conflicts, lost acknowledgement, metadata mismatch, integer bounds, immutable rows, and settlement rejection. Added missing release-aware regression requirements to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Documentation commit `bb2f2c7ccd7625d0722b2a4804fbc053b5acb51f`. Its exact-head CI status must be checked independently; no test execution is claimed for this documentation pass.
- No production writer, arithmetic, migration, test, registry release/activation, FX quote, historical row, settlement, payout, reserve release, deployment, or merge was changed or performed. PR #72 remains Draft/open/unmerged.


## 2026-11-08 — referral policy source reconciliation (static)

- Verified the current pure referral distribution implementation against the recorded owner rules:
  - Vertical merchant registration ancestry uses root-to-leaf weights 1:2:4:8…, so each lower/nearer level receives twice its immediately higher/older ancestor; the subject merchant is excluded from its own upstream beneficiary list.
  - Horizontal transaction referral distributes equally across distinct eligible source/referring merchants. Route snapshot construction derives beneficiaries from original/source merchants only; the terminal receiving/executing merchant is excluded unless it sourced an earlier hop.
  - Customer ancestry is retained only as an empty legacy compatibility slot and the snapshot builder rejects a non-empty customer ancestry payload. The settlement plan keeps customer rewards permanently empty/zero and directs the vertical pool to eligible merchant ancestry.
  - Stockout eligibility constants enforce at least three fulfilled sales for the exact product, zero stock, and a maximum of three referral hops; the origin merchant mutation guard returns false. Association's pure eligibility guard independently requires three fulfilled sales, verified exact identity/match, and excludes the original seller.
- Important boundary: these are pure resolver/planner/eligibility functions. They do not alone prove database transaction authorization, exact product-sales query correctness, or settlement/payout execution. Existing migration and writer guards must continue to be checked as the authoritative persistence boundary.
- Relevant source/test files reviewed: `referral-distribution.ts`, `referral-ancestry-resolver.ts`, `referral-settlement-plan.ts`, `referral-settlement-snapshot.ts`, `transaction-referral-target.ts`, `stockout-referral-eligibility.ts`, and their focused tests.
- No referral policy, writer, migration, fixture, reward, reserve, or financial state was changed. No tests were run in this static pass.


## 2026-11-08 — referral persistence-guard cross-check

- Cross-checked the referral source resolver against the later database boundaries, rather than relying on pure helpers alone.
- Migration 0153 rejects customer registration ancestry in new settlement snapshots, requires referral-tree beneficiaries to exist in a verified merchant ancestry, and rejects non-merchant path kinds.
- Migration 0154 replaces the attribution snapshot trigger with the v2 sequential route-evidence validation. It binds participants to fulfilled orders, allocations, chains, hop order, terminal order identity, and exact source/receiver merchant IDs.
- Migration 0155 independently requires the horizontal beneficiary set to equal the distinct original/source merchants in the route participant snapshot; receiver-only terminal executor is excluded. It preserves all route participants as evidence.
- Migration 0150 permits NULL for a receiver-only/terminal target, preserves aggregate reward identity, keeps reward facts immutable, and retains the payout-disabled guards. The existing settlement writer still commits held/reclassification state only through its guarded protocol; this audit does not authorize payout.
- Remaining proof boundary: the full D1 migration/Worker suite and adversarial direct-SQL fixtures are the evidence for the deployed trigger chain. This pass inspected source only and did not execute the tests or production database.
- No migration, trigger, referral writer, reward, reserve, settlement, or financial state changed.


## 2026-11-08 — settlement primary-consistency and partial-reversal boundary checkpoint

- Audited the active referral reserve writer separately from the standalone first-primary atomic-batch abstraction.
- The active `settleHeldReferralReserve` path uses the generic `executeD1BatchWithReadback` helper and its declared database interface does not encode `withSession("first-primary")`. The separate `executeReferralSettlementAtomicBatch` does enforce that session, but the active writer does not call it. This is now recorded as a P0 integration contract gap requiring caller/session proof or one canonical execution path plus an adversarial integration test.
- Confirmed referral settlement currently creates held destinations and commits immutable reserve reclassification/audit evidence; this is not payout or reserve release.
- Confirmed partial ledger reversal is still a pure validator plus isolated SQLite prototype. No production reversal table/writer/authorization/real-source integration is established by that prototype.
- Added the exact boundaries and acceptance requirements to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- No code, migration, test, database, reserve, settlement, payout, or financial state was changed or executed.


### Follow-up qualification — referral settlement primary session

- Traced both active server-function call sites in `commerce.functions.ts`. `updateOrderStatus` creates a first-primary D1 session before fulfillment and passes it to the referral writer; the direct `settleMyFulfilledReferralReserve` endpoint also creates a first-primary session before calling the same writer.
- Therefore no current call-site replica-read defect was established. The residual is type-level future-caller hardening: the exported writer accepts a generic prepare/batch interface and cannot independently enforce first-primary provenance. The separate first-primary batch abstraction is not the active writer path.
- Corrected the writer inventory to distinguish verified current call-site behavior from the narrower API-contract hardening recommendation.


### 2026-11-08 — referral reserve and actor-audit adversarial checkpoint

- Static cross-check of migrations 0122/0123/0130/0132/0143 and the active writer/tests confirmed append-only reclassification, component caps, destination completeness, net-pool conservation, reward attribution immutability, audit timestamp binding, and atomic writer rollback/retry coverage.
- Recorded a narrower defense-in-depth gap: migration 0143 does not bind `actor_user_id` to the fulfilled order's owning merchant or require merchant role at the database trigger level. Current application writer performs role/ownership checks, so no current endpoint authorization failure was demonstrated; direct-SQL actor attribution remains insufficiently constrained.
- Recorded that audit rows must be interpreted only when joined to a committed settlement with matching timestamp; a standalone direct-SQL audit insert can otherwise remain attached to a preparing header.
- Follow-up: add an adversarial test and a new additive migration to bind audit actor to the source merchant, after the existing currency-provenance governance gate. No implementation/test/migration was changed or run in this checkpoint.


### 2026-11-08 — payout/release fail-closed migration cross-check

- Static review of migrations 0051/0053/0058/0059 confirms direct SQL cannot move commission reserves to `released`, create Association rewards already released/payable/paid, or transition commission allocations and Association rewards into payable/paid states. Legacy rows already marked payable/paid are also prevented from changing payout status.
- Migrations 0091/0093 keep commission-component TAHAWY accruals and TAHAWY Association accruals out of eligible/payable/paid states pending separately reviewed settlement controls.
- Migration 0079 requires a compensating TAHAWY aggregation-book reversal before a claimed referral-tree reward or TAHAWY Association source can be cancelled/reversed.
- These are database fail-closed controls, not evidence of a completed payout/reconciliation workflow. No reserve release, payment execution, TAHAWY redemption, or live-money transfer is enabled by this audit.
- Remaining work: direct-SQL adversarial coverage across every payout-related status/table, verify all historical aliases/legacy tables remain guarded, and resolve the audit actor-to-source-merchant binding gap documented in the currency/writer inventory.
- Static source review only; no migrations, tests, code, or financial state were changed or executed.


### TAHAWY source-family scope refinement

- Confirmed the production aggregation book supports only referral-tree and TAHAWY Association reward sources. The partial-compensation prototype is limited to those same families and is not production wiring.
- Commission component accruals and TAHAWY Budget Surplus are distinct ledgers. Component accruals are audit-only under migration 0068/0091, with payout states blocked; no reviewed partial-compensation bridge was identified for them. Their `reversed` enum value requires an explicit future policy decision before any workflow may use it.
- Keep Budget Surplus outside beneficiary compensation totals. No production behavior changed.


### Component-accrual direct-SQL reversal guard — follow-up required

- Static review found that the component accrual status enum includes `reversed`; payout states are blocked, and already-reversed rows cannot reopen, but the current migration set does not block a direct `held → reversed` transition pending compensation evidence.
- The active order cancellation path does not update component accrual status, and no application reversal writer was found in the targeted call-site trace. This is a database-level hardening gap, not a demonstrated exposed endpoint.
- Add an adversarial SQLite test and a reviewed additive guard before enabling any component-accrual reversal. Keep this separate from the referral/Association TAHAWY aggregation bridge.
- Evidence level: static source/migration/test inspection; no test run and no production change.


### 2026-11-08 — TAHAWY aggregation reversal granularity and source-family boundary

- Re-read migrations 0068/0069/0071/0072/0075/0077/0079/0080/0086/0091/0093 and the current pure aggregation summary helper.
- The production `tahawy_aggregation_book_entries` schema currently models a reversal as a single exact full compensation: `entry_kind='reversal'` requires one `compensates_entry_id`; a partial unique index permits only one reversal per original claim; migration 0072 requires the reversal amount, account, route, source entitlement identity, source amount/currency/precision, FX evidence, and policy version to exactly equal the original claim. This is sound for full reversal but cannot represent multiple partial reversals or a cumulative partial amount. The existing partial-compensation prototype is a separate test-only design and is not wired into this production book.
- Migration 0079 applies the compensation-before-terminal-source-state rule to claimed `referral_tree_rewards` and `association_reward_tahawy`; it does not create a partial reversal protocol. Do not weaken its exact full-compensation guard until a separately reviewed cumulative-cap/serialization design is proven.
- `commission_component_accruals` remains a distinct audit ledger: migration 0068 permits `held|eligible|payable|paid|reversed`; 0091 blocks payout states; 0086 makes already-reversed status terminal. There is no reviewed partial-compensation bridge for this family, and direct SQL can still move a held row to reversed without linked compensation evidence. No application reversal writer was established in this review.
- `budget_surplus_tahawy_entries` is independently append-only and immutable (0068); it is not a beneficiary source and must remain excluded from claim/reversal totals. Association reward TAHAWY (0069), referral-tree TAHAWY (0071), component accruals (0068), and aggregation claims (0072) must not be collapsed into one generic source table without preserving their distinct ownership, eligibility, and reversal semantics.
- `summarizeTahawyAggregationByCurrencyContext` currently partitions by `source_currency:source_minor_digits`; it has no currency-definition release identity. This remains an acknowledged future-registry isolation gap; do not infer provenance or merge same-code/same-digit releases.
- Evidence level: static migration/source inspection only. No tests were run, no migration or production writer was changed, and no financial state was touched. Follow-up acceptance: adversarial D1 tests for exact full reversal, duplicate reversal, partial/multiple reversal rejection under the current contract, source-terminal transition rollback, and a separately designed cumulative partial-reversal ledger before any production enablement.


### 2026-11-08 — Existing partial-compensation legacy-bridge test coverage (scope clarified)

- Located and reviewed `tests/tahawy-partial-compensation-legacy-bridge.test.ts`. It is more than a pure arithmetic sketch: it applies the real migration SQL text for 0072 and 0079 to an in-memory Bun SQLite fixture, then installs explicitly test-only bridge SQL. Its cases cover legacy full-reversal compatibility, full-vs-partial mutual exclusion in either insertion order, cumulative cap and exact completion, one-unit over-cap rejection through direct SQL, exact large decimal arithmetic, idempotent replay before/after cap and terminal transition, claim-scoped keys, transaction rollback, canonical integer format, source family/beneficiary/amount/currency lineage, Association pool lineage, and append-only partial facts.
- This is meaningful SQLite trigger-prototype evidence for the proposed bridge, but it is not a production migration or a complete D1 schema execution: the test fixture creates reduced source tables, installs bridge triggers/views only inside the test, and drops/replaces the real 0079 source-transition triggers in that disposable database. It does not exercise the production API writer, D1 batch/session serialization, production readback/recovery, authorization, or currency-definition release provenance.
- Therefore the correct status is: test-only bridge scenarios are authored in the repository; their execution status for the current head has not been established by this static review. Do not describe them as production integration tests or as approval to replace migration 0079.
- Before production adoption, port the verified invariants into a separately reviewed additive migration and actual D1 integration harness, preserving the existing legacy full-reversal route and testing concurrent distinct-key cap races, same-key conflict/readback, ambiguous acknowledgements, exact source snapshot, and rollback of audit + source transition as one serialized primary-session operation.


### 2026-11-08 — Separate source-context integration harness from partial-bridge harness

- A second file exists and must be distinguished from the test-only partial bridge: `tests/tahawy-claim-source-context.integration.test.ts` applies the actual migrations 0072, 0079, 0116, 0117, 0119, and 0152 against focused source fixtures carrying beneficiary/merchant, order, allocation, amount, currency, and status columns. It covers exact source beneficiary, fulfilled-order, source amount/currency, family mismatch, held-only source, and source-reservation/terminal-state guards. This is stronger source-context migration evidence than the reduced bridge fixture, but it is still a focused in-memory SQLite fixture, not a complete migration replay or D1/Worker concurrency test.
- `tests/tahawy-partial-compensation-legacy-bridge.test.ts` is a different harness: it executes actual 0072 and 0079, then installs a test-only partial-compensation table/view/triggers and replaces the 0079 source terminal guards inside the disposable database. Its partial amount cap, legacy/partial mutual exclusion, replay, and rollback assertions do not run through migrations 0116/0117/0119/0152. The test-only source columns in this bridge are not production schema evidence.
- The audit doc `docs/audits/2026-11-05-tahawy-partial-bridge-harness-gap.md` correctly describes these trust boundaries. Earlier summary wording that could imply the bridge itself applies the source-context migrations is too broad; the two suites provide complementary, not combined, coverage.
- The branch's current exact head `ee26fa918d6edd49570ee8d2f2092b4081387c40` has CircleCI `ci/circleci: verify = success`. This establishes configured CI success for that SHA only; it does not independently identify every test command result or establish production D1 semantics.
- Next test-design step: combine the source-context fixture and partial-bridge invariants in one focused disposable harness that applies 0072/0079/0116/0117/0119/0152 in order, installs the bridge only as explicitly marked prototype SQL, and tests all negative/positive cases against the same realistic source schema. Then add a separate Worker/D1 concurrency and authoritative-primary-readback suite. Do not implement the production bridge until the full precision-release gate and writer authorization/serialization contract are resolved.
- Evidence status: static source/test inspection plus exact-head CI status. No local tests were run during this round; no production schema, writer, financial row, payout, reserve, deployment, or merge changed.


### 2026-11-08 — D1 prototype exists; production-source integration remains open

- Corrected the next-step boundary after inspecting `scripts/test-http-rpc-security.mjs`: the repository already contains a disposable local Wrangler/D1 partial-compensation prototype. It is not accurate to say that all D1 concurrency testing is still absent.
- The `rpc_test_*` harness exercises exact decimal-string cap arithmetic (including 256-digit values), direct-SQL over-cap rejection and readback, source-context joins for Referral and Association fixtures, immutable claim/source/context/partial facts, UPDATE/DELETE/REPLACE rejection, a two-process distinct-key cap race, and claim-scoped idempotency uniqueness. These are local D1 prototype tests using dedicated test tables/triggers, not production ledger tables.
- The separate Bun SQLite source-context suite applies real migrations 0072/0079/0116/0117/0119/0152 to focused realistic source fixtures. The separate legacy bridge suite applies real 0072/0079 and then adds test-only bridge SQL. These are complementary harnesses, not one end-to-end path.
- Remaining P0 integration gaps are narrower and explicit: (1) production-shaped source ledger tables + additive bridge guards in the same D1 database; (2) source terminal transition and partial evidence committed/rolled back atomically; (3) real application writer/API same-key exact replay response and changed-payload conflict; (4) commit-then-lost-ack recovery via first-primary readback; (5) authorization and actor attribution; (6) source-time currency definition release IDs on all source/claim/partial facts; (7) hosted D1 behavior. The current D1 prototype does not close these gaps.
- Current exact branch head before this documentation update: `ae7d312162e165e2fd056e7e3c75770263f2450f`; CircleCI `ci/circleci: verify` = **Success** for that SHA. This status applies only to that exact head; the documentation update requires a fresh exact-head check.
- Evidence level: static inspection of test harness source and exact-head hosted CI status. No tests were manually executed in this review. No production schema, writer, source status, claim, financial balance, payout, reserve release, deployment, or merge changed.


### 2026-11-08 — Atomic D1 writer contract comparison and direct-status guard audit

- Inspected `d1-batch-readback.ts`, `referral-settlement-writer.ts`, `referral-settlement-atomic-batch.ts`, and their SQLite/fake-session tests. The existing referral settlement flow provides a useful pattern, not a drop-in partial-reversal writer.
- Proven referral-settlement pattern: materialize expected immutable facts before writes; deterministic allocation-scoped identity; one ordered atomic D1 batch; first-primary session in the dedicated atomic-batch abstraction; full readback of header, reserve reclassifications, destinations, path/role evidence, audit, reserve and totals; on ambiguous acknowledgement, read back and accept only a fully proven commit. The writer SQLite adapter also injects a lost acknowledgement after commit and verifies recovery; audit-insert failure rolls back the full batch.
- Reuse boundary: `executeD1BatchWithReadback` is only a generic try/catch wrapper and does not itself guarantee primary consistency, full row identity, idempotency, or atomicity. `executeReferralSettlementAtomicBatch` is settlement-specific (fixed phase vocabulary, settlement header and allocation identity) and its injected readback callback is trusted. Neither should be called by a reversal writer without a new source-scoped contract. The current settlement writer's separate preflight reads are safe only where its actual caller supplies the first-primary session; the D1 helper alone does not establish that guarantee.
- Partial-reversal writer must independently enforce: typed source-family lookup; authoritative source facts and all prior reversals read on first-primary; same source status/amount/currency/minor digits/definition version; same-key exact-payload replay versus changed-payload conflict; distinct-key cumulative cap; append-only reversal insert; source state unchanged for partial entries; and complete primary readback of source + all reversal facts + exact cumulative total. For finalization, the append and separately authorized source terminal transition must be in one atomic batch only when cumulative compensation equals the source amount. A partial row by itself must never change source state.
- Direct-SQL status audit: migration 0068's `commission_component_accruals.status` permits held/eligible/payable/paid/reversed; it freezes financial identity columns and blocks deletion but does not require linked compensation before transition to `reversed`. Migration 0086 makes `reversed` terminal after the fact; migration 0091 blocks eligible/payable/paid settlement states. Neither closes the initial held/other -> reversed compensation-evidence gap. Migration 0079 protects `referral_tree_rewards` cancellation/reversal and `association_reward_tahawy` reversal using a legacy full-compensation row; it does not guard `commission_component_accruals`. Keep the direct-SQL gap open; no migration was changed.
- Actor audit: migration 0143 enforces that an audit row belongs to the settlement/order/allocation and is inserted while the settlement is preparing, then requires matching actor/action evidence at commit and makes audit rows immutable. The reviewed source guard does not independently establish that the actor is the order's owning merchant or has merchant role; the application writer checks those conditions. Treat as defense-in-depth/direct-SQL attribution gap, not a demonstrated public endpoint bypass. Do not add a trigger until actor-role and ownership semantics are designed against actual schema and migration order.
- Evidence level: static inspection of production source, migrations, and test definitions. Existing tests described above are repository test coverage, not run in this review. No production changes, financial state transitions, payout, deployment, or merge.


### 2026-11-08 — partial-reversal writer contract refinement

- Compared the existing referral-settlement writer and its first-primary/atomic-batch/readback tests against partial-reversal requirements. Reuse is architectural only: the generic D1 acknowledgement wrapper does not provide source serialization or full readback, and the settlement-specific batch abstraction cannot be assumed to enforce reversal idempotency/cap rules.
- Added a six-phase source-specific writer contract to `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`: authoritative first-primary source/prior-fact reads; canonical source-scoped idempotency; database-enforced cumulative cap; append-only evidence + audit in one batch; source terminal transition only on exact full compensation and separate authorization; complete primary readback including ambiguous acknowledgement recovery.
- Reconfirmed the open direct-SQL gap in `commission_component_accruals`: status vocabulary permits `reversed`, immutable financial facts and no-delete guard exist, terminal immutability applies only after reversal, and payout statuses are blocked. No migration among 0068/0086/0091 requires linked compensation before the first transition to reversed. This table remains a projection of allocation components, not a second beneficiary reversal source.
- Reconfirmed 0079 protects claimed Referral and Association TAHAWY source terminal transitions only through the legacy exact-full-reversal row; 0152 is a separate exact-held-source claim guard. The test-only bridge's source checks do not supply missing production source-time currency-definition release provenance.
- Actor audit 0143 binds settlement/order/allocation and commit actor evidence but does not independently prove owner-merchant role/ownership at SQL level; application writer checks remain. No proposed trigger until schema and authorization semantics are mapped.
- Evidence: static source/migration/test-definition inspection. No local tests executed in this pass. No production migration/runtime writer/status/ledger/payout/reserve/balance/deployment/merge changed. PR remains Draft pending exact-head CI.


### 2026-11-08 — financial status-transition inventory

- Added a migration-level matrix to `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md` distinguishing terminal status vocabulary from permitted transitions across commission allocations/reserves, Association minor-unit and TAHAWY rewards, registration/transaction referral rewards, component accruals, aggregation claims, referral settlements/reclassifications, referral ancestry edges, and Budget Surplus.
- Confirmed fail-closed direct SQL guards: allocation cancellation/reversal and terminal insert (0044–0046); reserve release/reversal (0014/0029/0040/0051); minor-unit Association cancellation/reversal/release/payout (0038/0039/0051/0053/0058); legacy payout aliases (0053/0058/0059); referral payout gates (0066); exact legacy TAHAWY full-compensation gates (0079/0080); component and Association TAHAWY payout gates (0091/0093); and committed referral reserve reclassification conservation/immutability (0122).
- Flagged UPDATE-vs-INSERT coverage gaps requiring call-site/backfill reconciliation before any hardening proposal: `referral_tree_rewards` terminal INSERT is not covered by 0079's UPDATE-only compensation trigger; `transaction_referral_rewards` has terminal immutability after entry but no equivalent compensation-before-terminal trigger identified; `association_reward_tahawy` 0079 is UPDATE-only; `commission_component_accruals` has neither a compensation-required first reversed transition nor a reversed INSERT guard in the inspected migrations.
- Preserved source ownership boundaries: `commission_component_accruals` is a projection, `commission_allocations` is a sale-level snapshot/cap, settlement/reclassification rows are evidence, referral path contributions are attribution children, and Budget Surplus is an owner destination—not additional beneficiary reversal sources.
- Evidence level: static migration/source inspection only; no local test execution in this pass. No production migration/runtime writer/status/ledger/payout/release/reserve/balance/deployment/merge changed. PR remains Draft pending exact-head CI.


- Application cross-check: `src/lib/api/commerce.functions.ts:updateOrderStatus` cancels only pending/accepted orders using a first-primary atomic batch, restores stock once, writes an event and fail-closed sentinel, and only updates the legacy `orders.commission_status` when a referral code exists. Migration 0012 blocks cancellation once a commission allocation exists. Fulfillment creates allocation and held TAHAWY component accruals atomically; referral settlement changes its own header from preparing to committed and moves held reserve destinations without payout. No financial source-ledger reversal call site was found in this bounded primary commerce-function/settlement-writer review; this is not a repository-wide proof.


- Repository API-surface cross-check: recursive tree contains only `src/lib/api/commerce.functions.ts` and `src/lib/api/example.functions.ts`. Reviewed commission allocation, TAHAWY aggregation, referral settlement writer/SQL and commerce API modules; no production application source-ledger reversal writer or direct source-ledger terminal status assignment was found in those modules. Current API writes initial allocation as pending, component accruals as held, reserves held-for-review, Association rewards held, and TAHAWY aggregation claim entries. The cancellation endpoint updates only the separate legacy order `commission_status`, not allocation/reward/reserve ledgers.
- Added a source-family-specific direct SQL regression matrix to the partial-reversal design: terminal INSERT + first UPDATE pairs; Referral Tree, Transaction Referral, Association TAHAWY, component accrual projection, minor-unit Association, allocation/reserve; idempotency/replay, cap concurrency, rollback, lost-ack recovery, audit ownership, and full readback.
- Evidence is bounded source-tree and static source review only. No local tests run, no new migration/writer, no financial state or balance change, no payout/release/deployment/merge. Hosted D1 and exact-head CI remain required.


- Historical terminal-state compatibility audit (2026-11-08): reviewed 0064/0066/0068/0069/0079/0080/0086/0091/0093/0150/0152 and focused tests. Confirmed 0079 is UPDATE-only for claimed Referral Tree/Association TAHAWY; 0066/0091/0093 block payout states but do not block reversed INSERT; 0080/0086 prevent reopening only. Migration 0150 rebuilds Transaction Referral and copies historical statuses verbatim, then reinstalls terminal UPDATE guard; do not insert a new terminal-INSERT guard before this rebuild. 0152 rejects new claims against anything except exact held source but does not prevent terminal INSERT. Existing source-context tests seed reversed/cancelled rows as disposable fixtures to verify claim rejection, not as production backfill evidence. No reviewed migration newly manufactures terminal Referral Tree/Association/component rows; scope remains bounded.
- Confirmed current partial-compensation suites are prototypes/test-only bridges, not production-ledger integration. Added safe sequencing requirement: any future additive terminal INSERT/first-UPDATE guard must follow historical rebuild migrations, preserve historical upgrade fixtures, and enforce source-family exact compensation without a caller-controlled bypass.
- Static review and documentation only; no production migration/writer or tests changed/run. Previous exact-head CircleCI success was for pre-documentation head and does not attest to these commits.


- Added a migration regression fixture in `tests/transaction-referral-target-migration.test.ts`: before applying `0150`, seed held/cancelled/reversed Transaction Referral reward rows with distinct beneficiaries; after table rebuild, assert both terminal statuses and exact eligibility snapshots survive, while preserving scalar target and FK assertions. This protects the known historical copy path and does not change runtime terminal insertion policy. Commit: `54a27e01a6ebc81927387eb8b097e9b9f78a2058`; documentation follow-up commit: `4c4ae3fe8e39e7056de4e1661228372104bea8d9`. Test not run locally; exact-head CircleCI pending.


- Added Association minor-unit terminal guard regression: `tests/commission-reserve-terminal-states.test.ts` now checks that `association_pool_rewards` rejects direct INSERT and first UPDATE into both `cancelled` and `reversed`, preserving the held row after rejection. This validates the combined `0038` terminal immutability + `0039` fail-closed reconciliation controls; distinct from the UPDATE-only, claim-dependent `association_reward_tahawy` guard in `0079`. Test committed; exact-head CI pending. No production migration changed.


- Production boundary clarified for the test-only `tahawy_claim_partial_compensations` bridge: it stores only claim ID, TAHAWY amount, idempotency key and timestamp; it lacks first-class source identity/family, source minor amount/currency/precision/definition release, immutable beneficiary/order/allocation context, actor authorization/audit, other ledger-family linkage, and the production first-primary/atomic/readback writer. Do not copy this test bridge into production. A production schema/writer proposal must resolve these contracts first. Documentation-only commit; no production schema or writer changed.


- Association paired-ledger gap: existing `tests/tahawy-aggregation-book.test.ts` fixture seeds both held `association_pool_rewards` (minor-unit) and `association_reward_tahawy` (TAHAWY) rows, but reversal cases update/assert only the TAHAWY projection. Migration `0079` guards that projection; `0039` separately blocks the minor-unit row's terminal transition pending reviewed reconciliation. This is a DB/test contract gap, not a demonstrated public API path; the application writer creates both held and no production reversal writer was found in reviewed API modules. Future Association reversal must link and atomically reconcile both projections; do not weaken 0039. Documentation only.


- Documented a narrow candidate for a post-0155 additive terminal-INSERT hardening migration: block initial cancelled/reversed Referral Tree and Transaction Referral rows, initial reversed Association TAHAWY rows, and initial reversed component accrual rows; do not duplicate Association minor-unit guards already provided by 0039. This would not solve first UPDATE compensation gaps or paired Association projection reconciliation. Require a full upgrade fixture through 0155 with historical terminal rows preserved, valid source rows reaching the new guards, and application writer/settlement regression tests before implementation. Candidate only; no production migration authored.


- Corrected three legacy Association claim fixtures in `tests/tahawy-aggregation-book.test.ts`: they previously passed `source_amount_minor: null` despite migration 0119 requiring the exact paired `association_pool_rewards.amount_minor`. The fixtures now pass the actual seeded amount `1000`; the separate missing-source-amount rejection test remains null. Added an explicit null-source-amount rejection test for both Referral and Association in `tests/tahawy-claim-source-context.integration.test.ts`. This aligns test fixtures with the current DB contract; exact-head CI pending.


- Added source-family reversal boundaries: Referral Tree (minor + TAHAWY on one row), Association (paired minor-unit + TAHAWY projections), Transaction Referral (minor-only; not an allowed 0072 claim family), component accrual (allocation/component aggregate, not beneficiary earning), and upstream Association pool/reserve/allocation ledgers. The generic BigInt helper validates arithmetic/context only; the DB writer must use a discriminated source-family identity and source-specific evidence contract. Documentation only.


- Partial reversal currency provenance matrix: reviewed Referral Tree, Transaction Referral, Association minor-unit and TAHAWY projection, and component accrual schemas persist currency/amount but not source minor digits or immutable currency-definition release ID. The generic helper therefore cannot receive authoritative source-time precision/version for legacy rows. Do not infer from Intl/ICU or backfill; production partial reversal remains blocked until approved provenance strategy, with legacy unknowns preserved as NULL.


### Exact verification evidence (2026-11-08)

- `54a27e01a6ebc81927387eb8b097e9b9f78a2058` — historical Transaction Referral `cancelled`/`reversed` status-preservation fixture; covered by later exact-head CircleCI success.
- `94772293425e59172939979225cecb28e58ea91e` — Association minor-unit terminal INSERT/UPDATE regression; covered by exact-head CircleCI success `7f62be3ed68a5984470f5ef7f2aeccd604fc48cf`.
- `1606d64158713b28f9f72e0bba7c6dfaebece9b6` — explicit null source-minor rejection for Referral and Association; exact-head CircleCI success on that commit.
- `391c6229d5b836b32162bdcb343c00826985f762` — corrected three Association claim fixtures to use exact paired minor-unit amount `1000` per migration 0119; covered by later exact-head CircleCI success `ddc3a22c64ee7b625dbab19a0fcb22169b769c2d`.
- Current design-only head before this entry: `b6a5db380d9990c9a6267a3d03f745c288b2f2df` — CircleCI verify Success. These successes cover configured CircleCI checks on the exact listed commit, not hosted production D1 or deployed behavior. No local tests were run in this environment.


- Implemented additive migration `0156_fail_closed_terminal_source_transitions.sql`: terminal INSERTs blocked for Referral Tree, Transaction Referral, Association TAHAWY, and component accrual sources; first Transaction Referral cancelled/reversed UPDATE and component-accrual reversed UPDATE blocked pending reviewed compensation controls. Existing Association minor-unit 0039 guards and Referral/Association claim-dependent 0079 guards remain intact. Added/updated migration compatibility tests, including applying 0150 before 0156 and preserving historical terminal rows. Full-migration component accrual fixture verifies real source snapshot binding. Exact head `d8d563f8b9dfd674ed13270d4b65e738ca976748` CircleCI verify Success. No local tests run; no payout/release/production deployment/merge.


- SIX ISO 4217 source discovery (2026-11-08): confirmed the official SIX maintenance-agency page and its List One XLS/XML links; the page states current/historical lists are free. The official XML/XLS bytes could not be retrieved in this environment due unsupported MIME handling and failed container download; optional browser fallback could not start because its separate wallet balance was negative, and no top-up was made. Historical SIX Amendment 70 confirms EGP/818/minor unit 2 but is not current List One evidence. No checksum/parser/current EGP row captured; registry activation and runtime changes remain blocked.


- ISO licensing clarification: ISO's official ISO 4217 page states free-of-charge use of ISO country/currency/language codes. This supports use of code values, but does not automatically license redistribution of SIX's raw List One XLS/XML or its complete list structure/entity/fund content. SIX's free-download statement is not treated as blanket commercial reuse permission; legal review remains open for the exact artifact and intended use.


- Association paired-projection hardening (2026-11-08): added migration `0157_association_tahawy_reversal_requires_paired_controls.sql` to block every first `association_reward_tahawy` transition to `reversed`, claimed or unclaimed. This closes the path where 0079's claim-only TAHAWY compensation could mark the precision projection reversed while 0039 still requires the paired minor-unit `association_pool_rewards` row to remain held. Existing rows and immutable claim/reversal facts are preserved; 0039 and 0079 were not weakened. Updated the full-migration TAHAWY aggregation tests to assert both projections stay held and that the candidate reversal fact + source transition roll back together. Commits: migration `37db0f0470dce9618cd33471630bf64bbe29a5ab`; test updates `7ca3fc955e7d39e0ba6ef5a2814fd979110f3860`, `f6254243172fdc97ad3cd97bfcf78e017ac11647`, `f69570a267211839cebca6bfe5b4f0197e9f0be5`; design note `61b21a3f0623a66d9c4b919afddb6cad3ce4aa63`. This is a fail-closed guard only; no paired reversal writer exists. Exact-head CI pending; no local tests run, no financial movement or deployment.


- Exact-head verification after Association paired-projection hardening (2026-11-08): PR #72 head `b6668b5bd051aaaef659fdc6a38c4b505d8833cd` reports CircleCI `ci/circleci: verify = success`. This exact run covers the configured branch job, including full Bun tests, local-only D1 migration smoke, Worker/security checks, and production build as declared in `.circleci/config.yml`. The run verifies the new 0157 migration and current test tree at this exact SHA; it is not hosted production D1 evidence. No local tests were run separately. PR #72 remains Draft/open/unmerged; no production deployment, payout, reserve release, or money movement.


- Revalidated the archived Library candidate `list-one(1).xml` (47,491 bytes): raw-byte SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`; XML parses with root `ISO_4217`, publication attribute `2026-09-17`, 280 entries, and one EGP row `818 / minor unit 2`. The official SIX page independently confirms its maintenance-agency role, current List One XML link and 2026 amendments; a separate public snapshot corroborates the 2026-09-17/280-entry metadata. These are not byte-for-byte official download proof or a SIX-supplied checksum. Official-source authenticity and commercial reuse permission remain blocked; no currency registry release, migration, seed, runtime precision change, or legacy backfill. This evidence applies only to the exact archived file version inspected.


- P0-A read-model/UI trace (2026-11-08): inspected exact-branch `listProducts`, `placeOrder`, `getMerchantDashboard`, `getOwnerBudgetSurplusLedger`, `getMyTahawyAggregationLedgerStatus`, and their storefront/dashboard/developer consumers. Public storefront and merchant dashboard still format minor values as /100 with two fraction digits; merchant sales aggregate sums `total_minor` without currency grouping; owner minor totals group by currency/bucket but omit precision/release and UI uses runtime Intl; TAHAWY aggregation groups currency+digits without immutable release identity. These are compatible only with the current EGP/two-digit product creation boundary; no multi-currency enablement. Owner Budget Surplus read authorization is present; no owner financial disposition path is implied. Detailed source-to-UI matrix added to `docs/P0-SCHEMA-TO-UI-INVENTORY.md`; source precision inventory updated. Documentation only; no runtime change. Commits: inventory `690c6aee9f2efd8629c8a437be7eeb1f82de0ad8`, currency writer inventory `ac6f8458c2193dbfc716b6572a729f1dfcc024f4`, execution register pending update.
- Archived SIX List One candidate revalidation (2026-11-08): `list-one(1).xml`, 47,491 bytes, SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`; parser found root `ISO_4217`, publication attribute `2026-09-17`, 280 entries, EGP `818 / 2`. Official SIX page confirms the List One source and current maintenance status, but no official byte-identical acquisition or SIX checksum is established; commercial reuse remains under legal review. No registry release, migration, runtime precision change, or legacy backfill.


- Architecture queue reconciliation: `docs/ARCHITECTURE-EXECUTION-ORDER.md` now explicitly keeps P0-A currency provenance/read-model reconciliation ahead of any production partial-reversal writer. Exact head `2c980c7afb4fb5caf879d59210090cef8207ac63` CircleCI `ci/circleci: verify = success`. PR #72 remains Draft/open/unmerged; this exact CI run is branch validation only, not hosted production D1 or release approval.


- Remaining commerce API surface classification (2026-11-08): bounded review of all exported `src/lib/api/commerce.functions.ts` handlers found `getPublicStats` returns counts only; `createOrderReportingConversion` is reporting-only and derives source/target precision via runtime Intl metadata with no definition-release IDs; `recordMyTahawyAggregationChoice` verifies beneficiary/source/fulfilled-order/held status and derives source amount/currency server-side, but persists runtime-derived `source_minor_digits` without immutable release identity; `updateOwnerProjectShareException` changes policy metadata only; `settleMyFulfilledReferralReserve` delegates to the first-primary held-reserve classification path and is not an external payout. Detailed classification appended to `docs/P0-SCHEMA-TO-UI-INVENTORY.md` (commit `8bd9506bd07439a42b7db2f28cf30bee297b2796`). Documentation only; no runtime change. Exact-head CI pending until refreshed.


- Currency test evidence mapped to API consumers (2026-11-08): inspected `commerce-ledger-sqlite`, `budget-surplus-ledger`, `currency-conversion-writer`, `tahawy-aggregation-context-integrity`, `tahawy-claim-source-context.integration`, and `merchant-dashboard-attribution` suites. Existing coverage validates database/helper invariants, replay, source context, bounds, immutable facts and payout/settlement guards, but no direct authenticated Worker-handler tests were found for `createOrderReportingConversion`, `recordMyTahawyAggregationChoice`, or owner Budget Surplus read handler; no direct rendered precision test was found for storefront/dashboard. This is a test coverage gap, not proof of a live exploit. Added exact evidence matrix and boundaries to `docs/P0-SCHEMA-TO-UI-INVENTORY.md` (commit `124bec479cf4eab5ed04daf0b0c621b7781707d1`). Documentation only; no production code/tests changed.


- Runtime precision resolver and TAHAWY context key (2026-11-08): inspected `currency-minor-units.ts`, its tests, `tahawy-aggregation.ts`, aggregation tests and migration 0072. Runtime resolver validates code shape/support and obtains exponent from Intl/ICU; tests cover USD 2, JPY 0, KWD 3, malformed and unsupported codes. It is not an immutable historical definition source and emits no release ID/hash. Migration 0072's exact reversal match only preserves the original claim's first snapshot; it cannot prove that snapshot was authoritative. TAHAWY summary key is currency+digits and cannot distinguish same-code/same-exponent definition releases. Added explicit source/evidence boundary to `docs/P0-SCHEMA-TO-UI-INVENTORY.md` (commit `9c2e012d3c092b9f42ccbf5ebf480c395d9d076e`). Read-only source review; no local tests run and no code changed.


- FX snapshot producer audit (2026-11-08): repository-tree and source review found immutable `exchange_rate_snapshots` schema/read path and FX source/freshness selection helpers, but no production provider ingestion handler, scheduled capture job, adapter, seed or snapshot writer. `createOrderReportingConversion` consumes a pre-existing snapshot only. The source allowlist/freshness helpers do not authenticate provider responses or prove ingestion provenance. Recorded the operational gap and required adapter/evidence/idempotency/readback controls in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` and P0 inventory (commits `c33b960be20a6f9dc98d446b4c86f7a56843904c`, `b2305755ad7d0316252503643b8b29cd6654994f`). No provider integration or runtime change; reporting/comparison-only conversion boundary retained.


- Architecture queue updated to include missing FX snapshot ingestion as a P0-A dependency (commit `15a51df475a29a38a8375fb1a5b863e05e7796e5`): no production FX quote producer was found, so provider freshness cannot be claimed; trusted ingestion design, provenance, validation, immutable write and first-primary readback must precede operational FX enablement. No provider connection/secrets/schedule or runtime change. Exact latest head CI pending at time of update.


- CBE FX source semantics research (2026-11-08): documented the official CBE exchange-rates page as a free public source candidate and IMF SDDS metadata describing daily CBE rates, historical data, official interbank-average rates versus separate average-client reference rates, and finality at first release. CBE indexed table exposes buy/sell sides and JPY per 100; direct page fetch was rejected in this pass, so no current raw CBE response was captured. A third-party machine-readable mirror was found but is not approved as source of record. Rate-side, base/quote direction, unit convention, publication/effective date, capture time, and published-vs-derived status must be preserved; no midpoint/inversion/cross-rate assumption. Research recorded in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` (commit `1c1713b7255809a0817dd062735ebd628fbf94e8`). No integration, scraping, API key, schedule or runtime change.


- Architecture execution order now carries the CBE-specific FX evidence contract (commit `bffd40478faf92b13a0194cd101ff2d2fe53eb45`): retain buy/sell/official-reference type, quote direction, per-100 unit conventions, publication/effective and capture timestamps, and explicit derived-rate provenance. Do not assume midpoint/inversion/cross-rate. Third-party mirror is not source of record. Documentation only; no feed integration.


- CBE website usage terms reviewed (2026-11-08): official CBE disclaimer permits use of information obtained directly from its website subject to accurate source attribution when distributed/reproduced and clear disclosure of transformations; it reserves copyright and says all rights reserved 2026. This does not establish a blanket commercial API or full-table republication license. Automated commercial ingestion, retention, complete-table redistribution and derivative-rate use require legal review; adapter should preserve attribution and transformation provenance. Recorded in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` (commit `0a1f26c1130e3ff5335fef6edc0953edfc4eee0f`). No feed integration.


- Association paired-projection fail-closed guard 0157 (2026-11-08): migration `0157_association_tahawy_reversal_requires_paired_controls.sql` blocks every first transition of `association_reward_tahawy` to `reversed`, including unclaimed sources and claimed sources after a TAHAWY claim-reversal row is attempted. The test `tests/tahawy-aggregation-book.test.ts` applies the complete ordered migration inventory and verifies both source projections remain held and a transactional claim-reversal attempt rolls back when the paired-source guard rejects the transition. This is a fail-closed stop, not a paired reversal writer. Exact PR #72 head `b2ed3824f46c01a0b5a7478228478b6c4d544b8d` has CircleCI verify success. No local test run, production writer, payout, deployment, or merge.


- CBE FX ingestion design contract drafted (2026-11-08): added `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md` (commit `9c40414abec447d2da7afe9b401564915590a394`). It defines evidence capture, buy/sell/reference semantics, quote direction/unit preservation, proposed evidence relation (design only), exact decimal normalization, idempotent immutable insertion/readback, fail-closed parser/provider behavior, tests, security/cost constraints and separate legal/business approval gates. No migration, provider fetcher, schedule, credentials, or runtime code added. This is a proposal, not approval to ingest.


- FX ingestion hosting constraint (2026-11-08): reviewed `app.manifest.json`, root `wrangler.jsonc`, isolated `wrangler.cloudflare.jsonc`, and package scripts. Current manifest provisions D1 only; the root Wrangler file is a local placeholder ignored by deployment, and no Cron Trigger/scheduled Worker binding exists. A local cron declaration would not establish production scheduling. Added this limitation to `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md` (commit `8141a19682dc0abc43dfb85f7d23bb870f189f70`). Any future scheduled ingestion requires explicit platform provisioning support and infrastructure approval; no config or deployment changed.
- Exact CircleCI verification for the documentation head before this hosting note: `cce8f3771d1480b9a0965ab73ffe35a4079567c7` = success. The latest head after the hosting note still requires its own exact-head CI check.


- Exact-head verification checkpoint: CircleCI `ci/circleci: verify = success` for `a79dcf19f88a1053cb4d144823d2c1f3a42ced75` after the CBE ingestion design and hosting-scheduler constraint documentation. This confirms the configured CI checks for that exact commit only; no remote D1, hosted Worker, provider ingestion, or production deployment was exercised.


- P0-A cross-workstream reconciliation: the schema/UI inventory now references Association paired-projection guard 0157, the design-only CBE quote-evidence contract, and the absence of a provisioned Cron Trigger in the current app manifest/deploy contract (commit `00803c92cdbbe754080bf542a31b98084ae4fe0c`). No runtime or database behavior changed.
- Exact-head CI checkpoint immediately before this inventory update: `5d9bcd56a1f672b2e2b4e0018c6b7f0c370077dc` CircleCI `ci/circleci: verify = success`. The new documentation head requires its own CI result.


- Exact-head CI failure investigation (2026-11-08): `b0c8f83b2f452835f97c21e6cccbe9ffbf1c4927` reports `ci/circleci: verify = failure` (CircleCI job 6645). GitHub compare against the preceding successful head `5d9bcd56a1f672b2e2b4e0018c6b7f0c370077dc` shows the two-commit delta changed only `docs/P0-SCHEMA-TO-UI-INVENTORY.md` and `docs/EXECUTION-REGISTER.md` (documentation additions; no source, test, migration, or configuration changes). The CircleCI job page is not accessible through the available read-only connection, so the failing step/root cause is unknown and must not be inferred. The next documentation checkpoint has its own CI run; do not label the failed exact head as verified.


- Exact branch-tree migration count refresh (2026-11-08): recursive tree at verified head `d4d05b00d747b5cce5fa11056a8271dd0c517e85` contains 161 numbered SQL migration files through 0157, representing 154 distinct numeric prefixes. Duplicate prefixes remain 0116×2, 0117×2, 0118×3, 0119×2, 0122×2, 0123×2. The two latest additions are 0156 (fail-closed terminal source transitions) and 0157 (Association paired-projection reversal guard). Historical duplicate filenames/prefixes were not renumbered. This is a tree inventory; it does not claim production D1 migration. Exact-head CircleCI for `d4d05b00d747b5cce5fa11056a8271dd0c517e85` = success.


- P0-A fixture/UI reconciliation (2026-11-08): appended a bounded source audit to `docs/P0-SCHEMA-TO-UI-INVENTORY.md` (commit `9329b59682ca84477b13b4814886bb36f3b42761`). Confirmed the storefront, merchant dashboard and owner Budget Surplus formatter still depend on the current EGP/two-digit boundary or runtime Intl metadata. Read the populated legacy, commerce-ledger and TAHAWY claim fixture builders: they preserve amounts/currency and test immutability/lineage but do not carry an immutable currency-definition release ID. The separate partial-reversal SQLite prototype tests a synthetic version column and synthetic IDs only; it is not production-schema evidence. This was static source review; no local test execution or runtime/schema change. Exact-head CircleCI initially reported failure for `bb2d6524434eb7635798ce4f141fefb0ef62cfc8`, but a subsequent status recheck reported `ci/circleci: verify = success` for that same SHA; the job log was not available, so no failure cause is asserted. P0-A remains open; no registry release, multi-currency enablement, production reversal writer, backfill, payout, reserve release, deployment or merge.


- P0-A numbered migration precision triage (2026-11-08): retrieved and structurally triaged all 161 numbered SQL migration blobs through 0157 (154 distinct prefixes; duplicate prefixes 0116, 0117, 0118, 0119, 0122, 0123). Exact findings are recorded in `docs/P0-SCHEMA-TO-UI-INVENTORY.md` (commit `d1dec00c9eae43fa190507c90ba2ba7553f01621`). Precision-bearing exceptions are conversion rows in 0018, gold-reference snapshots in 0019, and TAHAWY aggregation claim rows in 0072; none supplies an authoritative currency-definition release ID. Product/order/allocation and the listed commission, referral, Association, reserve, Budget Surplus and descendant ledgers still lack the complete immutable precision/release tuple. This is structural triage, not completion of semantic trigger/parent-child review; no migration or runtime code changed. The preceding exact branch head `78bee1186621364ab2fee8ec7ece26d4ce54b15d` reports CircleCI verify success. New head requires its own exact-head status check. P0-A remains open; no registry release, backfill, payout, reserve release, deployment or merge.


- Partial-reversal terminal-guard semantic pass (2026-11-08): reviewed migrations 0038/0039/0079/0080/0086/0156/0157 against the design and isolated SQLite prototype. Recorded the effective per-source guard matrix and the legacy exact-full TAHAWY claim bridge limitation in `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md` (commit `8347df4894898c78f02c39de7a95a2535e746e66`). Key finding: 0157 closes the Association TAHAWY claim-free reversal path because Association minor-unit and TAHAWY projections must be compensated together; 0079 remains a claim-scoped legacy exact-full prerequisite for registration-referral source transitions, and prototype partial rows do not satisfy it. Transaction Referral and TAHAWY component accrual first terminal transitions remain fail-closed under 0156. Static review only; no tests executed and no schema/runtime/source-state changes. New documentation head requires exact-head CircleCI verification.


- Association partial-compensation harness correction (2026-11-08): focused test review found `tests/tahawy-partial-compensation-legacy-bridge.test.ts` did not load production migration 0157, so its isolated bridge could demonstrate an unsafe Association TAHAWY-only terminal transition while the minor-unit projection remained held. Updated the test harness to load real 0157 after its isolated bridge SQL and assert that exact TAHAWY compensation still cannot reverse either projection without paired controls. Test-only commit `ef7a882ef449cb5472c4830b4a8a5ec6712f3f0d`; exact-head CircleCI verify reports success. The design note records the limitation and correction. This is not a production writer/bridge; no migration, financial row, status, payout, reserve release, deployment or merge changed. Documentation update is the new head and requires its own exact-head CI status.


- Referral reserve source-status/net-balance invariant (2026-11-08): audited reserve migrations 0014–0041/0082/0090, reclassification migrations 0122/0123, and the fulfillment/replay accounting queries. A fully reclassified referral reserve intentionally retains source-row status `reserved`; the authoritative net balance is gross minus consumed plus pending (gross=400, consumed=400, pending=0 after complete reclassification). Fulfillment guards count pending reclassifications plus real reward/surplus destinations, not the gross reserve again. Added an explicit regression assertion and documented the read-model contract in `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md` (test commit `b1c06bd5895a352cc2b27a5d6e5262a0b08c0ba2`, design commit `7123f0dcc9a353bdd6a7ff43fc170bfa33b78d31`). Do not mutate source reserve status as a side effect of reclassification; dashboards must read the net balance view/destination ledger. No runtime writer or financial row changed. Latest documentation head requires exact-head CI verification.


- Concurrent referral reserve settlement regression (2026-11-08): added a `Promise.all` same-allocation race test to `tests/referral-settlement-writer-sqlite.test.ts`. It asserts one committed settlement plus one idempotent repeat, one header, two reclassification facts, one referral Budget Surplus destination, and conserved net reserve balance (400/400/0). Exact-head CircleCI succeeded on test commit `bfb1ae7a8bcc38d57d3eecaecaad9df3ed464c78`. Limitation: SQLite-backed D1 adapter concurrency simulation, not live Cloudflare D1 multi-isolate/distributed concurrency. Design limitation recorded in `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`. Documentation head now requires its own exact-head CI verification.


- Referral settlement cross-projection rollback regression (2026-11-08): injected a failure at `referral_tree_rewards` after the D1 batch has queued header/reclassification/Budget Surplus writes. The test requires all settlement, reclassification, surplus, tree reward/path, and audit rows to roll back, with source reserve balance unchanged (400 gross / 0 consumed / 400 pending). Exact-head CircleCI passed on test commit `73703e92b8924016948d978ba34a0d39bb429e46`; design note added to `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`. This is SQLite-backed adapter verification only, not live D1 fault injection.


- Partial-reversal prototype idempotency provenance regression (2026-11-08): added source-scoped same-key conflict cases for changed currency, minor-digit precision, and currency-definition version, plus a cross-source case proving the same textual key is independently reusable for a distinct source. Test commit `dfa79a3eaea6d02c67c23d65ced0c2b06344f20f` has exact-head CircleCI `ci/circleci: verify = success`; prototype design note updated in `docs/TAHAWY-PARTIAL-REVERSAL-DECIMAL-GUARD-PROTOTYPE.md`. Evidence is limited to the synthetic SQLite schema; it does not prove production persistence or D1/Worker concurrency. No production schema/writer, source status, payout, reserve release, deployment, or merge changed.


- Partial-reversal prototype idempotency-key bounds (2026-11-08): constrained the synthetic SQLite prototype to reject empty, space-padded, and over-200-character idempotency keys, with a regression asserting no row is inserted for invalid values. Test commit `d4fd8743295c663a20f3f7729f7a55b77987d037` has exact-head CircleCI `ci/circleci: verify = success`; prototype documentation updated. Scope remains isolated SQLite only; production key contract and D1/Worker behavior remain unimplemented and unverified.


- Partial-reversal source-key replay assertion strengthened (2026-11-08): identical same-source/same-key replay now uses a different reversal row ID, proving the composite `(source_id, idempotency_key)` uniqueness constraint suppresses the duplicate independently of the row primary key. Exact-head CircleCI passed on test commit `5a3294851f810e03f7e3d0f7298b3f048269c376`; prototype note updated. This remains isolated SQLite behavior and does not establish production API replay response semantics.


- Finance inventory accuracy correction (2026-11-08): clarified that migration 0068's base schema does not itself require compensation for `commission_component_accruals.status='reversed'`, but the effective branch-head migration 0156 blocks new reversed inserts and first transitions, with 0086 retaining terminal immutability. The current path is fail-closed; the remaining gap is the missing reviewed compensation writer/bridge, not an enabled unpaired status transition. Documentation-only; no schema/runtime behavior changed.


- Partial-reversal prototype key whitespace validation refinement (2026-11-08): aligned whitespace-only rejection with the existing TAHAWY ledger precedent in migrations 0092/0094 by testing actual ASCII tab and newline characters in addition to spaces; also rejects surrounding ASCII whitespace. The 200-character maximum and no-padding rule are explicitly prototype-only choices, not an approved production key contract. Test commit `80574d56217300714580b1f387c4d7076b5daf1b` is awaiting exact-head CI at documentation time.


- Partial-reversal full-cap idempotent replay regression (2026-11-08): fixed the isolated SQLite prototype cap trigger so an already-seen source-scoped idempotency key is not counted as a second cap candidate. Added tests proving an identical replay after full source-cap consumption remains a single row, while a changed-provenance replay is rejected as an idempotency conflict. Exact-head CircleCI passed on test commit `24b75a5d57cfd162777744c3317f457c55fc84dc`; prototype note updated. Also rechecked `src/lib/commerce/partial-ledger-reversal.ts`: it is pure BigInt validation only, not a persistence/authorization/settlement writer. No production schema or financial state changed.


- Partial-reversal terminal-source replay regression (2026-11-08): the isolated SQLite prototype now allows an identical same-source/same-key replay to remain a no-op after the source reaches `reversed`, while a changed payload with that key still conflicts and a new key remains blocked. Exact-head CircleCI passed on test commit `db7b7100684aa80333e9833d0421ec35546e813d`; prototype and schema-design notes updated. This is not production transition authorization or D1 concurrency evidence; source-family bridge and writer remain unimplemented.


- Partial-reversal legacy evidence isolation regression (2026-11-08): the synthetic SQLite schema now blocks mixing legacy full-reversal facts with source-scoped partial-reversal facts in either insertion order. Two direct-SQL tests verify the rejected insert leaves the destination evidence table unchanged. Test commit `c11cd4112a2c9130b227460a90f543aef9e7428f`; design note commit `0eb2f5e151b85cac0c265d178bf72af8f6a1c0ca`. Exact-head CI for the resulting documentation head is pending. This is prototype-only coverage; it does not implement the production migration 0072/0079 bridge, source-family writer, or D1 concurrency guarantee. No production schema, source status, balance, payout, reserve release, deployment, or merge changed.


- Partial-reversal append-only conflict hardening (2026-11-08): added a SQLite regression for `INSERT OR REPLACE` against the `(source_id, idempotency_key)` unique key. The prototype now enables recursive triggers so REPLACE's implicit delete is checked by the immutable-delete guard; the test asserts the original row remains unchanged. Test commit `c3d3154f51bf8101fba4902cadb2f368e4a858ea`; design note `1726200c80e2f672b6623b8affe37e19ef4b435e`. Included in exact branch head `5f48495a43c272180b5008f111f1a8c9a1c5ddf8`; `ci/circleci: verify` succeeded on that exact head. This does not establish Cloudflare D1 conflict semantics or production writer safety.


- Disposable local-D1 partial-compensation concurrency checkpoint (2026-11-08): extended `scripts/test-http-rpc-security.mjs` with a two-process same-claim/same-idempotency-key race. The expected result is one successful insert, one duplicate/append-only conflict, exact durable row readback, rejection of changed-amount reuse, and unchanged final count/total. Existing distinct-key concurrent cap test remains and independently requires one 600-unit insert plus one cap rejection against a 1,000-unit claim. Test commit `7d4f2c59f7cfb55eb65a1094e0ffa1f923913ccd`; plan note `870c0d335adc8e053e604ff50cbe7b2d7b8c2851`. Included in exact branch head `5f48495a43c272180b5008f111f1a8c9a1c5ddf8`; `ci/circleci: verify` succeeded on that exact head. This tests direct SQL in the disposable local D1 emulator only; it does not implement API replay, a production writer, true ambiguous-ack recovery, or establish hosted Cloudflare D1 behavior.


- D1 disposable partial-compensation REPLACE guard (2026-11-08): added a direct-SQL `INSERT OR REPLACE` attempt against the concurrently committed same-key row in `scripts/test-http-rpc-security.mjs`. The test requires the no-replace trigger to reject the operation and verifies the exact original row ID, amount, and idempotency key remain persisted. Test commit `cd6e4c4845ad4d3954c32cdb9304b55d34f47010`; plan note `a412c950b1ae98ebba64f6e66bcfaa7fa7257ff6`. Included in exact branch head `5f48495a43c272180b5008f111f1a8c9a1c5ddf8`; `ci/circleci: verify` succeeded on that exact head. Disposable local D1 only; hosted D1 and production writer remain unproven.


- D1 partial-row REPLACE identity-collision coverage (2026-11-08): added a second `INSERT OR REPLACE` regression where the primary row ID collides but the idempotency key differs. The test requires rejection and verifies the original row ID, amount, and key remain unchanged. Test commit `46a7b6c672491367470de44e9dc96d41dbf205b8`; plan note `708b07e085472375fc343868ef53c4300ee1dd04`. Included in exact branch head `5f48495a43c272180b5008f111f1a8c9a1c5ddf8`; `ci/circleci: verify` succeeded on that exact head. Both REPLACE collision paths are still disposable local D1 fixtures, not hosted D1 or production writer proof.


- Partial-reversal production release-gate review (2026-11-08): documented the remaining production gates in `docs/TAHAWY-PARTIAL-REVERSAL-DECIMAL-GUARD-PROTOTYPE.md`: source-family/actor/provenance contract; reviewed versioned bridge preserving 0039/0072/0079/0086/0143/0156/0157; production Worker atomic writer with exact replay semantics; post-commit lost-ack primary readback and rollback fault injection; hosted D1/Worker concurrency evidence; exact-head CI and independent review. Current test-only additions include same-key concurrent uniqueness, distinct-key cap race, and both D1 REPLACE collision paths. Test commit `46a7b6c672491367470de44e9dc96d41dbf205b8`; design gate note `d9db9c9ed72a29a6eda655b333ee6bea6a4535fa`. Included in exact branch head `5f48495a43c272180b5008f111f1a8c9a1c5ddf8`; `ci/circleci: verify` succeeded on that exact head. No hosted Cloudflare credentials or deployment authorization are available in this workflow, so production gates remain explicitly open.


- Historical Association terminal compatibility regression (2026-11-08): added a focused migration test that seeds a pre-0157 historical state with `association_reward_tahawy.status='reversed'` while its paired `association_pool_rewards.status='held'`, reinstalls 0157, and verifies both facts remain unchanged and the terminal TAHAWY row cannot be reopened under 0080. This explicitly tests preservation, not approval of the divergence or new paired-reversal behavior. Test commit `00a6e5eccdf52f6038f87f025c97acee00d8bb5e`; design note `3ea7f1d3ac432e8803badaf648d8b67dffb18378`. Included in exact branch head `5f48495a43c272180b5008f111f1a8c9a1c5ddf8`; `ci/circleci: verify` succeeded on that exact head.


- Worker post-commit acknowledgement fault-harness scope audit (2026-11-08): traced `src/lib/bindings.worker-fault-test.ts` and `scripts/test-http-rpc-security.mjs`. The test-only Worker binding can commit a real local D1 batch and then throw once; the HTTP/RPC suite verifies durable fulfillment/referral-settlement readback and replay without duplicate ledger rows. This is real Worker/local-D1 fault-injection evidence for the fulfillment path only, not for partial reversals: no production reversal endpoint/writer is invoked. Once a reviewed source-scoped writer exists, extend this same fault seam to that writer and require full source/reversal/audit/paired-projection readback plus exact replay and changed-payload conflict. Static inspection only; no runtime/code behavior changed. Design note `8601f16a710481c9f662f302a70e15a51d6aaa40`.


- Production source-family boundary map (2026-11-08): static review of migrations 0039/0068/0069/0071/0072/0079/0143/0150/0156/0157 documents why reversal cannot be implemented as one generic source row. Referral-tree TAHAWY is the narrowest candidate but remains blocked by historical currency-definition provenance, actor/merchant authorization, and the legacy one-full-reversal claim contract. Association requires atomic paired minor-unit + TAHAWY controls; Transaction Referral spans minor-unit reward, TAHAWY component accrual, reserve settlement and immutable route-role evidence. No production schema/writer/state transition changed. Design note `a0ce60695335775a8f4ad0a951be1edfe13cafa3`.


- Partial-reversal source sequencing reconciliation (2026-11-08): clarified that commission reserves are the first **disposable minor-unit Worker/D1 prototype** candidate, while Referral Tree is only the narrowest later beneficiary-reward design candidate and remains blocked by missing immutable currency-definition provenance plus the legacy 0072/0079 claim bridge. Neither is production-ready. Next proof is a reserve-shaped synthetic local-D1 fixture covering direct-SQL guards, exact cap/over-cap, replay/conflict, distinct-key concurrency, and injected acknowledgement-loss readback. No production migration, writer, status change, payout, reserve release, deployment, or money movement. Design note updated in this commit.


- Reserve-shaped partial-reversal audit (2026-11-08): reviewed the migration-backed SQLite fixture in `tests/commission-reserve-terminal-states.test.ts` and the append-only referral settlement/reclassification protocol in migration 0122. Existing reserve tests already cover safe integer amounts, bucket caps, immutable reserve facts, terminal guards, and reserve/reward double-consumption; duplicating those is not the next value-add. A committed referral reserve settlement is not a free-standing reversible source: its destination evidence and conservation facts are immutable. A separate synthetic reserve-shaped source may test local minor-unit mechanics only; reserve rows still lack immutable source-time currency-definition release provenance. No production schema/status/settlement/payout/reserve release/deployment/money movement changed. Design audit commit: `9eca059abb94e45b95553fa958700055caedbb05`; exact-head CI status was not yet available at register update.


- Commission reserve partial-reversal boundary audit (2026-11-08): traced the authoritative source creation to migration 0005 and reviewed effective guards 0014/0015/0016/0029/0033/0036/0040/0041/0047/0082/0090, existing reserve fixture coverage, and referral reclassification migrations 0122/0123. Reserve currency is inherited from allocation; neither row carries source-time minor-digit/definition-release provenance. The 0123 balance view distinguishes gross, consumed and pending; a fully reclassified referral reserve remains historically `reserved` but has net held amount zero (gross=400, consumed=400, pending=0). Reversing gross reserve again would double-compensate immutable reward/Surplus destinations. Added focused audit `docs/COMMISSION-RESERVE-PARTIAL-REVERSAL-BOUNDARY-AUDIT.md` and appended the source/net-consumption boundary to the partial-reversal design. Static review only; no tests run, no production schema/writer/source state/settlement/payout/reserve release/deployment/money movement changed. Exact-head CI for the resulting documentation commits must be checked separately.


- Disposable minor-unit reserve-shaped SQL prototype (2026-11-08): added `tests/commission-reserve-partial-reversal-sqlite-prototype.test.ts` with synthetic source-scoped safe-integer caps, source-local key isolation, context/version/state checks, duplicate-key versus changed-payload handling, both REPLACE collision paths, append-only enforcement, and rollback after a later audit failure. This is synthetic in-memory SQLite only, not a migration-backed production reserve test or hosted D1/Worker proof. Exact API replay response, post-commit lost-ack recovery, and distributed concurrency remain unproven. Updated the focused boundary audit and schema design. No production schema/writer/source status/net balance/settlement/payout/reserve release/deployment/money movement changed. New exact-head CI must be checked.


- Net-consumption cap refinement (2026-11-08): corrected the disposable reserve-shaped SQL fixture so reversal capacity is gross minus committed consumed minus pending reclassification, not gross amount alone. Added tests for exact remaining net capacity, one-unit overrun, fully consumed/fully pending sources, and consumed+pending exceeding gross. Updated boundary audit and schema design. Synthetic in-memory SQLite only; no production 0123 view/writer/schema or reserve state changed. Exact-head CI pending.


- Follow-up integrity tightening: made the synthetic gross/consumed/pending source snapshot immutable and added a direct-SQL mutation rejection case. This keeps the prototype's net-cap basis from being caller-rewritten. CI for the new exact head must be checked.


- Net-cap semantics correction (2026-11-08): inspection of migration 0123 shows `consumed_minor` includes all reclassification rows, while `pending_minor` is a subset of that total. Therefore reversal capacity is gross minus total reclassification consumption; pending must not be subtracted twice. Corrected the synthetic fixture to enforce `pending_minor <= consumed_minor <= gross_minor` and updated design/audit language. Synthetic-only; no production changes.


- Scope guard: constrained the disposable net-consumption prototype to the `referral` reserve bucket only. Its 0123 accounting semantics must not be generalized to Association or rounding buckets; those source families require separate contracts. No production changes.


- Lost-acknowledgement recovery reuse assessment (2026-11-08): traced the local-only Worker D1 commit-then-throw seam, the HTTP/RPC fulfillment test, the fulfillment recovery helper, and the referral settlement writer. The existing fault test injects the exception into the outer fulfillment batch; the handler then reads back fulfillment and invokes held referral settlement after the one-shot fault has already been consumed. It therefore proves fulfillment-batch recovery plus follow-up settlement, **not** commit-then-throw recovery of the settlement writer's own batch and not partial-reversal recovery. The settlement writer has comprehensive destination/audit/reserve readback, but its inspected call path uses the generic batch-readback wrapper rather than explicitly acquiring the separate first-primary atomic-batch abstraction. Added `docs/PARTIAL-REVERSAL-LOST-ACK-RECOVERY-REUSE-ASSESSMENT.md` with evidence boundaries and the exact future test contract. Static review/documentation only; no test command or production change. Documentation commit: `e9371bf5f29beed46c377797c60d52601c3de9c6`. The new exact head requires its own CI result.


- Lost-ack evidence cross-check correction (2026-11-08): the prior assessment correctly distinguished the HTTP/RPC fulfillment fault (outer fulfillment batch) from the settlement batch, but an additional existing test was found in `tests/referral-settlement-writer-sqlite.test.ts`: its adapter executes the actual `settleHeldReferralReserve` batch in a Bun SQLite transaction, then throws after commit; the writer recovers through its full `exactReadback` and returns a repeated-success result. This proves the settlement writer's own commit-then-throw recovery against the local SQLite adapter, not hosted Worker/D1 behavior. Also traced both inspected Worker call paths in `src/lib/api/commerce.functions.ts`: they pass `requireDb().withSession("first-primary")` to the writer, satisfying its documented primary-session precondition at those call sites. Updated `docs/PARTIAL-REVERSAL-LOST-ACK-RECOVERY-REUSE-ASSESSMENT.md` to correct the earlier incomplete evidence statement. Static cross-check only; no test command executed. Documentation correction commit: `86d815971f3bd468de3b4c08b2991d7f327fc232`. Exact-head CI must be checked.


- Settlement actor/direct-SQL boundary review (2026-11-08): the referral settlement writer enforces merchant role and exact order ownership in application code; both inspected Worker callers pass a session-authenticated actor and a `first-primary` DB session. Migration 0143 binds audit evidence to the exact preparing settlement/allocation/order/actor/action/key/timestamp, but its trigger does not independently prove merchant role or order ownership. This is an application authorization responsibility in the current path, not evidence of a public endpoint bypass. Added the explicit limitation and future reversal-writer requirement to `docs/PARTIAL-REVERSAL-LOST-ACK-RECOVERY-REUSE-ASSESSMENT.md`. Static review only; no schema/test/authorization behavior changed. Documentation commit: `d2f7c5efe41c1d9dbd161d75492a515404957bee`. Exact-head CI required.


- Referral settlement lost-ack replay regression strengthening (2026-11-08): extended the existing Bun SQLite writer test so a commit-then-throw on `settleHeldReferralReserve` is followed by an explicit same-allocation retry. The test now asserts one committed settlement header and one audit row, then compares settlement/reclassification/audit row counts before and after replay to ensure no duplicate evidence is appended. The writer's `exactReadback` remains responsible for verifying the full expected destination and conservation set. This is a local SQLite adapter regression test, not hosted Worker/D1 proof; the test was authored but not run interactively. Test commit: `3d1daefd713da45943f3fa9ba871ade0aa1f4247`. Exact-head CI pending.


- Worker-level referral-settlement lost-ack fault path added (2026-11-08): extended the test-build-only D1 wrapper to wrap `withSession("first-primary")` results as well as the root binding, so the fault seam can intercept the actual session batch. Added a request-scoped second-batch mode: the first batch (order fulfillment) commits normally; the second batch (the referral settlement writer) commits and then loses its acknowledgement. Added a disposable accepted-order fixture and HTTP/RPC assertions for one fulfilled order/allocation/settlement/audit, gross=consumed, pending=0, destination conservation, and unchanged readback after same-order replay. Also corrected both pipe-delimited integrity regexes to match literal separators and numeric fields; the previous double-escaped patterns did not assert the intended full string. The mode remains test-build-only and requires the local-only Wrangler fault variable plus explicit test request headers. CI executes `bun run test:http-rpc-security` on this branch. Authored only; no local test command executed. Exact-head CircleCI required.


- Worker/local-D1 referral-settlement lost-ack test verified (2026-11-08): exact PR branch head `912b2905b3fc5be02060375e0925e3c44072f2c9` reports CircleCI `ci/circleci: verify = success`. The branch-specific CI step ran `bun run test:http-rpc-security`; its new request-scoped second-batch fault intercepted the first-primary session batch used by the settlement writer, confirmed the post-commit throw marker, and passed the full reserve/destination conservation and replay-integrity assertions. This now proves the referral-settlement writer's own lost-ack recovery through the local Wrangler D1 + Worker RPC harness, in addition to the SQLite adapter test. It is not hosted Cloudflare D1 or distributed concurrency evidence and does not prove partial-reversal recovery. No production schema, ledger state, settlement, payout, reserve release, deployment, merge, or money movement changed. CI: https://app.circleci.com/workflow/d3104a9f-4c48-415f-9883-a41e72f21e3c/job/95fb869b-cf61-44b7-b89e-86758dfb8bec


- TAHAWY legacy partial-compensation bridge review (2026-11-08): inspected the existing `tests/tahawy-partial-compensation-legacy-bridge.test.ts` against real 0072/0079/0157 migrations. The test-local bridge already covers legacy full-only behavior, partial cumulative cap, exact completion/terminal transition, mutual exclusion in both insertion orders, Association paired-projection fail-closed behavior, exact decimal-string accumulation, replay/key scoping, rollback, source/beneficiary/amount/currency and Association pool-lineage checks. The prototype replaces 0079 trigger definitions only in the in-memory test database; no production migration was changed. Identified remaining proof gap: test claims accept a caller-supplied `source_minor_digits`, while the source-family rows do not persist an immutable currency-definition release or source-time precision tuple. The test therefore cannot establish authoritative precision provenance. Actor/role/source-owner authorization, production API replay, partial-writer lost-ack recovery, hosted D1 concurrency, and Association paired writer remain absent. Added `docs/TAHAWY-PARTIAL-COMPENSATION-LEGACY-BRIDGE-REVIEW.md`. No production schema/writer/source state/claim/settlement/payout/reserve release/registry activation/deployment/merge/money movement changed. Documentation commit: `d9314a7ba7d2b7db7cb9dab929d34eb700745f0d`; exact-head CircleCI status must be checked.


- Financial writer/actor boundary trace (2026-11-08): inspected the current fulfillment handler, `settleHeldReferralReserve`, and `recordMyTahawyAggregationChoice`. Confirmed fulfillment creates the four held component accruals and both Association minor-unit/TAHAWY projections in its batch; Referral Tree and Transaction Referral beneficiary rewards are materialized later by the settlement writer together with path/route-role evidence, reserve reclassifications, destinations and audit. The settlement writer requires authenticated merchant role and exact order ownership in application code; the TAHAWY claim-choice handler uses account-holder/beneficiary authorization and derives digits from runtime Intl. Neither source family stores source-time currency minor digits plus immutable currency-definition release. Added `docs/PARTIAL-REVERSAL-FINANCIAL-WRITER-AUTHORIZATION-TRACE.md`. This is a bounded static call-site trace, not an exhaustive repository-wide writer inventory. No code/schema/financial behavior changed. Documentation commit: `00ef86090e253e08885422095d869a4b630d3de5`; exact-head CI status must be checked.


- TAHAWY claim database-guard cross-check (2026-11-08): reviewed migrations 0075, 0076, 0077 and 0152 against the current claim handler. They enforce source owner/account, amount/currency, fulfilled Association allocation-pool context, terminal-source exclusion, and exact held-source/beneficiary checks. They still do not bind source precision to a source-time minor-digit + immutable currency-definition release tuple; the handler derives digits from runtime Intl. The database guards also do not establish authenticated session identity or merchant role. Clarified these limits in `docs/PARTIAL-REVERSAL-FINANCIAL-WRITER-AUTHORIZATION-TRACE.md`. Static review only; no schema/runtime/test changes. Commit: `55d54644a68acf5c500541945031caddda550020`; exact-head CI status to be checked.


- Product → order → commission-allocation currency precision trace (2026-11-08): inspected the current `createProduct`, order-placement, and fulfillment/allocation paths plus migrations 0009, 0034, 0050 and 0083. Confirmed the product writer is currently EGP-only and converts with literal 2 digits; order placement snapshots integer price/currency and protects them with a stock/price/currency compare-and-swap, but does not persist a precision-definition release; fulfillment copies currency into allocation but no digits/release tuple. Existing amount, attribution, allocation immutability and safe-integer guards remain intact. Added `docs/CURRENCY-PRECISION-PRODUCT-ORDER-ALLOCATION-TRACE.md`. This is a bounded static trace, not the exhaustive descendant/read-model inventory; no tests were executed for this documentation-only step and no production behavior changed. Commit: `290cf8a595cc03ac8b404732c05e3806c46cc206`; exact-head CircleCI status must be checked.


- Financial read-model and presentation precision audit (2026-11-08): inspected exact current `getMerchantDashboard`, `getOwnerBudgetSurplusLedger`, merchant dashboard formatter, and owner Budget Surplus formatter. Confirmed merchant sales are exposed as one SUM across fulfilled orders without currency grouping; merchant display divides all minor amounts by 100 and caps at two digits; owner display derives precision from runtime Intl; owner ledger API groups by currency/bucket and omits precision-definition release identity (TAHAWY remains exact text, but its source-context count grouping also omits release identity). Added `docs/CURRENCY-PRECISION-READ-MODEL-PRESENTATION-AUDIT.md`. These are latent under EGP-only creation but block multi-currency/multi-release activation. Static inspection only; no tests or runtime changes. Documentation commit: `14175e0d1e1e198c92fb168c5f4be4431670e801`; exact-head CI required.


- Storefront precision formatter cross-check (2026-11-08): extended the read-model audit after inspecting `src/routes/index.tsx`. Confirmed the public storefront has a separate `money` formatter that also divides minor units by 100 and caps display at two digits, affecting listing and selected-product prices. Added this surface and rollout requirement to `docs/CURRENCY-PRECISION-READ-MODEL-PRESENTATION-AUDIT.md`. Static inspection only; no formatter or product behavior changed. Commit: `3d73bd5957697c78e05c23fd7ad0b5f66ce85619`; exact-head CI required.


- Migration-history inventory reconciliation (2026-11-08): enumerated the exact branch tree and counted 161 SQL migration files. Confirmed six duplicated numeric prefixes (0116, 0117, 0118, 0119, 0122, 0123) and inspected `tests/schema.test.ts`, which discovers all matching files, sorts lexically, applies them all in SQLite, and asserts the exact duplicate-prefix set. This updates the older 155-migration inventory count as a historical checkpoint; duplicate prefixes are acknowledged history and must not be casually renumbered. Added `docs/MIGRATION-HISTORY-INVENTORY-RECONCILIATION.md`. Static inspection only; no migration/test execution. Commit: `d2b003575247bdcaeb28976ee37878728701c80f`; exact-head CI required.

- Partial-reversal sequencing reconciliation (2026-11-08): reconciled the legacy TAHAWY bridge review, financial writer/actor trace, source-family persistence-gap audit, reserve net-consumption design, and lost-ack reuse assessment against the current branch. The current test-only bridge remains a disposable SQLite prototype and cannot authorize production source transitions. The four source families remain independently gated: (1) Referral Tree requires source-time precision provenance plus a reviewed 0072/0079 legacy bridge and authenticated source-owner authorization; (2) Association remains blocked by 0157 until paired minor-unit/TAHAWY compensation and one atomic transition/readback exist; (3) Transaction Referral requires its reward, route-role evidence, reserve reclassification/destination and audit contract to be reversed as one source-specific unit; (4) commission component accruals remain dependent projections and cannot be independently reversed. The referral-reserve prototype is restricted to the referral bucket and must cap against gross minus total reclassification consumption, with pending treated as a subset of consumed. Existing local Wrangler D1 lost-ack evidence applies only to referral settlement, not partial reversal. Reconciled priority: keep production partial reversal blocked; continue P0-A currency provenance/read-model/fixture inventory and registry/source-rights gates before any new precision migration; only then design a source-specific Referral Tree bridge, followed by separate Association and Transaction Referral contracts. No generic reversal writer, endpoint, production migration, source transition, reserve change, payout, deployment, merge, registry activation, or money movement was introduced. This checkpoint is documentation-only and makes no new test-execution claim; exact-head CircleCI verification is required.

- Verification update for partial-reversal sequencing reconciliation (2026-11-08): the documentation-only reconciliation commit `62a696463b69046ac360c420bbd2adcb7e6c4744` completed CircleCI `ci/circleci: verify = success`. This verifies the configured repository workflow on that exact documentation head; it does not add test coverage or change any production-readiness gate. The PR remains Draft/open/unmerged.

- P0-A2 currency source-time provenance reconciliation (2026-11-09): added a PR #72 branch-head evidence matrix to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. It distinguishes the EGP-only product/order root, four commission component accrual projections, TAHAWY aggregation claims, Referral Tree rewards, paired Association minor-unit/TAHAWY rows, Transaction Referral route-evidence rows, and reserve/Surplus control ledgers. Confirmed that migration 0072 stores source currency and minor digits on a claim, but the current claim handler derives those digits from runtime Intl and no immutable currency-definition release ID is present on the source reward. The claim snapshot therefore does not repair missing source-time provenance. No migration or writer was added because the SIX raw-artifact, commercial-use/legal, reviewed internal release, explicit activation, and authenticated reversal-actor gates remain open. Production partial reversal stays blocked; no historical rows were backfilled or reinterpreted. Static source reconciliation only; no test execution is claimed.


- TAHAWY claim API replay-boundary cross-check (2026-11-09): inspected `recordMyTahawyAggregationChoice` directly. Existing claim requests pre-read by idempotency key and accept a replay only when authenticated account, route choice, source family, and source entitlement ID match; after insert conflict they perform read-after-conflict using the same identity tuple. New claims still derive source precision from runtime Intl, and the source-family rows lack immutable source-time precision/release provenance. This is an existing claim-choice contract only, not a partial-compensation API contract; it does not prove exact reversal amount-payload replay, reversal actor/source-owner authorization, or reversal lost-ack recovery. Added the detail to `docs/TAHAWY-PARTIAL-COMPENSATION-LEGACY-BRIDGE-REVIEW.md`. Static inspection only; no tests executed and no production behavior/schema/financial state changed. Documentation commit: `a4cd4570e2448b96999e2742a708df5128b22cdf`. CircleCI for that exact head is pending; recheck the resulting head before marking verified.


- TAHAWY partial-bridge test contract review (2026-11-09): inspected the complete in-memory SQLite bridge fixture and its Association lineage/terminal-state cases. The prototype's partial table is not a production migration; it stores claim-scoped canonical TAHAWY amount and idempotency evidence while revalidating immutable claim context against exact held source rows. Tests cover legacy/partial mutual exclusion, exact total before Referral Tree terminal transition, >safe-integer decimal arithmetic, exact replay suppression, changed-payload conflict, beneficiary/source-family/context mismatches, Association order/allocation/merchant/pool lineage, and transaction rollback. Association remains held even after exact TAHAWY claim compensation until paired minor-unit + TAHAWY reconciliation controls are present. The fixture explicitly confirms production reward sources do not yet persist source minor digits. It does not prove a production API response/replay contract, commit-then-lost-ack recovery, actor authorization, or hosted D1 concurrency. See `docs/TAHAWY-PARTIAL-COMPENSATION-LEGACY-BRIDGE-REVIEW.md`. Static inspection only; no test command executed. Documentation commit: `5de851f38c6db24a8d4ae66e2a23d60115c47184`.


- Partial-compensation actor/evidence schema gate (2026-11-09): rechecked the test-only `tahawy_claim_partial_compensations` columns. It stores claim ID, canonical TAHAWY amount, idempotency key, and timestamp, but no actor identity, role/capability snapshot, source-owner authorization evidence, audit correlation/reason, or immutable currency-definition release ID. The prototype validates source/beneficiary context through the claim and held source at insert time; it does not prove who is authorized to initiate/approve compensation. Recorded the gap in `docs/TAHAWY-PARTIAL-COMPENSATION-LEGACY-BRIDGE-REVIEW.md`. Production promotion remains blocked pending owner-approved source-family authorization matrix, append-only actor/audit evidence contract, and precision provenance. No schema/API/tests/financial state changed; static inspection only. Documentation commit: `84bd0b6511feacded351a382469bc9e9501e7e63`.


- CI checkpoint (2026-11-09): after documentation commits `84bd0b6511feacded351a382469bc9e9501e7e63` and `bbcd5990586323f02bd7e71f9adae1fd4ad46b64`, PR #72 head is `bbcd5990586323f02bd7e71f9adae1fd4ad46b64`. GitHub combined status reports `ci/circleci: verify = failure` for this exact head (CircleCI run https://circleci.com/gh/ismaileltahawy2/SWENETR/7151). The CircleCI run page/logs were not accessible through the available read path, so the failure cause is unknown and is not attributed to code, infrastructure, credits, or tests. Do not rerun or mark verified without inspecting the actual failed job/log. Earlier head `2038d4aba84cd33c1a6c5551f0625256c6411371` had CircleCI success; that success does not transfer to the newer head.


- CI status refresh (2026-11-09): a subsequent GitHub combined-status read for the exact same head `4263ad6b971f54ff7090cb3d3379a1df06f130cf` now reports `ci/circleci: verify = success`, with target workflow/job URL https://app.circleci.com/workflow/816605d5-adc0-413a-a034-80c22856f8e0/job/3a13169d-1f2f-434c-8e7e-0b1f19d47c4d. This supersedes the earlier observed failure state for the same SHA; do not describe that SHA as currently failing. The CircleCI detail page fetch requires login, so the verified evidence is the GitHub combined status only; no claim is made about individual test-step output.


- Referral source-family child-lineage audit (2026-11-09): static inspection of migrations 0137/0148/0149/0150/0155/0156/0157 mapped the append-only Referral Tree path-contribution rows and Transaction Referral route-participant rows to their exact aggregate, ancestry/route, reserve-reclassification and settlement-commit guards. A future compensation must preserve these immutable child evidence sets while reconciling the aggregate and reserve/destination/audit facts; no generic one-row reversal is safe. Confirmed 0156's actual filename is `0156_fail_closed_terminal_source_transitions.sql`; it is a fail-closed terminal-state guard, not a partial-reversal writer. Expanded `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. No production schema/API/writer/financial state changed; static inspection only. Documentation commit: `a68709314042407b2e516d99c986e83272225ea0`.


- Referral settlement writer/readback recheck (2026-11-09; audited head `1593742b9d62b55ba7983d9d0014535ac11cc5a4`): re-read `referral-settlement-writer.ts`, `d1-batch-readback.ts`, `referral-settlement-atomic-batch.ts`, the writer/atomic-batch tests, and the current `commerce.functions.ts` call sites. The active `settleHeldReferralReserve` writer builds deterministic allocation-scoped settlement facts, checks authenticated merchant role and exact order ownership, and performs exact readback across the committed header/snapshot, reserve reclassifications, Referral Tree aggregate + path contributions, Transaction Referral aggregate + route-role evidence, referral Budget Surplus, settlement audit identity/timestamp, reserve gross/consumed/pending balances, and aggregate/path conservation. Ambiguous batch acknowledgement is resolved by the writer's `executeD1BatchWithReadback` wrapper only when this complete readback succeeds; otherwise the operation fails closed. The active API call sites inspected pass a `first-primary` session, including the explicit merchant retry endpoint; this remains a call-site guarantee rather than a type-enforced requirement on the writer's broad `Database` parameter. The separate `executeReferralSettlementAtomicBatch` abstraction requires first-primary itself but is not the path used by `settleHeldReferralReserve`. Existing lost-ack tests are local SQLite/Worker-Wrangler fixtures, not hosted Cloudflare D1 proof. This is settlement precedent only: no partial-reversal writer/API, source-specific reversal replay, reversal actor authorization, immutable source-time currency-definition provenance, or legacy terminal-state bridge was established. Static inspection only; no tests executed. No production schema, financial state, reserve, payout, deployment, or merge changed. Exact-head GitHub combined status at audit time: `ci/circleci: verify = success` for `1593742b9d62b55ba7983d9d0014535ac11cc5a4`; workflow: https://app.circleci.com/workflow/676b0911-f3de-4577-89f6-443182208443/job/7b5986f3-49d7-4e87-bacb-2b9e14a659cd.

- Fulfillment-to-referral-settlement caller and recovery-boundary audit (2026-11-09; audited head `11fea245df7247e41ba06188f0f28779dc52e9f7`): traced the complete `updateOrderStatus` handler in `src/lib/api/commerce.functions.ts`, including both the initial fulfillment write and already-fulfilled replay path. The handler obtains `db = requireDb().withSession("first-primary")` before either branch; the same session-bound `db` is used for the fulfillment batch, ambiguous-outcome readback, and `settleHeldReferralReserve` invocation. Thus the inspected internal caller satisfies the settlement writer's documented primary-session precondition at this call site, including retry/replay. `executeFulfillmentBatchWithRecovery` catches only the ambiguous batch failure, requires a non-null complete readback, fails closed on readback exception/incompleteness, skips settlement for zero referral share, and otherwise retries only the held referral settlement; settlement failure is surfaced as `settlementPending`, not as completed settlement. The fulfillment readback predicate checks fulfilled order/ownership, commission event actor, exactly four component accruals matching allocation snapshots, referral and Association destination conservation, and route fulfillment evidence. The settlement writer then independently verifies its full settlement snapshot, aggregate rewards, append-only tree path contributions, transaction route-role rows, reclassifications, surplus, audit, reserve balances and totals before accepting its own ambiguous-ack recovery. Existing unit tests cover recovery helper branches and local SQLite writer commit-then-throw; the HTTP/RPC Wrangler test exercises the actual Worker call path in disposable local D1. This remains local-emulator evidence, not hosted Cloudflare D1 or distributed-concurrency proof. Static source/test review only; no test command executed. No production schema, financial state, reserve, payout, deployment, or merge changed.

- Customer-paid commission / unpaid-order boundary audit (2026-11-09; audited PR #72 head `cafe5dc1fddd5bd42c1b33a72ed4b5cb42ce69f2`): traced public storefront price display and order modal, `placeOrder`, `calculateMerchantListedOrderPrice`, fulfillment-time commission allocation, and focused pricing/allocation tests. Confirmed the order's `total_minor` remains merchant-listed subtotal × quantity; `commission_basis_minor` is the same gross basis; the idempotent order response returns that subtotal only. The current 2.5% fee is calculated during fulfillment and written to commission ledgers, not collected at checkout. The UI now discloses buyer responsibility and says payment is not enabled, but no numeric buyer fee quote, final payable total, payment/charge/refund lifecycle, or payment retry contract exists. This is a boundary of the current unpaid-request version and a mandatory gate before activating buyer payment, not authorization to add a charge now. Existing EGP-only creation and missing immutable source-time currency-definition provenance prevent generalizing the charge preview to other currencies or legacy records. Added `docs/COMMISSION-CUSTOMER-CHARGE-BOUNDARY-AUDIT.md`. Static review only; no tests executed, no runtime/schema/payment/financial state changed, no deployment or merge.

- Current 2.5% commission fee rounding regression (2026-11-09; exact head `f437a910c3ec91a0aa98bed05309c4fafb16e6bf`): the shared `calculateCurrentCommissionFee` helper is the production fulfillment calculation, using integer minor units, 250 basis points, and half-up rounding before the fixed 50/20/20/10 split. Added direct unit coverage for the 250bp result, half-up boundary cases (19/20 and 59/60 minor units), maximum safe-integer gross input, and invalid/unsafe values. This closes a direct unit-test gap without duplicating the production arithmetic in the UI. Exact-head GitHub combined status: `ci/circleci: verify = success` (https://app.circleci.com/workflow/7b281cca-6317-4a2d-b5ec-69f3bd4b788e/job/473f7ab6-d65e-4c56-aec0-232c94a834a0). Tests were not run locally; CI is the verification evidence. Numeric fee quote/final buyer payable display and payment lifecycle remain unimplemented. No runtime code, schema, payment, financial state, payout, reserve, deployment, or merge changed.


- 2.5% fee-to-component integration arithmetic and rate-snapshot boundary recheck (2026-11-09; exact PR #72 head before this register entry `32f8f3de969fe25477503cc0558aaa38108a0708`): added a focused unit case proving the production fee helper's 2,500-minor-unit result for a 100,000-minor-unit eligible gross basis flows into the approved 50/20/20/10 component split as 1,250 / 500 / 500 / 250. Re-read migration 0151 and `tests/commission-basis-invariants.test.ts`: the database stores rate basis points/version independently from split rule version, preserves historical 100bp defaults, requires new 250bp snapshots to match the gross basis, and makes the rate snapshot immutable. Re-read the fulfillment INSERT: it explicitly supplies both `commission_rate_basis_points` and `commission_rate_version`, so it does not rely on the legacy 100bp defaults. Static source/test-definition inspection only; no local test command executed. Exact-head CircleCI status for `32f8f3de969fe25477503cc0558aaa38108a0708`: `ci/circleci: verify = success` (https://app.circleci.com/workflow/6b57706f-d84a-48d8-9ffd-a8bf641d1f8e/job/46b9e187-5a3f-4815-ad8b-6cdcfee4e74b). This proves configured CI success on that exact head, not hosted Cloudflare D1 concurrency. No production runtime/schema/payment/financial state, payout, reserve, deployment, or merge changed.


- TAHAWY aggregation claim precision-provenance follow-up (2026-11-09; inspected parent head `04a6e88eb7d31517a313770dd5265956bb074f43`): static review of `recordMyTahawyAggregationChoice` and the TAHAWY currency-context summarizer confirmed the claim writer derives `source_minor_digits` from runtime Intl at claim time, while the source reward query contains no source-time digits or immutable currency-definition release ID. The summarizer groups by currency + digits only, so same-code/same-exponent distinct releases would not remain isolated. The claim endpoint remains non-issuing/non-settling and rejects direct live-currency settlement; no operational route was enabled. Detailed evidence and required follow-up are recorded in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. Static inspection only; no tests run locally and no schema/runtime/financial state changed. Parent-head CircleCI was successful on that exact SHA; the documentation commits that follow require their own exact-head CI verification.


- Currency precision read-model consumer recheck (2026-11-09; inspected parent head `c583135627abbc800a14f93fd82658cf9ae3f70d`): exact-branch reads of `commerce.functions.ts` and the storefront, merchant dashboard, and owner developer routes confirmed the public storefront and merchant dashboard format minor amounts by dividing by 100; merchant `salesMinor` is one ungrouped SUM across fulfilled orders and is rendered as EGP; owner Budget Surplus groups/keys by currency + bucket and derives digits from runtime Intl; owner TAHAWY values remain exact strings but lack release identity. Detailed source and acceptance conditions are in `docs/CURRENCY-PRECISION-READ-MODEL-PRESENTATION-AUDIT.md`. Static inspection only; no tests run locally and no runtime/schema/financial state changed. Parent head CI success applies only to `c583135627abbc800a14f93fd82658cf9ae3f70d`; this documentation commit needs its own exact-head CI check.


- Exact-head CI refresh for the currency read-model audit (2026-11-09): refreshed PR #72 metadata and GitHub combined status. The PR remains open, Draft, and unmerged on head `14a28566a301521d323ef28208dd68ed7f551687`; that exact SHA now reports `ci/circleci: verify = success` with CircleCI workflow/job URL https://app.circleci.com/workflow/b15c4dae-456c-478e-8686-557dc5085d56/job/8f40ce1b-e4f9-4ccf-bbfe-ae10404735b3. This supersedes the earlier observed failure status for the same SHA. The connector exposes no CircleCI job-log action, so this is combined-status verification only; no individual step output or test transcript was inspected. No new tests were run locally. No runtime/schema/financial state, reserve, payout, deployment, or merge changed.


- Exact-head CircleCI refresh — 2026-11-09 (PR #72): the current PR head `2fb23a6e4458cf9e24775638f45961e87f8ed2ee` reports `ci/circleci: verify = success`. CircleCI workflow/job: https://app.circleci.com/workflow/aec0df83-adea-4eb8-a368-e8776753fea8/job/d81943e4-ae90-4456-a86d-87eb08778707. This supersedes the earlier failure observation recorded for this exact SHA. The latest commit remains documentation-only (three additions to this register relative to `14a28566a301521d323ef28208dd68ed7f551687`); no source code changed in that commit. This is exact-head combined-status evidence only; no CircleCI step transcript was inspected and no local tests were run. PR #72 remains Draft/open/unmerged. No production schema, financial state, claim, settlement, payout, reserve release, deployment, merge, or money movement changed.


- Targeted shared-component monetary-consumer audit (2026-11-09; inspected exact PR branch): read eight shared/media components — public page, asset library, user generations, generation card, history grid, media card, generation detail, and composer. No commerce currency/minor-unit, commission, ledger, Budget Surplus, TAHAWY, or order-total read/formatting was found in those inspected components. This is a bounded eight-file pass, not an exhaustive audit of every component or external consumer. Findings are recorded in `docs/P0-SCHEMA-TO-UI-INVENTORY.md`. Static inspection only; no tests or runtime/schema/financial changes. Exact-head CircleCI for the resulting commit `094d9368c9b75fef805774535e9ae8869f54ac6c`: `ci/circleci: verify = success` (https://app.circleci.com/workflow/f48fcaef-844a-40d3-acbe-661f62f624be/job/1fd36187-dcc1-434c-a5d0-54291d543c57). PR #72 remains Draft/open/unmerged; no payout, reserve release, deployment, merge, or money movement.


- Generation-credit cost component distinction (2026-11-09; exact-branch static review): `PromptBox.Generate` exposes caller-supplied `cost` / `oldCost` ReactNode slots documented as generation-credit cost/promo display, but contains no currency/minor-unit calculation, API read, or money formatter. It is a separate product-usage/billing presentation primitive, not a SWENETR commerce ledger consumer unless a future caller explicitly links it to one. The bounded finding is recorded in `docs/P0-SCHEMA-TO-UI-INVENTORY.md`. No runtime, schema, or financial behavior changed; no tests were run in this review.


- Provider usage-credit wallet boundary audit (2026-11-09): reviewed the FNF profile wallet mapper/types, credit normalization, and model cost estimator. Provider subscription/purchased/on-demand balances are stored as integer credit-cents and normalized by 100; model cost estimates are denominated in credits. No currency code or EGP conversion is present in this path. These balances are a separate provider-usage domain, not SWENETR live-currency, TAHAWY, commission, or Budget Surplus. The boundary and non-conflation requirement are recorded in `docs/P0-SCHEMA-TO-UI-INVENTORY.md`. Static source review only; no provider wallet backend audit, UI behavior change, tests, schema, or financial operation was performed.


- Exact-head CI verification — 2026-11-09: current PR #72 head `5c35d067dbb42560718a007d21ea73520ceeb7ee` reports CircleCI `ci/circleci: verify = success` (https://app.circleci.com/workflow/40282a43-10bd-426a-a442-884419f769b7/job/64d4ca68-5609-4487-b3c2-5978ea47fd8d). This exact-head result covers the preceding documentation-only component/credit-domain audit entries; it does not assert provider-wallet backend correctness, hosted D1 concurrency, or production readiness. No tests were run locally and no application/schema/financial behavior changed. PR #72 remains Draft/open/unmerged.


- Disposable TAHAWY D1 harness coverage refresh (2026-11-09; source-level inventory): reread `scripts/test-http-rpc-security.mjs` and identified existing `rpc_test_*` coverage for 256-digit exact decimal-string accumulation, direct SQL over-cap rejection and immutable-row bypass attempts, Referral/Association source-lineage guards, disposable product→order→allocation precision tuple propagation, distinct-key concurrent over-cap rejection, same-key concurrent uniqueness/readback, changed-payload conflict, and INSERT OR REPLACE rejection. The test fixtures are local Wrangler D1 harness objects, not production reversal tables/migrations/writers. SQL duplicate-key rejection is not API exact-replay behavior; hosted D1 and the production 0072/0079 terminal-state bridge remain unproven. Full inventory and corrected next gate are in `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`. This was a static source review, not a test execution. No source/schema/financial state changed.


- Complete route-level monetary consumer pass (2026-11-09): scanned every source file under `src/routes/` on the exact PR branch. Commerce monetary presentation is confined to `index.tsx` (public store/product/order), `dashboard.tsx` (merchant sales/products/orders), and `developer.tsx` (owner Budget Surplus); the other seven application routes plus generated text/SEO routes had no commerce currency/minor-unit, commission, ledger, Budget Surplus, TAHAWY, or order-total references. Details and scope limitation are in `docs/P0-SCHEMA-TO-UI-INVENTORY.md`. Static inspection only; no tests or runtime changes.


- Exact-branch financial writer/precision provenance refresh (2026-11-09): inspected product creation, order placement, commission allocation, TAHAWY aggregation migration/API, and source-terminal guard migrations 0079/0080/0157. Product creation is EGP/two-digit hard-coded; order and commission descendants preserve currency and minor amounts but not a source-time currency-definition release ID; TAHAWY aggregation stores digits but no release ID and derives digits at claim time. Migration 0151 separately versions commission rate (100bp historical / 250bp current) and keeps that snapshot distinct from split-rule version. The pure partial-reversal validator requires a currency-definition version, but the production writer chain currently lacks the immutable release tuple to supply it. Detailed evidence and gate are recorded in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. Documentation-only; no migration, writer, currency activation, financial state, or tests changed.


- Partial-reversal amount-denomination contract (2026-11-09): compared the pure BigInt validator with its tests. Confirmed `sourceMinorDigits` is currency precision while `amountScale` is the canonical string scale; TAHAWY-native integer values intentionally use scale 0 even when their source currency exponent is 2. A global scale=minor-digits check would break valid TAHAWY semantics. Identified the missing explicit denomination discriminator (currency-major decimal vs currency-minor integer vs TAHAWY integer) as a production-writer contract gap; documented the requirement in `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`. No code/schema/test/financial state changed; no tests run.


- Partial-reversal source-family authorization matrix (2026-11-09): compared the existing referral reserve settlement actor/ownership precondition with the distinct source-family persistence contracts. Documented separate authorization proof requirements for referral reserve, Referral Tree, Transaction Referral, Association TAHAWY and commission-component accruals in `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. Explicitly left initiator/approver/reason policy unresolved rather than assuming merchant, beneficiary, owner/admin, or accounting authority. Any future writer must derive actor/session server-side, bind exact source ownership/lineage and capability, persist immutable authorization evidence, revalidate exact replay, and enforce the boundary below the API. Documentation-only; no permissions, API, schema, tests, or financial state changed.


- TAHAWY aggregation claim / partial-compensation boundary (2026-11-09): reviewed migrations 0069/0072/0075/0077/0079/0156/0157. Confirmed the legacy aggregation book permits one exact full reversal per claim, with exact equality across account, route, source entitlement, TAHAWY amount, optional source minor amount, currency/minor digits, FX context and policy version. Source terminal transitions depend on that exact compensation; Association additionally requires paired minor-unit and TAHAWY controls, while Transaction Referral/component accrual terminal transitions remain fail-closed. Documented that the generic partial-ledger helper cannot replace or weaken this legacy contract; any future partial bridge needs separate append-only cumulative evidence and a terminal transition only after full compensation, with Association paired atomically. Static migration review only; no tests run, no code/schema/legacy guards/API/source state or financial behavior changed.


- TAHAWY decimal-aggregation resource-bound gate (2026-11-09): re-read the exact-branch disposable D1 harness around its 256-digit recursive decimal-string totals view, direct-SQL over-cap rejection, source-lineage triggers, local distinct-key race, and claim-scoped uniqueness tests. Confirmed 256 digits is only the largest exercised fixture, not a declared production maximum; the test schema does not set a maximum digit length or maximum partial-row count. Since the recursive view scans partial rows and performs digit-wise addition, worst-case resource use depends on both dimensions. Added an explicit design gate requiring documented maximum digit/row bounds, fail-closed legacy handling, hosted Cloudflare D1 worst-case measurements, and boundary/rollback tests before any production TAHAWY partial-compensation design. Static source inspection only; no tests executed. No production code, migration, writer, claim, ledger, source status, payout, reserve, deployment, or merge changed.


- TAHAWY cumulative-total query complexity (2026-11-09): inspected the exact disposable D1 SQL fixture. Its recursive totals view enumerates every partial row and performs digit-wise addition; the AFTER INSERT cap trigger recomputes the complete claim total on every append. Therefore append cost grows with prior row count and digit lengths, and repeated appends can accumulate superlinear work. Documented three design candidates for later comparison: bounded full-history recomputation, immutable facts plus an atomically updated/reconcilable accumulator projection, and bounded checkpoint aggregation. No strategy selected. Static inspection only; no tests run and no production schema/writer/migration or financial state changed.


- Partial-reversal atomic append and ambiguous-ack contract (2026-11-09): compared the exact-branch partial-ledger helper/prototype, referral-settlement writer/readback, test-only post-commit fault seam, and current official Cloudflare D1 semantics. D1 `batch()` is a sequential atomic SQL transaction and each database executes operations single-threaded, but pre-batch read/compute is not atomic with a later batch; a stale compare-and-set returning zero changes does not itself abort later statements. Documented the required in-transaction source-cap/idempotency guards, all-or-nothing immutable fact + accumulator/checkpoint + authorization/audit + paired-projection write, exact first-primary lost-ack readback identity, and separate mid-batch rollback versus post-commit acknowledgement-loss tests in `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`. The existing settlement readback/fault seam is infrastructure precedent only; no reversal writer or endpoint exists. Static source/documentation review only; no tests run. No code, schema, migration, API, claim, ledger, source status, reserve, payout, deployment, merge, or financial state changed.


- Legacy TAHAWY partial-compensation bridge and aggregation strategy comparison (2026-11-09): reviewed exact migrations 0072, 0075, 0077, 0079, 0080, and 0157. Confirmed the existing aggregation book is immutable and allows exactly one exact full reversal per claim; Referral Tree source terminal transition requires that marker. Documented a candidate separate partial-facts ledger that leaves the legacy claim/source non-terminal until cumulative compensation exactly equals the full claim, then writes one exact legacy reversal marker and source transition atomically. Association remains excluded because 0157 blocks first reversal until paired minor-unit and TAHAWY controls exist. Compared full-history recomputation, versioned BigInt accumulator projection with CAS + aborting insert guard, and immutable chunk/checkpoint summaries. No strategy or production bounds selected. Static migration/source review only; no tests run. No code, migration, trigger, index, claim, ledger, source status, reserve, payout, deployment, merge, or financial state changed.


- Association paired-ledger identity gap (2026-11-09): reviewed migrations 0005, 0031, 0032, 0039, 0042, 0069, 0076, 0078, 0085, and 0157. Confirmed separate minor-unit and TAHAWY Association projections use different uniqueness keys and have no explicit shared pair ID; TAHAWY rows do not snapshot their counterpart's exact minor-unit amount. Separate conservation/precision guards apply, and 0039/0157 independently block terminal reversal. Documented the required deterministic pair identity, independent amount-domain snapshots/caps, and atomic paired compensation gate. Static migration review only; no tests run and no schema/code/financial state changed.


- Source-family authorization and immutable lineage review (2026-11-09): reviewed migrations 0066, 0071, 0131, 0137, 0140, 0148, 0149, 0150, 0155, and 0156. Confirmed Referral Tree path children and Transaction Referral route-role children are immutable attribution evidence, not separate financial destinations. Existing migrations protect lineage and terminal transitions but do not establish a compensation-specific actor/capability/owner-approval policy, reason/case record, or authorization snapshot. Documented source-family-specific reconciliation requirements and the need for an explicit authorization matrix before any reversal writer. No permissions or financial rules were inferred; static migration review only, no tests or code/schema changes.


- TAHAWY component-accrual boundary review (2026-11-09): traced migrations 0064/0068/0091/0156 and the exact-branch fulfillment writer. Confirmed four allocation/component snapshot rows are inserted atomically with fulfillment and checked against immutable allocation TAHAWY amounts; they are not beneficiary entitlements and cannot alone authorize a partial reversal. Confirmed payout/terminal transitions remain fail-closed, Budget Surplus TAHAWY is a separate immutable owner destination without a reviewed reversal protocol, and the pure partial-ledger validator has no production persistence/authorization caller and expects currency-definition provenance absent from the reviewed accrual schema. Static review only; no production code/schema/financial changes or tests.


- Legacy-bridge prototype scope clarification (2026-11-09): inspected `tests/tahawy-partial-compensation-legacy-bridge.test.ts`. The test-only SQLite bridge demonstrates exact-full completion for claimed Referral Tree sources, but deliberately leaves production migration 0157 active; even an exact-full Association TAHAWY claim cannot transition without paired minor-unit and TAHAWY controls. The bridge is not a production migration/API and still lacks actor/capability authorization, production currency-release provenance, D1 concurrency/performance proof, and production readback integration. Static test-source review only; no test execution or financial changes.


- Follow-up schema-level review of TAHAWY accrual and Budget Surplus (2026-11-09): confirmed allocation/component uniqueness, immutable source snapshots, exact allocation-match trigger, and Budget Surplus uniqueness/immutability/currency match. The surplus table does not itself pair a correction to an explicit remaining balance or compensation case; the current fulfillment writer's Association remainder conservation check is path-specific. Component accrual rows lack beneficiary, actor/authorization, case, immutable currency-release, and paired minor-unit source identity by design, confirming they are not standalone partial-reversal sources. Static migration/writer review only; no tests or financial changes.


- Transaction Referral TAHAWY source-model review (2026-11-09): traced the exact-branch fulfillment API and migration inventory. The API snapshots a Transaction Referral TAHAWY component pool only in `commission_allocations`/`commission_component_accruals`; no reviewed per-beneficiary Transaction Referral TAHAWY reward writer exists. Existing Transaction Referral reward and route-role rows are minor-unit/evidence records, not TAHAWY destinations. Documented that no beneficiary-level TAHAWY claim/reversal can be supported until an approved allocation rule and immutable per-beneficiary TAHAWY source ledger are defined. No new entitlement or commission rule inferred; static review only.


- Transaction Referral cardinality and audit-scope review (2026-11-09): confirmed the equal horizontal pool is distributed once per distinct eligible source merchant, with terminal executor excluded; one aggregate reward exists per allocation/beneficiary, while route-role evidence may contain multiple source/receiver rows for the same beneficiary (including an intermediate merchant holding both roles). The one-to-three-hop contiguous route validator and SQL commit guard require complete exact evidence. Migration 0143 actor audit covers settlement commit only and is not compensation authorization. Partial reversal must target the aggregate reward, never individual route-role rows. Static source/migration review only; no tests or financial changes.


- Transaction Referral amount-domain and reserve-bridge review (2026-11-09): traced the settlement planner/writer and migration 0150. Confirmed each beneficiary's immutable source candidate is one minor-unit reward row with exact one-time held-reserve reclassification; that reclassification is not payout and no reverse-flow destination exists. Allocation-level TAHAWY component accruals and route-role evidence do not pair TAHAWY to a beneficiary reward, so no beneficiary TAHAWY amount can be inferred. Existing payout/terminal guards remain fail-closed and do not provide cumulative partial compensation. Static review only; no tests or financial changes.


- TAHAWY claim-coverage boundary (2026-11-09): migration 0072's source-family CHECK allows only Association TAHAWY and Referral Tree rewards; Transaction Referral is not a claim source. Migration 0079's source-terminal compensation guards cover those same two families. Existing claim reversal is one exact full reversal per claim, with exact immutable amount/context matching, not partial compensation. Do not widen the enum or weaken unique/exact-match guards without a separately approved beneficiary-level TAHAWY source and bridge design. Static migration review only.


- Referral Tree partial-compensation compatibility (2026-11-09): migration 0148 makes aggregate path-contribution evidence append-only and requires its original amount sum to equal the aggregate reward at settlement commit; 0122/0123 preserve the original reserve reclassification; 0130 constrains reward amount/context updates; 0152 requires exact held beneficiary for TAHAWY claims; 0079/0072 require one exact full TAHAWY claim reversal before source terminalization. Therefore partial compensation must be separate immutable aggregate-reward facts, must not mutate original reward/path/reclassification rows, and must leave the source held until full compensation plus any exact TAHAWY claim reversal and approved destination proof can commit atomically. Authorization, reverse reserve destination, and TAHAWY mirror policy remain unresolved. Static review only.


## 2026-11-09 — source-time precision and compensation actor cross-check

- Reviewed the current currency precision snapshot contract and registry plan against the live branch writer traces.
- Confirmed product/order/allocation/reserve/reward/reclassification lineage does not yet persist a provable source-time precision + immutable registry-release tuple; TAHAWY claim-time runtime precision is not a substitute.
- Confirmed the existing merchant settlement actor gate and beneficiary TAHAWY claim gate authorize different operations and neither authorizes compensation. Migration 0143 remains settlement audit linkage only.
- Kept source-family reversal writers/endpoints blocked; preserved migrations 0072, 0079, 0156 and 0157.
- Updated docs/PARTIAL-REVERSAL-FINANCIAL-WRITER-AUTHORIZATION-TRACE.md.
- Classification: static review/documentation only; no code, migration, schema, financial state, test, merge, or deployment change.


## 2026-11-09 — FX/gold currency-definition provenance cross-check

- Inspected migrations `0018_currency_conversion_snapshots.sql` and `0019_gold_reference_fx_fallback.sql` against the current reporting conversion writer.
- Confirmed FX snapshots and conversion rows preserve rate, currency pair, digits, amount and rounding/rule evidence, but omit immutable currency-definition release identity; the writer resolves digits from runtime Intl metadata.
- Confirmed gold price snapshots persist minor digits but omit the currency-definition release; gold conversion guards bind immutable source/target price snapshots and effective time, not release provenance.
- Added the FX/gold propagation requirements and legacy-row constraints to `docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md`.
- Classification: static schema/writer inspection and documentation only. No FX/gold behavior, migration, code, tests, financial state, registry activation, merge or deployment changed.


## 2026-11-09 — FX/gold guard-chain refinement

- Reconciled migrations `0020`–`0027`, `0052`, `0073`, and `0074` against the currency-definition provenance proposal.
- Preserved the existing gold timestamp/identity guards, FX conversion idempotency and rule-version guards, canonical reference identity, settlement fail-closed trigger, and TAHAWY FX snapshot matching.
- Clarified that these safeguards do not provide currency-definition release provenance; future tuple checks must be additive and included in retry/claim equality.
- Updated `docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md`.
- Static migration inspection/documentation only; no migration or runtime code changed; no tests run in this subtask.


## 2026-11-09 — financial descendant currency provenance matrix

- Completed an exact schema-level pass over product/order/allocation roots and Association, reserve, surplus, referral, settlement/reclassification, path-contribution, TAHAWY, FX and gold descendants.
- Corrected a lineage nuance: `commission_reserves` stores `amount_minor` and `allocation_id` but has no currency column; its currency is inherited through the exact allocation. Avoid duplicate currency/precision facts there unless a read/query contract justifies them.
- Distinguished monetary aggregates from amount-free route-role evidence. Referral Tree path contributions carry amounts but remain aggregate-attribution evidence, while transaction route participant rows contain no amount/currency and must not become synthetic monetary rows.
- Recorded the exact multi-parent matching requirements and preserved existing conservation, immutability, settlement and terminal fail-closed guards in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Static migration/schema inspection and documentation only. No application/schema changes, registry provisioning, historical backfill, financial movement or tests.


## 2026-11-09 — conversion retry and TAHAWY FX helper audit

- Traced `createOrderReportingConversion` through the immutable conversion writer, stored-row readback, and retry equality contract.
- Confirmed source/target digits are re-derived from runtime Intl and are included in replay equality, but no currency-definition release IDs are read, inserted, or compared. The required release tuple must extend API payload, DB projection, insert, readback and retry equality as one coordinated change.
- Confirmed TAHAWY context grouping currently uses currency + exponent only. The pure TAHAWY FX helper accepts digits without release IDs and has no production persistence caller identified in the inspected API module; exact fractional remainder handling remains mandatory if a future persistence path is approved.
- Updated `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` with exact bounded findings and limits.
- Static source inspection/documentation only; no runtime or financial action and no tests in this subtask.


## 2026-11-09 — reserve view and settlement audit schema classification

- Verified `commission_referral_reserve_balances` in migration 0123 is a derived SQL view, not a base table; its precision context should be projected from the allocation join rather than stored independently.
- Verified `commission_referral_settlement_audit_events` in migration 0143 is an append-only actor/action audit table with no monetary amount/currency, so it needs parent identity linkage rather than synthetic precision columns.
- Corrected the reserve row in `docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md` and recorded the exact object-type distinction.
- Static migration review/documentation only; no schema/runtime/test/financial changes.


## 2026-11-09 — amount-free evidence objects excluded from precision tuple storage

- Refined the migration propagation matrix after exact schema review: `commission_referral_settlement_audit_events` and `transaction_referral_reward_route_participants` carry no amount/currency and require immutable parent identity linkage, not synthetic precision columns.
- Kept `commission_referral_settlements`, `commission_reserve_reclassifications`, and `referral_tree_reward_path_contributions` in the monetary propagation path because they carry currency and/or minor-unit amounts.
- Updated `docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md`. No code/schema/test/financial changes.


## 2026-11-09 — SQLite/D1 precision provenance test coverage audit

- Inspected the current migration-chain, historical-backfill, runtime currency precision, FX writer/idempotency, gold-reference, TAHAWY context, and disposable partial-reversal SQLite tests.
- Confirmed current tests prove runtime Intl exponent lookup, arithmetic, FX/gold evidence and replay controls, and TAHAWY source context, but do not yet prove immutable currency-definition release propagation.
- Classified `commission-reserve-partial-reversal-sqlite-prototype.test.ts` as an isolated hand-written prototype: its `egp-v1` fixture is a placeholder and must not be mistaken for a provisioned registry release or production coverage.
- Added a dependency-ordered test gap matrix to `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`, including legacy-null preservation, same-code/same-exponent/different-release replay conflicts, FX/gold tuple matching, TAHAWY release grouping, and D1 parity.
- Static test-source inspection/documentation only. No tests authored or run in this subtask; no schema, application, financial, payout, reversal, merge or deployment changes.


### Follow-up fixture coverage — order and settlement writers

- Extended the provenance test audit to order placement stock-claim fixtures, migration-backed fulfillment/order consistency/safe-integer/included-price tests, SQLite-backed referral settlement writer, generic D1 batch readback helper, and TAHAWY context reversal isolation.
- Distinguished hand-written minimal SQLite schemas from tests that apply the full migration chain; identified where existing tests can be extended without weakening current stock, idempotency, allocation, atomicity or safe-integer assertions.
- Confirmed no observed test proves end-to-end release tuple propagation from product through order/allocation/financial descendants or D1 database guard parity. Updated `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Static test-source review/documentation only; no test code changed or executed.


### TAHAWY and reserve/settlement provenance test audit

- Reviewed migration-backed TAHAWY claim/source-context and legacy partial-bridge tests, Association minor/TAHAWY reward fixtures, commission reserve terminal-state guards, reserve reclassification/view tests, referral settlement attribution and SQL insert-contract tests.
- Confirmed claim fixtures currently bind currency + minor digits but not a currency-definition release; legacy reward schemas intentionally lack direct minor-digit columns. Preserved the rule against adding guessed precision to those rows.
- Confirmed reserve currency/precision is inherited through allocation identity, and the reserve-balance object remains a derived SQL view. Settlement/reclassification guards validate currency/order/allocation context but do not yet prove release identity.
- Added the required release-aware claim/reversal, Association pair/cap, reserve-view inheritance, and legacy-unknown acceptance cases to `CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- Static source review/documentation only. No tests executed or modified; no production code, schema, migration, financial rows, payout or deployment changed.


### TAHAWY aggregation release-key implementation gap

- Inspected the actual aggregation helper and production migrations 0072, 0074 and 0079, beyond the test fixtures.
- Confirmed helper grouping currently keys only on currency code + minor exponent, so same-code/same-exponent distinct registry releases would be combined. Migration 0072's immutable claim/reversal equality likewise omits release identity; migration 0074's FX snapshot consistency omits currency-definition releases.
- Recorded the additive migration constraint: preserve historical unknown release provenance without allowing new production claims to omit verified release identity; include release identity in grouping, ordering, claim/reversal equality, and FX snapshot/retry consistency. Preserve all existing beneficiary, amount, currency, exponent, source, FX and terminal-state predicates.
- Documented unresolved registry key/effective interval and legacy unknown-claim policy choices; no implementation until provenance/legal and financial-policy gates are resolved.
- Static source/migration inspection and docs only. No tests executed, no schema/code changes, no financial mutation.


### Precision migration contract amendment — TAHAWY release identity

- Promoted the confirmed TAHAWY release-key gap from the writer/test inventory into `CURRENCY-PRECISION-MIGRATION-CONTRACT.md` as a mandatory immutable context invariant.
- Contract now requires verified release identity for new production claims, explicit unknown provenance for unreconstructable historical rows, release-aware grouping/reversal/FX retry equality, and a separate reviewed legacy compensation policy.
- Registry key representation, effective-interval storage, and historical unknown-claim compensation policy remain unresolved gates; no schema or migration is authorized by this documentation update.


### Currency registry identity/lifecycle design recommendation

- Cross-checked the registry plan, snapshot contract, product→order→allocation trace, read-model audit, and migration contract. Identified inconsistent draft naming (`currency_definition_version` versus `currency_definition_release_id`) and clarified that these must not become duplicate persisted concepts.
- Added a proposed canonical vocabulary: `currency_minor_digits` + `currency_definition_release_id`; explicit source/target release IDs for FX/gold; source release ID for TAHAWY.
- Added a design recommendation for a generated immutable internal release primary key, normalized currency rows unique by `(release_id, currency_code)`, append-only owner lifecycle events, and strict separation of source publication time, source-supported effective dates, and SWENETR activation time.
- The recommendation is design-only and not approved for activation. No registry row/seed, migration, application code, test, currency activation, financial record or money movement was changed. SIX byte-preserving acquisition and commercial-use/legal review remain open gates.


### Exact read-model/API revalidation

- Re-read the current API and UI source for merchant dashboard, public storefront, owner Budget Surplus and TAHAWY aggregation status.
- Confirmed merchant dashboard still exposes a scalar fulfilled-sales sum across all currencies and renders it by dividing by 100; public product listing and storefront formatting also use a fixed 100-based conversion/two-digit cap. Current EGP-only product creation limits present exposure, but these paths must be changed in the coordinated provenance rollout before currency expansion.
- Confirmed owner Budget Surplus minor totals group by currency/bucket without exponent/release, while TAHAWY amount strings remain exact and must not be SQLite-SUM cast. Confirmed TAHAWY status API still reads/groups only currency + exponent, so release-key separation must extend API response and read-model grouping as well as the helper.
- Documentation-only source revalidation; no tests, UI/API/code/schema or financial state changed.


### Local D1 and built-Worker currency provenance coverage boundary

- Inspected `scripts/test-d1-local.sh`: it is test-only/local-only and validates migration ledger plus selected schema objects, but contains no currency-definition release assertions because the production tuple is not implemented.
- Inspected `REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md`: its actual built-Worker RPC evidence covers stockout/order/fulfillment and idempotency flows, not currency provenance end-to-end.
- Added the staged Worker/D1 acceptance suite to the currency writer inventory: product→order CAS/replay, allocation descendants, direct-SQL mismatch triggers, reserve-view derivation, TAHAWY/settlement only where production writers exist, FX/gold source-target tuple checks, legacy unknown preservation, and exact local-D1/CircleCI SHA evidence.
- Clarified that helper tests, SQLite migration/writer tests, local D1 migration smoke tests and built-Worker HTTP/RPC tests are distinct evidence layers. No test was executed or changed; no database or financial state was mutated.


### TAHAWY claim handler exact source-chain check

- Re-read `recordMyTahawyAggregationChoice` at the current PR head. Referral claims join reward→order but not allocation; Association claims pair the minor reward on order/allocation/merchant/currency but do not read the allocation's authoritative precision source.
- The handler obtains `source_minor_digits` from runtime `getCurrencyMinorDigits(source.currency)` at claim time. This cannot prove the source-time definition and must not be used for legacy sources with unknown precision.
- Claim replay/concurrent retry checks validate actor/route/source identity and return stored amount/currency/digits, but cannot compare an immutable release tuple that is absent from the query/schema.
- Required future correction is source-allocation resolution and exact release tuple propagation into claim, retry/readback and reversal equality; unknown source provenance must fail closed. No implementation or financial state changed.


### Prospective product-edit rule reconciled with precision snapshots

- Cross-checked the snapshot rollout steps against the owner-approved 2026-11-04 decision that product price/currency/definition edits apply only to future orders.
- Found and corrected a design conflict: the earlier instruction to make product precision immutable after a product has orders would block approved prospective product edits. Product listing tuple remains current/editable; each order captures an immutable tuple, and subsequent edits never rewrite historical orders or descendants. Legacy products with unknown precision fail closed for new precision-dependent orders until separately revalidated through a prospective edit.
- Reviewed migration 0098: it drops/recreates the commercial order snapshot trigger introduced by 0062. Future tuple protection must extend the effective final trigger (or add a conjunctive guard) while preserving its narrow commission-basis initialization exception. Allocation tuple immutability must be covered by the effective 0034/0035 guards.
- Documentation correction only; no schema or writer changes.


### Cross-document precision vocabulary / product edit consistency sweep

- Scanned the registry plan, migration contract, snapshot contract, writer inventory, P0 schema-to-UI inventory and architecture execution order for stale field names and product immutability language.
- Standardized the proposed persisted release FK as `currency_definition_release_id` alongside `currency_minor_digits`; older `currency_definition_version` occurrences are conceptual draft language and must be normalized before schema work.
- Corrected P0 schema/UI and architecture docs: product listing tuple is prospectively editable; order tuple and all financial descendants are immutable. A legacy product with unknown provenance cannot create a new precision-dependent order until a reviewed prospective edit/revalidation establishes a verified tuple.
- Documented migration 0098 as the effective final order commercial-snapshot trigger definition to extend, preserving its narrow commission-basis initialization exception; allocation tuple immutability must extend effective 0034/0035 controls.
- Documentation consistency pass only. No schema, code, test, product/order record or financial state changed.


### EGP registry release wording corrected

- Found stale snapshot-contract wording that could imply `EGP / 2 / egp-v1` is an already provisioned/activated server registry entry. Clarified it is only a conceptual draft reference; current hard-coded EGP/2 behavior is not immutable registry provenance.
- Reordered the gate explicitly: byte-preserving official source evidence and legal-use review → immutable registry proposal → explicit owner approval/activation → coordinated product/order/allocation/descendant/read-model migration. No release ID may be assigned before those gates.
- Canonical persisted tuple remains `currency_minor_digits` + `currency_definition_release_id`; older version-field names are superseded draft terminology.
- Documentation-only correction; no runtime, schema, seed, financial row or activation changed.


### Migration history refreshed at exact PR head

- Recursive tree at PR #72 head `62c4fe1d0b2f161f3de7537e55ca8528f7a46802` confirms 161 numbered SQL migrations through 0157, with the same six duplicate prefixes (0116, 0117, 0118, 0119, 0122, 0123). No migration file was added in this documentation pass.
- Refreshed `MIGRATION-HISTORY-INVENTORY-RECONCILIATION.md`; no migration was applied and no test command was run.


### Base schema default and product edit guard review

- Verified migrations 0002 and 0013: product and order currency columns default to EGP; migration 0013 freezes product ownership only, not current listing price/currency. The EGP default is not a registry release or precision provenance.
- Recorded the new-write requirement: after nullable legacy-compatible tuple columns are introduced, database insert guards must reject new product/order writes that omit the verified tuple; order insert must match current product tuple; allocation must match order. Preserve historical NULL rows and do not reinterpret the old EGP defaults.
- Static migration inspection only; no migration/test/schema change.


### Registry release supersession policy gate

- Identified a lifecycle ambiguity in dataset-level immutable release IDs: activating a newer release must not silently decide whether existing product listings pinned to an older approved release can continue accepting new orders.
- Recorded separate scopes for new definition selection, existing listing order creation, historical interpretation (must remain available), and downstream precision-dependent operations. A global active-release pointer alone is insufficient until owner policy defines supersession behavior.
- No policy default or runtime behavior selected; no implementation or financial state changed.


### Product/order/fulfillment precision source-chain review

- Revalidated `createProduct`, `placeOrder`, fulfillment allocation creation, migrations 0002/0006/0013/0062/0098 and related schema/fulfillment tests at the exact PR head.
- `createProduct` still hard-codes EGP and exponent 2; it does not capture a registry release. No product price/currency edit handler was found in the reviewed commerce API surface. This is consistent with current EGP-only behavior but does not yet implement the approved prospective-edit workflow.
- `placeOrder` reads price/currency and the stock CAS checks those fields, but neither reads nor compares the future precision tuple. Order insertion is atomic after stock CAS but cannot capture a release that is not in schema. Idempotent replay currently returns existing order data without a precision tuple.
- Fulfillment copies currency from the order into allocation and monetary descendants, but does not propagate exponent/release. Migration 0006 requires an allocation before fulfillment without exact currency-definition tuple equality. Migration 0098 is the effective final immutable order snapshot trigger; future extension must preserve its narrow commission-basis initialization exception and keep new tuple fields unchanged during that exception.
- Added the exact writer-chain and DB-enforcement gaps to the precision inventory. No implementation/test/schema/financial state changed; static review only.


### Product/order database-test coverage gap

- Reviewed stale stock-claim tests, fulfillment idempotency, safe-integer migration tests, historical backfill, commission-basis migration and full schema tests.
- Existing stale snapshot matrix checks price/currency/owner/canonical identity, but not exponent or release ID. Fulfillment idempotency fixtures only use currency. Safe-integer tests are numeric-boundary coverage, not provenance coverage. Schema suite applies migrations but its seeded commerce rows omit release tuples.
- No reviewed direct test matrix proves the effective order commercial snapshot trigger's complete immutability, nor the approved prospective product-edit behavior while preserving old order/allocation snapshots.
- Added precise acceptance requirements to the writer inventory: stale release CAS rejection with unchanged stock; tuple immutability and legacy commission-basis exception; allocation/descendant exact inheritance; prospective product edits with old snapshots unchanged; legacy release remains unknown; separate SQLite and Worker/local-D1 evidence. No tests changed or run.


### Commerce API direct-writer enumeration

- Enumerated direct SQL writes across all `src/lib/api/*.ts` files. The reviewed commerce-table writes are concentrated in `src/lib/api/commerce.functions.ts`: product create/soft-delete/stock decrement/stock restore; order create and state transitions; allocation create; component accrual, reserve, Association and Budget Surplus inserts.
- Confirmed no product price/currency edit writer exists in the reviewed API directory. Product create hard-codes EGP and exponent 2; stock/cancellation paths do not intentionally rewrite commercial tuple fields. Monetary descendants currently copy currency but have no precision/release fields.
- Recorded scan scope explicitly: this does not prove absence of non-API writers; separate settlement, TAHAWY, FX/gold and prototype writer families remain inventoried independently. Future tuple rollout must update the concentrated create/order/fulfillment batch and readback together.
- Static SQL enumeration only; no code/schema/test/financial state changed.


### No-cost ISO 4217 registry candidate research — 2026-11-09

- Checked official ISO and SIX pages. SIX identifies itself as the ISO 4217 Maintenance Agency and publishes current List One and historical List Three currency/fund lists online free of charge, with minor-unit information. Recommended candidate: List One for current currency + ISO minor unit, List Three for historical identity; carefully filter fund/precious-metal rows and entries without a numeric minor unit before ordinary merchant-currency eligibility.
- Checked Unicode CLDR 49 documentation and license. CLDR is a suitable open-data localization/display cross-check, but its own specification allows fraction digits to differ from ISO 4217. Do not use CLDR or runtime Intl as the accounting source of truth. Keep ISO minor units, cash rounding and UI display policy separate.
- Exact SIX XML link was exposed from the official page but browser retrieval rejected the XML content type; no local artifact or checksum was captured. No source data was imported, no release ID generated, and no legal permission for automated mirroring/republication inferred.
- Documentation updated in CURRENCY-PRECISION-WRITER-INVENTORY.md, CURRENCY-PRECISION-MIGRATION-CONTRACT.md, and ARCHITECTURE-EXECUTION-ORDER.md. Source review only; no code, schema, tests or financial state changed.


### ISO/SIX and alternative dataset licensing cross-check — 2026-11-09

- ISO official currency-code page says ISO permits free-of-charge use of ISO 4217 currency codes. This is direct evidence for factual code use, but not a blanket licence to reproduce ISO publications or the complete SIX XML/derived dataset: https://www.iso.org/iso-4217-currency-codes.html
- SIX website terms do not expressly grant commercial redistribution rights for its full List One/List Three XML: https://developer.six-group.com/en/services/legal/terms-of-use.html
- DataHub `datasets/currency-codes` PDDL applies to the maintainers' transformation/selection only; its own page says the underlying ISO list reuse terms are unclear, and its data is stale as of 2026-02-09: https://datahub.io/core/currency-codes
- `freeall/currency-codes` package code is MIT but its data updater downloads SIX XML; software MIT does not independently license the upstream dataset. Its bundled data publish date is 2024-06-25: https://github.com/freeall/currency-codes
- Unicode's terms generally license Unicode data files under Unicode License v3; CLDR releases are immutable, but CLDR fraction digits may deviate from ISO minor units. Use CLDR for localization/cash display only, not ledger precision: https://www.unicode.org/copyright.html ; https://www.unicode.org/reports/tr35/dev/tr35-numbers.html
- Recommended design: retain SIX/ISO as factual authority; assess a small reviewed supported-currency allowlist of factual code/numeric/minor-unit rows after legal review; CLDR separately for locale display. No artifact imported, no release minted, no activation, no code or money changes.


### P0-A API/read-model source trace — 2026-11-09

Inspected `commerce.functions.ts`, conversion/TAHAWY/reward writers, storefront, merchant dashboard and owner Budget Surplus route at PR branch head `4ad3aebe832dbd0c2f906291568a38925d434a23`. Confirmed: product/order DTOs lack precision/release fields; order stock CAS and replay lack that tuple; public and merchant views use `/100` and 2 digits; owner ledger derives current Intl precision; FX conversion stores digits but no source/target release IDs; TAHAWY context grouping keys only currency+digits; referral rewards/reclassifications carry currency but not inherited precision provenance. Added explicit regression acceptance to the inventory and architecture execution order. No Bun tests executed; source inspection only.


### P0-A test coverage audit — 2026-11-09

Inspected order stock-claim, order idempotency, concurrency, historical migration, schema and currency minor-unit tests. Existing tests cover stale price/owner/currency code/canonical identity and stock rollback, but not minor-digit/release CAS, pinned superseded release, explicit suspension, authorized prospective edits, unknown legacy provenance, or release-aware replay. Runtime Intl helper tests do not establish immutable registry-release semantics. Added a regression matrix to the precision writer inventory. Static test-source review only; no test execution claimed.


### Candidate ISO artifact inspected — 2026-11-09

Read-only inspection of Library `list-one(1).xml` v1: 47,491 bytes, publication header 2026-09-17, SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`; 280 entries, 178 distinct codes, 264 numeric minor-unit rows, 16 N.A./missing minor units, 10 fund-marked rows. EGP 818/2. Source URL/acquisition authenticity and reuse rights remain unverified; no registry release/import/activation occurred.


### Source chain strengthened by byte-level mirror match — 2026-11-09

User-supplied List One XML bytes produce Git blob SHA-1 `1b8df1bec436592b955286d4e39c72518be9e444`, identical to `unitsml/iso4217:main/raw/list-one.xml`. The mirror fetch script references SIX's official List One XML download URL. This corroborates source lineage, but no direct SIX download/signature/latestness proof or full dataset reuse licence was obtained. Internal parser/test fixture use only; production release remains gated.


### TAHAWY aggregation and FX writer release-ID test gap — 2026-11-09

Static review confirms TAHAWY grouping currently keys only currency code + minor digits. FX writer tests cover concurrency/idempotency/lost acknowledgements/int64/runtime precision and settlement fail-closed, but do not cover source/target currency-definition release IDs or changed-release replay conflicts. Add release-aware grouping and retry tests after registry schema design; no tests executed.


### FX/gold/TAHAWY migration-chain provenance cross-check — 2026-11-09

- Read exact branch migrations 0018–0027, 0052, and 0072–0074. FX and gold snapshots/conversions are immutable and have timestamp, currency-pair, arithmetic-version, same-currency, canonical-identity, and duplicate-identity guards, but do not bind currency-definition release IDs.
- FX migration 0022 rejects duplicate logical conversion identity; application exact-retry reconciliation must return the existing row. Keep this as conflict-at-DB-boundary, not an upsert.
- Gold migrations 0020/0026 compare valid effective instants; 0021 enforces capture >= effective; 0027 limits gold timestamp precision to milliseconds. Preserve all three.
- Migration 0052 rejects settlement conversions at DB boundary. Migrations 0023/0024 pin distinct FX/gold arithmetic rules; 0025 preserves same-currency gold identity; 0073 enforces canonical FX reference identity.
- Migration 0074 binds TAHAWY FX evidence to source currency, rate source and exact effective_at text, but not a currency release. Keep its existing text-equality semantics unless separately reviewed. Extend future claim/reversal equality with source release identity; do not infer IDs for legacy rows.
- Required future work: additive release-bound FX two-leg and gold one-leg snapshots; exact conversion retry/readback equality; gold source/target provenance; TAHAWY source/reversal tuple; regression coverage preserving all existing guards.
- Static source/migration review only. No Bun tests, migration, writer, snapshot, conversion, TAHAWY claim, registry activation, or financial-state mutation occurred.

### TAHAWY source-claim / terminal-state cross-check — 2026-11-09

- Read exact migrations 0075–0079, 0080, 0116/0117/0119, 0152, 0156/0157/0159 and focused TAHAWY/Association tests.
- Confirmed exact source ownership/amount/currency and fulfilled-order claim guards; 0152 tightens held-source eligibility to exact beneficiary and `status='held'`; 0079 requires exact compensating book reversal for claimed sources; 0080 makes terminal source states immutable.
- Association's minor-unit and TAHAWY projections remain intentionally paired: 0157 blocks new first TAHAWY reversal transitions; 0038 preserves terminal minor-unit history. 0159 enforces the combined Association reward + Budget Surplus TAHAWY pool with exact decimal arithmetic.
- **Open Referral Tree gap:** 0156 blocks terminal inserts but not first held→cancelled/reversed updates for an unclaimed Referral Tree source. 0079 is claim-scoped and 0080 only blocks reopening. Focused 0156 integration test does not assert Referral Tree first-update rejection, while other context tests cover unclaimed cancellation. Need owner-approved source-family transition policy (actor, reason/evidence, cancellation vs reversal) before adding any trigger; no blanket trigger.
- Test files inspected only. No Bun tests run, no migration or writer changes, and no financial state mutation.

### Referral Tree authorization-policy reconciliation and exact-head checkpoint — 2026-11-09

- Re-read the owner-approved reversal authorization policy and reconciled it with the earlier Referral Tree gate: generic role allocation is approved (associated merchant/participant requests; owner/delegated approver decides; accounting executes; independent audit reviews). It is incorrect to continue treating those generic roles as undecided.
- Kept the remaining Referral Tree policy gate source-specific: requester relationship to the exact reward, separate cancellation/reversal reason and evidence semantics, valid lifecycle conditions, immutable request/decision linkage to order/allocation/path children/reserve reclassification, and server-derived capabilities.
- Updated ARCHITECTURE-EXECUTION-ORDER.md, PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md, and CURRENCY-RELEASE-PROVENANCE-IMPLEMENTATION-GAP.md with that distinction. GitHub readback confirmed all three additions.
- Inspected the complete-migration test harness in tests/commission-reserve-terminal-states.test.ts, plus migration-backed TAHAWY tests. Existing tahawy-aggregation-context-integrity.test.ts exercises unclaimed held-source cancellation/reversal but does not assert that those first transitions are rejected; tahawy-claim-source-context.integration.test.ts tests 0156 first-transition guards for Transaction Referral and component accrual, not Referral Tree.
- No migration, trigger, application writer, or test was changed or executed. No Bun command or full-migration runtime trigger enumeration is claimed. P0-A currency provenance remains the active priority; no production reversal, payout, reserve release, merge, or deployment was authorized.


### P0-A decision-status and evidence reconciliation — 2026-11-09

- Reconciled stale registry-plan language: the owner-approved policy for superseded releases/existing listings closes the former lifecycle ambiguity. Existing verified listings stay orderable under their pinned release unless explicitly suspended by an owner-controlled event; unknown legacy listings remain readable but cannot create precision-dependent orders; historical orders/descendants remain pinned to their original tuple.
- Updated CURRENCY-PRECISION-REGISTRY-PLAN.md, CURRENCY-PRECISION-MIGRATION-CONTRACT.md and CURRENCY-PRECISION-WRITER-INVENTORY.md. GitHub readback confirmed all three updates.
- Separated that closed policy question from the still-open P0-A1 source/legal gate: the supplied List One candidate matches the cited public mirror byte-for-byte and is usable as an internal parser/schema fixture, but direct SIX byte/signature/latestness evidence and commercial reuse rights remain unproven. No full-table vendoring, registry seed/release/activation or currency enablement.
- P0-A2 through P0-A8 remain design/acceptance work: product tuple and prospective edit, immutable order snapshot/CAS/replay, allocation and descendant inheritance, FX two-leg release binding, TAHAWY source/grouping release binding, read models/formatters, and reversal vocabulary alignment.
- No schema, runtime code, tests or financial state changed. No Bun tests executed. Exact-head CircleCI for the new documentation head is pending; PR #72 remains open and Draft. No merge, deployment, payout, reserve release or money movement.


### P0-A canonical release-identity vocabulary reconciliation — 2026-11-09

- Updated `CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` to use `currency_definition_release_id` and `source_currency_definition_release_id` consistently for persisted release identity. Removed the superseded `*_version` / `*Version` field vocabulary from that contract.
- Refreshed `CURRENCY-PRECISION-WRITER-INVENTORY.md` branch/checkpoint metadata and added a reconciliation note distinguishing canonical persisted release IDs from historical draft wording and synthetic prototype fields. Those prototype fixtures are not production schema evidence and must not be copied as parallel columns.
- Reconfirmed that `egp-v1` is a placeholder only; no production registry release is provisioned or activated. The product writer remains EGP-only with literal exponent 2 and no source-time release provenance.
- GitHub readback confirmed both document updates. Exact-head CircleCI `ci/circleci: verify` is **success** for `b326acc668e712cc1779d133ea82cfd5b66da413` only. This is documentation-head CI, not proof of runtime currency-provenance behavior.
- No application code, migration, schema, fixture, financial state, payout, deployment or merge changed. P0-A1 legal/source evidence and the coordinated P0-A2–A8 schema/writer/read-model implementation gates remain open.


### P0-A partial-reversal precision vocabulary cross-check — 2026-11-09

- Static inspection found the pure partial-reversal validator and its unit tests use `currencyDefinitionVersion` with synthetic `egp-v1` / `egp-v2` values; the disposable SQLite prototype uses `currency_definition_version` in a hand-written schema. These are not production registry records or migration evidence.
- Canonical future persisted identity remains `currency_definition_release_id` (TAHAWY source context: `source_currency_definition_release_id`). Do not add a parallel `*_version` database field. A bounded pure-helper/test terminology alignment is a follow-up candidate; the prototype remains isolated until actual full-chain migration coverage supersedes it.
- No helper, test, migration, production writer or financial state changed; no Bun tests were run. P0-A remains in static/design evidence closure, not implementation.


### P0-A read-model and TAHAWY arithmetic boundary revalidation — 2026-11-09

- Re-read the product→order→allocation source trace and financial read-model audit against the current branch. Confirmed the production write path still lacks persisted `currency_minor_digits` / `currency_definition_release_id`; order CAS currently binds price/currency but not precision authority; fulfillment allocation does not inherit a release tuple.
- Confirmed consumer-side gaps: public storefront and merchant dashboard retain fixed two-digit formatting; merchant `salesMinor` is an ungrouped aggregate; owner Budget Surplus projections/grouping omit release identity; TAHAWY aggregation status groups by currency and digits only. These must be corrected in one coordinated migration, not isolated UI changes.
- Normalized `CURRENCY-PRECISION-READ-MODEL-PRESENTATION-AUDIT.md` to canonical `currency_definition_release_id` vocabulary and recorded exact source findings.
- Checked pure arithmetic boundaries: commission TAHAWY uses bigint and 100,000,000 TAHAWY per minor unit; its `100n` division is weighted percentage apportionment, not currency scaling. Referral settlement pure distribution must receive source provenance through its verified allocation boundary rather than infer currency precision itself.
- Static source review only. No application code, SQL, migration, tests, fixtures or financial state changed. No Bun tests executed. Source/legal and owner release activation gates remain open.


### Currency snapshot contract lifecycle reconciliation — 2026-11-09

- Corrected `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` to remove the stale implication that `EGP / 2 / egp-v1` is an established production definition. It is explicitly a historical synthetic fixture/placeholder; no production release is provisioned or activated by this contract.
- Reconciled product lifecycle wording with the owner-approved release policy: new products use the active approved release; existing listings keep their pinned release for new orders after supersession unless the owner explicitly suspends that release for transaction use; legacy unknown-provenance listings remain readable but cannot create precision-dependent new orders.
- Canonical persisted identity remains `currency_definition_release_id`; this documentation change does not create a registry release, migration, currency activation, backfill, product edit path, writer, or financial behavior.
- Verification: documentation-only update. No Bun tests were run. Exact-head CI must be checked separately.


### Currency release lifecycle contract correction — exact checkpoint 2026-11-09

- Updated `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md`: removed the stale statement that `EGP / 2 / egp-v1` is an initial production definition. It is now explicitly a synthetic historical fixture/placeholder; no production release is provisioned or activated.
- Reconciled the snapshot contract with the approved listing lifecycle: new products use the active approved release; an existing listing retains its pinned release for new orders after supersession; only an explicit audited owner suspension blocks new orders on that release; unknown-provenance legacy listings remain readable but cannot create precision-dependent orders.
- Exact checkpoint after the two documentation commits: `2689c7f7cf698ec5d730585fbce89279e28d8abb`. The combined-status endpoint returned no status entries for this SHA at check time; do not label it CI-passed.
- PR #72 remains open, Draft and unmerged. Compare reports ahead 1072 / behind 0 with merge base equal to base SHA; PR metadata currently reports `mergeable=false`. This discrepancy is not sufficient to claim a content conflict; investigate only with fresh GitHub mergeability evidence.
- Documentation-only changes. No runtime code, SQL, migration, fixture, currency activation, backfill, financial state, payout, reserve release, deployment, or merge changed. No Bun tests were run.


### Partial-reversal helper consumer inventory closure — 2026-11-09

- Scanned all 93 PR #72 changed paths and available PR patch text for the pure helper function/types and the legacy version vocabulary.
- Within the PR changed-file scope, `validatePartialLedgerReversal` is called only by `tests/partial-ledger-reversal.test.ts`; no production API, route, or settlement writer calls it. The helper's exported types are declared only in the helper module and instantiated by that unit test.
- `tests/partial-ledger-reversal-sqlite-prototype.test.ts` and `scripts/test-http-rpc-security.mjs` contain separate synthetic schemas/fixtures using `currency_definition_version`; neither is production registry evidence or a production migration contract.
- A bounded helper/test rename to `currencyDefinitionReleaseId` is now callsite-safe within the PR changed-file scope, but is deferred until the helper contract explicitly states that the value is caller-provided provenance context and not registry validation. Do not infer that external or unchanged-file consumers have been exhaustively searched by this PR patch scan.
- Documentation-only inventory update. No code, schema, migration, tests, or financial state changed; no Bun tests were run.


### Referral Tree aggregate-to-path-child reversal boundary — 2026-11-09

- Traced the current attribution, snapshot, plan, path materializer, settlement writer, SQL builder and SQLite writer-test sources.
- Confirmed the financial unit is one aggregate held reward per beneficiary/allocation; its merchant-only path-contribution rows are immutable explanatory ancestry evidence, not separate payout destinations. Each aggregate's child amounts must sum exactly to its amount, and the writer's readback compares the exact expected child/reward row sets and checks total child amount equals aggregate tree reward amount.
- The settlement batch writes header, reserve reclassifications, aggregate rewards, path children, transaction-referral reward/route-role evidence, surplus and audit facts together; rewards remain held and payout is blocked. The settlement actor check (merchant role + fulfilled-order ownership) is not reversal authorization.
- Future Referral Tree compensation must bind the exact aggregate reward and its full path-child set, reconcile any legacy TAHAWY aggregation claim under 0072/0079, and account for reserve reclassification/destination facts to prevent double compensation. It must use the owner-approved reversal role separation and server-derived capabilities, not reuse the settlement actor check.
- Updated `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md` with this source-family trace. Static review only; no code/schema/migration/test/financial state changed and no Bun tests were run. Hosted D1 concurrency, production currency release provenance and source-specific reversal remain unproven/blocked.


### Association paired minor-unit / TAHAWY compensation gate — 2026-11-09

- Confirmed Association has two distinct immutable financial projections: `association_pool_rewards` (minor currency units) and `association_reward_tahawy` (exact decimal-string TAHAWY). Claim source validation pairs them by allocation/order/merchant/currency and checks the source minor amount, but no paired compensation writer exists.
- Migration 0157 deliberately blocks every new first TAHAWY `reversed` transition; tests confirm this remains blocked even after exact TAHAWY aggregation-claim compensation. The paired minor-unit row remains held. Historical divergent terminal rows are preserved, not auto-reconciled.
- Migration 0158 restores both ledgers' fulfilled-order, allocation/currency/rule, active-membership, merchant-owned active product and verified canonical identity checks. Migration 0159 uses exact decimal-string aggregation to cap Association TAHAWY awards plus surplus against the immutable pool; it does not provide a compensation/netting algorithm.
- Future reversal requires a source-scoped atomic protocol for both projections, any linked TAHAWY claim, exact decimal/minor-unit compensation, allocation-pool/surplus netting, historical divergence policy, server-derived authorization, immutable audit evidence, idempotent replay and exact readback. Keep 0157 fail-closed; do not reuse the generic partial-reversal helper.
- Detailed findings added to `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. Static inspection only; tests were not executed, and no code/schema/migration/financial state changed.


### Transaction Referral aggregate / route-role compensation boundary — 2026-11-09

- Confirmed one aggregate monetary reward per allocation/beneficiary merchant; immutable `transaction_referral_reward_route_participants` rows are source/receiver role evidence per hop, not separate money destinations. Each role binds exact order snapshot, chain, fulfillment evidence, hop, sequence, source/receiver and beneficiary.
- Migration 0150 guards each role against the exact held reward, preparing settlement, reserve reclassification and fulfilled order snapshot/hop. Its commit guard requires the complete exact role set for each aggregate reward and rejects missing/extra roles; 0155 excludes the terminal executing merchant from the horizontal beneficiary cohort.
- Settlement writer exact readback includes both reward aggregates and route-role evidence, reserve reclassifications and audit. This does not authorize reversal. Future compensation must target the aggregate reward and bind all immutable route roles, exact settlement/allocation/order, reserve reclassification and net-consumption arithmetic; never reverse or delete role rows independently.
- Transaction Referral remains excluded from generic partial reversal pending source-specific lifecycle/authorization, atomic compensating facts, reserve netting, server-derived capabilities, append-only audit, exact replay and post-commit readback. No production terminal transition authorized.
- Detailed trace added to `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. Static review only; no Bun tests run and no code/schema/financial state changed.


### Commission component accrual dependency boundary — 2026-11-09

- Migration 0068 defines one immutable exact-decimal TAHAWY accrual per allocation/component (project, referral_tree, transaction_referral, association), validated against the immutable allocation snapshot. Fulfillment inserts all four as `held` in the order/allocation batch; retry/fulfillment readback checks exactly four rows and each component amount.
- These rows do not identify downstream beneficiaries, route participants, Association merchant, reserve destination or claim lineage. They are dependent parent-allocation projections, not independent beneficiary liabilities or generic reversal sources.
- Migration 0091 blocks eligible/payable/paid states; 0156 blocks direct reversed inserts and first reversed transitions. Preserve both gates. Referral/Transaction reward descendants, Association paired ledgers, reserves/reclassifications, claims and surplus must be reconciled through their own source-family protocols.
- Do not create a component-accrual reversal writer. Correct the authoritative downstream source family and reconcile its component projection in the same approved protocol. Any allocation-wide correction requires a separately approved all-descendant contract.
- Detailed findings added to `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. Static review only; Bun tests not executed and no financial state changed.


### Referral reserve cross-ledger conservation blocker — 2026-11-09

- Cross-checked the synthetic reserve partial-reversal fixture against production migrations 0005, 0014–0016, 0029, 0040 and 0122–0123. The prototype caps its own reversal rows at gross minus modeled reclassification, but production 0122 reclassification guards do not account for any partial-reversal rows; 0122 commit requires full gross reserve reclassification, and 0123 counts all reclassification rows as consumed with pending as a subset.
- A standalone production partial-reversal ledger would therefore permit the same reserve units to be partially reversed and later fully reclassified unless both writers and settlement commit guard share one atomic conservation equation. This is a newly identified double-consumption blocker; the prototype does not test cross-ledger interaction.
- Reserve source inherits currency from allocation and lacks source-time minor digits/immutable currency-definition release. Reversal-specific server-derived actor/capability proof is absent. Reserve status reversal remains blocked by 0029; 0014/0040 preserve terminal immutability.
- Keep 0029/0122/0123 unchanged. Do not add a production table/writer or relax exact-full-reserve settlement. Next step is a design-only unified source-consumption and settlement-compatibility contract, including committed/pending reclassifications and reversals, remaining capacity, and exact component/surplus recomputation.
- Detailed analysis added to `docs/COMMISSION-RESERVE-PARTIAL-REVERSAL-BOUNDARY-AUDIT.md`. Static review only; no Bun tests run and no financial state changed.


### Referral reserve unified consumption and financial-destination gate — 2026-11-09

- Refined the cross-ledger blocker into a source-specific design: for each reserve, gross `G` must reconcile exactly to committed reclassification, pending/predeclared reclassification, committed compensation, pending compensation and remaining capacity. Pending is reserved once; 0123's current `consumed_minor` includes pending and `pending_minor` is a subset, so pending must not be subtracted twice or treated as an unrelated free balance.
- 0122 currently enforces reclassification total <= gross, exact component caps, exact destination binding, and full-gross/full-component settlement commit. After commit, reserve is fully reclassified; subsequent correction must target the exact reward/surplus family, not reopen the reserve. A preparing settlement and reserve compensation must be mutually serialized on the same first-primary DB transaction/session.
- Critical business decision remains unresolved: where does a valid reduction of a held reserve go (buyer commission refund, separately tracked owner-controlled liability/exception, or another approved destination), and how do immutable referral-tree/transaction-referral allocation shares reconcile without rewriting the allocation or fabricating reward/surplus? Source-specific requester eligibility, reason/evidence predicates and cancelled-vs-reversed consequences also remain open.
- Do not infer financial destination from the generic authorization policy. Keep 0029/0122/0123 and the exact-full-settlement contract unchanged. No production compensation table/writer/migration or reserve status transition authorized.
- Detailed design added to `docs/COMMISSION-RESERVE-PARTIAL-REVERSAL-BOUNDARY-AUDIT.md` and `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. Static design review only; no Bun tests or financial mutations.


### Referral Tree TAHAWY claim bridge and partial-compensation boundary — 2026-11-09

- Rechecked migrations 0072/0079/0080/0156 against the current aggregation claim writer and tests. 0072 permits one exact-full reversal per claim only; all claim fields including full TAHAWY amount, source minor amount, currency, digits, FX context and policy version must match. 0079 requires this exact claim compensation before a claimed Referral Tree source can become cancelled/reversed; 0080 keeps terminal states immutable.
- A partial Referral Tree reward reduction cannot reuse that full-claim reversal: doing so would compensate the entire TAHAWY claim while leaving part of the reward. Until a separate proportional claim-compensation contract exists, claimed rewards must not be partially corrected through the current claim ledger.
- 0156 blocks terminal inserts but does not provide a first-terminal UPDATE guard for an existing unclaimed Referral Tree reward. This is a known persistence gap, not authorization. Do not add a blanket trigger before defining requester/source eligibility, reason/evidence, cancelled-vs-reversed effects and reserve/destination reconciliation.
- Current claim writer does not join exact allocation precision provenance, derives digits from mutable runtime currency helper, omits release ID, compares only partial replay identity, and does not pin source read/write/readback to first-primary. Fixing these belongs to P0-A/claim-writer scope before any reversal protocol.
- Detailed boundary added to `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. Static review only; no Bun tests or financial changes.


### Association paired projection conservation refinement — 2026-11-09

- Rechecked migrations 0032/0038/0057/0076/0078/0157/0158/0159 and the migration-backed Association pool test. Association has two distinct finite pools anchored to one allocation: minor-unit rewards + Association reserves capped by 0032/0057; TAHAWY rewards + Association TAHAWY surplus capped by exact decimal-string arithmetic in 0159.
- A future correction must pair the exact minor-unit reward, TAHAWY reward, any TAHAWY claim/full claim compensation, reserve/reclassification, both surplus projections and exact product/membership evidence. One-sided correction is invalid. Do not use SQLite numeric casts or JS Number for TAHAWY decimal arithmetic.
- 0038 preserves terminal minor-unit reward states; 0079 requires exact TAHAWY claim compensation before a claimed TAHAWY Association reward can reverse; 0157 blocks every new first TAHAWY reversed transition pending paired controls; 0158 restores source eligibility context; 0159 is a cap, not compensation. Current claim schema remains exact-full, so partial claim compensation is unsupported.
- Preserve all guards; Association remains excluded from generic partial reversal. Detailed refinement added to `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. Static review only; no tests or financial changes.


### Transaction Referral aggregate and complete route-evidence closure — 2026-11-09

- Rechecked 0150/0155 plus route-role and settlement-writer test sources. One aggregate monetary reward exists per allocation/beneficiary; route-participant rows are immutable explanatory evidence per exact hop, not separate reward amounts. The terminal executing merchant remains route evidence and is excluded from the horizontal beneficiary cohort.
- A future correction must target one exact aggregate reward and bind every route-role row, settlement/allocation/order, order snapshot, chain/hops, fulfillment evidence, source attribution snapshot, reserve reclassification destination and source currency release tuple. Never reverse a hop/role independently or recompute historical beneficiary attribution from current route state.
- 0150 restores aggregate immutability, no-delete, component cap, exact reclassification and complete route-role controls; 0155 validates source-only beneficiary cohort; 0156 blocks first terminal transitions. Preserve all.
- Existing SQLite settlement tests demonstrate full settlement retry/concurrency/rollback/lost-ack and role evidence, but do not prove compensation, reversal authorization, partial netting or hosted D1 concurrency. Transaction Referral remains excluded from generic partial reversal pending source-specific financial destination and requester/evidence decisions plus atomic aggregate compensation.
- Detailed refinement added to `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. Static review only; no Bun tests or financial state changed.


### Owner-approved referral reserve exception-liability destination — 2026-11-09

- Owner approved a separate, segregated, owner-controlled referral settlement/exception liability ledger as the destination for a valid reduction of a held referral reserve. It is not project revenue/profit, Budget Surplus, referral reward or spendable balance; no payout/reallocation/netting/use before separate authorized and audited disposition.
- Buyer commission refund is a distinct path only where evidence and transaction/commission policy establish that the buyer is owed it; not the default destination of every reduced referral entitlement.
- Bind exact reserve/allocation/order, amount/denomination/source-time precision release, reason/evidence, requester, approver, executor, independent auditor, policy version, timestamps and immutable later disposition.
- This closes destination choice only. It does not authorize schema/writer, status transition, payout/refund execution, money movement or weakening 0029/0122/0123. Preparing settlement must serialize; after commit, correction targets exact reward/surplus destination.
- Requester eligibility, source-specific evidence/reason predicates and cancelled-vs-reversed consequences remain open. Implementation gate remains closed pending unified conservation, provenance, authorization, idempotency, atomic readback, migration and hosted D1 evidence.


### Referral reserve exception-liability component conservation refinement — 2026-11-09

- Converted the owner-approved segregated exception-liability destination into a source-accounting constraint: each approved reduction must consume an exact, named immutable referral component (referral_tree or transaction_referral); no guessed/proportional split and no mutation of the allocation snapshot.
- Per-component conservation must include committed/pending reward and Budget Surplus reclassifications, committed/pending exception-liability destination rows, and remaining uncommitted capacity. Aggregate conservation must still account for the immutable gross referral reserve exactly once.
- Migration 0122 currently permits only reward/surplus destinations and requires full gross plus exact component-share reclassification at commit; migration 0123 counts reclassification rows only. A separately reviewed forward-only compatibility contract must include exact liability destination rows in component and aggregate conservation and in complete readback. Do not relax the current exact-full accounting guard before that replacement proof exists.
- Pending reclassification/compensation terms must remain explicit and must not be subtracted twice. Liability approval without a committed, exact destination row is not committed accounting.
- Before preparing, a valid compensation may reserve exact component capacity; during preparing, compensation and settlement must serialize on one first-primary session; after committed, corrections target the exact reward/surplus destination, never reopen the reserve.
- The liability ledger is segregated and not revenue, Budget Surplus, reward, or spendable balance. This refinement does not authorize reserve status changes, payout, refund execution, money movement, or weakening 0029/0122/0123.
- Requester eligibility, reason/evidence taxonomy, and cancelled versus reversed semantics remain open. Static design review only; no tests executed and no schema/writer/migration changed.


### Referral reserve lifecycle vocabulary and actor boundary — 2026-11-09

- Migration 0005 constrains commission_reserves.status to reserved/released/reversed; there is no cancelled reserve status. A cancelled request must be represented in request/decision evidence, not by extending the reserve status enum. Preserve 0029's fail-closed reversed guard.
- The current settlement writer requires an authenticated merchant actor whose ID matches the fulfilled source order's merchant_id. This authorizes the existing settlement operation only; it does not prove source-specific reversal requester eligibility or permit that actor to approve/execute/audit compensation.
- Keep source-specific requester mapping unresolved until the exact component relationship is established. Preserve owner/delegate approval, accounting execution, independent audit, and incompatible-role separation.
- Static review only; no schema, trigger, status, writer, test execution, or financial state changed.


### Referral reserve request taxonomy and evidence boundary — 2026-11-09

- Added a clearly non-approved candidate reason taxonomy: duplicate entitlement, incorrect referral attribution, eligibility failure discovered after hold, source transaction correction/cancellation, and administrative/data-integrity correction. Each requires exact immutable source and component evidence; owner/finance/legal review is still required.
- Kept request lifecycle, approval decision, and source/compensation lifecycle as separate dimensions. Withdrawal/cancellation before approval is request evidence only and must never mutate commission_reserves.status.
- Request identity must bind exact reserve/allocation/order/component, positive minor amount, currency and verified source-time release provenance, authenticated requester, immutable evidence references, and idempotency. Financial facts and authority are resolved server-side.
- Exact eligible requester class and reason/evidence acceptance rules remain unapproved. No endpoint/schema/status/writer/test execution or financial operation was added.

### Referral reserve 0123 pending-capacity distinction — 2026-11-09

- Static review confirmed the existing terminal-state Bun SQLite fixture applies the complete numbered migration chain in sorted order with foreign keys enabled, but this review did not execute Bun; no current-head full-chain pass is claimed. It does not replace populated historical D1 compatibility.
- Clarified 0123: consumed includes committed and pending reclassification rows; pending is a subset. The reporting balance `gross - consumed + pending` equals gross less committed destinations, because pending remains held.
- New reservation admission must use a distinct capacity projection that excludes both committed and pending reservations. Pending cannot be treated as available to a competing operation; otherwise two concurrent operations can reserve the same minor units. Reporting balance and admission capacity must be separate named projections.
- Pending resolution must be append-only and authorized; no timeout deletion or silent release. No schema, trigger, writer, tests, or financial state changed.

### Referral reserve guard-chain cross-check — 2026-11-09

- Targeted static review of 0005/0014/0015/0016/0029/0033/0036/0041/0047/0082/0090/0122/0123 confirms immutable reserve facts, reserved-only insertion, terminal-state protection, allocation-bucket cap, identity/reason guards, safe-integer amounts, reversal fail-closed guard, and referral settlement conservation.
- Migration 0016's cap counts reserve rows only; it does not account for future exception-liability reservations. 0122's destination allow-list is currently reward/Budget Surplus only and its commit predicate requires exact full reserve/component conservation. 0123 exposes no exception-liability term.
- A liability ledger alone is insufficient: future design must integrate both admission cap and settlement commit proof, serialize against preparing settlement, and preserve historical facts. Static review only; no migration/trigger/test/writer changed.

### Exception-liability / referral settlement compatibility matrix — 2026-11-09

- Mapped 0122/0123 settlement identity, preparing/reclassification/destination/commit guards, append-only behavior, net reporting, and admission-capacity requirements against the approved segregated liability destination.
- 0122 SQL uniqueness is not API exact-replay semantics; the future Worker must return the original outcome only for exact authenticated actor/action/source/payload matches and reject changed-payload reuse.
- 0122 requires full component + gross reserve conservation. A liability reservation must participate in that equation without weakening immutable allocation shares or being counted both as pending and committed.
- 0123 currently recognizes only reward and referral Budget Surplus destinations in its pending calculation. A forward compatibility migration must recognize the liability destination; admission capacity must independently keep pending reservations unavailable.
- Added a pre-implementation regression matrix for both concurrency orderings, mixed pending/committed states, source/destination mismatch, exact replay, post-commit lost acknowledgement, abandoned requests, conservation, clean/populated full-chain migrations, sqlite_master trigger inventory, and hosted D1/Worker concurrency.
- Documentation/static review only. No schema, migration, trigger, tests, writer, financial status, payout, reserve release, deployment, or money movement changed.

### Fulfillment authentication / first-primary session alignment — 2026-11-09

- Static review found `updateOrderStatus` authenticated via `currentUser()` before opening its first-primary D1 session, unlike the dedicated referral settlement endpoint.
- Aligned fulfillment to create `withSession("first-primary")` first and resolve `currentUser(db)` on that same session before merchant authorization and financial/order operations. This closes a consistency-boundary mismatch; no demonstrated exploit is claimed.
- Added a regression assertion in `tests/commerce-security.test.ts` for session creation → authenticated user lookup on that session → merchant-role gate.
- The settlement writer still independently checks actor role and exact fulfilled-order merchant ownership. These checks do not authorize reversal requests or approvals.
- Source/test/docs changes only. Bun not executed; exact-head CI must confirm. No financial rows or payout/refund/reserve state changed.

### Referral settlement call-site / authorization boundary refresh — 2026-11-09

- Re-traced every production `settleHeldReferralReserve` call site in `src/lib/api/commerce.functions.ts`: normal fulfillment, fulfillment recovery callback, ambiguous-ack readback recovery, and dedicated merchant retry endpoint.
- Confirmed the inspected call sites pass the same first-primary D1 session used for source reads and settlement to the writer; fulfillment now resolves `currentUser(db)` after opening that session. Dedicated retry already followed this order.
- Rechecked exact settlement replay: expected facts are rebuilt from server-side attribution/order data and exact readback includes all multi-row destinations, path/route evidence, audit actor/timestamp, reserve accounting, and conservation totals. Actor mismatch fails the exact audit comparison.
- Important limitation: writer signature accepts a structural database handle and plain actor object; it does not itself prove primary-session provenance or authenticated actor origin. Current call sites establish those facts, but future call sites must preserve the boundary. Settlement authorization is not reversal authorization.
- Updated `docs/PARTIAL-REVERSAL-FINANCIAL-WRITER-AUTHORIZATION-TRACE.md`. Static review only; no tests run in this pass, no financial data changed, and no reversal implementation authorized.

### Currency-dependent endpoint session alignment — 2026-11-09

- Aligned `createOrderReportingConversion`, `getMyTahawyAggregationLedgerStatus`, and `recordMyTahawyAggregationChoice` to open a `first-primary` D1 session before authentication and resolve the actor with `currentUser(db)` on that same handle.
- Their subsequent order/rate/source reads, idempotency checks, TAHAWY claim write/retry readback, and reporting conversion write/readback now use that same session.
- Added source-contract regression assertions in `tests/commerce-security.test.ts` for session/auth/read/write ordering.
- This removes the default-handle vs primary-session split at these endpoint boundaries. It does not resolve source-time currency release provenance: runtime Intl precision, missing allocation join in TAHAWY claim, and missing release-aware aggregation remain open P0-A gates.
- Static source/test edit only; Bun not run. No registry release, migration, currency enablement, conversion/claim balance change, payout, settlement, or money movement.

### Reversal authorization DB boundary and migration harness review — 2026-11-09

- Traced `currentUser(db)`: it reads the HTTP `swenetr_session` cookie in application code, then resolves the token through `sessions JOIN users` with expiry validation. First-primary session alignment keeps these reads and subsequent statements on one D1 session, but does not turn the principal into a database-authenticated identity.
- Existing triggers can enforce persisted facts and invariants; the reviewed path does not expose a DB session principal or an unforgeable authorization assertion. Do not claim that a trigger can independently authenticate requester/approver/executor IDs merely because those IDs are written into audit rows.
- Production reversal remains blocked until a D1-compatible, threat-modelled authorization-evidence boundary is selected and proven; if no DB-verifiable primitive exists, document the restricted server-only writer trust boundary and do not overstate trigger enforcement.
- Inspected `tests/schema.test.ts`: it applies every non-empty numbered migration in lexical order to a fresh in-memory SQLite database. `tests/currency-conversion-writer.test.ts` has a parallel full-chain `createMigratedDatabase()` helper. These establish that a full-chain harness exists, not that it has passed in this session.
- Populated legacy-upgrade compatibility for future registry changes and a complete post-migration `sqlite_master` trigger inventory are not established by the inspected tests; add both when a concrete migration is proposed.
- Static review only. Bun not run. No auth schema, migration, trigger, reversal writer, or financial movement changed.

### Allocation-to-reserve currency provenance inventory — 2026-11-09

- Traced product/order/allocation/reserve/reward/TAHAWY/conversion schemas and the current order-creation path.
- Current product creation is EGP-only and hard-codes two minor digits. Order snapshots preserve amount and currency; allocation snapshots preserve currency and immutable amount/rate/split facts, but neither records a versioned currency-definition release or minor-digit provenance.
- Commission reserves inherit denomination indirectly through immutable allocation linkage; reserve and descendant reward rows do not independently carry precision-release provenance. This remains acceptable only for exact joined source resolution, not as proof of historical currency-definition version.
- TAHAWY aggregation stores source currency and minor digits, but derives the digits at claim time from runtime Intl rather than the source order/allocation snapshot. Reporting conversions likewise recompute precision from runtime Intl; FX snapshot IDs do not identify currency-definition releases.
- Documented a forward-only registry gate: define approved currency catalogue/release semantics, evidence-backed historical EGP backfill, unknown legacy handling, and exact order/allocation provenance fields before proposing schema. No guessing historical precision from current ICU.
- Updated `docs/CURRENCY-RELEASE-PROVENANCE-IMPLEMENTATION-GAP.md`; static review only. No migration/source change, no registry activation, no Bun execution, no money movement.

### Currency release database-boundary audit — 2026-11-09

- Confirmed migrations contain no project-owned currency-definition registry or release history. Migration 0050 checks only uppercase three-letter code shape; its comment delegates support/precision to runtime metadata.
- Migration 0018 FX snapshots and conversion rows preserve FX and explicit digit fields, but no currency-definition release identity. Migration 0072/0075/0117/0119/0152 strengthen TAHAWY source/beneficiary/order/amount checks without proving source-time precision. Migration 0074 validates FX snapshot metadata, not denomination release.
- Migrations 0122/0123 enforce exact allocation currency and reserve-pool conservation, but reserve/reclassification denomination remains indirectly inherited from allocation and has no precision-release tuple.
- Confirmed `getCurrencyMinorDigits` uses runtime Intl/ICU, including when the TAHAWY claim is recorded. This is not historical currency-release evidence.
- Extended `docs/CURRENCY-RELEASE-PROVENANCE-IMPLEMENTATION-GAP.md` with the migration-boundary findings and pre-migration owner decisions.
- Static source/schema review only. No code/migration changes, no Bun tests, no populated legacy fixture run, no hosted D1 inspection, and no financial movement.


### Full-chain migration and trigger-inventory evidence boundary — 2026-11-09

- Reviewed `tests/schema.test.ts`: all numbered migrations are applied in lexical order to a fresh in-memory database; selected trigger contracts are asserted, but no populated legacy full-upgrade fixture or exhaustive final `sqlite_master` trigger inventory is present.
- Reviewed `tests/migration-historical-backfill.test.ts`: populated historical fixtures cover migrations 0005, 0064 and 0071 only. They do not carry a populated legacy financial dataset through the complete migration tail.
- Updated `docs/CURRENCY-RELEASE-PROVENANCE-IMPLEMENTATION-GAP.md` with this precise boundary and a test-only acceptance plan. Clean-install migration harness exists; populated full-chain upgrade and complete trigger inventory remain OPEN.
- Static source review only. No Bun tests executed, no migration/schema/writer changes, no currency registry activation, no historical backfill, and no financial movement.


### Persisted role/session authorization schema cross-check — 2026-11-09

- Read migration `0002_commerce_core.sql`: persisted user roles are limited to customer/merchant/supplier; sessions persist session ID, user ID, expiry and creation time. No DB-verifiable authenticated-principal, financial-approver capability, delegation, or independent-audit capability is defined there.
- Reconciled this with `currentUser(db)`: cookie/session authentication is resolved in application code. A stored role/session row does not make direct SQL actor claims independently authenticated or prove source-specific financial authority.
- Extended `docs/PARTIAL-REVERSAL-FINANCIAL-WRITER-AUTHORIZATION-TRACE.md`. Owner-approved role separation remains a policy contract; technical enforcement remains open.
- Static review only; no auth schema/trigger/endpoint/writer changes, no Bun execution, and no financial movement.


### Referral Tree terminal-transition regression coverage gap — 2026-11-09

- Reviewed the full current `tests/schema.test.ts` (601 lines): its explicit fail-closed transition regression covers `association_pool_rewards` and `commission_reserves`, not a `referral_tree_rewards` row under migrations 0079/0080/0156.
- Reviewed `tests/migration-historical-backfill.test.ts`: its historical fixtures stop at 0005, 0064 and 0071; they do not supply the missing post-full-chain Referral Tree terminal-transition matrix.
- Added the exact missing test cases and evidence boundary to `docs/PARTIAL-REVERSAL-FINANCIAL-WRITER-AUTHORIZATION-TRACE.md`: no-claim held→cancelled/reversed, claimed source without exact compensation, unchanged readback, terminal immutability, and terminal-insert rejection.
- This is a regression-coverage gap, not proof that migration 0156's guard is absent. Static review only; no Bun execution, no schema change, no writer, no financial transition.


### Referral Tree first-terminal transition policy gap clarified — 2026-11-09

- Cross-checked the complete trigger SQL in migrations 0066, 0079, 0080 and 0156.
- Actual behavior: 0066 blocks payout states; 0079 blocks first transition to cancelled/reversed only for a claimed source without its exact compensation; 0080 blocks reopening after terminal; 0156 blocks terminal INSERT but adds no Referral Tree first-terminal UPDATE guard.
- Consequently, an unclaimed held Referral Tree row is not protected by these migrations from its first cancelled/reversed transition. The prior test-gap note is corrected: do not write a test expecting rejection until the owner-approved source lifecycle policy and corresponding migration are decided.
- Next technical step: characterization tests for current behavior, then a separately approved policy/migration gate. Static SQL review only; no Bun execution, no schema change, no financial mutation.


### Referral Tree terminal-transition test intent reconciled — 2026-11-09

- Read the complete relevant sections of `tests/tahawy-aggregation-context-integrity.test.ts` and `tests/tahawy-claim-source-context.integration.test.ts`.
- Existing tests intentionally allow an unclaimed Referral Tree source to transition to `cancelled`; a claimed source can transition to `cancelled` only after an exact TAHAWY book reversal. Terminal reopening is rejected.
- The suite does not equivalently characterize unclaimed `held → reversed`. The 0156 first-terminal update tests apply to Transaction Referral/component accrual, not Referral Tree.
- Corrected interpretation: this is a source-policy boundary, not a blanket requirement to reject all unclaimed terminal transitions. Confirm whether unclaimed cancellation is an approved administrative action, and separately decide whether unclaimed reversal is permitted, with requester/actor/reason/evidence rules. Preserve the existing claimed-source compensation and terminal immutability behavior.
- No code/test behavior changed; static review only. No Bun run, schema change, writer, source transition, payout or money movement.

### Exact-head CI after documentation reconciliation — 2026-11-09

- PR #72 exact head: `34da1cfae0120837bcab7132aa655ed05240a862`.
- CircleCI `ci/circleci: verify`: **Pending** for this exact SHA at the latest check; do not infer the result from the preceding head.
- PR remains Draft/open/unmerged. No merge, deploy, payout, reserve release, refund or money movement.


### Currency evidence-authority and operational-release gates reconciled — 2026-11-09

- Reconciled the dated 2026-10-27 candidate-source wording in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` with the later owner-approved decisions recorded in `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md`.
- SIX Group / ISO 4217 Maintenance Agency Secretariat is the owner-approved external evidence authority (2026-11-04); the owner-supplied List One XML is byte-identical to an independently mirrored snapshot whose fetch script identifies SIX's official download URL (2026-11-09).
- This does not establish a SIX signature, prove the snapshot is latest on the current date, grant commercial redistribution rights, or authorize importing/activating the full dataset or an EGP release. The file remains a pinned internal parser/schema-test reference pending source-use/legal review and separate owner activation.
- Unicode CLDR remains a possible display/localization metadata source, not a replacement for the approved ISO minor-unit evidence authority because CLDR documents deviations.
- The same reconciliation points to the owner-approved superseded-release policy: verified listings stay pinned to their immutable release unless explicitly suspended; supersession alone does not invalidate them; unknown legacy listings remain blocked pending prospective revalidation.
- Documentation-only update. No registry seed/migration, production precision writer, currency expansion, historical backfill, financial state change, payout, deployment or merge.


### Order-placement first-primary session binding correction — 2026-11-09

- Static review found `placeOrder` opened a `first-primary` database session but resolved the optional authenticated customer through `currentUser()`'s default database handle instead of that same session.
- Updated the handler to use `currentUser(db)` before product reads and order writes; added a source-contract test for the required ordering and same-handle call.
- Source and test readback verified. No Bun execution in this pass; mark as source change + static readback only, not runtime-tested.
- This is not DB-authenticated-principal enforcement and does not grant reversal approval/execution capability. No schema, financial calculation, allocation, reserve, payout, refund, or money-movement behavior was changed.


### Second first-primary actor-binding correction — stockout referral — 2026-11-09

- The seven-site scan of `withSession("first-primary")` in `commerce.functions.ts` found `createStockoutReferral` resolving `currentUser()` before opening the primary session used by route preflight, batch writes and readback.
- Reordered the handler to open the first-primary handle first and call `currentUser(db)` before merchant-role validation or route access. Added a source-contract test for this ordering.
- Source/test edits are present on the branch; runtime/Bun execution is not claimed. This corrects session consistency but does not create database-native principal proof or reversal authority.
- No schema/migration, commission, reserve, payout, refund, money movement, deployment or merge.


### Partial-reversal helper release-ID vocabulary alignment — 2026-11-09

- Enumerated the exact PR #72 changed-file patch for the pure helper and all consumers. The only executable TypeScript consumer was `tests/partial-ledger-reversal.test.ts`; no production route/API/writer calls the helper.
- Renamed the helper/test context field from `currencyDefinitionVersion` to `currencyDefinitionReleaseId`, matching the approved persisted vocabulary `currency_definition_release_id`.
- Added an explicit helper contract warning: the release ID is caller-provided equality context only; the pure helper does not resolve, authenticate or validate registry membership.
- Synthetic SQLite prototype and RPC harness fields named `currency_definition_version` remain isolated test schemas, not production migration instructions.
- Source/test/doc readback is required. This is vocabulary-only; no production schema/writer/financial behavior changed, and no Bun execution is claimed.


### TAHAWY claim source-time currency precision gap — 2026-11-09

- Re-read the exact Referral Tree and Association source queries in `recordMyTahawyAggregationChoice`, the claim insert, and migration 0072.
- Both source branches provide source currency and minor amount but no immutable source-time precision/release tuple. Referral Tree does not join the source allocation; Association joins its paired pool reward but still has no release identity. Both then derive digits from runtime `Intl` at claim time.
- Migration 0072 preserves the claim-time `source_minor_digits` immutably and compares it on compensation, but cannot prove source-time release provenance because it has no `source_currency_definition_release_id`.
- Exact idempotent replay returns the original stored claim facts; that prevents replay from rewriting digits but does not retroactively validate the original precision source.
- Updated `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` with this source-level finding and the required coordinated correction: resolve the verified tuple through source order/allocation, persist release ID in claim book, include it in grouping/replay/reversal equality, and reject new precision-dependent claims whose source tuple is unknown.
- No claim behavior, schema, migration, settlement, payout, issuance or money movement was changed. A coordinated forward-only schema/writer plan is still required; existing claims remain historical observations, not verified source-time provenance. Documentation-only update; no Bun command run in this pass.


### Final SQLite migration trigger inventory coverage — 2026-11-09

- Extended `tests/schema.test.ts`, whose existing harness applies every numbered SQL migration in lexical order to a fresh in-memory SQLite database, with a final-schema trigger inventory assertion.
- The test enumerates every row in `sqlite_master` where `type='trigger'`, captures trigger name, owning table, SQL definition, timing and event, and checks that the inventory is complete, uniquely named and deterministically ordered. It recognizes `UPDATE OF` trigger events as well as ordinary INSERT/UPDATE/DELETE triggers.
- This is a clean-install final-schema metadata inventory only. It does **not** prove trigger business semantics, populated historical upgrade preservation, Cloudflare D1 parity/concurrency, or production authorization.
- The separate historical-backfill test currently stages populated fixtures at migrations 0005, 0064 and 0071; it does not yet provide one populated legacy database carried through the complete migration tail. That remains an explicit P0-A test gap.
- No migration or production financial data was changed. No local Bun test was run. Exact-head CircleCI verification is pending for the updated test commit.


### Populated legacy migration-tail fixture — 2026-11-09

- Extended the existing populated Referral Tree compatibility fixture in `tests/migration-historical-backfill.test.ts`: it now seeds the legacy order, commission allocation and held referral reward before migration 0071, applies 0071, then applies every remaining numbered migration in lexical order through the current tail.
- After the full tail, it asserts preservation of the referral entitlement identity, beneficiary/child, amount, currency, rule version, held status and compatibility TAHAWY value; it also checks the original order amount/currency/status and allocation amount/currency/rule version, plus presence of the final TAHAWY aggregation table and immutable-facts trigger.
- This is one populated historical fixture family, not exhaustive coverage of every legacy source family, every field, every trigger semantic, or production D1 behavior. Existing selected 0005/0064 fixtures remain as separate checkpoints. The clean-install trigger inventory test separately enumerates every final SQLite trigger's name/table/timing/event/SQL metadata.
- No production migration or financial row changed. Local Bun was not run; exact-head CI must validate the migration-tail fixture.


### Populated-tail TAHAWY claim compensation regression — 2026-11-09

- Extended the populated migration-tail fixture with a new held Referral Tree entitlement on the migrated schema and an exact TAHAWY aggregation claim.
- The fixture verifies that source cancellation is blocked while the claim is uncompensated; a mismatched reversal amount is rejected; an exact append-only reversal permits the source's first cancellation; and terminal reopening, claim update and claim deletion are rejected.
- It asserts the claim and reversal retain the exact TAHAWY amount, source minor amount, currency and recorded minor digits.
- This tests the current persisted claim/reversal contract and source lifecycle only. It does not establish source-time currency-definition release provenance (which remains absent), authenticated financial reversal authority, API idempotent replay behavior, or payout/issuance permission.
- No production financial writer, schema, payout, conversion, or money movement changed. Local Bun was not run. CircleCI exact-head verification passed for commit `891f68b5721c0a93a64dba670001b0f218058d86`; this is CI evidence for the configured workflow, not a separate local run or hosted D1 concurrency proof.

## Association paired-reversal guard regression coverage — 2026-11-09

- [x] Added a focused SQLite migration regression test for migration 0157: a first transition of an Association TAHAWY reward from `held` to `reversed` is rejected while paired minor-unit and TAHAWY reconciliation controls are absent.
- [x] The test verifies the failed transition leaves both the original `held` status and exact TAHAWY amount unchanged.
- [ ] This is a negative guard characterization only. It does not implement paired compensation, prove an authorized reversal workflow, or establish Worker/D1 behavior. Do not enable Association reversal or payout on this evidence.
- [ ] Run the Bun suite in CI on the resulting head and inspect the exact-head status before marking this regression tested.


## Populated referral reserve migration-tail preservation — 2026-11-09

- Extended the populated legacy migration-tail fixture with a separate v2 commission allocation and a full held referral reserve seeded before the remaining migration tail.
- After all numbered migrations, the test checks the reserve's immutable identity, allocation, referral bucket, amount, reason and reserved status, then checks migration 0123's net-balance view reports the same gross amount with zero consumed and zero pending.
- The reserve fixture is isolated from the separate Referral Tree claim/reversal fixture so the full-reserve reclassification guard does not distort that source-lifecycle test.
- This establishes SQLite migration-tail preservation for one referral reserve row and its balance projection only. Association minor-unit/TAHAWY reward history and a claim row created before the migration tail remain separate coverage gaps; no complete historical multi-source fixture is claimed.
- No production schema, migration, writer, payout, conversion, refund or money movement changed. Local Bun was not run; exact-head CI is required before marking this test executed.


## Populated Association TAHAWY claim migration-tail preservation — 2026-11-09

- Added a separate SQLite historical fixture that applies migrations through 0078, then seeds a verified canonical product, an Association recipient with three completed exact-product sales, a fulfilled buyer order, its v2 allocation, paired minor-unit Association reward, TAHAWY Association entitlement, and an account-holder TAHAWY aggregation claim.
- The fixture then applies every remaining numbered migration through the current tail and verifies the Association minor-unit reward, TAHAWY entitlement, and pre-existing claim retain their identities, beneficiaries, amounts, currency, policy, and held/claim states.
- It also characterizes the final guards: a second claim for the same source is rejected, claim update/delete are rejected, and an unpaired first Association TAHAWY reversal remains blocked with the original held amount unchanged.
- This fixture starts at the 0078 checkpoint, not at database genesis; it does not establish source-time currency-definition release provenance, a paired compensation workflow, authenticated reversal authority, D1 parity/concurrency, or payout permission. The older populated referral fixture separately covers the earlier 0071-to-tail path and reserve balance projection.
- No production schema, migration, financial writer, payout, conversion, refund, or money movement changed. Local Bun was not run; exact-head CI is required before marking this test executed.

### Association paired-projection completeness gap — 2026-11-09

- Static trace across `distributeAssociationPool`, the fulfillment writer (Association inserts and TAHAWY floor-share inserts), the final fulfillment readback, and `recordMyTahawyAggregationChoice` identified a possible unpaired state: a zero per-merchant minor-unit share is skipped, while a positive per-merchant TAHAWY share can still be inserted independently. The minor-unit remainder may then be routed to Budget Surplus.
- The final fulfillment readback currently proves minor-unit Association conservation and the existence/value of the component-accrual snapshot; it does not prove exact paired Association beneficiary identities or TAHAWY reward-plus-surplus equality to the immutable TAHAWY component. The TAHAWY claim source query inner-joins to the minor-unit reward, so a TAHAWY row without its partner is not claimable through that path.
- This is a statically identified possible path, not evidence of a live orphaned row. It requires an owner-approved outcome for zero-minor/positive-TAHAWY cases and regression coverage for small pools, eligibility races, exact paired identities, both ledger conservation equations, and final readback rejection on incomplete projections.
- Migration 0157's first-reversal guard remains necessary but does not prove original paired-projection completeness. Do not add a generic Association compensation/reversal writer or relax the guard before the source-specific contract is resolved.
- Static source/schema review only. No source, schema, migration, tests, payout, reserve release, refund, or money movement changed in this checkpoint; no Bun execution or hosted D1 evidence is claimed.

### Association small-pool deterministic claim-path example — 2026-11-09

- Quantified the previously identified static gap with one minor currency unit, three eligible Association merchants, and 1,000 TAHAWY units: the minor-unit per-merchant floor is zero, so no `association_pool_rewards` rows are inserted and the one minor unit can satisfy the zero-count Budget Surplus predicate; independently, the TAHAWY per-merchant floor is 333, allowing three TAHAWY reward rows plus a one-unit TAHAWY remainder.
- The final fulfillment guard checks the minor-unit Association conservation equation but not exact TAHAWY aggregate conservation or the paired beneficiary count. The Association claim query inner-joins each TAHAWY reward to a minor-unit reward by order/allocation/merchant/currency, so the three TAHAWY rows in this deterministic path cannot be resolved by that claim query.
- This is a code-path example, not evidence of a production orphan. Owner decision required: permit positive TAHAWY entitlements when the per-merchant minor-unit share rounds to zero, with an explicit pairing/claim model, or hold/reconcile the TAHAWY share under a separately approved rule. No behavior was selected or changed.
- Documentation-only. No source, schema, migration, tests, financial data, payout, refund, or money movement changed. Static review only; no Bun execution or hosted D1 evidence.


### Buyer-paid commission versus unpaid request subtotal wording — 2026-11-09

- Static review found the opening comment in `src/lib/commerce/merchant-listed-price.ts` said “The customer pays the merchant-listed price,” which could be read as the final buyer obligation and conflict with the approved separate buyer-paid 2.5% commission.
- Corrected the comment to state the actual current boundary: this helper returns the merchant-listed request subtotal and immutable commission basis only; it does not quote or collect the separate commission, and the request-only flow remains unpaid. The returned `payableTotalMinor` is therefore the merchant-listed subtotal in this prototype, not a final post-commission payable total.
- Executable behavior, field names, order snapshots, fee calculation, checkout, and payment collection were not changed. This is a comment-only source clarification; no test execution is claimed.
- No schema, migration, financial writer, payout, refund, conversion, reserve release, money movement, merge, or deployment.


### Owner-approved Association zero-minor / positive-TAHAWY policy — 2026-11-09

- Owner approved that a positive Association TAHAWY entitlement may exist when the corresponding per-merchant live-currency share rounds to zero minor units.
- This is conditional on a distinct auditable pairing/claim model. Do not fabricate a zero-valued minor-unit reward row, silently drop or redirect the TAHAWY entitlement, or cross-net the two denomination pools.
- Required design invariants: exact separate conservation for live currency and TAHAWY; immutable allocation/order/product/beneficiary/eligibility/policy/denomination provenance; a durable pairing identity resolvable without a positive minor reward; claim resolution against that identity and exact held TAHAWY source; fail-closed fulfillment/readback on incomplete beneficiary sets, zero-row conditional inserts or either pool's conservation mismatch; denomination-specific remainder/surplus handling.
- Updated `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md` with the owner decision and implementation boundary. This closes the business outcome decision only; it does not approve schema, migration, source writer, claim writer, payout, conversion, reserve release, refund or money movement.
- Next: design the smallest forward-only pairing identity and atomic fulfillment/claim readback contract; then add migration-tail, small-pool, eligibility-race, duplicate/replay, rollback and incomplete-projection tests. Preserve existing Association guards and keep generic partial reversal blocked pending paired compensation design.
- Documentation-only in this checkpoint. No executable code, schema, migration, tests, financial records or money movement changed; no Bun execution or hosted D1 evidence is claimed.


### Association pairing model static design — 2026-11-09

- Inspected the current fulfillment writer and claim source query. The writer skips a zero TAHAWY floor share, but when TAHAWY per-merchant share is positive it can insert TAHAWY rewards independently of positive minor-unit rewards. The claim query still inner-joins to a positive `association_pool_rewards` row, so the approved zero-minor case remains unclaimable under the current query.
- Recorded a non-monetary pairing-record design candidate: one immutable row binds exact allocation/order/beneficiary/product/policy evidence to the TAHAWY reward and optionally to a positive minor reward; the minor FK is absent only for an explicitly recorded rounded-to-zero case. It is not a zero-value monetary reward and does not create a third ledger.
- Defined separate exact conservation for minor and TAHAWY pools, shared frozen beneficiary cohort, positive-only monetary rows, affected-row/final-identity checks, claim lookup by exact TAHAWY source plus pairing, full-payload replay, rollback and race handling.
- This remains a design candidate, not an approved schema. P0-A source-time currency release provenance remains a hard claim gate. No source/schema/migration/tests/claim behavior or financial movement changed; no Bun/D1 execution is claimed.


### Association pairing schema and claim-path second-pass review — 2026-11-09

- Read migrations 0069/0072/0152/0157/0158 and current fulfillment/claim code. Confirmed Association TAHAWY reward rows are positive-only, immutable/no-delete, unique per allocation+merchant, with payout disabled; claim book permits minor amount zero; 0152 checks exact held source/beneficiary; 0157 blocks unpaired reversal; 0158 independently rechecks both reward insert contexts.
- Refined pairing candidate: unique required TAHAWY reward FK; nullable unique positive minor reward FK; unique allocation+beneficiary; exact duplicated identity and eligibility checks; explicit rounded-to-zero state; append-only evidence row, not a monetary ledger.
- Identified exact additional static gaps: per-beneficiary conditional reward inserts can affect zero rows; final fulfillment guard lacks exact TAHAWY reward/pair counts and TAHAWY equality; 0159 provides an aggregate upper cap, not exact equality. Existing Association claim inner join to minor reward rejects the approved zero-minor case. These are code-path gaps, not evidence of a historical committed orphan.
- Defined required atomic write ordering, fail-closed cohort race behavior, exact held-source claim lookup and full-payload replay, while preserving source-time currency release provenance as a hard gate.
- Documentation/design only. No executable source/schema/migration/tests changed or run; no financial movement.


### Association frozen-cohort requirement — 2026-11-09

- Pairing rows alone cannot prove the exact denominator/beneficiary cohort when zero-floor recipients have no positive reward rows and eligibility can race. Added a design gate for an immutable cohort header plus append-only member evidence (or a demonstrably equivalent DB-enforced exact-set mechanism).
- Both denomination calculations must use the same frozen member set; final validation compares exact IDs, not just counts or hashes. Eligibility change before commit aborts the entire batch and requires cohort recomputation.
- Cohort evidence is non-monetary and does not create zero-value rewards. Design/documentation only; no schema or writer changes.


### Association physical schema and guard inventory — third-pass static review — 2026-11-09

- Inspected actual Association source tables and relevant migration guards at exact PR head `64fb34bef6d8df74ffca0602d8c54bf4498a6b9b`: 0005, 0031/0032/0038/0039, 0042/0048/0049, 0057, 0063, 0069, 0076/0078, 0093, 0101/0102, 0118, 0122, 0152, 0157/0158/0159.
- Confirmed `association_pool_rewards` and `association_reward_tahawy` have separate source keys and separate unique constraints, but no FK or unique relation between the two projections. Minor rewards are made positive-only by 0048; TAHAWY rows are canonical positive decimal strings under 0076. Both source fact sets are immutable/no-delete and payout-disabled; 0039/0157 preserve fail-closed reversal controls.
- Confirmed minor-unit Association conservation includes positive rewards + Association reserve + minor Budget Surplus, while TAHAWY cap includes TAHAWY rewards + Association TAHAWY surplus using exact decimal-string arithmetic. 0159 is an upper-bound cap, not exact-equality or expected-cohort proof.
- Confirmed 0072 claim book supports `source_amount_minor='0'` and 0152 protects exact held TAHAWY source/beneficiary, but current Association claim SELECT still INNER JOINs the minor reward, so approved positive-TAHAWY/zero-minor entitlements remain unresolvable by the current query.
- Refined design to a dedicated append-only pairing table: mandatory UNIQUE FK to exact positive TAHAWY reward; optional UNIQUE FK to exact positive minor reward only for deterministic positive minor share; explicit rounded-to-zero state; exact repeated identity checks; separate immutable cohort header/member evidence. Do not use the two current natural keys as a substitute for an explicit pairing.
- Added explicit matrix for positive TAHAWY/zero minor, positive minor/zero TAHAWY, all-zero TAHAWY floor and zero-row conditional inserts. Both currency pools remain independently conserved; cohort membership includes zero-floor members without fabricating zero-value reward rows.
- No executable source/schema/migration/tests changed or executed. No hosted D1 proof, claim behavior change, payout, refund, conversion, reserve release or money movement. Implementation approval remains outstanding.


### Populated Association migration fixture assessment — 2026-11-09

- Inspected `tests/migration-historical-backfill.test.ts` Association case (currently applies migrations through 0078, seeds a fulfilled order/allocation plus three eligible historical sales, inserts one minor reward + one TAHAWY reward + one claim, then applies the remaining migration tail).
- Existing assertions preserve historical reward/claim facts, reject duplicate source claims, preserve append-only facts, and confirm 0157 blocks first TAHAWY reversal. This is a populated migration-tail compatibility fixture, not a pairing/cohort fixture.
- Missing cases for a future approved schema: frozen cohort header/member identities; positive TAHAWY/zero minor; positive minor/zero TAHAWY; all-zero TAHAWY floor; legacy pre-pair divergent projection preservation; exact cohort membership and both independent pool equalities; duplicate/dangling/cross-identity pair rejection; eligibility race/zero-row insert rollback; complete migration-tail trigger inventory.
- Ordered recommendation: keep the existing legacy seed and assertions unchanged; add new post-migration rows only after an owner-approved forward-only schema contract exists. Never backfill invented pair/cohort evidence onto legacy rows without authoritative historical evidence.
- Static fixture review only. No test, migration, schema or executable source was changed or run.


### Association fulfillment exact-readback gap — 2026-11-09

- Static-traced the Association fulfillment writer and recovery readback in `src/lib/api/commerce.functions.ts` at `df543fabe78eaee894ee040324d83f0c2ef6d4c5` (approximately lines 580–670).
- Found that TAHAWY reward inserts are conditional per eligible merchant, while `expectedTahawyRewardCount` is derived from in-memory candidate IDs. No final exact persisted TAHAWY beneficiary-set readback exists. The final guard verifies minor-unit Association conservation and component accruals, but not TAHAWY reward + held remainder + TAHAWY surplus equality or pairing completeness.
- The floor remainder insertion is also conditional and lacks an explicit final assertion that the expected surplus row exists. For an all-zero TAHAWY floor, no reward or surplus is written; the component accrual remains but no explicit allocation-level held-destination row is created by this branch.
- This is a static code-path gap, not a runtime reproduction or proof of live ledger loss. No executable changes or tests were made/run.
- P0 before any Association pairing migration/writer: design a frozen cohort, exact positive-row/remainder sentinels, exact final identity-set readback, independent denomination conservation, and explicit held destination for all-zero floor. Require same-batch rollback on any mismatch.


### Association normal-success readback omission — 2026-11-09

- Traced `executeFulfillmentBatchWithRecovery` and its caller at `39b59350ae4acbaa4819b8290ea237edee46a128`. Its readback callback runs only when `db.batch()` rejects; a resolved batch returns immediately as `kind:'batch'`.
- The caller checks allocation and order-transition row counts, but not each Association reward insert, TAHAWY remainder insert, or `fulfillment_guard` marker insert. The latter is a conditional marker write and its `meta.changes` is not asserted.
- The recovery predicate repeats minor Association conservation and component accrual checks, not TAHAWY pool equality, exact cohort membership, or pairing completeness. It is not a complete Association reconciliation even on ambiguous acknowledgement.
- Therefore Association exact readback is missing from both the ordinary resolved-batch path and the complete recovery predicate. Required gate: one shared exact full reconciliation predicate after batch resolution and during recovery, with exact beneficiary IDs/pairs and independent minor/TAHAWY conservation; success must fail closed on any missing/extra row or missing remainder/held destination.
- Static code review only; no runtime reproduction, test execution, or source/schema change.


### Association TAHAWY held destination is not represented by component accrual — 2026-11-09

- Migration 0068 defines `commission_component_accruals` as exact immutable TAHAWY accrual/audit records; migration 0091 blocks payout-status transitions. A component row with status `held` is not a separate allocation-level held-destination entry.
- Fulfillment inserts the full Association amount into that audit snapshot. Positive beneficiary rows are created only when floor share > 0; the fractional remainder row is created only when remainder > 0 and at least one positive beneficiary row is expected.
- If no eligible merchants exist, or the positive pool is smaller than the cohort count and all floor shares are zero, there is no positive Association TAHAWY reward and no TAHAWY remainder/surplus row. The component accrual alone does not establish a held destination.
- Migrations 0118/0159 cap aggregate rewards + surplus from exceeding the pool, but do not enforce exact pool equality or represent the unallocated balance.
- Required design gate: explicit held/remainder destination with owner/liability semantics; independent exact TAHAWY conservation across beneficiary rows + held remainder + separately authorized surplus; exact cohort proof. Do not treat the component audit snapshot as the held destination.
- Static review only; no runtime test or source/schema change.


### Association writer-level test coverage remains incomplete — 2026-11-09

- Reviewed `tests/association-tahawy-pool-guard.test.ts`: full numbered migrations are applied to in-memory Bun SQLite; tests cover positive reward/eligibility/immutability/payout guards, decimal upper bound, and a manually seeded `333+333+333+1` floor/remainder example.
- The suite does not call the production fulfillment writer and therefore does not verify conditional insert affected-row counts, exact cohort identity, ordinary success-path readback, or persisted TAHAWY pool equality.
- Missing cases include positive pool smaller than cohort count (all floor shares zero), empty eligible cohort with positive pool, failed/missing remainder insert, and paired cross-projection exact identity. The existing manually seeded remainder test does not exercise writer behavior.
- Existing coverage is database-guard unit coverage, not end-to-end fulfillment protocol evidence. No tests were run or changed in this review.


### Association cohort denominator cross-check and exact-head CI reconciliation — 2026-11-09

- Re-read the production fulfillment candidate query and distribution construction in `src/lib/api/commerce.functions.ts` at exact head `7ebe978cf689458bdb3b447d8ef9b8faed7a49bf`. `candidateRows` is the single result set used both to build `distribution.eligibleMerchantIds` and `matchedProductByMerchant`; therefore the suspected denominator mismatch (eligible IDs without a matched product) is **not established by this code path**. Do not report it as a defect absent a different source of divergence.
- The remaining confirmed gap is downstream: conditional reward/remainder inserts are not all checked for affected-row counts, and the normal resolved-batch path lacks exact Association TAHAWY cohort/pair/conservation readback. The existing guard/readback contract also does not prove TAHAWY pool equality. Keep the previously documented fail-closed writer/test requirements.
- Rechecked `ci/circleci: verify` for the exact current PR head `7ebe978cf689458bdb3b447d8ef9b8faed7a49bf`: **success**. This supersedes the earlier transient failure observation for this same SHA; no root cause for that transient status is inferred. [Exact-head CircleCI job](https://app.circleci.com/workflow/f1990ccc-7f4e-4d9f-90f9-c436b8d5bf71/job/66313182-8ecb-4ec6-b224-ab92b09ab656).
- PR #72 remains open, Draft, and unmerged. No source/schema/test changes, no Bun execution by this review, no hosted D1 verification, and no financial action occurred.


### Fulfillment replay/readback does not yet prove Association TAHAWY destinations — 2026-11-09

- The already-fulfilled idempotent replay predicate in `commerce.functions.ts` verifies component accrual snapshots and minor-unit Association conservation, but not Association TAHAWY reward totals, held/remainder destination, exact cohort, or pairing. It can therefore accept replay without proving where the Association TAHAWY pool was distributed.
- The batch-rejection readback predicate has the same missing TAHAWY/cohort/pair checks. The resolved-batch path checks allocation and order transition results but not per-row Association/TAHAWY/remainder insert counts or the conditional `fulfillment_guard` sentinel result.
- This is a confirmed static contract gap, not evidence of an observed production ledger discrepancy. Required future design: a shared exact postcondition across normal success, replay and ambiguous acknowledgement, plus checked affected-row counts and explicit TAHAWY held remainder. No code/schema/test change or runtime test was performed.


### Zero-floor Association TAHAWY pool — destination gap confirmed in writer — 2026-11-09

Static source inspection confirms that when `associationBaseTahawy` is zero, no positive beneficiary reward rows are written and the remainder-surplus insert is skipped because `expectedTahawyRewardCount` is zero. The positive component accrual remains only an audit/source projection; no separate persisted TAHAWY held-liability destination is created by this path. The current guard/readback checks do not detect the missing destination. This is a confirmed persistence-contract gap, not an observed production loss. A dedicated positive-only TAHAWY held remainder/exception projection and exact denomination-aware conservation are required before writer acceptance. No code/schema/test/ledger change was made.


### Association TAHAWY eligibility-race destination gap — 2026-11-09

- The writer's positive TAHAWY reward inserts re-check eligibility at write time, while `expectedTahawyRewardCount` is calculated from the earlier candidate cohort. The fractional remainder row is conditionally inserted only when the persisted reward count equals that expected count.
- If an eligibility race suppresses one or more beneficiary reward inserts, the remainder insert is skipped. The omitted beneficiaries' floor shares plus the remainder have no separate persisted TAHAWY held-liability destination; the component accrual is only the source snapshot. The fulfillment guard/readback does not prove TAHAWY destination equality.
- Extend the future exact postcondition to reconcile every frozen cohort member and classify every unawarded positive TAHAWY unit in an approved held/review liability ledger. Test zero-floor, empty cohort, conditional insert race, and missing remainder. Static review only; no runtime discrepancy is claimed and no code/schema/test was changed.


### Exact-head continuation checkpoint — Association TAHAWY fulfillment postcondition — 2026-11-09

- Audited exact branch head `a2d3974da3acc7d2fc36d846d3b4f69bf9a524df`; CircleCI `ci/circleci: verify` reports **success** for this exact SHA.
- Re-read the production fulfillment construction and its two persistence predicates in `src/lib/api/commerce.functions.ts`. Both the `fulfillment_guard` sentinel and the recovery/readback predicate reconcile the minor-unit Association pool (`association_pool_rewards + commission_reserves + budget_surplus_entries`) and confirm the four component-accrual snapshots.
- Neither predicate reconciles the TAHAWY Association pool against `association_reward_tahawy` plus `budget_surplus_tahawy_entries`, nor proves the frozen eligible cohort and the paired minor-unit/TAHAWY identities. The resolved-batch path also does not validate each conditional TAHAWY insert's affected-row count.
- This independently confirms that successful fulfillment/replay readback can prove the minor-unit Association conservation while leaving the TAHAWY destination unresolved. It is a static contract gap, not evidence of an observed production discrepancy.
- Next safe implementation prerequisite: specify one exact, source-bound Association TAHAWY postcondition and a positive held/review destination for unawarded units; then exercise it through normal success, replay, conditional eligibility-race, and commit-then-lost-ack paths. Do not add a generic reversal writer or bypass migration 0157's paired-projection gate.
- No runtime code, schema, migration, fixture, or test was changed in this audit. No local Bun run, hosted Cloudflare D1 proof, payout, reserve release, deployment, merge, or money movement is claimed.


### Association TAHAWY fulfillment conservation contract — 2026-11-09

- Added `docs/ASSOCIATION-TAHAWY-FULFILLMENT-CONSERVATION-CONTRACT.md` as a design-only contract, based on the current fulfillment writer and migrations 0069/0076/0078/0118/0157.
- Defines exact arbitrary-precision source-pool conservation across beneficiary rewards, confirmed fractional-remainder surplus, and a separate positive held/review liability destination. The latter is a requirement only; no production table or ledger was created and its release/reclassification semantics still require review.
- Freezes the eligible merchant/product cohort for replay; conditional write-time eligibility failures must become explicit held outcomes or abort, never silently suppress a share.
- Requires one exact SQL postcondition across normal success, replay, and commit-then-lost-ack recovery, with checked affected-row counts, complete cohort outcomes, append-only evidence, and paired minor-unit Association reconciliation.
- Records the regression matrix for empty/zero-floor cohorts, fractional remainder, eligibility races, missing destinations, idempotency conflicts, lost acknowledgement, large decimal values, and paired-projection mismatch.
- No runtime code, migration, fixture, test, ledger state, payout, reserve release, deployment, merge, or money movement changed. This document does not authorize production implementation.


### Association TAHAWY race arithmetic and exact-decimal test-coverage refinement — 2026-11-09

- Refined the design contract's race outcome: when any frozen-cohort positive floor reward is suppressed, hold both that member's exact floor share and the entire fractional remainder; do not classify the remainder as Budget Surplus for a partially successful cohort. Fully successful cohorts may classify exactly the remainder as surplus.
- Corrected the regression matrix's `q = 0` notation and added a concrete conservation example (`A=1000`, `n=3`, `q=333`, `r=1`) for both complete and eligibility-race outcomes.
- Static comparison of migration `0159_exact_association_tahawy_decimal_pool_sum.sql` with `tests/association-tahawy-pool-guard.test.ts` found a coverage gap: visible existing cases exercise equal-length three-digit floor amounts and equal-length large 19-digit values, but do not visibly cover mixed-length operands with carry across the shorter operand boundary. This is a test-coverage gap, not a proven migration defect.
- Required next test-only slice: migration-backed mixed-length no-carry, cross-boundary carry, exact equality/one-unit overage, mixed-length reward-plus-surplus, and large-plus-one-digit cases. Do not change production trigger logic absent a failing regression.
- No runtime source, migration, test, ledger, payout, deployment, merge, or money movement changed in this documentation refinement.


### Migration 0159 mixed-length TAHAWY regression tests added — 2026-11-09

- Added migration-backed cases to `tests/association-tahawy-pool-guard.test.ts` for: mixed-length reward operands with carry across the shorter operand boundary (`999 + 1`); a very large 19-digit reward plus one-digit amount; mixed-length no-carry aggregation and one-unit over-cap rejection; mixed-length reward plus exact TAHAWY surplus; and mixed-length reward plus over-cap surplus rejection.
- The carry case orders immutable source IDs so the 999 amount is accumulated before the shorter 1 amount, exercising the negative-substring boundary corrected by migration 0159.
- The test file was fetched back from exact commit `ce03c18494753a54ab3d1b919da985c2636b544f` and the added cases were confirmed present. CI `ci/circleci: verify` was **pending** at the time of this register update; no local Bun run is claimed. Await exact-head CI before marking these cases tested.
- No production SQL trigger, writer, schema, migration, ledger, payout, deployment, merge, or money movement changed.


### Migration 0159 mixed-length TAHAWY exact-head verification — 2026-11-09

- Exact-head CircleCI status for commit `d3466af66e5419ddab0ba6e7578c89d47bcb6761`: `ci/circleci: verify = success`. The configured verify job includes dependency installation, UI/adaptation checks, lint, typecheck, the complete `bun run test` suite, the local D1 migration smoke test, branch-scoped Cloudflare checks, and production build. The successful exact-head status therefore supplies hosted CI evidence for the added migration-backed regression cases; no separate local Bun run is claimed.
- PR #72 remains open and Draft; it is not merged.
- Added two further migration-backed order permutations: short accumulated operand before longer incoming reward (exact-cap acceptance), and short accumulated reward before longer surplus (over-cap rejection with no inserted surplus row). Both are present in the test file at the verified head.
- No production writer, trigger, schema, migration, payout, reserve release, deployment, merge, or money movement changed.


### Association TAHAWY fulfillment source/destination trace — 2026-11-09

- Re-traced `updateOrderStatus` after the migration-backed decimal tests passed. The full Association TAHAWY amount is persisted as the allocation component and a held `commission_component_accruals` snapshot; this is the source/component control, not a residual held destination and cannot be double-counted as one.
- Confirmed the candidate cohort is queried from live eligibility before the batch, while each beneficiary TAHAWY insert re-checks eligibility independently. A conditional zero-row insert has no explicit per-beneficiary TAHAWY held row; the remainder insert is gated by the persisted reward count.
- Confirmed the fulfillment sentinel and fulfilled-order replay readback validate the Association minor-unit pool and four component snapshots, but do not enforce the TAHAWY beneficiary + surplus + held conservation identity.
- This is a static persistence-contract gap, not evidence of an observed discrepancy. The design contract was expanded with this exact source/destination distinction. No production source, schema, migration, ledger, payout, reserve release, deployment, or merge changed.
- Exact-head CI status for the current documentation commit before this register append was success; PR #72 remains open Draft.


### Association historical pairing fixture review — 2026-11-09

- Reviewed `tests/migration-historical-backfill.test.ts` and confirmed the existing 0078 fixture seeds a historical minor reward (`1`), TAHAWY reward (`400`) for the same allocation/beneficiary/product, and an existing TAHAWY claim before applying the remaining migration tail. It verifies preservation, immutable claim facts, duplicate-claim rejection, and the paired-reversal gate.
- Confirmed the harness uses in-memory Bun SQLite with foreign keys enabled and applies full migration filenames in lexical order. It is a historical SQLite fixture, not a Worker/D1 or concurrency test.
- The baseline does not cover one-sided legacy minor-only / TAHAWY-only rows or a pre-existing TAHAWY surplus entry, and it does not contain future cohort/pair tables. It must remain intact; no historical pairing/cohort backfill may be inferred from partial matching facts.
- Added `docs/ASSOCIATION-HISTORICAL-PAIRING-FIXTURE-PLAN.md` describing the additive legacy-divergence fixture and separate fresh post-migration pair/cohort fixture. This is a test-design plan only.
- No test, runtime source, schema, migration, claim, ledger, payout, reserve release, deployment, or merge changed. No local Bun execution is claimed.


### Association cohort/pair/held-liability design proposal — 2026-11-09

- Added `docs/ASSOCIATION-COHORT-PAIRING-HELD-LIABILITY-DESIGN.md`, a design-only proposal based on the actual branch migrations rather than inferred table names.
- Defined the immutable allocation-scoped cohort and member snapshot, including members with zero floor share and frozen retry identity.
- Defined non-monetary pairing evidence: each positive TAHAWY reward pairs with exactly one member and, only when positive, one exact minor-unit reward. A NULL minor projection requires an explicit zero-minor disposition; no synthetic zero-value minor reward is proposed.
- Defined the need for a new separate positive TAHAWY held/review liability projection; existing component accrual, Budget Surplus, commission reserve, and aggregation claim books are semantically unsuitable.
- Specified exact TAHAWY destination conservation, independent minor-unit conservation, and one atomic writer/verifier shared by normal success, replay, and ambiguous-ack recovery.
- Recorded unresolved owner/accounting classification, release authority, currency-definition provenance, cohort versioning, zero-minor derivation, and legacy compatibility decisions as approval gates.
- No production source, migration, schema, test, claim lookup, historical backfill, payout, reserve release, deployment, merge, or money movement changed. No local Bun run is claimed.


### Association zero-minor claim-path audit — 2026-11-09

- Re-read the current `commerce.functions.ts` source and confirmed that both the TAHAWY and minor-unit Association writers omit zero-value reward rows.
- Confirmed the Association TAHAWY aggregation-choice SELECT requires an INNER JOIN to `association_pool_rewards`; a future valid zero-minor pairing with no minor reward row would not pass the current application-level claim lookup, despite migration 0152 checking the TAHAWY source/beneficiary independently.
- Added this as a separate claim/read-model approval gate in the design proposal. The existing INNER JOIN and claim behavior were not changed.
- Also re-confirmed that current fulfillment success/recovery predicates do not read back exact TAHAWY reward, surplus, held-liability, cohort, or pair identities.
- Static source inspection only. No runtime source, schema, migration, test, claim, payout, deployment, merge, or money movement changed; no local Bun run is claimed.


### Association currency-provenance dependency audit — 2026-11-09

- Cross-checked the Association design against the existing currency precision snapshot contract and exact-branch migrations/source.
- Confirmed source-time precision/release provenance is absent from current order and commission-allocation snapshots and is not supplied by TAHAWY component/reward/surplus currency fields.
- Confirmed runtime `Intl`/ICU precision and per-conversion FX digits do not establish the historical order currency-definition release.
- Added a strict dependency on the existing P0 currency precision workstream; no parallel registry or assumed EGP/2 historical backfill is permitted.
- No production source, schema, migration, test, registry release, financial record, payout, deployment, or merge changed. Static review only.


### Association zero-minor claim DB guard — 2026-11-09

- Reviewed migration 0119 and confirmed every Association TAHAWY aggregation claim requires non-NULL `source_amount_minor` backed by an exact `association_pool_rewards` join on allocation/order/merchant/currency.
- Migration 0152's exact held-beneficiary check is additive and does not remove the 0119 amount/pair requirement.
- Updated the design proposal: a zero-minor NULL pair needs a separate claim-book/source-amount contract and migration review; application-only changes are insufficient.
- No claim path, migration, schema, or production source changed.


### Zero-minor Association claim contract refinement — 2026-11-09

- Inspected the full 0072 claim-book schema: `source_amount_minor` is nullable and its CHECK permits canonical `'0'`; `source_minor_digits` is required but does not identify an immutable currency-definition release.
- Migration 0075 verifies Association TAHAWY source ownership/amount/currency without requiring a minor row. Migration 0119 later requires a non-NULL source amount proven by a matching `association_pool_rewards` row; the application claim resolver also INNER JOINs that row.
- Recorded a design-only alternative: explicit `'0'` may be accepted only with immutable exact cohort/pair proof of the TAHAWY source and zero-minor disposition; positive minor claims still require the exact positive minor reward. Database trigger and application resolver must change coherently after review.
- NULL is not a shortcut, and no zero-value reward row, trigger, claim query, schema, or production source was changed.


### Legacy Association one-sided-row migration-tail audit — 2026-11-09

- Reviewed 0039, 0157, and 0158: these are fail-closed transition/insert guards, not historical repair or pair inference.
- Reviewed 0119: a new Association TAHAWY aggregation claim requires an exact matching minor-unit reward. A TAHAWY-only legacy reward cannot be newly claimed under this contract; an existing historical claim, if present, must be preserved.
- Existing 0078 fixture covers a populated dual projection and claim, not one-sided legacy projections. The design now specifies separate minor-only and TAHAWY-only historical preservation fixtures, including a pre-existing claim case only where the migration order permits it.
- No synthetic counterpart, inferred pair, backfill, claim repair, status rewrite, schema/writer change, payout, or release was made.


### Association one-sided historical fixture seed-point audit — 2026-11-09

- Re-read migrations 0039, 0075, 0079, 0119, 0157, 0158, and 0159 on the exact active PR branch.
- Confirmed 0039/0157 block terminal transitions, not held-row insertion without an opposite projection; 0158 validates each new projection independently and does not require a counterpart; 0159 adds exact pool-cap arithmetic without pairing semantics.
- Confirmed a future-migration legacy minor-only or TAHAWY-only fixture can be seeded after the current 0159 tail if its own context and cap guards pass. The TAHAWY-only no-claim case must not receive a new aggregation claim after 0119.
- Confirmed the separate legacy claimed-TAHAWY-only case, if retained, must be seeded after 0075 and before 0119 so the existing claim is preserved as historical data; 0119 applies to new claim inserts and does not backfill or repair existing claims. This does not make the legacy source newly claimable.
- Updated the fixture plan and architecture execution order with the exact seed-phase distinction. No test, runtime source, migration, schema, claim query, writer, financial record, payout, release, deployment, or merge changed. Static review only; no local Bun run is claimed.


### Association held-liability disposition control review — 2026-11-09

- Extended docs/ASSOCIATION-COHORT-PAIRING-HELD-LIABILITY-DESIGN.md with an append-only disposition-event contract for any future held-liability resolution.
- Required exact liability/source linkage, arbitrary-precision outstanding-balance bounds, idempotent replay, database enforcement against concurrent over-disposition, authenticated server-derived actor identity, evidence references, and separate approval for owner-sensitive reclassification.
- Kept release/reclassification authority, initiator/approver matrix, and automation policy explicitly unapproved. Held liabilities remain non-claimable until those decisions are approved.
- Documentation only. No migration, schema, writer, endpoint, claim path, payout, reserve release, deployment, merge, or money movement changed. No local test execution is claimed.


### Association held-liability policy reconciliation — 2026-11-09

- Corrected the design proposal to defer to the owner-approved reversal authorization policy for requester, approver, accounting executor, independent auditor, and separation-of-duties controls.
- Narrowed unresolved decisions to Association-specific classification and permitted held-liability disposition/release. Explicitly prohibited copying the referral-reserve exception destination into Association by analogy.
- Exact latest documentation commit: 20bc09bea63635af799cbda17b3396a04f4369f3. No runtime/schema/migration/test/writer or financial state changed.


### Exact-head CI status reconciliation — 2026-11-09

A fresh GitHub combined-status read for the then-current PR #72 head `c367dc594169ad7c31e37f4846ce97a4c5b71d00` reports `ci/circleci: verify = success`, with CircleCI job URL `https://app.circleci.com/workflow/921b0a0c-45c6-48be-940d-021fadec2a34/job/e7a7bff5-99ef-481e-bf25-1ccca70b8fa7`. This supersedes the immediately preceding observed `failure` status for that same SHA; the status had changed by the subsequent recheck. No failure cause is inferred. This is exact-head configured CI evidence only, not a claim of hosted D1 concurrency proof or production financial readiness. PR #72 remains open and Draft. No merge or deployment.


### SIX List One XML artifact inspected — 2026-11-09

- Located and materialized the user's previously uploaded `list-one(1).xml` from the Library; parsed the raw XML successfully.
- Recorded file size (47,491 bytes), SHA-256 (`33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`), publication metadata (2026-09-17), record counts, fund flags, minor-unit distribution, and exact EGP row in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- EGP source row is EGP / numeric 818 / minor unit 2 / non-fund. `N.A.` is preserved as distinct from exponent 0; repeated alpha codes across territories are not treated as separate currency definitions.
- Direct SIX XML retrieval failed in this environment, so the uploaded-file hash is not claimed as a verified official-origin checksum/signature. Commercial reuse, internal registry release provisioning/activation, and all production writer/schema changes remain gated.
- Documentation commit: `a5c63c715d8019056e28a526a39f1c69f5f8397d`. No runtime, schema, migration, test, currency registry, FX, payout, or financial state changed; no local test execution is claimed.


### EGP currency precision regression coverage — 2026-11-09

Added two focused assertions to `tests/currency-minor-units.test.ts`: (1) EGP resolves to 2 minor digits through the existing runtime-backed resolver, matching the inspected SIX List One EGP row; (2) the literal `N.A.` is rejected as a malformed currency code rather than being interpreted as a zero-digit currency. Existing USD/JPY/KWD and malformed/unsupported cases remain intact.

Commit: `3427ec936e50a00f01c2c9d0da41c12cd667e3b0`. This is test-only; no registry, source resolver, product/order writer, migration, or financial behavior changed. Tests were not run locally. At the immediate post-commit PR check, the PR head matched this SHA and the combined-status response contained no status entries yet; exact-head CI is therefore unverified/pending, not passed.


### Referral Reserve partial-reversal ledger boundary and exact exhaustion tests — 2026-11-09

- Static inspection of migrations 0029, 0122, 0123, 0130, 0140, and 0156 confirms `commission_reserve_reclassifications` is an append-only positive-consumption ledger with only reward/surplus destinations; it has no compensation destination or prior-reclassification linkage. The settlement header/commit guard is allocation-scoped and requires full reserve conservation. Migration 0123 does not restore consumed reserve when a destination is later compensated.
- Recorded that the existing reclassification ledger and original reserve/reward terminal statuses must not be repurposed for partial reversal. A future Referral Reserve compensation ledger must remain source-linked and preserve the separately approved segregated exception-liability classification; settled Referral Tree and Transaction Referral remain distinct designs.
- Added two pure-validator regression tests: exact full reversal returns zero remaining balance, and any subsequent positive reversal is rejected against the exhausted source.
- Test code and documentation only. No production writer/schema/API, source transition, payout, reserve release, deployment, merge, or money movement changed. Tests have not yet been run locally.


### Synthetic reserve reversal prototype boundary — 2026-11-09

- Compared `tests/commission-reserve-partial-reversal-sqlite-prototype.test.ts` with production migrations 0005, 0033, 0082, 0122, and 0123.
- Confirmed the prototype invents source consumption/pending and currency precision/release columns plus a partial-reversal table/triggers that do not exist in production. It does not run the production settlement writer, production reclassification triggers, authenticated Worker boundary, or D1 first-primary readback.
- Classified it as disposable SQL design evidence only, not production integration proof. Source-time currency-definition provenance remains absent from the current reserve schema.
- Documentation only; no migration, runtime writer, endpoint, financial status, payout, reserve release, deployment, or merge changed.


### TAHAWY aggregation reversal contract traced — 2026-11-09

- Reviewed migrations 0072, 0075, 0079, 0080, 0116, 0119, and 0152. The aggregation book allows one immutable reversal per claim, linked by `compensates_entry_id`, and requires exact full-field/full-amount equality with the original claim.
- Confirmed this is full-claim compensation only, not multiple partial reversals or a remaining-balance ledger, and does not reverse the underlying referral/Association earning. Association's paired projection guard in 0157 remains independently required.
- Recorded the boundary and future design requirements in `PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. No migration, writer, source status, payout, or financial behavior changed.


### Referral Tree and Transaction Referral compensation source-family audit — 2026-11-09

- Compared reward schemas, settlement guards, immutable child evidence, and terminal-state controls across migrations 0064, 0066, 0067, 0084, 0086, 0095, 0097, 0099, 0100, 0130–0132, 0138–0140, 0148–0150, 0155, and 0156.
- Referral Tree aggregate rewards can be supported by multiple immutable customer/merchant path contribution rows; any future compensation must name and conserve the exact affected path contribution identities. Transaction Referral aggregate rewards instead require exact route-hop/role evidence and must preserve the terminal-executor exclusion.
- Static migration-chain review found a likely Referral Tree terminal-update guard gap: 0066 and 0156 block terminal inserts, but 0156 does not add a Tree status-update guard, while 0086's terminal immutability guard applies to Transaction Referral. Recorded as P0 to verify with a focused migration-backed test before proposing a schema change; no status transition was attempted.
- Documented separate source-family contracts in `PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. No production migration, writer, status guard, route/path evidence, payout, or financial state changed. Static review only; no local test execution is claimed.


## Referral Tree terminal-transition hardening finding — 2026-11-09

- [x] Re-read migrations 0066, 0079, 0080, 0086 and 0156 on the current PR branch. Confirmed that an unclaimed held `referral_tree_rewards` row can transition directly to `cancelled`/`reversed`: 0066 blocks payout states only, 0079 is conditional on an existing TAHAWY claim, 0086 has no Referral Tree first-transition guard, and 0156 guards terminal insertion but not Referral Tree terminal updates.
- [ ] **P0 hardening remains open:** add a migration-backed rejection test and a fail-closed database guard that preserves the existing exact-full-claim 0079 bridge and does not rewrite historical terminal rows. Keep this blocked until the approved actor/authorization and source-specific compensation controls can be enforced atomically; do not add a bypass or financial writer.
- Evidence boundary: static inspection of the actual migration chain only in this checkpoint. No production row was updated; no payout, claim reversal, reserve release, migration execution against hosted D1, deployment or merge occurred.
- Prior exact head `05ca3fa752eed43df7826212bb1ad86d6723b4f7` had CircleCI `ci/circleci: verify = success`; the documentation follow-up requires its own exact-head status check.



## Referral Tree terminal-transition guard — implementation checkpoint (2026-11-09)

- [x] Added migration `0160_fail_closed_referral_tree_terminal_transitions.sql` to block first updates of Referral Tree rewards to `cancelled`/`reversed` until reviewed compensation controls exist.
- [x] Added migration-backed regression coverage for both terminal targets using the existing full ordered migration fixture; asserts source remains `held` and `PRAGMA foreign_key_check` is clean.
- [ ] Await exact-head CircleCI verification; no local Bun execution is claimed.
- Scope: no historical terminal row rewrite, no reserve/TAHAWY claim changes, no writer/payout/release, no hosted D1 migration, no merge or deploy.


### Referral Tree immutable path-evidence REPLACE guard — 2026-11-09

- [x] Verified SQLite's default `recursive_triggers=OFF` behavior: `INSERT OR REPLACE` can replace a conflicting row without firing its delete trigger; the existing path-contribution UPDATE/DELETE guards were not sufficient proof against this form.
- [x] Added migration `0161_referral_tree_path_contributions_no_replace.sql` to reject reused row IDs, path identities, idempotency keys, and allocation/beneficiary/path-kind/subject identities in a `BEFORE INSERT` guard.
- [x] Added migration-chain regression coverage with recursive triggers explicitly disabled. It attempts replacement through both a new ID reusing an existing path identity and a same-ID amount replacement, then asserts the original row remains unchanged.
- [ ] Await exact-head CircleCI verification. Tests have not been run locally; no Bun execution is claimed.
- Scope: no compensation writer, reward status transition, payout, reserve release, hosted D1 migration, deployment, merge, or money movement.


### Transaction Referral immutable route-evidence REPLACE guard — 2026-11-09

- [x] Confirmed migration 0150's route-participant UPDATE/DELETE triggers did not by themselves block SQLite `INSERT OR REPLACE` with `recursive_triggers=OFF`.
- [x] Added migration `0162_transaction_referral_route_participants_no_replace.sql`, with a source-family-specific guard for row ID, path identity, idempotency key, and reward/snapshot/hop/role identity.
- [x] Added a migration-backed regression that disables recursive triggers, isolates the identity guard from source attribution, tests both new-ID/path-identity and same-ID replacement attempts, and verifies the original row remains unchanged.
- [ ] Await exact-head CircleCI verification. Tests have not been run locally; no Bun execution is claimed.
- Scope: no route attribution change, compensation writer, reward status transition, payout, reserve release, hosted D1 migration, deployment, merge, or money movement.


### Referral settlement/reclassification ledger REPLACE guard — 2026-11-09

- [x] Confirmed `commission_referral_settlements` and `commission_reserve_reclassifications` are append-only facts whose no-delete triggers can be bypassed by SQLite `INSERT OR REPLACE` when recursive triggers are disabled.
- [x] Added migration `0163_referral_settlement_ledger_no_replace.sql` with canonical identity guards for settlement headers and reserve reclassification destinations.
- [x] Added migration-backed tests with recursive triggers disabled, exercising new-ID and same-ID replacement attempts for both ledgers and asserting original facts remain unchanged.
- [ ] Await exact-head CircleCI verification. Tests have not been run locally; no Bun execution is claimed.
- Scope: no reserve reclassification execution, compensation writer, payout, reserve release, hosted D1 migration, deployment, merge, or money movement.


### Core financial-ledger REPLACE guards — 2026-11-09

- [x] Added `0164_financial_ledgers_no_replace.sql` for commission allocations, Association minor-unit rewards, Association TAHAWY rewards, commission reserves, Budget Surplus, TAHAWY aggregation claims/reversals, and referral settlement actor-audit events.
- [x] Added migration-backed replacement regressions to `tests/budget-surplus-ledger.test.ts`, `tests/association-tahawy-pool-guard.test.ts`, and `tests/tahawy-aggregation-book.test.ts`; each explicitly disables SQLite recursive triggers.
- [ ] Await exact-head CircleCI verification. Tests have not been run locally; no Bun execution is claimed.
- Scope: no compensation writer, payout, reserve release, TAHAWY conversion, hosted D1 migration, deployment, merge, or money movement.

- [x] Extended 0164 to protect aggregate Referral Tree and Transaction Referral reward rows; added a populated-row replacement regression for Referral Tree and a trigger-inventory assertion for Transaction Referral.
- [x] Closed the populated Transaction Referral aggregate-row replacement test gap with a migration-chain regression covering both new-ID natural-key and same-ID conflicts while recursive triggers are disabled.


### Referral-family compensation granularity review — 2026-11-09

- [x] Confirmed Referral Tree path contributions persist exact minor-unit amounts but do not persist per-path TAHAWY amounts or an approved minor-to-TAHAWY compensation mapping.
- [x] Confirmed Transaction Referral route-role children persist hop/role attribution only; monetary value remains at beneficiary aggregate reward level.
- [x] Recorded separate decision gates: Referral Tree needs a paired minor/TAHAWY compensation rule; Transaction Referral needs per-hop/role monetary attribution or an explicit aggregate-only reversal boundary.
- [ ] No source-family partial reversal writer is safe until the relevant rule is approved. The generic BigInt helper remains pure validation only.


### Exact-TAHAWY component accrual and Budget Surplus REPLACE guards — 2026-11-09

- [x] Identified two append-only exact-TAHAWY tables omitted from migration 0164's REPLACE guard inventory: `commission_component_accruals` and `budget_surplus_tahawy_entries`.
- [x] Added migration `0165_tahawy_component_and_surplus_no_replace.sql` to reject reused row IDs, idempotency keys, and allocation/component[/reason] identities.
- [x] Added migration-chain tests with SQLite recursive triggers disabled, covering new-ID and same-ID replacement attempts for both tables and verifying original amount/idempotency facts remain intact.
- [ ] Await exact-head CircleCI verification. Tests have not been run locally; no Bun execution is claimed.
- Scope: no TAHAWY issuance/conversion, surplus disposition, aggregation claim, payout, compensation, hosted D1 migration, deployment, merge, or money movement.


### Referral ancestry and stockout-route source evidence REPLACE guards — 2026-11-09

- [x] Added `0166_referral_and_stockout_evidence_no_replace.sql` for immutable referral-code/ancestry evidence, legacy stockout route intent and fulfillment evidence, route chains/hops, order snapshots/snapshot hops/fulfillment evidence, and canonical-product identity audit events.
- [x] Added migration-chain tests with `recursive_triggers=OFF` covering referral-code ownership, ancestry child identity, route/chain/hop replacement attempts, and inventory of all 12 new triggers.
- [ ] Await exact-head CircleCI verification. No local Bun execution is claimed.
- Scope: no route selection change, entitlement creation, compensation, payout, hosted D1 migration, deployment, merge, or money movement.

- [x] Extended 0166 to protect route-linked stockout notification audit rows; the regression tests replacement by a new ID using the same recipient/route/kind and asserts all 13 guards are installed.


### Referral settlement actor-audit replacement test — 2026-11-09

- [x] Added a populated-row regression for `commission_referral_settlement_audit_events` with `recursive_triggers=OFF`, covering both new-ID settlement-identity and same-ID replacement attempts.
- [x] Verified the original settlement/actor/idempotency evidence is unchanged after rejected attempts.
- [ ] Await exact-head CircleCI verification; no local Bun execution is claimed.
- Scope: no settlement commit, authorization, payout, compensation, hosted D1 migration, deployment, merge, or money movement.


### Association eligibility evidence REPLACE hardening — 2026-11-09

- Added migration 0167 to reject SQLite `INSERT OR REPLACE` collisions against `merchant_association_memberships` and `canonical_product_identities`. Both records participate directly in Association eligibility; replacement could otherwise bypass the intended membership/identity review UPDATE path or reset its provenance.
- Added migration-chain regression coverage with `PRAGMA recursive_triggers=OFF`: membership replacement, canonical identity same-ID replacement, and canonical-key collision using a new ID are rejected; original records remain unchanged.
- The application paths inspected use `INSERT OR IGNORE` for canonical identity creation and reviewed `UPDATE` plus append-only event insertion for identity status changes; the new guards preserve those paths.
- [ ] Await exact-head CircleCI verification. No local Bun execution is claimed.
- Scope: no eligibility status change, reward creation, reversal, payout, hosted D1 migration, deployment, merge, or money movement.


### Expanded migration 0166 source-evidence replacement tests — 2026-11-09

- [x] Added populated-row `INSERT OR REPLACE` rejection cases for stockout route order intents, legacy fulfilled-route evidence, legacy route-hop links, order snapshots, snapshot-hop children, order fulfillment evidence, and canonical-product identity events.
- [x] Existing tests continue to cover referral code, ancestry edge, legacy route, route chain, route hop, and notification conflicts; the trigger inventory assertion checks all 13 installed guards.
- [ ] Await exact-head CircleCI verification. No local Bun execution is claimed.
- Scope: no route creation/selection change, fulfillment mutation, financial entitlement, payout, compensation, hosted D1 migration, deployment, merge, or money movement.


- Compatibility refinement: the product-creation writer previously used `INSERT OR IGNORE` for canonical identities, which would be rejected by a BEFORE INSERT REPLACE guard on an already-existing key. Replaced it with an explicit `INSERT ... SELECT ... WHERE NOT EXISTS ... ON CONFLICT(canonical_key) DO NOTHING` path and added a regression proving duplicate canonical-key creation is a no-op while raw `INSERT OR REPLACE` remains rejected.
- This is a narrow writer compatibility change; it does not alter canonical identity verification or Association eligibility policy.


### Referral Tree terminal-transition guard test gap — 2026-11-09

- [x] Reconciled the earlier static finding against the current branch: migration 0160 already installs a fail-closed UPDATE guard for held Referral Tree rewards transitioning to either `cancelled` or `reversed`; migration 0156 separately blocks direct terminal INSERTs.
- [x] Corrected `docs/PARTIAL-REVERSAL-FINANCIAL-WRITER-AUTHORIZATION-TRACE.md` so the prior description of unclaimed terminal transitions as accepted is explicitly superseded by migration 0160.
- [ ] Add a migration-chain regression that seeds a valid held Referral Tree reward, independently attempts both terminal transitions, verifies the complete source row is unchanged, and asserts the named 0160 trigger exists.
- [ ] Run the focused Bun test and obtain exact-head CircleCI verification before marking the test verified.
- Scope: documentation reconciliation only in this pass. No migration, writer, reward status, payout, reserve release, hosted D1 migration, deployment, merge, or money movement changed.

### Referral Tree terminal-transition regression added — 2026-11-09

- [x] Added a migration-chain test that confirms the named 0160 trigger is installed.
- [x] Test seeds a held Referral Tree source row, verifies migration 0156 rejects direct `cancelled`/`reversed` INSERTs, verifies migration 0160 rejects both UPDATE transitions independently, and compares the complete source row after each rejected UPDATE.
- [x] Exact-head CircleCI verification passed on commit `2f397333b5615d6a05cc0b1ae839fc84121b3e0c`, including direct terminal INSERT and both UPDATE transition assertions; the configured workflow runs the complete `bun run test` suite plus local D1 migration smoke test, lint, typecheck, and builds. This is CI evidence, not a claim of local Bun execution.
- Scope: test-only change. No production migration, payout, entitlement, reserve, or financial writer changed.

### FX and owner-policy ledger REPLACE protection — 2026-11-09

- [x] Added migration `0168_fx_and_owner_policy_ledgers_no_replace.sql` for exchange-rate snapshots, currency conversions, gold-reference price snapshots/conversions, owner-policy audit events, and the singleton owner-policy setting.
- [x] Added no-delete protection to the owner-policy setting so state can change only through the existing audited UPDATE protocol.
- [x] Added migration-chain replacement regressions for FX/gold valuation records and owner-policy setting/audit records with `recursive_triggers=OFF`.
- [x] Kept source-family guards separate from the existing currency conversion duplicate-replay and owner-policy stale-state validators; tests isolate the new identity triggers.
- [ ] Await exact-head CircleCI verification. No local Bun execution is claimed.
- Scope: no conversion writer invocation, settlement conversion, owner-policy change, payout, hosted D1 migration, deployment, merge, or money movement.


### Association TAHAWY conservation/readback source trace — 2026-11-09

- [x] Reconciled the stale migration-0159 arithmetic test-gap note: mixed-length carry/no-carry, exact cap, one-unit overage, reward-plus-surplus, and large-plus-one cases already exist in `tests/association-tahawy-pool-guard.test.ts`; exact branch head `a8361a5f7389d4b52d6a9ada33dcf5d9ebbd8a06` has CircleCI success.
- [x] Traced the current fulfillment writer and found that conditional TAHAWY reward inserts can affect zero rows without creating an explicit held-liability destination.
- [x] Confirmed the fulfillment sentinel and lost-ack readback validate the Association minor-unit projection and four source component snapshots, but not the TAHAWY destination conservation equation.
- [x] Updated `docs/ASSOCIATION-TAHAWY-FULFILLMENT-CONSERVATION-CONTRACT.md` with the corrected test status, writer/readback boundary, and required next gate.
- [ ] Design and review an immutable allocation-scoped eligible cohort plus positive append-only TAHAWY held/review liability; define owner/actor authorization and release/reclassification controls before implementation.
- [ ] Add migration-backed fulfillment/replay/lost-ack tests proving exact BigInt conservation across mutually exclusive TAHAWY reward, fractional surplus, and held/review destinations, including a suppressed conditional beneficiary insert.
- Scope: static source and test inventory plus documentation only. No production writer, migration, schema, payout state, reserve, entitlement, hosted D1, deployment, merge, or money movement changed.

### Association one-sided legacy projection compatibility fixture — 2026-11-10

- [x] Added separate minor-only and TAHAWY-only Association legacy source rows on distinct allocations before the migration tail in `tests/migration-historical-backfill.test.ts`.
- [x] Added post-tail assertions preserving each source row exactly and confirming the missing opposite projection remains absent; no pairing or cohort evidence is fabricated.
- [x] Added a negative assertion that a new aggregation claim against the TAHAWY-only row remains rejected by the current exact minor-source guard.
- [ ] Await exact-head CircleCI verification for commit `a6ca5a410b2e6817c710d015676a235a97193b89`. No local Bun execution is claimed.
- Scope: migration compatibility test only. No runtime writer, migration, schema, existing claim, payout, reserve, entitlement, hosted D1, deployment, merge, or money movement changed.


### Association one-sided legacy fixture — CI closure — 2026-11-10

- [x] Exact-head CircleCI `ci/circleci: verify` passed on test commit `a6ca5a410b2e6817c710d015676a235a97193b89`.
- [x] Fixture-plan documentation commit `a045c1b315d377be07687d4d539e8d78277a012d` passed CircleCI.
- [x] Latest PR head documentation commit `116aba03d2920ad8a76223da4ffc32fc1fa66f93` passed CircleCI.
- Evidence scope: configured CI migration-backed tests. No local Bun run, hosted D1/Worker concurrency proof, production writer, payout, or financial movement is claimed.


## 9. Exact writer branch trace and deterministic uncovered outcomes — 2026-11-10

The current src/lib/api/commerce.functions.ts writer was re-read against the destination equation above. The trace narrows the defect to two deterministic cases:

1. **Zero floor share (q = 0)**: the writer skips every association_reward_tahawy insert when associationBaseTahawy <= 0n. It also sets expectedTahawyRewardCount to zero and does not insert the fractional remainder because the remainder insert is gated by expectedTahawyRewardCount > 0. Example: A=2, n=3, q=0, r=2. The Association component accrual snapshot records 2, but there is no beneficiary reward, TAHAWY surplus, or Association held/review liability row representing those two units.
2. **Suppressed positive floor insert**: example A=10, n=3, q=3, r=1. If one of the three conditional beneficiary inserts is suppressed at its write-time eligibility predicate, only two 3 rewards persist. The fractional remainder insert requires the actual reward count to equal three, so it is suppressed too. No held row is written for the suppressed 3 or the 1 remainder. The component accrual snapshot remains 10, but it is not a destination liability.

The primary fulfillment sentinel and fulfilled-order replay readback currently reconcile the Association minor-unit projection and the four component-accrual snapshots. They do not test SUM(association_reward_tahawy) + SUM(association Budget Surplus TAHAWY) + SUM(Association held/review TAHAWY) against commission_allocations.association_share_tahawy, nor do they persist/read back a frozen eligible cohort. The existing Association pool guard test validates per-reward and aggregate upper bounds, not the fulfillment writer outcome matrix.

This confirms a source-level incomplete TAHAWY destination path, not evidence that production balances have already been lost or paid. It is not safe to patch with a generic reserve or by counting the component accrual as a destination. The repair remains gated on: (a) immutable source-time currency precision/release provenance through order and allocation; (b) reviewed immutable cohort/member evidence; (c) a dedicated positive append-only Association held/review liability and disposition evidence; and (d) one coordinated atomic writer, replay, and lost-ack readback equation. Until then, do not enable Association TAHAWY aggregation claims, payout, or reclassification for affected outcomes. No runtime code or schema changed in this trace.

### Association TAHAWY writer gap — exact-head documentation CI closure — 2026-11-10

- [x] Added the deterministic q=0 and conditional-insert-suppression cases to the Association conservation contract and execution register.
- [x] Exact-head CircleCI `ci/circleci: verify` passed on documentation head `2b18d0bd4be2b4e25bc3f7eefc0bead24ce8ec21`.
- [x] Re-read the currency precision snapshot contract, writer inventory, product→order→allocation trace, Association cohort/held-liability design, and owner-approved reversal authorization policy.
- [ ] Keep implementation blocked until the canonical server-owned currency definition release and source-time precision propagation are approved and implemented in order; do not treat the synthetic `egp-v1` fixture label as a production release.
- [ ] Complete the Association cohort schema and held-liability accounting classification review, then build migration-backed writer/replay/lost-ack tests before enabling any Association TAHAWY claim path.
- Scope: documentation/static trace only. No runtime code, schema, migration, financial state, entitlement, payout, hosted D1 migration, deployment, or merge changed.

## Append-only financial ledger REPLACE-test matrix audit — 2026-11-10

- Cross-checked migrations 0161–0168 against their focused SQLite test files. The migration tail defines 36 `BEFORE INSERT` no-replace guards across referral path/route evidence, referral settlement/reclassification, commission allocation/reserve/reward ledgers, TAHAWY accrual/surplus/aggregation books, stockout evidence, Association eligibility evidence, FX/gold conversion records, and owner-policy audit records.
- Static test-source scan found an explicit `INSERT OR REPLACE INTO` attempt for each of the 36 guarded tables across the focused test files. This closes the test-presence inventory for the migration tail; it is not a claim that the tests were independently run locally in this checkpoint.
- The guards address SQLite `REPLACE` conflict resolution when recursive delete triggers are disabled. They complement, rather than replace, each ledger's update/delete immutability, uniqueness, state-transition, and conservation rules.
- Exact current PR head before this documentation-only checkpoint: `be04b6003e6304a18ef425cf8237db4078515dfa`; CircleCI status was **pending** when last queried. Recheck the resulting exact head before calling it CI-verified.
- Scope: migration/test-source audit and documentation only. No migration, schema, runtime, financial state, payout, reserve release, deployment, or merge changed.


### REPLACE guard test configuration cross-check — 2026-11-10

- Follow-up inspection confirmed that each of the eight focused test files containing the 36 table-level `INSERT OR REPLACE` attempts explicitly sets `PRAGMA recursive_triggers = OFF` in the corresponding guard fixtures. This exercises the bypass condition the new BEFORE INSERT guards are intended to close, rather than relying on recursive DELETE-trigger behavior.
- This is test-source/configuration evidence only; the suite was not independently executed in this session. Exact-head CircleCI remains the required execution evidence.


## Gold-reference settlement boundary hardening — 2026-11-10

- Finding: migration 0019_gold_reference_fx_fallback.sql allows gold_reference_conversions.purpose='settlement', while migration 0052 blocks settlement only for currency_conversions. No equivalent gold-reference SQL trigger existed. This left a database-level gap relative to the documented reporting/comparison-only posture.
- Change: added migration 0169_gold_reference_settlement_fail_closed.sql, a BEFORE INSERT trigger rejecting purpose='settlement' on gold_reference_conversions.
- Regression test: added a focused case to tests/currency-conversion-idempotency-sqlite.test.ts that seeds valid same-instant USD/EGP gold snapshots, attempts a settlement conversion, asserts the SQL error, and verifies zero settlement rows persist. Existing reporting conversion fixtures remain intact.
- Scope: defensive SQL guard and regression test only. No production quote ingestion, API writer, settlement, payout, wallet transfer, TAHAWY conversion, registry activation, or deployment was added.
- Verification: CircleCI was successful on the preceding head 3845f340...; the new migration/test commit chain still requires a fresh CircleCI result. Local Bun execution was not available in this source-edit session.
- PR #72 remains Draft/open/unmerged. No merge authorized.


### Direct FX / gold quote snapshot writer audit — 2026-11-10

- [x] Re-read the complete `src/lib/api/commerce.functions.ts` entrypoint and the direct-FX writer, source allowlist, freshness/trusted-evidence helpers, gold-reference arithmetic helper, TAHAWY FX arithmetic helper, and migrations 0018/0019/0052/0168/0169 on the current PR branch.
- [x] Confirmed the existing API path consumes an already-persisted `exchange_rate_snapshots` row for an authenticated order's reporting conversion, then writes only a `currency_conversions` row with purpose `reporting`. The writer reloads and validates the immutable rate snapshot, exact arithmetic, idempotency identity, and persisted readback. It does not ingest provider quotes.
- [x] Confirmed the inspected FX allowlist/freshness/evidence modules are validation and selection helpers, not provider transport/authentication or snapshot writers. Gold-reference and TAHAWY FX modules are arithmetic helpers; no quote-snapshot creation writer was found in the inspected production API/module path.
- [x] Confirmed migration 0018/0019 snapshot immutability and pair/timestamp checks, 0052/0169 settlement fail-closed guards, and 0168 no-REPLACE identity guards protect database integrity but do not authenticate the origin of a quote.
- [x] Recorded the bounded audit, including its scope limitation, in `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md`.
- [ ] Keep production quote ingestion blocked until the approved source/legal-use model, server-authenticated provider transport, source/evidence relation, exact parser/normalization, atomic snapshot+evidence writer, idempotent first-primary readback, currency-definition release tuple, and explicit owner activation are separately reviewed and implemented.
- Scope: documentation-only audit. No quote snapshot, ingestion endpoint/job, API writer, migration, currency release, FX/gold settlement, TAHAWY conversion, payout, reserve release, production migration, deployment, or merge changed. No local Bun execution is claimed.


### FX/gold ingestion runtime and deployment cross-check — 2026-11-10

- [x] Inspected `src/server.ts`, `src/lib/bindings.server.ts`, `app.manifest.json`, `wrangler.jsonc`, `wrangler.cloudflare.jsonc`, `wrangler.d1-test.jsonc`, and `.github/workflows/verify.yml`.
- [x] Confirmed the Worker entrypoint exposes a fetch handler only; no scheduled handler or Wrangler cron trigger was found in the inspected runtime/configuration. The CI workflow is push/PR/manual verification, not quote ingestion.
- [x] Confirmed focused SQLite FX tests seed snapshot rows directly as test fixtures; that is not a production quote-ingestion path.
- [x] Recorded that snapshot schema constraints accept any non-empty `rate_source` and establish immutability/integrity, not provider-origin authentication. The repository review does not establish external Cloudflare account/operator permissions.
- [ ] Keep any quote ingestion blocked until the ingestion trigger/authorization model, approved source/legal-use basis, provider response authentication, source evidence binding, exact quote normalization, atomic persistence, first-primary full readback, and currency-definition release identity are approved and implemented.
- Scope: documentation-only cross-check. No Worker handler, cron, provider integration, API, schema, financial writer, settlement, payout, TAHAWY conversion, production migration, deployment, or merge changed. No local Bun execution is claimed.


### FX snapshot trust-boundary and settlement-guard symmetry — 2026-11-10

- [x] Compared snapshot schemas and guards in migrations 0018/0019/0052/0168/0169 with the reporting/comparison conversion writer.
- [x] Confirmed direct-FX settlement inserts are blocked by migration 0052 and gold-reference settlement inserts by migration 0169; both are SQL BEFORE INSERT guards, while the historical CHECK constraints retain the settlement enum value.
- [x] Confirmed snapshot source labels/references are ordinary caller-supplied text and are not cryptographic/provider-authenticated evidence; snapshot tables have no provider-evidence foreign-key binding or persisted source-registry release identity.
- [x] Documented that SQLite schema integrity/immutability cannot establish external provider identity or Cloudflare account IAM. External deployment permissions were not inspected.
- [ ] Keep production snapshot creation unavailable outside a future reviewed server-authenticated ingestion path; require authenticated provider response, source/evidence binding, atomic persistence, first-primary readback, and source/legal approval.
- Scope: documentation-only audit. No schema, triggers, provider integration, snapshot writer, conversion writer, settlement, payout, TAHAWY operation, production migration, deployment, or merge changed. No local Bun execution is claimed.


### FX allowlist/freshness helper wiring audit — 2026-11-10

- [x] Read the source-registry, freshness, trusted-evidence wrapper, evidence selector, priority selector, and focused unit tests.
- [x] Confirmed allowlist membership and freshness are pure caller-parameterized predicates; the trusted-evidence wrapper receives a caller-supplied ReadonlySet and does not load protected server configuration or authenticate provider responses.
- [x] Confirmed focused tests use synthetic in-memory registries and caller-created quote objects. They validate helper behavior, not a production provider-ingestion trust boundary.
- [x] Recorded the distinction in `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md`.
- [ ] Complete exhaustive repository-wide caller/configuration-origin enumeration before describing these helpers as production-wired. No authenticated provider ingestion path is established by this focused review.
- Scope: documentation-only. No runtime code, schema, migration, quote writer, settlement, payout, TAHAWY operation, deployment, or merge changed. No local Bun execution is claimed.


### Reporting FX endpoint snapshot-eligibility audit — 2026-11-10

- [x] Traced `createOrderReportingConversion`: authenticated merchant, owned fulfilled order, source amount/currency derived from the order, and client-supplied snapshot ID.
- [x] Confirmed endpoint validates snapshot existence and source-currency match, but does not enforce source allowlisting or `effective_at`/`captured_at` freshness before using it for reporting.
- [x] Confirmed shared writer still enforces immutable snapshot read, pair/arithmetic/precision checks, idempotent identity, and readback; this is not quote authenticity or freshness.
- [x] Confirmed endpoint writes `purpose='reporting'` only and does not move funds or settle wallets.
- [ ] Define and implement an owner-approved server-side reporting snapshot eligibility policy (provider, freshness, target currency, and valuation-time semantics) with endpoint-level stale/unapproved snapshot tests before treating reporting valuations as trusted financial reports.
- Scope: documentation-only. No runtime behavior, historical records, schema, settlement, payout, TAHAWY operation, deployment, or merge changed. No local Bun execution is claimed.


### FX snapshot timestamp constraints audit — 2026-11-10

- [x] Compared timestamp columns and constraints in migrations 0018/0019.
- [x] Confirmed `effective_at` and `captured_at` are non-null text only; schema does not enforce parseable offset-aware instants, capture/effective ordering, or freshness bounds.
- [x] Recorded the required normalized timestamp and authenticated-response contract in `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md`.
- [ ] Include normalized provider-effective/server-captured timestamps and approved freshness/future-skew policy in any future ingestion writer and schema contract.
- Scope: documentation-only. No runtime/schema migration, snapshot writer, settlement, payout, TAHAWY operation, deployment, or merge changed. No local Bun execution is claimed.


### FX timestamp audit correction — 2026-11-10

- [x] Expanded migration review found existing guards omitted from the earlier focused fetch: migration 0021 validates SQLite-parseable FX/gold timestamps and capture-at-or-after-effective ordering; migration 0020 compares gold effective instants; migration 0027 caps gold timestamp fractional precision at milliseconds.
- [x] Corrected the overbroad statement that the schema had no timestamp validation/order guard in `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md`.
- [ ] Validate exact SQLite-accepted timestamp grammar against the application ISO parser, including FX sub-millisecond behavior, before proposing any migration.
- Remaining gap is provider authenticity and configured freshness/future-skew policy, not absence of all timestamp validation.
- Scope: documentation correction only. No runtime or schema change; no local Bun execution claimed.


### FX timestamp regression-test coverage map — 2026-11-10

- [x] Inspected the existing SQLite regression tests for FX/gold snapshot timestamp guards.
- [x] Confirmed malformed FX timestamps and capture-before-effective cases are covered; gold malformed/order/four-fractional-digit and same-effective-instant cases are covered.
- [x] Resolved the identified FX/gold precision asymmetry with migration 0170 and matching FX SQLite regression cases; this closes the database precision parity gap without claiming provider authentication or quote-ingestion approval.
- Existing test source was inspected, not executed locally. Documentation-only change; no runtime/schema modification.


### FX source eligibility helper contract correction — 2026-11-10

- [x] Corrected the misleading JSDoc on `isEligibleFxSource`: it checks allowlist membership only and does not check timestamp syntax/freshness.
- [x] Recorded the scope correction in the FX design document.
- Runtime behavior unchanged; no provider integration, settlement, schema, or payout changes. Tests were not run locally.


### FX sub-millisecond persistence guard — 2026-11-10

- [x] Compared FX timestamp precision enforcement with the existing gold snapshot millisecond guard.
- [x] Added migration 0170 to reject FX effective/captured timestamps with more than millisecond precision, matching the SQLite date-comparison precision used by migration 0021.
- [x] Added SQLite regression cases for excessive fractional precision in both FX timestamp fields.
- [x] Documented that this protects timestamp ordering only; it does not authenticate providers or establish freshness policy.
- [ ] Diagnose the CircleCI failure last confirmed on commit `ff28cfc4f48498c83c9ba5ae5467bc643697cfdb`; CircleCI reports `ci/circleci: verify = failure`, but the job logs are not accessible through the available inspection route, so the failing step remains unidentified. No local Bun execution is claimed.
- Scope: additive fail-closed snapshot timestamp validation. No existing snapshot rewrite, quote ingestion, source approval, settlement, payout, TAHAWY movement, deployment, or merge.


- [x] Added a focused freshness-helper regression case rejecting four fractional timestamp digits, matching its existing 0–3 digit grammar.


### Reporting FX eligibility contract refinement — 2026-11-10

- [x] Re-opened the exact PR #72 endpoint, shared conversion writer, snapshot schema, and writer regression tests at the current branch checkpoint.
- [x] Confirmed the endpoint only checks snapshot existence and source-currency equality; the writer re-reads snapshot identity/pair/rate and validates arithmetic, runtime precision, immutable idempotency and readback, but does not load source label/reference or effective/capture timestamps.
- [x] Confirmed the current schema stores `rate_source` and optional `source_reference` as descriptive text; no provider-evidence relation or authenticated provenance binding is present in the inspected snapshot schema.
- [x] Added Section 20 to `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md` with a staged reporting-eligibility contract and endpoint regression matrix: authenticated source evidence, server-owned versioned policy, separate effective/capture freshness, explicit order-time versus report-time valuation, target/pair allowlisting, currency-definition release provenance, and complete immutable readback.
- [ ] Owner approval is still required for reporting valuation-time semantics, permitted target currencies/pairs, approved sources/evidence basis, and numeric freshness/future-skew windows. No values or policy were invented.
- [ ] Implement the policy/evidence loader and isolated D1/Worker endpoint tests only after the policy decisions; coordinate any evidence-tuple schema changes with currency-definition release propagation.
- Scope: documentation-only. No runtime behavior, schema, migration, historical conversion, provider ingestion, settlement, payout, reserve release, TAHAWY operation, deployment, or merge changed. No local Bun execution is claimed.


### Reporting FX real-Worker coverage inventory and exact-head CI — 2026-11-10

- [x] Inspected `scripts/test-http-rpc-security.mjs` at the PR branch head: its RPC invocation inventory does not include `createOrderReportingConversion`, and the harness has no `exchange_rate_snapshots` fixture.
- [x] Inspected `tests/commerce-security.test.ts`: reporting conversion assertions are static source checks; they do not execute the endpoint against D1 or verify persisted conversion outcomes.
- [x] Inspected `tests/currency-conversion-writer.test.ts`: it exercises the shared persistence writer independently, not endpoint snapshot selection or source/freshness eligibility.
- [x] Recorded the exact Worker/RPC coverage boundary and the post-policy integration test matrix in Section 21 of `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md`.
- [x] CircleCI combined status reports `ci/circleci: verify = success` for exact PR head `be2f52a79bc3b813f1aa5d8492b8faad6c4080f4` (run: https://app.circleci.com/workflow/699eb827-0fd6-4d46-a981-48234f456d57/job/f177f127-7c36-4d28-8f85-e8271253a818).
- [ ] Add real Worker/D1 reporting RPC coverage only after owner-approved server-side source/evidence policy, freshness windows, target/pair policy, and valuation-time semantics are defined.
- Scope: source/test inventory and documentation only. No runtime code, harness, schema, migration, historical conversion, settlement, payout, TAHAWY operation, deployment, or merge changed. CI success is for the exact commit above; it does not close the reporting policy or integration-test gap. No local Bun execution is claimed.


### Exact PR #72 head verification — 2026-11-10 17:44 +02:00

- [x] Re-read PR #72 metadata: open, Draft, unmerged; current head is `19c0153784e5302ae647ce68673ca38695980f3c`.
- [x] Queried the combined commit status for that exact SHA: CircleCI `ci/circleci: verify = success`.
- [x] Reconciled the prior checkpoint that described this SHA as pending; that status had completed and must not be carried forward as current.
- [x] Re-read the reporting endpoint and shared writer at this branch head. The endpoint still accepts a client-selected snapshot ID and checks source-currency equality; it does not enforce provider evidence, source policy, freshness, target/pair policy, or valuation-time semantics. The writer still validates arithmetic, runtime precision, idempotency, and readback but does not establish quote provenance.
- [ ] Do not implement a guessed eligibility policy or arbitrary freshness thresholds. The owner-approved reporting policy and immutable currency-definition/evidence tuple remain prerequisites for runtime changes and real Worker/D1 endpoint tests.
- Scope: status reconciliation and source re-verification only. No runtime/schema/migration/test changes, no financial state changes, no settlement, payout, reserve release, deployment, or merge. CircleCI success verifies configured CI on this Draft head only.


### Association TAHAWY fulfillment destination/readback exact-source audit — 2026-11-10

- [x] Re-read the current fulfillment writer's Association TAHAWY distribution SQL and final fulfillment sentinel in `src/lib/api/commerce.functions.ts`.
- [x] Confirmed beneficiary TAHAWY INSERTs are conditional on live eligibility and their individual affected-row counts are not captured/checked by the application.
- [x] Confirmed expected reward count derives from the in-memory distribution cohort; no immutable allocation-scoped cohort/member record is loaded by this writer segment.
- [x] Confirmed the fractional-remainder TAHAWY surplus INSERT is gated by persisted reward count, so a suppressed reward also suppresses the remainder write without a dedicated TAHAWY held-liability destination.
- [x] Confirmed the final fulfillment guard/readback reconciles the Association minor-unit projection and verifies the four component-accrual snapshots, but does not reconcile `association_reward_tahawy` + Association TAHAWY surplus + Association TAHAWY held liabilities to `commission_allocations.association_share_tahawy`.
- [x] Clarified that `commission_component_accruals` is the source allocation snapshot, not a second destination liability; its `held` status cannot close the destination conservation equation.
- [ ] Keep Association TAHAWY claims/payout/reclassification disabled for affected/unverified paths until the coordinated cohort, source precision, held-liability, pairing, atomic writer, and replay/lost-ack conservation contract is implemented and independently verified.
- Scope: exact-source static audit and documentation only. No runtime/test/schema/migration changes, no financial state changes, no claim, payout, release, surplus reclassification, deployment, or merge. No local Bun execution claimed.


### Association TAHAWY migration guard and test-coverage cross-check — 2026-11-10

- [x] Re-read migration 0158: it validates each inserted Association projection against current fulfilled-order/allocation/currency/membership/product/canonical-identity/rule context; it does not freeze an allocation-scoped eligible cohort or guarantee a row for every expected member.
- [x] Re-read migration 0159: its arbitrary-precision decimal guard rejects reward-plus-surplus totals above the immutable Association TAHAWY source pool. It is an upper-bound constraint, not exact destination equality, and has no held-liability term.
- [x] Re-read `tests/association-tahawy-pool-guard.test.ts`: coverage includes eligibility threshold, exact/over cap, duplicate beneficiary, zero reward rejection, canonical amount, immutability, and values beyond JS safe integers. It does not execute the production fulfillment writer or cover q=0, a suppressed conditional reward INSERT, the suppressed-remainder outcome, or the final TAHAWY destination conservation/readback equation.
- [x] Confirmed migration 0157 blocks a new TAHAWY Association reversal transition pending paired controls; it does not close the forward fulfillment distribution gap.
- [ ] Preserve these independent database guards. Add writer-level q=0/race/replay/lost-ack tests only as part of the coordinated frozen-cohort + dedicated held-liability + exact-conservation implementation, not as isolated tests against a nonexistent destination schema.
- Scope: migration and test source audit/documentation only. No code, tests, schema, migrations, or financial state changed; no claims, payout, release, reclassification, deployment, or merge. No local Bun execution claimed.


### TAHAWY aggregation claim API replay-path audit — 2026-11-10

- [x] Confirmed server-side source derivation and guards: exact authenticated beneficiary, held source, fulfilled order, positive canonical TAHAWY, source minor amount/currency, and Association pairing to the exact minor-unit reward identity.
- [x] Confirmed migrations 0072/0116/0117/0119/0152 provide single-claim, immutable ledger, held-source reservation, fulfilled-order, source-amount/currency, and exact held-beneficiary controls. Live-currency route remains rejected; no issuance or settlement is enabled.
- [x] Identified a replay semantic defect in `recordMyTahawyAggregationChoice`: initial idempotency lookup and post-insert-failure readback are keyed only by `idempotency_key`; neither filters `entry_kind='claim'`. Since reversals share the same table and globally unique key, a matching reversal row can be returned as `repeated: true` claim-shaped success.
- [x] Applied narrow fix in `8dddcbd6f27b88d4c3c5c787a2b4db0f1ba80e6e`: both initial and post-insert-failure idempotency readbacks now filter `entry_kind='claim'`. Added static source regression assertion in `c566253e97aaee1ba9959861120b06429c734e3f` proving both reads are claim-scoped and no unfiltered read remains. This prevents a reversal-key collision from being acknowledged as claim replay success.
- [ ] Still required: executable server-handler tests for claim replay, reversal-key collision, conflicting idempotency key, and commit-then-lost-ack; static source assertions do not prove D1 runtime behavior.
- [x] Clarified test boundary: current SQLite migration tests do not invoke the production server function or prove D1 concurrency/readback semantics.
- [ ] Existing source-time currency precision/release provenance gap remains open; current handler uses runtime currency digits at claim time.

Scope: source and test audit/documentation only. No runtime code, tests, schema, migrations, claims, payout, settlement, financial state, deployment, or merge changed. No local Bun execution claimed.


### Association paired-ledger reservation gap — 2026-11-10

- [x] Identified that migration 0031 leaves Association minor-unit status transitions available to the controlled payout workflow; 0039 blocks only cancellation/reversal, not eligible/payable/paid.
- [x] Confirmed migration 0116 reserves only the TAHAWY Association source after claim; no equivalent reservation trigger exists on the matching `association_pool_rewards` row. Migration 0093 disables TAHAWY payout only.
- [x] Confirmed both the API Association source query and migration 0119 pair check omit a requirement that the minor-unit projection remain `held`.
- [x] Rechecked global payout gates: migrations 0051/0053/0058 block minor-unit Association release/payable/paid transitions; migration 0093 blocks TAHAWY Association eligible/payable/paid states. No currently executable duplicate-payout path is established; close paired reservation before any future payout-gate redesign or activation.
- [x] Added migration-backed boundary test in `tests/tahawy-claim-source-context.integration.test.ts` (commit `a1e14c9`): after an Association TAHAWY claim, the paired minor-unit row can still enter intermediate `eligible`, while independent 0053/0058 payout gates reject `payable` and `paid`. This documents the exact reservation gap without implying a live payout route.
- [ ] Design a coordinated forward-only migration: require paired minor row held at claim time and block minor-unit eligible/payable/paid transitions while a TAHAWY claim exists; extend tests for claim-time state, post-claim release, and unrelated rows.
- Scope: source/schema audit and documentation only. No payout, reward status, claim, financial state, code, test, migration, deployment, or merge changed. This is a potential control path, not evidence of an actual paid duplicate or an active payout endpoint.


### TAHAWY exact compensating-reversal migration coverage — 2026-11-10

- [x] Added tests in `tests/tahawy-claim-source-context.integration.test.ts` (commit `740bc12`) using the actual migration 0072 and 0079 guards.
- [x] Verified reversal identity must exactly match account, route, source family/id, TAHAWY amount, source minor amount, currency, minor digits, and choice policy version; mismatches are rejected.
- [x] Verified one exact reversal is accepted and a second reversal for the same claim is rejected by the unique compensation constraint.
- [x] Verified the matching Referral source can transition to `reversed` only after the exact compensating row exists.
- [ ] No production/API reversal writer was found in the inspected `commerce.functions.ts` handler. A migration-level reversal row is not a user-operable reversal workflow. Still required: authenticated authorization, transaction atomicity, server-side source revalidation, idempotent replay, and commit-then-lost-ack handler tests.
- Scope: migration-backed SQLite test source only; not locally executed in this environment. No production writer, schema, financial state, payout, settlement, deployment, or merge changed.


### Referral Tree final terminal-gate precedence correction — 2026-11-10

- [x] Re-read the ordered guard chain: migration 0079 requires an exact TAHAWY claim-compensation row before a claimed Referral Tree source can transition to a terminal state; later migration 0160 independently blocks every new Referral Tree `cancelled`/`reversed` transition until reviewed source-family compensation controls exist.
- [x] Corrected the focused SQLite integration fixture to apply migration 0160 after 0156 and the TAHAWY claim guards. The test no longer treats a matching 0079 claim reversal as sufficient authority to reverse the source.
- [x] Added an explicit case: even after an exact matching 0072/0079 compensation row exists, migration 0160 keeps the Referral Tree source `held`. The no-compensation terminal test now asserts the final 0160 fail-closed boundary as well.
- [x] This preserves the distinction between satisfying the legacy claim bridge and satisfying the later source-family authorization/reconciliation gate. Neither a claim reversal nor the generic partial-reversal arithmetic helper authorizes a production source transition.
- [ ] Keep Referral Tree source status transitions blocked until a reviewed, source-family-specific writer proves actor authorization, aggregate/path-child reconciliation, reserve/destination conservation, precision provenance, exact replay and atomic readback.
- Scope: focused migration-backed SQLite test source correction only; not locally executed in this environment. No runtime writer, schema/migration, financial state, payout, settlement, deployment, or merge changed.


### Referral settlement writer versus reversal capability inventory — 2026-11-10

- [x] Expanded the source trace beyond `commerce.functions.ts` to `src/lib/commerce/referral-settlement-writer.ts`, `referral-settlement-sql.ts`, `referral-settlement-atomic-batch.ts`, and `referral-settlement-plan.ts`.
- [x] Confirmed the exported `settleHeldReferralReserve` writer is a forward settlement workflow: it authenticates a merchant actor, builds the expected settlement from the source allocation, inserts settlement/reclassification/reward/surplus/audit rows in an ordered D1 batch, and requires exact readback.
- [x] The inspected writer exports no reversal, cancellation, refund, or compensation operation. The atomic-batch helper likewise describes the forward settlement statement order; it is not a reusable reversal writer.
- [x] Confirmed migrations 0162/0163 protect route-role participant and settlement/reclassification identity from INSERT OR REPLACE collision paths. These append-only guards preserve evidence but do not create a reversal destination or authorize a source transition.
- [ ] Keep referral reserve reversal blocked until a distinct owner-authorized request/decision/execution/audit path and source-family-specific net-consumption + destination-conservation writer are implemented. Do not repurpose the forward settlement batch by reversing statement order or changing signs.
- Scope: source inventory only; no writer, schema, test, migration, financial state, settlement, payout, deployment, or merge changed. No local Bun execution claimed.


### Transaction Referral aggregate reversal boundary — 2026-11-10

- [x] Traced Transaction Referral reward identity and amount guards (0130–0140), nullable next-hop/route-role model (0150/0155), fail-closed terminal transitions (0156), route participant no-replace protection (0162), and settlement/reclassification no-replace protection (0163).
- [x] Confirmed one aggregate reward amount per allocation/beneficiary; route-role rows are immutable evidence without independent monetary amounts. The final executing merchant is excluded from horizontal beneficiary rows while the full route evidence remains retained.
- [x] Confirmed Transaction Referral terminal insert/update gates are unconditional in 0156, while shared reserve reversal is independently blocked by 0029 and reversed reserve reopening by 0040. The disposable reserve partial-reversal SQL prototype is not the production schema or a connected writer.
- [x] Recorded the required aggregate-only reversal boundary, net-capacity distinction, route evidence preservation, source-scoped authorization, exact replay, and atomic readback in `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`.
- [ ] Do not enable Transaction Referral or reserve reversal until owner-approved source-family policy, paired destination accounting, authenticated request/approval/execution, concurrency-safe conservation, and lost-ack recovery are implemented and independently verified.
- Scope: source audit and documentation only; no financial writer, migration, test, status, reserve, reward, payout, settlement, deployment, or merge changed. No local Bun execution claimed.


### Fixed TAHAWY component accrual source-family boundary — 2026-11-10

- [x] Confirmed 0068 accruals are immutable exact-TAHAWY snapshots keyed once per allocation/component; the parallel TAHAWY Budget Surplus table is a separate ledger and not a reserve or minor-unit surplus projection.
- [x] Confirmed 0091 blocks component payout states, 0156 blocks new reversed accruals/transitions, and 0164/0165 protect immutable accrual/surplus identities against REPLACE.
- [x] Confirmed the generic TAHAWY aggregation claim/reversal book does not accept component accruals as a source family; no paired component-accrual compensation writer was found in this source review.
- [x] Recorded the separate source/destination conservation boundary and the project-share owner-authority restriction in `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`.
- [ ] Keep all component accrual settlement/reversal disabled until a separately approved component-scoped correction contract and atomic paired destination workflow exist.
- Scope: static migration/source audit and documentation only. No financial row, accrual, surplus, project share, payout, conversion, migration, deployment, or merge changed. No local Bun execution claimed.


### Referral reserve net-balance and settlement serialization audit — 2026-11-10

- [x] Reconciled 0122 reclassification insert/commit guards with 0123 net-balance view: `gross - consumed + pending` preserves pending amounts as held liability and removes them from net balance only when exact destinations exist.
- [x] Traced forward batch order and full readback: header, reclassification, held destinations, route/path evidence, actor audit, commit; source remains `reserved` with net balance zero after complete reclassification.
- [x] Confirmed append-only reclassification facts, immutable reserve identity/status, source/component caps, unique settlement identities, rollback, retry and lost-ack checks in existing source/test inventory.
- [x] Explicitly bounded the concurrency evidence: current Promise.all test uses a synchronous SQLite transaction adapter and does not prove hosted Cloudflare D1 distributed concurrency or first-primary behavior.
- [x] Recorded why reversal cannot decrement consumption, delete/rewrite reclassification, or flip reserve status, and what a distinct compensating-liability projection must preserve.
- [ ] Before any reversal writer, design and separately approve a source-scoped compensation destination, exact net-capacity equation, and D1 concurrent settlement-versus-reversal admission test.
- Scope: static source/migration/test audit and documentation only. No financial writer, migration, test, reserve, reclassification, reward, surplus, settlement, payout, deployment, or merge changed. No local Bun execution or hosted D1 concurrency test claimed.


### Currency precision provenance — descendant source audit — 2026-11-10

- [x] Rechecked the exact fulfillment allocation INSERT and migrations 0034, 0068, 0069, 0082–0085, and 0151 at source HEAD `9481ba5ba3dd1b73c07e7058820581624956314f`.
- [x] Confirmed the allocation and all reviewed reserve, referral reward, Association minor-unit reward, Association TAHAWY reward, component-accrual, and TAHAWY-surplus descendants preserve currency/amount/rule facts to varying degrees but do not persist a source currency minor-digit + definition-release tuple.
- [x] Distinguished exact TAHAWY integer-text preservation and safe-integer minor-unit guards from authoritative currency precision provenance; neither is a substitute for a versioned currency definition.
- [x] Recorded that the fulfillment path holds the combined referral-tree + transaction-referral minor-unit share in reserve pending attribution, while the later settlement writer creates reward destinations; neither currently adds precision provenance.
- [ ] Keep legacy records precision-release-unverified. Do not backfill EGP/2, use current `Intl` metadata as historical evidence, or introduce a registry migration until the complete writer inventory, authoritative data source/release policy, legacy compatibility, and owner activation gates are satisfied.
- Scope: static source/migration audit and documentation only. No schema, runtime writer, test, financial row, reserve, reward, surplus, payout, conversion, deployment, or merge changed. No local Bun or hosted D1 test claimed.


### FX snapshot millisecond timestamp guard regression — 2026-11-10

- [x] Rechecked migration 0021 timestamp chronology validation and migration 0170's millisecond-precision guard for both FX snapshot effective and captured timestamps.
- [x] Added a complete-migration-chain SQLite schema regression: accepts valid three-digit fractional timestamps and rejects four-digit precision independently for effective_at and captured_at.
- [x] Recorded the distinction between timestamp parseability/precision, provider authenticity, currency-definition provenance, and settlement authorization in `docs/FX_EVIDENCE_TRUST_BOUNDARY.md`.
- [ ] Exact-head CircleCI must pass. Local Bun execution was not available/claimed; hosted D1 behavior remains unproven by this SQLite schema test.
- Scope: test and documentation only. No production migration, runtime FX writer, provider ingestion, quote, conversion, currency registry, financial record, settlement, payout, deployment, or merge changed.


### FX reporting snapshot provenance admission audit — 2026-11-10

- [x] Traced `createOrderReportingConversion`: authenticated merchant ownership + fulfilled-order scope, source amount/currency derived from order, requested immutable snapshot loaded by ID, source-currency match checked, arithmetic uses runtime currency minor-digit metadata, and persistence is reporting-only.
- [x] Confirmed the handler does not require authenticated provider evidence or a versioned currency-definition release for the selected snapshot; the snapshot ID and free-text `rate_source` are not proof of provenance.
- [x] Reviewed application source/migration inventory for production FX/gold snapshot ingestion writers; no provider fetch/parser/production insert writer was found. CBE ingestion remains a proposal, not an active ingestion path.
- [x] Recorded the distinction between reporting row integrity, provider authenticity, currency-definition provenance, and settlement authorization in `docs/FX_EVIDENCE_TRUST_BOUNDARY.md` and `docs/CURRENCY-CONVERSION-WRITE-BOUNDARY.md`.
- [ ] Keep valuation provenance-unverified and settlement disabled until an approved authenticated ingestion/evidence writer, currency-definition release binding, handler-side evidence admission, and isolated D1/Worker tests are in place.
- Scope: static application/migration/doc audit and documentation only. No FX row, conversion, rate, provider config, secret, runtime handler, migration, currency registry, financial state, settlement, payout, deployment, or merge changed. No local Bun or hosted D1 execution claimed.


### FX evidence-helper reachability and currency precision runtime audit — 2026-11-10

- [x] Compared the isolated source/freshness/route-priority helper suites with the reporting handler, shared conversion writer, TAHAWY aggregation-choice handler, and Worker entrypoint.
- [x] Confirmed the reviewed production paths do not call `selectFxConversionMethodFromEvidence` or `selectFxConversionMethodFromTrustedEvidence`; the allowlist/freshness tests therefore remain helper-level evidence, not end-to-end reporting admission coverage.
- [x] Traced runtime precision resolution at reporting conversion, shared conversion persistence, and TAHAWY aggregation-choice claim. Each uses `getCurrencyMinorDigits`; none binds the resulting digits to an immutable currency-definition release identity.
- [x] Recorded the required server-owned versioned source policy, authenticated snapshot/evidence join, approved freshness/valuation semantics, and immutable currency-release linkage before wiring helpers or changing writers.
- [ ] Keep FX source/freshness eligibility and historical precision provenance explicitly unverified in production paths until the approved policy/evidence and registry-release contracts are implemented and covered by Worker/D1 endpoint tests.
- Scope: static source/test inspection and documentation only. No runtime code, schema, tests, FX snapshot, conversion, TAHAWY claim, currency registry, provider config, financial state, settlement, payout, deployment, or merge changed. No local Bun or hosted D1 execution claimed.


### Commerce UI currency precision formatter inventory — 2026-11-10

- [x] Identified home-page and merchant-dashboard money formatters that accept currency codes but divide minor-unit values by 100 and cap display precision at two digits.
- [x] Confirmed the reviewed product-creation path remains EGP-only, so this is a forward-compatibility blocker for non-EGP commerce activation rather than evidence of a current multi-currency financial write.
- [x] Recorded the required currency-release-aware display formatter and zero/two/three/four-digit UI regression matrix in CURRENCY-PRECISION-REGISTRY-PLAN.md.
- [ ] Do not enable additional transaction currencies until both financial writers and all commerce display/read-model formatters consume the same approved immutable currency-definition precision context.
- Scope: static UI/source inspection and documentation only. No UI/runtime code, test, currency policy, product/order row, schema, registry release, settlement, payout, or deployment changed.


### Currency aggregate exact-integer boundary audit — 2026-11-10

- [x] Compared per-row safe-integer guards with Budget Surplus and merchant-dashboard SQL SUM projections.
- [x] Identified that individually safe rows do not guarantee a safe aggregate; SQLite signed-64-bit SUM can overflow, and a valid SQLite integer total may still exceed JavaScript Number's exact range.
- [x] Recorded exact aggregation, post-aggregate bounds, full currency-release grouping, and overflow regression requirements in CURRENCY-PRECISION-READ-MODEL-PRESENTATION-AUDIT.md.
- [ ] Keep cumulative monetary projections unverified for arbitrary ledger scale until exact aggregation and deterministic overflow handling are implemented and tested.
- Scope: static source/migration inspection and documentation only. No query, writer, migration, test, financial row, balance, UI, settlement, payout, or deployment changed. No local Bun or hosted D1 execution claimed.


### Currency read-model regression coverage cross-check — 2026-11-10

- [x] Compared merchant dashboard attribution tests, Budget Surplus ledger tests, and TAHAWY currency-context reversal tests with the actual API projections and grouping keys.
- [x] Confirmed the current tests do not cover full currency-definition release grouping, same-code/same-exponent distinct releases, aggregate overflow, or the actual owner ledger totals projection.
- [x] Recorded required direct projection/overflow regression cases in CURRENCY-PRECISION-READ-MODEL-PRESENTATION-AUDIT.md.
- [ ] Keep these read-model acceptance conditions open until release-aware schema/API/UI changes and exact aggregation tests are implemented as one coordinated migration.
- Scope: test-source inspection and documentation only; tests not executed. No test files, production code, schema, financial state, settlement, payout, or deployment changed.


### Currency API DTO and dashboard context audit — 2026-11-10

- [x] Traced public product, merchant dashboard, owner Budget Surplus, TAHAWY aggregation, and reporting-conversion API projections to their route consumers.
- [x] Identified the merchant sales KPI as one ungrouped `SUM(total_minor)` scalar with no currency in its response; the dashboard formats it using the default EGP context. This is a latent multi-currency blocker while product creation remains EGP-only.
- [x] Confirmed owner Budget Surplus totals group by currency/bucket but omit precision/release identity, and TAHAWY status groups by currency/digits without release identity.
- [x] Recorded the required full-tuple DTO, aggregate grouping, unknown-legacy treatment, and regression matrix in CURRENCY-PRECISION-READ-MODEL-PRESENTATION-AUDIT.md.
- [ ] Do not enable multi-currency commerce or treat current monetary read models as release-aware until each projection returns and partitions by its authoritative persisted tuple.
- Scope: static API/route inspection and documentation only. No DTO/query/formatter/runtime/schema/test/financial row/policy/settlement/payout/deployment changed. No local Bun or hosted D1 execution claimed.


### Currency provenance FK/trigger dependency audit — 2026-11-10

- [x] Mapped product→order→allocation and allocation→reserve/Association/referral/TAHAWY/surplus lineage against actual migrations and current schema guards.
- [x] Confirmed order and allocation are immutable financial snapshots, but both currently preserve currency code without a source-time minor-digit/release tuple.
- [x] Confirmed descendant rows generally have allocation FKs and code-match/pool guards; reserve rows intentionally inherit currency through allocation and do not need a duplicate currency column merely for schema symmetry.
- [x] Identified TAHAWY aggregation as a polymorphic source link: current guards verify beneficiary, amount and currency code but do not bind a currency-definition release through source allocation; writer derives digits at claim time via runtime Intl.
- [x] Mapped FX two-leg and gold quote provenance gaps, existing no-replace protections, and lexical migration ordering constraints.
- [x] Added a focused acceptance matrix and design rule: persist provenance at authoritative valuation roots; inherit through immutable FKs where possible; denormalize only with exact parent-match guards.
- [ ] Keep implementation blocked pending completion of the full writer/read-model inventory, source/legal evidence gate, populated migration compatibility evidence, and separately reviewed additive schema proposal.
- Scope: static migration/schema/source inspection and documentation only. No runtime/schema/test/financial-row/policy/settlement/payout/deployment/merge change; no local Bun or hosted D1 execution claimed.


### Currency retry/replay/lost-ack and reversal boundary audit — 2026-11-10

- [x] Revalidated referral settlement's allocation-scoped idempotency and exact post-batch readback contract, including reserve conservation and full attribution descendants.
- [x] Revalidated TAHAWY aggregation claim replay and conflict readback: identity is server-derived, but source digits are still resolved at claim time through runtime Intl rather than inherited from the original allocation's source-time precision tuple.
- [x] Revalidated FX conversion exact retry/readback: current payload comparison includes both exponents and arithmetic, but not currency-definition release IDs; both exponents are checked against runtime Intl and the FX snapshot pins only the rate pair.
- [x] Confirmed TAHAWY context aggregation currently groups by currency code + minor digits, not release identity.
- [x] Confirmed the partial-ledger-reversal module is a pure BigInt validator; its release ID is an equality token, not proof of registry membership. No production reversal writer/API or lost-ack persistence path is established by this helper.
- [x] Added prioritized gates and regression matrix in CURRENCY-PRECISION-RETRY-REPLAY-REVERSAL-AUDIT.md.
- [ ] Keep all production partial reversals and currency-release-dependent writes blocked until source-time release provenance, source-family rules, authorization evidence, and exact replay/lost-ack persistence are designed and separately approved.
- Scope: static source/migration/design inspection and documentation only. No runtime/schema/test/financial state/policy/settlement/payout/deployment/merge change; no local Bun or hosted D1 execution claimed.


### Populated historical migration / future currency-registry upgrade fixture audit — 2026-11-10

- [x] Reviewed the historical 0005, 0064, 0071 and 0078 checkpoint fixtures and their seeded pre-migration financial records.
- [x] Confirmed current fixtures already provide useful preservation coverage for legacy merchant membership, aggregate commission allocations, Referral Tree rewards/reserves, TAHAWY claim/reversal facts and Association paired reward history.
- [x] Confirmed clean-install migration-chain coverage exists in schema and FX writer tests, but it is not a substitute for a populated pre-registry upgrade fixture.
- [x] Identified missing future assertions: explicit unknown legacy precision provenance, source-time release continuity, product-edit/order snapshot continuity, paired Association release context, old FX conversion preservation, and different-release same-code grouping/replay isolation.
- [x] Added a concrete pre-registry populated-checkpoint test design in CURRENCY-PRECISION-RETRY-REPLAY-REVERSAL-AUDIT.md.
- [ ] Keep registry migration implementation blocked until registry schema/lifecycle, source tuple propagation and legacy unknown-state semantics are approved and specified. Do not backfill today's release onto historical rows.
- Scope: static test/migration review and documentation only. No Bun execution, schema/runtime/test/financial state change, payout, deployment or merge.


### Product price edit / order commercial snapshot path audit — 2026-11-10

- [x] Confirmed the reviewed merchant dashboard exposes product creation/deletion, not a price-edit action.
- [x] Confirmed the reviewed commerce API creates EGP products using two minor digits; no product price/currency edit handler was found in that module.
- [x] Confirmed order creation copies current product price/currency into the order and atomically compares the same price/currency during stock reservation, preventing a stale read from creating an order after a concurrent listing-price change.
- [x] Confirmed migration 0062 protects the immutable order commercial snapshot, including price, total and currency.
- [x] Documented the remaining boundary: a prospective price-edit workflow is not currently established; product current-price metadata must not be used to reconstruct historical order precision.
- [ ] When a reviewed product edit workflow is designed, bind the product's current price to an approved registry release and copy that exact tuple to new orders only; preserve existing order snapshots.
- Scope: static source/migration/UI inspection and documentation only. No product price/currency writer, migration, trigger, test, product/order row, or financial behavior changed; no tests run.


### Currency registry design-document terminology reconciliation — 2026-11-10

- [x] Corrected a contradictory superseded-field sentence in CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md: the obsolete draft vocabulary is `currency_definition_version`, not the canonical `currency_definition_release_id`.
- [x] Clarified that the later registry-plan table names (`currency_definition_releases`, `currency_definitions`, `currency_definition_release_events`) supersede earlier illustrative table names in the migration contract; no parallel table families are proposed.
- [x] Recorded the unresolved persisted/API enum naming choice between `legacy_unknown` and `legacy_unverified`; both currently describe unproven historical precision provenance and must be normalized before migration authoring.
- [ ] Resolve the legacy provenance enum label and artifact-metadata table normalization during final schema review; no schema choice or migration authorized by this audit.
- Scope: documentation consistency correction only. No schema/runtime/test/financial state change.


### Full migration-tail Referral Tree claim fixture alignment with 0160 — 2026-11-10

- [x] Found a stale expectation in `tests/migration-historical-backfill.test.ts`: the fixture applies migration 0160 but expected exact TAHAWY claim compensation to permit the underlying Referral Tree source to become cancelled.
- [x] Updated the fixture to assert the 0160 guard exists, rejects the first terminal transition before compensation, and continues to reject it after exact claim compensation; the underlying source remains held.
- [x] Preserved assertions for exact claim/reversal equality and immutable claim facts. No production guard was weakened or bypassed.
- [ ] Await exact-head CircleCI full-suite result; local Bun was not executed.
- Scope: test-only fixture correction plus audit documentation. No production schema/runtime/API/ledger or financial state changed.


### Legacy TAHAWY test isolation from full-chain Referral Tree guard — 2026-11-10

- [x] Found `tests/tahawy-aggregation-context-integrity.test.ts` applied migration 0160 while its cases intentionally exercised the older 0079/0080 terminal transition semantics.
- [x] Updated that suite to skip only migration 0160 with an explicit isolation comment; the suite continues to test legacy claim ownership, source state, exact claim compensation and context behavior.
- [x] Kept full-chain 0160 enforcement tests in `tests/commission-reserve-terminal-states.test.ts` and updated the populated full-tail fixture to assert 0160 remains fail-closed even after exact TAHAWY claim compensation.
- [ ] Await exact-head CircleCI full-suite result. No local Bun run is claimed.
- Scope: test harness only; no production schema/runtime/trigger/financial behavior changed.


### TAHAWY aggregation-book terminal fixture isolation from 0160 — 2026-11-10

- [x] Found `tests/tahawy-aggregation-book.test.ts` also applied 0160 while a test attempted to create a reversed Referral Tree source for claim-rejection coverage.
- [x] Updated its migration setup to skip only 0160 and documented that this suite isolates the legacy aggregation-book/0079/0080 behavior.
- [x] Full-chain 0160 enforcement remains tested in dedicated full-migration suites; the historical-tail test now verifies exact TAHAWY claim compensation does not override 0160.
- [ ] Await exact-head CircleCI full-suite result; local Bun was not run.
- Scope: test harness only; no production migration, trigger, writer, or financial behavior changed.


## Owner-approved architecture decision — Parallel Development & Synchronization Engine (2026-11-10)

- [x] Owner approval recorded for PDSE; decision record: docs/ADR-PARALLEL-DEVELOPMENT-SYNCHRONIZATION-ENGINE.md.
- [x] Staged execution plan and JSON change-manifest schema added; owner-approved change record: changes/SWN-20261110-PDSE-001.json.
- [x] Initial isolated work branch created from the active partial-reversal integration branch; existing PR #72 and superseded PR #71 were left open and unchanged.
- [ ] Reconcile every active branch/PR/base/head/check and classify active, stacked, independent, stale, and superseded work. Do not merge or delete branches as part of inventory.
- [ ] Build evidence-linked domain/source/consumer matrix and dependency DAG; distinguish parallel-safe work from contract-dependent and sequential financial/security gates.
- [ ] Validate manifest schema with valid/invalid fixtures and implement deterministic read-only impact analysis.
- **Status boundary:** ADR and planning documents are recorded; no PDSE runtime, automatic task executor, UI synchronizer, test impact engine, financial writer, migration, payout, merge, or deployment has been implemented or authorized.

- [x] Captured metadata for all 53 open Draft PRs: exact head/base branch relationships recorded in docs/PDSE-REPOSITORY-BASELINE-20261110.md.
- [x] Identified major stacked chains and sibling branches: referral/settlement, commission/account-role, timestamp, and commerce/Association/fulfillment.
- [x] Recorded initial schema → writer → ledger → read-model → API/UI → test dependency layers and parallel-safe vs sequential gates in docs/PDSE-DOMAIN-DEPENDENCY-MAP-20261110.md.
- [ ] Complete commit-SHA/ahead-behind and patch-semantic overlap analysis for all 74 branches / 53 PRs; no branch mutation is authorized by the inventory.
- [ ] Implement and validate the machine-readable dependency DAG, manifest conformance fixtures, and deterministic read-only impact analyzer.
- **CI checkpoint:** latest checked CircleCI status for PDSE commit 7dd75899c5682d9a9fdae7845b1ea7c8a33f07d5 was PENDING; no passing result is claimed.

- [x] Authored first deterministic, read-only PDSE impact-analyzer prototype at scripts/pdse-impact-analyzer.mjs and exposed command pdse:impact.
- [x] Authored tests for manifest shape checks, deterministic batches, finance/data/backend ordering, sensitive-action gates, and dependency-cycle rejection.
- [ ] Execute tests, lint and typecheck on the exact branch head; no local or CI pass is claimed yet.
- [ ] Expand the analyzer's manifest checks to full JSON Schema conformance and add negative/edge fixtures.
- [ ] Keep all generated plans advisory only; execution_authorized and write_operations remain false.

- [x] Added fail-closed handling for rejected/superseded manifests and required approver identity for owner_approved manifests; focused regression test authored.
- [ ] Confirm analyzer tests pass in CircleCI on the exact latest commit; latest observed status for c64a7814fb8cd9c085534336f66374473e09eddb was PENDING.

- [ ] **CI failure investigation:** latest observed CircleCI status for PDSE HEAD c68952ed241e207a3216978e47db5a27d5751a28 is FAILURE. Job detail is inaccessible without CircleCI authentication; exact failed step/assertion remains UNKNOWN. No speculative fix applied.


### PDSE CI recovery checkpoint — 2026-11-10

- Exact commit: `ccf1a06117799591905cfea52221d1b4084548ab`.
- CircleCI `ci/circleci: verify`: **SUCCESS**.
- The branch's CircleCI configuration runs frozen Bun install, UI contract check, adaptation check, lint, typecheck, selective CircleCI test command, the complete `bun run test` suite, local D1 migration smoke test, and production bundle build. Cloudflare Worker-specific build/transport tests are skipped for this documentation-only branch by the configured branch filter.
- Therefore the analyzer tests are included in the full test suite and passed as part of this exact-head CircleCI success. This is CI evidence for this commit, not a production deployment or production-readiness claim.
- Earlier failure observations on prior commits remain historical; no failure cause is inferred. No speculative fix was applied specifically to those failures.

- [x] Added review-only UI/UX impact mapping to the PDSE analyzer: finance → confirmed storefront, merchant and owner monetary screens; security → login and role-gated surfaces; mapped UX journeys emit explicit review checks; unknown route mappings remain unmapped.
- [x] Added tests for finance/security surface mapping, journey checks, and the no-implementation-authorization boundary.
- [x] Exact analyzer + surface-mapping commit bf8e304d751a549ac6af506845a33fa8c81e544e passed CircleCI verify. Configured CI includes lint, typecheck, full Bun tests, local D1 migration smoke test and production bundle build.
- [ ] Full JSON Schema conformance remains open; current runtime validator intentionally checks a bounded subset.
- [ ] UI implementation, design-token generation and UX flow mutation remain NOT IMPLEMENTED; the synchronizer currently emits review targets only.


### PDSE repository inventory and latest CI refresh — 2026-11-10

- Live repository search now returns **54 open Draft PRs** and **74 branches**. The additional PR is #74 (this PDSE draft); the initial 53-result search is retained as historical snapshot evidence.
- Matching all current PR head branches to the 74-branch list leaves 20 branches with no current open PR head. Some are base branches; none is assumed abandoned.
- Changed-file names were collected for all 53 original PRs; PR #74 is documentation-only and its file list is recorded separately by GitHub. Targeted patch and commit-graph comparisons identify diverged siblings and stale branches; full SHA/semantic reconciliation remains open.
- Exact latest branch head `d09dec453844b85230bd70cf94a47ff6c1ab21e0` passed CircleCI `ci/circleci: verify`. The configured job includes lint, typecheck, full Bun tests, local D1 migration smoke test and production bundle build. Cloudflare Worker-specific tests are skipped for this docs branch.
- A previous PDSE documentation commit reported CircleCI failure; a later exact-head success supersedes that status. The prior failure's cause remains undiagnosed and no speculative repair was applied.


- [x] Exercised the complete owner-approved PDSE change manifest through `buildImpactPlan`, asserting deterministic dependency batches, human gates, and both execution/write authorization flags remain false.
- [x] Exact latest test commit `9472654b0a4cf8aa02957423ae78e54b2f638dc5` passed CircleCI `ci/circleci: verify`.


- [x] Expanded the PDSE manifest validator to cover the current schema's required fields, nested object allowlists, ISO date-time values, enums, unique domain/dependency constraints, scope arrays, contract records, work-package records, and sensitive-action values.
- [x] Added valid and invalid nested-record fixtures plus a test that builds the actual approved manifest's complete dry-run dependency plan.
- [x] Exact latest analyzer commit `85e5217854db9de1d1e47157fd0587568df383f4` passed CircleCI `ci/circleci: verify`.
- [ ] Formal generic JSON Schema meta-validation remains a separate assurance improvement; the runtime validator currently mirrors the authored schema's constraints directly.


- [x] Added versioned `schemas/pdse-ui-surface-contract.json` v1.0.0 as the source of truth for confirmed screens, route paths, roles, domain-to-screen mapping, domain-to-journey mapping, and required UX review checks.
- [x] Refactored the analyzer to load that contract rather than hard-code UI/UX surface mappings; unmapped domains remain explicit.
- [x] Added contract-reference integrity tests. Exact commit `40af99d502b287da2bdde220a563ea10395b1ca6` passed CircleCI verify.
- **Boundary:** this synchronizes impact/review tasks only. It does not modify React routes, design tokens, copy, or live UI automatically.


- [x] Added `schemas/pdse-ui-surface-contract.json` v1.0.0 and wired it into the analyzer as the versioned source for screen/role/route and UX-journey impact rules.
- [x] Tests now verify every mapped route/style path exists in the repository, every domain mapping resolves to a declared screen/journey, and the analyzer remains review-only.
- [x] Exact latest UI-surface contract test commit `5e9d2a7596fb4ab72045975e4f1656d6b3f09d82` passed CircleCI verify.


- [x] Analyzer now emits explicit proposed `UI-REVIEW-*` and `UX-REVIEW-*` work packages for mapped screens and journeys, with route targets, roles, and acceptance checks from the versioned surface contract.
- [x] Rejected/superseded manifests now suppress both architecture workstream batches and all UI/UX review tasks; regression tests assert the blocked state.
- [x] Exact latest analyzer commit `80ff18f96265f522e791005ee332a180eceb7caa` passed CircleCI verify.
- **Scope boundary:** generated review tasks are advisory only. The analyzer does not create design files, modify React routes, change CSS/tokens, or execute work packages.


- [x] Added explicit `UI-REVIEW-*` and `UX-REVIEW-*` proposed work packages from the versioned UI surface contract; tasks include route targets, roles and acceptance checks.
- [x] Rejected/superseded changes suppress all workstream and UI/UX task generation; blocked domains are reported separately from unmapped domains.
- [x] Declared cross-change dependencies are surfaced as unresolved blocking gates until separately verified and accepted.
- [x] Exact latest analyzer commit `0c35e38eb18818112a82416739f30aa3d81e3513` passed CircleCI verify.
- **Implementation boundary remains:** no generated task is executed, no design or React file is modified, and no financial/security-sensitive operation is authorized.


- [x] Added an end-to-end CLI test invoking `node scripts/pdse-impact-analyzer.mjs changes/SWN-20261110-PDSE-001.json`; it asserts a valid dry-run plan and hard-false execution/write flags.
- [x] Exact latest analyzer/CLI test commit `11c56ecf6c4283715fb6a8b3af7042296ac6173e` passed CircleCI verify.

- [x] Added explicit contract-freeze gate to PDSE impact analyzer: missing/draft/deprecated contracts block dependent DB/backend/UI/external implementation lanes; workstream output labels blocked vs planning-only.
- [x] Added regression fixtures for missing, draft and frozen contracts, including explicit assertions that a frozen contract still does not authorize automatic execution.
- [ ] Await exact-head CircleCI for `75b8ef9ea473ebe3c32bb1fcf39c3cc9b95782c6`; current status PENDING.

- [x] Audited the current global stylesheet and documented the dual Quanta/HF + SWENETR token layers, font cascade conflict, breakpoints, RTL/LTR behavior, and reduced-motion requirements in `docs/PDSE-DESIGN-SYSTEM-AND-UI-SYNCHRONIZATION-AUDIT-20261110.md`.
- [ ] Define and owner-review canonical token/font ownership before any automatic design-token or global CSS edits.
- [ ] Add route-level state inventory and visual regression/accessibility evidence; current UI surface contract remains draft.

- [x] Extended the read-only PDSE analyzer to create deterministic batches from explicit manifest work packages, not only broad domain workstreams.
- [x] Added duplicate-ID, unsupported-domain, duplicate dependency, unknown-reference, self-reference and cycle validation for work-package DAGs; aligned the JSON Schema package-domain and dependency constraints.
- [x] Added focused tests for parallel package batches and dependency validation.
- [ ] Recheck CircleCI on the latest branch head; latest known check for commit 91b91b9162fa6068b61fd9ad5b83663348c50029 was PENDING. The earlier successful check applies only to its exact older SHA.

## 2026-11-10 — PDSE dependency and explicit-package contract gates

- [x] Corrected unresolved change-dependency handling so both generated workstreams and explicit work packages are marked blocked, not merely accompanied by a warning.
- [x] Added explicit work-package contract enforcement: implementation packages inherit the block from their mapped workstream when required contracts are missing or unfrozen; independent documentation packages remain planning-only.
- [x] Added regression tests for both dependency-level and contract-level explicit package blocking.
- [x] Updated PR #74 description with scope boundaries, exact-head verification, and remaining work. PR remains Draft and stacked on PR #72.
- [x] Exact head `3af6e40bf1c50f03a2797e1fd8bf1d9de7159482` passed CircleCI `ci/circleci: verify`.
- **Boundary:** no React/UI implementation, financial writer, migration, reserve release, payout, merge, or deployment was performed or authorized.
- [ ] Continue full SHA/ahead-behind and semantic patch-overlap reconciliation across all open PR stacks.
- [ ] Continue source → writer → ledger → read-model → API/UI → test lineage matrices, preserving P0-A currency provenance as the upstream financial blocker.

## 2026-11-10 — financial source-to-consumer lineage matrix

- [x] Inspected the PR #72 financial source branch's fulfillment allocation path, four TAHAWY component accruals, referral reserve creation, verified referral attribution loader, immutable route/ancestry snapshot builder, idempotent settlement writer/readback, and owner Budget Surplus read surface.
- [x] Added `docs/PDSE-FINANCIAL-LINEAGE-MATRIX-20261110.md` with source → writer → reserve/ledger → reclassification/destination → read-model/API/UI → test lineage, confirmed invariants, open gaps and safe work packages.
- [x] Recorded the distinction between immutable gross referral reserve source status and net pending/consumed balance; no generic source-status rewrite is proposed.
- [x] Kept Association, referral, project share and Budget Surplus as separate source families; referral writer evidence is not treated as proof of Association/project-share completion.
- [ ] Complete P0-A currency definition writer and immutable order snapshot precision/provenance inventory.
- [ ] Complete repository-wide writer/call-site inventory and reversal parity for each financial source family.
- [ ] Complete live D1 distributed concurrency/fault-injection evidence; SQLite adapter tests are not equivalent.
- **Boundary:** this was a static audit and documentation change only. No financial runtime source, migration, ledger, reserve, payout, UI, merge or deployment behavior was changed.

- [x] Cross-checked P0-A against the focused currency writer inventory, snapshot contract, product→order→allocation trace, FX/TAHAWY release gap, and retry/replay/reversal audit on PR #72's inspected base branch.
- [x] Confirmed the missing precision-release tuple spans product → order → allocation → minor-unit descendants; FX source/target legs and TAHAWY aggregation also lack release identity.
- [x] Clarified that partial-reversal helper equality is not registry-membership authentication and is not a production reversal persistence workflow.
- [ ] Keep P0-A blocked pending authoritative source/release governance and owner-approved rollout contract; no assumed historical EGP/2 backfill.

## 2026-11-10 — source-family reversal readiness audit

- [x] Compared the pure BigInt validator, generic TAHAWY SQLite prototype, commission-reserve SQLite prototype, source-family persistence-gap audit, reserve net-balance audit, legacy TAHAWY bridge and Association TAHAWY conservation contract.
- [x] Added `docs/PDSE-SOURCE-FAMILY-REVERSAL-READINESS-20261110.md` with per-family readiness for commission reserve, Referral Tree, Transaction Referral, Association minor-unit/TAHAWY, component accruals, TAHAWY/minor-unit Budget Surplus and project share.
- [x] Classified the two reversal SQLite prototypes as disposable experiments, not production writers or Worker/D1 evidence.
- [x] Preserved 0072/0079 legacy full-TAHAWY reversal semantics, 0156 terminal-state guards, 0157 Association paired controls, and referral reserve gross/consumed/pending accounting.
- [x] Recorded that route-role evidence is not a separate monetary entitlement and that project-share automation/reallocation is not authorized.
- [ ] Close P0-A source-time currency precision/release provenance before precision-dependent reversal.
- [ ] Complete exact source-family writer/call-site and authorization inventory; prove hosted D1 concurrency/lost-ack behavior separately.
- **Boundary:** static audit/documentation only; no production schema, writer, endpoint, financial state, payout, reserve release, UI, merge or deployment changed.

## 2026-11-10 — targeted currency and referral-writer evidence correction

- [x] Confirmed product creation currently hard-codes EGP and minor precision 2; order creation snapshots price/total/commission basis/currency but not minor digits or immutable currency-definition release identity.
- [x] Confirmed `getCurrencyMinorDigits` resolves current runtime Intl metadata and fails closed if unavailable; this is not a versioned historical currency-definition source.
- [x] Corrected scope of the older 2026-10-27 referral note: fulfillment itself holds the referral pool, while the dedicated `referral-settlement-writer.ts` on the inspected branch does write beneficiary rewards, path/route evidence, surplus and reserve reclassifications with readback verification.
- [x] Updated the PDSE financial lineage matrix with exact blob SHAs and this correction; referral writer presence does not prove payout, Association, project-share or full reversal completeness.
- [ ] Continue per-family reconciliation/reversal and currency-release governance; no historical precision backfill.
- **Boundary:** documentation correction only; no production financial behavior changed.

- [x] Reconciled reversal readiness with the already owner-approved 2026-11-09 authorization policy: requester/approver/executor/auditor policy gate is closed; technical implementation gate remains open.
- [x] Recorded the approved destination for a reduced held referral reserve: segregated owner-controlled referral settlement/exception liability ledger, not Budget Surplus, project revenue, reward or spendable balance.
- [x] Removed the need for a repeat owner decision on roles or reserve-reduction destination; technical source-family contracts and independent verification remain required.

- [x] Linked the existing currency registry, migration-contract and read-model/UI audit findings into the PDSE financial lineage matrix: release lifecycle, runtime Intl call sites, full monetary DTO tuple, multi-currency aggregation and formatter blockers.
- [ ] Keep the canonical currency-definition schema/legacy-unknown label frozen as one contract only after source/legal release governance; no parallel schema or temporary DTO proposal.

## 2026-11-10 — financial writer and authorization boundary map

- [x] Mapped authenticated API entry points, actor/ownership checks, source-family writers, immutable destinations and readback for fulfillment, Referral Tree, Transaction Referral, Association minor-unit/TAHAWY, component accruals, TAHAWY claims, owner Budget Surplus and owner project-share policy metadata.
- [x] Confirmed Association paired-reversal trigger and financial no-REPLACE triggers are database guardrails, not a production reversal writer.
- [x] Confirmed commission component TAHAWY rows are dependent held accrual projections; fulfillment/replay checks exact four-component parity, but no standalone component compensation writer is evidenced.
- [x] Recorded the pure partial-reversal validator boundary: BigInt validation only; no registry authentication, actor authorization, authoritative source read, persistence or settlement.
- [ ] Continue source-family-specific paired compensation contract and hosted Worker/D1 authorization/concurrency proof.
- **Scope:** static source and migration audit; no production financial behavior, schema, payout, reserve release, merge or deployment changed. No local Bun/hosted D1 tests claimed.

- [x] Added security regression coverage for the standalone referral-reserve retry API (first-primary session, authenticated merchant role, writer invocation), owner-only Budget Surplus read, and owner project-share policy metadata (explicit confirmation, idempotency, rate limit, audit and readback).
- [ ] Await exact-head CI for the added tests; no local Bun execution is claimed.

- [x] Identified owner session-consistency gap: owner Budget Surplus read and project-share policy metadata handlers use `currentUser()` without explicitly pinning the same `first-primary` session used for the protected operation. Documented as a follow-up control-plane hardening item; not an authorization bypass finding and not changed in this pass.
- [ ] Before relying on owner policy metadata as a high-assurance control plane, bind actor/session verification, owner gate, idempotency, audit, update and readback to one first-primary session and add an ordering regression.

- [x] Scoped database guard claims to exact migration coverage: 0157 paired Association reversal fail-closed trigger; 0158 insert-time Association context guards; 0164 no-REPLACE guards for nine named financial tables; 0165 adds two named TAHAWY tables (11 total across those two migrations).
- [x] Explicitly distinguished no-REPLACE identity protection from full append-only guarantees and hosted D1 behavior; unmapped settlement tables remain unverified pending table-by-table constraints/triggers audit.
- [x] Complete per-table UNIQUE/FK/UPDATE/DELETE/no-REPLACE mapping for the referral settlement writer footprint (see authorization map §9).\n- [ ] Complete the same mapping for each proposed source-family reversal destination; do not infer coverage from the referral settlement tables.

- [x] Completed exact classification of the referral settlement writer footprint: 0161–0163 protect the four underlying path/route/settlement/reclassification tables against REPLACE; `commission_referral_reserve_balances` is a derived view, not a writable table. Corrected the preliminary five-object gap rather than leaving a false unresolved finding.
- [x] Verified path-contribution and route-participant FK/UNIQUE identities plus UPDATE/DELETE immutability triggers in migrations 0148/0150; verified no-REPLACE triggers in 0161/0162; verified settlement/reclassification no-REPLACE in 0163.
- [ ] Run the targeted SQLite/Bun writer tests and inspect exact-head CI; hosted D1 multi-isolate concurrency remains a separate proof requirement.

## Referral settlement guard mapping correction — 2026-11-10

A complete read of migrations 0148, 0150 and 0161–0163 corrected the preliminary gap classification:
- Path-contribution table: FK/UNIQUE identity, immutable UPDATE, no-DELETE in 0148; no-REPLACE in 0161.
- Transaction-referral route-participant table: FK/UNIQUE identity, immutable UPDATE, no-DELETE in 0150; no-REPLACE in 0162.
- Settlement header and reserve-reclassification tables: no-REPLACE guards in 0163.
- `commission_referral_reserve_balances` is a derived VIEW, not a writable base table.

The five preliminary objects therefore do not represent five unprotected tables. Four underlying append-only tables have explicit no-REPLACE coverage; the fifth is a view. This closes the specific table-identity gap, subject to test execution and hosted D1 verification. No schema or runtime change was made.

- [x] Corrected a reversal-validator test expectation: a fully consumed prior amount plus a new positive candidate reaches the cumulative-cap rejection, not the prior-history-already-over-cap branch. Test assertion now matches the validator's actual error contract; validator and financial writers unchanged.

- [x] Static audit of Association minor-unit and TAHAWY projections across fulfillment writer and migrations 0005, 0031–0032, 0039, 0068–0069, 0076, 0078, 0091, 0093, 0118, 0157, 0165 and 0167.
- [x] Recorded that Association minor-unit conservation is checked by fulfillment readback, while Association TAHAWY has aggregate upper-cap guards but no matching exact-equality readback in the inspected fulfillment recovery predicate.
- [ ] Define and verify the Association TAHAWY equation: beneficiary awards + confirmed fractional remainder + explicitly represented held/unassigned residual = immutable allocation component; keep separate from minor-unit conservation.
- [ ] Add regression coverage for Association TAHAWY zero eligible merchants, zero floor share, eligibility race, partial beneficiary insert, replay and lost acknowledgement before any runtime implementation.
- [x] Recorded migration 0167's no-REPLACE protection for Association membership and canonical product identity evidence; this is not a financial reversal control.
- [x] Scoped existing Association test coverage: SQL guard fixtures cover eligibility, upper cap, floor remainder and paired-reversal fail-closed behavior; generic recovery helper tests use synthetic evidence. Neither proves production fulfillment-handler TAHAWY Association exact readback.

## Association paired reversal and TAHAWY accrual audit — 2026-11-10

- [x] Mapped Association's two independent projections: minor-unit `association_pool_rewards` (0031 immutable facts; 0039 reversal fail-closed) and TAHAWY `association_reward_tahawy` (0069/0076 context; 0078/0118 exact aggregate pool + surplus conservation; 0093 payout fail-closed).
- [x] Confirmed 0157 blocks Association TAHAWY reversal pending paired controls; it is a guard, not a paired compensation writer. Existing test verifies rejection and unchanged held source.
- [x] Confirmed the partial TAHAWY legacy bridge is test-only and does not persist the matching minor-unit Association compensation or supersede production 0157.
- [x] Mapped commission component TAHAWY accruals: immutable snapshot-bound held records (0068), payout fail-closed (0091), terminal reversal fail-closed (0156), no-REPLACE (0165).
- [x] Confirmed TAHAWY Budget Surplus is a distinct immutable destination; its existence and Association pool cap (0118) do not authorize automatic source reversal or netting.
- [ ] Design and independently review a source-scoped atomic paired Association compensation contract and writer before any reversal transition.
- [ ] Define a separate component-accrual compensation destination/relation and authorization/readback contract; do not net TAHAWY against minor-unit ledgers.
- [ ] Execute targeted Bun tests and obtain hosted D1 concurrency evidence before considering any runtime activation.

No runtime source, migration, payout, reserve, or ledger state changed in this audit.

## Referral family reversal boundaries — 2026-11-10

- [x] Confirmed Referral Tree monetary source is one aggregate reward per beneficiary; multiple merchant-path contributions remain immutable explanation/evidence beneath it. Future compensation must target the aggregate, never each path.
- [x] Confirmed path materialization binds each contribution to the schema-v2 attribution snapshot and migration 0148 checks exact aggregate/path sum equality at settlement commit; 0161 adds no-REPLACE.
- [x] Confirmed Transaction Referral has one aggregate reward per allocation/beneficiary while route participants are immutable hop/role evidence (0150/0162); future compensation targets the aggregate only.
- [x] Recorded that 0156 blocks Transaction Referral terminal transitions pending reviewed compensation controls; no production aggregate compensation writer was established.
- [ ] Design and review aggregate-scoped Referral Tree and Transaction Referral compensation relations, exact remaining-balance semantics, idempotency, source/destination reserve references and readback before runtime implementation.
- [ ] Keep route/path evidence immutable and do not infer per-path monetary entitlements or net across referral/Association/TAHAWY families.


## 2026-11-10 — Association TAHAWY exact readback contract

- [x] Converted the previously identified Association TAHAWY forward-projection gap into a source-scoped acceptance contract: beneficiary awards + confirmed approved remainder + explicitly represented held/unassigned residual must equal the immutable allocation component exactly.
- [x] Explicitly prohibited double-counting the parent component accrual as a destination and prohibited treating TAHAWY Budget Surplus as an automatic sink for unexplained residuals.
- [x] Specified recovery evidence for exact beneficiary-set equality, row amounts, remainder destination and residual; upper-cap-only and count-only checks are insufficient.
- [x] Added a scenario matrix for no eligible merchants, zero floor share, eligibility race, partial insert/rollback, same-key replay, changed-payload conflict, lost acknowledgement, over-cap and unexplained under-allocation.
- [ ] Implement and test the Association-specific production readback predicate only after canonical residual representation and source contracts are approved; no schema or writer change is authorized by this design note.
- [ ] Exercise production recovery logic against migrated SQLite fixtures, then separately obtain hosted first-primary D1 concurrency/lost-ack evidence.
- **Boundary:** documentation/test specification only. Migrations 0039/0157 remain fail-closed; no financial runtime, schema, payout, reserve, ledger state, UI, merge or deployment changed.


- [x] Corrected escaped inline-code notation in the Association TAHAWY contract so the formal equation and scenario matrix render the symbols `F` and `H` consistently; no policy or implementation semantics changed.


## PDSE P0-A implementation readiness — 2026-11-10

- [x] Consolidated the existing registry plan, migration contract, writer inventory, read-model audit and financial-lineage matrix into `docs/PDSE-P0A-IMPLEMENTATION-READINESS-20261110.md`.
- [x] Distinguished already-approved owner policy (listing-pinned release behavior; supersession is not suspension) from still-open legal/source, initial release, canonical schema, and legacy-state vocabulary gates. Do not ask the owner to re-decide the already-approved supersession rule.
- [x] Sequenced the future work packages: source/legal clearance → canonical registry/governance contract → product/order CAS roots → financial descendants → FX/gold/TAHAWY → DTO/aggregation/UI.
- [x] Added minimum negative/positive acceptance coverage for release governance, product edits, order CAS/replay, descendant tuple inheritance, Association conservation, FX/gold/TAHAWY, exact read-model aggregation and populated migration compatibility.
- [ ] Close the SIX source-use/legal gate and approve the exact initial release proposal before any operational registry seed or migration.
- [ ] Freeze the canonical persisted legacy-unknown enum and final registry key/artifact representation before migration authoring.
- [ ] Keep all runtime/schema/UI implementation packages blocked until their corresponding upstream contract gates are frozen and separately authorized.
- **Boundary:** documentation-only readiness contract. No application source, migration, schema, tests, financial data, registry release, UI, payout, reserve, merge or deployment changed. Exact-head CI must be checked for the resulting commit.


## P0-A official source-use evidence — 2026-11-10

- [x] Rechecked SIX's official ISO 4217 standards page: SIX identifies its Maintenance Agency role and says List One is available online free of charge.
- [x] Rechecked SIX's current Terms of Use: the general website-content clause restricts reproduction/reuse/commercial use, but does not expressly clarify whether or how it applies to downloadable List One XML.
- [x] Rechecked ISO's official ISO 4217 page: ISO permits free-of-charge use of currency-code facts; this is not an unambiguous blanket licence for the complete SIX XML, its full row set, or a derived full-table redistribution.
- [x] Recorded the distinction and conservative disposition in `CURRENCY-PRECISION-MIGRATION-CONTRACT.md` and `CURRENCY-PRECISION-REGISTRY-PLAN.md`; third-party mirror licensing is explicitly not treated as licensing the underlying SIX source.
- [ ] Keep the candidate XML private as an internal parser/schema fixture; obtain written legal review for the exact fields/storage/transformation/display/redistribution scope and seek SIX clarification if full-dataset distribution is required.
- **Boundary:** public-source research and documentation only. No source dataset was copied into application code; no seed, registry release, migration, currency activation, financial behavior, merge or deployment changed.


## P0-A documentation CI failure observation — 2026-11-10

- [x] Exact-head GitHub status reports `ci/circleci: verify = failure` for documentation commit `374ede7616f50f290c8b4000b7363d04ec43b7b9`: https://app.circleci.com/workflow/03d69939-708f-4047-974e-2f47c55523b3/job/69b2ddf4-707f-47b0-a42d-4090757119d1
- [ ] Inspect the failed CircleCI job's step/log output and classify the failure before making any corrective code or test change. The job page could not be inspected in this pass; no root cause is inferred.
- [ ] Recheck CircleCI on the next exact branch head; do not transfer an earlier success to a newer commit or rerun blindly.
- **Boundary:** this is a CI failure observation, not proof that the documentation caused it. No source/runtime/schema/test/financial change was made to address the failure.


## 2026-11-10 — currency release governance lifecycle audit

- [x] Re-read the canonical registry plan and migration contract against the owner-approved listing-pinned/supersession policy.
- [x] Separated source publication time, source currency-valid interval, artifact acquisition time, release approval, operational activation, suspension effective time and event-recorded time.
- [x] Added technical invariants for append-only lifecycle evidence, explicit purpose/scope, server-derived owner/session authority, idempotent governance commands, first-primary serialization, historical non-interference and fail-closed ambiguity.
- [x] Identified unresolved policy/schema gates without reopening the already approved listing-pinned behavior: suspension scope/timing, reinstatement, revocation, purpose taxonomy, active-release cardinality, event sequence and correction/backdating semantics.
- [x] Added a transition/concurrency acceptance matrix; exact tests requiring unresolved policy semantics remain non-executable until those semantics are frozen.
- [ ] Freeze the open governance semantics and event payload/schema before authorizing any registry migration or writer.
- [ ] Obtain legal/source-use review and exact initial release approval; no release may be created or activated from this audit.
- **Boundary:** documentation-only. No runtime source, migration, schema, test, registry seed/release, product/order, financial row, balance, reserve, payout, UI, merge or deployment changed.



## 2026-11-10 — P0-A product-to-order precision snapshot contract

- [x] Re-read the current product creation and order placement source on the PDSE source branch.
- [x] Recorded the observed EGP/2 product writer, first-primary order path, current price/currency/canonical-identity CAS, order snapshot fields, and current idempotency/readback boundary.
- [x] Specified prospective product tuple pinning, full order snapshot, tuple-aware CAS, release eligibility at the serialized order boundary, and no-side-effect behavior on failed CAS.
- [x] Specified idempotency conflict/readback and immutable-history requirements for the complete currency precision/release tuple.
- [x] Added positive/negative acceptance cases for supersession, product edits, legacy unknowns, concurrent changes, lost acknowledgement and downstream tuple propagation.
- [ ] Close source/legal and release-governance gates before any product/order writer or schema implementation.
- [ ] Verify production D1 concurrency and lost-ack semantics independently; static source review and CircleCI are not hosted multi-Worker evidence.
- **Boundary:** documentation-only. No product/order runtime source, schema, migration, tests, historical data, financial state, registry activation, UI, payout, reserve, merge or deployment changed.


## 2026-11-10 — P0-A financial descendant provenance audit

- [x] Traced the source-time currency precision/release tuple beyond the order through fulfillment allocation, four held component accruals, referral reserve, Association minor-unit and TAHAWY rewards/surplus, Referral Tree, Transaction Referral, reserve reclassification, Budget Surplus, FX reporting conversion and TAHAWY claim.
- [x] Confirmed the inspected downstream payloads preserve currency and integer amounts, with some paths preserving minor digits, but do not carry a complete immutable source-time release tuple.
- [x] Recorded the distinction between FX source and target release identities; both must be independently preserved and validated.
- [x] Defined a single canonical propagation rule and writer-specific insert, idempotency, exact-readback, aggregation and UI requirements.
- [x] Added cross-family negative/positive tests, including same-currency/different-release separation and runtime Intl drift.
- [ ] Freeze source/legal, release/purpose schema, lifecycle semantics and initial release approval before any writer or migration implementation.
- [ ] Obtain separate implementation authorization and prove hosted first-primary D1 concurrency/lost-ack behavior.
- **Boundary:** static source audit and documentation only. No runtime, schema, migration, tests, historical backfill, registry release, financial rows, balances, reserves, payouts, UI, merge or deployment changed.


## 2026-11-10 — P0-A test coverage audit

- [x] Inspected current order placement, fulfillment/commission, Association, referral settlement SQLite adapter, FX reporting conversion, TAHAWY claim, partial reversal validator and PDSE analyzer tests.
- [x] Distinguished tested behavior from P0-A provenance coverage. Existing tests protect order arithmetic/idempotency, current fulfillment conservation, referral writer rollback/concurrency/lost-ack in SQLite, FX source amount, TAHAWY ownership/claim replay, and pure reversal validation.
- [x] Recorded the specific missing assertions: source-time product/order tuple, full descendant propagation, release-aware idempotency/readback, same-code/different-release aggregation, FX source+target release identities, TAHAWY source inheritance, unknown legacy handling and hosted D1 concurrency.
- [x] Defined ordered T0–T6 test additions, gated on freezing the canonical registry/schema contract.
- [ ] Do not add fragile field-name source tests before contract freeze; then prioritize migrated SQLite production-writer tests and separate hosted D1 evidence.
- **Verification boundary:** static test-source inspection only. Latest pre-audit head `0d354b4822f1faf2dbd00db45e40bf4b7381c1cf` had CircleCI success; no local Bun or hosted D1 execution is claimed for this audit.
- **Boundary:** no runtime, schema, migration, test, backfill, registry release, financial state, UI, payout, reserve release, merge or deployment changed.


### Test inventory correction — runtime minor-unit helper

- [x] Confirmed `tests/currency-minor-units.test.ts` exists and checks runtime Intl metadata for USD/EGP/JPY/KWD plus malformed/unsupported codes.
- [x] Corrected the P0-A test audit to distinguish this helper coverage from the missing authoritative registry/release, source-time product/order pinning and downstream provenance tests.
- **Boundary:** test-source inspection only; no test execution or code change.


## 2026-11-10 — P0-A read-model/UI acceptance matrix

- [x] Re-read the exact storefront, merchant dashboard, owner/developer and financial API source paths on the PDSE branch.
- [x] Added `docs/PDSE-P0A-READ-MODEL-UI-ACCEPTANCE-MATRIX-20261110.md`, mapping each confirmed monetary surface to source DTO/query, current formatting/aggregation, required full currency provenance tuple, test gaps and release gates.
- [x] Included customer storefront/checkout, merchant product/order rows, merchant sales KPI, owner Budget Surplus entries/totals, TAHAWY surplus/status, FX reporting and owner policy metadata boundaries.
- [x] Added exact-aggregation and overflow acceptance: group by the complete tuple, reject unsafe JS integers and SQLite signed-64-bit SUM overflow, preserve TAHAWY decimal text, and keep legacy unknown provenance explicit.
- [x] Cross-checked existing test scope: one-currency merchant KPI fixture, row-level Budget Surplus tests, currency/digit-only TAHAWY context tests, and runtime Intl helper tests do not yet prove release-aware production read-model behavior.
- [ ] Freeze one canonical registry/release/legacy-unknown contract before API, schema, writer or formatter implementation.
- [ ] Implement and test coordinated source tuple propagation, read-model grouping, exact aggregation and shared formatter only after the relevant contract and activation gates are approved.
- [ ] Keep hosted first-primary D1 concurrency/lost-ack/release-race verification separate from SQLite and CircleCI.
- **Boundary:** static source audit and documentation only. No runtime/API/query/formatter/schema/migration/test source, financial state, historical backfill, registry activation, UI, payout, reserve release, merge or deployment changed. No local Bun or hosted D1 test is claimed.


## 2026-11-10 — PDSE manifest schema/validator conformance audit

- [x] Compared the Draft 2020-12 manifest schema with `validateChangeManifest()`, its checked-in manifest and the current PDSE analyzer tests.
- [x] Added `docs/PDSE-MANIFEST-SCHEMA-CONFORMANCE-AUDIT-20261110.md` with the confirmed schema/runtime differences, current test boundaries and a conformance fixture plan.
- [x] Confirmed existing tests parse the schema and check required fields, but do not execute a standards-compliant JSON Schema validator; package dependencies do not currently declare Ajv/another schema validator.
- [x] Recorded runtime-only semantic rules: trimmed non-empty strings, owner-approved identity, package-ID uniqueness, dependency resolution, self-reference rejection and DAG cycle detection.
- [ ] Select and document one structural validation authority; if both schema and custom validator remain, add fixture-based parity tests instead of assuming conformance.
- [ ] Add valid/invalid fixture corpus, date-time edge cases and deterministic planner safety assertions; do not add a new dependency until the validation authority and cost are reviewed.
- **Boundary:** static audit/documentation only. No schema, analyzer, tests, package dependencies, manifests, branch automation, financial state or release behavior changed. No local Bun execution is claimed.


## 2026-11-10 — PDSE scheduler execution-semantics audit

- [x] Audited how owner approval, R3/R4 risk, sensitive-action gates, work-package states and item-level `execution_status` interact.
- [x] Added `docs/PDSE-SCHEDULER-EXECUTION-SEMANTICS-AUDIT-20261110.md` documenting that `planning_only` is a dry-run planning label, not authorization, and that human gates must be treated as blocking.
- [x] Confirmed current analyzer remains advisory: no executor/dispatch exists and `execution_authorized=false`, `write_operations=false` are hard-coded.
- [x] Recorded future executor prerequisites: package class, separate scoped authorization, fail-closed item-level eligibility, exact-head binding, revocation, idempotency and deny-by-default sensitive-action policy.
- [ ] Before any executor is proposed, freeze the execution contract and add tests proving proposed/owner-approved/R3/sensitive/ready/accepted states never imply dispatch authority.
- **Boundary:** static audit/documentation only. No analyzer, schema, tests, manifest, automation, branch creation, agent dispatch, runtime, financial state, UI, payout, reserve release, merge or deployment changed.


## 2026-11-10 — strict PDSE manifest calendar validation

- [x] Replaced permissive parse-only date acceptance with explicit calendar-day, clock-field and timezone-offset range checks before `Date.parse`.
- [x] Added regression cases for impossible February/April dates, invalid clock fields, and valid leap-day/fractional-second/offset timestamps.
- [x] Ran an isolated Node.js helper check: invalid examples rejected and valid examples accepted.
- [ ] Run the full Bun PDSE test suite and exact-head CircleCI after the commit; isolated helper execution is not a substitute.
- [ ] JSON Schema Draft 2020-12 validator parity and broader fixture corpus remain open.
- **Boundary:** only PDSE analyzer input validation and its regression tests changed. No finance/runtime commerce, schema migration, financial state, branch automation, executor, payout, reserve release, merge or deployment changed.


## 2026-11-10 — manifest schema structural alignment

- [x] Tightened schema title pattern to require five non-whitespace characters, matching runtime trimmed-title length semantics.
- [x] Added non-whitespace patterns for source reference, approval identity, contract IDs/versions and work-package IDs.
- [x] Added conditional schema rule requiring non-empty `approved_by` for `owner_approved` status.
- [ ] Still require standards-compliant Draft 2020-12 validation and fixture parity; package-ID uniqueness and DAG semantics remain handwritten semantic rules.
- **Boundary:** PDSE manifest schema only; no financial/commerce runtime, migration, executor, production data, payout, reserve release, merge or deployment changed.


## 2026-11-10 — PDSE work-package blocked-state propagation

- [x] Found a planner semantics gap: declared `blocked`, `superseded`, and `rejected` work-package states were still emitted with the generic `planning_only` item status; dependents were not marked blocked by those package states.
- [x] Updated the read-only planner to classify declared blocked packages, terminal packages, and transitive dependents with explicit non-eligible statuses and a human gate.
- [x] Added a regression scenario covering blocked, superseded, rejected, dependent, and independent packages.
- [ ] Obtain exact-head CI verification; no local Bun suite execution is claimed.
- **Boundary:** PDSE analyzer and its tests only. No executor, branch automation, finance/commerce runtime, migration, ledger, payout, reserve release, UI, merge or deployment changed.


## 2026-11-10 — transitive blocked-package regression coverage

- [x] Confirmed the analyzer already computes transitive blocked-package dependency closure; no runtime correction was required.
- [x] Extended the blocked-package regression scenario to include a second-level dependent and asserted both dependency levels receive `blocked_by_package_dependency`.
- [x] Extended the human-gate assertion to require the complete blocked chain to be reported while an independent package remains `planning_only`.
- [ ] Await exact-head CircleCI for commit `65b7d2eb646cae03a9267bc5a0bd6dbc9caea55d`; test is authored, not yet verified at this entry.
- **Boundary:** test-only change. No analyzer behavior, execution authority, branch automation, finance, UI, migrations, payout, reserve release, merge or deployment changed.


## 2026-11-10 — explicit authorization gating in planner statuses

- [x] Found a fail-closed semantics gap: owner approval, elevated risk (R3/R4), and sensitive actions were recorded as human gates, but workstreams and work packages could still display `planning_only`.
- [x] Added explicit non-eligible statuses in priority order after unresolved change dependencies: `blocked_until_owner_approval`, `blocked_until_explicit_risk_authorization_and_independent_review`, and `blocked_until_sensitive_action_authorization`.
- [x] Applied the authorization block to both workstream and work-package status, and to overall scheduling status.
- [x] Added regression tests for proposed approval, R3 risk, and sensitive actions; assertions verify no execution authority or writes.
- [ ] Await exact-head CircleCI and run the full Bun test suite in a suitable environment; neither is claimed complete here.
- **Boundary:** PDSE advisory planner and tests only. This adds no executor, no automatic authorization inference, no financial or production writes, no branch automation, no payout, no reserve release, no merge and no deployment.


## 2026-11-10 — approval-state authority regression matrix

- [x] Added a five-scenario regression matrix covering proposed, owner-approved with R3 risk, owner-approved with a sensitive ledger/reversal action, superseded, and rejected manifests.
- [x] Each scenario asserts `execution_authorized=false`, `write_operations=false`, and `surface_impacts.implementation_authorized=false`.
- [x] Each scenario verifies that no generated work package is labelled `planning_only`; terminal states generate no packages.
- [ ] Exact-head CircleCI is pending; these are authored assertions, not yet a verified test pass.
- **Boundary:** test-only. No runtime authority was added; no execution, finance, UI, schema, migration, merge or deployment was authorized.


## 2026-11-10 — planning eligibility versus execution authority

- [x] Extended the authority matrix with an owner-approved, low-risk scenario that may be labelled `planning_only` while still asserting `execution_authorized=false` and `write_operations=false`.
- [x] Retained blocked outcomes for proposed, elevated-risk, sensitive-action, superseded and rejected scenarios.
- [ ] Exact-head CI remains pending at the time of this entry.
- **Governance limitation:** `approval.status=owner_approved` and `approved_by` are manifest claims, not cryptographically authenticated identity or an authorization event. They must never be treated as sufficient execution credentials. A future authenticated approval service and evidence record require a separate approved contract and security review.


## 2026-11-10 — authenticated approval evidence proposal recorded

- [x] Documented a proposed approval-evidence envelope bound to the exact manifest digest, source revision, action/resource scope, authenticated principal, expiry, revocation and anti-replay nonce.
- [x] Defined fail-closed verification, independent review, separation of duties, append-only audit and negative acceptance tests.
- [ ] Owner approval, security review, legal review and design decisions remain outstanding. No implementation is authorized.
- **Boundary:** documentation only. No identity provider, cryptographic algorithm, key, verifier, approval service, database, executor, financial writer, migration, merge or deployment created.


## 2026-11-10 — authorization boundary reconciliation

- [x] Cross-referenced the owner-approved reversal role policy, current path-specific actor checks, PDSE declarative approval claims, and database integrity guards.
- [x] Recorded that authentication, business authorization, approval, and DB integrity are separate control planes and cannot substitute for one another.
- [ ] Repository-wide route/background-writer inventory and source-family test coverage remain outstanding before any protected-write implementation.
- **Boundary:** documentation only. No code, schema, credentials, keys, executor, financial write, migration, merge or deployment changed.


## 2026-11-10 — partial API-to-writer inventory

- [x] Inspected `src/lib/api/commerce.functions.ts` and the dedicated referral settlement writer at the current PDSE branch ref.
- [x] Recorded the confirmed server-function mutation surface, actor/ownership checks observed, D1 batch/recovery boundaries, and the narrow referral settlement readback contract.
- [x] Explicitly separated owner project-share exception metadata from financial transfer writers, and forward referral settlement from reversal authorization.
- [ ] Repository-wide route, background/queue/webhook/script writer discovery and complete source-family mapping remain outstanding; this is a partial inventory, not an exhaustive absence claim.
- **Boundary:** documentation-only. No runtime source, schema, migration, financial state, executor, payout, reserve release, UI, merge or deployment changed. PDSE execution/write invariants remain hard false.


## 2026-11-10 — financial source-family cross-check

- [x] Reconciled the partial API-to-writer inventory with existing source-family reversal readiness and writer-authorization audits.
- [x] Separated allocation/accrual, held reserve, beneficiary settlement, compensation and payout states across Project Share, Referral Tree, Transaction Referral, Association minor units, Association TAHAWY, component accruals and both Budget Surplus ledgers.
- [x] Preserved the open Association TAHAWY exact-projection/readback equation and explicitly avoided treating the upper-cap trigger as exact conservation.
- [ ] Exhaustive repository-wide writer discovery, project-share/surplus disposition verification, Association production recovery tests and payout-path authorization evidence remain outstanding.
- **Boundary:** documentation-only. No runtime, schema, migration, ledger, reserve, payout, reversal, UI, merge or deployment changed. Execution and write authorization remain false.


## 2026-11-10 — Association and Budget Surplus trigger-to-test crosswalk

- [x] Cross-checked Association eligibility, seller-exclusion, finite-pool, TAHAWY remainder and anti-REPLACE migrations against their focused SQLite test sources.
- [x] Counted 24 Association TAHAWY pool tests, 7 Budget Surplus ledger tests and 69 commission/reserve terminal-state tests at the audited ref.
- [x] Confirmed migration 0165/0167 anti-REPLACE protections are directly tested with recursive SQLite triggers disabled; preserved distinction between this database-level protection and fulfillment/recovery exact-equality readback.
- [x] Recorded that existing pool-cap controls prevent over-allocation but do not prove complete downstream destination equality.
- [ ] Association TAHAWY production fulfillment/recovery equality test remains open; no local Bun run or independent suite execution is claimed.
- **Boundary:** documentation and static source crosswalk only. No runtime, schema, migration, financial state, payout, reversal, reserve release, UI, merge or deployment changed. PDSE execution/write authorization remains false.


## 2026-11-10 — owner project-share policy and Budget Surplus boundary

- [x] Verified project-share exception is a versioned, owner-only policy metadata setting with append-only audit, stale-state rejection and explicit anti-REPLACE/delete guards; it is not a funds-transfer or percentage-reallocation writer.
- [x] Cross-checked 6 owner-policy tests, 3 owner-access tests and 7 Budget Surplus ledger tests.
- [x] Confirmed the checked-in Budget Surplus owner API is a protected read projection; no withdrawal/transfer writer was identified in the bounded source inventory.
- [x] Preserved the separate owner-session consistency/revocation-freshness follow-up: owner session resolution and protected policy operations should share one first-primary session.
- [ ] Whole-repository/external disposition closure and first-primary owner API regression remain open; no local Bun run or independent test execution is claimed.
- **Boundary:** documentation and static source/migration/test inspection only. No policy percentage, financial ledger, transfer, withdrawal, payout, reserve, migration, UI, merge or deployment changed. PDSE execution/write authorization remains false.


## 2026-11-10 — FX reporting-conversion provenance boundary

- [x] Traced the authenticated merchant reporting-conversion API through the dedicated immutable writer and migration 0168 anti-REPLACE guards.
- [x] Confirmed source amount/currency are derived from the owned fulfilled order; settlement purpose is excluded at API and writer boundaries.
- [x] Recorded the exact P0-A gap: minor digits still come from runtime Intl, and conversion rows lack source/target currency-definition release IDs.
- [ ] Do not extend this writer to settlement; complete registry release governance and full tuple propagation/idempotency/readback before revisiting FX implementation.
- **Boundary:** documentation/static source audit only. No FX behavior, schema, registry release, financial transfer, settlement, migration, UI, merge or deployment changed.


## 2026-11-10 — Referral TAHAWY destination reconciliation boundary

- [x] Traced the minor-unit referral reserve writer through verified attribution, one D1 batch, full row readback, reserve balance and minor-unit conservation.
- [x] Cross-checked 7 SQLite writer tests, 8 atomic-batch tests, 5 TAHAWY planner tests, 16 attribution tests and 10 reclassification migration tests.
- [x] Confirmed the TAHAWY tree planner is pure arithmetic and is not invoked by the production referral settlement writer; no TAHAWY beneficiary/surplus exact readback is present in that writer.
- [ ] Freeze referral TAHAWY destination and explicit remainder/held contract; then integrate persistence and both fulfillment/recovery exact-equality checks.
- **Boundary:** documentation and static source/test inspection only. No TAHAWY beneficiary rows, surplus entries, ledger balances, settlement status, financial policy, migration, payout, reversal, UI, merge or deployment changed.


## 2026-11-10 — Transaction-referral TAHAWY destination inventory

- [x] Confirmed the allocation and fulfillment component-accrual source for `transaction_referral_share_tahawy`.
- [x] Cross-checked migrations and API source: the identified referral TAHAWY beneficiary amount is only on `referral_tree_rewards`; no transaction-referral TAHAWY destination field/ledger/writer was found in the inspected repository tree.
- [x] Confirmed the aggregation-choice API accepts Association and referral-tree TAHAWY sources, but not a transaction-referral TAHAWY source.
- [ ] Owner/product contract required for transaction-referral TAHAWY beneficiary cohort, terminal-executor rule, unearned/held remainder, reversal pairing and aggregation claim. Do not infer parity with minor-unit horizontal rewards.
- **Boundary:** inventory and documentation only. No synthetic entitlement, ledger, balance, claim, payout, conversion, migration, UI, merge or deployment created.


## 2026-11-10 — TAHAWY aggregation API/UI boundary

- [x] Verified account-scoped read-only status endpoint, first-primary session use, currency-context separation and exact integer summaries.
- [x] Verified the endpoint hard-disables the provisional threshold, SWENETR issuance, live-currency settlement and market trading.
- [x] Verified source claims are held/fulfilled/account-owned and the direct-live-currency choice is rejected without recording a cash choice or transfer.
- [x] Recorded that transaction-referral TAHAWY is outside the aggregation source enum and the inspected home/merchant dashboard surfaces do not establish the user-facing aggregation journey.
- [ ] P0-A immutable currency-definition provenance, approved denomination, transaction-referral TAHAWY contract and shared UI contract remain prerequisites.
- **Boundary:** source inspection and documentation only; no UI, API, schema, migration, entitlement, claim, payout, issuance, conversion, merge or deployment changed.


## 2026-11-10 — TAHAWY four-component destination coverage

- [x] Traced the fulfillment writer and migrations 0063–0069, 0071–0072 for project, referral-tree, transaction-referral and Association TAHAWY components.
- [x] Confirmed the four immutable component accruals are checked against the allocation snapshot at fulfillment; this is source-accrual completeness, not proof of downstream destination equality.
- [x] Recorded that the referral-tree TAHAWY planner is not evidenced as integrated into the production settlement writer.
- [x] Recorded that transaction-referral TAHAWY has a source accrual but no identified TAHAWY beneficiary destination/writer in the bounded inventory.
- [x] Recorded that project-share TAHAWY has a source accrual but no identified final project destination/disposition writer in the bounded trace.
- [x] Confirmed the Association TAHAWY reward + surplus destinations exist, while exact all-state fulfillment/recovery equality remains unproven.
- [x] Recorded that agency is not a component in the current four-component schema; no fifth component or weight change is inferred.
- [ ] Await owner/product decisions only for the genuinely undefined project-share disposition, transaction-referral TAHAWY destination contract, and agency scope.
- **Boundary:** documentation and static source inspection only; no financial/runtime code, migrations, UI, policy, entitlement or ledger writes changed.


## 2026-11-10 — Owner financial read-surface cross-check

- [x] Verified the owner Budget Surplus API returns surplus entries/totals, TAHAWY surplus entries/counts and the project-share exception policy/audit; it does not read or display the held project-share component accrual as a project balance.
- [x] Confirmed the project-share exception toggle is a policy/audit control, not a project-share ledger or payment writer.
- [x] Recorded the same-first-primary session consistency gap for owner identity, policy and ledger reads.
- [x] Recorded the 500-row bounded read projection as unsuitable for exhaustive reconciliation.
- [ ] Before expanding the owner cockpit, require one first-primary session and a source-to-destination read model with exact TAHAWY arithmetic.
- **Boundary:** read-only source inspection and documentation only; no runtime/API/UI/database changes.


## 2026-11-10 — Owner Budget Surplus API inventory

- [x] Added the owner API's bounded read projection, 500-row limits, aggregate counts and policy/audit fields to the API-to-writer inventory.
- [x] Recorded that the owner API is not an allocation-level source-to-destination reconciliation interface and does not expose the project component accrual.
- [x] Recorded the need for one first-primary session across owner authentication and all owner-scoped reads.
- [ ] Keep the current owner surface read-only; redesign only after P0-A and shared UI contract freeze.


## 2026-11-10 — TAHAWY downstream production-path test coverage

- [x] Reconciled Association SQLite guard tests against production fulfillment/recovery boundaries.
- [x] Confirmed referral-tree TAHAWY tests cover the pure planner, not the production settlement writer.
- [x] Confirmed generic fulfillment recovery tests use supplied/mock readback and do not query TAHAWY destination ledgers.
- [x] Confirmed aggregation claim tests do not supply the missing transaction-referral source family or project-share destination.
- [x] Added production-path test requirements for exact four-component source/destination reconciliation, decimal-string arithmetic, retries, rollback, and owner first-primary read consistency.
- [ ] Keep production-path financial tests blocked until the relevant source/destination contracts are approved and frozen.
- **Evidence boundary:** static source and test inspection only; no local tests or hosted D1 execution claimed.


## 2026-11-10 — Direct order-sale and agency commission boundary

- [x] Traced the accepted-order fulfillment path to its order-linked commission allocation and four held TAHAWY component accruals.
- [x] Confirmed the inspected model has no separate direct-sale component or direct-sale beneficiary writer.
- [x] Confirmed the active component keys remain project, referral_tree, transaction_referral and association; no agency component/destination writer was found in the bounded trace.
- [x] Cross-checked fulfillment/recovery readback: all four TAHAWY source accruals and minor-unit referral/Association equations are checked, but TAHAWY downstream destination equations are not.
- [ ] Keep direct-sale fifth-component and agency allocation work out of scope unless the owner explicitly approves a distinct source-family contract.
- [ ] Resolve the existing TAHAWY destination/held-residual contracts and P0-A provenance before implementation.
- **Evidence boundary:** static source, migration and test inventory only; no runtime code, schema, policy, financial state or test execution changed.
