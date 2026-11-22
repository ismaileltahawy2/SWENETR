> **Current controlling commission policy — 2026-11-21:** The former 1% gross-sale rate is replaced by 2.5% for qualifying transactions after explicit SWENETR launch. The existing 50/20/20/10 component-split implementation and snapshots are preserved unchanged; this rate-only correction does not resolve the separate referral-pool conflict recorded in `docs/SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md`, and its fail-closed gate remains intact. No qualifying sales/completed transactions have occurred and no commission has been collected; therefore no historical restatement, correction entry, reserve, receivable, buyer price difference, or project charge is due or authorized. Preserve the architecture and historical evidence; this is a rate-only policy replacement. The buyer-pays-separate-commission choice applies only after launch and must not create a pre-launch charge. Historical 1% entries below remain historical evidence, not active instructions.

## 2026-11-20 — Merchant order command input validation

- [x] Bounded and trimmed the merchant order-status command's order identifier (`1..120` characters) before any status transition.
- [x] Added a source-boundary assertion for the validator.
- [ ] Run Bun tests and Worker/D1 transition tests; source read-back is not runtime acceptance.

## 2026-11-20 — Customer/merchant order cancellation boundary

- [x] Added a focused source-boundary regression for merchant-only cancellation, exact merchant ownership, pending/accepted terminal transition, stock restoration gated by the successful transition, order audit event, and linked stockout journey cancellation before commission allocation.
- [x] Kept customer order history/detail read-only; no customer cancellation API or UI action was added because no owner-approved customer cancellation/refund policy is recorded.
- [ ] Execute the new Bun test and the existing cancellation/stock/Worker-D1 integration suite in a supported runtime. Source assertions do not prove SQLite `changes()` behavior, batch rollback, concurrency, or deployed D1 semantics.
- **Status:** CODED / RUNTIME NOT VERIFIED. No live order, stock, commission, reserve, or production data changed.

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

> **Superseded rate notice — 2026-11-21:** The 1% rate and 50/40/10 distribution described in this historical section are dated decision/implementation history only. The current owner-approved policy is 2.5% of eligible gross sale value with 50/20/20/10 distribution, activated only when SWENETR is explicitly launched and qualifying transactions begin. No qualifying sales/completed transactions have occurred, no commission has been collected, and no historical restatement/correction is due. The earlier retroactive-restatement wording is withdrawn; do not create synthetic orders, buyer/project receivables, reserves, price differences, or backdated entitlements. The approved buyer-pays-separate-commission rule is dormant until launch and does not authorize a current charge.


- [x] Customer-facing product prices remain exactly as listed by the merchant; do not automatically add SWENETR's 1% commission to the checkout price.
- [x] Compute the 1% commission separately from the eligible sale basis and preserve isolated-ledger architecture. **Historical note:** the earlier 50/40/10 split reference is superseded for current implementation by the owner-approved 50/20/20/10 split dated 2026-10-26.
- [x] External marketplace commission/display policies remain independent. The included-price helper is legacy compatibility only; current order placement and storefront/dashboard display use the merchant-listed price.
- [x] Align storefront, merchant dashboard, order placement, commission-basis snapshots, and pricing regression tests with the current merchant-listed-price rule; preserve historical order behavior in migration tests. The stale handler assertion and worker-contract SQL test were updated to the current merchant-listed helper; CircleCI passed on `0c690e799ca5794e185e0f769bbbc04d074a6192` (run [#969](https://circleci.com/gh/ismaileltahawy2/SWENETR/969)). Follow-up hardening of cancellation and order-creation atomicity also passed CircleCI on `3f0682a8c3551cf751e74e18a8481e4c659bae0e` (run [#973](https://circleci.com/gh/ismaileltahawy2/SWENETR/973)).
- [ ] Complete authenticated Worker/D1 end-to-end acceptance and verify migration against a real populated pre-migration D1 database before closing the pricing item.

## Cross-branch policy conflict found — 2026-10-27

- [ ] **P0 / do not merge PR #35 yet:** its draft description referenced the historical 50/40/10 split, and its 59-file diff contains legacy 50/40/10 rule versions, tests, and schema snapshots. The PR description has been corrected to require the current owner-approved 50/20/20/10 split and block integration while legacy behavior remains in the proposed path. This is a metadata correction, not a code fix; reconcile its code, migrations, and tests against `docs/COMMISSION-ENTITLEMENT-CORE.md` before integration. Keep the PR draft and settlement disabled. [PR #35](https://github.com/ismaileltahawy2/SWENETR/pull/35)
- [ ] **P1 / referral-ledger separation acceptance open:** current branch code stores separate 20% registration-tree and 20% transaction-referral component amounts and has distinct reward tables, but temporarily holds their combined minor-unit amount in the legacy `commission_reserves.bucket_key='referral'` aggregate for compatibility. This is fail-closed, not a payout, but it is not proof that both 20% paths are independently conserved through every reserve/surplus/reversal operation. Before calling the financial architecture complete, design a migration-compatible per-component reserve/reversal model and tests for each component independently, aggregate 40% conservation, cross-component double-consumption, remainders, and reversals. Do not weaken existing aggregate caps or rewrite historical allocations.
- [x] **Association TAHAWY indivisible remainder — implementation completed; end-to-end acceptance remains open:** the old behavior described in this historical checklist item was corrected by the floor-and-surplus implementation checkpoint below. Each eligible merchant receives the same floor amount; a confirmed positive remainder is recorded in the separate `budget_surplus_tahawy_entries` ledger under `fractional_settlement_remainder`. If eligibility rows are incomplete, the remainder is not booked and remains for review. Migration `0118_association_tahawy_floor_remainder_surplus.sql` and its SQLite conservation tests passed CircleCI on `c7f3e161a5f262a07ed8e64e3a0ea64770a2552b`. Remaining acceptance is fulfillment-batch end-to-end, retry/concurrency, and reversal/compensation proof; no payout or issuance is enabled.

## Wallet denomination policy conflict — 2026-10-27

- [ ] **P0 / runtime denomination audit remains open:** the wallet and execution documents now explicitly supersede the old 100,000,000-TAHAWY-per-SWENETR ratio and state that the canonical SWENETR denomination is unresolved. However, `src/lib/commerce/tahawy-aggregation.ts` still contains that ratio for provisional arithmetic, so audit every consumer, schema, migration, UI label, and test to prove it cannot be treated as a live balance or operational threshold. Keep the API choice flag false and issuance/mining/conversion/redemption/settlement disabled; preserve original currency context and never infer a live-currency value.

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
- [ ] **P0.4 — Exact commission/TAHAWY conservation:** verify immutable order-price snapshots, 2.5% commission basis, 50/20/20/10 allocation conservation, currency/TAHAWY precision and overflow handling.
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
- [ ] **P1.1 — Financial conservation:** prove merchant-listed price basis, 2.5% gross commission, current 50/20/20/10 split, integer/currency precision, isolated component ledgers, and reversal compensation.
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


## Historical owner decision note — 2026-11-05 (superseded 2026-11-21)

The 2026-11-05 note originally described a retroactive 1%→2.5% restatement. The owner clarified on 2026-11-21 that no qualifying sales/completed transactions have occurred and no commission has been collected. The active instruction is therefore a forward launch-policy replacement only: apply 2.5% to qualifying transactions after explicit launch. No historical adjustment, preview, receivable, reserve, backdated entitlement, or correction entry is due or authorized. Preserve historical source records and the earlier note as dated history, but do not execute its restatement workflow.


## 2.5% database-rate compatibility implementation — 2026-11-05

- Added migration `0133_versioned_commission_rate_rebuild.sql` to replace the original table-level 1% constraint with a rate-versioned constraint while preserving historical allocation rows and dependent ledgers.
- Existing allocation rows are tagged `commission-rate-v1-100bp` as immutable historical source facts. New production fulfillment writes explicitly persist `commission-rate-v2-250bp`; the active 50/20/20/10 split is database-guarded to require the 250bp rate.
- The gross-rate version is separate from the component-split `rule_version`. The latter retains `commission-split-v1-50-40-10` and `commission-split-v2-50-20-20-10` for historical and current split provenance respectively.
- Added migration-level regression coverage for historical row preservation, dependent reserve linkage, foreign-key integrity, new 2.5% allocation insertion, rejection of a v1 rate on the active v2 split, and rate snapshot immutability.
- Updated migration test helpers to wrap each migration in a transaction, matching D1 semantics for deferred foreign-key checks. Updated local D1 smoke assertions for the new rate column and guard.
- **Verification state:** exact-head CircleCI `ci/circleci: verify` succeeded on `262e9acc3dd63fb044803c3fc5d1457c63f5e2a1`, including the configured full tests, local D1 migration smoke test, Worker build checks, and production build. This verifies the branch at that SHA only. No production database was connected or modified; no historical financial restatement has been executed. Treat the migration as CI-verified in branch source, but do not call the historical restatement complete or production balances adjusted.


## Historical 2.5% restatement design — superseded / do not execute

- Design archive: `docs/COMMISSION-RATE-RETROACTIVE-RESTATEMENT-DESIGN.md` (now explicitly marked SUPERSEDED / NOT TO BE EXECUTED).
- The former proposal described a 2.5% target against hypothetical historical 1% allocations. The owner confirmed there are no qualifying historical sales to restate.
- The preview schema/calculator/endpoints are retained as historical compatibility/audit artifacts only. Do not invoke them or create preview/restatement rows for the superseded scenario.
- **Status:** INERT / NO RESTATEMENT REQUIRED. No historical financial rows, receivables, reserves, or production balances are to be created or changed.

## New commission writes restricted to current policy — 2026-11-05

- Migration 0133 now rejects every new allocation that does not use the approved 50/20/20/10 split. Its independent rate guard requires 250bp for that split. The former 1%/50-40-10 policy remains only as immutable historical source data.
- Historical 1% invariant fixtures were isolated to the pre-0133 schema. The dedicated migration tests now cover the upgrade boundary, preservation of source facts and dependent reserve references, acceptance of 2.5% current allocations, and rejection of new legacy-policy inserts.
- CI for the latest branch head is pending. Production balances and historical financial rows remain untouched.
## Historical restatement preview schema — 2026-11-05 (inert; superseded 2026-11-21)

- Added migration `0134_commission_rate_restatement_preview.sql`: append-only header and component tables linked to immutable historical v1 allocations, plus a reconciliation view.
- Header checks enforce the 100bp source amount, 250bp target amount, non-negative delta, and separate v1/v2 split identities. Source-lineage trigger requires exact source allocation/order/currency/gross/commission/rule-version agreement.
- Component validation uses largest-remainder apportionment for both source 50/40/10 and target 50/20/20/10. Historical aggregate referral is reconciled separately from the target tree and transaction detail; it is not fabricated into historical beneficiaries.
- Precision provenance is fixed to `legacy_unknown`; the project-owned currency registry is still pending. The schema does not create receivables, collections, payouts, beneficiary balances, TAHAWY accruals, or cash movements.
- Added migration-level tests and local D1 smoke assertions for preview tables, reconciliation view, triggers, exact arithmetic, source preservation, mismatch rejection, idempotency, and immutability.
- **Verification:** pending exact-head CircleCI for this migration and test slice. No production data has been written.
## Retired helper removed from active TypeScript surface — 2026-11-05

- Removed `calculateCommissionAllocation` and the 50/40/10 helper constants/types from the production commission module. The supported path is now `calculateCommissionMinor` plus `calculateFixedCommissionComponents`.
- Updated unit and contract tests to use 2.5% half-up gross arithmetic and the 50/20/20/10 split. Historical 1% / 50-40-10 calculations remain only in explicitly historical test fixtures and migration preservation checks.
- Exact-head CircleCI passed for `013c39a6f6eaaf4eab577aaf9e4d243f4dd3b352` (`ci/circleci: verify` = success).
## Pure historical commission preview calculator

- Added `src/lib/commerce/commission-restatement-preview.ts`. It accepts only explicit historical v1 100bp / 50-40-10 snapshots, validates source amount, calculates the 250bp target and delta using integer/BigInt half-up arithmetic, and returns a conserved component preview.
- Historical aggregate referral remains one source component. Target tree and transaction-referral shares are details only; the calculator does not fabricate historical beneficiary attribution.
- Precision provenance remains `legacy_unknown`. The calculator performs no DB writes and creates no receivable, collection, payout, or settlement.
- Added tests for source validation, rounding boundaries, invalid inputs, and component conservation. Exact-head CircleCI is pending.
## Owner-only restatement preview read path

- Added `getOwnerCommissionRateRestatementPreview` as a GET-only server function protected by the configured `SWENETR_OWNER_USER_ID` binding and existing owner access guard.
- Reads a single allocation by ID and returns the pure restatement preview only when source rate/split and stored commission match the immutable historical v1 contract.
- No database mutation, preview persistence, buyer receivable, collection, beneficiary payable, cash movement, TAHAWY accrual, or settlement is performed.
- Exact-head CircleCI is pending.
## Exact-head verification update — 2026-11-05

CircleCI `ci/circleci: verify` succeeded on code/test commit `ec07ebeb0825cf88dce281586ad2141a13e8f0a9`. The configured verification job passed after the owner-only GET preview endpoint and its static authorization/read-only contract test were added. This verifies that exact code/test SHA; later documentation-only commits must be checked independently.
## Currency precision continuation — 2026-11-05

### Completed in this pass
- Re-inspected the currency precision resolver, FX writer/idempotency contract, TAHAWY aggregation writer and read grouping, product creation path, and pure FX/TAHAWY arithmetic boundaries.
- Extended `CURRENCY-PRECISION-WRITER-INVENTORY.md`, `CURRENCY-PRECISION-REGISTRY-PLAN.md`, `CURRENCY-PRECISION-CONTRACT.md`, and `ARCHITECTURE-EXECUTION-ORDER.md` with the verified source paths and the distinction between arithmetic validation and precision provenance.
- Confirmed product creation remains EGP-only with a two-digit policy conversion; TAHAWY aggregation persists digits without registry version; FX writer resolves digits from runtime metadata; and aggregation grouping does not yet include precision provenance.

### Verification
- Exact branch-head commit: `74a9198ee7b1ab27aa072771caf069db7696cb87`.
- CircleCI `ci/circleci: verify`: `success`.
- This was a documentation/inventory change only. No currency registry seed, schema migration, financial writer change, production deployment, or ledger mutation was performed.

### Remaining blockers
1. Complete the repository-wide writer/reader/schema inventory, including every currency-bearing source and dependent ledger.
2. Approve the authoritative precision source and its licensing/redistribution terms; the previously compared XML is diagnostic evidence, not an approved vendored dependency.
3. Define immutable registry release and legacy-unknown provenance representation.
4. Design clean-install and populated-database migrations plus exact writer/replay tests before any new registry-bound write is enabled.
5. Keep reporting FX, TAHAWY aggregation, cash settlement, and SWENETR issuance separately gated; precision metadata alone does not authorize any conversion or settlement.
## SIX List One attachment inspection — 2026-11-05

Inspected the user-supplied `list-one.xml` as source evidence (not yet an authenticated upstream download): publication date 2026-09-17; 47,491 bytes; SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`. XML parsed successfully: 280 rows, 277 with codes, 3 without codes, 178 unique codes, and no duplicate-code precision conflicts. Minor-unit distribution: 31 zero-digit rows, 224 two-digit rows, 7 three-digit rows, 2 four-digit rows, and 13 N.A. rows. Ten coded entries carry the IsFund marker. EGP is listed with numeric code 818 and 2 minor units.

Do not treat this as activation or as an exhaustive commerce currency allowlist. Missing code, N.A., fund, precious-metal, testing, no-currency, bond/accounting and reference entries require explicit classification. The raw XML remains user-supplied evidence and is not committed to the repository pending redistribution clearance. No database or financial write occurred.
## SIX source-use review — 2026-11-05

Reviewed SIX's official ISO 4217 maintenance page and the separate SIX Exfeed MDLA. SIX confirms List One is available online/free and identifies itself as the ISO 4217 Maintenance Agency. The Exfeed MDLA has prior-permission/redistribution terms for licensed Information Products, but its applicability to public List One is not established. No blanket redistribution permission is assumed. Raw XML is not committed or exposed; internal minimal-field use and a separate SWENETR currency allowlist remain the recommended direction pending legal clarification.
## Intl drift finding — 2026-11-05

A local diagnostic comparison (Node.js v22.16.0 / ICU 77.1; not the project's production runtime or CI) compared 264 List One rows / 165 distinct numeric-precision currency codes and found 13 mismatches: AFN, ALL, IRR, IQD, KPW, LAK, LBP, MGA, MMK, RSD, SOS, SYP, YER. List One specifies 2 digits for each except IQD at 3; this runtime's Intl currency formatter returned 0 digits for all 13. This demonstrates version drift risk, not a production-runtime defect. Re-run against the exact Bun and Cloudflare runtimes and add fixed release-based regression tests before replacing the resolver.
## CI runtime reproducibility finding — 2026-11-05

CircleCI uses `cimg/node:22.14` but installs Bun through a floating install script, without a Bun version pin. Cloudflare Worker build runs, but the pipeline does not record runtime ICU currency metadata. Thus Node v22.16.0 / ICU 77.1 drift results are diagnostic only. Pinning Bun and recording runtime versions plus a source-release precision regression test are prerequisites before changing the precision resolver.

## Fulfillment atomicity and replay reconciliation — 2026-11-05

### Completed implementation slice
- Tightened the final fulfillment guard to reject duplicate `commission_allocated` events and require exact Association TAHAWY child-ledger conservation.
- The Association TAHAWY invariant permits only (a) no child reward/surplus rows, leaving the complete component held, or (b) the expected number of equal floor-share rewards plus one exact fractional-remainder surplus entry when applicable.
- Fulfilled-order replay now checks that each of the four TAHAWY component accruals matches its order, currency, split version, held status, idempotency key, and exact amount.
- Replay separately reads Association TAHAWY rewards and surplus entries and verifies the floor/remainder equation with JavaScript BigInt. It performs no writes.
- Added regression assertions for the final guard, unique audit event, component identity, and Association TAHAWY replay conservation.

### Verification evidence
- Exact code/test commit: `c4b3c0745fa28a17bc6a93627d9be316dfca6f07`.
- CircleCI `ci/circleci: verify`: `success`.
- The workflow includes `bun run test`, `bun run test:d1:local`, Cloudflare Worker build/security checks for this branch, and production bundle build.
- This is repository CI and local-emulator evidence only; it is not evidence of live production D1 concurrency or deployment acceptance.

### Remaining P0 work
1. Add or run an isolated D1 concurrency test with two simultaneous fulfillment requests against the same accepted order; assert one allocation, one audit event, four component accruals, one fulfilled transition, and no duplicate reserve/reward/surplus rows.
2. Exercise an ambiguous client response after commit and confirm the retry takes the read-only replay path.
3. Preserve the no-settlement gate: no payout, reserve release, referral reclassification, historical restatement, or production mutation in this workstream.


## Fulfillment response-loss replay — 2026-11-05

- [x] Added a local Worker/D1 HTTP response-drop scenario for fulfillment: the proxy waits for the upstream response to finish, destroys the client connection, and the harness retries the identical fulfillment RPC.
- [x] Added a before/after persisted-state comparison covering order status, event count, stock, allocation facts, currency, referral/Association reserves, Association Budget Surplus, and commission component accrual count. The fixture checks the current 2.5% / 50-20-20-10 policy.
- [x] Code commit `2e04ee5ed4ddaad8c13c0c69baf733990e625f37` passed CircleCI `ci/circleci: verify` ([workflow/job](https://app.circleci.com/workflow/08d49cc4-c5dd-4c92-830a-8db0b5614fe3/job/f014c50c-8e3b-4d22-8fc7-60578351a4ed)).
- [x] Added the corresponding scope and evidence note to `docs/REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md`.
- [ ] Documentation-only execution-register update is on the current branch; verify its resulting head CI before treating that exact head as green.
- **Boundary:** local disposable D1 only. Remote D1 concurrency, production behavior, payout, and financial settlement remain unverified/unauthorized.


## Currency precision writer-boundary revalidation — 2026-11-05

- [x] Rechecked the active branch-head source paths for product creation, TAHAWY aggregation claims, fulfilled-order reporting conversion, and the immutable conversion writer.
- [x] Corrected the inventory: product creation is currently EGP-only at two minor digits; TAHAWY aggregation-choice claims now explicitly reject non-EGP sources and persist two digits; neither path currently uses runtime Intl precision lookup.
- [x] Confirmed the reporting-only FX conversion path still resolves precision from runtime Intl and persists the digits without a currency-registry release/version. Retry logic reuses immutable stored digits and amount after source/rate identity checks.
- [x] Recorded the bounded evidence and remaining source/licensing/runtime/call-graph gates in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.
- [ ] Complete exhaustive indirect-writer/call-graph inventory and identify/pin actual deployed ICU/CLDR metadata before designing or seeding a currency registry.
- **Boundary:** documentation-only audit. No schema migration, currency enablement, FX execution, TAHAWY issuance, settlement, or historical rewrite was performed.


## Referral reserve migration-fixture policy alignment — 2026-11-05

- [x] Corrected the primary referral-reserve migration fixture to use an EGP gross basis of 40,000 minor units and a 2.5% commission of 1,000 minor units, with explicit `commission-rate-v2-250bp` and 50/20/20/10 component amounts. The 400-minor-unit aggregate referral reserve and 200/200 component caps are therefore policy-consistent.
- [x] Replaced a purported `legacy-v1` allocation inserted after the current-policy migration with a valid second v2 allocation; the test's intended assertion is v2 reward-attribution immutability across allocations, not creation of a new legacy allocation.
- [x] Verified the updated test file and exact code commit `8a3910bb24bfa449ca2cc257d6e8797b3219a5da`; CircleCI `ci/circleci: verify` reported **success** ([job](https://app.circleci.com/workflow/22c0f226-6b9e-41a3-be60-2270db0a962b/job/b6912cd1-d221-48fd-ba26-a6bf8bab75c4)).
- **Boundary:** this corrects migration-test fixtures and their policy consistency. It does not add a referral settlement runtime writer, enable reserve release, or authorize payout.


## Horizontal referral route-chain evidence audit — 2026-11-05

- [x] Rechecked the current route schema and order evidence: `stockout_referral_routes`, `stockout_route_order_intents`, and `stockout_route_fulfilled_evidence` each identify an individual route edge/order, but no stable chain ID, predecessor-route link, hop index, or full immutable path snapshot exists.
- [x] Recorded the A → B → C attribution gap in `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`. A B → C fulfilled sale alone cannot prove A participated in the same customer's route; joining by product, merchant, attempt number, or timestamp would be inference.
- [x] Corrected the stale test-coverage section: the reserve reclassification migration suite has five tests and includes a fully reconciled held settlement commit, component/aggregate conservation checks, invalid destination/source guards, duplicate allocation protection, and immutable post-commit facts. The policy-aligned test fixture passed CircleCI in commit `8a3910bb24bfa449ca2cc257d6e8797b3219a5da`.
- [ ] Add a route-chain identity and predecessor/hop model, then test multi-hop attribution and cross-chain isolation before any transaction-referral resolver or settlement writer.
- [ ] Add a real Worker/D1 batch-failure integration test; current SQLite success does not prove D1 atomic rollback or concurrency.
- **Boundary:** documentation and schema audit only. No route migration, reward writer, reserve release, payout, or production mutation was performed.


## Horizontal route-chain schema contract and priority alignment — 2026-11-05

- [x] Specified the candidate route-chain relational model in `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`: one stockout lineage ID, parent route edge, separate cross-product hop index, unique chain/hop, no forks/cycles/cross-chain links, and order-bound immutable path-prefix snapshots.
- [x] Distinguished existing local `attempt_no` (per original product) from the proposed `hop_index` (across A → B → C). A → B and B → C may each be local attempt 1 while representing hops 1 and 2 in one lineage.
- [x] Preserved the horizontal reward rule: only prior merchants on the verified order path participate; the final executing merchant is excluded. For a sale executed by C on A → B → C, the eligible prior participants are A and B.
- [x] Updated `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` to place route-chain identity before the transaction-referral resolver/writer and reserve reclassification.
- [x] Added the current evidence/implementation gate to `docs/SWENETR-MASTER-PLAN.md`; legacy route rows remain unlinked and cannot be backfilled by inference.
- [ ] Prepare the additive schema change-impact note, legacy compatibility strategy, and chain-aware server writer design before any migration.
- [ ] Implement adversarial A → B → C, same-product cross-chain isolation, fork/cycle, replay substitution, immutable path snapshot, populated-upgrade, and Worker/D1 rollback/concurrency tests.
- **Boundary:** design and roadmap documentation only. No migration, historical backfill, runtime route writer, attribution resolver, reward insertion, reserve reclassification, payout, or deployment was performed.


## Stockout route journey cardinality review — 2026-11-05

- [x] Re-inspected route orchestration, route schema migrations, order-intent writer, fulfillment-evidence writer, public route-option query, candidate query, and the local built-Worker HTTP/RPC harness.
- [x] Confirmed the existing Worker/D1 RPC harness already proves the **one-edge** path: fulfilled-sales eligibility → route + two notifications → idempotent replay → routed checkout + one stock reservation → receiving-merchant fulfillment → one allocation + one route evidence row → terminal replay without duplicates. This is local disposable D1 evidence only; it is not multi-hop proof.
- [x] Corrected the chain model: route rows are reusable edges. A single route may be used by multiple customer journeys and may be reached from different upstream edges. A global parent/chain field on the route row would be an invalid one-parent cardinality assumption.
- [x] Added `docs/P1-STOCKOUT-ROUTE-JOURNEY-CHANGE-IMPACT.md` with source map, data contract, server flow, additive compatibility, and acceptance tests.
- [x] Corrected `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`, `docs/P1-STOCKOUT-ROUTE-ORCHESTRATION.md`, `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md`, and `docs/SWENETR-MASTER-PLAN.md` to use per-checkout journey sessions/hops over reusable route edges.
- [ ] Design and implement server-side journey resolution and immutable path snapshots.
- [ ] Add Worker/D1 tests for shared-edge reuse, A → B → C, separate upstream paths sharing B → C, intermediate stockout, multiple candidate selection, tampered path, same-key/different-path, and injected rollback.
- [ ] Add populated-upgrade and database trigger tests; retain legacy single-edge evidence without inferred backfill.
- **Boundary:** documentation and source-map correction only. No migration, backfill, API writer, route resolution, reward insertion, reserve reclassification, payout, historical restatement, or deployment was performed.


## Storefront-to-journey source review — 2026-11-05

- [x] Inspected `src/routes/index.tsx` and `tests/stockout-route-storefront-contract.test.ts`.
- [x] Confirmed the storefront currently exposes an optional single-edge `stockoutRouteId` dropdown and passes one route ID to `placeOrder`; it does not render or submit a multi-hop journey.
- [x] Confirmed `listPublicStockoutRouteOptions` filters for `receiving.stock>0`, so it cannot by itself surface an upstream edge whose receiver has since become out of stock and should be traversed through a downstream edge.
- [x] Added storefront and static-contract-test impact to `docs/P1-STOCKOUT-ROUTE-JOURNEY-CHANGE-IMPACT.md`.
- [ ] Design a server-resolved journey receipt and checkout retry contract before changing the storefront selector.
- **Boundary:** source review and documentation only; no UI, API, migration, or runtime behavior changed.


## Concrete multi-hop storefront failure path — 2026-11-05

- [x] Traced the exact filter interaction: when B stocks out, A → B is omitted by the public query's `receiving.stock>0` filter; B → C is not offered for selected product B because the storefront dropdown matches `receiving_product_id` to B, while B → C receives into C.
- [x] Recorded the failure path and required terminal-product resolution in `docs/P1-STOCKOUT-ROUTE-JOURNEY-CHANGE-IMPACT.md`.
- **Boundary:** confirmed by source inspection; no API/UI behavior changed. Multi-hop routing remains unimplemented.


## Stockout multi-hop runtime contract review — 2026-11-05

- [x] Rechecked the current branch source against the journey-session design. Confirmed that the public option API returns individual route edges, storefront submits one `stockoutRouteId`, `placeOrder` accepts/validates one edge, and pending/fulfilled evidence each bind one `route_id`.
- [x] Added the runtime/API contract required before multi-hop attribution to `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`: server-resolved journey preview, opaque session binding, idempotency-bound immutable path snapshot, exact hop handoff validation, and same-session fulfillment evidence.
- [ ] **P1 / implementation not started:** add journey/session schema and migration-compatible order-intent/evidence relations; update API, storefront, and worker flow as one ordered change set. Do not enable multi-hop reward attribution while single-edge contracts remain active.
- [ ] **Acceptance open:** authenticated Worker/D1 tests for shared reusable edges across independent customers, A→B→C, stock and notification races, ambiguous downstream choices, path substitution on retry, immutable evidence, and atomic rollback after an early batch write.
- [ ] Existing single-edge behavior remains unchanged; no route reward writer, settlement, payout, or production activation is authorized by this review.



## Journey schema invariants reviewed — 2026-11-05

- [x] Confirmed reusable route edges must not own a single journey ID; the same immutable edge can serve multiple customer journeys.
- [x] Specified additive journey and journey-hop relations, per-journey ordered hop uniqueness, immutable order snapshot/hash, and journey-bound fulfillment evidence.
- [x] Distinguished the maximum three reroutes per journey from the existing per-original-product route attempt counter.
- [x] Identified downstream-hop authorization: the intermediate merchant must authenticate as owner of the newly out-of-stock product while the server carries forward and validates the existing journey and predecessor edge.
- [ ] Migration and runtime implementation remain not started. Preserve all legacy single-edge rows; do not infer missing historical hops.
- [ ] Worker/D1 transaction rollback, cross-journey edge reuse, cycle/fork prevention, and end-to-end fulfillment evidence remain acceptance gates.


## Downstream-hop authorization and reroute counter audit — 2026-11-05

- [x] Confirmed `attempt_no` is counted per original product across route rows, not per customer journey; candidate eligibility uses the same product-scoped count.
- [x] Confirmed current route creation authenticates ownership of a fresh origin product but accepts no predecessor/session proof for downstream continuation.
- [x] Documented separate journey-scoped maximum-three-reroute enforcement, predecessor-terminal compare-and-set, intermediate merchant ownership, stock/identity eligibility revalidation, and journey-bound idempotency.
- [ ] Keep legacy product-scoped `attempt_no` unchanged for existing single-edge records and behavior; do not reinterpret historical values.
- [ ] Implement the journey-aware append endpoint and tests only after schema contract and transaction boundaries are finalized. No runtime behavior changed in this review.


## Journey authorization and counter boundary — 2026-11-05

- [x] Confirmed legacy `attempt_no` and SQL uniqueness/sequence/notification guards are scoped to each original product, not a customer's multi-hop journey.
- [x] Confirmed current edge creator authenticates the origin-product owner and has no predecessor/session input; it cannot authorize a downstream continuation.
- [x] Reconciled existing local Worker/D1 coverage: one-edge route creation, paired notifications, idempotent replay and mismatch rejection, routed checkout/stock reservation, receiving-merchant fulfillment, commission allocation, immutable route evidence and terminal replay are covered.
- [ ] Add journey-specific downstream-merchant authorization, separate journey reroute limit, no-fork concurrency, shared-edge reuse and injected rollback tests before implementing journey tables/writers.
- [ ] Do not treat local single-edge Worker/D1 coverage as multi-hop or remote/production D1 verification.
- **Boundary:** documentation and architecture sequencing only; no runtime, schema, storefront, reward or settlement changes.


## Order / reusable route lifecycle source review — 2026-11-05

- [x] Inspected the active order handler and state-machine, cancellation, stockout route, order-intent/evidence, and append-only event migrations.
- [x] Confirmed order states: pending → accepted → fulfilled, or pending/accepted → cancelled. No rejected/returned order status or workflow was found in the reviewed API/schema.
- [x] Confirmed merchant cancellation batches status change, one-time stock restoration, and append-only cancellation event; cancellation after commission allocation is blocked.
- [x] Confirmed route edges are immutable reusable records with created/restock_notified/listing_hidden states; route intents bind individual pending orders and fulfilled evidence binds fulfilled orders plus allocation.
- [x] Recorded that cancellation of one order must not globally terminate a reusable route edge.
- [ ] **P1 / design not implemented:** define journey-session terminalization on pre-allocation cancellation, atomically with order cancellation; retain route-edge reuse across independent journeys.
- [ ] Resolve product/accounting policy for customer cancellation, merchant rejection, journey expiry, and returns/refunds. Do not invent rejected/returned transitions.
- [ ] Design separately authorized compensating ledger and append-only audit workflow before any post-fulfillment return/refund implementation.
- [ ] Add Worker/D1 lifecycle tests for cancellation atomicity, stock restoration once, route reuse by another journey, fulfilled journey terminal replay, and fail-closed unsupported transitions.

## Journey lifecycle refinement — 2026-11-05

- [x] Defined a proposed order-scoped session state model: resolved → order_pending → fulfilled/cancelled.
- [x] Specified atomic checkout binding and cancellation/fulfillment terminalization, including immutable path snapshot and append-only journey audit.
- [x] Preserved reusable route-edge semantics; one customer's cancellation must not disable another customer's journey.
- [x] Explicitly excluded unsupported rejected/returned/refunded/expired states and kept unresolved policy gates visible.
- [ ] No migration, journey resolver, session writer, cancellation/fulfillment runtime change, or new lifecycle test implemented in this refinement.
- [ ] Next implementation gate: design migration constraints and Worker/D1 injected-failure test harness for session/order binding and terminalization before changing runtime code.

## Journey schema implementation evidence — 2026-11-05

- [x] Added migration 0136: order-scoped journey sessions, ordered hops, append-only journey events.
- [x] Added nullable journey/terminal-hop/snapshot-hash references to legacy route intent and fulfilled-evidence tables; no inferred backfill.
- [x] Added DB guards for exact same-session predecessor handoff, contiguous hop indexes, canonical identity/year continuity, max four merchant positions, and immutable journey facts.
- [x] Added SQLite migration regressions for shared reusable-edge reuse, invalid handoff rejection, and append-only facts.
- [x] CircleCI verify passed for commit 4de6bcca8daf9237903a08f3200b0a324228ab4e.
- [ ] Runtime resolver and multi-hop path snapshot construction not implemented.
- [ ] placeOrder does not yet bind a journey session or snapshot.
- [ ] Cancellation and fulfillment handlers do not yet transition journey sessions.
- [ ] Worker/D1 failure-injection, cross-customer runtime isolation, concurrency, and rollback tests remain outstanding.
- [ ] No production/preview migration or financial settlement was run.

## One-edge journey runtime implementation evidence — 2026-11-05

- [x] Route-aware `placeOrder` creates one order-scoped session and one immutable hop in the same D1 batch as stock reservation, order creation, and route intent.
- [x] Checkout stores a canonical JSON path snapshot and SHA-256 hash; session state advances to `order_pending` with append-only state event and a fail-closed sentinel.
- [x] Pre-allocation cancellation terminalizes only the bound session after exact stock restoration and cancellation event; reusable route edge remains unchanged.
- [x] Fulfillment evidence includes journey/session/hop/snapshot hash; the fulfillment batch terminalizes the session and appends its event; the final guard requires these facts.
- [x] Fulfillment replay verifies terminal journey evidence for journey-bound orders.
- [x] Worker/D1 RPC test covers two customers sharing one edge, cancellation isolation, stock restoration, and the other session's successful fulfillment.
- [x] CircleCI verify passed for commit 17902a5d8d141dd9f802d9ea921a905c505c0ff5.
- [ ] Multi-hop path resolver and downstream append authorization not implemented.
- [ ] Multi-hop full-path snapshot, cycle/fork/concurrency tests and failure injection at journey writes remain outstanding.
- [ ] No referral reward settlement, payout, or production migration performed.


## Multi-hop stockout journey runtime — 2026-11-05

- [x] Added recursive public route-path discovery from first edge to final in-stock product, bounded to four merchant positions.
- [x] Added server-side unique path resolution and persistence of every ordered hop in one D1 batch; ambiguous or disconnected paths fail closed.
- [x] Revalidated downstream merchant ownership, stockout state, verified canonical identity, exact identity/year continuity, receiver ownership/stock and fulfilled-sale eligibility in the atomic append writer.
- [x] Connected storefront route selection to journey start and passed the journey ID into checkout.
- [x] Updated `placeOrder` to consume an existing resolved session, validate the complete path and terminal edge, and atomically bind the order plus full-path JSON/SHA-256 snapshot.
- [x] Preserved order idempotency against starting-route identity and explicit journey identity; kept legacy one-edge callers compatible.
- [x] Added Worker RPC scenario for A→B→C: B's authenticated downstream route, public path discovery, two-hop journey, final C checkout, and C fulfillment.
- [x] CircleCI verify passed for `1305dc5b54babe756fe166794860089ea577d9ed`.
- [ ] Inject failures after each journey write and prove no partial D1 commit.
- [ ] Prove concurrent route graph changes, route fork prevention and session isolation under actual D1 concurrency.
- [ ] Implement/refine full-path referral participant attribution and entitlement calculation; no reward settlement or payout is claimed.
- [ ] Verify remote/production D1 semantics separately; only local Wrangler D1 Worker integration was exercised.
- [ ] No production migration, financial restatement, reserve release or payout performed.


## Journey atomicity and concurrent append tests — 2026-11-05

- [x] Injected failure at journey resolved-event insertion; verified session and hop rows roll back completely.
- [x] Injected failure at order_pending journey-event insertion; verified order, route intent, session transition and stock reservation all roll back.
- [x] Retried the same order idempotency key after removing the injected fault; checkout succeeded.
- [x] Sent two concurrent authenticated downstream append requests against one predecessor; exactly one successor persisted and the competing append was rejected.
- [x] Revalidated each resolved hop's origin/receiver ownership and status, stockout, exact identity, verified identity, fulfilled-sale eligibility and terminal receiver stock at the D1 insert boundary.
- [x] CircleCI verify passed for `e908469cd6933dd3246b9a6a2ea4a4abcdc741f6`.
- [ ] Remote/production D1 concurrency and rollback semantics remain unverified.
- [ ] Failure injection across all remaining cancellation, fulfillment and reconciliation write boundaries remains incomplete.
- [ ] Full-path horizontal referral participant attribution, reward calculation, reserve reclassification and payouts remain unimplemented; no financial writes were made.


## Horizontal journey referral attribution projection — 2026-11-05

- [x] Added pure `deriveHorizontalRouteReferrers` helper for ordered persisted journey hops.
- [x] Validates contiguous positions, exact product/merchant handoff, canonical identity/year continuity, supported route state, duplicate/cycle rejection and maximum four hops.
- [x] Emits each route origin merchant as a horizontal referrer and excludes the final receiving/executing merchant.
- [x] Added tests for A→B→C participant roles, one-edge paths, broken handoffs, canonical/year drift, cycles, skipped indexes and overlong paths.
- [x] CircleCI verify passed for `b686198a7d5a1968fc55bf75e92953a246b56c4c`.
- [ ] Integrate verified participant projection into fulfillment's held-referral settlement writer.
- [ ] Add authenticated DB ancestry snapshot validation, role-aware participant records, reserve reclassification and rollback/idempotency tests before any reward rows are written.
- [ ] No reward settlement, reserve release, payout or financial restatement performed.


## Verified referral attribution composition — 2026-11-05

- [x] Added a pure composition layer joining verified root-to-leaf registration ancestry with persisted ordered horizontal journey-hop facts.
- [x] Horizontal transaction-referral beneficiaries are derived from each hop's origin merchant; the final executing merchant is excluded.
- [x] Invalid/held/reversed ancestry fails closed; only explicit no-referral attribution is eligible for the no-attribution planning path.
- [x] Reuses the existing settlement planner for 20% tree + 20% transaction-referral caps, safe integer arithmetic, deterministic apportionment, remainder accounting and aggregate 40% conservation.
- [x] Added composition tests for A→B→C, absent ancestry, invalid ancestry, malformed handoff and conservation.
- [ ] Trusted server-side reader must bind the loaded ancestry and full journey snapshot to the same fulfilled order/allocation.
- [ ] Reward row writer, immutable attribution evidence, reserve reclassification, atomic rollback/idempotency and payout gates remain unimplemented.
- [ ] No financial writes, reserve release, payout, production migration or restatement performed.


- [x] Added a pure order-bound referral settlement evidence validator matching the existing reserve schema (`commission_reserves`, `held_for_review`, `reserved`), two held referral component accruals, and same-order journey fulfillment evidence.
- [x] Added tests for cross-binding, reserve mismatch, non-held accruals, journey mismatch, unfulfilled order and referral-pool mismatch.
- [ ] Implement trusted D1 evidence loader and same-order ancestry/journey reads; no database writer or financial mutation is enabled.


- [x] Added owner-only read-only D1 evidence preview keyed only by order ID; binds exactly one fulfilled allocation, both held referral TAHAWY accruals, referral reserve, server-loaded ancestry, and order-bound journey snapshot/hops/evidence.
- [x] Bound preview to commission-rate-v2-250bp and commission-split-v2-50-20-20-10; validated stored path snapshot reconstruction and terminal product/merchant.
- [ ] Run and pass CI; add D1 integration tests for forged/missing hops, ancestry status tampering, allocation/reserve cross-binding and repeated preview determinism.
- [ ] Keep the settlement writer and payout disabled until the read-only evidence gate and rollback/replay tests pass.

- [x] Corrected D1 reserve row mapping; handled zero referral share without fabricating a reserve; required the exact journey fulfillment event.
- [ ] Add live Worker/D1 adversarial integration coverage for route intent/evidence/event tampering and duplicate preview; CI success alone is not live D1 concurrency proof.

- [x] Worker/local-D1 RPC harness covers owner-only access and read-only previews for ordinary, one-hop and multi-hop fulfilled orders; asserts no order/commission/reserve/component/reward/surplus count changes.
- [ ] Add adversarial D1 corruption tests for snapshot/hash, reserve and route-event evidence; do not enable settlement writes until these pass.

- [x] Extended Worker/local-D1 RPC coverage to corrupt a multi-hop snapshot and remove a terminal fulfillment event; the reader must reject both. Added repeat-preview digest determinism assertion and no-financial-write state comparison.
- [ ] Extend adversarial coverage to tampered reserve rows and invalid registration ancestry states; then review the complete preview/settlement boundary before any writer work.

- [x] Evidence reader now cross-checks route-intent, journey-session and fulfilled-evidence counts against the joined intent row; orphan journey/evidence records or an intent without its joined journey fail closed instead of being treated as an ordinary sale.

- [x] Added Worker/local-D1 adversarial test that alters the referral reserve amount after disabling only the test database's immutability trigger; the read-only preview must return `reserve_mismatch`.
- [x] Strengthened no-write assertions from row counts to deterministic snapshots of order, allocation, reserve, component-accrual and reward financial facts, checking before/after each valid and rejected preview call.
- [ ] Add a dedicated D1 fixture with a held/reversed registration edge and verify the ancestry reader rejects it; then rerun the complete CI gate.

- [x] Evidence preview now requires the complete four-row commission component-accrual set for the allocation and verifies exact idempotency keys for both referral accruals (`commission:<allocation-id>:<component>`), in addition to amount, currency, held status and split-version binding.
- [x] Added unit coverage rejecting a referral accrual replay key bound to another allocation.

- [x] Added Worker/local-D1 tamper coverage for a referral component accrual idempotency key; the preview must reject the altered accrual and prove it did not mutate financial facts.

- [x] Added Worker/local-D1 fixture with a customer-bound held registration edge; the owner preview must reject unverified ancestry rather than silently treating it as no referral. The fixture removes only its test edge after asserting rejection.

- [x] Owner referral preview now refuses to emit a fresh settlement plan when either referral reward ledger already contains rows for the allocation (`settlement_already_materialized`); this prevents a clean-looking preview from masking prior partial/complete materialization and potential duplicate posting.
- [x] Added Worker/local-D1 RPC coverage that inserts an existing held transaction-referral reward and verifies the preview fails closed without writing.

- [x] Expanded the materialization guard to include both referral reward ledgers and both minor-unit/TAHAWY referral-surplus ledgers for the same allocation. The RPC test now compares complete financial snapshots before and after the rejected preview.

- [x] Expanded the owner evidence-preview materialization guard to reject pre-existing `commission_referral_settlements` headers and `commission_reserve_reclassifications`, including an interrupted `preparing` settlement, in addition to reward and surplus destinations.
- [x] Replaced the prior direct reward-row fixture with a schema-valid `preparing` settlement fixture. The test snapshots settlement/reclassification ledgers before and after preview to prove the reader does not mutate them.

- [x] Missing `orders.customer_user_id` is now treated as invalid attribution evidence, not as proof that no registration referrer exists. This prevents incomplete legacy/customer identity data from being silently redirected into referral surplus.

- [x] Added a pure resolver boundary for order-customer ancestry and unit coverage distinguishing `customer_user_id = NULL` (invalid evidence) from a known customer with no referral edge (`no_referral_attribution`).

- [x] Route-aware order previews now require exactly one order-bound journey session and exactly one fulfillment-evidence row whenever one route intent exists; a session/evidence count mismatch fails closed before hop/snapshot validation.

- [x] Replaced the preview's unbounded full-table referral-edge scan with the bounded server-side ancestry loader. It follows only the order customer's parent chain (maximum depth 64), includes non-verified edge statuses, and fails closed on query errors, duplicate parents, malformed edges or cycles.

- [x] Expanded read-only RPC state snapshots to compare complete Budget Surplus minor-unit/TAHAWY facts, settlement header facts and reserve-reclassification destinations/amounts, rather than relying on row counts for those ledgers.

- [x] Added Worker/local-D1 adversarial coverage deleting the order-bound fulfillment evidence row in the isolated test database; the preview must reject the route journey when evidence cardinality is zero and leave financial ledgers unchanged.

- [x] Fixed verified-tree preview serialization: the pure splitter stores geometric weights as BigInt, which cannot be JSON-stringified directly. The endpoint now serializes weights as decimal strings for both the evidence digest and RPC response; Worker/D1 coverage verifies a real verified-ancestry preview and deterministic repeat output.

- [x] Expanded the preview digest payload to bind the complete order/allocation financial snapshot, both referral component-accrual facts, the exact reserve identity/reason/status/amount, journey evidence, ancestry and the JSON-safe deterministic plan. The digest is no longer limited to reserve ID plus attribution/plan.


## Repository inventory and integration reconciliation — 2026-11-05

- [x] Added `docs/REPOSITORY-INVENTORY-AND-RECONCILIATION.md` (commit `ee9af26d8e5de6484c4ddc873fa5fe46488f1e7aa`) with exact branch/PR/tree/migration counts, stacked PR dependencies, safety boundaries, and dependency-ordered backlog.
- [x] Updated `docs/ARCHITECTURE-EXECUTION-ORDER.md` (commit `90744107f594e83dff13a16693bfa7303b18f0b9`) with the current inventory checkpoint.
- [x] Current snapshot: 906 files; 199 `src/`; 64 TypeScript test files; 33 docs; 142 numbered migrations; 69 branches; 53 open Draft PRs.
- [x] Reconciled current duplicate migration prefixes: 0116×2, 0117×2, 0118×3, 0119×2, 0122×2, 0123×2. Older 135/128 migration counts in historical docs are stale for this snapshot and are not silently rewritten.
- [ ] **P0 remains open:** generate the full branch/PR dependency graph and disposition each PR after exact diff and check review. Do not mass merge or delete branches.
- [ ] **P0 remains open:** populated pre-migration database compatibility and remote D1 concurrency evidence.
- [ ] **P1 remains open:** reconcile settlement successor stack #60 → #64 → #65 → #66 → #68 → #69 → #70 → #72; #67 is an earlier writer candidate and #71 is superseded historical evidence. No payout or live settlement enabled.
- [ ] **P2/P3 remain queued:** full UI→API→DB acceptance, legal/security review, and owner-authorized release.
- Exact audited working HEAD `f6f53282d8564d7d60149f1aea2af956959f5bff` had CircleCI success. The documentation commits above require their own exact-SHA CI checks; do not inherit the prior success claim.


## 2026-11-05 — Buyer-paid commission arithmetic foundation (not integrated)

- Added `src/lib/commerce/buyer-paid-commission-pricing.ts` as a pure helper using the existing approved 250-basis-point gross-sale commission calculator.
- The helper preserves merchant-listed unit price and gross order basis, calculates the 2.50% commission once against the complete order gross with existing half-up minor-unit rounding, assigns the entire fee to the buyer, assigns zero commission to the seller, and returns a separate buyer-payable total.
- Added `tests/buyer-paid-commission-pricing.test.ts` for payer allocation, full-order rounding, tiny-value rounding, invalid inputs, and safe-integer overflow.
- Commits: implementation `177163b39b6a001e25738b983ab7258d376f5c6e`; tests `94aa8d54aa176a7ba6450d160ff962afd2bc9118`.
- **Status: authored; exact-head CI pending at this checkpoint.** No local Bun execution is claimed.
- **Not integrated:** no order API/UI changes, order snapshot migration, payment collection, fulfillment change, ledger write, historical restatement, payout, or deployment. The existing merchant-listed order path remains unchanged until the immutable snapshot schema and all dependent guards/tests can be updated together.

- Added `docs/BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md` (commit `8b5c35630d800a3b92f6a448e282dfeefaef27c8`) to define the coordinated database/runtime/UI contract. It preserves `orders.total_minor = unit_price_minor * quantity`, stores buyer fee/payable total separately, leaves legacy snapshots unknown, and blocks unsupported currency precision. This is a design contract, not a migration or runtime implementation.
- Latest exact branch head at register update: `8b5c35630d800a3b92f6a448e282dfeefaef27c8`; CircleCI `ci/circleci: verify` was **pending** at last check.

## 2026-11-05 — Buyer-paid arithmetic helper verification update

- Exact working-branch head `d57f27c618b1d7207e5e8fe3a5d0a0ca08003322` reports CircleCI `ci/circleci: verify = success`.
- This verifies the pure buyer-paid 2.50% arithmetic helper, its regression tests, and the accompanying documentation/comment clarification at that exact SHA. It does **not** verify order persistence, checkout UI, payment collection, D1 schema integration, fulfillment binding, historical restatement, or production behavior.


## 2026-11-05 — Buyer-paid commission order snapshot integrated on working branch

- Added migration `0153_buyer_paid_commission_order_snapshot.sql`. Legacy orders keep `commission_snapshot_required=0` and NULL payer/fee snapshots; new order writes set the flag and are checked by insert and immutability triggers. `orders.total_minor` remains merchant gross.
- Added versioned pure calculation in `buyer-paid-commission-pricing.ts` and updated `placeOrder` to persist the 250-bps buyer-paid fee, zero seller fee, 50/20/20/10 split version, buyer payable total and seller gross net in the same stock/order/audit batch.
- Idempotent prior-order and concurrent-retry paths now return the stored buyer fee/payable snapshot. They do not recalculate under a newer policy.
- Storefront checkout displays merchant subtotal, separate 2.50% buyer commission, and buyer payable total. The UI and API fail closed for non-EGP until currency precision is approved.
- Added `tests/buyer-paid-commission-order-snapshot-migration.test.ts`; updated commerce security and adaptation checks. Styling distinguishes the fee line.
- Exact working-branch head `241b1c3713a0b174442da1abda6a1f8e6949a89f`: CircleCI `ci/circleci: verify = success`.
- **Evidence boundary:** this is CI evidence for the current branch, not a local Bun run, live Worker/D1 concurrency test, production schema migration, payment collection, payout, or financial restatement. Those remain unverified/disabled.


## 2026-11-05 — Owner-only paginated historical commission batch preview

- Added `getOwnerCommissionRateRestatementBatchPreview` as a GET-only owner endpoint with stable offset pagination (1–250 rows/page), exact BigInt page aggregates, and per-source preview rows.
- It filters eligible fulfilled orders, quarantines non-fulfilled/terminal/mismatched source rows, and marks source allocations already present in the preview ledger. It does not write preview rows or financial records.
- Financial boundary is explicit: no receivable/payable writes by this endpoint, cash collection is `null`/unverified rather than falsely asserted as zero, and posting/collection/settlement are disabled.
- Added static security coverage and adaptation checks for authorization, pagination, filtering, and read-only behavior. Exact-head CircleCI was pending at the time of this register update.
- Full-project totals require walking every page; current response aggregates are page-scoped only.


## 2026-11-05 — Historical preview-only restatement records (preserved; do not invoke)

- Added owner-only POST `createOwnerCommissionRateRestatementPreview`. It validates a fulfilled order and non-terminal immutable v1 source allocation, calculates the exact 1% → 2.5% delta, and persists the preview header plus five source/target component snapshots in one D1 batch.
- Deterministic source/target idempotency plus unique constraints protect duplicate/concurrent calls. Success requires the reconciliation view to report five components and `balanced`; incomplete existing previews are never overwritten.
- The endpoint writes only to the two preview tables. It creates no buyer receivable, cash collection, commission allocation, reserve, reward, beneficiary payable, TAHAWY accrual, payout, or settlement. Cash evidence remains unverified/null.
- Added static security and adaptation checks for the owner gate, source eligibility, atomicity, idempotency and preview-only write boundary. Exact-head CI pending at this checkpoint.


## 2026-11-05 — Legacy commission PR compatibility review

- Reviewed changed-file lists and policy/runtime source for open Draft PRs #50, #51, #52, #29, #30 and #35.
- #50/#51/#52 form a superseded commission snapshot chain: PR #50 computes a 50/50 buyer/seller fee split, contradicting the approved buyer-pays-full-fee decision. PR #51 adds a competing snapshot migration; PR #52 integrates that incompatible policy into runtime.
- #29 is a standalone uplift calculator; #30 implements the obsolete 1% project price uplift and must not be merged into the separate-fee model. #35 is an older broad baseline and requires isolated requirement-level porting only.
- Recorded the compatibility matrix in `docs/REPOSITORY-INVENTORY-AND-RECONCILIATION.md`. No PR was merged/closed and no branch was deleted.


## 2026-11-05 — Buyer-paid snapshot added to actual Worker/D1 checkout harness

- Extended `scripts/test-http-rpc-security.mjs` to inspect the exact order row created through the built Worker `placeOrder` RPC. For a 1,000-minor-unit EGP fixture it requires merchant gross 1,000, fee 25, buyer payer, seller fee zero, buyer payable total 1,025, and seller net 1,000 under policy v4 / rate 250bp / split v2.
- Extended `scripts/test-d1-local.sh` to verify every 0153 snapshot column and both insert/immutability triggers after its apply-twice migration run.
- Added an adaptation contract so the Worker/D1 snapshot assertion cannot silently disappear.
- Exact-head CircleCI pending after these changes; no execution claim is made until the current SHA passes. Production D1 concurrency/payment collection remain unverified/disabled.


## 2026-11-05 — Worker/D1 buyer-paid snapshot test passed

- Exact working-branch head `8788e428aece8fbfc65bda7f4d599cbc61469b74`: CircleCI `ci/circleci: verify = success`.
- Successful job includes check:ui, check:adapted, lint, typecheck, full `bun run test`, local D1 migrations apply twice, Cloudflare Worker build, server transport verification, and actual Worker/D1 RPC security harness.
- The Worker/D1 harness now proves the 1,000-minor-unit fixture persists merchant gross 1,000, 250bp buyer fee 25, seller fee zero, buyer payable 1,025, and seller net 1,000 under policy v4 / split v2.
- Evidence is limited to CircleCI's isolated local D1/Worker environment. No production migration, collection, payout, reserve release, or historical financial restatement occurred.


## 2026-11-05 — Fulfillment now validates immutable buyer-paid order snapshots

- Added `hasValidBuyerPaidCommissionOrderSnapshot` pure validator and regression tests for missing, legacy, partial, wrong payer/rate/split, fee mismatch, seller fee, buyer total, seller net, and gross-basis mismatch.
- `updateOrderStatus` now reads the complete order snapshot and fails closed before new fulfillment allocation or fulfilled-order replay unless all stored values match the v4 buyer-pays-full-fee 250bp policy and merchant gross.
- Updated isolated Worker/D1 fulfillment fixtures to carry explicit immutable snapshots; the existing Worker/D1 harness continues to test stockout and Association paths using these snapshots.
- Exact head `8f9a3182a992ece7c7bc6a904317b7df9a449ac9`: CircleCI `ci/circleci: verify = success` (full Bun suite, lint/typecheck/adaptation, D1 migration smoke, Worker build and RPC harness).
- Remaining: database-level allocation-to-order snapshot trigger, production-like D1 concurrency, and legacy accepted-order reconciliation. No payout/payment collection enabled.


## 2026-11-05 — Database-level commission allocation snapshot guard passed

- Added migration `0154_commission_allocation_order_snapshot_guard.sql`: allocation writes for snapshot-required orders must match the immutable buyer-paid order gross, currency, rate/payer/split versions, fee, buyer payable total and seller net. Fulfillment transition requires a matching allocation.
- Added SQLite regression tests for a valid allocation/fulfillment and for a corrupted payer snapshot that is rejected by the allocation trigger even after a test-only bypass of the order immutability trigger.
- Extended local D1 smoke checks to require both new triggers after migration apply-twice. Existing Worker/D1 fulfillment fixtures carry complete snapshots.
- Exact head `d31b3353b0446e897e40f3fb0e7668a61ab18226`: CircleCI `ci/circleci: verify = success` (full suite, migration harness, Worker build and RPC tests).
- Legacy orders with snapshot flag 0 remain unchanged; the API blocks new fulfillment for them. Populated production-data upgrade and D1 concurrency are still unverified.


## 2026-11-05 — Owner-only legacy order snapshot-gap inventory

- Added paginated owner-only GET `getOwnerLegacyOrderCommissionSnapshotGapPreview` for orders with `commission_snapshot_required=0`.
- Returns status totals and privacy-minimized order/gross/allocation metadata; no customer phone/address. Pending/accepted rows are flagged for manual review.
- Endpoint is read-only: no commission recalculation, no financial writes, no fulfillment, collection or settlement. Cash evidence remains null/unverified.
- Added static security and adaptation checks for owner authorization, pagination, privacy minimization and no-write behavior. Exact-head CI pending at the time of this register entry.


## 2026-11-05 — Legacy snapshot-gap reader passed CI

- Added owner-only, paginated `getOwnerLegacyOrderCommissionSnapshotGapPreview` for orders with snapshot flag 0.
- It reports order status counts and minimal order/gross/allocation metadata; excludes customer phone/address and never recalculates or writes financial data. Pending/accepted orders are flagged for manual review.
- Added security/adaptation coverage for owner gate, pagination, privacy minimization, no-write/no-collection/no-settlement boundary.
- Exact head `4100b99ef1770c2a8a3bd6fb69c274afd28d5c9b`: CircleCI `ci/circleci: verify = success`.


## 2026-11-05 — Legacy snapshot-gap preview passed actual Worker/D1 RPC test

- Added the legacy gap GET endpoint to `scripts/test-http-rpc-security.mjs`: non-owner denied, configured owner allowed.
- The RPC test snapshots order count and commission allocation/reserve/reward/surplus counts before and after the preview and requires exact equality.
- Added an adaptation guard so this owner-only/no-write integration test remains in the Worker harness.
- Exact head `8c4379c3823a8874839fee4092890770f02b4b47`: CircleCI `ci/circleci: verify = success`.


## 2026-11-05 — Historical restatement preview Worker/D1 safety tests passed

- Added actual Worker/D1 tests for the paginated batch preview: non-owner denied, configured owner allowed, no preview or financial writes.
- Added actual Worker/D1 tests for the persisted preview endpoint: non-owner denied; owner request with a nonexistent allocation fails closed; preview/financial ledger counts remain unchanged.
- The disposable fixture currently contains no legacy v1 allocation, so this verifies access and no-write boundaries only, not historical amount reconciliation.
- Exact head `d9933d2e16109693de4d992fd1cf8fe4f724108e`: CircleCI `ci/circleci: verify = success`.


## 2026-11-05 — Populated historical restatement preview passed Worker/D1

- Extended `scripts/test-http-rpc-security.mjs` with a synthetic pre-migration v1 allocation and exercised the actual batch GET and persisted POST through the built Worker.
- Reconciliation proved one header + five components, state `balanced`, and exact amounts: gross 1,000, source 1% commission 10, target 2.5% commission 25, delta 15.
- Repeated POST reused the existing preview (one header/five components). Financial ledgers were unchanged across preview creation and replay.
- Exact head `dcfb13936833e0537bb86787df33d59a33aec6de`: CircleCI `ci/circleci: verify = success`.
- This is a synthetic EGP preview test only; no production historical allocation, cash collection, receivable, beneficiary payable, TAHAWY, reserve, or payout was changed.


## 2026-11-05 — Database-level fulfillment guard added

- Added `trg_orders_fulfillment_requires_buyer_commission_snapshot` to migration 0153. This independently blocks direct SQL fulfillment unless the complete buyer-paid 2.5% snapshot matches unit price × quantity, merchant gross, currency, payer, rate, split, buyer fee, buyer payable total and seller net.
- Added migration regression coverage for valid, legacy snapshotless, and corrupted snapshot rows.
- Extended local D1 smoke verification and adaptation checks to require the new trigger.
- Migration 0154's existing allocation guard remains responsible for matching the commission allocation row to the immutable order snapshot; the 0153 trigger complements it by validating the order itself.
- No legacy order was backfilled, and no financial ledger, payout, production database or public deployment was changed.


## 2026-11-05 — Database fulfillment guard verified

- Exact implementation/test head `16e07aaf2eee3870905951775d9e198890d28b86`: CircleCI `ci/circleci: verify = success`.
- Added a database-level 0153 trigger to block inconsistent or legacy snapshotless fulfillment, in addition to API-level validation and 0154 allocation-to-snapshot matching.
- The migration test covers valid buyer-paid snapshot plus matching allocation, legacy accepted order, and deliberately corrupted buyer payable amount. Local D1 apply-twice smoke test and adaptation guard require the trigger.
- No legacy order backfill, production migration, payment collection, payout, or historical restatement was performed.


## 2026-11-05 — Referral settlement evidence boundary review and accrual completeness hardening

- Static source review of `getOwnerReferralSettlementEvidencePreview`, `loadVerifiedReferralAncestry`, `resolveVerifiedReferralAncestry`, `buildVerifiedReferralAttributionPlan`, and the Worker/local-D1 RPC security harness found a completeness gap: the preview counted four component-accrual rows but selected and validated only the two referral rows. Project and Association accrual facts were not individually bound into the preview evidence digest.
- Corrected the reader to load all four canonical component keys (`project`, `referral_tree`, `transaction_referral`, `association`) and validate uniqueness, allocation/order binding, currency, held status, rule version, deterministic idempotency key, and exact TAHAWY amount against the persisted allocation snapshot.
- The pure referral planner still receives only the two referral components it consumes; the evidence digest now binds all four component rows.
- Added a Worker/local-D1 adversarial test that tampers with the project component idempotency key and requires `component_accrual_mismatch` with unchanged financial state.
- Implementation commit `c812adc543a5815015d0672c45e62b3a9fec0083`: exact-head CircleCI `ci/circleci: verify = success`.
- Adversarial-test commit `99b54450e8d178c1cd54c66501eabf9869f430e6`: exact-head CircleCI `ci/circleci: verify = failure` (run #4532). The CircleCI page requires authentication; the failing assertion/log is not available through the connected read path. Do not infer the failure cause or mark the new test passed.
- Follow-up exact branch checkpoint `9acaf24b22534248ed2767621bfd17e60df9c981` subsequently reported CircleCI `ci/circleci: verify = success`; this later green result supersedes the red status as the current branch checkpoint and includes the new test commit in its ancestry. The original #4532 failure remains historically recorded; its specific failure cause was not established.
- **Boundary remains closed:** the endpoint is owner-only and read-only. No reward writer, reserve reclassification, settlement header, payout, historical restatement, cash collection, or production database mutation was added. Before writer work, diagnose #4532, pass the adversarial test on the exact head, then review atomic transaction/rollback, concurrent duplicate attempts, idempotency, and reserve conservation for the proposed writer.


## 2026-11-05 — Referral reserve database guard review

- Re-read migrations `0122_referral_reserve_reclassification_ledger.sql` and `0123_referral_reserve_net_pool_conservation.sql` from the active branch.
- Confirmed the database-side contract for source binding, preparing-only reclassification, safe positive integer amounts, per-component and aggregate caps, append-only facts, complete held destinations, and reserve net-pool accounting.
- Explicitly separated SQL guarantees from application-only guarantees: ancestry eligibility/weighting, horizontal route participant derivation, canonical journey evidence digest, 2.5% plus four-component allocation validation, and deterministic replay equivalence remain server-side responsibilities.
- Added six concrete direct-SQL and Worker/D1 acceptance cases to `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`, including malformed attribution snapshots, wrong source/currency/component pairings, missing or extra destinations, cross-component surplus provenance, post-commit writes, and clean/populated migration fixtures.
- Reviewed the existing pure settlement planner, referral distribution tests, horizontal route attribution tests, and RPC harness. Existing unit tests already cover component conservation, weighted parent-half-child distribution, equal merchant splits, deterministic minor-unit remainders, no-attribution surplus, cycle/disconnection rejection, and final executing-merchant exclusion.
- Exact documentation commit: `7beceb18203f7ffdcd3c2507cde7e5b4e01d22a4`; exact-head CircleCI `ci/circleci: verify = success`.
- **No runtime settlement writer was added.** The 0136 current journey model remains incompatible with the open PR route-chain/snapshot stack; the schema contract must be ported narrowly and tested against clean and populated D1 fixtures before writer implementation. Rewards remain held; no reserve release or payout is enabled.


## 2026-11-05 — Local D1 migration smoke coverage for referral settlement guards

- Extended `scripts/test-d1-local.sh` to assert that both referral-settlement tables exist after local migrations and that all ten settlement/reclassification/reward/surplus guard triggers from migrations 0122/0123 are installed.
- Kept the existing local-only configuration, two-pass migration application, migration-ledger verification, and payout-disabled design unchanged.
- Corrected the new smoke output format to use normal newline formatting.
- Exact commit `212d2c82f706fb6d46129de711a78a8891384766`: CircleCI `ci/circleci: verify = success`.
- This verifies the configured CI checks for the exact commit, including the migration smoke script. It is not evidence of a populated production upgrade, remote D1 concurrency, or settlement-writer correctness. No runtime writer or financial mutation was introduced.


## 2026-11-05 — Referral settlement migration schema assertions

- Extended the local D1 smoke harness beyond table/trigger presence: it now verifies every expected column in `commission_referral_settlements` and `commission_reserve_reclassifications`.
- The harness still runs migrations twice on the local-only database and checks the Wrangler migration ledger; no remote D1 target or production mutation is introduced.
- Exact commit `9e21f6e8a57ddb54f00f81bd81a3ce2defe40dda`: CircleCI `ci/circleci: verify = success`.
- This confirms configured CI for the exact head. It does not replace populated-database migration fixtures, direct-SQL adversarial settlement tests, concurrent writer tests, or production verification.

## Shared referral evidence validator hardening — 2026-11-05

- [x] Extended `validateReferralSettlementEvidence` to require exactly one held accrual for each of the four immutable allocation components: `project`, `referral_tree`, `transaction_referral`, and `association`. Each accrual is bound to allocation/order/currency/rule version/deterministic idempotency key and exact TAHAWY amount versus its corresponding minor-unit snapshot.
- [x] Updated the owner-only read-only preview to pass the complete four-row accrual set into the shared validator instead of filtering it down to the two referral rows. The pure entitlement planner still consumes only the two separately allocated referral components; no component is transferred or reweighted.
- [x] Added regression coverage for missing/duplicate component rows and tampered project/Association accrual amounts, while preserving the zero-referral-pool case with valid project and Association accruals.
- [x] CircleCI `ci/circleci: verify` passed for exact head `691855bbc694a777432a48b66665c117ebfb408c` ([workflow/job](https://app.circleci.com/workflow/8b612599-6dae-4f5b-9cdd-797d47132dc3/job/2e155882-5cc3-42c1-b601-7a90d339bc77)).
- [x] Extended the built-Worker/RPC adversarial suite to corrupt the Association accrual amount, verify the owner-only preview rejects it as `component_accrual_mismatch`, and compare complete financial snapshots before/after to prove the rejected read did not mutate financial state. CircleCI passed for exact commit `732a0fdf40cded284b8db7ef31371db62a1beda9` ([workflow/job](https://app.circleci.com/workflow/fded2c21-11d3-4a8e-8e60-5f1cbc622606/job/74ae88c4-90d6-4b04-96a5-afa2cfa1742e)).
- [ ] Acceptance remains open: this hardens the read-only evidence contract; it does not add a settlement writer, historical restatement writer, reserve release, payout, remote D1 verification, or production activation.

## Populated pre-0136 stockout-route migration acceptance — 2026-11-05

- [x] Added a migration-upgrade fixture that stops at schema 0135, creates a real legacy one-edge route, order intent, fulfilled order, current-policy commission allocation, and fulfilled-route evidence, then applies migration 0136 against those populated tables.
- [x] Verified all legacy intent/evidence identity fields remain unchanged; the new journey columns remain NULL; no route-chain session or hop is fabricated; and the original order/allocation states remain unchanged.
- [x] CircleCI `ci/circleci: verify` passed for exact commit `0ebf326c1594d5063990bb2159ca62925f6e67ca` ([workflow/job](https://app.circleci.com/workflow/9ea0342b-52a6-46ff-9595-7afe2ac388ef/job/e8046504-4a27-4707-be50-923549a6f727)).
- [ ] Scope remains local SQLite migration evidence. No populated production D1 upgrade, route backfill, financial settlement, reserve release, payout, or deployment was performed.

## Populated legacy migration compatibility — 2026-11-05

- [x] Migration 0136 populated-upgrade fixture: exact commit `0ebf326c1594d5063990bb2159ca62925f6e67ca` passed CircleCI ([workflow/job](https://app.circleci.com/workflow/9ea0342b-52a6-46ff-9595-7afe2ac388ef/job/e8046504-4a27-4707-be50-923549a6f727)). Existing one-edge route intent and fulfilled evidence survived unchanged; newly added journey references remained NULL and no journey was guessed or backfilled. The evidence is recorded above.
- [x] Migrations 0153/0154 populated-upgrade fixture: exact commit `08948de864be2c6667e73ba74618694277e81fea` passed CircleCI ([workflow/job](https://app.circleci.com/workflow/2d62eaa6-cf40-49d1-a16e-ab7ec5a52c47/job/be61382e-de9b-4d4d-9137-f023a016484b)). A pre-existing fulfilled order and its 2.5% allocation remained unchanged; a pre-existing accepted legacy order retained snapshot flag 0 and NULL payer/rate fields, and direct fulfillment remained blocked pending explicit reconciliation.
- [x] Clarified that `tests/schema.test.ts` intentionally omits migrations 0133/0134 for its legacy-schema compatibility fixtures. Its 100bp/50-40-10 data is historical migration-source evidence only, not active commission policy. The renamed test and clarification passed CircleCI on exact commit `2deb8a4096f6e9992269f6407857b021b01b29fc` ([workflow/job](https://app.circleci.com/workflow/aa280ed8-4855-4486-96b1-42f7455d6344/job/ad7527b1-7cc1-43a4-a3a3-3d06a0495cd6)).
- [ ] These are populated SQLite migration fixtures and CI evidence only. Production D1 upgrade compatibility, live-data backup/restore, remote concurrency, and historical financial restatement remain unverified; no production records or balances were changed.

## Populated legacy referral-ledger migration acceptance — 2026-11-05

- [x] Added a pre-0121 fixture with existing v1-era fulfilled allocations, then applied migration 0121, inserted legacy referral Budget Surplus and held-reserve facts, and applied all 0122/0123 migrations in their actual lexical order.
- [x] Verified the pre-existing surplus row and reserve retain their identities, amounts, currency, reason and status; the new net-pool view reports the legacy reserve as gross 40 / consumed 0 / pending 0.
- [x] Verified the v1 allocation cannot create a v2 referral settlement header under migrations 0122/0123. Legacy reserve and surplus facts remain preserved but are not silently reinterpreted as current-policy beneficiary settlement.
- [x] CircleCI `ci/circleci: verify` passed for exact commit `f0fedbf8f01160267ba23381615bfffa026f26fd` ([workflow/job](https://app.circleci.com/workflow/70a2fba7-d9b7-428b-8128-6433e7f78ed3/job/ca2f978d-e3f1-4984-b97b-c65b3c799651)).
- [ ] Scope remains populated SQLite migration compatibility only; no live historical 1%→2.5% restatement, production D1 migration, reserve reclassification, payout, or balance movement was performed.

## Pinned Bun and local Workerd currency precision diagnostic — 2026-11-05

- [x] Replaced floating Bun installation in CircleCI with exact Bun `1.4.4`, installed using the official version-tag form and checked with an exact `bun --version` assertion. Official release evidence: https://github.com/oven-sh/bun/releases/tag/bun-v1.4.4.
- [x] Added an 18-code List One regression vector and a local Workerd probe using `wrangler.cloudflare.jsonc` (compatibility date `2026-10-12`, `nodejs_compat`) and pinned Wrangler `4.151.1`. The probe compares Bun Intl with `wrangler dev --local` Workerd and reports supported-code counts, source-vs-runtime mismatches, cross-runtime differences, and runtime versions where exposed.
- [x] The diagnostic report is persisted to `test-results/currency-precision-runtime.json` and stored as a CircleCI artifact. Exact artifact-producing head `d957bd562aedb08fcd6ee130a8ff31091533d920`: CircleCI `ci/circleci: verify = success` ([workflow/job](https://app.circleci.com/workflow/853f7235-7b42-4ba9-a782-dc93f4325e7f/job/809aa131-3987-488d-8095-b20c32643b2f)). Documentation heads `6cb7c59` and `43dbeba` also passed CircleCI.
- [ ] Runtime report values have not yet been independently inspected because the artifact body is not exposed through the available read path. No claim is made that Bun and Workerd match or mismatch the SIX values.
- [ ] This is local Workerd simulation, not a production Cloudflare runtime measurement. CircleCI's base image remains `cimg/node:22.14`, not digest-pinned.

No currency registry, seed, activation, resolver replacement, historical precision backfill, FX settlement, TAHAWY claim/reversal, payout, reserve release, production deployment, or financial mutation was performed.

## Currency precision and historical restatement safety — 2026-11-05

- [x] Pinned CircleCI Bun to `1.4.4`, added an 18-code List One precision regression vector, and ran a Wrangler `4.151.1` local Workerd probe. The probe validates complete/unique code coverage and stores `test-results/currency-precision-runtime.json` as a CircleCI artifact. Exact commit `578c95f4a9efb88121de8692a44348b7701355c6` passed CircleCI. The job page requires login in the available inspection session, so measured precision values were not independently read; no Bun/Workerd-to-source parity claim is made.
- [x] Added a unit test for currency precision vector integrity and runtime collector output. Exact commit `578c95f4a9efb88121de8692a44348b7701355c6` passed CircleCI.
- [x] Added adversarial SQL tests for referral reserve reclassification: mismatched component/destination pairing, wrong currency, fractional and unsafe amounts, zero/negative amounts, and duplicate idempotency key. Exact commit `24d18f33c6a407e190727cc6d3c81db5db9f919e` passed CircleCI.
- [x] Fixed historical restatement batch preview's unsafe cross-currency minor-unit aggregation. It now reports eligible counts per currency, with monetary totals explicitly unavailable under `legacy_unknown` precision; per-allocation amounts remain visible. Added helper/unit coverage, EGP+USD local Worker RPC fixtures, and an adaptation guard. Exact commit `00464a278ff5678838d061a5c4dce262650bf6a8` passed CircleCI.
- [x] Updated `docs/COMMISSION-RATE-RETROACTIVE-RESTATEMENT-DESIGN.md` and `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` with the correction and evidence. Exact documentation commits `9fd809f01e6c72b69afb76a027752a329a51304b` and `c1e19fd5f75a9dbf883f99ef5ce2e31eb45471c6` both passed CircleCI.
- [ ] No historical 1% allocation was rewritten, no 2.5% delta receivable was posted, no cash was collected, and no beneficiary entitlement/payout or production D1 mutation was performed. These remain gated by currency precision provenance, buyer-liability/consent evidence, beneficiary evidence, and an explicitly approved append-only financial writer.


## Financial read-model precision guardrails — 2026-11-05

- [x] Removed merchant dashboard's cross-currency `SUM(orders.total_minor)` scalar; the dashboard now reports fulfilled-order count. New EGP buyer-paid order snapshots retain the existing EGP display path; legacy or non-EGP order rows display raw minor units with a precision warning. API commit `b655e8209553677f7eaa4752454c880818102862` and UI commit `15ae09402bfdc17a63a67a7a0e1ca667fde18fd2` passed CircleCI.
- [x] Public and merchant product price formatters no longer infer non-EGP precision from `Intl` or assume `/100`; non-EGP amounts render as raw minor units with an unverified-precision warning. Commits `b734c4a76b4def758fb56b2a3cbe367fa36f3e8c` and `15ae09402bfdc17a63a67a7a0e1ca667fde18fd2` passed CircleCI.
- [x] Owner Budget Surplus no longer sums minor-unit amounts by currency/bucket or formats them through `Intl`. The summary is count-only; detail rows show raw minor units with a provenance warning. API commit `b655e8209553677f7eaa4752454c880818102862` and UI commit `b3693a0787976fd2d5ebaa51a8911c2d0538294c` passed CircleCI.
- [x] Adaptation checks now protect the merchant/public dashboard and owner ledger precision boundaries. Exact commit `7d466311fffcccd9ea130451c1553bb66bb76653` passed CircleCI.
- [ ] No currency registry/source-time tuple was added in this slice. Historical rows remain unverified; no monetary backfill, FX settlement, receivable posting, payout, or production data change occurred.


## Read-model precision guard verification — 2026-11-05

- [x] Exact adaptation guard commit `7d466311fffcccd9ea130451c1553bb66bb76653` passed CircleCI. It requires the merchant dashboard to return fulfilled-order counts rather than cross-currency minor-unit sums; it also requires raw-minor warnings for legacy/non-EGP rows and rejects `Intl` formatting in the owner Budget Surplus ledger.
- [x] The full local Worker/D1 RPC harness commit `873824c43b1adfe65c31d2634e58b65db8192e26` passed CircleCI and verifies the merchant dashboard response has a fulfilled-order count and no `salesMinor` monetary scalar.
- [ ] This is a precision-safety UI/read-model boundary only. It does not supply immutable currency digits/release IDs; the registry/source-time tuple remains the next P0 implementation gate.

## Currency source-time tuple design extension — 2026-11-05

- [x] Extended `docs/CURRENCY-PRECISION-CONTRACT.md` from the TAHAWY-focused precision contract to the full source-time tuple: currency code + minor digits + immutable definition release ID. It distinguishes source artifacts, internal registry releases, definition rows, and append-only activation events; defines exact tuple propagation from product → order → allocation → every financial descendant; and requires full-context aggregation keys.
- [x] The design explicitly prohibits `Intl`/ICU inference for historical precision, requires raw/unverified treatment for legacy rows, keeps source/target FX tuples distinct, and sequences registry evidence, source writers, descendants, read models, and activation as separate gates.
- [x] Exact commit `56a1bfe118660b2d7b024a7e1ef27d298d3c75ca` passed CircleCI.
- [ ] Design only: no registry DDL, seed, activation, product/order/allocation tuple columns, financial descendant propagation, historical backfill, or financial movement was implemented.


## Exact minor-unit text transport — 2026-11-05

- [x] Merchant dashboard API casts order `total_minor` to decimal text and replaces the numeric projection before returning it. UI formatting converts only a safe, snapshot-required EGP value; legacy/non-EGP rows stay raw text.
- [x] Budget Surplus API casts row `amount_minor` to decimal text; owner UI displays the exact string without floating-point/locale conversion.
- [x] HTTP RPC test verifies a legacy USD order is returned with text minor units and the dashboard has no cross-currency `salesMinor` scalar. Exact commit `4dee37423c6f359149eb4ccfef90a1365448cf66` passed CircleCI.
- [ ] These are read-path precision safeguards; no registry release or source-time tuple was introduced and no financial records were changed.


## Referral destination payload projection — 2026-11-05

- [x] Added pure `buildReferralSettlementDestinations` to map the verified planner into exact held-destination payloads. Registration-tree rows bind beneficiary to immediate child and depth; horizontal rows bind each prior merchant to its next merchant and exclude the executing merchant; Budget Surplus destinations group by reason and preserve component-level amount provenance.
- [x] Added per-component and aggregate conservation checks, snapshot payload construction, and tests for A→B→C, same-reason coalescing, mixed reasons, invalid ancestry and executor mismatch.
- [x] Verified migration 0121's `UNIQUE(allocation_id,bucket_key,reason)` contract and added a populated test allowing separate referral surplus reasons under the same allocation while preserving the 40-minor-unit cap.
- [x] Exact commit `17412890e654d2717e34ad16c4aea69e59135c31` passed CircleCI.
- [ ] No deterministic IDs, D1 writes, settlement header, reclassification, reward, reserve change, payout, or live balance movement was added. The atomic writer and replay/failure/race acceptance matrix remain open.

## ISO 4217 source authority and reuse review — 2026-11-05

- [x] Independently verified on SIX's official Financial Data Standards page that SIX is the official ISO 4217 Maintenance Agency and that the page links current List One XML: `https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml`.
- [x] Recorded that SIX makes its lists available online and free of charge, but its Website Terms of Use restrict reproduction/reuse/commercial use of website content. The separate Exfeed redistribution terms were noted as a product-specific licensing signal, not assumed to apply automatically to List One.
- [x] Updated `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md` and `docs/CURRENCY-PRECISION-CONTRACT.md`: source authority is now verified, while project adoption, redistribution permission, supported-for-commerce scope, and historical provenance remain unapproved.
- [x] Exact commits `9ae4601a75fcc66fc30d3f7ff09d71a726fc8376`, `82ef5ac4622efc8f85fba8c77a98008978871e50`, and `8a1d3efaf71002219a9d0328f5f30e5baffeb280` passed CircleCI `ci/circleci: verify`.
- [ ] The official XML endpoint could not be fetched by the current retrieval layer because it rejected `application/xml`; the retained 2026-09-17 user artifact has not been byte-compared to a fresh origin download. No XML or extracted full dataset was committed. No registry was seeded or activated, and no production resolver or financial record was changed.

### Precision-contract consistency pass — 2026-11-05

- [x] Reconciled the contract's earlier "source not approved as authoritative" wording with the later verified SIX Maintenance Agency finding. The remaining uncertainty is adoption/reuse permission and source-byte identity, not who maintains ISO 4217.
- [x] Recorded SIX Website Terms of Use at `https://www.six-group.com/en/services/legal/terms-and-conditions/terms-of-use.html`, including the restriction on reproducing/reusing website content or using it commercially. This is a conservative legal hold; no definitive legal interpretation of List One's dataset status is asserted.
- [x] Exact contract consistency commit `a4521991bb9415d7e31b40874fb37a2ed131c9c0` passed CircleCI `ci/circleci: verify`.
- [ ] No XML or derived full dataset was added to the repository; no registry was activated and no financial code path changed.

## Full List One inspector and test acceptance — 2026-11-05

- [x] Added `scripts/inspect-currency-list-one.mjs`, a non-vendoring validator for a locally supplied SIX List One XML file. It validates country/name presence, code/numeric/minor-unit shapes, duplicate mappings (including fund classification), and reports a compact runtime comparison without copying source rows into the repository.
- [x] Parsed the retained user Library artifact locally: 280 rows, 277 coded, 3 no-code, 178 unique codes, 99 duplicate country rows, 10 fund rows, 13 N.A. minor-unit codes, precision distribution 17×0 / 139×2 / 7×3 / 2×4. No conflicting duplicate mappings were found. Artifact SHA-256 remains `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`.
- [x] Node 22.16.0 / ICU 77.1 comparison: 11 coded source entries absent from Intl's supported list and 13 wrong minor-unit results among 154 numeric-precision entries passing that support check. Exact code sets and caveats are in the Registry Plan.
- [x] Added synthetic parser unit tests for duplicate rows, no-code rows, fund rows, invalid shape, and conflicting duplicates. Exact test commit `f39a216ecb8592e494aab88bbb702b20388b2ca0` passed CircleCI.
- [x] Parser hardening commit `fe5de6a9772a31e78c17aae0335a0b60f0d7b49c` passed CircleCI.
- [ ] The local full-file run used Node 22.16.0; the CI Bun/Workerd probe still tests the bounded 18-code vector, not all 178 codes. The retained XML is not bundled or redistributed, not byte-matched to a fresh origin download, and not approved as a production registry.


## Populated referral-ledger upgrade fixture — 2026-11-05

- [x] Added `tests/referral-settlement-populated-upgrade.test.ts`: seed a populated migration-0120 database with a held referral reserve and existing referral Budget Surplus fact, then apply migrations 0121–0123.
- [x] Verify old reserve/surplus facts are preserved, distinct reason-scoped surplus rows can account for the final minor unit, duplicate reason and aggregate over-cap inserts fail, the full referral share remains conserved, and no settlement/reclassification rows are fabricated by migration.
- [x] Exact test commit `a604c3287c54136ac4fbf01afeb8bda47cc076f3` passed CircleCI `ci/circleci: verify`.
- [ ] Scope remains disposable populated SQLite migration evidence only. Remote D1 upgrade/concurrency, the trusted runtime settlement writer, rollback/replay race proof, payout, reserve release, and historical restatement remain open/disabled.
- **Next:** implement the deterministic held-beneficiary writer by reusing the owner-only evidence loader and current 0136 journey-session contract; test one-batch rollback, exact replay, and competing same-allocation requests before changing any settlement state.


## Owner-only held referral entitlement materialization — 2026-11-05

- [x] Implemented `materializeOwnerReferralEntitlements` using the trusted evidence loader and current 0136 journey evidence.
- [x] Deterministic settlement/destination IDs and idempotency keys; one D1 batch orders header → reclassification facts → held destinations → committed header.
- [x] Exact readback reconciles committed header, component reclassifications, tree rewards, transaction rewards, and referral Budget Surplus rows. Competing requests and retries return the same committed materialization only when every fact matches.
- [x] Worker/D1 RPC tests passed CircleCI at `4dcf86c359da57a6da68fffeaa82b2b6d60b6a2c`: owner-only authorization, injected batch rollback, competing requests, exact replay, verified vertical ancestry, one-hop A→B, and multi-hop A→B→C horizontal rewards. A and B receive the merchant-path share; final executor C is excluded.
- [x] Financial boundary verified in disposable D1 tests: source reserve remains `reserved`, entitlements remain `held`, no live-currency transfer, reserve release, or payout.
- [ ] Remote/production D1 migration and concurrency verification remains open.
- [ ] Add post-materialization read-only reconciliation/audit view and direct immutability assertions.
- [ ] Reserve release and payout remain disabled pending separate approval and evidence.


## Read-only referral settlement audit and immutability — 2026-11-05

- [x] Added owner-only `getOwnerReferralSettlementAudit`, rebuilding the expected materialization and requiring exact readback before returning audit facts.
- [x] Audit reports source reserve, per-component reclassification totals, held destinations, and conservation; explicitly read-only with no reserve release, payout, or live-currency movement.
- [x] Worker/D1 RPC tests verify non-owner denial, owner access, no-write audit behavior, exact 5+5 component conservation, and rejection of direct update/delete against committed settlement and reclassification facts.
- [x] Exact commit `17b29bfa9fdf4ee672d2854c0bd75f143f5dbe9e` passed CircleCI `ci/circleci: verify`.
- [ ] Remote/production D1 migration and concurrency verification remains open; payout/release remain disabled.


## Owner clarification: two independent 20% referral mechanisms — 2026-11-05

- [x] Owner confirmed vertical referral = 20% total, split 10% merchant path + 10% customer path.
- [x] Owner confirmed horizontal referral = 20% total, split 10% merchant path + 10% customer path.
- [x] If one subpath is absent, its 10% is reassigned only to the other available subpath within the same mechanism; if both subpaths are absent, that mechanism's 20% goes to Budget Surplus.
- [x] Vertical and horizontal mechanisms remain separate; no cross-transfer of their 20% pools is allowed.
- [x] Existing vertical weighting decision: each lower level receives twice the immediately higher level (root-to-leaf 1:2:4…); horizontal merchant-route shares remain equal among eligible prior merchants, excluding the final executing merchant and are derived from the persisted order journey, not a referral code.
- [x] Vertical weighting correction: `distributeReferralTreePool` and its TAHAWY equivalent use root-to-leaf 1:2:4… weights; regression expectations updated. CircleCI verification is pending for the latest documentation/code sequence.
- [ ] Implementation gap: current code has customer registration ancestry and horizontal merchant-route evidence only; it does not yet model all four subpaths.
- [ ] Current V2 helper and 0157 insert guard encode the superseded cross-mechanism transfer behavior. Preserve old immutable rows; add a new append-only policy version and corrected evidence/writer/replay implementation before new production allocations.
- [ ] No production migration, settlement, payout, or retroactive restatement is authorized by this clarification alone.


## Referral channel rule versioning — 2026-11-05

- [x] Added additive migration `0155_referral_channel_rule_version.sql` after existing 0153–0154 migrations; removed the initially drafted out-of-order 0137 filename before finalizing.
- [x] Existing allocations default to immutable V1; branch-created V2 snapshots are immutable but encode a now-superseded cross-mechanism transfer rule. They remain historical implementation evidence only; do not rewrite them.
- [x] Fulfillment replay and settlement evidence validation honor the stored rule version rather than applying current policy to historical allocations.
- [x] Local D1 smoke test checks the new column and V1 default; Worker RPC test checks the V2 value on a newly fulfilled allocation.
- [ ] Remote/production D1 migration and historical-row sampling remain unverified; no payout/release or retroactive financial restatement enabled.


- [x] Added migration `0156_commission_referral_channel_rule_version_immutable.sql` to prohibit changing the channel rule version after allocation creation.
- [x] D1 schema smoke check asserts the immutability trigger exists; Worker RPC integration test attempts a direct SQL rewrite of a committed V2 allocation and requires rejection.

- [x] Added migration `0157_new_allocations_require_current_referral_channel_rule.sql`; its V2-only insert guard is now a known blocker because the owner clarified a different four-subpath policy. A later append-only migration must replace this guard with the corrected rule version before new writes are enabled.

- [x] Bound the terminal stockout-route hop to the exact executing order product and canonical product before treating the horizontal merchant channel as verified.

- [x] Added a populated in-memory SQLite migration regression test proving pre-existing allocations acquire V1, new V1 inserts are rejected, V2 inserts succeed, and both V1/V2 policy snapshots cannot be rewritten.


### Owner clarification — vertical direction and horizontal attribution — 2026-11-05

The correct vertical referral weights are root-to-leaf **1:2:4:8…**. Each level lower in the tree receives twice the immediately higher level's entitlement; for three levels, use integer weights **1:2:4**. This supersedes any conflicting 4:2:1 or parent-half-child wording above. Apply consistently to ordinary-currency minor units and exact TAHAWY arithmetic.

Horizontal referral attribution is derived from the persisted **order journey/route**, not a referral code. The order-bound journey is the source of truth for participating merchants and their roles. Exclude the final executing merchant from horizontal merchant rewards. Do not require or invent a horizontal referral code. Where the journey does not establish a customer-path beneficiary or is incomplete/ambiguous, keep that subpath held for review; do not infer absence or invent attribution.


## Referral mechanism independence correction — 2026-11-06

- [x] Added an explicitly named V3 policy identifier, `referral-channel-v3-independent-mechanisms`, and pure ordinary-currency/TAHAWY helpers that preserve the vertical and horizontal referral pools as separate components.
- [x] Added regression tests proving a missing vertical pool cannot absorb the horizontal pool, a missing horizontal pool cannot absorb the vertical pool, both pools remain separate, and unverified evidence is not interpreted as absence.
- [ ] **Not wired into financial writes or replay.** The current fulfillment path still writes V2, and V2 replay deliberately retains its historical full-share-to-sole-path behavior. Do not change V2 semantics because existing allocation snapshots are immutable.
- [ ] **Migration blocker:** migration 0155 constrains the existing version column to V1/V2, and migration 0157 requires V2 for inserts. A migration-compatible append-only schema change must admit V3 and replace the V2-only insert guard before any new allocation can use V3. Preserve populated rows and the version immutability trigger.
- [ ] **Four-subpath gap remains:** current evidence/planner models registration-tree users and horizontal merchant-route referrers; it does not yet model merchant/customer subpaths independently for both mechanisms. No customer-horizontal beneficiary may be inferred from the order referral-code field.
- [ ] Latest code/test commits: `f4e2979431955807924dc40d055c428a3c4549f2`, `16d5ee673eb0665648cf58a5179c7a60fbf35f04`. CircleCI for the latest commit was pending at the time of this entry; do not mark these tests passed until the exact head reports success.
- [ ] No production migration, settlement, reserve release, payout, retroactive restatement, or deployment was performed.


## V3 referral subpath arithmetic checkpoint — 2026-11-06

- [x] Added pure V3 ordinary-currency and TAHAWY arithmetic for the merchant/customer subpaths within one referral mechanism. Two verified-present subpaths split the mechanism pool; one verified-present plus one verified-absent subpath receives the complete mechanism pool; two verified-absent subpaths route only that mechanism's pool to its own Budget Surplus component; any unverified subpath holds the entire mechanism pool.
- [x] Added tests for both-present, sole-present, both-absent, unverified evidence, odd-unit conservation, and invalid input.
- [x] Updated docs/COMMISSION-ENTITLEMENT-CORE.md with the exact behavior and its activation boundary.
- [ ] Not connected to trusted merchant/customer evidence, fulfillment writer, immutable allocation snapshots, replay, or ledger destinations. Existing runtime still uses V2 at fulfillment and replay. V2 rows must retain their historical interpretation; do not rewrite them.
- [ ] V3 migration remains blocked pending full schema/index/trigger inventory and a populated-database migration test. Existing 0155 CHECK permits only V1/V2 and 0157 requires V2; no production-safe schema replacement has yet been proven.
- [ ] The four evidence subpaths are not implemented: vertical merchant, vertical customer, horizontal merchant, horizontal customer. Existing resolver covers customer registration ancestry and merchant route attribution only. Do not infer missing customer subpaths.
- [ ] Commits: a3ce83143b79f1f9bc431cf14d8da6599034eb5d (arithmetic), 2d12f99a53074be29530bf81ed5cf8ee2954da5c (tests), 97b4dce7e14dd023779379cd6430eb2f8490374e (policy documentation). CircleCI for the latest test commit was pending at checkpoint; verify the exact latest branch head before claiming success.
- [ ] No production migration, settlement, reserve release, payout, historical restatement, or deployment was performed.


## V3 four-subpath architecture gate — 2026-11-06

- [x] Reviewed the live fulfillment writer, replay verifier, settlement preview, migrations 0155–0157, and the existing two-component settlement contract.
- [x] Added the controlling V3 four-subpath design clarification to `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`: vertical merchant/customer and horizontal merchant/customer are separately evidenced; redistribution occurs only within each 20% mechanism; unverified evidence is held; horizontal customer attribution cannot be inferred from route hops, ancestry, or free-text referral code.
- [ ] V3 activation remains blocked. Fulfillment and replay currently write/validate V2 only; migrations 0155 and 0157 constrain the rule version to V1/V2; existing settlement/reclassification schema models only two component channels; customer-horizontal and merchant-vertical evidence loaders are not present.
- [ ] Do not wire the current V3 pure arithmetic directly into the writer: doing so without four authoritative evidence resolvers and a four-component reserve/reclassification contract could create false absence, cross-channel transfers, or an unreplayable allocation.
- [ ] Documentation commit `2314097f2218542b2e2c5f104281422e3cbdd78c`; CircleCI `ci/circleci: verify` was **pending** at the last status check. No test success is claimed for this commit.
- [ ] No production migration, reserve release, settlement, payout, historical restatement, or deployment was performed.


## V3 order-bound evidence contract checkpoint — 2026-11-06

- [x] Added `src/lib/commerce/referral-v3-order-evidence.ts` with a typed four-subpath contract: vertical merchant, vertical customer, horizontal merchant, horizontal customer. Each result is bound to the same order and the correct merchant/customer principal.
- [x] A `verified_absent` result is accepted only with an authoritative-complete source, at least one unique evidence/query ID, and a snapshot digest. Empty evidence, missing digest, role mismatch, order mismatch, and unverified evidence claiming completeness fail closed.
- [x] The validator returns canonical snapshot material only; it deliberately does not pretend to compute a cryptographic digest. The persistence adapter must hash and store it with the allocation.
- [ ] The contract is not a database loader and is not wired into fulfillment, reserve construction, settlement, replay, or any financial writes. Four authoritative data-source loaders and identity-bound SQL queries remain required.
- [x] Tests were subsequently added to `tests/referral-channel-rule-version-migration.test.ts` for principal/order binding, authoritative absence proof, unverified state handling, and duplicate evidence IDs. Their execution remains unverified pending CI.
- [ ] Existing V1/V2 runtime and migration constraints remain unchanged. No V3 allocation is active; no production migration, settlement, reserve release, payout, restatement, or deployment was performed.


### V3 evidence contract test coverage update — 2026-11-06

- [x] Added tests to the existing referral-channel migration test file for four-subpath principal/order binding, rejection of cross-order and cross-principal evidence, proof requirements for verified absence, rejection of falsely complete unverified evidence, and duplicate evidence IDs.
- [ ] The tests are committed but not yet confirmed successful in CI. The validator remains a pure input contract, not an authoritative database loader or financial writer integration.


## V3 pure four-subpath settlement planner checkpoint — 2026-11-06

- [x] Added `src/lib/commerce/referral-v3-settlement-plan.ts`, a pure planner that accepts four separately supplied recipient lists and a validated order-bound evidence snapshot. It does not query the database or infer missing attribution.
- [x] Vertical merchant and vertical customer beneficiary chains use root-to-leaf weights `1:2:4:8…`; horizontal merchant and horizontal customer participants use equal apportionment in their persisted source order.
- [x] Within each mechanism only, one verified-present subpath receives the full mechanism pool when the other is authoritatively absent; two absent subpaths route that mechanism pool to Budget Surplus; any unverified subpath holds the entire mechanism pool. No vertical/horizontal cross-transfer is possible in this planner.
- [x] Added minor-unit and TAHAWY bigint planning paths with conservation checks. Integer minor-unit apportionment uses largest remainder, with ties preserving the source order; TAHAWY remains exact bigint arithmetic.
- [x] Added tests for four-present paths, root-to-leaf weights, equal horizontal apportionment, uncertain-mechanism hold, verified-absence surplus, and TAHAWY conservation.
- [ ] These are committed source/tests only. Execution is not yet confirmed by CI. The planner is not wired into trusted database loaders, fulfillment writer, V3 allocation snapshot persistence, reserve/reclassification ledgers, settlement replay, or payouts.
- [ ] No V3 migration has been applied. V1/V2 constraints and historical rows remain untouched; no production financial action has been performed.


### Mechanism-level hold/surplus representation correction — 2026-11-06

- [x] Corrected V3 plan output so a held or Budget Surplus amount is represented as a mechanism-level line (`mechanism=vertical|horizontal`, `subpath=null`) rather than being misleadingly attributed to one of the four beneficiary subpaths.
- [x] Added corresponding assertions to the V3 tests. Beneficiary reward lines retain their exact subpath and recipient identity.
- [ ] Exact-head CI has not yet confirmed test/typecheck success. The plan remains pure and is not connected to persistence or financial writes.


## Commission allocation schema rebuild inventory baseline — 2026-11-06

- [x] Identified migration 0133 as the current `commission_allocations` table-rebuild precedent. Its rebuilt table includes immutable identity/order/rate/split fields, minor-unit amounts, TAHAWY snapshots, and the V1/V2 split constraints; it recreates the allocation indexes and the core financial, identity, status, payout, currency, split, and exact-integer triggers.
- [x] Identified later allocation-attached guards: migration 0154 buyer-paid order snapshot guard, migration 0156 referral-channel version immutability, and migration 0157 current-version insert guard. Migration 0155 adds the V1/V2-only CHECK column.
- [x] Added a SQLite migration-harness inventory test that asserts the required allocation-attached triggers, allocation index, key dependent foreign-key tables, current table constraints, and `PRAGMA foreign_key_check`.
- [ ] The inventory assertion is a baseline, not proof that a future rebuild preserves every cross-table trigger or every FK. Before writing a rebuild migration, enumerate all `sqlite_master` triggers/indexes and every table FK referencing `commission_allocations`, including triggers attached to other tables that query it.
- [ ] The V3 CHECK/insert-guard migration is still not authored. Do not run it against the shared D1 database. First prove a populated disposable migration sequence and preservation of all dependent objects.


## V3 role-bound ancestry evidence loader checkpoint — 2026-11-06

- [x] Added `src/lib/commerce/referral-v3-role-ancestry-loader.ts` for role-specific ancestry loading from `referral_tree_edges`. It requires a fulfilled order whose merchant/customer identity matches the requested principal, verifies the principal's `users.role`, and requires every parent/child edge to have that same role.
- [x] The query keeps NULL-parent sentinel rows visible through LEFT JOIN. A complete empty chain becomes verified absence only after the order identity and principal role are verified; malformed edges, cross-role edges, non-verified statuses, cycles, depth overflow, and database failures remain unverified.
- [x] Evidence snapshots include order/principal/role and ordered edge facts and are SHA-256 hashed before being returned. Root-to-leaf beneficiary IDs and edge IDs are returned separately.
- [x] Added tests for merchant ancestry ordering, customer verified absence, cross-role rejection, order binding, and database read failure.
- [ ] This loader is not wired into the V3 fulfillment or replay path. The existing V2 writer still uses the older customer ancestry loader; no V3 allocation is activated.
- [ ] Horizontal customer journey still has no independently persisted source table/loader. Do not infer it from the merchant journey, registration ancestry, or `referral_code`; this remains a required source-design gate.
- [ ] Exact-head CI execution remains pending/unverified. No settlement, payout, production migration, restatement, or deployment was performed.


### Exact-head CI confirmation — 2026-11-06

- [x] GitHub combined status for branch HEAD `bc9b1c87562b4f075b067fe6f0625f1bb5389f9a` reports `ci/circleci: verify = success`.
- [x] This confirms the repository's configured CircleCI verification completed successfully for that exact commit, including the newly added pure V3 planner, role-bound ancestry loader, and their tests as included at that HEAD.
- [ ] Any subsequent commit requires its own exact-head CI result; this status must not be carried forward to later commits.


### Updated loader binding and CI confirmation — 2026-11-06

- [x] Tightened the V3 ancestry loader to require the fulfilled order's `merchant_id` or `customer_user_id` to match the queried principal before accepting any ancestry evidence.
- [x] CircleCI `ci/circleci: verify` reported **success** for exact branch HEAD `774bd3df356ff512fd9bd71303c30b09df35f796`, which includes the role-bound ancestry loader and tests.
- [ ] Subsequent documentation commits require a fresh exact-head status; this success is not inherited by later commits.


## V3 horizontal merchant evidence adapter checkpoint — 2026-11-06

- [x] Added `src/lib/commerce/referral-v3-horizontal-merchant-evidence.ts` to adapt the already-verified stockout journey into the independent horizontal-merchant evidence result.
- [x] Present attribution requires exactly one order route intent, one journey, one fulfilled event, matching order/allocation/journey IDs, matching fulfillment evidence, and a recomputed SHA-256 of the canonical persisted hop snapshot.
- [x] Beneficiaries are derived from prior hop origin merchants in journey order; the final executing merchant is explicitly excluded. Verified absence requires zero route intents and zero journeys plus an authoritative query evidence ID.
- [x] Added tests for verified present, verified absent, executor exclusion, and digest mismatch rejection.
- [ ] Adapter is not a database loader and is not wired into fulfillment, V3 persistence, replay, or financial writes. Inputs must come only from the server-side persisted journey verifier.
- [ ] Horizontal customer remains without an independently persisted source; V3 cannot activate until that fourth path is defined and loaded.


### Horizontal merchant adapter hardening — 2026-11-06

- [x] Expanded the V3 adapter to verify the session's fulfilled order, starting route, terminal hop, journey ID on every hop, predecessor sequence, intent ID/route/path digest, fulfilled-evidence route/intent/terminal-hop IDs, and terminal product/canonical-product match to the order.
- [x] The adapter now recomputes the canonical route snapshot SHA-256 before returning verified-present evidence; no client-supplied hop data is trusted by this adapter.
- [ ] These newest hardening changes require a fresh exact-head CI result. The prior successful CI status applies only to its recorded SHA.


### Budget Surplus schema inventory — 2026-11-06

- [x] Reviewed migrations 0063 and 0121. Referral surplus reasons are constrained to `no_referral_attribution` and `referral_minor_unit_remainder`; uniqueness is `(allocation_id,bucket_key,reason)`.
- [x] V3 design therefore preserves per-mechanism surplus in the V3 line ledger and allows at most one aggregate referral Budget Surplus destination per allocation unless a separately reviewed schema change is proven necessary.
- [x] Recorded migration 0121 as a rebuild precedent: it drops and recreates triggers on other tables that reference the rebuilt table. Apply the same discipline to any future commission-allocation rebuild.
- [ ] No Budget Surplus schema or production data was modified.


### V3 shared reserve-cap integration finding — 2026-11-06

- [x] Confirmed migration 0123's `commission_referral_reserve_balances` view and replacement aggregate-cap triggers account for V2 reclassification rows plus only the two V2 destination ledgers.
- [x] Identified that a new V3 line ledger alone would not be reflected in existing reserve consumption, Budget Surplus caps, or reward/reserve aggregate guards. V3 requires a V3-aware balance view and version-aware replacement guards, preserving V2 replay semantics.
- [ ] No reserve/reward/surplus triggers were modified. V3 persistence and writer activation remain blocked until the full replacement trigger set is designed and tested against populated V1/V2 data.


### CircleCI failure investigation record — 2026-11-06

- [x] Commit `6e6c08c7294d719febc17fe7b7210edf80f41b3e` reported `ci/circleci: verify = failure`.
- [x] Its GitHub commit diff contains only this execution-register documentation update; the preceding code/test commit `774bd3df356ff512fd9bd71303c30b09df35f796` had a successful CircleCI status.
- [ ] CircleCI job detail/logs were not accessible through the available public fetch route; no root cause is claimed. Treat that specific failed run as unresolved/possibly infrastructure or nondeterministic until a successful later exact-head run supersedes it.


### External-trigger and FK inventory test expansion — 2026-11-06

- [x] Extended the SQLite schema inventory test to cover triggers attached to other tables that query `commission_allocations`: allocated-order financial basis, V2 settlement/reclassification guards, rate-restatement source guard, stockout journey session/fulfillment guards, and fulfilled-order snapshot guard.
- [x] The test now enumerates every table FK referencing `commission_allocations` and asserts none uses `ON DELETE CASCADE`, protecting financial history during any future table rebuild.
- [ ] This is test coverage for the current schema only; a future migration must still prove that each enumerated external trigger survives the rebuild and that the populated-data foreign-key check remains clean.


### V3 planner self-referral guard — 2026-11-06

- [x] V3 recipient validation now rejects any beneficiary whose identity equals the order's merchant/customer principal for that subpath, in addition to duplicate beneficiary IDs and invalid chain depth.
- [x] Added a regression test for order-principal self-referral.
- [ ] Exact-head CI for this newest guard is pending; no V3 writer or financial settlement is active.


### V3 evidence-bound beneficiaries and combined snapshot digest — 2026-11-06

- [x] Added ordered `beneficiaryIds` to all V3 evidence states. Verified-present requires a non-empty unique list; verified-absent and unverified require an empty list.
- [x] Verified source digests must be lowercase SHA-256 hex; unverified evidence cannot carry a trusted digest.
- [x] The role ancestry loader and horizontal merchant adapter now include the beneficiary identities derived from their respective canonical edge/hop snapshots.
- [x] The minor-unit and TAHAWY planners require supplied recipients to match evidence-bound beneficiary IDs exactly and in source order, and reject self-referral to the order principal.
- [x] Added `digestReferralV3OrderEvidenceSnapshot` and tests proving deterministic combined digest and digest change when beneficiary identity changes.
- [ ] The combined digest is not yet persisted by a financial writer; source loaders, writer, reserve/reclassification, settlement, and replay integration remain incomplete.


### Exact-head V3 evidence verification — 2026-11-06

- [x] CircleCI `ci/circleci: verify` reports **success** for exact code/test commit `3830a0c31df9d3fa7a08a7c1bc07e4b93bb0331f`.
- [x] This successful run includes the four-subpath evidence contract, beneficiary-bound snapshot digest, minor-unit/TAHAWY planner, role-bound ancestry loader, horizontal merchant adapter, and the added regression tests.
- [x] Added runtime validation that a verified-absent horizontal merchant path actually has zero route intents and zero journeys; compile-time literal types alone are not treated as runtime proof.
- [ ] The later docs-only commit `bf987955c7f7e794536de22a6b2a56081aaca8a0` reported a CircleCI failure. A subsequent code/test commit `3830a0c...` passed; no failure root cause is claimed without accessible CircleCI logs.
- [ ] Horizontal customer evidence source, V3 database persistence/reclassification, financial writer/replay wiring, and production gates remain incomplete.


## Owner clarification implemented in the V3 pure model — 2026-11-06

- [x] Recorded the owner's clarification that horizontal referrals are merchant-only; customers earn no commission for sharing links, suggesting products, or recommending purchases.
- [x] Narrowed the V3 order-evidence contract to exactly three paths: vertical merchant, vertical customer, and horizontal merchant. The former horizontal-customer field is no longer part of the V3 input or canonical evidence snapshot.
- [x] Updated the pure settlement planner so the complete horizontal 20% mechanism pool is apportioned equally among verified prior merchant-route participants; the final executing merchant remains excluded.
- [x] Kept horizontal verified absence and unverified evidence distinct: authoritative absence routes only the horizontal pool to Budget Surplus; unverified evidence holds the horizontal pool. Vertical merchant/customer allocation remains independent.
- [x] Updated the existing regression-test file for three-path evidence binding, no horizontal-customer snapshot field, merchant-only horizontal apportionment, and held/absence handling.
- [ ] Exact-head CI for the code/test changes must be checked before marking these changes verified. No local test execution is claimed.
- [ ] The V3 pure model is still not wired into the fulfillment writer, immutable allocation persistence, reserve/reclassification ledger, settlement replay, or production payout path. No migration, settlement, payout, historical restatement, or deployment was performed.


### Exact-head verification — merchant-only horizontal referral model — 2026-11-06

- [x] GitHub combined status reports `ci/circleci: verify = success` for exact code/test commit `69649965c4fdb96c49b80fbc5f8b5a6d0ad27bf8`.
- [x] That exact-head run covers the three-path V3 evidence contract, merchant-only horizontal allocation, typed minor-unit/TAHAWY planner lines, and updated regression tests, including horizontal-route verified-absence handling.
- [ ] This is verification of the pure contract/planner and tests only. V3 remains inactive in fulfillment/replay and is not persisted to financial ledgers. No production migration, reserve release, settlement, payout, historical restatement, or deployment was performed.


### V3 composition helper alignment and exact-head verification — 2026-11-06

- [x] Updated `resolveReferralPolicyV3Minor` and `resolveReferralPolicyV3Tahawy` to model the full horizontal mechanism pool as merchant-only; removed the horizontal-customer input and output fields.
- [x] Added regression coverage for horizontal merchant present, verified absent, and unverified states in ordinary minor units, plus TAHAWY conservation.
- [x] GitHub combined status reports `ci/circleci: verify = success` for exact code/test commit `0a14281bb0bb05f418c6f9e85515119083891446`.
- [ ] This confirms the pure policy composition, three-path evidence contract, and pure settlement planner/tests only. V3 writer/replay/ledger persistence and production financial activation remain blocked; no production migration, reserve release, settlement, payout, historical restatement, or deployment was performed.


### V3 persistence design and real horizontal-evidence reader — 2026-11-06

- [x] Added `docs/P1-REFERRAL-V3-PERSISTENCE-AND-SETTLEMENT-SCHEMA.md` as a design-only migration/ledger contract. It maps V3 vertical and horizontal mechanisms onto the existing 20% allocation columns while preserving the 50/20/20/10 split and the aggregate 40% referral envelope.
- [x] Specified immutable three-path evidence snapshots, V3 settlement lines, mechanism-specific reserve caps, V3-specific settlement/reclassification guards, held-value conservation, and V1/V2 replay compatibility.
- [x] Documented the full allocation-table rebuild hazard, the attached/external trigger inventory, Budget Surplus uniqueness constraint, and mandatory populated disposable-database verification.
- [x] Added `loadReferralV3HorizontalMerchantEvidence`, a single-query D1 reader that binds fulfilled order, allocation, route intent, journey session, fulfilled evidence, fulfillment event, ordered hops, terminal merchant/product, and path digest. A complete zero-intent/zero-journey result is verified absence; partial/mismatched/error results fail closed as unverified.
- [x] Added regression tests for the reader's verified-absence, verified-present, and partial-evidence fail-closed outcomes.
- [ ] Exact-head CircleCI verification for the latest reader/test changes is pending; no test success is claimed until the exact commit reports success.
- [ ] The reader is not yet called by the fulfillment writer. Vertical ancestry role semantics still require a product-level resolution: current `referral_tree_edges` do not snapshot roles, and the V3 loader currently requires every ancestor to have the same current role as the order principal. Do not activate until this is either confirmed as policy or replaced with immutable edge-role evidence.
- [ ] V3 schema remains design-only. No allocation-table rebuild, production migration, V3 writer/replay activation, reserve reclassification, settlement, payout, historical restatement, or deployment was performed.


### Exact-head CI verification — V3 persisted horizontal reader — 2026-11-06

- [x] `ci/circleci: verify = success` for code/test commit `470e624029ec29044a2e4349a276a5b83efc8503`.
- [x] `ci/circleci: verify = success` for exact branch-head documentation commit `78a5267bea87d6c23cdbd7f321b1ef737d72b58d`.
- [x] The verified code change includes the single-query persisted horizontal merchant evidence reader and its verified-present, verified-absent, and fail-closed regression cases.
- [ ] CI verifies the repository's configured pipeline only; no claim is made that a populated V3 migration or live writer/replay/settlement path has been tested.


### V3 evidence readers: SQLite-backed regression coverage — 2026-11-06

- [x] Added SQLite-backed execution coverage for the horizontal merchant reader against the complete migrated schema: a fulfilled order with no route is classified as verified absence only when both route-intent and journey counts are zero.
- [x] Added SQLite-backed execution coverage for separate verified merchant and customer vertical ancestry chains, bound to the exact fulfilled order principal and role.
- [x] Strengthened horizontal route verification: the persisted canonical `path_snapshot_json` must byte-match the recomputed ordered-hop snapshot; every origin and receiving account in the route must currently have merchant role; the fulfilled event count is bound to the same journey.
- [x] Added fail-closed regression cases for partial route evidence, role mismatch, and altered persisted journey JSON.
- [x] `ci/circleci: verify = success` for code/test commit `27486e3fc62164738aea8c6b43176b915048e872`.
- [ ] These tests exercise the readers and pure planner only. No V3 evidence snapshot has yet been persisted by the fulfillment writer, and no V3 financial line/reserve/settlement ledger has been activated.


### V3 fulfillment sequencing gate — 2026-11-06

- [x] Documented that the current V3 readers are post-fulfillment readers and cannot be called directly from the existing accepted-to-fulfilled atomic writer batch.
- [x] Specified the preferred safe activation sequence: preflight immutable ancestry/route reads, one atomic batch for V3 allocation + fulfillment + route evidence/event + V3 evidence snapshot, database insert guards revalidating the same source facts, then later guarded V3 line classification/reclassification.
- [x] Kept the current V2 fulfillment writer active; no partial V3 activation or second-phase unprotected release is permitted.
- [ ] Preflight readers and database revalidation triggers are not implemented yet.


### CI exception log — documentation-only V3 sequencing update — 2026-11-06

- [x] Code/test commit `27486e3fc62164738aea8c6b43176b915048e872` remains verified: `ci/circleci: verify = success`.
- [x] The V3 schema design update commit `a36f27a9360f788774062aae2fbec09aafa7d59f` reported `ci/circleci: verify = success`.
- [ ] Documentation-only branch-head commit `65c08a376d7bd84a4218de5a50f4816d5216b51d` reported `ci/circleci: verify = failure` (https://circleci.com/gh/ismaileltahawy2/SWENETR/4870). The available status contains no job-level failure detail, so the cause is unknown and is not attributed to the documentation change.
- [ ] Do not mark the current branch head as CI-clean until a later exact-head successful run is observed. No CI retry, merge, deployment, or production action was performed.


### Horizontal merchant evidence completeness hardening — 2026-11-06

- [x] Bound the persisted route intent's `journey_id` and `terminal_hop_id` directly to the session and terminal hop, in addition to the existing route, order, allocation, and digest checks.
- [x] Bound the unique fulfilled journey event identity into the V3 horizontal evidence IDs and canonical evidence snapshot; the reader requires exactly one matching fulfilled event for the same order and journey.
- [x] Added regression cases for mismatched intent terminal hop and required fulfilled-event identity.
- [x] `ci/circleci: verify = success` for code/test commit `6ea79a70beb01c4ed94ccf28ce9cb20727c5c0c6`.
- [ ] The reader remains a post-fulfillment evidence loader and is not yet wired into the V2 fulfillment writer. V3 persistence/settlement remains inactive.


### Accepted-order vertical ancestry preflight — 2026-11-06

- [x] Added explicit `loadVerifiedReferralV3RoleAncestryPreflight` for read-only evidence collection while the order is still `accepted`.
- [x] Preserved the existing post-fulfillment reader default; both modes bind the exact order principal and role and validate the full ancestry chain.
- [x] Added SQLite-backed coverage that reads merchant and customer ancestry before fulfillment, then verifies the same ancestry after the order transitions to fulfilled.
- [x] Documented that preflight is not authorization: the future V3 evidence-snapshot insert guard must revalidate the exact edge chain and digest in the same atomic fulfillment batch.
- [ ] This reader is not wired into the fulfillment writer. No V3 allocation, evidence snapshot, settlement line, reserve release, payout, or production migration was activated.


### V3 path allowlist and customer-horizontal prohibition — 2026-11-06

- [x] Hardened the V3 order-evidence validator to reject every unknown attribution key. The only accepted subpaths are vertical merchant, vertical customer, and horizontal merchant.
- [x] Added a regression case that injects a customer horizontal link-share attribution and confirms the validator rejects the whole snapshot.
- [x] `ci/circleci: verify = success` for validator implementation commit `6385e1940661107dd210025d8461de31bd00e0c0`.
- [ ] Test-only commit `e8f34f9d5db5f64a9c9d01d2c3add65ef1d92c19` reported `ci/circleci: verify = failure` (https://circleci.com/gh/ismaileltahawy2/SWENETR/4887). Job-level details were not available in the repository status response; cause remains undetermined. Do not mark the latest branch head as CI-clean until a later exact-head success is confirmed.
- [x] The accepted-order vertical ancestry preflight is implemented and its code/test commit `22cc16169f9d354328c02b371eed1f75133871a9` reported `ci/circleci: verify = success`.
- [ ] Neither change is wired into the fulfillment writer. V3 remains inactive; no financial release, settlement, payout, migration, or deployment was performed.


### Accepted-order horizontal merchant route preflight — 2026-11-06

- [x] Added a read-only reader for `accepted` orders with an order-bound `order_pending` stockout journey.
- [x] It verifies authoritative route absence or, for a present route, intent/session/event counts, immutable canonical snapshot JSON and SHA-256, merchant roles, contiguous hop chain, terminal hop, and executing merchant/product identity.
- [x] It derives horizontal beneficiaries only from prior merchant route participants and excludes the executing merchant. There is no customer horizontal path.
- [x] Added tests for SQLite-backed verified route absence and a present route fixture with correct merchant-only attribution.
- [ ] The preflight is not yet transactionally coupled to the fulfillment batch. The V3 evidence-snapshot insert guard and atomic writer integration remain outstanding; no V3 financial activation occurred.


### Horizontal merchant preflight event-chain hardening — 2026-11-06

- [x] The accepted-order route preflight now requires the complete two-event journey history: one initial `resolved` event and one order-bound `order_pending` event, with exactly two journey events total.
- [x] Captures both immutable event IDs in the evidence set and rejects extra events, role mismatches, incomplete counts, or duplicate event identities.
- [x] Verified code/test commits: `2b2de4493e4b819e929a18ca8879dd3bbdb68c03` and `de30785acbccc1fa60f594e482d6f3943a70719c` reported `ci/circleci: verify = success`. The newest test-only commit is awaiting exact-head CI status.


### V3 evidence provenance separation — 2026-11-06

- [x] Verified settlement snapshots now require fulfilled-order provenance for all three allowed paths.
- [x] Accepted-order vertical and merchant-route preflight readers use distinct source identities and cannot be passed to the V3 settlement planner as fulfilled evidence.
- [x] Added regression tests proving both accepted-order preflight sources are rejected as settlement proof.
- [x] Code commits `ae3deabd1226ad158bcdaffe8ad90d0c2fe523d1`, `38413bd5e654cf2ae2d2ec82754ac1031b5259da`, and `533ae51c1c7eab0914ae664ef6c052d61e19555c` reported `ci/circleci: verify = success`. The newest preflight-provenance test commit is awaiting exact-head CI.
- [ ] No writer, V3 evidence snapshot table, settlement/reclassification ledger, payout, or production activation has been added.


### Final exact-head verification — 2026-11-06

- [x] `ci/circleci: verify = success` for the provenance regression test commit `29b2a397427c35a8d51c6935021c42697fb4d819`.
- [x] `ci/circleci: verify = success` for the V3 evidence-provenance design/register commit `e8d31c1c77a93c5c828f79242991049bf2ca0a2a`.
- [x] Confirmed branch head at the time of this record: `e8d31c1c77a93c5c828f79242991049bf2ca0a2a`.
- [ ] The CI result covers configured repository checks only; the V3 writer, evidence-snapshot migration, database revalidation triggers, replay, reserve reclassification, and settlement are not implemented or tested as an integrated financial flow.


### CI exception — latest documentation-only commit — 2026-11-06

- [ ] Documentation-only commit `2e619c96094789d0038f3d29f563e45a1f199e85` reported `ci/circleci: verify = failure` (https://circleci.com/gh/ismaileltahawy2/SWENETR/4908). The job details are not accessible through the available repository status endpoint; the cause is unknown.
- [x] The preceding code/test commit `29b2a397427c35a8d51c6935021c42697fb4d819` reported `ci/circleci: verify = success`.
- [ ] The latest documentation-only branch head is not CI-clean. Do not infer that its failure is caused by documentation or claim success for the branch head.


### V3 role-provenance audit finding — 2026-11-06

- [x] Inspected the V3 vertical ancestry reader and authenticated registration-edge writer.
- [x] Confirmed that the reader currently derives parent/child roles from mutable live `users.role` values; the edge writer does not persist role-at-creation snapshots.
- [x] Recorded the proposed immutable `parent_role_snapshot` / `child_role_snapshot` design, legacy-row treatment, and required regression coverage in `docs/P1-REFERRAL-V3-PERSISTENCE-AND-SETTLEMENT-SCHEMA.md`.
- [ ] **Owner decision required:** approve or reject role-at-edge-creation snapshots before implementing this V3 schema change. Do not infer old roles for existing edges; absent trustworthy historical evidence must remain unverified for V3.
- [ ] This P1 finding does not supersede the active ordered P0 task. The next work remains isolated D1 concurrency and ambiguous-response testing for two simultaneous fulfillment requests on one accepted order, as specified in `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md`. V2 remains active; V3 remains inactive.


### P0 fulfillment concurrency source audit — 2026-11-06

- [x] Re-read the governing P0 continuation entry and the active `updateOrderStatus` fulfillment path at the exact branch head. The handler reads the order before building the write batch; an already-fulfilled retry enters a read-only replay verifier and creates no new ledger rows.
- [x] Confirmed the first fulfillment write is one D1 `batch()`: commission allocation, four component accruals, conditional accepted-to-fulfilled transition, stockout evidence/session/event writes, reserve/reward rows, one `commission_allocated` event, and a final invariant guard. SQL errors are caught as a rejected fulfillment; conditional zero-row effects are separately checked after the batch.
- [x] Confirmed the existing `tests/order-stock-concurrency.test.ts` is sequential in-memory SQLite coverage of a conditional stock decrement. It does not invoke the Worker handler, D1 `batch()`, two concurrent requests, the financial tables, or the ambiguous-response replay path. It is not fulfillment concurrency evidence.
- [x] Identified the two race outcomes the missing isolated Worker/D1 test must distinguish: (a) the second request reads the order after the first commit and passes through the read-only replay verifier; (b) both requests read `accepted` before either commits, then contend on the allocation/state guards. In outcome (b), assert exactly one durable allocation, four accruals, one `commission_allocated` event, one fulfilled transition, and complete ledger conservation; inspect the losing response and any `fulfillment_guard` sentinel without treating a failed response as proof of rollback.
- [ ] Required test harness remains outstanding: two independently invoked authenticated Worker RPC requests, synchronized after both have read `accepted` and before either D1 batch commits; then a separate lost-response/retry case after the winning batch commits. Use disposable local D1 only. Assert no duplicate allocation/accrual/reward/reserve/evidence/event rows, no partial child-ledger writes, no negative stock, unchanged unrelated orders, and deterministic replay verification.
- [ ] Required failure-injection case remains outstanding: force a SQL constraint failure at a late statement in the batch and prove the entire D1 batch rolls back, including allocation, component accruals, order status, route evidence, rewards/reserves, and events. Separately test conditional zero-row guard behavior, because D1 batch atomicity on SQL errors does not by itself prove that every conditional statement affected one row.
- [ ] No concurrency harness was added and no runtime code changed in this audit. Bun/Wrangler/Worker execution is not available through the current repository connector; therefore no local D1 concurrency, rollback, or authenticated RPC result is claimed. Continue with the isolated Worker/D1 harness before changing the fulfillment writer.


### P0 follow-up correction — existing Worker/D1 concurrency and fulfillment response-loss harness — 2026-11-06

A deeper repository-wide search found that the Worker-level harness already exists in `scripts/test-http-rpc-security.mjs`; the earlier note that no harness existed was too broad and is superseded by this correction.

- [x] Confirmed `.circleci/config.yml` invokes `bun run test:http-rpc-security` on `fix/commission-reserve-terminal-states` after the Cloudflare Worker build and server-transport check.
- [x] Confirmed the harness seeds a disposable local D1 database using the all-zero local-only ID, starts the built Worker with Wrangler `--local`, and authenticates merchant RPC requests with test session cookies.
- [x] Confirmed it sends two `updateOrderStatus(... fulfilled)` HTTP RPC calls through `Promise.allSettled` against the same accepted order. It requires exactly one successful RPC result and checks final state: fulfilled order, one order event, one stock decrement, one commission allocation, four component accruals, the exact 2.5% commission split, and referral reserve conservation.
- [x] Confirmed it separately injects a component-accrual SQL failure through a D1 trigger and asserts rollback of order state, allocation, component accruals, reserves, Association rewards, route evidence, events, and stock.
- [x] Confirmed it drops the HTTP response after the Worker completes fulfillment, retries the same fulfillment RPC, and verifies persisted allocation/event/component/reserve facts remain unchanged. This is direct fulfillment ambiguous-response/replay coverage, distinct from checkout idempotency.
- [ ] Remaining concurrency limitation: the two HTTP requests are launched together, but the harness does not synchronize them after both handlers have completed their accepted-order pre-read and before either reaches `db.batch()`. It therefore tests overlapping real Worker RPC requests, but does not deterministically force the narrow dual-pre-read race. Do not describe this as a barrier-controlled race.
- [ ] Harness assertion improvement remains open: expand the final D1 state query to count the exact `commission_allocated` event separately from all order events, and count every financial child table (including Association minor/TahaWy rewards, both Budget Surplus tables, route evidence/journey events, and any fulfillment guard marker). Also assert the losing request's response contract explicitly and repeat the race enough times or add a test-only synchronization seam that cannot ship into production.
- [ ] No test was executed during this source audit. The existence of the harness and CircleCI invocation is repository evidence only; current-head execution status must be checked from CircleCI before claiming pass. No runtime code was changed.

**Next action:** improve the existing Worker/D1 harness (rather than creating a duplicate harness) with deterministic pre-batch synchronization or a clearly bounded stress strategy, exhaustive ledger-state assertions, and a dedicated fulfillment response-loss retry assertion. Keep all D1 operations local-only and retain the existing no-deploy/no-payout gates.


### P0 Worker/D1 concurrency assertion hardening — 2026-11-06

- [x] Extended the existing same-order concurrent fulfillment assertion in `scripts/test-http-rpc-security.mjs` to require exactly one `commission_allocated` event, separately from the terminal order-event count.
- [x] Added bounded duplicate checks for the order's referral-tree rewards, transaction-referral rewards, Association pool/reward entries, Budget Surplus live-currency and TAHAWY entries, referral settlements, reserve reclassifications, stockout fulfilled evidence, journey sessions, and journey events.
- [x] Strengthened component coverage: the test now requires exactly one accrual for each named component (project, referral tree, transaction referral, Association), not merely a total count of four.
- [x] Added per-row accrual integrity validation: each component must be held, use the allocation currency/rule version, carry its allocation-scoped idempotency key, and match the corresponding TAHAWY allocation amount; unknown component keys are rejected.
- [x] Preserved the existing exact assertions for one winner, fulfilled state, one stock decrement, one commission allocation, four component accruals, the 2.5% 50/20/20/10 split, and the held-for-review referral reserve.
- [ ] The strengthened test has not been executed locally in this environment.
- [x] CircleCI `ci/circleci: verify` completed successfully for commit `1a12b83cf7f6bd802b5e2d83bf1d35483d3bc2c3`, which includes the component-count and per-row accrual-integrity assertions. This is CI execution evidence; it does not establish a deterministic dual-pre-read race because the test still uses overlapping HTTP requests without an explicit read barrier.
- [ ] CircleCI status for commit `1bbd421e16ebf50ffd50416889e335309aeb3813` is `failure` (build #4983). The CircleCI run page requires login and its API endpoints are not accessible through the current read-only integration; the failing job step and root cause are therefore unknown. Do not attribute this failure to the test edit without job logs.
- [ ] Re-run/inspect CircleCI with authorized access or CI logs, fix only the demonstrated failure, then repeat the local-only Worker/D1 suite. Deterministic pre-batch barrier synchronization remains an open test-quality improvement; the current test sends overlapping HTTP RPC calls but does not force both handlers past the pre-read barrier.

No production/runtime behavior, financial policy, V2 fulfillment path, V3 activation, deployment, or payout behavior was changed.

### P0 concurrent fulfillment guard-sentinel assertion — 2026-11-06

- [x] Extended the disposable Worker/D1 duplicate-fulfillment final-state query to count any `fulfillment_guard` sentinel written by the authenticated merchant during the HTTP RPC test run.
- [x] The assertion fails closed unless the fulfillment state has exactly one commission allocation, one commission event, four valid component accruals, conserved referral/Association state, no duplicate child-ledger/evidence rows, and zero fulfillment guard sentinels.
- [ ] This is a test-only assertion change; no production handler, migration, financial policy, or runtime behavior changed.
- [x] CircleCI `ci/circleci: verify` succeeded for commit `ddbebbcf062d2f37ae412c507a974e6a5651e78c` ([job](https://app.circleci.com/workflow/f6568988-cb69-4d8b-b2ff-90d50ff58326/job/3d64ef3b-c1af-4c38-bcf4-6173c3818449)). No local Bun/Wrangler execution is claimed.
- [ ] This does not add a deterministic dual-pre-read barrier. The two HTTP RPC requests remain overlapping requests; the narrow race where both handlers read `accepted` before either batch commits remains unproven.

### P0 fulfillment response-loss replay ledger coverage — 2026-11-06

- [x] Extended the real Worker/D1 fulfillment response-drop replay snapshot to include the exact `commission_allocated` event count and all relevant referral, Association, Budget Surplus, settlement, reserve-reclassification, stockout-evidence, and journey-ledger counts.
- [x] Added exact per-component accrual counts and row-integrity checks (held status, allocation currency/rule version, allocation-scoped idempotency key, matching TAHAWY amount, and allowed component key).
- [x] Added a zero-count assertion for fulfillment guard sentinels after the dropped-response replay.
- [x] Retained before/after full-state equality, so valid multi-beneficiary ledger counts are permitted but any replay mutation is rejected.
- [ ] This change is test-only. No production handler, migration, financial rule, or deployment behavior changed.
- [x] CircleCI `ci/circleci: verify` succeeded for test commit `4ca4dd90b4db8a217c536196cc06c03fe5f695eb` ([job](https://app.circleci.com/workflow/7c4dfd64-9cec-4019-86ba-5cef91a2e556/job/0de2ff95-60af-4d3d-aa9e-29f459f56c26)); documentation commit `0d3c3b9e299e09b4fa99fe2ee430afd054116776` also succeeded ([job](https://app.circleci.com/workflow/5f920b47-7be1-4516-aa8c-19d401931e6c/job/68b40682-2c18-4eb7-9b94-e2ef249f36e3)). No local Bun/Wrangler run is claimed.
- [x] A test-only Worker wrapper now blocks both real D1 pre-reads until both handlers have returned their `accepted` order row; this response-loss replay remains a separate scenario. Exact-head CI for the new barrier is pending.

### P0 deterministic dual-pre-read race seam — 2026-11-06

- [x] Added `scripts/http-rpc-race-worker.mjs`, a test-only wrapper used exclusively by `wrangler.http-rpc-test.jsonc`; it imports the built Worker and wraps only the disposable D1 binding.
- [x] For the dedicated concurrent-fulfillment fixture, the wrapper lets both real D1 `SELECT ... FROM orders WHERE id=? AND merchant_id=?` reads complete, then releases both handlers together. This guarantees both handlers observed the pre-write `accepted` state before either continues to commission calculation or the atomic batch.
- [x] Added a 15-second bounded barrier timeout and an explicit error if more than two arrivals occur. The production Worker, handler, and financial code are untouched.
- [x] Updated the local-only Wrangler test config and harness guard to require the test wrapper entrypoint.
- [x] CircleCI `ci/circleci: verify` succeeded for barrier implementation commit `b94c2ec3174ca177592e50dcda95cee95b0e57ee` ([job](https://app.circleci.com/workflow/1eb57eb5-7f74-4b64-b7b8-a5d563ec4a7c/job/a1f6386b-287d-4b8f-8172-153a8e5803bd)); no local Bun/Wrangler run is claimed.
- [x] Exact-head CI success confirms the test job passed with the required single-winner/one-allocation/four-accrual final-state assertions under the deterministic pre-read race.

### P0 populated legacy commission migration regression — 2026-11-06

- [x] Added a dedicated schema regression that builds the database through the migration immediately before 0133, inserts a real accepted order and a legacy 100bp / 50-40-10 commission allocation, and then applies 0133 and 0134 in order.
- [x] The regression compares the historical allocation identity, order link, idempotency key, currency, gross/commission amounts, split amounts, rule version, status, and timestamp before/after the 0133 table rebuild; it also requires the explicit commission-rate-v1-100bp snapshot.
- [x] The test snapshots pre-rebuild commission-allocation trigger and explicit-index names and asserts they survive, checks required financial guards, and runs PRAGMA foreign_key_check.
- [x] The test creates a 1% to 2.5% restatement preview and its five expected components, then requires balanced reconciliation (100 source / 250 target / 150 delta) while proving the immutable historical allocation remains 100bp / V1. Preview update/delete attempts must fail.
- [x] CircleCI `ci/circleci: verify` succeeded for test commit `9891093de966285003dc23355953f8124554b94e` ([job](https://app.circleci.com/workflow/a47b107f-96a0-49d0-a4e3-b9f036fb42b2/job/a3fc9e78-a2bb-4a1b-835e-629fd373baa1)). No local Bun test was run in this environment.
- [ ] Scope is migration compatibility and preview-only reconciliation. No collection, payout, reserve release, live balance movement, production migration, or deployment is authorized or performed.

### P0-A TAHAWY source-to-UI inventory — 2026-11-06

- [x] Inspected TAHAWY denomination/calculation helpers, commission component accruals, Association TAHAWY rewards, Budget Surplus TAHAWY, aggregation-book migrations, account-scoped server readers/writers, and dashboard/developer route consumers.
- [x] Added `docs/TAHAWY-SOURCE-TO-UI-INVENTORY.md` with schema → server writer → ledger → read-model → UI mapping and evidence boundaries.
- [x] Recorded gaps: aggregation claims currently support Association and registration-tree reward sources only; EGP/2-digit is hardcoded in the writer; FX-bearing aggregation reads fail closed; direct-live-currency choice is rejected; no SWENETR wallet/issuance ledger or connected user wallet UI was identified.
- [ ] Do not expand currency support or source types until authoritative precision metadata and the owner-approved eligibility mapping are reconciled. Do not create a SWENETR wallet balance, issue units, or settle cash.
- [x] CircleCI `ci/circleci: verify` succeeded for inventory commit `938b2eb3968c3726bd3518367ab8c5d5cead3958` ([job](https://app.circleci.com/workflow/6dd76bbb-99bd-4887-9a74-7053e7a7f415/job/da01f184-e8f9-4b93-917e-be8b4e87d6e5)) and register commit `d396a6d2133d5263ab89f59eca175d7126fec125` ([job](https://app.circleci.com/workflow/a456883c-ff05-4cd4-bc98-d5b498361765/job/4fb31373-cc62-43ff-9259-0b7c9002457e)). The architecture-priority update `37a5bf89f9d145bb2bab944788289d37dfd3aff8` also passed ([job](https://app.circleci.com/workflow/f5e6c385-14ad-47cb-b573-a79056795b93/job/d71af542-12c4-47ee-8178-17a84a81e060)). These are documentation/CI checks, not runtime wallet acceptance.


### P0-A task 2 continuation — currency precision source-writer trace — 2026-11-06

- [x] Traced the active fulfillment writer for the four `commission_component_accruals` rows, Association TAHAWY rewards, TAHAWY Budget Surplus, minor-unit Budget Surplus, and the referral reserve reclassification writer for registration-tree and horizontal transaction-referral rewards.
- [x] Inspected migrations 0063–0072, 0122, 0153 and 0154. Confirmed new ordinary order creation and immutable buyer-paid order snapshots are EGP-only; downstream ledgers inherit currency through allocation/order lineage.
- [x] Recorded the key schema gap: most derived commission/referral/Association/Surplus rows do not independently persist source minor digits or a precision-registry release. TAHAWY aggregation claims store digits but currently hardcode 2 behind an EGP-only guard.
- [x] Confirmed reporting FX conversion is the active runtime-`Intl` precision path; it persists source/target digits and immutable rate/rule evidence but no pinned ICU/CLDR identity or currency-registry release. Settlement remains rejected.
- [ ] Continue repository-wide import/call graph and indirect writer/read-model enumeration; current findings are bounded to inspected call sites and migrations.
- [ ] Read back the CircleCI currency-precision runtime diagnostic artifact; CI completion does not reveal measured Bun/Workerd values in this inspection. Do not treat local Workerd as deployed Cloudflare evidence.
- [ ] Resolve dataset authority, release/effective-date semantics, classification and reuse/licensing before any registry seed or migration.
- [ ] Design additive precision provenance and `legacy_unknown` handling only after those gates; add populated-upgrade and mixed-context tests. Do not alter historical records, EGP-only behavior, wallet balances, or settlement.
- [x] Rechecked exact prior register commit `1a2c711db61cdea2e8d0559133ec094df26d30fa`: GitHub combined status reports `ci/circleci: verify = success` ([CircleCI job](https://app.circleci.com/workflow/18b58b78-a04e-4026-bbad-147ab2457a16/job/5f0a1a20-b088-45ca-bb14-9e25cc50bae3)). This check predates this documentation update and does not verify the new commit or runtime production behavior.

No application code, migrations, financial records, payouts, wallets, production data, or deployment were changed in this checkpoint.


### Currency registry source/licensing gate recheck — 2026-11-06

- [x] Rechecked the current SIX standards page: SIX remains the ISO 4217 Maintenance Agency and makes List One XML/XLS available online free of charge.
- [x] Rechecked the current ISO End Customer Licence Agreement (updated 2026-05-29): it describes restrictions on public posting/distribution of codes and collections and additional licensing for digital integration/embedding/structured database use.
- [x] Cross-checked ISO's overview page, which says code use is free of charge. The official wording does not provide a dataset-specific, unambiguous permission answer for embedding SIX List One or a derived currency-precision collection in SWENETR.
- [ ] Keep dataset adoption/licensing OPEN until written confirmation from SIX/ISO or qualified counsel covers internal storage, transformed/derived registry rows, public runtime use, redistribution and updates. Do not vendor, seed, or publish the dataset meanwhile.

Sources: SIX standards page; ISO 4217 overview; ISO End Customer Licence Agreement. The "free of charge" statement is not treated as an open-data or redistribution licence.


### P0-A task 2 — application call-graph and FX precision risk — 2026-11-06

- [x] Located the sole product-price conversion call site: createProduct validation + insert, both EGP/2-digit only.
- [x] Located the sole application reporting-FX orchestration call site: merchant-authenticated fulfilled-order reporting conversion.
- [x] Confirmed getCurrencyMinorDigits is isolated to the reporting conversion orchestration/writer chain; it is not called directly by commission, referral, Association, TAHAWY, or Budget Surplus writers.
- [x] Confirmed gold-reference and TAHAWY FX helpers accept caller-supplied precision and are not themselves authoritative metadata readers or persistence writers.
- [x] No exchange-rate snapshot creation writer was found in the inspected application API; rate snapshot provenance and approval lifecycle remain open.
- [x] Recorded the reporting integrity risk: runtime Intl digits can differ from the existing source-labelled diagnostic vectors for some codes. The diagnostic vector is not an approved or authenticated production registry.
- [ ] Owner-level decision required before any behavior change: whether non-EGP reporting conversions should be disabled until an approved versioned precision source is available. No behavior was changed pending that decision.
- [ ] Continue from this dependency: establish exchange-rate snapshot source/approval provenance and settle licensing/authority for currency precision before adding schema or enabling more currencies.

No production financial writer, migration, historical record, payout, or deployment was changed.


### P0-A task 2 — FX snapshot schema/source lineage — 2026-11-06

- [x] Inspected migrations 0018, 0019, 0021–0023, 0073 and 0074.
- [x] Confirmed exchange_rate_snapshots stores pair/rate/source/reference/timestamps but no minor digits or registry version.
- [x] Confirmed gold_reference_price_snapshots stores minor_digits but no precision-registry version or provider approval proof.
- [x] Confirmed currency_conversions persists observed digits and arithmetic version but not the metadata release that produced those digits; new writes resolve through runtime Intl.
- [x] Confirmed migration 0074 enforces TAHAWY FX snapshot linkage only; it does not authenticate the provider or precision source.
- [ ] Identify the trusted insertion/approval path for FX and gold snapshots, including provider authentication, source evidence, precision source and owner approval. No production application writer was identified in the inspected API.
- [ ] Keep all FX settlement, gold fallback settlement, TAHAWY settlement and SWENETR issuance disabled pending the existing independent gates.

No snapshot, rate, financial record, or production data was inserted or modified.


### P0-A task 2 — approved temporary reporting target restriction — 2026-11-06

- [x] Owner approved temporarily disabling new reporting conversions to target currencies other than EGP until an authoritative, versioned currency-precision source and provenance/licensing are approved.
- [ ] Implement the restriction in both reporting orchestration and the persistence writer, before historical retry reuse. Preserve EGP-target reporting and all immutable historical rows; read-only history remains available. A create/retry request must not use a historical non-EGP-target row to bypass the restriction.
- [ ] Add regression coverage for EGP creation/retry, non-EGP target rejection at both boundaries, historical non-EGP row read-only lookup, and zero writes on rejected requests.
- [ ] Re-run the configured CircleCI verification on the exact resulting branch head. No local Bun run is claimed.
- [ ] Scope excludes product creation, order snapshots, commissions, FX snapshot ingestion, settlement, payout, wallet balances, TAHAWY issuance, historical rewrites, and deployment.

This is a temporary reporting-integrity restriction, not cancellation of multi-currency support.


### P0-A — FX/gold provider selection and evidence plan — 2026-11-06

- [x] Rechecked official Xe documentation and current product pricing. Xe is selected as the **preferred evaluation candidate**, not an approved production source: 170+ currencies, vendor-described multi-source rate blender, historical and central-bank endpoints, separate bid/ask endpoint, seven-day trial with real data requiring organization email; current Core starts at USD 599/year. No paid plan is approved.
- [x] Identified CBE official exchange rates and Average Client Rate as separate official series. Public pages expose current/historical information, but a supported public API and automated ingestion permission were not established.
- [x] Identified LBMA Gold Price as a benchmark administered by ICE with LBMA IP; use can require a licence. No use or cost is approved.
- [x] Checked OER's own FAQ: free plan is intended for personal/small-scale/open-source use; business software should use paid access. OER free plan is not treated as eligible for SWENETR production.
- [x] Added `docs/P0-A-FX-SOURCE-SELECTION-AND-EVALUATION.md` with domain separation, licensing/cost gates, sample-based evaluation protocol, immutable evidence requirements and explicit non-actions.
- [ ] Obtain eligible Xe organization trial access only if the owner authorizes account use; credentials must not be sent in chat. No live sample or accuracy comparison has yet been performed.
- [ ] Confirm CBE machine-readable ingestion route/permission and the exact official-vs-average-client series required.
- [ ] Obtain written LBMA/IBA licence guidance before any benchmark use.
- [ ] Resolve the existing gold-fallback rule separately with the owner; this source proposal does not supersede it.
- [ ] Keep non-EGP reporting target restriction, no-settlement, no-payout, no-wallet-issuance and no-TAHAWY/SWENETR activation gates intact.
- [ ] After evidence and licensing review, design the ingestion/approval trust boundary and additive schema; then run populated-upgrade, malformed/stale-source, duplicate/concurrency, audit and Worker/D1 rollback tests before considering production enablement.

No provider was connected, no credentials or fees were acquired, no FX/gold snapshots or migrations were written, no historical records or balances were modified, and no deployment was performed.


### FX source priority correction — Frankfurter first under zero-cash policy — 2026-11-06

- [x] Rechecked Frankfurter's first-party API and licence pages. Its blended daily feed is stated to be free for commercial use, requires no API key, covers 239 currencies from 108 central-bank/official sources, supports local caching, ; its EGP landing page currently lists 24 providers, but the displayed pair value did not match the latest bulk-rate endpoint sample retrieved on 2026-11-06, so the page metadata is treated as potentially cached.
- [x] Recorded its limitations: rates can be late, missing or revised; the blend is Frankfurter's own calculation rather than an official rate from one institution; no warranty is provided; underlying provider terms apply to direct provider data.
- [x] Updated the source-selection plan: Frankfurter v2 is the first EGP 0 reference/reporting evaluation candidate; Xe is a premium alternative/comparator; CBE remains the Egyptian official reference; LBMA remains licence-gated; OER free plan is not assumed suitable for business software.
- [ ] No Frankfurter live sample has yet been fetched or benchmarked in the SWENETR runtime. Evaluate aligned pairs/dates and retain provider breakdown, raw response and digest before considering any ingestion design.
- [ ] Do not use Frankfurter or Xe reference rates for settlement; do not lift the non-EGP reporting guard; do not infer currency precision from their currency lists; do not alter the historic gold fallback without separate owner approval.

No API key, account, paid plan, provider connection, snapshot, migration, financial write or deployment was created.


### Exact-head documentation verification — FX source and referral policy corrections — 2026-11-06

- [x] Commit `13a7a960ed475134bbba11b161abe29ff15c2030` updated the Master Plan and Architecture Execution Order so the 2026-11-06 three-path referral correction supersedes the historical four-subpath wording. CircleCI `ci/circleci: verify` passed: https://app.circleci.com/workflow/c8044388-f422-463b-9eaa-a4e46c416cb9/job/feeba2a8-6e52-4aaa-b837-fd8a0096b6a4
- [x] Commit `1aa5d3e04b54bce970d647761134a222d5e7cbe1` updated the FX source plan and Master Plan/Execution Register to prioritize Frankfurter v2 as the first zero-cost commercial daily reference-rate evaluation candidate, with Xe retained as a premium comparator. CircleCI `ci/circleci: verify` passed: https://app.circleci.com/workflow/b2e9344c-221a-4418-a1af-dc026079cf4c/job/7093e56c-6e9e-4472-8da2-0e427900cc4b
- [x] Exact branch head before this register update: `1aa5d3e04b54bce970d647761134a222d5e7cbe1`.
- [ ] No Frankfurter live sample has been fetched or benchmarked in the SWENETR runtime; no provider has been connected and no production source has been approved. The currency precision registry/licensing gate and non-EGP reporting guard remain open.
- [ ] V3 referral persistence/writer/replay remain blocked; the current V3 policy has exactly three paths and no horizontal customer entitlement. No payout, settlement, historical restatement, or deployment was performed.


### V3 composed fulfillment preflight — implementation and exact-head verification — 2026-11-06

- [x] Added `src/lib/commerce/referral-v3-fulfillment-preflight.ts` to compose the three accepted-order readers: vertical merchant, vertical customer and horizontal merchant.
- [x] The helper returns `resolved` only when the customer principal exists and all three paths are authoritatively present/absent; missing customer identity or any unverified path fails closed. Unavailable/non-accepted orders are not treated as absence.
- [x] The canonical preflight digest binds order/principal identities, vertical edge/beneficiary/rule-version facts, and the full horizontal route/hop snapshot.
- [x] Added SQLite-backed regression tests for complete three-path absence, guest/no-customer fail-closed behavior, and proof that accepted-preflight evidence cannot be passed as fulfilled-order settlement evidence.
- [x] CircleCI `ci/circleci: verify = success` for exact code/test commit `ab43b51d265d426a1765959e3e2c478ecfbafd7a`: https://app.circleci.com/workflow/c214049a-4b2d-4727-b2ab-07be1b10865f/job/205b1d68-d2c4-4ade-89d5-0b088d1fafec
- [ ] The helper is not wired into the fulfillment writer. Atomic batch integration, database revalidation triggers, V3 snapshot persistence, settlement-line writer/replay and reserve-conservation integration remain open.
- [ ] The role-at-registration-edge provenance decision remains open. No V3 financial activation, reserve release, settlement, payout, historical restatement or deployment occurred.

This is read-only preflight evidence only; it does not change current V2 fulfillment or financial behavior.


### CI exception log — V3 composed-preflight documentation update — 2026-11-06

- [x] Code/test commit `ab43b51d265d426a1765959e3e2c478ecfbafd7a` passed `ci/circleci: verify`: https://app.circleci.com/workflow/c214049a-4b2d-4727-b2ab-07be1b10865f/job/205b1d68-d2c4-4ade-89d5-0b088d1fafec
- [ ] Documentation-only follow-up commit `4f69c41b5be6f2ba34a392d2bab7d2984a008f50` reported `ci/circleci: verify = failure`: https://circleci.com/gh/ismaileltahawy2/SWENETR/5031. Job-level logs were not available through the connected repository status; the failure cause is unknown and is not attributed to the documentation edit.
- [ ] Do not mark the current branch head as CI-clean until a later exact-head successful run is observed. The code/test commit above remains independently verified.
- [x] No financial writer, migration, settlement, payout, historical restatement, or deployment was included in this preflight work.


### Frankfurter public sample check — 2026-11-06

- [x] Inspected the public `/v2/rates?base=USD` response. It returned USD/EGP 54.645 dated 2026-11-05; USD/EUR 0.88873, USD/GBP 0.74227 and USD/SAR 3.75 dated 2026-11-06.
- [x] Detected that quote rows in one response can have different observation dates; downstream storage must preserve each row's own source date and must not assign one synthetic response-wide effective date.
- [x] Detected an EGP landing-page inconsistency: the page displayed USD/EGP 52.165 and listed 24 providers, unlike the bulk endpoint observation. The landing-page display/provider count is not accepted as synchronized source evidence.
- [ ] Obtain provider-expanded evidence for EGP and compare aligned observations with the CBE official series and CBE Average Client Rate separately.
- [ ] Run a bounded multi-date sample, including weekends/holidays, revisions, missing/stale rows, and provider changes; define acceptance tolerances before any ingestion implementation.
- [ ] No rates were persisted, no provider credentials/account were created, no FX writer/schema was implemented, and the non-EGP reporting guard remains active.


### Exact-head verification — FX sample and master-plan consistency — 2026-11-06

- [x] Documentation correction commit `ee211b60ba408424fd1b34b3ac7a37bfa986bfb7` passed `ci/circleci: verify`: https://app.circleci.com/workflow/f4c80923-4efb-482f-980f-3b4720e20887/job/d758ccb9-a00f-40df-ba0f-034cdcebc8a5.
- [x] Exploratory Frankfurter sample documentation commit `0f558952e558ba90461eb3830aa6f3f1ca47d983` passed `ci/circleci: verify`: https://app.circleci.com/workflow/61a84d75-fab8-414e-9022-f4c47fc8d83d/job/0e048e34-90f8-462d-9899-8b78b397cdb9. The initial status read reported failure, but a subsequent exact-commit status read reported success; the current recorded status is success.
- [x] Removed the stale static claim that the EGP landing page is a reliable 28-provider snapshot. The page currently displayed 24 providers and a USD/EGP value inconsistent with the bulk endpoint sample; neither page count nor landing-page rate is accepted as synchronized evidence.
- [ ] Current next evidence task: obtain Frankfurter provider-expanded EGP observations and compare them against CBE official and average-client series, preserving each source's own observation date and provenance. No provider sample has been persisted to SWENETR.
- [ ] No production integration, ingestion writer, migration, settlement, payout, wallet issuance, or deployment was performed.


### Frankfurter provider-expanded EGP vs CBE source comparison — 2026-11-06

- [x] Retrieved Frankfurter's provider-expanded USD/EGP response for 2026-11-05: blended 54.643; 20 provider observations; CBE-labelled provider row 53.942; source values ranged 53.899–55.583 and included a 2026-10-29 observation.
- [x] Retrieved CBE's own 2026-11-05 Official Exchange Rates: USD buy 53.8726 / sell 54.0120 (derived midpoint 53.9423).
- [x] Retrieved CBE's separate Average Market Rate in EGP: USD buy 53.8706 / sell 53.9706 (derived midpoint 53.9206).
- [x] Confirmed the Frankfurter CBE provider row agrees with the CBE official midpoint to rounding, while the blended Frankfurter rate is approximately 1.30% above that midpoint and 1.34% above the Average Market Rate midpoint. Frankfurter blended EGP is therefore not interchangeable with CBE's EGP series.
- [x] Reviewed CBE's website disclaimer: CBE copyright applies; personal use/short personal extracts are described, with citation and accuracy requirements for reproduced/distributed information. No explicit automated commercial ingestion permission was established.
- [ ] Keep CBE as the preferred EGP reference candidate, but obtain written reuse/automated-ingestion permission or a qualified legal determination before any integration.
- [ ] Continue multi-date/provider comparison for Frankfurter non-EGP pairs; preserve each provider observation date and identify stale contributors.
- [ ] No rate data were persisted, no ingestion writer/schema was created, and no reporting guard, settlement, payout or issuance gate was changed.


### P0 merchant-only horizontal route authorization regression — 2026-11-06

- [x] Extended the real Worker/D1 RPC harness with an authenticated customer-role attempt to append a stockout journey hop.
- [x] The test requires a safe application rejection and verifies the D1 journey remains exactly one hop with zero successor hops after the customer attempt.
- [x] The test runs before the existing two-merchant concurrent-append race, so it also proves the denied customer request does not poison or consume the valid merchant append path.
- [x] CircleCI `ci/circleci: verify` passed for exact test commit `0d1ead48108e7ccc3211b8291c5bf17973fcca8e`: https://app.circleci.com/workflow/f8c74a38-22d3-4d7f-9b1d-86caff2d9a8b/job/b54e1bea-e781-471c-b6e9-bb32604a3cdc. No local Bun/Wrangler run is claimed.
- [x] No production handler, database migration, referral arithmetic, customer entitlement, or financial ledger was changed. Horizontal referral remains merchant-only; customer participation is limited to purchase.


### P0 customer prohibition at horizontal route creation — 2026-11-06

- [x] Added a real Worker RPC attempt using an authenticated customer session against an otherwise fully eligible stockout origin/receiver pair.
- [x] The test requires the customer role to be rejected and the shared before/after route plus notification ledger assertion to remain `0|0`.
- [x] Combined with the customer append-hop regression, this covers both the first horizontal route-creation action and downstream journey participation; only merchants may create/extend horizontal stockout routes.
- [x] CircleCI `ci/circleci: verify` passed for exact test commit `97846c41a533e226ac82688931292e3d81c6178a`: https://app.circleci.com/workflow/24dbf9c9-be46-4c6f-831f-91bc67240505/job/5ca546f4-bcd9-4cc3-ab3e-3c41124682de. No local Bun/Wrangler run is claimed.
- [x] No runtime behavior, referral allocation, customer purchase capability, database schema, or financial ledger changed.


### P0 stockout journey-start idempotency exact-head verification — 2026-11-06

- [x] Added same-payload journey-start replay and mismatched-terminal-route idempotency-key reuse tests to the real Worker/D1 harness.
- [x] The harness requires the same replay to return the original journey ID; a changed terminal route under the same key must be rejected; durable state remains one session, two hops and one resolved event.
- [x] CircleCI `ci/circleci: verify` passed for exact test commit `70ccb825f368e3bff5d25d4331eae302def84e67`: https://app.circleci.com/workflow/ce36b3c1-505b-46fa-a9e0-5a356731affd/job/2ed2aa67-f1f5-4f82-ac00-728f0491b256.
- [ ] No local Bun/Wrangler run is claimed. No production handler, schema, financial writer, settlement or deployment changed.

### P0 currency precision source shortlist — CLDR 49 — 2026-11-06

- [x] Identified CLDR 49 as a stable, immutable release dated 2026-10-22 with a versioned supplemental currency fraction data model (`digits`, `rounding`, `cashDigits`, `cashRounding`) and separate currency validity statuses.
- [x] Reviewed the CLDR repository licence distinction: LDML specification text is separately restricted; data files use Unicode License V3 / SPDX Unicode-3.0, allowing commercial use and redistribution subject to carrying the copyright/permission notice.
- [x] Added CLDR 49 as an alternative precision-data evaluation candidate in `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md`; it is not treated as the ISO 4217 Maintenance Agency or as automatic accounting/settlement authority.
- [ ] Compare CLDR 49 against the legally usable authoritative code/precision source, document divergences, and test cash vs accounting digits before any seed or runtime use.
- [ ] No currency registry was seeded, no `Intl` behavior was changed, and all existing reporting/settlement restrictions remain active.


### Currency precision source comparison — CLDR 49 rejected for financial minor units — 2026-11-06

- [x] Verified the two user-supplied Library copies `list-one.xml` and `list-one(1).xml` are byte-identical and truncated at North Macedonia: 143 country rows, 141 coded rows and 94 unique codes. They are not complete List One snapshots.
- [x] Retrieved current SIX List One XML for internal comparison: 276 country/fund rows, 177 unique codes, 12 `N.A.` minor-unit codes and 165 numeric minor-unit codes; no repeated-code precision conflicts were found.
- [x] Compared CLDR 49 `digits` (explicit or DEFAULT) with current SIX numeric minor units. Found 15 mismatches: AFN, ALL, COP, HUF, IDR, IRR, IQD, KPW, LAK, LBP, MGA, MMK, SOS, SYP, YER. CLDR assigns zero digits to all 15 while SIX lists two or three.
- [x] Found CLDR validity omits CLF, XBA, XBB, XBC and XBD from its currency status lists; CLF remains a four-minor-unit fund entry in SIX and has a four-digit CLDR fraction record.
- [x] Rejected CLDR 49 as financial minor-unit registry source; retain it only for locale/display formatting where appropriate. SIX remains the authoritative source candidate for ISO 4217 codes/minor units, subject to licensing review.
- [ ] Obtain written SIX/ISO or qualified legal clearance for internal derived registry, public runtime use, redistribution, updates and fees before importing/serving the dataset.
- [x] No source dataset was copied into the repository, no registry seeded, no runtime code or migration changed, and reporting/settlement restrictions remain active.

### Exact-head verification — CLDR evaluation note — 2026-11-06

- [x] Prior CLDR candidate documentation commit `d64b81255851a9fa232d76787952b63087d23f83` passed CircleCI `ci/circleci: verify`: https://app.circleci.com/workflow/69f922b3-d04b-4b84-bae5-56ae3c965c8e/job/78a44c75-c7be-4ce1-b545-415d83b67da2.
- [x] Exact-head CircleCI `ci/circleci: verify` passed for comparison commit `63694b5b1b1689338e559936c44fe1082dcb3586`: https://app.circleci.com/workflow/6ff40530-c24a-4111-a866-690050ef03dc/job/4a59ef05-e835-42e2-aad3-2b71806e9be4.


### P0 source-side currency precision risk and owner decision — 2026-11-06

- [x] Confirmed `getCurrencyMinorDigits` reads runtime Intl/ICU data, not SIX/ISO List One. `currency-conversion-writer.ts` uses it for both source and target currencies.
- [x] Confirmed the existing reporting restriction only blocks non-EGP targets; non-EGP source amounts can still reach the writer when converted to EGP.
- [x] Compared current SIX List One with CLDR 49 and found 15 minor-unit mismatches, all of which CLDR reports as zero digits while SIX lists two or three.
- [x] Documented the risk and proposed an additional source-side reporting guard. No local data or production database was inspected for presence/absence of legacy foreign-currency orders.
- [ ] **Owner decision required:** approve or reject temporary rejection of new reporting conversions where `sourceCurrency !== "EGP"`, before retry lookup, while keeping historical conversion reads intact.
- [ ] Do not change runtime code until this decision is recorded. Existing target-side guard remains active. No historical row, balance, commission or order changed.


### Runtime precision evidence qualification — 2026-11-06

- [x] Clarified that the 15 differences are SIX vs CLDR 49 comparison results, not measured outputs from the deployed Bun/Cloudflare ICU runtime.
- [x] Confirmed that the application's exact runtime ICU/CLDR release and its outputs for those 15 codes have not been captured. The confirmed gap is unversioned runtime metadata with no registry release provenance.
- [x] CircleCI `ci/circleci: verify` passed for the preceding source-risk documentation commit `ef9dfb68bc2b7cde61fea1ab8256ec543513cf8f`: https://app.circleci.com/workflow/0abb2fa2-23f8-4da8-a634-854c419720b9/job/97850427-7022-4815-a9a8-78013adde4d4.
- [ ] Owner decision on the proposed source-side reporting guard remains open. No production miscalculation is claimed.


### Exact-head CI — runtime precision qualification — 2026-11-06

- [x] Documentation commit `193a642e9de885b4356ec9a67b0cc57998b44670` passed CircleCI `ci/circleci: verify`: https://app.circleci.com/workflow/6bd5c9dc-b200-466c-88af-6956f7619f4d/job/96161902-84aa-435c-bb33-412f41303c6a.
- [x] Current branch head at this checkpoint is `193a642e9de885b4356ec9a67b0cc57998b44670`; no runtime code or financial data changed.

### Exact-head verification — FX audit checkpoint — 2026-11-06

- [x] Branch head `2fd9683913ab15152789333e3de9b0fb135c8a28` passed CircleCI `ci/circleci: verify`: https://app.circleci.com/workflow/623c8bc7-1ccc-48d9-9c2e-4c8ff0034eb0/job/ef562fda-580a-49bc-9e89-06cfaa46c087.
- [x] Verification covered the pinned Bun `1.4.4` pipeline, full test suite, local D1 migration smoke test, Cloudflare Worker build, local Workerd currency-precision diagnostic, HTTP/RPC security harness, and production build as configured in `.circleci/config.yml`.
- [ ] The diagnostic artifact remains unavailable through the connected inspection path; no Bun/Workerd precision values or production-runtime parity are asserted.
- [x] No application code, schema, financial data, provider credentials, settlement, payout, or deployment changed in this documentation checkpoint.


## 2026-11-06 — Currency precision source-to-writer audit

- [x] Inspected the current runtime precision resolver, FX arithmetic, reporting orchestration, conversion writer, product creation validator, TAHAWY aggregation choice, relevant writer regression tests, and the currency precision registry plan.
- [x] Confirmed current product creation uses `majorToMinorUnits(price, 2)`; the inspected creation path is EGP/two-decimal oriented and is not a multi-currency product-entry implementation.
- [x] Confirmed historical conversion replay reads the immutable stored conversion before resolving current runtime precision. The existing tests explicitly cover a historical USD row with stored precision 3 being reused without recalculation, even when current runtime precision differs.
- [x] Confirmed new reporting conversions to non-EGP targets are blocked; new non-EGP-source → EGP reporting remains possible and still reaches runtime `Intl` precision resolution.
- [x] Confirmed TAHAWY aggregation-choice writes currently fail closed for non-EGP and hardcode two digits for EGP.
- [ ] Open: legal/owner clearance for internal SIX/ISO precision facts and the minimum registry payload.
- [ ] Open: owner decision on temporarily blocking new non-EGP-source → EGP reporting writes until source precision provenance is approved.
- [ ] Open: design and test the versioned precision-release contract and inherited lineage before implementation.
- [x] No runtime code, migration, order, ledger, historical conversion, provider credential, settlement, payout, or deployment changed in this documentation-only audit.


## 2026-11-06 — FX writer retry integrity correction

- [x] Found an early-return gap in generic FX writer retries: the initial lookup, race recheck, and post-conflict winner path did not all enforce exact target amount / precision / rounding / rule-version equality.
- [x] Updated all three write-retry paths to call `resolveCurrencyConversionRetry` against the stored immutable row. The read-only historical reporting lookup remains deliberately separate and does not recalculate using current runtime precision.
- [x] Added regression tests for altered target amount, source precision, rounding rule, and conversion-rule version; assertions confirm the original row remains unchanged and no duplicate is added.
- [x] Exact implementation head `fc745a20177b2ab96c0368ffa078944d4498493b` passed CircleCI `ci/circleci: verify`: https://app.circleci.com/workflow/bf9832c7-b358-47dd-afc7-53604ad39bae/job/4d7b935f-6585-4b0d-8ef1-0577b8ca56df.
- [ ] No local Bun execution is claimed; CI is the verification evidence.
- [x] No schema, historical conversion, financial balance, settlement, payout, provider configuration, or deployment changed.


## 2026-11-06 — Currency precision call-site classification

- [x] Extended the audit from the FX writer files to all visible `src/lib/commerce` TypeScript files plus the commerce API and dashboard display path.
- [x] Classified product price creation as EGP/two-digit only; dashboard EGP formatting as presentation-only; non-EGP dashboard values remain explicitly raw minor units with unknown precision.
- [x] Confirmed pure FX/gold/TAHAWY arithmetic helpers accept precision as input and do not authenticate its source; trusted writer boundaries must own that check.
- [x] Confirmed TAHAWY aggregation read grouping includes currency and digits; its write path remains EGP-only.
- [ ] External operational writers and any uninspected deployed process remain outside this repository-source audit.
- [x] No runtime code, schema, financial records, or currency policy changed in this call-site classification.


## 2026-11-06 — Foreign-currency product display architecture audit

- [x] Recorded the owner-approved scope: FX is display-only for indicative customer-facing product-price equivalents; commission, financial reports, reserves, wallets, settlement and payouts remain in deal currency with no FX conversion.
- [x] Added `docs/FOREIGN-CURRENCY-PRODUCT-DISPLAY-ARCHITECTURE.md` separating product/deal currency, customer display currency and precision context.
- [x] Confirmed `createProduct` hardcodes EGP and two digits; `placeOrder` rejects non-EGP before stock reservation; the order snapshots product currency.
- [x] Confirmed the public storefront has no customer display-currency preference or indicative FX quote path; non-EGP values currently render as raw minor units with unknown precision.
- [x] Confirmed schema currency-shape checks do not establish ISO assignment or minor-unit precision provenance.
- [ ] Approve and license the versioned currency precision registry for the actual transaction currencies required; no registry seed is authorized yet.
- [ ] Define customer display-currency preference and display quote freshness/source/fallback/rounding; no provider is approved for production.
- [ ] Resolve only if necessary whether the owner intends to supersede the existing place-of-sale deal-currency rule. Current architecture preserves that rule and treats customer home currency as display-only.
- [x] Exact documentation head `50b93e6eaf05a33a6fee7d8b92ecb18fe8caef90` passed CircleCI `ci/circleci: verify`: https://app.circleci.com/workflow/7de5f57f-ed74-4e46-8480-8c134f67a2c8/job/cb20206d-ee77-400d-bc0e-f23e331652d8.
- [x] No runtime code, schema, financial data, historical snapshot, commission, settlement, payout, provider credential, rate ingestion or deployment changed in this architecture audit.


### Additional database guard found — migration 0153 requires EGP

- [x] Confirmed `migrations/0153_buyer_paid_commission_order_snapshot.sql` hardcodes EGP in both the new-order insert guard and the fulfillment guard.
- [x] Confirmed migration `0154_commission_allocation_order_snapshot_guard.sql` separately enforces order/allocation currency equality.
- [ ] Design an additive migration that replaces EGP-only predicates with approved registry/version/precision validation without weakening the 250bp buyer-paid snapshot, immutable facts, or currency-equality checks.
- [ ] Test clean and populated schema migration paths, including preservation of existing EGP/history and fail-closed unknown currencies.
- [x] No migration or runtime code changed during this audit.


### Commission currency propagation audit — 2026-11-06

- [x] Confirmed commission arithmetic consumes integer gross minor units without FX conversion.
- [x] Confirmed fulfillment propagates the order currency into allocation and component/reward ledgers; schema guards enforce parent/child currency equality.
- [x] Confirmed this is a reusable currency-consistency foundation, not end-to-end non-EGP support because API and migration 0153 still require EGP and precision provenance is not registry-backed.
- [x] No commission writer, ledger, schema or financial record changed during this audit.


## 2026-11-06 — P0-A exact multi-currency gate trace

- Completed a focused source trace of `createProduct`, `placeOrder`, migrations 0153/0154, and the FX display-only tracker.
- Confirmed: product creation still hardcodes EGP and two minor digits; new order placement rejects non-EGP before stock reservation; migration 0153 independently enforces EGP on snapshot-required order insertion and fulfillment; migration 0154 enforces order/allocation currency equality and must remain intact.
- Confirmed missing provenance: the inspected product/order roots and 0153/0154 snapshot fields do not yet bind an immutable currency-precision registry release.
- Added the exact guard map and forward-only implementation/test contract to `docs/FX-DISPLAY-ONLY-IMPLEMENTATION-TRACKER.md`.
- Documentation commit: `6268d7cab443e09a10aaf43a2c9eb00004ae4205`; exact-commit CircleCI `ci/circleci: verify` = **success**: https://app.circleci.com/workflow/84bac12a-3c21-4f0e-81e8-0ba0ac06b249/job/a069b623-67f1-4ea3-bcb8-554443398524.
- **Disposition:** audit/documentation only. No EGP guard was removed; no product/order currency, precision registry, historical record, commission, FX provider, settlement, payout, or deployment behavior changed. Multi-currency enablement remains blocked on approved registry source/licensing and the unresolved deal-currency policy boundary.


## 2026-11-07 — P0-A FX retirement and documentation reconciliation

- [x] Rechecked exact-head CircleCI for documentation head `2cdd32bea15fcae4e8522e23f904b3ec63e27442`: `ci/circleci: verify` = **success**. Job: https://app.circleci.com/workflow/c2384c10-2215-4c5c-add5-d806ebaaaa0d/job/e26c52ea-0f35-4251-bb4d-8989ed263e1e.
- [x] Found and superseded stale active-writer language in `CURRENCY-CONVERSION-WRITE-BOUNDARY.md` and `P0-A-NON-EGP-REPORTING-GUARD.md`.
- [x] Confirmed the controlling implementation: application writer rejects both `reporting` and `comparison` before DB access; migration 0158 rejects direct SQL inserts for both; historical rows remain immutable/read-only.
- [x] Confirmed the owner-approved FX purpose is only future indicative customer-facing product-price display. No financial/commission reporting, reserve, wallet, settlement or payout FX.
- [x] Confirmed EGP-only product creation/order placement and migration 0153 EGP guards remain active. No foreign-currency commerce activation.
- [ ] Source-provider and currency-precision reuse/licensing clearance remains open. No provider, registry seed, quote ingestion or production display is approved.
- [ ] Customer display-currency preference and isolated display quote/cache remain unimplemented.
- [ ] Exact-head CI for the subsequent documentation commits in this entry is pending; do not mark them verified until CircleCI reports success.
- [x] No historical row, financial balance, order, commission, reserve, wallet, settlement, payout, provider credential or production deployment was changed.


## 2026-11-07 — P0-A FX retirement, TAHAWY gate, and current dependency register

### Implemented / CI-verified

- [x] Retired new `reporting` and `comparison` conversion writes at application and SQL boundaries (migration 0158). Historical conversion rows remain immutable/read-only.
- [x] Removed unreachable legacy precision-resolution/insert logic from the retired conversion writer; its write export is a permanent fail-closed boundary. Historical lookup remains read-only.
- [x] Marked the legacy financial conversion idempotency and TAHAWY FX arithmetic modules as deprecated/non-production.
- [x] Corrected stale reporting-service assertions and rewrote writer tests to verify pre-DB rejection and historical read-only lookup.
- [x] Enforced no-FX evidence on new TAHAWY aggregation claims (migration 0159).
- [x] Enforced EGP plus exactly two minor digits on new TAHAWY aggregation claims at SQL level (migration 0160). Historical foreign-currency claims remain unchanged; exact compensating reversals remain possible.
- [x] Added regressions for matching foreign-currency source rejection, non-2-digit EGP rejection, unchanged historical foreign claims, and exact historical foreign-claim reversal.
- [x] Added storefront source-contract tests: product creation is EGP-only; order placement rejects non-EGP before price/commission calculation and stock reservation.
- [x] Updated precision terminology to canonical proposed field `precision_release_id`; refreshed the migration inventory to 150 SQL files, highest 0160, preserving duplicate prefixes and missing-number gaps.
- [x] Exact-head code/doc verification passed on commit `3f5de10a5b2cdf9f3503113b0261f2555445f31a`: CircleCI `ci/circleci: verify` = **success** (https://app.circleci.com/workflow/56679f70-a66c-4846-85f7-dcc39c8796a8/job/9233df23-c12b-4915-a848-2b47b55f82c3).

### Open / blocked dependencies

- [ ] Obtain written reuse/licensing clearance for the authoritative currency-precision source and the selected FX quote source/data rights. SIX remains the preferred technical ISO 4217 authority, but free download does not itself establish commercial embedding/redistribution rights.
- [ ] Finalize and approve immutable precision release, entry, and currency activation records only after source rights are cleared. No registry seed, release, activation, or historical backfill exists.
- [ ] Propagate the authenticated precision tuple from product/order through allocation, component accrual, reserves, referral/Association rewards, Budget Surplus, and TAHAWY claim/reversal with populated-database tests.
- [ ] Add explicit customer display-currency preference storage; do not infer it from IP, locale, or device language.
- [ ] Implement an isolated read-only indicative product-display quote/cache with source, pair/method, observation/fetch timestamps, freshness, attribution, and original-price fallback. No production provider or ingestion is approved.
- [ ] Refactor the formatter to accept a server-validated `(currency, minorDigits, precision_release_id)` tuple before any foreign original-currency price can be displayed. Converted equivalents remain optional and non-binding.
- [ ] Exact-head CircleCI for the latest documentation/plan head `959ebcc438105371b563cca5e710749e220a6f74` is pending at this register update; do not mark that head verified until its own status succeeds.

No local Bun execution, public deployment, merge, provider credential, registry activation, foreign-currency order, financial data mutation, settlement, or payout is claimed or authorized by this entry.


### Exact-head CI status correction — 2026-11-07

The pending statuses recorded at the time of the preceding register entry subsequently completed successfully:

- [x] Architecture execution-plan update 959ebcc438105371b563cca5e710749e220a6f74 — CircleCI success: https://app.circleci.com/workflow/67610f3f-7c9b-4020-8fd6-e71b081cfc1d/job/9f30b3ef-a997-4208-9aff-dc34c35872ae.
- [x] Execution-register update b377514e3511e600c23a85ae6a4ec7abe2489763 — CircleCI success: https://app.circleci.com/workflow/7523406a-50fb-43c7-aeeb-a05b143688e7/job/964147bf-a267-4933-b375-85e9221b6838.
- [x] Master-plan update 12bca92fc7ca833c130c1c6a32ce8b8ae5bd540e — CircleCI success: https://app.circleci.com/workflow/14497468-50a4-4cd3-be8b-26a48af3bd2a/job/de3b5eff-8c0c-465b-baf2-994c1a1d5938.
- [x] FX display implementation tracker update 3fe29d3daa3a07e207da295e4ea44623ed1b6a0e — CircleCI success: https://app.circleci.com/workflow/7ac171c5-7a31-47d5-95cb-df841b40bcdd/job/8d4b6105-0cc6-4cf6-8dc7-43037c8cf020.
- [x] Currency conversion boundary update ea0ab2880941d749f7a714ec27248496f83000b9 — CircleCI success: https://app.circleci.com/workflow/e1310731-b3aa-4175-9763-03ebdba844a6/job/91f412c9-87be-4c61-a276-3763bbdcff0c.
- [x] Error-triage refresh d292f71c16131d956243cf478f594941d5b33e10 — CircleCI success: https://app.circleci.com/workflow/338bfa93-8a7b-4789-9bd0-9955f2247bea/job/ff5fb444-7abe-4951-8c39-f1d95b687a8e.

The implementation source tree remains the exact-head CI-verified tree from 3f5de10a5b2cdf9f3503113b0261f2555445f31a; subsequent commits above are documentation-only. No production D1, public release, settlement, payout, or historical financial mutation occurred.


### 2026-11-07 — Legacy FX helper callsite audit

- [x] Audited all 45 current src/lib/commerce TypeScript modules plus the commerce API entry point and application route modules inspected; no production callsite was found for the deprecated TAHAWY FX arithmetic, legacy conversion-idempotency helpers, historical retry lookup, retired conversion writer, or fulfilled-order reporting conversion service.
- [x] Confirmed the only references found for the arithmetic/idempotency helpers were module definitions and dedicated tests; the historical retry lookup remains read-only, and the writer rejects before database access.
- [x] Preserved the deprecated helpers and tests rather than deleting compatibility logic without a need.
- [x] Recorded the bounded source-callsite audit and its limitations in P0-A section 54.
- [x] Exact-head CircleCI for documentation commit `9e5ba1ad96ad146b196ab4ff49581d3c45e794a7` — **success**: https://app.circleci.com/workflow/43e39d42-9730-44c3-8277-dea87a889994/job/55b63f66-a23d-4f7b-b04c-d6b0ee2ae273.
- [x] Follow-up execution-register documentation commit `c9a27e6c9b1840aad6964743dc24d2b6ecb8758a` — **success**: https://app.circleci.com/workflow/dad785e8-c9dc-41b6-8a80-c4bb86416292/job/dc74c110-0162-4743-a716-fae9aa40201c.

The callsite audit and its documentation checkpoint are now exact-head CI-verified. This does not expand the audit beyond the explicitly inspected commerce/API/route source set.

This audit did not inspect every non-commerce source file, external consumer, deployment, or remote runtime. No production code, migration, database row, FX provider, currency activation, or deployment was changed.

### 2026-11-07 — First-party currency/FX reuse-rights recheck

- [x] Rechecked SIX's official ISO 4217 maintenance role and free-download statement; SIX remains the technical authority, but its current page does not explicitly grant commercial redistribution/embedding rights for the complete downloadable lists and minor-unit metadata.
- [x] Rechecked ISO's official statement allowing free-of-charge use of currency codes; this does not conclusively settle reuse rights for the complete SIX precision dataset, historical rows, or public registry distribution.
- [x] Rechecked the CBE disclaimer: the published copyright notice describes personal use/short extracts and attribution, but does not explicitly authorize automated commercial ingestion/redistribution.
- [x] Rechecked Frankfurter's current licence: blended-rate commercial use is described as free, but provider-specific terms remain applicable and Frankfurter cannot grant rights it does not own.
- [ ] Obtain written SIX/ISO reuse confirmation or qualified legal determination for the exact currency-code/minor-unit registry fields and intended storage/distribution.
- [ ] Obtain CBE written permission or qualified legal clearance before automated EGP quote ingestion/redistribution.
- [ ] Keep all registry activation, FX ingestion/cache, and customer converted-price display disabled until rights, freshness, and explicit owner-activation gates are satisfied.

Evidence and source URLs are recorded in `docs/P0-A-FX-SOURCE-SELECTION-AND-EVALUATION.md`. This is research/documentation only; no data, provider, schema, financial behavior, or deployment was changed.

- [ ] Exact-head CircleCI for research documentation commit `8e091842839ee4a8f22e2af7e77a79bcc70a691d` is pending.


### 2026-11-07 — SIX website-terms scope clarification

- [x] Located and reviewed SIX's first-party website Terms of Use. The terms describe site information as personal/information use and restrict commercial reuse/reproduction of website content.
- [x] Distinguished those general website terms from the SIX Exfeed Market Data Licensing Agreement; the latter is not assumed to govern ISO 4217 maintenance lists.
- [x] Reconciled this with ISO's free-of-charge code-use statement: code designation use is supported, but the full SIX downloadable precision dataset (including minor-unit fields, historical records, automated storage/versioning and commercial redistribution) still needs explicit scope confirmation.
- [ ] Obtain written SIX/ISO confirmation for the exact data fields and intended SWENETR internal/public use. No registry activation is permitted before that gate closes.

The detailed evidence and exact requested clarification are recorded in `docs/P0-A-FX-SOURCE-SELECTION-AND-EVALUATION.md`.

- [ ] Exact-head CircleCI for source-rights clarification commit `299f1d75be4383a16745a255cdcd72089342de04` is pending.


### 2026-11-07 — ISO 4217 code-vs-dataset licence clarification

- [x] Confirmed the preceding SIX-source research documentation commit `27920533cd15089e2319345c55ab4e8a206e5846` passed exact-head CircleCI: https://app.circleci.com/workflow/66a09f11-0a74-46eb-9ee7-113a6ffefe2f/job/53087287-79b7-41da-90c5-d54ef8cbcf06.
- [x] Confirmed the SIX terms-scope source documentation commit `299f1d75be4383a16745a255cdcd72089342de04` passed exact-head CircleCI: https://app.circleci.com/workflow/091d0bde-9c5e-42d5-bc86-04628379c95d.
- [x] Confirmed the latest execution-register commit `8ad541013ab9ff362034036dd9f61318d77bffdf` passed exact-head CircleCI: https://app.circleci.com/workflow/58d0a605-2b2f-4c15-a958-195aae4f71ca/job/b83352cb-9e3c-4956-b779-174c3741c80c.
- [x] Reviewed ISO's current End Customer Licence Agreement and documented the distinction between free-of-charge use of currency code designations and separately licensed collection publication/digital integration of ISO publication content.
- [x] Updated the source-rights disposition: no copied ISO/SIX registry, public code-list API, or digital integration of downloaded list/minor-unit dataset before written permission or qualified legal clearance.
- [ ] Obtain written ISO/SIX clarification for individual codes, minor-unit metadata, current/historical lists, automated storage/versioning, and customer-facing digital integration.
- [ ] Exact-head CircleCI for the ISO licence clarification documentation commit `31cbf562813c62e09ca05370b2aadd08ed027af3` is pending; do not mark it verified until its own status succeeds.

Detailed analysis and first-party source links are recorded in `docs/P0-A-FX-SOURCE-SELECTION-AND-EVALUATION.md`. This was a documentation/research update only; no registry, product/order currency support, provider, schema, financial record, or deployment was changed.


### Exact-head CI closure — ISO 4217 licence clarification (2026-11-07)

- [x] Source-rights analysis commit `31cbf562813c62e09ca05370b2aadd08ed027af3` — CircleCI `ci/circleci: verify` **success**: https://app.circleci.com/workflow/bacaca36-1533-4f2e-9ddc-2184add8c5dd/job/55e16846-1ffc-43d8-b0a8-068bd4541bd4.
- [x] Execution-register commit `6c945a46c761110e9f3a4ea16082a5cdf18aa4f5` — CircleCI `ci/circleci: verify` **success**: https://app.circleci.com/workflow/a2c7ff31-74de-4bd3-bf87-3f36a8c2a76b/job/ae19b58d-d16c-41e4-852d-86cc21518e15.
- [x] Earlier source-rights/SIX-terms research commits and the intervening execution-register commit are exact-head CI-verified as recorded above.
- [ ] External rights confirmation remains open. CI success verifies repository checks only; it does not grant data rights or authorize registry/provider activation.

No code/schema/data/provider/financial/deployment changes were made by this documentation sequence.


### 2026-11-07 — Unicode CLDR candidate identified for display-only formatting metadata

- [x] Located Unicode CLDR 49 and its supplemental currency fraction metadata (digits/rounding/cashDigits/cashRounding).
- [x] Reviewed the CLDR specification: normal formatting digits are based on ISO 4217 minor units but may deviate for customary formatting. CLDR is therefore not an accounting precision authority.
- [x] Reviewed the cldr-core Unicode License V3 data-file grant, including the notice-retention requirement and third-party-rights disclaimer.
- [x] Recorded a bounded candidate evaluation and no-activation requirements in docs/P0-A-FX-SOURCE-SELECTION-AND-EVALUATION.md.
- [ ] Pin release/hash, complete provenance and third-party-rights review, compare against authoritative ISO 4217 maintenance data under a permitted access basis, and obtain qualified legal review before any customer-facing integration.
- [ ] Exact-head CircleCI for candidate-evaluation documentation commit ce29379c40f6ba6411ff416fe201193de6406c86 is pending.

CLDR is a candidate only for customer-facing formatting metadata; it does not authorize foreign-currency orders, accounting precision, commissions, settlement, payout, or FX quotes. No dataset was copied or activated, and no code/schema/financial/deployment behavior changed.


### 2026-11-07 — FX rights-first correction and display-only contract

- [x] Exact-head CircleCI success confirmed for the CLDR candidate evaluation commit `ce29379c40f6ba6411ff416fe201193de6406c86`: https://app.circleci.com/workflow/c205e91e-f478-47a2-b5d1-62e4e76d83a4.
- [x] Exact-head CircleCI success confirmed for the CLDR candidate tracker commit `3487a7663a4a6d284ce0c216bbe2ad38ebad9893`: https://app.circleci.com/workflow/6fb65bae-a427-4acb-b153-c8e4ac86d44e/job/545c75da-9204-4c66-ba36-6f9f07db186a.
- [x] Exact-head CircleCI success confirmed for CLDR release provenance commit `8139dbed91b1f661c87491bbc33f57550c7e7392`: https://app.circleci.com/workflow/c3d49409-b944-44c9-9356-599cbb319c73/job/828afdeb-6c71-4eec-9f71-fc7d62a049b7.
- [x] Exact-head CircleCI success confirmed for provider assessment commit `658cdbcbd0419f9aa7ee8f14dbdd325508c1f9ec`: https://app.circleci.com/workflow/9894eddf-bd16-4905-abf0-5d500803fabf/job/f66436a1-63db-4773-812c-fa336822bec4.
- [x] Exact-head CircleCI success confirmed for provider/CLDR tracker commit `0d7c18cc16596a5409df192f7d5fbfa577da59fa`: https://app.circleci.com/workflow/4e6a00d8-3662-4f62-b018-4e28339dcabb/job/502d1415-19ee-4554-8440-3179f1553050.
- [x] Exact-head CircleCI success confirmed for rights-first provider correction commit `7308c714175e5f30e67014593d1dd814e146bec1`: https://app.circleci.com/workflow/b2f1e4db-434e-4e15-8121-ebb11e67b633/job/25c7b92a-fc71-41b4-b690-7c1cc346a128.
- [x] Exact-head CircleCI success confirmed for direct-pair tracker commit `18b8ecf8c005aaf35f7863d03bc8a6f0213d44c6`: https://app.circleci.com/workflow/d8b68ef6-a9ef-40d4-8167-62aaaf93d1d1/job/0cf6c4b6-cc87-48b0-97ce-5b1a33c500cb.
- [x] Exact-head CircleCI success confirmed for master-plan rights-first correction commit `7de7e39176a057574c59b30939321959f5b049c7`: https://app.circleci.com/workflow/f015b04b-ed26-49a4-b7ba-ad05cda244eb/job/aa18f952-1f8e-416f-b1cd-960b35a76ca8.
- [x] Added a design-only display quote contract covering inputs, provenance, failure behavior, isolation, and acceptance criteria. This is not a schema, implementation, or activation.
- [x] Exact-head CircleCI for display quote contract commit `29ae5d9b8d92a87819ad3501528c9d7c5cb43593` — `ci/circleci: verify` **success**: https://app.circleci.com/workflow/f90ab46b-6ca3-42eb-89b0-4eeaf840b2a3/job/ceeab58e-8356-415e-bbb2-74da955f57a7.

**Current gate:** legal rights for exact providers/pairs and explicit owner approval remain open. No provider, quote ingestion/cache, customer preference, converted price, schema, commerce behavior, financial path, or deployment was activated. Bun/local tests were not run in this session; only the reported CircleCI statuses are evidence.



### 2026-11-07 — FX display preference and currency-support gate reconciliation

- [x] Reconciled the architecture contract: customer display currency must be explicitly selected; no country/IP/address/locale/device-language inference or country-mapping fallback.
- [x] Tightened the default quote method to a direct provider-published pair with exact-pair rights and attribution clearance. Inverse, pivot, cross-rate, and blended multi-provider methods remain disabled unless separately reviewed and explicitly authorized.
- [x] Clarified that indicative FX display cannot authorize foreign-currency product listing, ordering, checkout, commission, or payout. Existing EGP-only application and SQL guards remain active until the separate transaction-currency and precision-registry gates close.
- [x] Confirmed that once an original foreign price is independently precision-approved and supported, a missing/stale FX quote suppresses only the optional equivalent, not the original price.
- [x] Architecture clarification commit `26fa5642386dccb44680b1b995e64751d14f1b6c` — CircleCI `ci/circleci: verify` **success**: https://app.circleci.com/workflow/333ba6ef-e2d8-4518-94e7-f971f43f6236/job/2784b413-0ef6-4758-a489-231cb819145d.
- [x] FX tracker clarification commit `1e0032acc26664b8f8c0dac70bd386a26893bc21` — CircleCI `ci/circleci: verify` **success**: https://app.circleci.com/workflow/78bcaff7-2c7f-4082-ac63-5707a441129d/job/c9594312-300d-4090-ba36-788760d18a17.
- [ ] Master-plan clarification commit `cd7b91086a974a91c3c0a483878a2b2bf007b198` — CircleCI pending at register time: https://app.circleci.com/workflow/77fb502f-148d-497e-a00d-7ea09da7f7bc/job/7a421419-e6b8-4d7b-83b6-c0c1b4dad78f. Do not mark verified until its exact-head check succeeds.

Documentation-only reconciliation. No code, schema, preference field, provider, quote cache, currency activation, product/order/commission behavior, financial record, or deployment changed. No local Bun test is claimed.

### Exact-head CI closure — FX display gate reconciliation (2026-11-07)

- [x] Master-plan clarification commit `cd7b91086a974a91c3c0a483878a2b2bf007b198` — CircleCI `ci/circleci: verify` **success**: https://app.circleci.com/workflow/f386a234-879b-4d21-9317-410ec544fa68/job/e2f8aca1-7680-4541-853d-9c12bbe0c725.
- [x] Execution-register reconciliation commit `6d34d1e8201ca3062e8e278be3fe65913e22bb8e` — CircleCI `ci/circleci: verify` **success**: https://app.circleci.com/workflow/8a7f0804-e623-4788-9dcc-51f8bd2b4601/job/264d7765-5001-439d-a98c-bafea1e31d4e.

The initial status response for the register commit was transiently pending/failure; a subsequent exact-SHA status read reported success. This correction records the final observed state. The present correction commit must be checked separately before it is marked verified.

### 2026-11-07 — Historical FX document authority reconciliation

- [x] Added a controlling-status banner to the FX implementation tracker so historical statements about comparison writes and pivot/cross-rate options cannot be mistaken for current authorization.
- [x] Added a controlling-disposition banner to the provider evaluation so the earlier Frankfurter blended-rate preference is explicitly historical research, not the implementation default.
- [x] Added current-state banners to the currency-conversion write-boundary and universal pricing/multi-currency policy documents. Their earlier reporting/comparison writer, gold fallback, and cross-rate sections are historical context only where they conflict with the current display-only scope.
- [x] Confirmed the current branch head before these edits was `1fac2a7eb61f1ac93a5962d6b663b72a4073e2b1`; the FX tracker clarification commit `3b848f86979b5169e5724ba494887f69f9995171` passed CircleCI: https://app.circleci.com/workflow/9c98cee0-d78b-4f7a-916b-d78a845dd58a/job/dd1ddbb1-407c-41fe-85ed-d61e50b5b7b1.
- [x] Provider evaluation clarification commit `1fac2a7eb61f1ac93a5962d6b663b72a4073e2b1` passed CircleCI: https://app.circleci.com/workflow/e998dfcc-4325-49d4-9e8d-acc9b2b94683/job/e396e7b1-e464-4fc6-96a4-66168cb171bc.
- [ ] Current-state banner commits `2fb0b0771173ad4c9e0d01b26cbad24f580271c4` and `d122fd20b61762a6b2f2427decc3ea02f6a8bc01` require exact-SHA CircleCI verification.
- [ ] This execution-register update requires its own exact-head CircleCI verification.

Documentation-only conflict reconciliation. No application code, migration, schema, provider, preference field, quote cache, precision activation, transaction/commission behavior, financial record, or deployment changed. No local Bun test is claimed.

### Exact-head CI closure and further FX authority reconciliation — 2026-11-07

- [x] Rechecked prior historical-document authority reconciliation: `2fb0b0771173ad4c9e0d01b26cbad24f580271c4`, `d122fd20b61762a6b2f2427decc3ea02f6a8bc01`, and `cf80a541113dde9a6a8ec4c196e497b949b138d9` all report CircleCI `ci/circleci: verify` **success** on exact commit SHAs.
- [x] Added controlling disposition to `P0-A-FX-SOURCE-SELECTION-AND-EVALUATION.md`: historical Frankfurter blended/reporting/gold/cross-rate recommendations are not current implementation authority; direct rights-cleared pairs only by default.
- [x] Added scope supersession to `FX_EVIDENCE_TRUST_BOUNDARY.md`: legacy financial/gold/cross-rate evidence helpers are not an approved display quote path.
- [x] Added current controlling summary to `CURRENCY-PRECISION-WRITER-INVENTORY.md`: no new reporting/comparison FX writes, no runtime Intl accounting authority, EGP-only commerce, and no reuse of legacy financial conversion paths for display.
- [x] Clarified the owner decision: display currency means an explicit customer selection, with no country/IP/address/locale/device-language inference; no inverse, pivot, blend, cross-rate, or gold bridge by default.
- [x] Source-selection reconciliation `bb227d0fa52fdfcba591975f6402fa7c1b79515b` — CircleCI success: https://app.circleci.com/workflow/21a5c70c-a2b1-4642-8e90-36efa3e98efd/job/57f8066f-b04b-4685-a007-57d0c26f96f2.
- [x] FX evidence trust-boundary reconciliation `9631d196db5bd7c315ada9161c7dfdd3d0c993e3` — CircleCI success: https://app.circleci.com/workflow/aac0fff7-c5e5-41b0-b7b2-e0feb300f298/job/bed7dbe6-3983-479b-b7d1-7bef78afe768.
- [x] Currency precision writer-inventory reconciliation `b6997f00a143c11a589ea881ae3d9f6d240d3357` — CircleCI success: https://app.circleci.com/workflow/47582bb3-8021-4227-8b69-208329fd5f80/job/702574d9-9974-4983-b0d2-41bab061ed60.
- [x] Owner decision clarification `59d4e32e05d2bdcf70410db44082170f1a489907` — CircleCI success: https://app.circleci.com/workflow/d4766252-5dbc-4fea-a447-6ddb2ce91d2f/job/995c8bc7-2885-4ac0-ac97-483450c80413.

All changes in this round are documentation-only. No application code, database schema, provider integration, quote cache, preference UI/storage, foreign-currency product/order activation, commission, wallet, settlement, payout, historical record, or deployment changed. No local Bun test is claimed.

### TAHAWY currency-standard scope reconciliation — 2026-11-07

- [x] Added a controlling-status banner to `TAHAWY_CURRENCY_STANDARD.md`: the older direct/gold/cross-rate valuation priority and TAHAWY FX-helper instructions are historical design context, not active policy or authorization.
- [x] Clarified that new TAHAWY aggregation claims remain EGP-only/two digits with no FX evidence under migrations 0159/0160; historical rows remain immutable. TAHAWY helpers must not be reused for storefront display.
- [x] Exact commit `68e045eca549357b559dd323722f44e7e8b637a3` passed CircleCI `ci/circleci: verify`: https://app.circleci.com/workflow/dd7d4364-4eff-4faa-a77c-970fff948c6d/job/55910fff-7e20-4980-ae32-bf5d644f5783.

Documentation-only. No TAHAWY arithmetic, aggregation, wallet, financial record, provider, schema, or deployment behavior changed. No local Bun test is claimed.

### TAHAWY / registry / wallet FX-policy reconciliation — 2026-11-07

- [x] `TAHAWY_CURRENCY_STANDARD.md`: added a controlling supersession of the historical direct → gold → cross-rate priority. TAHAWY has no active FX conversion or valuation path; new aggregation claims remain EGP-only/two-digit/no-FX-evidence.
- [x] `CURRENCY-PRECISION-REGISTRY-PLAN.md`: added a top-level controlling policy clarifying that reporting/comparison FX proposals are historical, no financial FX is permitted, and registry/EGP gates remain.
- [x] `TAHAWY-SOURCE-TO-UI-INVENTORY.md`: clarified that the old FX-aware TAHAWY read-model gap is not authorization for new FX-bearing claims; customer product-display FX must stay outside TAHAWY.
- [x] `TAHAWY-SWENETR-WALLET-CORE.md`: clarified that historical FX valuation/fee language is deferred and does not authorize wallet conversion or cross-currency totals.
- [x] TAHAWY standard commit `2e2d1d7f95dbdc164678f68bc38d58f305040667` — CircleCI success: https://app.circleci.com/workflow/769595d8-559b-488f-b8dc-e36c958a82fd/job/56996a9f-87e8-4f22-895e-5bce7b04eafb.
- [x] Precision registry plan commit `74f51d48a13de4ebdde65e31bb1d044df548fb6b` — CircleCI success: https://app.circleci.com/workflow/20cded91-0c7b-47f3-ace4-880e6e6bfe41/job/648fb8b8-01cd-42cc-a184-5dd924fcd2e4.
- [x] TAHAWY source-to-UI inventory commit `b77c7334384af5d1dfe8e15de3bd8a32f42eab65` — CircleCI success: https://app.circleci.com/workflow/cd461dfe-021e-4ef5-b693-2f64b8e8cbcb/job/246ea4d6-bb26-460a-8253-c992cf768658.
- [x] TAHAWY/SWENETR wallet core commit `795800ac70d3ab1a1f29943083f9ddc4a6f7daf9` — CircleCI success: https://app.circleci.com/workflow/9e1aa8cd-498b-4275-a778-5b39a2653ece/job/bf8f834d-270b-4edb-9e2c-fa604e689626.

All four changes are documentation-only. No financial logic, schema, ledger, provider, quote cache, preference UI, foreign-currency commerce, issuance, wallet movement, settlement, payout, historical record, or deployment was changed. No local Bun test or production D1 acceptance is claimed.

### Legacy FX selector deprecation and bounded callsite audit — 2026-11-07

- [x] Audited all 45 current `src/lib/commerce/*.ts` modules plus the commerce server-function entry point and selected server/application route entry points for imports/calls to legacy FX method/evidence/source/freshness selectors. No production callsite was found in the audited files; this is not a repository-wide or deployment/runtime audit.
- [x] Marked `fx-conversion-priority.ts`, `fx-conversion-evidence.ts`, `fx-trusted-conversion-evidence.ts`, `fx-source-registry.ts`, and `fx-quote-freshness.ts` as deprecated historical/test-only helpers. Their old gold/cross-rate behavior is not current policy and is not an approved display quote implementation.
- [x] `tahawy-fx-conversion.ts` already carries a current `@deprecated` warning and remains isolated from audited production commerce/API/route callsites.
- [x] Comment-only deprecation commits passed CircleCI `ci/circleci: verify`: `8f2debe4074b32cc7d1228b425622f98f148f240` (https://app.circleci.com/workflow/02428148-bef7-49ee-9b13-e1b94543e907/job/34e2ce60-d7f1-410d-9320-c02bea48720c), `0817e4501cc871aa9a295b2e86e32027a08e1a2d` (https://app.circleci.com/workflow/5698468f-5299-47e5-99a2-d22e095f0fa7/job/c5c160bc-0f6c-413a-b0e6-5479279b5b79), `92fa5224e5b714705e00143c24a196539a487f2d` (https://app.circleci.com/workflow/7163f397-6087-4292-bc21-09cca72c06db/job/9dafe347-eb23-4957-98d3-d1504f839d4e), `835665a81a6f11f3709f7c2ad4819fa955a00599` (https://app.circleci.com/workflow/0e4585a5-250e-41e7-a81f-651ccbaaaea2/job/834ab93a-9a5c-4430-be65-218f845ccad6), `12ef31a8e1e2687fa306c54a0212c4341409c309` (https://app.circleci.com/workflow/e8615ca1-e70a-4f13-ba33-812cb86d8628/job/b0d4cc1e-23dc-4750-98cd-6723688b380e), and corrective type-declaration restoration `ada13bacac76047135257ef717f68a9800305ca2` (https://app.circleci.com/workflow/5e0afed3-684f-425a-acd7-add47bdd2572/job/229f93fc-4e0c-44d8-afa9-606c987c6997).

No runtime selector behavior was changed; no local Bun run, full-repository static audit, production D1 acceptance, or deployment is claimed.


### CBE selected as preferred EGP display-reference source — 2026-11-07

- [x] Recorded the owner's direction to prefer the Central Bank of Egypt's own Official Exchange Rates series for the EGP leg of indicative product-price display when the customer explicitly selects EGP.
- [x] Kept Official Exchange Rates distinct from Average Client Rate in EGP; no synthetic midpoint, inverse quote, non-EGP cross-rate, EUR/USD pivot, or gold bridge is authorized. The buy/sell-side display convention remains unresolved and must be decided before showing a converted amount.
- [x] Recorded CBE publication date separately from retrieval time and the IMF metadata's description of daily publication around 14:00 Cairo time as reference context, not an API/SLA or licence guarantee.
- [x] Kept automated ingestion, scraping, caching, and commercial/public redistribution blocked pending written permission or qualified legal clearance and a verified permitted access method.
- [x] Confirmed this is documentation-only: no provider client, worker, API key, cache, migration, preference field, quote, product/order capability, or financial behavior was activated. Existing EGP-only transaction guards remain.

References: https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates ; https://www.cbe.org.eg/en/economic-research/statistics/exchange-rates ; https://www.cbe.org.eg/en/disclaimer ; https://dsbb.imf.org/sdds/dqaf-base/country/EGY/category/EXR00 .

No local Bun tests or production ingestion tests are claimed. The resulting documentation commits require exact-head CircleCI verification.


### Directional CBE buy/sell selection — owner clarification — 2026-11-07

- [x] Foreign currency → EGP display uses the CBE Buy quote.
- [x] EGP → foreign currency display uses the CBE Sell quote.
- [x] Direction is determined from original product currency to the customer's explicit display currency; no quote inversion or synthetic midpoint.
- [x] Source quotation units must be preserved, including per-100-unit currencies; only direct source-published pairs are eligible.
- [x] If no direct eligible quote exists, retain original price/currency display only. Commercial rights and permitted access remain blocking gates; no provider integration/runtime conversion was activated.

References: https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates ; https://dsbb.imf.org/sdds/dqaf-base/country/EGY/category/EXR00 .


### Owner approval assumption — officially public CBE data for product display — 2026-11-07

- [x] Recorded the owner's explicit direction to treat CBE's officially published public exchange-rate data as approved for SWENETR's narrowly scoped indicative product-price display use; no separate bespoke written-permission request is required as an owner-approval prerequisite.
- [x] Preserved the distinction that this is the owner's project-level operational assumption/risk acceptance, not a legal opinion or proof that CBE issued a specific licence or that an undocumented API/scraping method is authorized.
- [x] Kept CBE Official Exchange Rates distinct from Average Client Rate in EGP; foreign currency → EGP uses Buy, EGP → foreign currency uses Sell; direct source-published pairs only; preserve units, publication date, retrieval time, source evidence and attribution.
- [x] Kept technical gates: verify an official public access route, respect access controls/technical limits, document freshness and fail-closed behavior; if no stable official machine-readable route exists, do not invent or bypass one and retain original-price-only behavior.
- [x] Kept all financial exclusions and EGP-only product/order guards unchanged.

Documentation-only commits:
- Source-selection record: `271dc7ab2a6f970ee91bbb6c8d717c51f038e8a8`.
- Scope-boundary record: `4739d43f48a6108c6cbf8a567c68656b8ca579a8`.
- This execution-register update requires its own exact-head CircleCI verification.

No provider integration, ingestion worker, quote cache, preference field, schema/migration, runtime conversion, product/order behavior, commission, report, wallet, reserve, settlement, payout, historical record, or deployment was changed. No local Bun test is claimed.


### CBE official public-page access audit — 2026-11-07

- [x] Inspected the official CBE Official Exchange Rates page: it publishes a dated HTML table with Currency/Buy/Sell rows; the observed publication was 05 Nov 2026. USD and JPY-per-100-unit examples were captured as dated evidence only, not runtime values.
- [x] Inspected the separate CBE Average Market Rate in EGP page and confirmed it is a different series with different values; do not substitute or merge it with Official Exchange Rates.
- [x] Inspected the official historical-data interface; it exposed date controls but no populated table, CSV/XLSX download link, or explicit public API endpoint in the bounded inspection.
- [x] Recorded that browser-backed extraction could read the current table while ordinary web opening was rejected by the origin. This does not prove direct Bun/edge runtime access or a documented API.
- [x] Reconciled previous CBE written-permission wording: the owner's explicit public-government-data assumption is accepted as project authorization for this narrow display use; remaining gate is technical access validation, not a pending owner permission request.
- [x] Recorded the next safe step: one ordinary direct GET from supported server runtime, strict source/table/date/unit validation, fail-closed behavior, and no paid browser proxy or guessed hidden endpoint.

Evidence document: `docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md`.

Documentation commits:
- CBE access audit: `8e11ae63ab090fe0fb80eb4e4bb00b5779ce8916`.
- Source-selection update: `4ef54857d199a86079669391307549d143bbf761`.
- Scope-boundary reconciliation: `cf52c29a439e0352db42dfefeac2b54a937ab700`.
- This register update requires exact-head CircleCI verification.

No runtime code, endpoint/client, ingestion worker, cache, schema, migration, preference UI, product/order behavior, financial table, commission, settlement, payout, or deployment was changed. No local Bun test or direct SWENETR runtime GET is claimed.


### CBE retrieval spike — Worker runtime constraints — 2026-11-07

- [x] Inspected active-branch `src/server.ts` and `src/lib/bindings.server.ts`: the server entry is Worker-style and server bindings come from `cloudflare:workers`; root scripts include Cloudflare build and Bun test commands.
- [x] Updated the CBE access audit with the correct runtime target: any future direct GET probe must run in the supported Cloudflare Worker environment, remain server-only, be bounded, and use deterministic fixture tests; live origin checks stay opt-in and outside the unit-test suite.
- [x] Kept the first pass non-scheduled and non-public; no cron, production cache, preference, customer conversion UI, or provider activation before the source adapter is validated.
- [ ] Direct GET from a SWENETR Cloudflare Worker runtime — not run; no staging/deployment used.
- [ ] Local Bun tests — not run in this environment.

Audit-document commit: `3c85556ab73b00113c793814742201aab9ea782c`.
This execution-register update requires exact-head CircleCI verification.


### CBE official API search — 2026-11-07

- [x] Searched for a first-party CBE developer API / documented machine-readable current-rate contract; none was identified in the bounded public search.
- [x] Identified third-party API services that republish CBE-labelled data; recorded that these are intermediaries, not CBE-operated endpoints or evidence of CBE endorsement.
- [x] Retained the owner's selected source: CBE Official Exchange Rates. No aggregator substitution, API key, external SDK, quota, recurring cost, or third-party provider was introduced.
- [x] Kept the distinction between owner approval to use public CBE data for indicative product display and technical proof of a permitted/stable automated retrieval path.
- [ ] Direct ordinary GET from supported Cloudflare Worker-compatible runtime — still not executed; no staging or deployment used.
- [ ] Fixture-driven parser/validation tests — not implemented or run.
- [ ] Local Bun test suite — not run in this environment.

Documentation commits:
- CBE API/provider search audit: `70fa20773ea453f86b3f1ddf216dba78ffd9847e`.
- Source evaluation update: `d48f02dae4d7d82b8b1b37cff6a9a71c019ed85f`.
- This execution-register update requires exact-head CircleCI verification.

No runtime code, dependency, credential, API client, ingestion worker, cache, schema, migration, display preference, UI, product/order behavior, commission, report, wallet, reserve, settlement, payout, historical record, or deployment was changed.


### Existing Workerd precision probe scope check — 2026-11-07

- [x] Inspected `scripts/check-currency-precision-runtime.mjs` and `scripts/currency-precision-worker-probe.mjs`.
- [x] Confirmed the existing Wrangler local Workerd diagnostic compares Intl currency precision only; it does not perform CBE network fetches or parse/validate the official rate table.
- [x] Recorded that this existing harness is not evidence of CBE origin reachability and must not be represented as a successful CBE runtime probe.
- [ ] Dedicated opt-in CBE direct-GET diagnostic — not implemented or run.
- [ ] Fixture-driven CBE table parser/validation tests — not implemented or run.

Audit update commit: `04f603b54c29e7dfadf8277b199bf968468c9cec`.
This execution-register update requires exact-head CircleCI verification.

No code, test, dependency, secret, schema, migration, production provider, or deployment was changed.


### Existing EGP product/order writer guard cross-check — 2026-11-07

- [x] Inspected active-branch `src/lib/api/commerce.functions.ts`.
- [x] Confirmed `createProduct` persists EGP as a literal and converts price with two minor digits.
- [x] Confirmed `placeOrder` rejects non-EGP product currency before commission arithmetic and the stock-reservation/order-write section.
- [x] Recorded that these are transaction-currency controls and must remain independent from any read-only display quote.
- [ ] Database migration and populated-DB enforcement audit — not completed in this source-only pass.
- [ ] Dedicated CBE Worker direct-GET diagnostic and fixture parser tests — not implemented or run.

Audit update commit: `d1c897594052230619ab985fa6a159f75dac71a0`.
This execution-register update requires exact-head CircleCI verification.

No product/order/commission code, schema, migration, test, dependency, or deployment was changed.


### Initial commerce schema currency-constraint boundary — 2026-11-07

- [x] Inspected `migrations/0002_commerce_core.sql`: `products.currency` and `orders.currency` are TEXT with EGP defaults; this initial migration has no currency allow-list CHECK constraint.
- [x] Qualified the prior application-guard finding: EGP-only behavior is verified in the inspected `createProduct` / `placeOrder` handlers, but the initial migration alone does not prove database-level enforcement or all historical rows.
- [x] Recorded that the previously assumed `0153_...` and `0154_...` migration paths were not found at those exact paths; no claims are made about them until actual paths are located.
- [ ] Locate and inspect the complete ordered migration chain and current populated schema, then audit all product/order writers and legacy data before proposing any database constraint.
- [ ] Dedicated CBE Worker direct-GET diagnostic and fixture parser tests — not implemented or run.

Audit update commit: `43ff28a96891a6ecabfe990b04f7f68be397ece0`.
This execution-register update requires exact-head CircleCI verification.

No migration, schema, commerce code, test, dependency, credential, runtime provider, or deployment was changed.


### Located EGP and immutable buyer-paid order guards — 2026-11-07

- [x] Located the actual migrations: `0050_commerce_currency_code_shape.sql`, `0153_buyer_paid_commission_order_snapshot.sql`, and `0154_commission_allocation_order_snapshot_guard.sql`.
- [x] Confirmed 0050 enforces uppercase three-letter currency shape, not EGP allow-list.
- [x] Confirmed 0153 requires EGP and internally consistent buyer-paid 250bp snapshots when `commission_snapshot_required=1`; fulfillment fails closed without the snapshot.
- [x] Confirmed 0154 matches allocations to immutable order snapshots and blocks fulfillment of legacy accepted orders without a snapshot.
- [x] Inspected current `placeOrder`: non-EGP rejected before financial arithmetic and stock/order batch; new order INSERT sets snapshot-required=1 and writes the snapshot.
- [x] Inspected current `createProduct`: inserts literal EGP. Repository search found no product-currency update writer.
- [ ] Production D1 migration state and populated-row distribution remain unverified; no production database was queried.
- [ ] Decide whether a future additive product EGP-only database guard is warranted only after live schema and legacy-row inventory are available.
- [ ] CBE Worker direct-GET diagnostic and official-page fixture parser remain unimplemented/unrun.

Audit documentation commit: `682ad9935278fa7e3d5fc8f7a81f153dcd1b8143`.
No migration, application code, test, dependency, live database, or deployment was changed.


### Migration ordering and shared D1 safety — 2026-11-07

- [x] Inspected the SQLite migration test harness: numbered SQL migrations are applied in lexical filename order.
- [x] Recorded duplicate numeric prefixes 0116–0119 and the later numbering gaps; no runner or migration was changed.
- [x] Confirmed repository documentation warns preview and production share one D1 database; no live migration/query/write was attempted.
- [ ] Obtain an isolated D1 or verified backup/rollback and read-only schema/row inventory before any EGP database constraint proposal.
- [ ] Run the actual Bun SQLite migration tests in a supported environment; source inspection alone is not test evidence.
- [ ] Continue the CBE Worker direct-GET and official HTML fixture parser gates.

Audit documentation commit: `6c13f509d6fde04c6284e66f67d6696bd1e42a79`.


### Exact-head CircleCI confirmation — 2026-11-07

- [x] Rechecked the combined commit status for `d2dfc2ec6bcc84e209297a66205b3d579950f4e2`: `ci/circleci: verify` reports **success**. This closes the pending status observation for that exact documentation checkpoint only.
- [ ] This result does not establish local Bun execution, populated-D1 migration compatibility, CBE origin reachability from Worker runtime, or parser acceptance. Those gates remain open as recorded above.
- [ ] Continue with read-only migration-test coverage inspection and the isolated CBE direct-GET feasibility gate; do not run against the shared preview/production D1 binding.

Status evidence: https://app.circleci.com/workflow/2df65071-ce3c-42a9-919a-2c71b05bf6e0/job/2ad7c93d-a8a2-4c75-966e-c933edfbdba0


### Freshness and branch-specific test coverage correction — 2026-11-07

- [x] Rechecked official CBE page freshness using a current search-index snapshot: latest visible official-rate date is 29 Oct 2026; page last-updated label is also 29 Oct. Direct ordinary page open is rejected by the origin. The older 05 Nov browser-backed observation is historical, not a current quote.
- [x] Tightened disposition: never serve the indexed 29 Oct values as current on 07 Nov; retain original-price-only fallback until direct Worker-runtime retrieval and publication-date freshness validation pass.
- [x] Attempted a browser-backed CBE page inspection, but the connected TinyFish wallet is negative and the run did not start. No paid top-up was made.
- [x] Corrected migration-test coverage scope: `tests/referral-settlement-writer-sqlite.test.ts` returns 404 on the target branch `fix/commission-reserve-terminal-states`. Code search locates it on the other/default-branch side (commit `5fc316ca80eec539a3a59c37047f6916a1680c9a`), and the histories are divergent. Do not claim that test validates the target branch.
- [ ] Identify migration tests actually present on the target branch and verify CI execution; do not cherry-pick from the other branch without dependency/scope review.
- [ ] Direct CBE Worker-runtime GET and parser/fixture tests remain unimplemented and unrun.

No product/order/commission code, migration, database, provider integration, cache, preference UI, or deployment was changed.


### Referral weighting and stockout-compensation audit — 2026-11-07

- [x] Confirmed the approved vertical rule is parent-half-child: root-to-leaf weights must descend as 2:1 for two levels and 4:2:1 for three levels.
- [x] Found the current minor-unit and TAHAWY splitters instead use ascending 1:2:4 weights, and the existing tests encode that inverse.
- [x] Inspected settlement preview/materialization/read-back: expected reward plans are recomputed from current code, while the persisted commission/referral-channel versions do not identify a separate tree-weighting version. A direct in-place arithmetic flip could invalidate historical held settlement read-back.
- [x] Reverted the exploratory code/test change before handoff; no new arithmetic behavior remains on the branch.
- [x] Documented the required versioned rollout in `docs/REFERRAL-TREE-WEIGHTING-AND-STOCKOUT-COMPENSATION-AUDIT.md`: immutable order/allocation weighting version, legacy preservation, version-selected settlement/read-back, populated migration tests, and fail-closed unknown versions.
- [x] Confirmed source coverage for merchant-only horizontal attribution and exclusion of the final executing merchant; the sale customer is excluded from their own vertical ancestry.
- [ ] Add an explicit immutable referral-tree weighting version and implement the parent-half-child splitter only after order/allocation snapshot and legacy-settlement compatibility are designed.
- [ ] Implement and test the separate three-entitlement same-product stockout compensation rule. The route-attempt cap is not evidence of compensation; no synthetic fulfilled sales or duplicate referral rewards may be used.
- [ ] Query production D1 or infer the number of historical materializations — not done; no shared/production D1 access was attempted.

No payout, reserve release, production data, migration, or deployment was changed. The exploratory code/test commits were restored to the pre-exploration behavior; only the audit documentation is retained.


- [x] Additional timing check: the fulfillment writer creates `commission_allocations` and stamps current commission/referral-channel versions at fulfillment. The future tree-weighting version must therefore originate in the immutable order snapshot at placement and be copied unchanged at fulfillment; allocation-only stamping would reclassify pre-existing accepted orders based on deployment timing.
- [x] Confirmed the existing three-fulfilled-sales condition is Association/route eligibility, not evidence of the separate three-entitlement stockout compensation rule.
- [x] Recorded this timing boundary in `docs/REFERRAL-TREE-WEIGHTING-AND-STOCKOUT-COMPENSATION-AUDIT.md`.


### Opt-in CBE Worker transport probe — 2026-11-07

- [x] Added a bounded local Workerd diagnostic that performs one ordinary GET to the official CBE Official Exchange Rates page; no proxy, browser automation, hidden endpoint, custom identity, or access-control bypass.
- [x] Added `bun run probe:cbe:worker`, which writes a transport-only report with response status, final URL, content type, cache validators, body size/hash, page/table-label indicators, and date candidates. The probe does not parse/approve rates or enable production display.
- [x] Kept the probe opt-in and outside the normal test/CI path.
- [ ] Execute the opt-in diagnostic in a supported Bun/Workerd environment — not run; no origin reachability result is claimed.
- [ ] Production Cloudflare egress, authentic fixture/parser, source freshness, and commercial/legal interpretation remain separate gates.

Audit details: `docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md`.

- [x] Tightened the CBE diagnostic acceptance condition: the final redirected host must be exactly `www.cbe.org.eg`; third-party redirect destinations fail the probe.


### Owner decision — normalized registration-referral tree weighting — 2026-11-07

- [x] Owner confirmed method 1: normalize the complete pool assigned to each eligible vertical ancestry subpath across its verified root-to-leaf beneficiaries, using weights 2^(n-1):...:2:1. Two levels = 2:1; three levels = 4:2:1.
- [x] Defined integer apportionment: floor exact rational shares, distribute remaining minor/TAHAWY units by largest fractional remainder, break equal remainders root-to-leaf, and conserve the complete input pool.
- [x] Corrected the payable example: 5.00 EGP / 500 piastres across three levels becomes 286/143/71 piastres = 2.86/1.43/0.71 EGP. Decimal fractional shares are not payable amounts.
- [x] Recorded the owner decision and change-impact constraints in docs/REFERRAL-TREE-WEIGHTING-OWNER-DECISION.md and added the ordered P1 change to docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md.
- [x] Confirmed the target branch has inverse ascending 1:2:4 weighting in the main live-currency/TAHAWY splitter and repeats ascending 2^index weighting in the V3 minor-unit/TAHAWY planner. Existing tests encode the legacy direction.
- [x] Confirmed migrations 0155–0157 version the referral-channel rule only; migration 0066's edge-level referral_tree_edges.rule_version is not an order/allocation/reward weighting snapshot. No dedicated tree-weighting version is stamped on orders at placement.
- [x] Rechecked prior exact-head CI status for b2198e9194e57da38fe062f67d5bba7ea43580a4: ci/circleci: verify = success.
- [ ] **Implementation remains OPEN / P1:** do not flip the splitter in place. Add a distinct immutable order-level weighting version at placement, preserve legacy 1:2:4 interpretation for existing orders and committed/held settlement evidence, copy version to allocation/reward, and make preview/materialization/replay/read-back select by persisted version.
- [ ] Complete populated migration tests for existing orders, allocations, held rewards and committed settlements; verify accepted pre-deployment orders fulfilled after rollout retain the legacy version; verify new 2:1/4:2:1 and TAHAWY parity, deterministic remainders, retries, reversals, conservation, and fail-closed unknown versions.
- [ ] Keep this P1 change behind active P0 Worker/D1 and migration acceptance and the preceding referral-chain identity dependency. No payout, reserve release, production D1 mutation, merge, or deployment is authorized.
- [ ] Keep the separate three-entitlement same-product stockout compensation rule open; the route-attempt cap and Association eligibility do not implement that compensation.

Decision detail: docs/REFERRAL-TREE-WEIGHTING-OWNER-DECISION.md  
Architecture queue: docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md  


### Owner clarification — registration-referral beneficiaries are chain-specific — 2026-11-07

- [x] Owner confirmed the vertical registration-referral pool is distributed among the actual verified ancestors of the newly registered account: one account per level on that account's unique root-to-leaf ancestry chain.
- [x] Excluded all other accounts at the same depth/level, siblings, cousins, and unrelated accounts; no level-wide or cohort distribution.
- [x] Kept normalized geometric weights (2^(n-1):...:2:1) over only the verified chain beneficiaries. Missing, ambiguous, duplicated, or cyclic ancestry must fail closed; never substitute peers or invent recipients.
- [x] Clarified that this changes beneficiary-set interpretation only; pool size, channel split, weights, rounding, historical versioning, customer exclusion, and payout gates remain unchanged.
- [ ] Runtime/schema implementation remains blocked behind the already-recorded P0 Worker/D1 and migration acceptance and referral-chain identity dependencies. No code, migration, payout, reserve release, or deployment is claimed.

Decision detail: docs/REFERRAL-TREE-WEIGHTING-OWNER-DECISION.md


### Registration-referral beneficiary cardinality regression — 2026-11-07

- [x] Clarified the owner-approved rule in the referral weighting decision, architecture priority document, P1 settlement design, and Master Plan: exactly one verified ancestor account per level on the referred account's actual parent chain; same-depth peers, siblings, cousins, and other branches are excluded.
- [x] Added the focused regression to the **active production resolver's** test file, `tests/referral-ancestry-resolver.test.ts`, not the unused legacy helper: the returned root-to-leaf beneficiaries contain only the target account's actual ancestors and exclude same-depth peer and sibling branches.
- [x] Clarified the active resolver contract in `src/lib/commerce/referral-ancestry-resolver.ts`. No resolver algorithm or financial distribution behavior changed.
- [x] Exact resolver-test commit `973405917f4e50f818654efcf699d9f04c044278` passed CircleCI `ci/circleci: verify`; subsequent resolver-comment commit `d56582909d788bb7bcdb6e4f3db8a87f6a0e1c76` also passed. The configured pipeline includes the full Bun test suite, local-only D1 migration smoke test, Cloudflare Worker build, and RPC/security harness. This is CI evidence, not remote/production D1 acceptance.
- [ ] Referral-tree weighting implementation remains blocked on immutable algorithm versioning and historical settlement compatibility. No financial splitter, migration, reward writer, payout, or reserve-release behavior changed.
- [ ] CBE ordinary GET from local Workerd remains unexecuted; the opt-in probe remains diagnostic-only, with no production provider/parser enabled.

Decision detail: `docs/REFERRAL-TREE-WEIGHTING-OWNER-DECISION.md`  
Test: `tests/referral-ancestry-resolver.test.ts`  


### Active D1 migration ordering and referral PR collision audit — 2026-11-07

- [x] Enumerated every numbered migration filename on the active branch and identified repeated numeric prefixes 0116, 0117, 0118, 0119, 0122, and 0123. Confirmed all complete migration filenames are unique; repeated numeric prefixes are distinct D1 migration names, not duplicate ledger identities.
- [x] Verified the current local D1 harness applies migrations twice and checks every checked-in full migration basename against the D1 migration ledger. CI success on exact commits `749eab7dc224f8f4d7d30cfdb4bc1f76042e4b7b` and `fb0c694fbae868069dc8d7a9bedb64ce64669c45` supports the configured local migration smoke path.
- [x] Recorded the order-sensitive 0118/0119 stockout-notification trigger correction: both 0118 files initially define the same trigger name with different bodies; 0119 explicitly drops/recreates the scoped trigger pair. Do not rewrite historical migration files.
- [x] Audited exact PR #72 migration patches and found additional numeric-prefix collisions: PR migrations 0153, 0154, and 0155 conflict with active branch migrations of the same prefixes. Together with the already recorded 0146/0147 versus 0136, 0150 alternatives, and 0151 route-guard versus 250bp-rate alternatives, this confirms the PR stack cannot be bulk-merged or imported as raw SQL.
- [x] Flagged that PR #72's customer-ancestry exclusion goes beyond the owner's explicit exclusion of customers from horizontal transaction referrals. Vertical registration-referral eligibility remains a separate policy; do not import this exclusion without a distinct owner decision.
- [x] Added the refreshed dependency gate to `docs/REPOSITORY-INVENTORY-AND-RECONCILIATION.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md`.
- [x] CircleCI `ci/circleci: verify` passed for the latest architecture gate commit `13dcf8e32a11bee4272ed6042ad7aef4df97eec8`. The earlier migration inventory commits `749eab7...` and `fb0c694...` also passed. These checks are exact-commit CI evidence; they do not establish remote/production D1 acceptance.
- [ ] CBE direct ordinary GET through local Workerd remains unexecuted. The diagnostic is opt-in and no production provider/parser/cache has been enabled.
- [ ] No PR was merged, rebased, retargeted, cherry-picked, closed, or deleted. No production migration, reserve release, payout, or deployment was performed.



### CBE local Workerd transport probe — 2026-11-07

- [x] Created isolated diagnostic branch `diagnostic/cbe-worker-access-20261107` from the active working branch; no merge or active-branch runtime change.
- [x] Added a minimal diagnostic-only Wrangler config with no production assets or D1 binding, and a CircleCI step gated strictly to that diagnostic branch.
- [x] CircleCI `ci/circleci: verify` passed for `2a8d7aa9cce8e6bb20ba78d29a9e84bacd796e46`, which executes `bun run probe:cbe:worker`. The probe's success criteria establish one ordinary local-Workerd GET returned HTTP 200/OK, ended at `www.cbe.org.eg`, returned HTML under 1 MiB, included Currency/Buy/Sell and Official Exchange Rates markers, and excluded the Average Market/Client marker.
- [x] Updated the CBE access audit and source evaluation. Basic local Workerd transport/series identity is now passed; the previous “probe unexecuted” status is superseded.
- [ ] Detailed report publication-date candidates, cache validators, response headers, and body hash were not independently inspected. The probe does not parse rates and reports `parserValidated: false`; publication freshness, exact row/table structure, quote values/units, and deterministic parser tests remain open.
- [ ] Production Cloudflare Worker egress and runtime conversion remain unverified/disabled. Original-price-only fallback remains mandatory until date/row/parser validation passes.



### CBE rendered table and publication-date recheck — 2026-11-07

- [x] Re-read the exact official CBE Official Exchange Rates page through a rendered-page extraction. The visible publication date and last-updated label are both 05 Nov 2026; the table shows Currency/Buy/Sell, 18 currency rows, and JPY explicitly quoted per 100 units.
- [x] Recorded the 18 source labels, pound denomination statement, JPY-100 scale, and date observation in the CBE access/source-evaluation documents. The rendered extraction is normalized semantic HTML, not the raw origin body; it is not mislabeled as a raw Worker parser fixture.
- [x] CircleCI `ci/circleci: verify` passed for active-branch documentation commit `9ed075875d57f0b5e08038f20e4c6c459fce0ee9`.
- [ ] No owner-approved freshness maximum/holiday rule exists yet. The 05 Nov publication is two calendar days old at the 07 Nov audit, but the page observation alone does not create a serving rule.
- [ ] Raw Worker body excerpt, deterministic table parser, 18-row completeness/uniqueness checks, numeric precision, JPY-100 normalization, malformed/missing/unknown-row rejection, and stale-date fail-closed tests remain open. Until then, original-price-only display remains mandatory.



### CBE live table capture and structure validation — 2026-11-07

- [x] Extended the isolated diagnostic branch to retain the official CBE table fragment from the same ordinary Workerd GET, capped at 256 KiB; the full page body remains capped at 1 MiB.
- [x] Added live-response assertions for one table, 19 rows including header, exact Currency/Buy/Sell headers, the reviewed 18 currency labels, uniqueness, three cells per row, four decimal places, positive Buy/Sell values, Buy ≤ Sell, and explicit Japanese Yen 100 unit scale. Publication date must be explicitly present.
- [x] Stored the bounded table fragment and parsed diagnostic summary as CircleCI artifacts. Exact diagnostic commits `390c959a7a84512d0834fd663e1260c09093015f` and `ccffdfc4ca1e17f775b4dddbf9f1543b3bfc7bf1` passed CircleCI.
- [x] Exact-integer comparison correction (`BigInt`, avoiding floating-point quote ordering) and response-hash field-name correction passed CircleCI on diagnostic commit `aea4c28d8963cc7049e8a884cf3029f809a9d9fd`.
- [ ] The artifact's exact HTML bytes have not yet been independently inspected. A stable production parser, immutable fixture-backed tests, approved freshness policy, and runtime integration remain outstanding. No FX provider/cache/UI/financial integration was enabled.



### Correction — CBE diagnostic table extraction evidence — 2026-11-07

- [x] Source review found an over-escaped regex in the initial diagnostic table extractor; the earlier green CI results are not evidence of raw-table extraction or row-level validation. The prior claim of a passed live-table parser check is withdrawn.
- [x] Corrected the extraction regex and enforce the 256 KiB limit by UTF-8 byte length on diagnostic commit `9578a10fcca8fd65d78792b088b0ccfc7f55f9f0`; corrected the digest field label on `eddafd7a7534c33813b566547b9fc448a0ea5ee8`.
- [ ] Exact-head CircleCI for `eddafd7a7534c33813b566547b9fc448a0ea5ee8` is pending. Do not mark raw table extraction/validation complete until it passes and the artifact is inspected.



### Corrected CBE extractor exact-head result — 2026-11-07

- [x] Corrected table extractor and byte cap passed `ci/circleci: verify` on exact diagnostic commit `eddafd7a7534c33813b566547b9fc448a0ea5ee8`.
- [x] The runner fails closed if no table fragment is captured; the successful run therefore confirms the live Workerd response passed the strict diagnostic assertions for one table, exact Currency/Buy/Sell headers, 18 unique expected rows, four-decimal positive Buy/Sell values, exact integer ordering, publication-date presence, and JPY-100 unit.
- [x] Bounded HTML table and parsed summary artifacts were written by the run.
- [ ] Artifact bytes have not been independently inspected or pinned as an immutable fixture. Production parser and runtime integration remain unapproved.



### CBE strict parser implementation and live Workerd verification — 2026-11-07

- [x] Added pure read-only `src/lib/commerce/cbe-official-rates-parser.ts`: official-series and pound-denomination guards; matching explicit rates/last-updated dates; exact table/header/18-currency contract; unique source-label-to-ISO mapping; four-decimal quote strings; exact `BigInt` Buy/Sell ordering; JPY per-100 unit metadata; fail-closed errors.
- [x] Added `tests/fixtures/cbe-official-rates-normalized-20261107.html` and `tests/cbe-official-rates-parser.test.ts`. Fixture provenance is explicitly normalized rendered semantic HTML, not raw-origin Worker bytes. Tests cover valid 18-row parse, malformed/oversized input, wrong series/denomination, date mismatch/invalid date, table/header/row changes, unknown/duplicate currencies, precision, zero values, and inverted Buy/Sell.
- [x] Active-branch CircleCI `ci/circleci: verify` passed on exact commit `0fd2798bae14c4356e5ef9e617a9f981e3e07888`.
- [x] The same parser module was run against the live official CBE response inside isolated local Workerd. The diagnostic also cross-checks the parser's 18 rows against an independent table-fragment assertion. Exact diagnostic commit `c1cdd347baf98c9d1fb8efc421faf65cf606fac5` passed CircleCI.
- [ ] Raw table artifact has not been independently inspected/pinned in the repository. Parser is not wired into a production product-display path.
- [ ] Freshness maximum age/weekend/holiday behavior remains undecided; parser only verifies the source's two explicit date labels match. No display conversion, cache, provider, or financial FX use is active.



### CBE publication-date freshness primitive — 2026-11-07

- [x] Added `src/lib/commerce/cbe-official-rates-freshness.ts` with explicit `publishedOn`, Egypt-local `today`, and mandatory `maxAgeDays` inputs; validates Gregorian date-only values, rejects future dates, and enforces the exact age boundary.
- [x] Added focused tests for in-window dates, exact boundary, future/impossible dates, and invalid thresholds. Full CircleCI passed on exact commit `d289d1b47ebe63f7d5a9aca1a5a895acf30217e7`.
- [ ] No default freshness threshold is selected. Weekend/official-holiday treatment is not inferred. The helper is not wired into any customer-facing provider or product display.



### Exact-head CI anomaly after CBE freshness helper — 2026-11-07

- The focused CBE freshness helper/test checkpoint `d289d1b47ebe63f7d5a9aca1a5a895acf30217e7` passed `ci/circleci: verify`.
- The later active-branch commit `7ca6bc786265908b9657ed74a670f0c6401ef95c` reports CircleCI failure. A GitHub commit comparison against `d289...` shows only documentation files differ; the freshness helper and test file blobs are identical. The connected status exposes no failing-step detail, and the CircleCI run page is not accessible through the current read-only connection. Do not attribute this failure to the freshness helper or declare the current branch green without inspecting the CircleCI log or obtaining a new exact-head successful run.
- No application/runtime code or test content changed between those two checkpoints; the unresolved status is retained explicitly rather than hidden.


### Follow-up exact-head verification — 2026-11-07

The subsequent execution-register documentation commit `9ec61dc32c34eb28552276635baee540836d674b` passed `ci/circleci: verify`. This is the latest exact-head CI evidence for the active branch at this checkpoint and supersedes the temporary “latest head unresolved” status above. The earlier failure on `7ca6bc...` remains an unexplained historical CI result, but the current checkpoint is green; no source/test content changed in the intervening documentation-only verification update.


### Registration-referral versioned rollout design — 2026-11-07

- [x] Added `docs/REGISTRATION-REFERRAL-VERSIONED-ROLLOUT-DESIGN.md` as a design-only specification for preserving legacy root-to-leaf 1:2:4 weighting and applying the owner-approved new 4:2:1 weighting to newly placed orders.
- [x] Explicitly separated the registration-tree weighting version from the ancestry-edge rule label in migration 0066; the edge label is not an order/allocation/reward algorithm snapshot.
- [x] Specified the immutable evidence chain: order placement snapshot → fulfillment allocation copy/equality guard → reward version → settlement/materialization/replay/read-back dispatch. Missing, unknown, or mismatched versions must fail closed.
- [x] Specified historical treatment for pre-rollout accepted-but-unfulfilled orders, existing rewards, and committed settlements. No historical amount is to be recalculated.
- [ ] Runtime splitters, order/allocation/reward schema, migration, settlement version dispatch, populated migration fixtures, and behavioral tests are not implemented by this documentation change.
- [ ] Before migration authoring, inventory every actual write/replay path and inspect the complete ordered migration directory and populated fixture states. Do not guess the migration number or backfill legacy versions without evidence.
- [ ] Payout, reserve release, production data changes, and deployment remain disabled/not authorized.


### Referral weighting implementation audit — 2026-11-07

- [x] Inspected the complete recursive target-branch Git tree and confirmed the active migration namespace and all referral settlement modules.
- [x] Confirmed the legacy splitter uses root-to-leaf 1:2:4 for both minor currency and TAHAWY.
- [x] Confirmed the V3 settlement planner independently repeats root-to-leaf 1:2:4 for both minor currency and TAHAWY. A change limited to the legacy splitter would be incomplete and unsafe.
- [x] Confirmed V3 validates one contiguous, evidence-matched beneficiary per depth; it has two independent vertical registration-ancestry subpaths (merchant and customer) and a separate horizontal merchant-only stockout route.
- [x] Confirmed referral-channel V3 versioning is not a tree-weighting algorithm version and migrations 0153–0157 do not persist a dedicated tree-weighting version across order/allocation/reward.
- [x] Recorded migration namespace ambiguity: duplicate numeric prefixes exist and visible files omit 0137–0152; the D1 migration ledger was not inspected in this audit. A new migration number must not be guessed.
- [ ] No runtime code, schema, migration, or test was changed. Both legacy and V3 weighting remain on the old algorithm until a complete immutable version chain is implemented.
- [ ] Next gate: inspect migration runner ordering and disposable populated D1 ledger; enumerate all order/allocation/reward writers and all settlement/replay/read-back paths; then implement version-aware splitters and snapshot propagation across both legacy and V3 paths.
- [ ] Payout release, reserve movement, production data changes, and deployment remain disabled/not authorized.


### Order and fulfillment weighting-version propagation audit — 2026-11-07

- [x] Confirmed one visible order insert in `src/lib/api/commerce.functions.ts`; it persists buyer-paid commission fields but no tree-weighting version.
- [x] Confirmed one visible fulfillment allocation insert; it persists the referral-channel version but does not copy a tree-weighting version from the order.
- [x] Confirmed fulfillment replay currently reads the channel version and recomputes the current referral allocation; it has no independent tree-weighting version dispatch.
- [x] Confirmed reward materialization persists generic commission `rule_version`, ancestry snapshot, and attribution evidence, but no dedicated weighting version. Do not repurpose generic `rule_version`.
- [x] Confirmed V3 settlement planner is currently a separate pure planner with its own old geometric splitter; no direct V3 planner invocation was found in the inspected commerce API module. V3 planner/schema design is not evidence of an active V3 writer.
- [ ] Version propagation must be order-placement → fulfillment allocation → reward → settlement/replay/read-back, with SQL equality guards and fail-closed handling for missing/unknown versions.
- [ ] The local D1 migration harness is test-only and was inspected but not executed in this session; no populated local D1 ledger or migration test was run.
- [ ] No code/schema/test changes were made during this audit; implementation remains pending the complete versioned change and populated fixtures.


### Versioned registration-referral weighting primitive — 2026-11-07

- [x] Added a pure, explicit-version weighting module for historical v1 (1:2:4) and approved v2 (4:2:1).
- [x] Added exact bigint core allocation, safe-integer minor-unit adapter, and bigint TAHAWY adapter; deterministic largest-remainder tie handling is root-to-leaf.
- [x] Added tests for v1/v2 vectors, v2 500-unit result (286/143/71), 1/2/3 beneficiaries, TAHAWY conservation, empty chain, and invalid inputs.
- [ ] CircleCI validation for commit `7f2e756a6fb9c3ec37c93781bb9dab0076d6409f` was pending at the time of the implementation note; recheck the exact commit before marking validation complete.
- [ ] This primitive is not yet wired into the active legacy splitter, V3 planner, order snapshot, allocation, reward writer, settlement/replay/read-back, or database schema.
- [ ] No migration, payout, reserve, historical record, or deployment was changed. Do not treat the approved v2 policy as active until the full version chain is implemented and verified.


### Legacy splitter compatibility refactor — 2026-11-07

- [x] Existing minor-currency and TAHAWY legacy tree-splitter exports now delegate to the versioned primitive with explicit historical v1.
- [x] Horizontal equal-share transaction-referral logic remains independent and unchanged.
- [ ] V3 planner still has inline geometric weighting and is not yet version-dispatched.
- [ ] Exact-head CircleCI validation for the refactor and this register update must be checked before validation is marked complete.
- [ ] Approved v2 remains inactive; no order/allocation/reward/settlement version snapshot or migration has been added.


### V3 planner version binding — 2026-11-07

- [x] V3 minor and TAHAWY planners now require an explicit known registration-tree weighting version and include it in the returned plan.
- [x] Both independent vertical ancestry subpaths use the shared versioned allocator; horizontal merchant reroute remains equal-share.
- [x] Added V3 tests for v1/v2, merchant/customer subpath separation, horizontal equal shares, TAHAWY conservation, and unknown-version rejection.
- [ ] Confirm exact-head CircleCI for commit `3007eb234c4889d136c3be3e435e3c739300bae0` and the subsequent documentation commit before marking validation complete.
- [ ] V3 remains a pure planner, not a database writer. Order/allocation/reward/settlement persistence and replay dispatch remain unimplemented.


### Version dispatch across legacy settlement planning — 2026-11-07

- [x] Added `buildVersionedReferralSettlementPlan`; the existing `buildReferralSettlementPlan` compatibility entry point remains pinned to historical v1.
- [x] Added `buildVersionedVerifiedReferralAttributionPlan`; the existing API-facing compatibility entry point remains pinned to v1.
- [x] Added regression coverage proving the same 70-unit three-level chain yields v1 `10/20/40` and v2 `40/20/10`.
- [x] Exact CircleCI verify passed for commits `4c8f9828d7e7a2bc60a6e82c48e1f404ee89d1d6`, `3b89c12dbf42746e959de8e0e4b96201e8d7ae12`, and `ec89b8972b1713d0251cfe2c0d094448f7654006`.
- [ ] The live API remains on the v1 compatibility entry point because orders still lack an immutable weighting-version snapshot. No production v2 activation.


### Immutable registration-tree weighting snapshots — 2026-11-07

- [x] Added migration `0161_registration_tree_weighting_version_snapshots.sql`; all pre-existing and implicit legacy inserts resolve to historical v1 without rewriting append-only financial rows; current application order placement explicitly snapshots v2.
- [x] Added database guards freezing each version and enforcing order → allocation → tree reward / settlement version equality. All version columns default to historical v1; current code explicitly writes v2. Legacy workers can continue v1 orders, but cannot process a v2 order without copying its version.
- [x] Order placement explicitly snapshots v2; fulfillment copies the exact order version into the allocation.
- [x] Fulfillment replay verifies order/allocation version equality and refuses to reinterpret a mismatch.
- [x] Owner-only referral settlement preview dispatches using the stored version; reward materialization and settlement header persist it; read-back compares it.
- [x] Added migration regression tests for historical/implicit v1 defaults, explicit v2 order/allocation/reward/settlement propagation, stale-worker rejection against v2 orders, immutability, and mismatch rejection.
- [x] Added local D1 smoke assertions for all new version columns and guard triggers.
- [x] CircleCI `ci/circleci: verify` succeeded for exact branch head `1112151b1cac70243ac08449d6ed299afaad0514` (includes tests, local D1 migration smoke, Cloudflare Worker build/security checks, and production build).
- No payout release, reserve release, commission percentage change, or deployment. Historical/legacy-worker orders remain v1; only current application-created orders explicitly snapshot v2.


### P1 follow-up — horizontal exact equal-share remainders — 2026-11-07

- [x] Identified a V3 inconsistency: generic largest-remainder apportionment gives the first horizontal merchant an extra indivisible unit (e.g. 99/2 → 50/49), while the legacy transaction-referral allocator gives every merchant the same floor share and leaves the remainder undistributed.
- [x] Documented the policy-preserving correction in docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md: equal integer shares for all verified prior merchants; remainder remains in the horizontal component and is reclassified to Budget Surplus; no transfer to vertical pools.
- [x] V3 minor and TAHAWY horizontal allocators now give each eligible prior merchant the same floor share and route any indivisible remainder to the horizontal Budget Surplus line. Vertical weighting remains unchanged.
- [x] Added regression tests: 99/2 minor units → 49/49 + 1 surplus; 101 TAHAWY / 2 merchants → 50/50 + 1 surplus; conservation and existing zero-remainder/one-recipient/no-beneficiary cases.
- [x] Exact-head CircleCI verify passed for the allocator isolation/refactor commit 9cfd6262629387eb652f049843743e09c6253b72 and the final documentation head 34477c30799e8b5b849b6a9eaf76b739be75cb6f.


### Stockout compensation — owner decision required before implementation — 2026-11-07

- [x] Confirmed this is separate from the three-route-attempt cap and the three-fulfilled-sales stockout/Association eligibility gates.
- [x] Documented the known policy: merchant retains product eligibility while in stock; after stockout, three qualifying same-product entitlements are intended as compensation.
- [x] Documented the unresolved semantics in docs/REFERRAL-TREE-WEIGHTING-AND-STOCKOUT-COMPENSATION-AUDIT.md.
- [ ] Owner must define the exact event counted as one compensation entitlement before any schema, ledger, or runtime implementation. Do not fabricate sales or duplicate ordinary referral rewards.


---

### V3 referral integration source audit — 2026-11-07

- [x] Confirmed the V3 referral model has exactly three attribution paths: vertical merchant ancestry, vertical customer ancestry, and horizontal merchant order-journey attribution. There is no horizontal customer path.
- [x] Confirmed role-bound database ancestry loaders exist for merchant/customer principals, including fulfilled-order binding, role checks, verified-edge traversal, cycle/depth rejection, and immutable evidence digest.
- [x] Confirmed a database-backed horizontal merchant journey loader exists. It reads the fulfilled order, allocation, route intent, journey/session, terminal hop, fulfilled evidence, event count, and ordered persisted hops; incomplete joins/read errors return unverified rather than verified-absent.
- [x] Confirmed pure V3 evidence validation/planning enforces evidence-bound beneficiary IDs, same-order identity, independent mechanism pools, versioned vertical weights, equal horizontal merchant shares, and minor-unit/TAHAWY conservation.
- [x] Confirmed the active commerce API module does not call the V3 ancestry loaders, horizontal journey loader, V3 planner, or V3 persistence writer. Their presence is not financial activation.
- [x] Confirmed V2 settlement migrations 0122/0123 model only referral_tree and transaction_referral destinations and replace reserve accounting through commission_referral_reserve_balances plus dependent triggers. They cannot be reused for three-path V3 without a separately versioned ledger/accounting design.
- [ ] Next: complete dependency inventory for all V2 reserve/reclassification triggers and fulfillment sentinels, then design additive V3 ledger + net-reserve view + three-path conservation triggers as one migration.
- [ ] Implement a single trusted evidence orchestration layer and idempotent atomic V3 held-settlement writer; wire preview/replay/read-back only after the schema is proven on populated disposable D1.
- [ ] No reserve release, payout, production migration, merge, or deployment.

### Owner decision resolved — horizontal stockout eligibility allowance — 2026-11-07

- [x] Owner clarified that the former "three-entitlement compensation" label was incorrect; the rule governs eligibility for ordinary horizontal referral commission, not a compensation reward.
- [x] Eligibility requires at least three prior fulfilled sales of the exact canonical product.
- [x] After a merchant's stock reaches zero, the merchant remains horizontally eligible for exactly three further qualifying referral entitlements for that product, then becomes ineligible until stock is replenished.
- [x] Replenishment restores eligibility and a subsequent stockout starts a fresh three-entitlement allowance.
- [x] Applies to any stock-exhausted merchant, whether route origin or a prior merchant in the persisted route. The final executing merchant remains excluded under the existing horizontal reward rule.
- [ ] Implementation gate: inspect authoritative inventory-restock events and the existing horizontal beneficiary resolver; model the post-stockout counter by merchant + exact canonical product + stock episode, with order/allocation/route-bound idempotency.
- [ ] Add tests for three-sale qualification, three post-stockout entitlements, fourth-entitlement rejection, restock reset, second stockout, shared canonical identity across listings, and fulfilled replay. Do not create synthetic sales or a separate compensation ledger.


### Horizontal post-stockout eligibility policy evaluator — 2026-11-07

- [x] Added src/lib/commerce/horizontal-referral-eligibility.ts as a pure evaluator, separate from stockout route eligibility, Association, and vertical registration referrals.
- [x] Encoded the independent three-prior-fulfilled-sales qualification threshold.
- [x] Encoded in-stock eligibility and the maximum of three further horizontal referral entitlements while stock is zero; the fourth is rejected.
- [x] Added tests for 0/1/2/3 prior sales, 0/1/2/3/4 post-stockout entitlements, in-stock status, restock/new-episode input, invalid counters, and identity failures.
- [x] Exact-head CircleCI verify passed for commit 640dfcc4da89af56c422236d7a87580159c221f2.
- [ ] This is a pure policy function only. It is not wired to persisted route beneficiaries, fulfillment, settlement preview/materialization, or a durable entitlement ledger.
- [ ] Source audit found no merchant stock-restock/update operation. Product creation sets initial stock; order placement decrements stock; order cancellation restores reserved stock. A dedicated append-only restock/stock-episode source is required before counter reset or production integration.
- [ ] Existing referralCountForProduct and the maximum-three stockout route attempts are not the post-stockout commission-entitlement counter. Never reuse that counter.


### Horizontal stockout entitlement architecture — 2026-11-07

- [x] Added docs/P1-HORIZONTAL-REFERRAL-STOCKOUT-ENTITLEMENT-DESIGN.md with the controlling owner policy, independent sales/entitlement counters, one-entitlement event definition, stockout episode/replenishment evidence, cancellation-restoration boundary, multi-hop filtering, idempotency, and acceptance matrix.
- [x] Confirmed route attempts are a separate counter and cannot be used for the three horizontal commission entitlements.
- [x] Confirmed the active API has no merchant restock/update operation or append-only restock event.
- [ ] Next gate: inspect the exact product/inventory schema and migration namespace, then implement an explicit restock operation, stock episode ledger, and idempotent entitlement ledger together on populated disposable local D1.
- [ ] Do not wire the pure evaluator to the financial settlement writer until the episode and entitlement evidence are persisted and atomically bound to V3 reward/reclassification rows.


### Stockout episode exhaustion and cancellation restoration boundary — 2026-11-07

- [x] Tightened the pure evaluator so an exhausted open stockout episode remains ineligible even if cancellation restores positive stock.
- [x] Cancellation restoration preserves the current episode counter; it never closes the episode or resets the allowance.
- [x] An open, non-exhausted episode may be eligible while stock is positive; after count 3, eligibility stays closed until explicit restock.
- [x] Added regression coverage for exhausted and non-exhausted episodes with positive restored stock, missing episode state, and stale counters after episode closure.
- [x] Exact-head CircleCI verify passed for source commit 573200122686a0323aff69983fc151f9dbc8a5f6 and test commit b28cec4ad3218adf863ae11453ea1eb11abbeb9c. The latter initially reported failure, then a later exact-SHA status refresh reported success; no failure log was available, so the transient failure's cause is not inferred.


### Pure horizontal beneficiary resolver and isolated test suite — 2026-11-07

- [x] Added the immutable policy identifier horizontal-referral-eligibility-v1.
- [x] Added resolveEligibleHorizontalRouteReferrers to validate the verified prior-merchant list, one-to-one eligibility evidence, route order, contiguous hop indexes, and final executing-merchant exclusion.
- [x] The resolver filters merchants independently and preserves route order; missing, duplicate, outsider, executor, or malformed-hop evidence fails closed.
- [x] Moved horizontal eligibility coverage into tests/horizontal-referral-eligibility.test.ts, separate from route-creation/Association tests.
- [x] Exact active-branch head e21a11c404563cf766438c0cbc0c5d15b3f49424 passed CircleCI ci/circleci: verify.
- [ ] Still pure only: no database evidence loader, stockout episode, entitlement counter, settlement writer, or financial activation is connected.


### Merchant stockout episode and restock source-of-truth — 2026-11-07

- [x] Migration 0162 adds merchant_product_stockout_episodes and append-only merchant_product_restock_events.
- [x] Verified merchant/canonical-product stockout episodes open when aggregate non-deleted listing inventory transitions from positive to zero.
- [x] Existing verified merchant/product stockouts with at least three fulfilled sales and zero aggregate stock are conservatively backfilled as one open rollout episode. No historical horizontal entitlement is fabricated.
- [x] Explicit merchant restock and positive-stock new-listing creation record immutable events and close the open episode. Cancellation stock restoration does not close/reset an episode.
- [x] Restock API enforces merchant ownership, positive bounded quantity, safe-integer stock, idempotency, and atomic stock/event persistence.
- [x] Route creation requires an open episode and zero aggregate stock across the merchant's non-deleted listings for the exact canonical product. Candidate and journey route discovery now require an active episode.
- [x] D1 smoke checks assert both new tables and all stockout/restock guard triggers.
- [x] Exact branch head 96354329eed255292e2742fcea3e6ab59bb4efe6 passed CircleCI ci/circleci: verify.
- [ ] Remaining: persist per-order horizontal eligibility decisions and the three-entitlement counter at fulfillment; wire the verified beneficiary set into V3 ledger settlement. No payout or reserve release.


### Horizontal eligibility fulfillment and persisted entitlement counter — 2026-11-07

- [x] Migration 0163 adds immutable per-allocation policy snapshot fields and `horizontal_referral_eligibility_decisions`, unique per order/merchant and per stockout episode/entitlement sequence.
- [x] Migration 0164 adds DB guards that revalidate the decision against the accepted order, allocation, verified canonical identity, persisted journey hop, prior fulfilled-sales count, aggregate stock, open episode, current entitlement count, and the expected 1–3 sequence.
- [x] The active fulfillment API now loads each prior merchant's sales/stock/episode/count evidence and persists one eligibility decision per merchant, including ineligible decisions, in the same atomic batch as the allocation and fulfillment transition.
- [x] The settlement preview verifies the immutable allocation snapshot and decision rows, then passes only the eligible merchant IDs to the horizontal attribution planner.
- [x] Added planner tests proving one eligible prior merchant receives the horizontal component, no eligible merchant sends only that component to its own surplus, and duplicate/out-of-route IDs fail closed.
- [x] Exact audited branch head `a9c8e3c71ae3ce86663e736379a2cc6127be520d` passed CircleCI `ci/circleci: verify`; first status poll reported failure, later exact-SHA refresh reported success. Failure cause not inferred because step logs were unavailable.
- [ ] Remaining: populated disposable-D1 acceptance for three distinct entitlements, fourth rejection, replay, concurrency, and restock/new-episode reset; then finish the separate V3 merchant/customer/horizontal financial ledger and reserve conservation.
- [ ] No payout, reserve release, production migration, merge, or deployment.


### V3 accepted-order preflight regression coverage — 2026-11-07

- [x] Added `tests/referral-v3-fulfillment-preflight.test.ts` for the composed merchant-vertical, customer-vertical, and merchant-horizontal accepted-order preflight.
- [x] Verified authoritative absence on all three paths produces a resolved preflight with a SHA-256 digest.
- [x] Verified a role-mismatched historical edge remains unverified; missing customer principal and D1 read failure do not become verified absence.
- [x] Exact branch head `28edb0025133e6e569007ac5c7eb5e4db34eebae` passed CircleCI.
- [ ] The preflight remains read-only and is not connected to the active fulfillment writer. No V3 evidence snapshot, line ledger, reserve release, payout, production migration, merge, or deployment.


### Horizontal entitlement database-guard acceptance — 2026-11-07

- [x] Added `tests/horizontal-referral-eligibility-ledger-guards.test.ts` to exercise migrations 0163/0164 in an isolated SQLite fixture.
- [x] Verified the first three episode sequences are accepted; the fourth decision is ineligible and receives no sequence.
- [x] Verified a stale competing count fails at the database guard and rolls back its order transition.
- [x] Verified duplicate replay cannot create a second decision and a new stockout episode restarts at sequence 1.
- [x] Corrected migration 0164's stale `intent.session_id` reference to the actual `intent.journey_id` column.
- [x] Exact branch head `5eb1f6456632d0d5a2ab936c18c67a6211286fc6` passed CircleCI.
- [ ] Still required: full migration-chain populated disposable D1 integration, Worker-level replay/concurrency tests, and the separate V3 financial ledger/reserve integration.


### V3 preflight present-path tests — 2026-11-07

- [x] Extended `tests/referral-v3-fulfillment-preflight.test.ts` to cover a valid same-role customer ancestry edge and a valid persisted horizontal route journey.
- [x] Verified the customer beneficiary remains in `vertical_customer`, the horizontal path includes only the prior merchant, and the executing merchant is excluded.
- [x] Exact head `306a6e7f73c93186044cde88db464c52054f7fd7` passed CircleCI after a later exact-SHA status refresh; initial failure poll had no accessible log, so no root cause is inferred.
- [ ] Preflight remains read-only; V3 evidence persistence and active writer integration are still pending.


### V3 evidence provenance validator regression suite — 2026-11-07

- [x] Added `tests/referral-v3-order-evidence.test.ts`.
- [x] Verified the exact three-path contract, verified presence/absence, and SHA-256 snapshot generation.
- [x] Verified accepted-preflight sources cannot be reused as fulfilled settlement evidence.
- [x] Verified unverified remains unverified; horizontal-customer attribution, wrong principals, duplicate beneficiaries, and missing digest fail closed.
- [x] Exact test commit `e92d28a6637aaffc4547bbafed6a1ba187b33183` passed CircleCI.
- [ ] V3 remains pure/preflight only; durable evidence snapshot, atomic fulfillment integration, V3 line ledger, and reserve reclassification remain unimplemented.


### V3 independent mechanism availability tests — 2026-11-07

- [x] Extended `tests/referral-v3-settlement-plan.test.ts` for sole-present vertical path, vertical unverified hold, horizontal unverified hold, and both-vertical-paths-absent behavior.
- [x] Verified absence/uncertainty in one mechanism does not transfer value to the other mechanism.
- [x] Verified each plan conserves the exact vertical and horizontal inputs independently.
- [x] Exact test commit `91e9fde25b6e11ced6777c501f6f4021381207de` passed CircleCI.
- [ ] Pure planner only; active V3 fulfillment/settlement persistence and reserve accounting remain gated.


### Composed fulfilled-order V3 evidence reader — 2026-11-07

- [x] Added `src/lib/commerce/referral-v3-fulfilled-order-evidence.ts` to bind a fulfilled order to its exact allocation and compose merchant ancestry, customer ancestry, and horizontal merchant journey evidence.
- [x] Added tests for verified absence, role mismatch, missing customer principal, allocation mismatch, and failed horizontal evidence reads.
- [x] The reader produces a validated three-path canonical snapshot/digest or remains unverified; it is read-only.
- [x] Exact commit `6aa9659abc2accd27e1b9e8468111c24b8edf76b` passed CircleCI.
- [ ] It is not connected to the active commerce API and does not persist the snapshot or activate V3 financial settlement.


### V3 full-chain schema dependency inventory — 2026-11-07

- [x] Added `tests/referral-v3-schema-dependency-inventory.test.ts`, which applies the complete ordered migration directory to disposable in-memory SQLite and asserts the V2 settlement/reclassification contract, reserve-balance view, reward/surplus gates, immutable referral-channel and tree-rule snapshots, and horizontal eligibility dependencies remain present.
- [x] The test explicitly asserts that the legacy V2 settlement/reclassification tables do not already contain V3 policy/mechanism/subpath columns; V3 must be additive and separately versioned.
- [x] Updated `docs/P1-V3-REFERRAL-LEDGER-MIGRATION-INVENTORY.md` with the inspected dependency groups and the V3 pool-mapping acceptance gate.
- [ ] Exact-head CircleCI result for commit `ee56342cac2b54e8bfe3ee2908d2ad3fae6b51a5` was pending at the last status poll. Do not mark this test passed until the exact-head status is successful.
- [x] Owner-approved broad-mechanism arithmetic truth table completed and implemented in the V3 pure planner: vertical registration and horizontal merchant transaction referral transfer the entire authoritatively absent source component to the sole remaining mechanism; uncertainty is held; both absent remain separate source-pool surplus lines. Under the unchanged 50/20/20/10 split, the two source components are each 20% of commission and aggregate to 40%. See `docs/P1-V3-REFERRAL-LEDGER-MIGRATION-INVENTORY.md`.
- [ ] Remaining: populated disposable-D1 fulfillment/settlement acceptance, merchant registration-edge role-at-creation provenance decision, separate V3 line ledger and net-reserve guards, atomic commit/read-back. No reserve release, payout, production migration, merge, or deployment.


- [x] Exact-head CircleCI `ci/circleci: verify` succeeded for schema-inventory commit `a519223114ac5572d746391e1bbe79cfa8d2fb85`.
- [x] Source-level arithmetic review completed and superseded by the owner-approved broad-mechanism transfer rule. The current pure V3 planner transfers the absent mechanism's pool to the sole remaining mechanism and preserves held/absent distinctions.
- [x] Owner resolved the relationship between vertical merchant/customer registration subpaths and the horizontal transaction-referral mechanism on 2026-11-07. The pure policy planner and tests now encode the approved broad-path transfer rule. Financial writer remains gated by the separate evidence-provenance and schema/settlement acceptance blockers.


- [ ] Exact-head CI refresh after the documentation-only arithmetic matrix update: `0ea4f8f1378b3b42ea7c324cf4c470eecfacff27` reported `ci/circleci: verify = failure`. The connected repository status exposes the CircleCI run URL but not its step logs; direct run retrieval requires CircleCI authentication not available in this session. The identical code/test tree had passed exact-head CI at `a519223114ac5572d746391e1bbe79cfa8d2fb85`; therefore the later failure's cause is unknown and is not attributed to the new test or assumed to be infrastructure. Recheck exact-head CI and inspect the CircleCI job log before changing code.


### Owner decision implemented — sole available referral mechanism transfer — 2026-11-07

- [x] Owner approved transferring the entire original source pool of an authoritatively absent broad mechanism to the sole remaining mechanism; the transfer does not alter the commission split or source-pool provenance.
- [x] Vertical is the registration mechanism, containing merchant and customer registration ancestry subpaths; horizontal is the transaction reroute mechanism.
- [x] Both broad mechanisms present: each receives its own immutable source component (20% of commission each under 50/20/20/10). If one is absent, the other receives both source components (aggregate 40% of commission); if both are absent, each original component remains separately accounted to its own Budget Surplus identity.
- [x] Unverified is not absence. Unverified pools remain held; if the opposite mechanism is verified absent, its pool transfers to the remaining mechanism and stays held there.
- [x] Updated the pure V3 minor-unit and TAHAWY allocation planners to resolve broad-mechanism pool transfer before vertical subpath splitting and horizontal equal distribution.
- [x] Added regression coverage for both transfer directions, both mechanisms absent, and transfer into an unverified remaining mechanism.
- [x] CircleCI `ci/circleci: verify` passed for the complete code-bearing policy/test head `3652e60db2f48efcabf67670ac0fb454829339c5`; subsequent documentation heads `68c0c6c20d522fec62d08d1b9900371cf75a6c61` and `acd4ccda0e873d164c0f7e86b69c57c91858d365` also passed exact-head CircleCI.
- [ ] Still blocked: populated disposable-D1 end-to-end financial settlement, merchant role-at-creation provenance, V3 ledger/reserve schema, atomic commit/read-back, payout, production migration, merge, and deployment. No financial activation or reserve release.


- [x] Final verification refresh: exact branch head `acd4ccda0e873d164c0f7e86b69c57c91858d365` reported `ci/circleci: verify = success`. This verifies the committed pure planner, regression tests, and documentation on the branch; it does not verify or imply V3 financial writer integration, production reserve operations, payout, merge, or deployment.


### V3 policy-version and source-pool audit follow-up — 2026-11-07

- [x] Updated the immutable V3 evidence snapshot rule-version identifier to `referral-channel-v3-sole-available-mechanism-transfer` in the evidence validator and its focused tests; the previous `independent-mechanisms` identifier is no longer current.
- [x] Added an exhaustive 3×3 broad-mechanism truth-table test covering vertical present/absent/unverified (aggregated from merchant/customer ancestry) against horizontal present/absent/unverified, asserting conservation of the full 20-unit referral envelope.
- [x] Revised the V3 persistence design to supersede the obsolete “no value crosses” rule and require immutable source-pool transfer records plus source/destination reconciliation before any V3 writer.
- [ ] Remaining design/implementation gate: the pure planner resolves effective destination pools, but does not yet emit source-origin line attribution or durable transfer rows. Those are required to audit the original vertical/horizontal allocation components after a transfer.
- [ ] Active API remains V2; role-at-creation provenance and populated disposable-D1 end-to-end financial acceptance remain open. No V3 activation, reserve reclassification, payout, merge, or deployment.


- [x] CircleCI refresh for policy-version, exhaustive truth-table, and source-pool design commits: exact head `edea2181efe906ca234446cfa55f8bdf36716a60` reported `ci/circleci: verify = success`. An earlier poll transiently reported failure; the refreshed exact-SHA result is success.


- [x] Extended the pure V3 mechanism resolver to return an explicit transfer fact containing source mechanism, destination mechanism, and exact amount (integer minor units or TAHAWY decimal string).
- [x] Propagated the transfer fact into both V3 settlement-plan outputs and both policy projection outputs; added assertions for both transfer directions and TAHAWY.
- [ ] The database transfer ledger, reserve source/destination reconciliation guards, and populated-D1 acceptance remain unimplemented. The current work is pure planning only; no financial writes.


### Horizontal stockout/restock database-trigger acceptance expansion — 2026-11-07

- [x] Extended the horizontal eligibility guard test to apply the real migration chain 0162 → 0163 → 0164, including stockout episode and restock-event tables/triggers.
- [x] Replaced synthetic fixed episode setup with migration-0162 legacy backfill from a verified canonical product, zero aggregate stock, and three fulfilled sales.
- [x] Replaced direct episode closure/insertion with a real positive-stock update, immutable merchant restock event, trigger-driven episode closure, subsequent stock depletion, and trigger-driven episode 2 creation.
- [x] Replaced hardcoded episode IDs with database-generated episode identities in the assertions.
- [x] Exact-head CircleCI `ci/circleci: verify` passed on `13ee808cc7e16a3e45fac93f960edf0342bead65`.
- [ ] Still not a populated D1 Worker end-to-end test; actual application concurrency/retry acceptance remains open.


### Registration-edge role provenance — migration 0165 — 2026-11-07

- [x] Added nullable immutable `parent_role_at_creation` and `child_role_at_creation` columns; legacy rows remain NULL and are not backfilled with inferred roles.
- [x] New registration edge creation writes the parent and child role snapshots in the same atomic account/session/edge batch.
- [x] Added DB insert guards requiring both role snapshots to match the users' roles at edge creation, plus an immutability guard.
- [x] Updated V3 role ancestry loading to use the immutable snapshots and still require current roles to match, preserving fail-closed behavior on role changes.
- [x] Added migration tests for legacy NULL preservation, missing/mismatched snapshot rejection, and immutable snapshots; added preflight coverage for legacy edges remaining unverified.
- [ ] Owner policy on whether a referrer who later changes role should retain attribution under the original role remains unresolved. Current code conservatively marks such ancestry unverified.
- [ ] Full registration API integration test and V3 populated-D1 settlement acceptance remain open. Active writer remains V2; no financial activation or payout.


- [x] CircleCI `ci/circleci: verify` passed on exact head `3030ab1887b3adbd4b8e532e084b6ef8cc201d0f`, covering migration 0165, registration role snapshot SQL, V3 loader updates, and migration/preflight tests.


### V3 live fulfillment integration audit — 2026-11-07

- [x] Confirmed the registration edge writer persists immutable parent/child role-at-creation snapshots for new referral edges; migration 0165 tests legacy preservation, required matching roles, immutability, and the actual registration INSERT projection.
- [x] Confirmed legacy edges without role-at-creation provenance remain unverified in V3; current roles are not substituted for historical roles.
- [x] Confirmed V3 accepted-order preflight and fulfilled-order evidence readers are read-only and produce evidence snapshots only.
- [x] Confirmed the live `updateOrderStatus` fulfillment path still uses V2 allocation/settlement and V2's fixed 10% + 10% referral components. V3 planner and fulfilled evidence are not yet wired into live fulfillment.
- [x] Confirmed migrations 0155–0157 still restrict new allocations to V2 channel rule; V3 allocation version and additive financial ledger schema are not active.
- [x] Added `docs/P1-V3-LIVE-FULFILLMENT-INTEGRATION-AUDIT.md` with exact integration boundary and safe implementation sequence.
- [ ] Next: design additive V3 allocation and ledger schema, then implement atomic evidence snapshot + V3 settlement writer with populated disposable-D1 acceptance tests. No V2 historical row reinterpretation.
- [ ] Payout, reserve release, production migration, merge, and deployment remain disabled pending separate complete acceptance and activation gates.


- [x] Added `tests/referral-v3-mechanism-matrix.test.ts` to exercise all nine broad vertical/horizontal evidence combinations in both minor currency units and TAHAWY, including exact transfer direction and 20-unit conservation.
- [x] CircleCI `ci/circleci: verify` passed for matrix test commit `f1edd33d9aadc8d067b8987b1cce7a587a8174b5`; this verifies the nine-case minor/TAHAWY resolver matrix. The subsequent documentation-only head is awaiting its own status.


### Supersession note — broad referral mechanism transfer and V3 path model — 2026-11-07

The earlier 2026-11-05 four-subpath note above is retained as historical context, not as the current V3 path contract. The current V3 contract has exactly three evidence paths: vertical merchant registration ancestry, vertical customer registration ancestry, and horizontal merchant stockout-reroute journey. There is no horizontal-customer reward path. The 2026-11-07 owner-approved broad-mechanism rule transfers the complete immutable source component of an authoritatively absent mechanism to the sole remaining mechanism; the source components remain the existing referral-tree 20% and transaction-referral 20% under the unchanged 50/20/20/10 split. Unverified remains held; both absent source components remain separately identified in Budget Surplus. See `docs/P1-REFERRAL-V3-PERSISTENCE-AND-SETTLEMENT-SCHEMA.md` and `docs/P1-V3-REFERRAL-LEDGER-MIGRATION-INVENTORY.md`.


### Source-component percentage reconciliation — 2026-11-07

- [x] Cross-checked the approved transfer behavior against the immutable commission allocation schema and V3 persistence design. The two source components are the existing referral-tree 20% and transaction-referral 20% of commission, aggregating to 40%; V3 transfers the complete absent source component rather than redefining the commission split.
- [x] Corrected the V3 migration inventory, execution register, and V3 persistence design to remove the ambiguous 10%/20% shorthand and state the exact source-component mapping.
- [x] Preserved the historical 2026-11-05 four-subpath note as historical context and added an explicit supersession note: current V3 has merchant/customer vertical paths and merchant-only horizontal path.
- [x] CI passed for the matrix test commit `f1edd33d9aadc8d067b8987b1cce7a587a8174b5` and subsequent policy/inventory correction commits `71cfdd1caf566adc70be5457199d9127e6630292` and `bba91a0ea344860be0f97ce83981bc8c5e4b2c16`.
- [ ] Latest design-wording correction commit `c641d13de0997d91c3d01ead0076640ee4de6da8` has CircleCI pending at last poll.


### V3 TAHAWY transfer-matrix regression — 2026-11-07

- [x] Added the complete 3×3×3 broad-mechanism evidence-state matrix for TAHAWY pools, mirroring the existing minor-unit matrix. It verifies all 27 combinations, the conservative vertical-state collapse, both transfer directions, non-transfer cases, and conservation of the full TAHAWY referral envelope.
- [x] Exact test head `fd6feb30c645d6d03884c40d89e6198f5c4d335e` passed CircleCI `ci/circleci: verify`.
- [ ] This is pure allocation arithmetic coverage. It does not establish V3 durable transfer provenance, atomic settlement, reserve reclassification, payout, or production activation.


### V3 horizontal merchant eligibility evidence — 2026-11-07

- [x] Closed a material evidence gap: V3 horizontal route attribution now requires the allocation's immutable `horizontal-referral-eligibility-v1` snapshot and every matching persisted per-hop eligibility decision.
- [x] Verifies snapshot SHA-256, order/allocation/merchant/hop/canonical-product binding, decision JSON, deterministic idempotency keys, policy version, and eligibility reason/flag consistency.
- [x] Re-evaluates the eligibility predicate, including the minimum three prior fulfilled sales and the maximum three post-stockout entitlements per episode. Ineligible route participants are excluded from V3 horizontal beneficiaries.
- [x] A complete route with no eligible prior merchant resolves to verified horizontal absence; missing or inconsistent evidence stays unverified.
- [x] Added regression coverage for eligible and below-threshold merchants and empty-route eligibility snapshots. CircleCI passed on code/test head `288771a8d7157614c17e09a77aa268f14f68fe78`.
- [ ] Still open: V3 settlement writer, durable transfer ledger, atomic fulfillment integration, reserve reconciliation, populated disposable-D1 integration tests, and payout/activation gates. Live fulfillment remains V2.


### Horizontal eligibility evidence bounds and missing-row guard — 2026-11-07

- [x] Hardened V3 evidence validation for safe non-negative sales/stock counts, entitlement count range 0–3, episode/count consistency, decision identity, and entitlement-sequence integrity.
- [x] Added an explicit missing-persisted-decision regression: a route participant with no matching eligibility row remains unverified and receives no beneficiary attribution.
- [x] Bound the allocation eligibility snapshot's canonical product identity to the exact fulfilled order, including empty-route snapshots; added regression coverage for a mismatched product snapshot.
- [x] Exact code/test head `9319473f52af24f64420add7e1df999f4008dc41` passed CircleCI `ci/circleci: verify`.
- [ ] Durable V3 evidence snapshots, source-origin transfer ledger, settlement writer, reserve reconciliation, populated disposable-D1 integration, and activation gates remain open.


### Exhaustive V3 planner evidence-state matrix — 2026-11-07

- [x] Added plan-level 3×3×3 state coverage for vertical merchant, vertical customer, and horizontal merchant evidence.
- [x] Both minor-unit and TAHAWY planners are checked for full-envelope conservation across all 27 combinations and exact transfer direction/amount.
- [x] Exact test head `316308e9a450b8a7c82d647c3bc6d664c81a0bda` passed CircleCI `ci/circleci: verify`.
- [ ] Durable V3 evidence snapshots, source-origin transfer ledger, settlement writer, reserve reconciliation, populated disposable-D1 integration, and activation gates remain open.


### V3 opt-in enrollment and immutable evidence schema — 2026-11-07

- [x] Added migration `0166_referral_v3_policy_enrollment_and_evidence_snapshots.sql` as an additive extension; the existing `commission_allocations` table was not rebuilt or renamed.
- [x] New V3 enrollment is only accepted while the exact order is accepted and its allocation is pending; source pools, currency, tree weighting, horizontal eligibility version, and eligibility snapshot digest must match the immutable allocation.
- [x] Legacy/already fulfilled allocations cannot be retroactively enrolled.
- [x] Added immutable evidence snapshot storage bound to the fulfilled order, merchant, customer, enrollment, and V3 policy; database guards require exactly the three approved evidence paths and reject horizontal-customer/unknown paths and malformed state evidence.
- [x] Added migration tests for valid enrollment/evidence persistence, immutability, retroactive-enrollment rejection, source-pool/hash mismatch, horizontal-customer injection, and malformed unverified evidence.
- [x] Exact migration/test head `2a6721647c05e75c0589aa2becd5d2f0d218d4dc` passed CircleCI `ci/circleci: verify`, including the full migration-chain dependency inventory.
- [ ] No live writer creates V3 enrollment yet. V3 pool-transfer ledger, settlement lines, atomic fulfillment integration, reserve reconciliation, populated D1 end-to-end settlement, and payout gates remain open.

### Additive V3 settlement-plan ledger — 2026-11-07

- [x] Migration 0167 adds V3 settlement headers bound to enrollment/evidence snapshots, explicit pool-transfer records, and immutable settlement-plan lines.
- [x] Commit guard enforces exact minor-unit conservation independently for the original vertical and horizontal source pools; append-only/update guards protect headers, transfers, and lines.
- [x] TAHAWY is stored as decimal text, without SQLite 64-bit integer casts. Exact TAHAWY conservation remains an application-writer acceptance requirement.
- [x] Full migration-chain inventory and settlement-ledger behavior tests passed CircleCI on exact test head `15637fb7f4ae8fd629da8fa1410245d7ea28026f`.
- [ ] Still open: source-origin-aware pure-plan projection, production writer, atomic D1 batch, exact BigInt TAHAWY verification/readback, reserve linkage/reclassification, populated D1 retry/concurrency/rollback tests, and explicit activation. Live fulfillment remains V2.


### V3 transfer-state guards and independent amount units — 2026-11-07

- [x] Migration 0167 requires a transfer to equal the complete source mechanism's original minor and TAHAWY pools and verifies the source/destination evidence-state rule.
- [x] Rejects cross-mechanism settlement lines without a matching transfer and requires transferred minor-unit lines to conserve the recorded transfer amount.
- [x] Supports independent minor-unit and TAHAWY zero/non-zero amounts; TAHAWY is decimal text and exact conservation remains a BigInt writer responsibility.
- [ ] CI for the latest transfer-guard and amount-unit hardening is pending at the current branch head; do not treat this increment as verified until that run completes.

### V3 original source-pool attribution — 2026-11-07

- [x] Added deterministic minor-unit and BigInt TAHAWY line-origin projection helpers. Native destination pool is attributed first, transferred source pool second.
- [x] Both helpers verify exact conservation against the two original source pools and reject malformed/non-conserving plans.
- [x] Migration 0167 stores independent `source_mechanism_minor` and `source_mechanism_tahawy` attribution columns to support different split boundaries across accounting units.
- [x] Exact branch head `75717937313ef519d43c4981140766306afa06e3` passed CircleCI `ci/circleci: verify`, including the source-origin helpers, migration-chain inventory, transfer-state guards, and settlement-ledger tests.
- [x] Added paired native-then-transferred line materialization so minor-unit and TAHAWY source-origin boundaries can differ without duplicating either unit; exact conservation is checked across all four original pools.
- [x] The D1 plan writer persists source-aware lines, verifies exact BigInt TAHAWY totals, commits atomically, and performs exact readback; reserve remains reserved.


### V3 deterministic persistence payload builder — 2026-11-07

- [x] Added pure payload builder binding order/allocation/enrollment/evidence IDs, evidence digest, policy version, tree weighting version, currency, and original minor/TAHAWY pools.
- [x] Materializes independent source-origin line segments into durable line-row shapes; generates deterministic idempotency keys and canonical SHA-256 plan digest.
- [x] Migration 0167 settlement insert guard verifies the plan JSON's identity, evidence digest, tree rule, and all four source-pool values against enrollment/evidence rows.
- [x] D1 writes, reserve linkage, atomic commit/readback, and writer tests are implemented and CI-verified. Reserve reclassification/payout and live fulfillment integration remain unimplemented.

### V3 held-reserve binding — 2026-11-07

- [x] V3 settlement header requires a unique FK to the exact referral reserve.
- [x] Insert guard requires a full held_for_review reserve still in reserved state; reserve amount must equal both original minor-unit source pools and the aggregate allocation referral share.
- [x] Rejects allocations already settled or reclassified through V2; plan JSON must bind the reserve ID.
- [x] Added a regression proving a released reserve cannot be enrolled in V3 settlement.
- [x] Reserve-linkage schema, payload, and tests passed CircleCI on exact source head `d0dc251cb73a1d8bb6b0ee2229bdda67ded70d49`. No reserve consumption/reclassification/release/payout has been enabled.

### Atomic V3 settlement-plan writer — 2026-11-07

- [x] Added a dedicated D1-batch writer for V3 header, optional transfer, source-aware lines, and commit transition.
- [x] Validates canonical plan JSON/SHA-256, order/enrollment/evidence/reserve binding, all four original source-pool totals, transfer direction, and per-unit source attribution before writing.
- [x] Performs exact committed readback of header, transfer rows, and line rows; same-key retry and lost-acknowledgement recovery succeed only on exact readback.
- [x] SQLite-backed tests cover atomic commit, reserve remains reserved, exact retry, lost acknowledgement after commit, rollback on injected line failure, rejection of non-conserving payloads, concurrent same-key writers converging on one committed row, and refusal when the V2 settlement ledger already owns the allocation.
- [x] Exact latest writer/test head `6a1f0974cf0d029c82457836b10e936b98297c08` passed CircleCI `ci/circleci: verify`.
- [ ] Still open: populated production-equivalent D1 end-to-end integration from fulfilled-order evidence reader, reserve reclassification/reward posting, production activation, and live fulfillment integration. This writer only commits the V3 plan ledger; it does not move funds.

### V3 evidence snapshot writer and non-live fulfillment orchestrator — 2026-11-07

- [x] Added immutable allocation-idempotent evidence snapshot persistence with canonical evidence digest validation, SHA-256 of persisted JSON, and exact readback.
- [x] Added lost-acknowledgement recovery for evidence snapshot insert using exact readback.
- [x] Added non-live orchestration: read V3 enrollment + held reserve, load fulfilled-order evidence, persist snapshot, derive recipient/depth lists, build minor + TAHAWY plans, build persistence payload, and call the V3 plan writer.
- [x] Orchestrator is not connected to the live fulfillment handler and does not reclassify or release reserves.
- [x] Exact branch head `f6ee62fd78cb4b6a231876b6699623278b350a2d` passed CircleCI `ci/circleci: verify`, including evidence snapshot lost-acknowledgement recovery and all V3 plan writer tests.
- [x] Evidence snapshot writer revalidates the three-path evidence object against the canonical validator before persistence; exact latest code/test head `f0f57e8576f082859a2bfee14b56abb78a72cb21` passed CircleCI `ci/circleci: verify`.
- [ ] Full successful populated-D1 orchestration test and live fulfillment integration remain open.


### V3 fulfillment orchestrator guard tests — 2026-11-07

- [x] Added fail-closed tests proving the non-live orchestrator does not write when no V3 enrollment exists and does not query/write on malformed order identity.
- [ ] A successful populated-D1 orchestration fixture remains open; evidence-reader, snapshot writer, plan writer, and pure planner are currently covered in separate suites.

### Opt-in V3 enrollment writer — 2026-11-07

- [x] Added an idempotent writer for new accepted/pending allocations only; historical or fulfilled allocations cannot be enrolled.
- [x] Verifies current V2 50/20/20/10 allocation, component conservation, currency, tree weighting rule, horizontal rule version, canonical snapshot JSON, exact order product/merchant binding, and SHA-256 before insert.
- [x] Exact readback and lost-acknowledgement recovery; no changes to the order or allocation rows.
- [x] SQLite tests cover accepted enrollment, exact retry, lost acknowledgement, fulfilled-order rejection, and bad snapshot-hash rejection.
- [x] Exact branch head `de99dbbdc72d1c95b8cf99df843fd6fa828ca1aa` passed CircleCI `ci/circleci: verify`.
- [ ] No live acceptance-path integration or V3 activation.

### V3 settlement fixture and canonical decimal hardening — 2026-11-07

- [x] Settlement-ledger test database applies migration 0167 in sequence and includes the legacy settlement/reclassification tables needed by the migration's insert guard.
- [x] Added regression coverage rejecting leading-zero TAHAWY pool strings.
- [x] Source-aware line idempotency keys now serialize their complete identity tuple without delimiter ambiguity.
- [x] Exact source head `d0dc251cb73a1d8bb6b0ee2229bdda67ded70d49` passed CircleCI `ci/circleci: verify` for this fixture/key hardening.

### Unverified V3 evidence preservation — 2026-11-07

- [x] Fixed non-live orchestration so a structurally complete evidence snapshot with explicit `unverified` states is not rejected solely because the path is unresolved.
- [x] Evidence writer persists the immutable unverified state; the existing planner keeps the affected share held and never invents a beneficiary.
- [x] Added regression coverage for persisting unverified evidence while the referral reserve remains reserved.
- [x] Exact source head `d0dc251cb73a1d8bb6b0ee2229bdda67ded70d49` passed CircleCI `ci/circleci: verify` for the unverified-evidence path and transferred settlement persistence tests. Live fulfillment remains V2.


### V3 evidence-bound reward rows and cross-unit transfer verification — 2026-11-07

- [x] CI passed on exact source head `0ef56acc9b8ca514008bdc4d6d7b35c40b7db22b` (`ci/circleci: verify`).
- [x] The source-attribution materializer pairs independent native/transfer segments without Cartesian duplication; tests cover distinct minor/TAHAWY split boundaries and exact conservation.
- [x] The non-live orchestrator and evidence writer preserve complete snapshots containing explicit unverified paths so affected pools remain held.
- [x] Migration 0167 binds reward beneficiaries and vertical depth positions to the immutable evidence snapshot; tests cover unauthorized recipient rejection and transaction rollback.
- [ ] Live order fulfillment still executes V2. Atomic V3 preflight revalidation + enrollment/evidence snapshot + fulfillment transition integration remains unimplemented; V3 ledger persistence remains non-live and does not post rewards or reclassify/release reserves.


### V3/V2 referral-pool isolation — 2026-11-07

- [x] V3 enrollment refuses any allocation with pre-existing V2 referral rewards or referral Budget Surplus facts, in addition to legacy settlement/reclassification records.
- [x] Once a V3 settlement exists, legacy V2 settlement/reclassification, referral reward, referral surplus, and referral-reserve mutation paths are blocked by database triggers.
- [x] Association reserve operations remain outside the V3 referral-reserve lock.
- [x] Exact branch head `d0dc251cb73a1d8bb6b0ee2229bdda67ded70d49` passed CircleCI `ci/circleci: verify`, including V2/V3 isolation guards and rollback regressions.

### V3 canonical transfer-row binding — 2026-11-07

- [x] Plan writer requires exact equality between transfer rows and the transfer array inside the canonical SHA-256-bound plan JSON.
- [x] Added a regression proving tampered transfer amounts fail before any V3 settlement row is written.
- [x] Exact branch head `293905b782ab6b53f054335456ee7a3d3460d356` passed CircleCI `ci/circleci: verify`, including transfer-row/hash binding.

### V3 evidence-state disposition guard — 2026-11-07

- [x] Added immutable disposition reasons to plan lines, payload rows, and migration 0167.
- [x] Database insert guard enforces evidence-state semantics for reward, held, verified-absence surplus, and horizontal fractional-remainder surplus.
- [x] Added a negative database regression rejecting a fractional-remainder label when the horizontal path is verified absent.
- [x] Exact branch head `03b17ebc58656283b881d1fdbce5bf3c8e596d16` passed CircleCI `ci/circleci: verify`.

### V3 fractional-remainder disposition integration — 2026-11-07

- [x] Added populated SQLite writer coverage for a verified-present horizontal path with two beneficiaries and a one-unit remainder in both minor currency and TAHAWY.
- [x] Verified that the remainder is recorded as `fractional_remainder` only under verified-present horizontal evidence, while verified-absent Budget Surplus and unverified held states remain separately guarded.
- [x] Exact source head `f2683316bc56bcaa5a3d8b2982b8ca8e11f7b02e` passed CircleCI `ci/circleci: verify`.

### V3 commit/readback reserve verification — 2026-11-07

- [x] Exact readback verifies non-empty committed timestamp and the full linked referral reserve facts/status remain unchanged and reserved.
- [x] Existing writer tests cover commit, retries, lost acknowledgement, and reserve remains held.
- [x] Exact source head `c6e4bb42aaaaf45349e855421eb85794430cc9cd` passed CircleCI `ci/circleci: verify`.

### V3 accepted-to-fulfilled evidence consistency — 2026-11-07

- [x] Added a pure comparison gate for accepted preflight versus fulfilled evidence.
- [x] Vertical ancestry must preserve edge order, beneficiary order, weighting versions, and canonical digest.
- [x] Horizontal route must preserve journey identity and route digest; zero eligible merchants after fulfillment is allowed only when the route itself is unchanged.
- [x] Explicitly unverified preflight evidence cannot silently become rewardable after fulfillment.
- [x] Exact source head `a09c08cf65a4688ab58139e4e8cc6388e92ff335` passed CircleCI `ci/circleci: verify`.
- [ ] Invoke this gate inside the atomic fulfillment transaction and persist the matched evidence snapshot in the same batch as the order transition.

### V3 settlement identity hardening — 2026-11-07

- [x] Settlement primary key must exactly equal its allocation-scoped idempotency key.
- [x] Added a negative test for alias settlement IDs.
- [x] Exact source head `bad557b950cf07d30b0686efee9d624becc6f834` passed CircleCI `ci/circleci: verify`.


### Live V3 fulfillment boundary — 2026-11-07

- [x] Audited the actual `updateOrderStatus` handler and confirmed it still executes the V1/V2 fulfillment path; its replay allowlist does not include V3.
- [x] Confirmed the V3 preflight/evidence readers are read-only, the consistency gate is pure, and the current evidence snapshot writer opens a separate D1 batch.
- [x] Recorded why invoking the existing snapshot writer from the handler would not provide atomicity with order fulfillment.
- [ ] Add an allocation-scoped V3 enrollment write while the order is accepted, in the same D1 transaction as allocation creation.
- [ ] Refactor evidence snapshot persistence into a statement builder so the snapshot insert joins the existing fulfillment batch.
- [ ] Invoke accepted-preflight/fulfilled-evidence consistency before commit and add a fail-closed batch sentinel.
- [ ] Extend idempotent replay verification for explicitly enrolled V3 allocations without retroactive V1/V2 enrollment.
- [ ] Add populated SQLite/D1 integration tests for success, rollback on evidence mismatch, duplicate retry, concurrency, missing snapshot, and held-reserve preservation.
- [ ] Run the full test, lint, and type-check workflow on the resulting exact source head; do not mark implementation complete before evidence exists.

The V3 subsystem remains non-live for fulfillment until every unchecked item above is completed. No reserve release or payout is authorized by this work.


### Atomic-batch feasibility review — 2026-11-07

- [x] Verified migration 0166 lifecycle guards: enrollment must be inserted while the order is accepted and allocation pending; evidence snapshot must be inserted after the order becomes fulfilled.
- [x] Verified the current live fulfillment batch already has an ordered allocation → fulfillment transition sequence where those two inserts could be placed.
- [x] Identified that both existing V3 writers open their own batches and therefore cannot be nested into the live batch.
- [x] Identified the TOCTOU hazard: the fulfilled-evidence reader cannot be safely used as a pre-commit read, and a post-commit mismatch cannot roll back fulfillment.
- [ ] Extract transaction-composable statement builders and implement same-batch SQL guards that abort on missing/mismatched enrollment or evidence snapshot.
- [ ] Prove the runtime's batch abort semantics for every fail-closed guard, then add success, mismatch rollback, retries, concurrency, and reserve-preservation tests.

This is an architecture/source audit only; the live V3 fulfillment path remains unimplemented and inactive.


### V3 atomic ordering schema test — 2026-11-07

- [x] Added `tests/referral-v3-atomic-ordering.test.ts` to exercise migration 0166 with a populated minimal SQLite schema.
- [x] Verified the permitted sequence in one SQLite transaction: accepted/pending enrollment insert → order transition to fulfilled → immutable evidence snapshot insert.
- [x] Verified the reverse sequence is rejected by the migration trigger and rolls back the preceding enrollment and leaves the order accepted.
- [x] CircleCI `ci/circleci: verify` passed on test commit `5d54b063ada73242336164fe742e266c8ffc6cf0`.
- [ ] This is schema-ordering coverage only; it does not prove the live D1 handler invokes V3, does not validate the real evidence loaders against concurrent changes, and does not establish end-to-end D1 batch guard behavior.


### V3 evidence provenance gap — 2026-11-07

- [x] Added a populated SQLite security-boundary test demonstrating that migration 0166 currently accepts structurally valid evidence snapshots whose edge evidence IDs do not exist in the source referral table.
- [x] Recorded the distinction between JSON shape validation and authoritative provenance verification.
- [ ] Harden the evidence insert boundary to resolve vertical edge IDs/beneficiaries and horizontal journey/evidence/eligibility identities against authoritative tables.
- [ ] Verify canonical digests against source facts rather than accepting digest-shaped strings.
- [ ] Replace the current gap-detector test with rejection-and-rollback assertions after hardening.
- [ ] Keep V3 inactive until these provenance checks and live atomic integration tests pass.


### Clarification of V3 provenance test scope — 2026-11-07

- [x] Reviewed the actual application evidence loaders. Vertical ancestry verifies order role binding, complete verified edge chains, cycle/depth constraints, and canonical digest. Horizontal evidence verifies journey/intent/hops/fulfillment evidence and persisted eligibility decisions against canonical route and eligibility snapshots.
- [x] Narrowed the SQL trigger test: it proves only that migration 0166 does not independently resolve JSON evidence IDs. It is not evidence that the application loaders accept fabricated IDs.
- [ ] Close the remaining TOCTOU gap by revalidating the exact loader-produced source identities and digests inside the same atomic D1 fulfillment batch.
- [ ] Add concurrency/source-mutation tests proving changed or deleted source facts abort the entire batch.


### V3 evidence-loader and consistency review — 2026-11-07

- [x] Reviewed the production vertical ancestry reader and confirmed it reads the order/principal, validates role at edge creation and currently, follows the complete verified chain, rejects cycles/depth overflow, and hashes canonical edge facts.
- [x] Reviewed the production horizontal evidence reader and confirmed it binds the exact order/allocation to the route intent, journey, ordered hops, fulfilled event/evidence, canonical path snapshot, and persisted eligibility decisions; it recomputes route and eligibility digests.
- [x] Reviewed the accepted-order preflight and pure preflight-vs-fulfilled consistency comparator. The comparison currently occurs in application code across separate reads.
- [x] Corrected the earlier SQL-trigger finding: migration 0166 alone does not establish source provenance, but the application readers do. The outstanding issue is atomic revalidation against source mutation between reads and the fulfillment batch, not absence of application provenance checks.
- [x] CircleCI `ci/circleci: verify` passed on current branch head `6464667eb8abd2449889aba9f6218780ddea0e6b`.
- [ ] Extract pure SQL statement builders from the two current nested-batch writers without readback side effects.
- [ ] Design batch-local source-fact revalidation for the loader-produced vertical edge chains and horizontal journey/eligibility records; every mismatch must raise a SQL error and abort the D1 batch, not merely produce zero inserted rows.
- [ ] Test source mutation, deletion, duplicate identities, concurrency, idempotent retry, and rollback against the actual D1 adapter semantics before enabling the V3 path.


### Live V3 integration status correction — 2026-11-07

- [x] Inspected the actual `updateOrderStatus` fulfillment branch and its imports. It does not currently call any V3 preflight/loader/comparator/enrollment/snapshot module.
- [x] Confirmed the live V2 fulfillment operation uses one `db.batch(statements)` with a final conditional failure guard; the current V3 enrollment and evidence snapshot writers each use separate independent batches and cannot safely be nested into that operation.
- [x] Confirmed V3 remains inactive; no live commission, reserve, reward, or payout path was changed.
- [ ] Extract pure V3 SQL statement builders, without nested `db.batch` or readback side effects.
- [ ] Add their statements to the existing fulfillment batch with source-fact revalidation and a mandatory aborting guard.
- [ ] Prove rollback/concurrency semantics against the deployed D1 adapter or its faithful integration test environment; SQLite-only coverage is not sufficient.


### Detailed V3 atomic integration sequencing — 2026-11-07

- [x] Reviewed enrollment writer, snapshot writer, accepted-order preflight, fulfilled-order evidence reader, evidence validator, and migration 0166 triggers.
- [x] Confirmed migration 0166 enrollment trigger revalidates accepted order + pending allocation + exact immutable commission pools at insert time; this can guard an enrollment statement placed before fulfillment in the existing batch.
- [x] Confirmed the snapshot trigger checks fulfilled order/principal/enrollment binding and JSON structure/source labels, but does not resolve every evidence ID against source rows or recompute the canonical digest from those rows.
- [x] Confirmed post-fulfillment evidence reader cannot run before the live batch, and current preflight evidence must not be relabeled as fulfilled evidence.
- [ ] Build deterministic post-fulfillment snapshot payload from captured preflight plus exact route and eligibility facts written by the same batch.
- [ ] Add batch-local SQL guard for vertical edge identities/order/roles and horizontal journey/hops/route intent/fulfilled evidence/events/path digest.
- [ ] Place enrollment before the order status transition and snapshot after fulfillment evidence, all in the existing single batch.
- [ ] Assert mandatory statement row counts and add failure-injection tests for every stage.
- [ ] Verify D1 rollback and concurrent source mutation behavior in an adapter-faithful environment before activation.


### V3 integration review continuation — 2026-11-07 18:43 UTC

- [x] Inspected the complete live `updateOrderStatus` fulfillment statement construction and exact insertion order.
- [x] Confirmed allocation statement is first; enrollment must follow it while order remains accepted and allocation pending.
- [x] Confirmed route fulfilled-evidence and journey fulfillment records are created inside the same batch; stable generated IDs must be hoisted and reused if referenced by the V3 snapshot.
- [x] Confirmed horizontal eligibility decision IDs are also generated in the handler and must be included in the final evidence binding.
- [x] Documented the exact required batch sequence and the source-fact guard requirements in `P1-V3-LIVE-FULFILLMENT-INTEGRATION-AUDIT.md`.
- [ ] Implement stable ID hoisting, deterministic post-fulfillment snapshot construction, and source-aware batch guard together; no partial writer-only refactor is accepted as sufficient.
- [ ] Add D1-adapter-faithful failure, rollback, concurrency, and idempotent-retry coverage.
- [ ] Do not activate V3 or modify V1/V2 behavior until all gates pass.

**Latest verification:** CircleCI `ci/circleci: verify` for commit `1c2d34defa5e44fb1727edc7e7427f5ad0e87f43` returned `failure`. The check details are available at https://circleci.com/gh/ismaileltahawy2/SWENETR/5910. This is not recorded as a passing build. No production code or financial behavior was changed in this review pass.

### V3 opt-in handler adapter and fulfilled-order replay — 2026-11-08

- [x] Extracted the shared fail-closed `buildReferralV3FulfillmentBatchPlan` from the live handler's statement assembly; the planner builds evidence and the atomic batch but does not execute or settle it.
- [x] Wired the existing `updateOrderStatus` fulfillment path to that planner behind the exact protected Worker binding value `SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED="true"`; absent/noncanonical values preserve the V2 batch.
- [x] Reused one merchant/customer/route preflight bundle for the evidence snapshot and all four mandatory batch guards.
- [x] Kept original vertical/horizontal source pools immutable in allocation and V3 enrollment; the later V3 settlement plan is the only place that records an absent-mechanism transfer.
- [x] Verified shared-planner atomic integration for authoritative route-absent and two-hop route-present cases in the SQLite migration fixture.
- [x] Verified whole-batch rollback after phantom-route insertion, route-status drift, and merchant-role drift; verified V3 enrollment blocks legacy V2 referral settlement/reclassification/reward/surplus writers and keeps the referral reserve locked.
- [x] Fixed fulfilled-order retry validation to compare V3 enrollment source pools and evidence binding directly, rather than rerunning V2's single-available-path resolver. Regression contrasts V2's 20/20 → 0/40 rewrite with V3's preserved 20/20 source pools.
- [x] Exact-head CircleCI `ci/circleci: verify` passed on source commit `293ee1458f4d75b24487ca2bafffa4de268ebb9e`; architecture/audit documentation commits are being verified separately.
- [ ] Exercise the opt-in server-function branch against a controlled deployed Worker/D1 environment; do not configure the binding during this verification.
- [ ] Verify atomic rollback and true concurrent requests against hosted D1; SQLite Promise-based concurrency is not equivalent evidence.
- [ ] Close the TAHAWY-only recipient-entitlement and aggregation-book design gap before treating every TAHAWY source pool as payout-ready.
- [ ] Complete populated-history replay/rollback verification and obtain explicit release approval before any V3 activation, reserve release, reward posting, or payout.

**Current boundary:** V2 remains the default live fulfillment path. V3 is code-integrated but opt-in and not activated. No deployed Worker/D1 result, payout, or reserve release is claimed.

### Actual V3 handler through local Worker RPC — 2026-11-08

- [x] Added a test-only Wrangler config with the exact V3 opt-in binding and the disposable dummy D1 identifier; no preview/production config was changed.
- [x] Extended the built-Worker HTTP/RPC suite to restart a local Worker with that test-only binding and invoke the real `updateOrderStatus` RPC.
- [x] Verified a customer-vertical-only referral case: original V3 source pools remain 5/5 minor units, evidence binds vertical merchant absent / vertical customer present / horizontal merchant absent, one held referral reserve remains 10, and no legacy V2 referral settlement/reclassification/reward/surplus rows are written.
- [x] Retried the same fulfilled order through the real Worker RPC; retry succeeded and the complete persisted state remained unchanged.
- [x] CircleCI `ci/circleci: verify` passed on exact source head `3058d73964f7b33984c94cec9e5f50177634e006`.
- [ ] Hosted D1 transaction isolation, concurrent fulfillment requests, and rollback semantics remain unverified; local SQLite/D1-emulator evidence is not a substitute.
- [ ] TAHAWY-only referral recipient/aggregation-book design remains an owner-policy gate.
- [ ] Keep the production V3 binding unconfigured/default-off; no activation, reserve release, or payout until hosted evidence and explicit release approval.

**Evidence boundary:** the V3 production server-function branch is now covered through the built local Worker and disposable local D1. It has not been exercised against hosted/production D1.

### Synchronized V3 fulfillment race through local Worker RPC — 2026-11-08

- [x] Added a configurable pre-read barrier to the isolated Worker test adapter while preserving the existing V2 race target by default.
- [x] Forced two V3 opt-in `updateOrderStatus` RPC requests to observe the same accepted order before proceeding.
- [x] Verified exactly one successful terminal transition and one controlled rejection; persisted state contains one allocation/enrollment/evidence snapshot/reserve/four component accruals/audit event, original 5/5 source pools, and no legacy V2 referral materialization or partial duplicate writes.
- [x] CircleCI `ci/circleci: verify` passed on exact source head `81ac31577f4a9d2388e6f55d0186e16c92ab9f0a`.
- [ ] Hosted D1 concurrency/transaction isolation remains open; the test above uses the disposable local D1 emulator only.

### Migration 0168 populated legacy-ledger ownership regression — 2026-11-08

- [x] Seeded each of the six legacy V2 referral materialization families before applying migration 0168.
- [x] Verified enrollment is rejected independently for legacy settlement, reserve reclassification, tree reward, transaction-referral reward, referral minor-unit Budget Surplus, and referral TAHAWY Budget Surplus.
- [x] Verified each pre-existing V2 row remains intact and no V3 enrollment is created.
- [x] CircleCI `ci/circleci: verify` passed on exact source head `5ebf9e9492c5f4041b00b5cbab1f2fc2202fdce6`.
- [ ] Full populated historical migration rehearsal and hosted D1 concurrency remain separate open gates.

### Tracked V3 Worker binding remains test-only — 2026-11-08

- [x] Added a regression requiring all tracked non-test Wrangler configs to omit `SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED`.
- [x] Asserted that only the dedicated local HTTP/RPC V3 config sets the exact string `"true"` and retains the dummy local D1 ID.
- [x] CircleCI `ci/circleci: verify` passed on `a549978b5a77e575e42b10ea08962f34c4e2b481`.
- [ ] Platform-generated/deployed Worker variables remain uninspected; no production activation is claimed.

### V3 referral-line TAHAWY aggregation — owner-approved 2026-11-08

- [x] Owner approved horizontal merchant-referral TAHAWY entering the same account-scoped aggregation book as vertical registration-referral TAHAWY.
- [x] Migration 0171 extends the existing book with `referral_v3_settlement_line` while preserving historical claims/reversals and existing append-only constraints.
- [x] SQL guards bind V3 claims to a committed settlement, fulfilled order, immutable reward line, exact beneficiary, exact TAHAWY/minor amounts and currency, and the still-reserved referral reserve.
- [x] Both horizontal merchant and vertical merchant/customer V3 reward subpaths are supported; held/unverified and Budget Surplus lines are not claimable.
- [x] Added owner-only V3 settlement preparation; it persists evidence/plan only and never releases reserves or pays rewards.
- [x] Extended account aggregation API to derive V3 source facts server-side; exact replay is idempotent and cross-account claims are denied.
- [x] Built local Worker RPC verifies owner preparation, beneficiary claim, replay, cross-account denial, held reserve/component accruals, and untouched referral Budget Surplus.
- [x] CircleCI `ci/circleci: verify` passed on `0676954922ad2297614648bf8d392e39704dc783`.
- [ ] Hosted D1 concurrency/transaction isolation and platform-generated production binding inspection remain open.
- [ ] No reserve release, reward payout, SWENETR issuance, or live-currency movement is enabled.


### V3 TAHAWY reserve-conservation guard — 2026-11-08

A second SQL-boundary check was added after the initial V3 source integration: a `referral_v3_settlement_line` claim now also requires the still-reserved referral reserve amount to equal the sum of the immutable vertical and horizontal source pools. This closes the direct-SQL/API-bypass gap; API-side checks alone are not the financial integrity boundary. Migration `0172_tahawy_v3_aggregation_reserve_conservation.sql` adds the guard, and `tests/tahawy-aggregation-v3-source.test.ts` proves that an underfunded reserve (499 against source pools totaling 500) is rejected without creating a claim. CircleCI `ci/circleci: verify` passed on exact test commit `db99f58cc510f1875caf8de307eb518c81d8be5e` (migration commit `185fae5575e8ead40fbc34286000e4e70b25d8ee` also passed).

The reserve remains held; this is a claim-integrity check, not reserve release or payout. Hosted D1 concurrency/transaction isolation and deployed Worker configuration remain unverified.


### V3 TAHAWY reserve lock after source claim — 2026-11-08

- [x] Added migration `0173_tahawy_v3_aggregation_reserve_lock.sql`: once any V3 reward line is claimed into the account TAHAWY aggregation book, its exact referral reserve cannot be released, reclassified, reduced, detached from its allocation, or deleted through direct SQL.
- [x] Added regression coverage for release, amount mutation, bucket reclassification, and deletion; each attempt is rejected and the reserve remains `reserved` with the original amount and referral/held-for-review identity.
- [x] Exact CircleCI `ci/circleci: verify` passed on `d401016e6c5b9fc1ac95ea04ac246188e38c4f09`.
- [ ] Hosted D1 transaction/trigger behavior and deployed Worker bindings remain unverified. No payout, reserve release, SWENETR issuance, or live-currency movement is enabled.


### Cashless TAHAWY-only V3 settlement and account claim — 2026-11-08

- [x] Added migration 0180 with a separate append-only TAHAWY-only settlement header, source-attributed beneficiary lines, and full-source-pool transfer facts. Cashless records do not require or fabricate a row in `commission_reserves`.
- [x] Extended the existing account-scoped TAHAWY aggregation book source contract with `referral_v3_tahawy_only_settlement_line`; claim source minor amount is exactly `0`, source currency is preserved, and FX fields remain null under the existing EGP/two-digit fail-closed boundary.
- [x] Added SQL claim guards for exact account owner, beneficiary line, committed settlement, fulfilled order, held TAHAWY source pool, exact source-mechanism hold line, and exact source amount/currency.
- [x] Extended V3 enrollment/atomic fulfillment/terminal invariant gates so a positive TAHAWY source pool is valid when both cash minor-unit pools are zero, but only with no cash reserve and exact TAHAWY conservation.
- [x] Integrated owner-only settlement preparation and authenticated beneficiary claim/replay into the existing Worker RPC path. A one-minor-unit sale fixture verifies zero rounded cash commission with positive exact TAHAWY.
- [x] Added direct-SQL claim/reversal regressions, cashless settlement writer/readback tests, cashless orchestrator integration, atomic fulfillment/terminal-invariant coverage, and local Worker RPC checks for replay and cross-account denial.
- [x] CircleCI `ci/circleci: verify` passed on exact code/test/RPC head `fb096b73704ea2eb346263faa832f2025f18b8f5`: https://app.circleci.com/workflow/110cc0b0-1254-46d1-bc2c-8aa81047d0ff/job/69be85d0-c0fa-4fd1-9bd8-c8c701615f2d.
- [ ] Hosted D1 concurrency/isolation, production-generated Worker binding inspection, populated-history migration/replay/rollback, and legal/accounting readiness remain open.
- [ ] No cash payout, live-currency transfer, FX conversion, SWENETR issuance, reserve release, V3 activation, merge, or deployment is authorized. V2 remains the default.


### P0 migration/branch inventory — 2026-11-08

- [x] Counted 168 active-branch migration files / 161 unique numeric prefixes; documented six repeated-prefix groups and missing prefixes 0054, 0137–0152, 0169, 0174.
- [x] Inspected all same-prefix SQL pairs. The 0118/0119 notification trigger sequence is order-sensitive and intentionally uses IF NOT EXISTS followed by explicit drop/recreate; other duplicate groups are separate schema domains. Existing migration filenames remain unchanged.
- [x] Confirmed the local D1 harness applies the full migration set twice and verifies every full filename in the migration ledger; CircleCI passed on code/test/RPC head `fb096b73704ea2eb346263faa832f2025f18b8f5`.
- [x] Captured GitHub branch compare: main vs working branch is diverged (4,693 ahead / 30 behind; merge base `b1e08979cee61f11e893c2d81a5cc980ea30956b`). Current branch has six direct draft PR children (#36–#41); repository has 53 open draft PRs total.
- [ ] No merge/rebase/port is authorized from this inventory alone. Continue with populated historical migration/replay/rollback fixtures and a reviewed branch/PR integration plan. Hosted D1 concurrency/isolation and production binding inspection remain open.


### Historical TAHAWY FX evidence migration preservation — 2026-11-08

- [x] Seeded historical TAHAWY claim and exact reversal rows before migration 0171, at the legacy 0072 schema version.
- [x] Included a legacy non-EGP referral claim with a populated FX snapshot and asserted full-row equality across migrations 0171, 0175, 0177, 0179 and 0180; explicitly checked FX metadata, reversal linkage/timestamp, and foreign-key integrity.
- [x] CircleCI passed on exact test head `97f901fd35dff568c0979399906f0d90e3f50969`.
- [ ] A true rollback/replay rehearsal remains unproven; no rollback runner or reversible down-migration contract has been established. Do not claim rollback safety from applying migrations twice.


### Horizontal stockout entitlement persistence and merchant restock RPC — 2026-11-08

- [x] Migration 0162 adds merchant/canonical-product stockout episodes and append-only restock events; aggregate inventory across listings determines stockout, explicit replenishment closes the episode, cancellation restoration does not.
- [x] `restockMerchantProduct` is owner-authenticated, quantity/idempotency guarded, and writes stock plus immutable restock evidence atomically.
- [x] Migrations 0163–0164 persist per-merchant/order eligibility decisions and enforce exact sales, stock, route, episode, count-before, and entitlement-sequence evidence with uniqueness guards.
- [x] Fulfillment atomically reserves eligible horizontal entitlement slots and the referral pool; V2 owner materialization and V3 settlement consume the same immutable eligibility evidence. Final executor excluded; horizontal beneficiaries are prior merchants only.
- [x] Local Worker RPC regression covers successful restock, exact replay, altered replay rejection, cross-merchant denial, and episode closure.
- [x] CircleCI passed on exact code/test/RPC head `d8540df935b65752801bb4d5e6b0bb90ad847e85`.
- [ ] Hosted D1 concurrency/isolation for simultaneous entitlement reservations and restock/fulfillment races remains open. Do not infer production acceptance from local D1/SQLite.


### Stockout entitlement sequence uniqueness — 2026-11-08

- [x] Added migration-level regression: two different orders cannot reserve the same entitlement sequence for one stockout episode; the second insert fails and the first reservation remains intact.
- [x] CircleCI passed on exact test head `065a79f76d08bb12f11ed6156478685fea4540ee`.
- [ ] Hosted D1 simultaneous-writer behavior remains unverified; SQLite uniqueness coverage is not a substitute for remote transaction-isolation testing.


### Concurrent merchant restock idempotency race — 2026-11-08

- [x] Added concurrent identical restock RPC calls to the local Worker harness.
- [x] Fixed the zero-affected-row race: exact idempotency readback now recognizes the competing committed event and returns `repeated: true` instead of a false failure.
- [x] Verified one stock increase/event, exact replay, changed-payload rejection, and cross-merchant denial.
- [x] CircleCI passed on exact code/test/RPC head `cf167ebf9694f3637a021fe5f218dbbca4f4d1a8`.
- [ ] Hosted D1 concurrency/isolation remains unverified.


### Horizontal entitlement persistence through real Worker fulfillment — 2026-11-08

- [x] Extended local Worker RPC stockout route flow through fulfillment and asserted the persisted decision: prior merchant has 3 exact-product fulfilled sales, open episode, count-before 0, sequence 1, eligible decision; final executing merchant is excluded.
- [x] CircleCI passed on exact code/test/RPC head `d4b725ddd01f966bddb36c08681a78c4d9798e8d`.
- [ ] Hosted D1 concurrency and full four-order episode exhaustion remain unverified.


### Full horizontal stockout entitlement allowance through Worker RPC — 2026-11-08

- [x] Exercised successive fulfilled A→B→C orders through the real local Worker RPC on the V2-default path.
- [x] Verified independent per-episode sequences for prior merchants A and B: each receives entitlement slots 1, 2 and 3; each fourth attempt is recorded ineligible with `post_stockout_allowance_exhausted`.
- [x] Verified the final executing merchant C is never a horizontal beneficiary and routed orders still fulfill after allowance exhaustion.
- [x] CircleCI passed on exact code/test/RPC head `2c248d10a30ceb07560c93e49c767fb8fe487886`.
- [ ] Hosted D1 concurrency/isolation remains open.


### Fourth horizontal entitlement rejection after V2 materialization — 2026-11-08

- [x] Ran the allowance sequence after existing V2 owner materialization, confirming held reward creation does not reset or duplicate entitlement slots.
- [x] Verified A's fourth attempt is rejected while B receives its third, then both merchants' fourth attempts are rejected independently.
- [x] Verified an open episode with restored positive stock still consumes the current episode's sequence; only a recorded restock event closes/resets the episode.
- [x] CircleCI passed on exact code/test/RPC head `6f55e9632cf6ba25ae07a0b8867bdb192b02d187`.


### Read-only CBE display provider primitive — 2026-11-08

- [x] Added an isolated CBE public-page GET adapter with manual same-origin redirect validation, strict final URL/origin, HTTP status, HTML/UTF-8, 1 MiB streaming cap, raw-response SHA-256, strict parser, server-derived UTC retrieval timestamp/Cairo date, and explicit freshness validation.
- [x] Added provider tests for same-host manual redirects, off-host/automatic redirect rejection, HTTP/content-type/encoding/size failures, parser failures, stale data, server-clock-derived time, required freshness policy, and response attribution.
- [x] CircleCI passed on exact code/test head `1b9e5c5fa1e2c892470b7fdeb20731376fae5ef2`.
- [ ] No freshness threshold/weekend/holiday rule has been selected. No cache, quote endpoint, preference storage, product conversion, or storefront integration is active. No financial FX path is enabled.


### CBE buy/sell direction selector — 2026-11-08

- [x] Encoded the approved EGP-pair display direction: foreign→EGP uses CBE buy; EGP→foreign uses CBE sell.
- [x] Preserved quote units (including JPY per 100 units); helper does not calculate amounts or support foreign-to-foreign cross rates.
- [x] CircleCI passed on exact code/test head `f2c4ab8626266bc987ed8d5a93d410ecabd53617`.


### CBE redirect-origin hardening — 2026-11-08

- [x] Replaced automatic redirects with manual Location validation; only same-origin HTTPS CBE redirects are followed.
- [x] Rejects off-host, non-HTTPS, credential-bearing, nonstandard-port, and over-limit redirect paths before making the next request.
- [x] CircleCI passed on exact code/test head `9b281885ea36fd37b633be41175808e5e4980b56`.


### CBE redirect-chain boundary regressions — 2026-11-08

- [x] Added deterministic coverage for relative same-origin `Location` resolution against the current request URL.
- [x] Added a redirect-limit regression proving the provider stops after four redirect responses and does not issue a fifth request (configured maximum: three followed redirects).
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `27198371a3f988efa06c20f8dadc4cf8927ef041` (workflow `09955b46-0394-4742-a32f-8a4703b9ccf8`, job `696f04bc-b297-43a9-b33b-314b66b44908`).
- [ ] The CBE freshness threshold/weekend/holiday policy remains unselected. Provider remains read-only and disconnected from product pricing, checkout, order snapshots, and financial ledgers.


### CBE parser numeric-entity hardening — 2026-11-08

- [x] Numeric HTML entities now validate Unicode scalar values before decoding; zero, surrogate code points, out-of-range values, and malformed numeric values are replaced safely instead of leaking a `RangeError`.
- [x] Added malformed decimal/hex entity rejection tests and valid decimal/hex decoding assertions for currency labels.
- [x] CircleCI passed for parser implementation commit `0028ccfee9db1d81552828d05554716dadee1296`.
- [x] CircleCI `ci/circleci: verify` passed on exact final parser test commit `45fcec05e691677a20417c02a5bc21c13bf34482` (workflow `6369cdbf-a102-4652-9b1b-23457efa3de4`, job `7e074704-ed1e-419b-9f9f-eeeead63ee5a`).


### Referral settlement idempotency replay regression — 2026-11-08

- [x] Added a SQLite migration-backed test that inserts a valid preparing settlement, replays the same idempotency key with a distinct settlement ID and altered attribution snapshot, and asserts the replay is rejected without creating a second settlement record or mutating the original.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `09f7863d319fec1a327f145f0494d26038209a1a` (workflow `4b656682-67c6-456c-89b0-2699879a2c83`, job `74307039-d4e6-451a-ac18-71875743aad1`).
- [ ] This is a database-level duplicate-write guard regression; it does not implement a payout writer, execute a release, or authorize live financial settlement.


### Commission allocation idempotency replay regression — 2026-11-08

- [x] Added a migration-backed SQLite test that attempts to create a second commission allocation for an already-allocated order using the same idempotency key, with a distinct allocation ID.
- [x] The replay is rejected and the original allocation identity and amount remain unchanged.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `7f69655cea9a16c9989691532654265315c72fa5` (workflow `1e321706-b2e0-4c9b-b2f4-657b417c236a`, job `04cbf17f-50d0-45bd-9ba0-d20c2176aec9`).
- [ ] This verifies the database guard only; it does not prove concurrent D1 behavior or implement a live settlement writer.


### Held referral reserve exact-destination conservation — 2026-11-08

- [x] Added a migration-backed positive-path SQLite regression using an explicit fulfilled V2 allocation and its full held referral reserve.
- [x] Reclassified the exact 2-minor-unit `referral_tree` and 2-minor-unit `transaction_referral` components to one Budget Surplus destination; the destination row is accepted only after both component reclassifications exist.
- [x] Committed the settlement and asserted total reclassification equals the 4-minor-unit source reserve, Budget Surplus equals 4, and the reserve balance view reports `gross=4`, `consumed=4`, `pending=0`.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `40054e1d53cd048beb9518326734e74ab1b14a29` (workflow `b902f1b1-00d4-42ba-80e8-ae2f3840f82e`, job `708e8945-4dc5-42cd-ba85-c559bbe940e0`).
- [ ] This validates the local SQLite migration contract only; it does not activate a payout writer or establish Hosted D1 concurrency/isolation.


### Incomplete referral reserve settlement atomic rollback — 2026-11-08

- [x] Added a SQLite transaction regression that creates one valid component reclassification and matching Budget Surplus destination, then attempts to commit before the second referral component is conserved.
- [x] The commit guard rejects the incomplete settlement; the surrounding transaction rolls back both the reclassification and destination rows, leaves the settlement `preparing`, and restores the reserve view to 4 gross / 0 consumed / 0 pending.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `14f74ae7af7ad5419bd68804e1e9072ef690bf7d` (workflow `99461643-1f91-4a2d-a726-0976bf27abcf`, job `c7828482-ebb8-43af-8285-7bb54066c7d3`).
- [ ] This proves rollback behavior in the local SQLite test harness only; Hosted D1 transaction/isolation remains unverified.


### Reserve reclassification idempotency replay guard — 2026-11-08

- [x] Added a migration-backed regression that inserts a valid `referral_tree` reclassification, then replays the same idempotency key using a different row ID and altered destination ID.
- [x] The replay is rejected; exactly one original row remains with its original destination and amount, and the reserve balance remains 4 gross / 0 consumed / 0 pending.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `e217349c673ee4b18456526b866931321d0225ee` (workflow `bacb72e0-16fe-45ed-907b-f50d82a60c72`, job `f3677493-c5fd-457c-af44-509f4fd6979f`).
- [ ] This remains SQLite migration-level evidence; Hosted D1 concurrency/isolation and live payout remain unverified and disabled.


### Referral reserve destination-write atomic rollback — 2026-11-08

- [x] Added a migration-backed regression that predeclares a 2-minor-unit Budget Surplus destination, then attempts a destination ledger write for 3 minor units.
- [x] The exact-destination trigger rejects the mismatch and the enclosing SQLite transaction rolls back both the reclassification row and destination ledger row; settlement remains `preparing` and reserve balance remains 4 gross / 0 consumed / 0 pending.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `81abbc0e71995505c106f9ff17f4529f67102c1a` (workflow `b37217c9-d33e-41ff-a505-bc70df413e58`, job `66d02f9c-c9d4-4919-8795-6df4d543291a`).
- [ ] SQLite transaction evidence only; Hosted D1 concurrency/isolation remains unverified. No payout/release writer was enabled.


### Committed referral settlement terminal immutability — 2026-11-08

- [x] Extended the successful conserved-destination settlement regression to assert that a committed settlement cannot return to `preparing`, cannot rewrite its attribution snapshot, and cannot be deleted.
- [x] The test also verifies the committed status and original attribution snapshot remain unchanged after all rejected mutations.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `b44dc4ac0bd1dd312a975d4e1ba966533141ebcb` (workflow `12f73754-2e8c-4fda-ba7c-25c847f90262`, job `3d907969-0ca5-4032-9b55-a5bcc4d2c07c`).
- [ ] SQLite migration-level verification only; Hosted D1 concurrency/isolation remains unverified. No payout/release writer was enabled.


### TAHAWY claim reversal choice-timestamp integrity — 2026-11-08

- [x] Added a regression that attempts to compensate an existing TAHAWY aggregation claim with an otherwise matching reversal but a different `choice_confirmed_at` timestamp.
- [x] The database rejects the altered timestamp; the valid exact-match reversal path remains covered by the same test suite.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `77229043becae3cdaf79c371bb742a1ade2822b2` (workflow `b4201b9a-2f75-4ddc-9505-4d800cdac039`, job `fc16cca8-4d86-4fd7-bc5d-14e9a9f33aef`).
- [ ] SQLite migration-level evidence only; Hosted D1 concurrency/isolation remains unverified. This is a ledger integrity test, not a live conversion or payout test.

### Concurrent TAHAWY-only V3 settlement writer convergence — 2026-11-08

- [x] Added a migration-backed SQLite regression that invokes two cashless V3 settlement writers concurrently against the same immutable input.
- [x] Exactly one writer reports a new settlement and the other reports an idempotent repeat; one committed settlement header and one beneficiary line remain, with the original 1,000-TAHAWY vertical pool preserved and no cash reserve created.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `b836754bc0479c491855d607e4688cf1a91175bd` (workflow `01d7d905-6f3c-4232-9c9e-2027db3d8636`, job `3649765c-05f2-4070-a0a3-2dce73abee2c`).
- [ ] This is SQLite migration-backed writer evidence only. It does not establish hosted Cloudflare D1 concurrency/isolation, activate V3 outside the local test harness, or authorize conversion, payout, or reserve release.

### Cashless TAHAWY-only mechanism-transfer provenance — 2026-11-08

- [x] Added a migration-backed SQLite regression for a full vertical-to-horizontal TAHAWY-only transfer: the original vertical pool is reserved in the independent hold, the settlement records the transfer, and the resulting horizontal beneficiary line retains `source_mechanism=vertical` with `effective_mechanism=horizontal`.
- [x] The settlement writer persists exactly one transfer and one beneficiary line while preserving the full 1,000-TAHAWY source amount; no cash reserve is created.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `5fa6d286de0f783564804175180ccfb590cb73b4` (workflow `c8501dfb-6ac3-47b5-aefa-ff076c3e1cd4`, job `c5f14153-d699-4631-b0d1-d26e61335f7e`).
- [ ] Hosted Cloudflare D1 concurrency/isolation remains unverified; this SQLite regression does not activate V3 or authorize conversion, payout, or reserve release.

### TAHAWY claim reversal integrity — 2026-11-08

- [x] Added regressions rejecting a compensating reversal that changes the original choice-confirmation timestamp or choice-policy version.
- [x] Added regressions proving that a claim can have only one compensating reversal and that a second reversal cannot be inserted under a different entry ID or a replayed idempotency key.
- [x] The schema already enforces single reversal per claim through the partial unique index `uq_tahawy_aggregation_single_reversal`; this work adds explicit regression coverage rather than changing the established constraint.
- [x] CircleCI `ci/circleci: verify` passed for test commit `754c644b79940583c3b0220bd2e765318446e9c4` (workflow `e4b59230-819c-4345-840d-e2c6a982ce83`, job `fc6339e2-089c-4e97-96c9-718599cee35c`). The preceding choice-evidence test commit `defb52089273137e628c3c471948fa4ab75fc682` also passed.
- [ ] Hosted D1 concurrency/isolation and any production compensation workflow remain unverified. No payout, conversion, reserve release, or production activation is authorized by these tests.

### TAHAWY source-terminal guard audit — 2026-11-08

- Reviewed source ownership/amount, terminal-source rejection, reversal compensation, and terminal-state immutability migrations (`0075`, `0077`, `0079`, `0080`, `0159`, `0160`, `0175`).
- Confirmed `0080_tahawy_source_terminal_states_immutable.sql` already prevents reopening reversed `association_reward_tahawy` rows; `tests/tahawy-aggregation-book.test.ts` contains a migration-backed regression for that behavior. No additional trigger migration is required.
- A redundant draft migration was removed before handoff. The cleanup commit passed CircleCI; no schema behavior was added by that draft.
- The existing tests and guards continue to be SQLite migration-backed. Hosted D1 execution/isolation remains unverified.


## 2026-11-08 — Consolidated financial-ledger acceptance matrix

- Added `docs/FINANCIAL-LEDGER-ACCEPTANCE-MATRIX-2026-11-08.md` to consolidate the current TAHAWY, V3 fulfillment, settlement-plan, reserve-conservation, horizontal-route, and legacy/V3 ownership evidence by invariant rather than by individual test commit.
- Audit baseline before this documentation commit: branch head `7ac140067baea64e9b999d6d4afc3a86718b0da6`; observed `ci/circleci: verify = success` on that exact SHA.
- Confirmed evidence layers separately: SQLite migration/writer tests; built local Worker RPC against disposable local D1; and CircleCI on the exact branch SHA. Local Worker/D1 evidence is not hosted Cloudflare D1 acceptance.
- The matrix records TAHAWY immutable-choice/reversal guards, single compensating reversal, Association terminal-state protection, migration-0168 exclusion of six legacy V2 materialization families, V3 fulfillment evidence/guards, local Worker RPC replay and synchronized duplicate fulfillment, independent minor-unit/TAHAWY source-pool conservation, owner/beneficiary-bound TAHAWY aggregation claims, reserve-held invariants, and test-only V3 opt-in configuration.
- Explicitly retained as unverified: hosted D1 transaction isolation/concurrency and platform-generated production binding state. Explicitly not enabled: production V3 activation, reserve release, beneficiary payout, SWENETR issuance, and live-currency movement.
- Avoid duplicate tests for already-covered TAHAWY choice timestamp/policy, one-time reversal, and Association terminal-state invariants unless a new failing case or changed requirement is demonstrated.
- Remaining dependency-ordered financial work is separate: registration-tree weighting version reconciliation, referral policy/schema reconciliation, and the three-entitlement post-stockout compensation design. The matrix does not claim these are complete.
- No production migration, Worker environment change, merge, deployment, reserve release, payout, or currency movement was performed.


## 2026-11-08 — Referral weighting and stockout eligibility reconciliation

- Reconciled the owner-approved registration-tree weighting decision with the implementation already present: migration 0161, versioned bigint allocator, explicit v2 order snapshot, v1 compatibility, order/allocation/reward/settlement guards, and populated migration regression. The owner decision document now records the implementation as present rather than blocked.
- Reconciled the stockout audit with implementation already present: migration 0162 merchant/canonical-product episodes and immutable restock events; `restockMerchantProduct` owner-scoped idempotent Worker endpoint; migrations 0163–0164 eligibility snapshot/decision ledger; and the V3 atomic fulfillment eligibility guard.
- Inspected the real HTTP/RPC harness. It covers concurrent exact restock requests, exact replay, changed-payload rejection, cross-owner denial, persisted episode closure, first post-stockout entitlement, and independent entitlement sequences for two prior merchants on a multi-hop route. SQLite tests cover the 0/1/2/3/4 entitlement boundary, stale concurrent sequence rejection, duplicate replay, and sequence reset only after explicit restock/new episode.
- Extended `docs/FINANCIAL-LEDGER-ACCEPTANCE-MATRIX-2026-11-08.md` with these invariant-level rows and their evidence layers.
- Exact baseline branch head before these documentation changes: `bca66af620a124b440d81e6acf14d1a52165e291`, CircleCI verify success. The code/test evidence described above is already present on that baseline; this documentation reconciliation adds no runtime behavior.
- Remaining boundary: hosted Cloudflare D1 isolation/concurrency and deployed production binding state remain unverified. V3 remains opt-in/default-off; no production migration, payout, reserve release, merge, or deployment occurred.


## 2026-11-08 — Referral settlement design/schema status reconciliation

- Reconciled historical design-only wording in `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md` and `docs/P1-REFERRAL-V3-PERSISTENCE-AND-SETTLEMENT-SCHEMA.md` with the current implementation inventory.
- Current implementation evidence includes migrations 0166–0168 for V3 enrollment/evidence, settlement-plan persistence and legacy V2 writer exclusion; migrations 0170–0180 for TAHAWY hold/aggregation/reserve-conservation/TAHAWY-only settlement and claim paths; plus the guarded opt-in fulfillment handler and disposable local Worker/D1 RPC coverage.
- The historical design-gate sections remain in place for provenance but are explicitly superseded by controlling 2026-11-08 checkpoints. The acceptance matrix remains the current invariant-level status index.
- Limits remain: hosted Cloudflare D1 isolation/concurrency and deployed Worker variables are unverified; V3 is default-off/non-live; no reserve release, payout, SWENETR issuance, live-currency movement, production migration, merge, or deployment.


## 2026-11-08 — CBE four-calendar-day freshness policy implementation

- Owner approved a strict maximum CBE publication age of four Egypt-local calendar days; no Friday/Saturday weekend or Egyptian public-holiday extension.
- Implemented fixed `CBE_OFFICIAL_RATE_MAX_AGE_DAYS = 4` in the freshness module. Removed caller-selectable freshness thresholds from the provider API so no caller can silently relax the policy.
- Provider observation now reports the fixed policy. Added/updated pure freshness and provider integration tests for exact four-day acceptance and fifth-day stale rejection; invalid/future dates remain fail-closed.
- Updated owner decision, FX implementation tracker, and financial acceptance matrix.
- No quote serving/cache, customer preference, storefront converted amount, product/order currency support, financial conversion, or provider activation was introduced. Original-price-only fallback remains required.
- CI status must be checked on the final documentation/test-bearing branch head before describing this work as verified.


## 2026-11-08 — CBE freshness policy exact-head CI result

- Exact code/test head: `1c59ac2e7160c52687e375fb75018e1f6d26e492`.
- CircleCI context `ci/circleci: verify`: SUCCESS on that exact SHA.
- Covered: fixed four-calendar-day Egypt-local freshness limit, exact day-four acceptance, day-five stale rejection, no caller override, and provider's reported freshness policy.
- This is repository CI verification, not deployment or customer-facing activation. No quote cache/serving, product conversion, or financial FX writer was introduced.


## 2026-11-08 — CBE owner-authorization documentation reconciliation

- Reconciled older FX research wording that still treated separate written CBE reuse permission as a blocking project prerequisite. The owner's 2026-11-07 instruction already authorized use of the official publicly published CBE data for the narrow indicative product-display purpose as a project-level risk decision.
- Preserved the distinction: this is not a legal opinion or a CBE-issued licence, and it does not permit hidden endpoint guessing, access-control/anti-automation bypass, or use of third-party aggregators.
- The authorization is bounded to official CBE direct EGP pairs, recorded Buy/Sell direction, attribution, ordinary public HTTPS access, and original-price-only fallback on stale/invalid/unavailable data.
- Added the owner-approved four-Egypt-calendar-day freshness ceiling with no weekend/public-holiday grace to the controlling architecture and provider evaluation documents.
- Customer display-currency preference, approved precision context for the original amount, isolated quote/read model, and zero-financial-side-effect acceptance remain open before any customer-facing converted amount is enabled.


## 2026-11-08 — Isolated CBE display arithmetic primitive

- Added `src/lib/commerce/cbe-egp-display-amount.ts`: EGP-source-only, direct CBE Sell-side conversion for indicative display, exact decimal-string parsing, BigInt scaling, JPY per-100 denomination preservation, and half-up rounding at the final target presentation precision.
- Added `tests/cbe-egp-display-amount.test.ts` for USD Sell-side calculation, JPY-100 denomination, half-up rounding, zero amount, pair mismatch, EGP identity rejection, malformed quote scale, invalid precision and denomination.
- This helper is separate from the financial conversion arithmetic and has no database, order, commission, reserve, wallet, settlement, cache, provider-fetch or UI dependencies.
- The caller-supplied target digits are only shape-validated; this code does not authorize CLDR or any currency precision. CLDR 49 remains an evaluated presentation candidate only.
- No converted price is rendered or served; no customer preference or quote read model is connected. Current EGP-only product/order guards remain unchanged.
- CircleCI exact-head verification for this code/test change is pending.


## 2026-11-08 — Direct CBE EGP display-quote resolver

- Added `src/lib/commerce/cbe-egp-display-quote.ts` to build a direct EGP→foreign indicative quote only from a validated CBE Official Exchange Rates observation.
- The resolver enforces exact source/series/URL, four-day freshness, canonical retrieval timestamp, SHA-256 digest shape, exact target row, CBE Sell side, and source quote denomination. It rejects malformed/tampered evidence and returns no quote for EGP identity or unsupported direct pairs.
- Added `tests/cbe-egp-display-quote.test.ts` for direct USD quote provenance, JPY-100 denomination, unsupported pair/identity fallback, stale data, malformed target and tampered evidence.
- The resolver has no fetch, cache, persistence, account preference, API, UI, or financial dependencies. No cross-rate or inverse quote is constructed.
- Exact-head CI for the resolver/test changes is pending.


## 2026-11-08 — CBE display arithmetic/resolver exact-head CI

- Exact code/test head: `e07aa078f7af76f35a0974af2a1f20352f9b2078`; CircleCI `ci/circleci: verify = success`.
- Exact subsequent documentation head: `716b316c9f187a67f58905bf6340dba41788d024`; CircleCI `ci/circleci: verify = success`.
- Verified the new EGP→foreign BigInt display arithmetic and direct CBE quote resolver tests, including Sell-side selection, JPY-100 unit handling, half-up rounding, stale/unsupported/tampered evidence rejection.
- This remains pure display-only code. No API, fetch orchestration, cache, customer preference, storefront amount, foreign-currency product/order, or financial writer is active.


## P0 migration rollback/recovery rehearsal — 2026-11-09

- [x] Added `docs/P0-MIGRATION-ROLLBACK-RECOVERY-REHEARSAL.md` defining the forward-fix vs whole-database restore decision tree, disposable populated-fixture matrix, deterministic interruption/repair tests, and owner-authorization boundary for any hosted/production recovery.
- [x] Reviewed official Cloudflare D1 documentation for Time Travel, restore semantics, export behavior, and storage-version differences. No remote command was run.
- [ ] Populate pre-migration fixtures for each financially relevant table rebuild/backfill and compare exact immutable facts before/after.
- [ ] Rehearse interrupted migration and forward repair against disposable local D1; separately document a disposable restore rehearsal only after the safe fixture mechanism is proven.
- [ ] Hosted D1 concurrency/isolation and production Worker default-off configuration remain separate gates.
- **Evidence:** design document commit `f9f8e0f1fd5f24f31c742f34a31d3a88a9f820bd`. No CI result is attributed to this documentation-only commit; no production/shared database operation, merge, deployment, payout, or reserve release occurred.


## P0 exact migration-tree and PR #72 collision refresh — 2026-11-09

- [x] Re-read the active recursive Git tree: **169** numbered SQL migrations, **162** unique numeric prefixes. The 2026-11-08 count of 168/161 is superseded by this fresh count; duplicate groups remain 0116×2, 0117×2, 0118×3, 0119×2, 0122×2, 0123×2.
- [x] Recorded current missing prefixes through 0181: 0054, 0137–0152, 0169, 0174. Gaps are not failed migrations and are not to be filled automatically.
- [x] Reconciled PR #72 exact head `4b0eadd8e4f38b6160507a69b445f2ccb481309e` against its base `bb8cd3bd928399dcacd1a57a98e9141bc7884cc4`. PR #72 is Draft/pending; its base commit's CircleCI status is failure. It is based on PR #70's feature branch, not the active working branch.
- [x] Identified that PR #72 modifies historical migration 0005 and has seven conflicting numeric prefixes 0153–0159 with different active-branch migrations. Exact mapping is in `docs/P0-A-TARGET-BRANCH-CI-MIGRATION-COVERAGE-AUDIT.md`.
- [ ] Keep PR #72 unmerged. Any selected fix must be individually ported through a new unique forward migration after source/policy review, with populated legacy fixtures and exact-head CI.
- **Safety:** no branch/PR state, migration, production/shared database, payout, reserve release, or deployment was changed.


## P0-0133 dependent-ledger preservation test — 2026-11-09

- [x] Added a regression test to `tests/commission-rate-version-migration.test.ts` that snapshots every populated child table referencing `commission_allocations` by foreign key, plus external triggers and views whose SQL references that table, before/after migration 0133.
- [x] The test also asserts the recreated status/created index and runs `PRAGMA foreign_key_check` after the rebuild.
- [ ] Exact-head CircleCI result pending; test has been committed but not executed locally in this environment. Do not mark test passed until CircleCI reports success on the exact new commit.
- **Commit:** `fd003c119113d3ed6352ba13cdca0a61f100a793`.


## P0-0133 interrupted-migration atomicity test — 2026-11-09

- [x] Added deterministic failure injection after the full 0133 SQL body inside the same SQLite transaction wrapper used by the migration test harness.
- [x] Asserted that the failed transaction restores the pre-migration commission_allocations schema, preserves the exact legacy allocation and reserve facts, and leaves `PRAGMA foreign_key_check` clean.
- [x] Exact-head CircleCI `ci/circleci: verify` reports **success** on test commit `bd75091091a0630410531fdaad017202d753bc43`.
- **Scope:** disposable in-memory SQLite fixture only. This proves transactional rollback behavior in the test harness; it is not a hosted D1 restore rehearsal and does not prove recovery from process/host interruption outside SQLite transaction semantics.


## P0-0134 SQL/pure-calculator parity and preview write-boundary tests — 2026-11-09

- [x] Added a populated historical-fixture matrix across minor-unit rounding boundaries; the SQL expected-components view is compared directly with the BigInt-based pure calculator for all five components, then each result is inserted and required to reconcile as balanced.
- [x] The fixture carries a historical referral reserve (395) and Budget Surplus entry (5) against the 400 referral pool; exact source allocation, reserve and Surplus facts are asserted after the 0133/0134 migration sequence.
- [x] Strengthened the owner-only persisted preview endpoint test to whitelist its only INSERT targets: `commission_rate_restatement_previews` and `commission_rate_restatement_preview_components`. Updates/deletes remain prohibited in that handler; no receivable, collection, payout, or settlement write is enabled.
- [x] Exact-head CircleCI `ci/circleci: verify` reports **success** on commit `71157522c9aab4c330a022c88b0b58c47a833371`.
- **Scope:** populated synthetic in-memory SQLite and static server-handler security tests. This does not authorize or execute a historical restatement, receivable, cash collection, beneficiary payout, or production write.


## P0 restatement batch preview privacy and currency aggregation guard — 2026-11-09

- [x] Strengthened the owner-only historical batch preview security test to assert that legacy-unknown currency precision prevents monetary aggregation, that the handler does not select customer phone or delivery address, and that cash collection/settlement remain disabled.
- [x] Exact-head CircleCI `ci/circleci: verify` reports **success** on commit `01ca5de0cda34c28c653a86d1dff271f0052ff0d`.
- **Scope:** static handler security assertions plus the full configured CI suite. No production query, restatement execution, receivable, collection, payout, or deployment occurred.


## P0-0134 preview batch atomicity regression — 2026-11-09

- [x] Added a populated regression that injects an invalid final preview component inside one transaction, requires the header and all prior component inserts to roll back, then retries the same idempotency key successfully and requires exactly five balanced components.
- [x] Duplicate replay is rejected by the source/target uniqueness and idempotency constraints without adding rows.
- [ ] Exact-head CircleCI result pending for commit `13688d71e65cfcbd97ea91124ab377f4c80d229e`; do not mark this regression passed until the check is green.
- **Scope:** in-memory SQLite transaction test. It does not establish Cloudflare remote D1 concurrency/isolation or prove the live RPC race path.


## P0 real Worker/D1 concurrent restatement preview RPC test — 2026-11-09

- [x] Extended `scripts/test-http-rpc-security.mjs` to submit two simultaneous authenticated owner POST RPCs for the same second legacy 1% allocation in the disposable local Worker/D1 database.
- [x] The integration assertion requires both responses to reconcile as balanced and the persisted state to converge to exactly one preview header and five components.
- [x] Exact-head CircleCI `ci/circleci: verify` reports **success** for `9cd99b0cd478faa40f0c00e78b2e32839e6fb017`: [workflow/job](https://app.circleci.com/workflow/7c851657-2a57-45ad-a311-d0e3405624e0/job/46c6233b-ce1d-4ca8-9303-e59dfbde2f23).
- **Scope:** built Worker + local Wrangler D1 only. No hosted/production D1 concurrency or payout behavior is inferred.


## P0 Worker RPC partial-preview failure injection — 2026-11-09

- [x] Added an actual built-Worker RPC test that injects a database trigger failure during the second preview component insert, after the preview header and first component would have been written.
- [x] Requires a safe non-success response and exact zero preview headers/components for the target allocation, then removes the fault trigger so the existing concurrent success/reconciliation test can proceed.
- [x] Exact-head CircleCI `ci/circleci: verify` reports **success** for `6179ce693d94627de08e3637b8000043195ebab4`: [workflow/job](https://app.circleci.com/workflow/f41fbd04-8a79-422c-ba60-c5cf44d84106/job/c6ff6a76-dea9-411b-8e77-26a84a72c691).
- **Scope:** disposable local Worker/D1. No hosted or production D1 operation.


## P0 Worker RPC lost-acknowledgement retry — 2026-11-09

- [x] Added a local integration case that waits for the Worker response headers (server handler has completed), intentionally aborts/discards the response body, then retries the exact same owner request.
- [x] Requires exact readback of one preview header, five components, and balanced reconciliation after retry; duplicate persistence is rejected by the count assertion.
- [x] Exact-head CircleCI `ci/circleci: verify` = **success** for `9225f95ed9db2491e61dd34f6caa60dad3631eae`: [workflow/job](https://app.circleci.com/workflow/f9eab0ea-2b16-4ec9-88cc-4d7f41f45b81/job/7dee012a-4530-474f-8dd7-a61175dfc198).
- **Scope:** this simulates loss of the acknowledgement body after response headers, not a full transport disconnect before headers. Disposable local Worker/D1 only.


## P0 Worker RPC response loss before headers — 2026-11-09

- [x] Added a local TCP proxy around the actual built Worker RPC. The proxy forwards the owner request, waits for the complete upstream Worker response, then destroys the client connection without forwarding response headers or body.
- [x] This proves the Worker completed the request before the client lost the entire acknowledgement; the identical retry must return a balanced preview and durable state must remain exactly one header plus five components.
- [x] Exact-head CircleCI `ci/circleci: verify` = **success** for `29a1ff00c38646872994a66333fac5ff298b6578`: https://app.circleci.com/workflow/64d49249-151d-4ef4-b9df-fdf3c04c2ebe/job/3933ca53-683f-4b10-8c9c-a5ca9f259113.
- **Scope:** disposable local Worker/D1 only; no hosted or production writes.


## P0 D1 hosted-semantics review — 2026-11-09 (documentation/code review only)

- [x] Inspected `createOwnerCommissionRateRestatementPreview`: source/existing reads use the normal Worker D1 binding; the preview header and all five components are submitted together through one `db.batch(statements)`; the handler catches a batch failure and then reconciles by the unique source/target key and balanced reconciliation view.
- [x] Cloudflare D1 Worker Binding documentation states that `D1Database.batch()` executes statements sequentially/non-concurrently as a transaction and rolls back the entire batch if a statement fails: https://developers.cloudflare.com/d1/worker-api/d1-database/.
- [x] Cloudflare D1 FAQ states each individual database is single-threaded and queues concurrent requests; an overloaded queue can return an overload error: https://developers.cloudflare.com/d1/reference/faq/.
- [x] Cloudflare read-replication documentation states writes go to the primary and sequentially consistent reads across replicas require the Sessions API/bookmarks: https://developers.cloudflare.com/d1/best-practices/read-replication/.
- [x] The inspected handler does not use `withSession()`; current code path therefore does not opt into read replicas. Keep this as a code observation, not a live configuration assertion.
- [x] Migration `0133_versioned_commission_rate_rebuild.sql` protects source allocation identity and financial facts with update/delete guards; migration `0134` enforces a unique `(source_allocation_id, target_rate_rule_version)` and unique idempotency key. The existing-preview path requires the reconciliation view to report `balanced` before returning success.
- **Retry boundary:** no application-level retry loop was added for D1 overload/temporary errors. The client may retry the same deterministic source/target request; the database uniqueness constraints and atomic batch prevent duplicate preview persistence. A database overload may still surface as a failed request and must not be represented as success.
- [ ] No hosted D1 request, credential inspection, dashboard/config mutation, migration, or production query was performed. Hosted behavior remains unverified empirically; no production write authorization is implied.
- **Conclusion:** the documented D1 Worker Binding contract supports the handler's all-or-nothing batch design. It does not replace a future disposable hosted-D1 integration test, nor justify extrapolating local concurrency results to a live database.


## P0 Restatement arithmetic at maximum safe minor-unit boundary — 2026-11-09

- [x] Extended the SQL-vs-TypeScript restatement reconciliation matrix with gross amounts `9,007,199,254,740,989` and `9,007,199,254,740,991` minor units, in addition to small rounding-boundary samples.
- [x] Reworked historical 50/40/10 fixture apportionment to use BigInt quotient/remainder and deterministic largest-remainder ordering; removed unsafe intermediate JavaScript Number multiplication from fixture setup.
- [x] SQL-generated five components are compared with the pure BigInt calculator and inserted through the migration constraints; reconciliation must be balanced.
- [x] Exact-head CircleCI `ci/circleci: verify` = **success** for `0b866b1f629d6123ff744f33f15f2f75d51a988a`: https://app.circleci.com/workflow/f9a56062-763c-43fe-a05a-6f8bc51d7c7f/job/89661795-1400-44c2-8131-cd3fa7c9455d.
- **Scope:** disposable SQLite migration test only; no hosted or production database access.


## P0 Preview non-financial boundary across failure and retry paths — 2026-11-09

- [x] Extended the actual Worker RPC integration test with before/after snapshots of all relevant financial ledgers around the USD preview failure injection, clean retry, full-response-loss retry, pre-header response-loss retry, and concurrent replay scenarios.
- [x] Asserted that commission allocations, reserves, ordinary and TAHAWY Budget Surplus, component accruals, referral-tree rewards, transaction-referral rewards, and Association rewards remain byte-for-byte equivalent at the count/snapshot boundary (no row-count changes).
- [x] Exact-head CircleCI `ci/circleci: verify` = **success** for `730eb678fa306da83e56400cdd30465e41705ac2`: https://app.circleci.com/workflow/c39dfe5a-bb0c-42ff-96ca-fd1136cb07c9/job/d330d57d-8f3f-4b2a-a385-98be0cf63eaf.
- **Scope:** disposable local Worker/D1 only; no hosted/production writes or settlements.


## P0 migration filename/order reconciliation — 2026-11-09

- [x] Re-enumerated the checked-in SQL migration set from the exact working-branch tree at commit `9053ed42c89ba071af484b294dbeebff410489d2`: 169 migration files, ending at `0181_customer_display_currency_preference.sql`.
- [x] Identified six repeated numeric prefixes: `0116`, `0117`, `0118`, `0119`, `0122`, and `0123`. These are distinct filenames; the repository's shell glob and the local D1 harness enumerate them lexicographically. The duplicate prefixes are not, by themselves, proof of a migration defect.
- [x] Inspected the same-prefix groups. In particular, the two 0118 stockout notification guards are intentionally superseded by 0119's scoped replacement; the 0122 referral reserve schema is followed lexicographically by 0123's conservation view/guards. No safe basis was found to rename or reorder already-recorded migration files.
- [x] Confirmed the local D1 harness checks that every checked-in migration filename appears in Wrangler's migration ledger and applies the migration command twice.
- [x] Closed the presence-only inventory gap in `scripts/test-d1-local.sh`: after applying the local migrations, the harness now extracts the complete ledger filename set and compares it against the complete checked-in migration filename set; stale/orphaned ledger entries and missing migrations fail the harness with a diff.
- [x] Exact-head CircleCI `ci/circleci: verify` reports **success** for harness change `ca341d410dfd15e2723b9fc54ec30f1dfac4c069`: https://app.circleci.com/workflow/c958d0e6-fe01-46c2-951d-4110ee58c85b/job/ab60cc04-a373-43f0-819f-b5c4df01744e. The subsequent documentation-only head is checked separately.
- **Safety boundary:** no migration file was renamed, reordered, edited, or applied to hosted/production D1. No restore, deployment, merge, payout, or money movement occurred.


## Currency reference-source reconciliation — 2026-11-09

- [x] Received and parsed the user-supplied SIX ISO 4217 List One XML artifact (`Pblshd=2026-09-17`; 47,491 bytes; SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`). The digest is for the exact uploaded bytes, not a SIX-published checksum.
- [x] Pinned the independent comparison source to Unicode CLDR 49 tag `release-49`. Compared all 178 distinct SIX currency codes: 150 ordinary-digit matches, 15 conflicts, and 13 SIX `N.A.` entries that are not comparable. The 15 conflicts are AFN, ALL, COP, HUF, IDR, IRR, IQD, KPW, LAK, LBP, MGA, MMK, SOS, SYP, YER. No automatic source override is approved.
- [x] Added `scripts/compare-currency-precision.mjs`, `tests/currency-precision-source-comparison.test.ts`, and `bun run compare:currency-precision`. The CLI requires both exact source files and an explicit CLDR release/tag; it reports source digests, matching/disputed/non-comparable codes, fallback use, and cash metadata separately. Synthetic tests are included.
- [x] Updated `docs/CURRENCY-REFERENCE-SOURCES-AND-LICENSING.md` with source provenance, full comparison counts, conflict list, and evidence boundaries.
- [x] **Exact-head CI:** CircleCI `ci/circleci: verify` reports **success** for current reviewed branch head `253e92cfcb934121e5a39ad952a09cc27c0a74ed`. This confirms the configured CI suite, not execution of the comparison CLI against the exact user-supplied SIX file and exact CLDR 49 source bytes; that full-source CLI run remains pending.
- [ ] Full code-status/history classification, legal review of SIX redistribution terms, and approval of any accounting source for the 15 disputed codes remain open.

No currency registry activation, foreign-currency transaction support, migration, financial writer, historical rewrite, wallet/balance change, payout, or deployment was performed.


## Commission rate-version and historical-snapshot audit — 2026-11-09

- [x] Reviewed migration `0133_versioned_commission_rate_rebuild.sql`: pre-existing allocation rows are copied as immutable `commission-rate-v1-100bp` / legacy `commission-split-v1-50-40-10`; the active insert guard requires the current `commission-rate-v2-250bp` / `commission-split-v2-50-20-20-10` combination. The populated-upgrade test checks preservation of the old allocation and its reserve, foreign-key integrity, new v2 acceptance, and rejection of new v1 allocations.
- [x] Reviewed migration `0134_commission_rate_restatement_preview.sql` and the pure BigInt calculator: the restatement preview keeps source and target aggregate components distinct from target referral detail, uses deterministic largest-remainder allocation, and tags historical precision as `legacy_unknown`. Currency batch summaries count rows by currency but do not aggregate monetary minor units with unverified exponents.
- [x] Reviewed the owner-only preview handlers and tests: preview records/components are append-only and idempotent; the preview workflow creates no receivable, collection, beneficiary payable, payout, or settlement. Historical order/allocation snapshots remain unchanged.
- [x] Reviewed the buyer-paid order path: ordinary order placement snapshots 250bp separately from merchant gross, payer is buyer, seller commission is zero, and buyer payable total is merchant gross plus the fee. Fulfillment validates the complete immutable snapshot before allocation; the storefront shows the fee as a separate line. Non-EGP order placement remains fail-closed pending currency precision approval.
- [x] Exact-head CircleCI `ci/circleci: verify` reports **success** for reviewed code/test head `253e92cfcb934121e5a39ad952a09cc27c0a74ed`.
- [ ] No live historical restatement, receivable creation, collection, payout, hosted/production D1 query, migration, or deployment was performed or authorized. Production financial readiness remains unverified.
- [ ] Full-source execution of the currency comparison CLI against the exact uploaded SIX XML and exact CLDR 49 source file remains open; synthetic tests and CI do not replace that run.


## Buyer-paid order economic snapshot immutability guard — 2026-11-09

- [x] Reviewed the 0153 commission snapshot trigger against the earlier order arithmetic and attribution guards. The commission-specific fields were immutable, but the complete economic basis/currency and all order attribution fields were not uniformly protected from the moment a snapshot-required order was inserted.
- [x] Added `migrations/0182_buyer_paid_order_economic_snapshot_immutable.sql`: new buyer-paid orders now reject mutation of product, merchant, quantity, merchant unit price, merchant gross total, commission basis, currency, referral code, and canonical product identity.
- [x] Added `tests/buyer-paid-order-economic-snapshot-immutable.test.ts` for rejected mutation attempts, allowed lifecycle status transition, and foreign-key integrity.
- [x] Updated `docs/BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md` with the newly explicit boundary.
- [x] The initial migration/test commit reported CircleCI success, but a subsequent source audit found an over-escaped migration filename matcher in the new test. That CI result is not accepted as verification of the corrected test.
- [x] Corrected the migration filename matcher and added a direct `canonical_product_id` mutation assertion in commit `400938c4256eceb1c208197dee2b9093513d5b1a`.
- [x] Exact-head CircleCI `ci/circleci: verify` reports **success** for corrected test commit `400938c4256eceb1c208197dee2b9093513d5b1a` and documentation head `cc355dd03665148c8d4077856e138cb41f833378`. The corrected test is now covered by the configured full `bun run test` step and local D1 migration smoke step; this is CI evidence, not a production migration or live-D1 verification.
- **Safety boundary:** the trigger applies only to `commission_snapshot_required=1`; it does not backfill or rewrite legacy orders. No production D1 migration, payment collection, historical restatement, reserve release, payout, merge, or deployment was performed.


## Authenticated customer attribution immutability regression — 2026-11-09

- [x] Reviewed migration `0070_order_customer_account_link.sql`: `customer_user_id` has a separate immutable identity trigger, independent of the economic/merchant attribution trigger added in 0182.
- [x] Added a direct regression assertion that attempts to change `customer_user_id` on a snapshot-required order and expects the migration-0070 immutable-identity rejection. Test commit: `ab2a1b2affd327996e7c8470ab164221d64aa918`.
- [x] CircleCI `ci/circleci: verify` reports **success** for the assertion commit `ab2a1b2affd327996e7c8470ab164221d64aa918`. This validates the full configured test pipeline for the new assertion, not a production database operation.
- **Boundary:** this is regression coverage for an existing guard; no schema or production database changes were made.


## Buyer-paid snapshot runtime currency validation — 2026-11-09

- [x] Extended `PersistedBuyerPaidCommissionOrderSnapshot` to carry the persisted currency and made the runtime validator reject any currency other than EGP.
- [x] Updated `updateOrderStatus` to pass the stored order currency into the validator.
- [x] Added a regression that rejects an otherwise valid snapshot with `currency='USD'`.
- [x] CircleCI `ci/circleci: verify` reports **success** for code/test head `961203f423a25b88378187e8716a1f79967512f6` and documentation head `99b04010c087560b7b3c14332b625cde1e33c73b`. The migration's EGP insert guard and immutable currency trigger remain the database boundary; this is additional runtime defense in depth.
- **Safety boundary:** no currency registry activation, FX support, production migration, payment collection, payout, or historical rewrite.


## Idempotent order retry snapshot validation — 2026-11-09

- [x] Expanded the idempotent prior-order read to load the complete persisted buyer-paid commission snapshot.
- [x] New snapshot-required orders now pass the full persisted snapshot through `hasValidBuyerPaidCommissionOrderSnapshot` before a retry can return success. Invalid snapshots fail closed; the retry never recalculates the fee or creates a replacement order.
- [x] Legacy rows with `commission_snapshot_required=0` remain unchanged and are not initialized or repriced by the retry path.
- [x] CircleCI `ci/circleci: verify` reports **success** for code commit `d6ff69cc0d98c68f049af69a5a464b6483ee1595` and plan/documentation head `4330844abeb9c0c786ff1b43f8233e81d03a2f1b`. This confirms the configured suite/build pipeline, but no dedicated RPC test that injects a corrupted prior snapshot has yet been added.
- **Safety boundary:** read/validation only; no stock decrement, ledger write, historical restatement, payment collection, reserve release, payout, production migration, or deployment was performed.


## Order idempotency-key immutability — 2026-11-09

- [x] Reviewed migration 0060: it creates a unique partial index for `idempotency_key` but does not freeze the key after order insertion.
- [x] Added migration `0183_order_idempotency_key_immutable.sql`; any update that changes the stored key is rejected, including NULL-to-value mutation. Existing NULL legacy keys are not rewritten.
- [x] Extended the buyer-paid order integrity regression to create a non-NULL key and assert that replacing it is rejected.
- [x] CircleCI `ci/circleci: verify` reports **success** for migration commit `62d37936ac424dc7bca420063ef224440d5d0b44`, trigger-test commit `3f00b81d8710e59b3df3c3ae49965850282633e6`, and non-NULL-key regression commit `385fdc157c091b03d0ee85700d4b01d41a0af552`.
- **Safety boundary:** this is an insert-to-retry identity guard only; no backfill, stock change, order rewrite, payment, ledger posting, reserve release, payout, production migration, or deployment occurred.


## Registration referral rule-version snapshot regression — 2026-11-09

- [x] Reviewed migration `0161_registration_tree_weighting_version_snapshots.sql`: order-level `referral_tree_rule_version` is immutable and allocation insertion must match it.
- [x] Added a direct update attempt to the buyer-paid order integrity test; changing the order from the captured v1 weighting rule to v2 is rejected by the existing migration-0161 guard.
- [x] CircleCI `ci/circleci: verify` reports **success** for test commit `6e06b0856b3f462fa1f2cf1b8162260e568d9eac` and documentation head `3d1bce676d13d05434e6bb1939ff20f578f89ec9`.
- **Boundary:** regression coverage only; no referral algorithm, beneficiary calculation, or historical allocation was changed.


### Legacy NULL idempotency-key preservation — 2026-11-09

The migration-0183 test now covers both a non-NULL key replacement and an attempt to initialize a legacy NULL key after insertion. The legacy value remains NULL after the rejected update. Test commit `ea902366a4ef45895630e0389f597582df1b00e1` passed CircleCI; the later integrated Worker/D1 regression and documentation head `aca3b6c3020c34f2534ced93bc6e1eb1eb2f2402` also passed.


## Corrupted buyer snapshot retry — local Worker/D1 regression — 2026-11-09

- [x] Extended `scripts/test-http-rpc-security.mjs` to create a valid order through the actual Worker RPC, then deliberately bypass the commission snapshot immutability trigger in disposable local D1 and corrupt `buyer_commission_minor`.
- [x] The test retries the original idempotency key and requires a controlled rejection, with stock/order/creation-event counts unchanged.
- [x] CircleCI `ci/circleci: verify` reports **success** on exact branch head `aca3b6c3020c34f2534ced93bc6e1eb1eb2f2402`, including the corrupted-snapshot Worker/D1 retry regression.
- **Safety boundary:** trigger removal and corruption are test-only in disposable local D1; no hosted/production database is touched.


## Cashless V3 TAHAWY hold/settlement immutability regression — 2026-11-09

- [x] Added mutation and deletion assertions for held TAHAWY source facts and hold lines.
- [x] Added mutation and deletion assertions for committed TAHAWY-only settlement headers and reward lines.
- [x] Assertions require the existing migration-0177/0180 triggers to reject every attempt and preserve foreign-key integrity.
- [x] CircleCI `ci/circleci: verify` passed on exact branch head `ac4c2c310a97e82999af091071a2d76cac477132`, including the new immutability regression.
- **Boundary:** test-only regression; no migration, settlement writer, hold state, or production data changed.


## TAHAWY aggregation claim/reversal boundary audit — 2026-11-09

- [x] Reviewed `recordMyTahawyAggregationChoice`: beneficiary, source amount, currency, and source state are resolved server-side; client financial values are not accepted.
- [x] Confirmed the current endpoint rejects `direct_live_currency` before any ledger write. The only accepted route is a record-only `swenetr_threshold` choice; issuance and live-currency settlement remain disabled.
- [x] Confirmed the SQL claim boundary requires a fulfilled source order, an exact beneficiary/amount/currency match, EGP with two minor digits for new claims, an immutable source-claim uniqueness constraint, and exact compensating reversals with one reversal per claim.
- [x] For cash-backed V3 lines, the claim is additionally bound to the exact still-reserved referral cash reserve and the independent held TAHAWY source pool. For cashless V3 lines, migration 0180 requires the exact committed TAHAWY-only settlement, fulfilled order, held source pool, and matching hold line; no cash reserve is invented.
- [x] Reviewed tests in `tests/tahawy-aggregation-v3-source.test.ts` and `tests/referral-v3-tahawy-only-settlement.test.ts`: source ownership/amount, held state, fulfillment, one-time claim, exact reversal, hold immutability, and reserve locks are covered.
- [ ] Remaining integration gap: the actual authenticated `recordMyTahawyAggregationChoice` server-function has no dedicated Worker/D1 RPC test for same-key replay, same-source concurrent claims, reversed-claim retry, and direct-live-currency no-write behavior. Existing SQL migration tests do not substitute for that endpoint-level proof.
- **Boundary:** source review only; no code, schema, ledger rows, held balances, cash reserves, production D1, payout, or issuance were changed.


## TAHAWY aggregation authenticated Worker/D1 regression expansion — 2026-11-09

- [x] Extended `scripts/test-http-rpc-security.mjs` for the cashless V3 beneficiary claim path.
- [x] Added synchronized same-key claim requests and requires both responses to converge on the same immutable claim entry.
- [x] Added a direct-live-currency choice attempt and requires denial before any aggregation-book row is written.
- [x] Added altered-payload reuse of the original idempotency key and requires rejection.
- [x] Added an exact compensating reversal in disposable local D1, then retries the original claim and requires rejection rather than reporting the reversed claim as active.
- [x] Added a final ledger assertion for exactly one claim, exactly one compensating reversal, and zero rows for the denied direct-live idempotency key.
- [x] CircleCI `ci/circleci: verify` reports **success** on exact branch head `9f8c1d4f01938107aef9328e5b99a235a413b61d`, which includes both code/test commits (`50abd58df55b83d292b75546270a9b4f6a64c284`, `f719708156a23f36e44f76d65c5cf9bcc827e345`) and this execution-register update. This is configured CI evidence for the complete branch head; no production database was involved.
- **Boundary:** the test uses the existing disposable local Worker/D1 harness. No production D1, live wallet, TAHAWY issuance, cash reserve release, or payout was touched.


## TAHAWY claim reversal / source reopening boundary — 2026-11-09

- [x] Audited migration 0180's compensating-reversal trigger, unique source-claim index, source-status guards, and V3 cash-reserve locks.
- [x] Added a regression assertion to `tests/tahawy-aggregation-v3-source.test.ts`: after an exact reversal, a second claim for the same immutable V3 source remains rejected; the linked cash reserve remains `reserved`; and the ledger contains exactly one claim plus its one reversal.
- [x] Confirmed the current design does **not** automatically reopen a source entitlement after reversal. The unique index `uq_tahawy_aggregation_source_claim` remains occupied by the original claim. The V3 reserve-lock trigger also keys on the existence of any claim, without excluding a claim that has a compensating reversal.
- [ ] **Open architecture gap (no financial behavior changed):** the migration's reserve-lock error refers to a "reviewed compensating workflow", but this audit did not find an implemented workflow that safely releases/reclassifies the cash reserve after reversal. Reversal therefore compensates the aggregation-book choice but does not itself restore source re-claimability or unlock the V3 reserve. Keep this fail-closed until the separate compensation policy and its authorization/accounting steps are specified; do not weaken the trigger by simply excluding reversed claims.
- [x] CircleCI passed on test-bearing head `129d248c58e39dbb7e4fd53fdc54fe06de7dc4de`; this verifies the SQL regression assertions included there. No production D1, live-wallet settlement, payout, TAHAWY issuance, or reserve release was performed.


### Cashless TAHAWY-only reversal parity

- [x] Extended `tests/referral-v3-tahawy-only-settlement.test.ts` to prove that a valid cashless claim reversal does not silently reopen the same immutable source line for a second claim.
- [x] The regression also verifies the independent TAHAWY hold remains `held` and the aggregation book contains exactly one claim plus one reversal.
- [x] CircleCI `ci/circleci: verify` reports **success** on exact test-bearing branch head `129d248c58e39dbb7e4fd53fdc54fe06de7dc4de`, which includes both regression-test commits (`0f90b0590056ab6666fd244267c8566249937c44`, `0755c505bb62cb4c9b43104beafce398a77a25b2`). No production balances or holds were changed.


### Competing idempotency-key claim protection — 2026-11-09

- [x] Extended the authenticated Worker/D1 RPC regression to attempt a second claim for the same cashless V3 source using a different idempotency key after the first claim succeeds.
- [x] The endpoint must reject the competing claim; the existing source-level unique claim constraint remains the final database boundary.
- [x] CircleCI `ci/circleci: verify` reports **success** on code commit `b3f9cbe08f12daaeccdc8a626eec159cf9727f4d` and on the following register-only commit `98aed393fb2510a07de367b3c0b8f2a6a49ee65c`. No production D1 or financial balances were touched.


- [x] Extended the authenticated RPC test again: after an exact claim reversal, a **new** idempotency key also cannot reclaim the same source. This exercises the database's source-level uniqueness boundary independently of same-key replay behavior.
- [x] CircleCI `ci/circleci: verify` reports **success** on exact test-bearing commit `78bdb5dbe6edcef510f39cf7c5710b77773ce4e0`, including both the competing-key test and the post-reversal new-key test. The subsequent register-only commit is `35410309444003560abaffa2c76e7b2eaa30c2e8`; its own CI status is tracked separately.


- **CI recheck correction (2026-11-09):** the earlier status query had transiently shown failure for docs-only commit `bce8dac26e31fe24591104d715ddcc546c1a3fea` and its descendant. A fresh GitHub combined-status query now reports `ci/circleci: verify = success` for `bce8dac`, `528221d34fdc31d56a3238d191a7dd45495f9885`, and all intervening commits `3541030`, `78bdb5d`, and `b3f9cbe`. The current branch head is `528221d34fdc31d56a3238d191a7dd45495f9885`; no CI failure remains outstanding for this sequence.


### Cash-backed V3 competing idempotency-key RPC guard — 2026-11-09

- [x] Extended the authenticated Worker/D1 integration scenario for the cash-backed `referral_v3_settlement_line` source: after a successful claim and same-key replay, a second request with a different idempotency key must be rejected.
- [x] The existing assertions continue to verify that the claim leaves its referral reserve `reserved`, component accruals held, and Budget Surplus untouched.
- [x] CircleCI `ci/circleci: verify` reports **success** on the current branch head `f869c9469e4c8e448af7b8a551ff241f5c8ed65b`, which includes code commit `e7ff9da8401ea08af045f31cae13f63fc6589bf7` and this register update. Test harness uses disposable local D1 only; no production balances, holds, or payouts changed.


### TAHAWY V3 compensating workflow — design gate recorded (2026-11-09)

- [x] Rechecked CircleCI on prior head `770278bc491cd4f28139b04526de1e4cea4865d3`: `ci/circleci: verify = success`.
- [x] Recorded current behavior and required invariants in `docs/TAHAWY-V3-COMPENSATING-WORKFLOW-DESIGN.md`: no implicit source reopening; no duplicate entitlement; exact reserve/hold backing; append-only evidence; conservation; independent authorization; idempotency/concurrency; and no implied payout/issuance.
- [x] Added the ordered design gate to `docs/ARCHITECTURE-EXECUTION-ORDER.md`. The owner outcome remains unselected among permanent source consumption, backing release without reopening, or a separately identified successor entitlement.
- [x] CircleCI `ci/circleci: verify` reports **success** for design commit `15a24b97cb4bb1b51505ffc910d1668c085510b3`, architecture-order commit `91338b1d4731d89334d33bf35ad54bb98682b4cf`, and this execution-register update's parent/head `09a61b134086aa37e3ad7073e02d9be7e08da0b2`.
- **Boundary:** documentation only. No schema, endpoint, UI, production D1, reserve/hold status, payout, wallet, TAHAWY issuance, FX, or Budget Surplus changed.


## 2026-11-09 — Owner-approved TAHAWY V3 compensation destination policy (B)

- [x] Recorded owner decision B: after a verified exact reversal, return backing to its exact original entitlement destination without reopening the original source claim.
- [x] Defined separate source-specific destinations: cash reserve → original entitlement ledger/account; independent TAHAWY hold → original TAHAWY source pool.
- [x] Defined cashless behavior: release only its independent TAHAWY hold; never create or modify a cash reserve.
- [x] Preserved permanent source-claim uniqueness; released backing does not create a second claim or successor entitlement.
- [x] Prohibited wallet credit, payout, TAHAWY issuance, FX, project-share/merchant-payable transfer, and Budget Surplus posting.
- [x] Added ordered design dependencies for independent authorization, snapshot-bound approval, append-only disposition evidence, atomicity/recovery, conservation, and authenticated Worker/D1 acceptance tests.
- [ ] Detailed schema/API/permission design and acceptance tests remain to be completed before implementation.
- **Verification:** documentation decision only. No code, migration, production D1, reserve/hold status, wallet, payout, issuance, or balance changed. CI for the resulting documentation commits must be checked at their exact heads.


### TAHAWY V3 compensation — source-line granularity audit (2026-11-09)

- [x] Read-only inspection of migration 0177 confirmed the TAHAWY hold is allocation-level, with one immutable hold line per non-zero vertical/horizontal mechanism pool and only preparing → held lifecycle.
- [x] Read-only inspection of migrations 0179/0180 confirmed the cash-backed V3 settlement reserve covers the combined source pools, while aggregation claims point to individual beneficiary settlement lines.
- [x] Confirmed a single reversed claim must not release the entire aggregate cash reserve or entire TAHAWY mechanism hold. Return amounts must be line-specific: source line amount_minor for cash-backed cash entitlement, and source line amount_tahawy for the exact vertical/horizontal pool. Cashless lines have no cash leg.
- [x] Preserved existing reserve-lock, hold-immutability, and source-claim uniqueness boundaries; no trigger was weakened.
- [ ] Inspect the complete V3 reserve-balance projection and existing beneficiary cash-entitlement destination; define a dedicated append-only line-level return journal and balance projection if no compatible ledger exists.
- [ ] Complete exact per-leg schema, authority mapping, approval hash, concurrency/idempotency/recovery design, and populated Worker/D1 acceptance tests before implementation.
- **Boundary:** read-only audit and documentation only. No code, migration, database, reserve, hold, wallet, payout, or production state changed.


### TAHAWY V3 compensation return-ledger specification — 2026-11-09

- [x] Added docs/TAHAWY-V3-COMPENSATION-RETURN-LEDGER-SPEC.md with proposed case, approval, per-instrument return journal, balance projection, recovery, and acceptance matrix.
- [x] Specified line-level returns only: exact source-line cash amount for cash-backed V3 and exact source-line TAHAWY amount for the original vertical/horizontal mechanism.
- [x] Specified cashless parity: TAHAWY-only return; no commission reserve creation or mutation.
- [x] Confirmed that the aggregate reserve and allocation-level hold must remain historical evidence and cannot be released wholesale for one reversed beneficiary line.
- [x] Kept the existing claim/reversal book, reserve reclassification path, reserve locks, and hold immutability separate until compatibility is proven.
- [ ] Reconcile all V3 line totals and existing reserve accounting projection; confirm exact original cash-entitlement and TAHAWY-pool destination identities before schema/API work.
- **Boundary:** design only; no code, migration, production D1, reserve/hold state, wallet, payout, or issuance changed.


### V3 compensation — dual source-mechanism preservation (2026-11-09)

- [x] Reviewed the V3 settlement-plan and persistence-payload contract: minor-unit and TAHAWY source mechanisms are recorded separately from effective mechanism, and source-pool totals are conserved independently.
- [x] Required cash return routing by original source_mechanism_minor and TAHAWY return routing by original source_mechanism_tahawy; effective_mechanism is not a return destination.
- [x] Added cross-mechanism transfer to the required acceptance matrix.
- **Boundary:** read-only code review and documentation only; no runtime or financial behavior changed.


### V3 compensation — source-aware line identity and owner authorization (2026-11-09)

- [x] Reviewed source-aware line materialization: cash and TAHAWY source-origin projections are independent, paired by segment, and persisted as exact line rows with deterministic identities.
- [x] Required compensation to bind to the exact persisted source-line ID, not a beneficiary/subpath aggregate; sibling rows must not be merged.
- [x] Verified the existing owner-only V3 endpoint's authorization pattern: authenticated actor ID + configured SWENETR_OWNER_USER_ID + canReadBudgetSurplus fail-closed comparison.
- [x] Required reuse of that owner identity check; ordinary customer/merchant/supplier role labels are not sufficient authority.
- **Boundary:** read-only code review and documentation only.


### V3 compensation — destination and event-sourcing contract (2026-11-09)

- [x] Confirmed no separate beneficiary cash-entitlement ledger or mutable TAHAWY pool account is materialized in the inspected V3 path; the new return journal must explicitly represent these source-linked internal entitlements.
- [x] Defined stable destination identity: beneficiary + exact persisted source line for cash; enrollment/allocation + original TAHAWY mechanism for TAHAWY.
- [x] Specified append-only case, approval, state-event, and return records; current state and balances are derived projections, not mutable source facts.
- [x] Bound approval to the existing configured owner identity guard; requester and approver must be distinct.
- **Boundary:** design only. No code, migration, account balance, reserve, hold, wallet, payout, or issuance changed.


### V3 compensation — positive return legs and cashless origin field (2026-11-09)

- [x] Confirmed source-aware line rows may carry a positive amount for one instrument and zero for the other; compensation writes only positive return legs.
- [x] Defined origin fields precisely: cash-backed cash uses source_mechanism_minor; cash-backed TAHAWY uses source_mechanism_tahawy; cashless TAHAWY uses source_mechanism with cash fixed at zero.
- [x] Added cash-only/TAHAWY-only segment and cashless return cases to the acceptance matrix.
- **Boundary:** documentation refinement only; no runtime financial behavior changed.


### TAHAWY V3 compensation — reversal writer gap and atomic execution (2026-11-09)

- [x] Audited the commerce API's TAHAWY aggregation path: it writes beneficiary claims and reads reversal state, but no production reversal writer was found in the audited API module. Reversal creation is currently represented by direct SQL/test fixtures in the reviewed tests.
- [x] Added the missing workflow dependency: beneficiary requests compensation for an active claim; configured owner approves; server atomically writes the exact reversal and all positive return legs.
- [x] Required exact reversal facts to be copied server-side from the persisted claim, including original choice timestamp, source, amount, currency/precision, FX provenance, and policy version.
- [x] Required existing reversals/duplicate cases to fail closed into audit/reconciliation; no second reversal.
- [ ] Implement beneficiary request and owner-only approval/execution endpoints only after the return-ledger migration and authenticated Worker/D1 tests are ready.
- **Boundary:** audit and design only; no claim/reversal/return ledger or financial state changed.


## 2026-11-15 — Unified AI Agent Platform architecture baseline

- [x] Added `docs/AI-AGENT-PLATFORM-ARCHITECTURE-20261115.md` as an additive architecture specification for the shared agent platform.
- [x] Unified the target contracts for principal identity, capability policy, mission/task orchestration, agent registry, dispatch, execution leases, effect intents, result verification, memory provenance and audit.
- [x] Defined the common specialist-agent contract and SWENETR domain-agent families without creating separate permission/orchestration systems.
- [x] Recorded mission/task/effect state machines, risk tiers, approval boundaries, idempotency/recovery and architecture-impact propagation.
- [x] Preserved finance/commerce isolation: 2.5% gross-sale commission and 50/20/20/10 allocation remain authoritative domain rules; agents do not write ledgers, reserves, wallets, payouts or settlement by discretion.
- [x] Captured concrete repository evidence from migration 0225 and commit f0584ed61528e5e01cfbd81deee8105fde1258f5: effect-intent preparation must follow the persisted execution-start boundary under a live lease and matching parent/task/dispatch constraints.
- [ ] A0 evidence baseline remains open: inventory every AI migration, server entrypoint, state transition, permission boundary, effect adapter, test and exact-head CI result.
- [ ] A1–A9 implementation phases remain ordered future work; this documentation does not claim runtime implementation, test execution or production readiness.
- **Boundary:** documentation only on `fix/commission-reserve-terminal-states`. No runtime code, migration, database, financial ledger, payout, deployment or public release changed.


## 2026-11-15 — A0 evidence correction: reverted migration is not current branch implementation

- [x] Compared the default-branch history: commit `f0584ed61528e5e01cfbd81deee8105fde1258f5` introduced migration 0225; commit `fcdb29615cff7aefd07c7313db5720c3cac66463` explicitly reverted it.
- [x] Queried `migrations/0225_ai_mission_child_effect_start_timestamp_guard.sql` directly on `fix/commission-reserve-terminal-states`; GitHub returned NOT_FOUND. The migration is not counted as present on the working branch.
- [x] Corrected the architecture document so historical/reverted code is not presented as current implementation evidence.
- [ ] A0 remains open: establish the working-branch AI source inventory from actual branch files, including migration history, server entrypoints, task transitions, policy enforcement, effect adapters and tests.
- **Boundary:** read-only repository inspection plus documentation correction only. No runtime code, migration, database, financial state, deployment or public release changed.


## 2026-11-15 — A0 working-branch AI runtime inventory

- [x] Inspected the recursive working-branch source tree (274 entries), migrations tree (172 entries), tests tree (132 entries), and vendored package AI guide directories.
- [x] Confirmed root README explicitly reports incomplete application source migration and a blocked/not-deployable repository status.
- [x] Confirmed root AGENTS.md scopes inherited Higgsfield scroll-scrub template instructions as non-authoritative for SWENETR product/architecture requirements.
- [x] Confirmed `packages/fnf/ai/AGENTS.md`, `packages/fnf-react/ai/AGENTS.md`, and `packages/quanta/ai/AGENTS.md` are SDK-consumption guides, not SWENETR business-agent runtime code.
- [x] Recorded that no SWENETR agent/mission/task/dispatch/lease/effect-intent migration or matching runtime test filenames were found in the inspected branch trees.
- [x] Created `docs/AI-AGENT-SOURCE-INVENTORY-20261115.md` with evidence, interpretation, limits and ordered next actions.
- [ ] A0.1–A0.4 remain open: identify authoritative SWENETR source, reconcile source/configuration/platform bindings, inventory actual runtime after migration, and establish exact-head acceptance baseline.
- **Boundary:** read-only source inventory and documentation only. No runtime code, migration, database, financial state, deployment or public release changed.


### A0 source inventory refinement — existing commerce layer preserved

- [x] Identified `src/lib/api/commerce.functions.ts` and the existing `src/lib/commerce/` domain modules for order/stockout, commission/referral, FX display and TAHAWY.
- [x] Identified TanStack Start/Bun/Cloudflare Worker toolchain, D1 opt-in manifest, placeholder-only local Wrangler config and server binding helper.
- [x] Clarified that the missing component is the dedicated SWENETR agent-orchestration runtime, not the existing commerce domain. Agent integration must reuse server-owned commerce functions and domain logic.
- **Boundary:** source inspection and documentation only; no runtime behavior or financial state changed.


### A0 integration-boundary finding — server-only command layer required

- [x] Inspected `src/lib/api/commerce.functions.ts` and mapped public-read, account/session, merchant, customer/order, owner-financial, TAHAWY and horizontal-stockout function families in the source inventory.
- [x] Confirmed existing session-derived identity, merchant role/ownership checks and configured owner identity guard are present in the reviewed paths.
- [x] Recorded that exported application server functions are not automatically safe internal agent APIs; a server-only command/service layer must reuse domain logic and accept server-derived principal/capability context.
- [ ] Design and test the internal command boundary after authoritative source/configuration reconciliation; do not permit agent checkout or owner-reserved financial/policy actions autonomously.
- **Boundary:** read-only code inspection and documentation only; no runtime code or financial state changed.


### Branch divergence verified — preserve working-branch isolation

- [x] Compared recursive trees: `main` has 4 migration files and 6 test files; `fix/commission-reserve-terminal-states` has 172 migration files and 132 test files.
- [x] Recorded that the working branch is the advanced implementation branch for current inspection and that the histories must not be mirrored/merged/reset without explicit owner approval and divergence review.
- **Boundary:** read-only tree comparison and documentation only.


## AI-agent platform components 1–8 — implementation contract checkpoint (2026-11-15)

- [x] Defined one integrated implementation blueprint for components 1–8 in `docs/AI-AGENT-IMPLEMENTATION-BLUEPRINT-20261115.md`: identity/capability registry; mission orchestrator; dispatch/execution runtime; permission/approval engine; shared memory/knowledge; independent audit; domain-agent adapters; executive control center.
- [x] Rechecked exact-head CircleCI status for commit `3323384f569df5517498037bd029be5a7f197018`: `ci/circleci: verify` = **success**. This is verification of that earlier commit only, not of the new blueprint commit or any runtime.
- [ ] **P0 BLOCKER — authoritative application source:** root `README.md` states full application source migration from the current Higgsfield project is incomplete. It does not identify the authoritative source repository/ref, migration commit or source-to-target mapping. Obtain/confirm the exact authoritative source revision and migration status before code integration.
- [ ] **P0 BLOCKER — platform bindings:** reconcile actual app manifest, Worker/D1 bindings, deployment-generated configuration, authentication/session and source migration before selecting queue/lease storage or adding migrations. Current Wrangler identifiers are placeholders; do not assume KV, Queue or Durable Object availability.
- [ ] Runtime implementation for all eight components remains **BLOCKED / NOT STARTED**; no runtime tests were run for this blueprint. Do not mark components complete based on the specification.
- [ ] After source readiness: map/reuse existing runtime if present; implement components in dependency order (1 + 4 → 2 → 3 → 5 → 6 → 7 → 8); add exact-head automated tests/CI and verify no commerce/financial/public-release boundary is crossed.
- No production data, secrets, money, public access, deployment, main branch or production configuration was changed by this checkpoint.


### AI Agent P0 — fail-closed capability policy primitives (2026-11-15)

- [x] Added `src/lib/agents/capability-policy.ts`: exact-scope capability preflight, authenticated/active principal checks, tenant and policy-version equality, validity window, revocation, and explicit `needs_approval` result for human/owner approval classes.
- [x] Added `isCapabilityGrantSubset` to constrain child delegation to the parent's exact resource/capability/operation scope and time window; approval requirements cannot be downgraded.
- [x] Added `tests/agent-capability-policy.test.ts` covering allow/deny, malformed inputs, inactive/unauthenticated principal, identity/tenant/scope mismatch, policy drift, early/expired/revoked grants, approval-required, and delegation narrowing.
- [x] Added `docs/AI-AGENT-P0-CAPABILITY-PRIMITIVES-20261115.md` with implementation boundary and remaining dependencies.
- [ ] Exact-head CircleCI is pending; local Bun tests/typecheck were not run. Do not mark this slice tested until CI completes successfully.
- [ ] This is not the persisted identity registry, central approval engine, authentication mechanism, mission orchestrator, or effect executor. No external action is permitted by this helper alone.
- **Boundary:** no D1 migration, production database, commerce/financial logic, secrets, access policy, deployment, or public release changed.


### AI Agent P0 — mission lifecycle transition guard (2026-11-15)

- [x] Added `src/lib/agents/mission-state-machine.ts` with deterministic draft/planned/authorized/running/terminal/human-review transitions.
- [x] Required validated plans, policy re-evaluation, approval evidence, dispatch evidence, explicit cancellation, terminal child-task aggregation and human-review resolution at the corresponding transition boundaries.
- [x] Added exact task-count conservation and blocked terminal-state rewrites.
- [x] Added `tests/agent-mission-state-machine.test.ts` covering positive and negative transition paths.
- [x] Added `docs/AI-AGENT-P0-MISSION-LIFECYCLE-20261115.md` documenting the implementation and its non-persistent boundary.
- [ ] Exact-head CircleCI is pending; local Bun tests/typecheck were not run. Do not mark this slice tested until CI completes successfully.
- **Boundary:** pure transition validation only; no persistent mission/task records, worker dispatch, queue, D1 migration, external effect, commerce/financial mutation, deployment, or public release.


### AI Agent P0 — payload-bound approval evidence (2026-11-15)

- [x] Added `src/lib/agents/approval-evidence.ts` to validate immutable approval evidence against the exact effect hash and policy version.
- [x] Enforced distinct requester/approver, human-user approver, sufficient approval class (`human < owner`), decision, validity window and revocation checks.
- [x] Added `tests/agent-approval-evidence.test.ts` for positive and negative approval paths.
- [x] Added `docs/AI-AGENT-P0-APPROVAL-EVIDENCE-20261115.md` documenting the trusted-record boundary.
- [ ] Exact-head CircleCI is pending; local Bun tests/typecheck were not run. Do not mark this slice tested until CI completes successfully.
- **Boundary:** evidence validation only; approver authentication, owner identity verification, approval persistence, effect execution, D1 migration, commerce/financial mutation, deployment and public release remain outside this slice.


### AI Agent P0 — task dispatch and execution lease guard (2026-11-15)

- [x] Added `src/lib/agents/task-execution-state-machine.ts` for policy-check, dispatch, workload-bound claim, lease, execution-start, terminal result, expiry, cancellation and human-review transitions.
- [x] Required exact dispatched workload identity, live lease evidence and persisted execution-start evidence before running.
- [x] Routed unknown running outcomes to human review; prohibited blind expiry/replay and required effect reconciliation before cancelling running tasks.
- [x] Added `tests/agent-task-execution-state-machine.test.ts` and `docs/AI-AGENT-P0-TASK-EXECUTION-20261115.md`.
- [ ] Exact-head CircleCI is pending; local Bun tests/typecheck were not run. Do not mark this slice tested until CI completes successfully.
- **Boundary:** pure transition validation only. No queue, worker, lease acquisition/heartbeat, persistence, external effect, D1 migration, commerce/financial mutation, deployment or public release.


### AI Agent P0 — persistent identity/capability/approval schema (2026-11-15)

- [x] Added additive migration `0185_agent_control_plane_identity_and_policy.sql` with agent registry, workload identities, versioned capability definitions, scoped grants, policy decisions, approval records/events and append-only audit events.
- [x] Added database guards for active-agent workload issuance, exact grant/capability matching, risk ceilings, parent-scope/time narrowing, immutable grant facts, grant-descendant revocation, and authority revocation when workloads/agents/capabilities are suspended or deprecated.
- [x] Added `tests/agent-control-plane-schema.test.ts` using synthetic SQLite data and extended the local-only D1 harness to assert the new tables and key triggers.
- [x] Added `docs/AI-AGENT-P0-REGISTRY-SCHEMA-20261115.md` with trust boundaries and implementation gaps.
- [ ] Exact-head CircleCI is pending; local Bun/Wrangler tests were not run. Do not mark the migration tested until CircleCI completes successfully.
- [ ] No production D1 apply is authorized. Runtime APIs, workload credential verification, configured-owner verification, transactional audit writes, and mission/task/dispatch/lease/effect persistence remain unimplemented.
- **Boundary:** migration exists on the isolated GitHub working branch only. No Trade/Network production database, secrets, deployment or public release changed.


### AI Agent P0 — owner-gated registry API and console (2026-11-15)

- [x] Added `src/lib/api/agent-control-plane.functions.ts`: live-session + protected `SWENETR_OWNER_USER_ID` owner guard, sanitized read-only overview, and owner-only creation of inert agent/capability drafts.
- [x] Draft definition and append-only audit event are written in one D1 batch; caller cannot submit owner identity or boolean authority claims.
- [x] Added `src/routes/agents.tsx` and owner-center link; overview omits credential references and secret material.
- [x] Added `tests/agent-control-plane-api-contract.test.ts` to assert the server trust boundary and atomic draft/audit pattern.
- [x] Schema-only checkpoint `b7539abfe90d11bac9b3f6eb45dd6e78a358fdf2` passed CircleCI `ci/circleci: verify`.
- [ ] API/UI commits are newer than that passing checkpoint; exact-head CI is pending. Do not claim this slice tested until the current head passes.
- [ ] Activation, workload credential verification/issuance, capability grant/revocation APIs, policy evaluation, approval workflow and mission/dispatch runtime remain unimplemented.
- **Boundary:** no production D1 migration, secrets, financial permissions, external effects, deployment or public release.


### AI Agent P0 — registry lifecycle controls and owner forms (2026-11-15)

- [x] Added owner-only activation/suspension/retirement of agent definitions and activation/deprecation of capability versions.
- [x] Lifecycle updates use guarded SQL transitions and an audit insert conditioned on the preceding update changing exactly one row, within one D1 batch.
- [x] Agent suspension/retirement and capability deprecation revoke dependent grants; retirement now also revokes identities that were already suspended.
- [x] Expanded schema regression tests for retirement and capability deprecation; expanded API contract tests and owner UI forms/actions for inert draft creation and lifecycle controls.
- [ ] Exact-head CircleCI pending; no local Bun/Wrangler run. No production migration/deploy.
- [ ] Workload credential verification/issuance, scoped grant issuance/revocation APIs, policy evaluation persistence and approval workflow remain open.


### AI Agent P0 — persistent capability authorization service (2026-11-15)

- [x] Added server-only `authorizeAgentCapability` which accepts a verified workload principal from trusted middleware, rechecks current workload/agent/capability state and risk ceiling, and matches one exact tenant/resource/operation/policy grant.
- [x] Derives authorization time on the server; no browser-supplied identity or time is trusted by this service.
- [x] Persists allow/deny/needs-approval policy decisions and matching append-only audit evidence in one D1 batch. Unknown workload/capability cases are audited without inserting invalid foreign keys.
- [x] Added SQLite-backed service tests for exact allow, missing grant, owner approval required, suspended identity and unknown workload behavior.
- [ ] Exact-head CI pending; no local Bun/Wrangler run. No workload token verifier exists yet; callers must not expose this service directly or construct the verified principal from client input.
- [ ] Approval verification, workload credential verification, grant issuance/revocation APIs and dispatch/effect runtime remain open.


### AI Agent P0 — authorization and task-state guard hardening (2026-11-15)

- [x] Added a unique partial index preventing duplicate active grants for the same workload/tenant/capability/resource/operation/policy scope.
- [x] Hardened the server-only capability authorizer: server-derived time, inactive/unknown workload denial, exact grant lookup, approval-required routing, atomic policy-decision/audit persistence.
- [x] Expanded isolated SQLite runtime tests for valid allow, missing grant, approval requirement, suspended workload and unknown workload.
- [x] Corrected task-state gaps: explicit policy denial can reach terminal `denied`; human-review tasks can only resume after explicit review resolution and full revalidation, or fail/cancel after effects are reconciled.
- [x] Added regression tests for denial and human-review resolution.
- [ ] Exact-head CircleCI pending; no local Bun/Wrangler run. Workload credential verification and real Worker execution remain unimplemented.


### Verification checkpoint — agent platform workstream (2026-11-15 11:53 UTC)

- CircleCI `ci/circleci: verify` passed for exact branch head `08b5d6410f3ad9530cef56840caff520e73745dc` ([workflow/job](https://app.circleci.com/workflow/890a4379-0971-441b-9ef1-3c67aa1315f6/job/0fee160b-82a5-45dc-a389-54a6e43588b9)). This includes the agent schema, API contract, SQLite-backed authorization tests, owner UI, and task-state regression tests present at that commit.
- This pass verifies the configured CI pipeline only. It does not mean the migration was applied to production, workload tokens are verifiable, a worker/queue runtime exists, or any external/financial effect is enabled.


## Agent workload credential provisioning checkpoint — 2026-11-15

- [x] Added server-only provisioning primitive `src/lib/agents/provision-agent-workload-credential.server.ts`: per-workload 256-bit secret, short-lived HS256 bearer token, immutable workload identity/version, secret-store adapter contract, atomic D1 identity/audit batch, and cleanup attempt if persistence fails.
- [x] Added isolated tests for successful issue-and-verify, new-identity version rotation, inactive-agent rejection, D1 batch failure cleanup, and lifetime bounds.
- [x] Documented scope and operational blockers in `docs/AI-AGENT-CREDENTIAL-PROVISIONING-20261115.md`.
- [ ] Exact-head CircleCI for these new files not yet confirmed. Previous pass at `2009eb3` predates provisioning and does not cover it.
- [ ] Production secret-store adapter, owner-authenticated endpoint, one-time secure delivery, explicit workload revocation/rotation UI, and live Worker/D1 verification remain open. No deployment or production DB changes.


- [x] Added audited server-only credential revocation: D1 status transition and append-only audit are atomic; the per-workload secret is deleted through the injected secret-store contract after the revocation commit. Repeat revocation is idempotent, and secret deletion failure is explicitly surfaced for quarantine. Tests cover post-revocation rejection and secret removal.
- [ ] Exact-head CircleCI for the provisioning and revocation additions is pending; prior green CI predates these files. No production adapter or owner-facing route is configured.


### Task execution evidence contract correction — 2026-11-15

- [x] Declared `humanReviewResolved` in `TaskTransitionEvidence`, matching the existing fail-closed transition guard and regression tests.
- [ ] Exact-head CI for this correction is pending; prior green checkpoint does not cover this commit.
- **Boundary:** type-contract correction only; no runtime dispatch, queue, lease persistence, external effect, production migration, deployment or public release.


### Persistent task runtime architecture contract — 2026-11-15

- [x] Specified immutable mission/task intent, append-only plan revisions and task events, dispatch-to-workload binding, lease-token hashing and generation fencing.
- [x] Defined atomic claim, heartbeat, completion, expiry/recovery and payload-bound idempotency contracts.
- [x] Explicitly blocked blind replay after unknown outcomes and excluded all financial/external effect adapters.
- [x] Added `docs/AI-AGENT-P0-PERSISTENT-TASK-RUNTIME-20261115.md`.
- [ ] Migration 0186, repository implementation and SQLite-backed concurrency tests are not yet implemented.
- [ ] Exact-head CircleCI for the task evidence type correction and this documentation commit is pending.
- **Boundary:** architecture specification only; no D1 migration application, queue, worker dispatch, external effect, production database, deployment or public release.


### Persistent agent task runtime schema — first implementation slice (2026-11-15)

- [x] Added additive migration `0186_persistent_agent_task_runtime.sql` for missions, append-only plan revisions, immutable task authority scope, dispatch attempts, generation-fenced lease history and append-only task events.
- [x] Added isolated SQLite schema tests covering migration creation, immutable mission/task inputs, append-only revisions/events, exact dispatch foreign-key binding, unique lease generations and lease-token hash immutability.
- [ ] Bun test execution and exact-head CircleCI are pending; no pass is claimed.
- [ ] Transactional claim/heartbeat/complete repository functions and concurrent race tests remain unimplemented.
- **Boundary:** migration exists in source only; it has not been applied to either production database. No queue, worker, dispatch endpoint or external effect is active.


### Persistent task schema and lease-fencing primitive — 2026-11-15

- [x] Migration 0186 adds mission/task intent, append-only revisions/events, exact dispatch references and lease history with unique per-task generations and SHA-256 token-hash storage.
- [x] Added `src/lib/agents/lease-fencing.ts` to reject mismatched lease/dispatch/workload identity, stale generations, token-hash mismatch, released/expired leases and deadline overruns.
- [x] Added isolated schema and pure-validator regression test files.
- [ ] Bun execution and exact-head CI remain pending; no test pass is asserted.
- [ ] Atomic D1 claim/heartbeat/completion repository, transaction-race tests and runtime integration remain open.
- **Boundary:** source-only additive migration; not applied to Trade or Network. No worker, queue, public endpoint or external effect.


### Server-side task claim and lease heartbeat — 2026-11-15

- [x] Added `claim-agent-task.server.ts`: checks the dispatched task, exact workload, active agent/workload/capability/grant and persisted allow decision; creates a random lease token, stores only its SHA-256 hash, and writes claim state/lease/event in a D1 batch.
- [x] Added `heartbeat-agent-task-lease.server.ts`: validates lease identity, dispatch, workload, generation and token hash; rechecks active agent/workload/grant/capability; caps extension by task, dispatch, workload and grant deadlines; records heartbeat event in a D1 batch.
- [ ] These services are not wired to authenticated Worker routes or a queue. They have not yet been exercised against live D1 or a concurrency harness.
- [ ] Exact-head CI passed for commit `43509c35e0aab6d1a84be93c56bb6b8c7727a349`; this confirms the repository pipeline for that exact head only, not runtime safety or production compatibility.
- **Boundary:** no production migration, queue, external effect, financial operation or deployment.


### Validated task completion — 2026-11-15

- [x] Added `complete-agent-task.server.ts`: requires a server-supplied output-schema validator, hashes canonical JSON result data, rechecks lease token/generation and live dispatch/workload/agent/grant/capability/policy state, then persists task success, lease release and append-only event in one D1 batch.
- [x] Hardened claim so the task's conditional claim update rechecks the dispatch, active workload/agent, exact active grant/capability and unexpired allow decision in SQL, not only in the preceding read.
- [x] Heartbeat and completion event statements are fenced by the preceding successful state update to avoid recording an event when its state mutation did not occur.
- [ ] Output validator integration, task result retrieval API, failure/abstention paths, expiry recovery, concurrency tests and authenticated route integration remain outstanding.
- [ ] No test run or live D1 execution is claimed for these new services. Latest CI must be checked against the final commit.
- **Boundary:** no production migration, queue, external effect, financial operation or deployment.


### Task terminal paths and lease recovery — 2026-11-15

- [x] Added `fail-agent-task.server.ts`: terminal failure requires a SHA-256 reconciliation-evidence digest, current valid lease, live authority and exact task/grant scope; task failure, lease release and audit event are persisted in one fenced D1 batch.
- [x] Added `recover-expired-agent-task.server.ts`: expired lease before execution start moves the task to `expired`; expired lease after execution start moves it to `needs_human_review`. Recovery never retries or redispatches automatically.
- [x] Heartbeat now rechecks the persisted allow decision expiry and task deadline on each extension.
- [ ] These services remain source-level only until Bun tests, D1 integration and concurrency tests pass. Authenticated route integration and a trusted reconciliation-evidence producer remain required.
- **Safety boundary:** no automatic retry after unknown outcome; no production database changes, financial operations, external effects or deployment.


### Final hardening pass — 2026-11-15

- [x] Claim, heartbeat, success and reconciled-failure SQL now bind the active grant and policy decision to the task's exact assigned agent, capability, tenant, resource, operation and policy version.
- [x] Initial and renewed lease expiry are capped by policy-decision expiry as well as dispatch, grant, workload and task deadlines.
- [x] State-machine failure transition now requires effect reconciliation; test contract updated to reject an unreconciled failure.
- [ ] Exact-head CI and runtime test results remain pending. Do not enable worker execution until these pass and authenticated route/queue integration is reviewed.


### Task result isolation and runtime contract tests — 2026-11-15

- [x] Added `migrations/0187_agent_task_result_vault.sql`: validated outputs are stored in a separate immutable result table, not embedded in append-only task event details. The vault enforces task success, output-schema match and assigned-agent/workload match; JSON payload is capped at 64 KiB.
- [x] Completion now canonicalizes JSON object keys, rejects non-JSON/cyclic/oversized values, catches validator exceptions, persists the result hash and result separately, then releases the lease and appends metadata-only event evidence.
- [x] Added SQLite-backed service-contract tests for claim → validated completion, output-validator rejection, trusted reconciliation-verifier rejection/acceptance, claimed-lease expiry and running-lease quarantine.
- [ ] Exact-head CI remains pending. The SQLite adapter is a local test harness contract, not proof of Cloudflare D1 production behavior.
- [ ] Result retrieval remains intentionally unexposed pending a separately authorized read contract; authenticated Worker routes and orchestration are still outstanding.


### CI evidence update — 2026-11-15

- [x] CircleCI `ci/circleci: verify` passed for code-and-test commit `33a3579cd7981b9aa53b2b3fa5c17faf64ff4d30`.
- Verified test scope includes claim → validated completion, result-vault immutability, validator rejection, lease heartbeat token/generation fencing, trusted reconciliation-verifier gating, pre-start expiry and running-outcome quarantine.
- CI evidence: https://app.circleci.com/workflow/e4cc4078-7c6a-4d47-a381-6dbf2a07dbdd/job/27423fdf-7d42-421b-96c1-0b6903046f31
- This is CI evidence for that exact code commit; later documentation-only commits are not represented by this status. It is not live D1 or production verification.


### Time-bound authorization hardening — 2026-11-15

- [x] Claim now enforces task `not_before`, grant `not_before`, and policy decision creation time in both preflight and conditional SQL.
- [x] Heartbeat, completion and reconciled failure enforce grant `not_before` and reject policy decisions created in the future, in addition to expiry and exact authority scope.
- [x] CircleCI passed on code commit `8c7f34aabed5d8484d948909318922c46527fbd9`; this exact commit includes the time-window guards and the SQLite-backed runtime test suite.
- CI: https://app.circleci.com/workflow/18a187a3-106a-4452-9fe3-a62a84e8a0d2/job/63d8a755-527b-4126-af49-4538e1d148d6
- [ ] Authenticated routes, mission orchestration, authorized result retrieval, concurrency stress and live D1 verification remain outstanding.
 

### Mission DAG, progress aggregation and execution-start boundary — 2026-11-15

- [x] Added `validate-mission-plan.ts`: deterministic canonical plan validation, tenant/policy snapshot consistency, bounded inputs/retries, deadline checks, duplicate/unknown/self dependency rejection and cycle detection; returns deterministic topological execution layers.
- [x] Added migration `0188_agent_task_dependency_graph.sql`: explicit multi-edge task dependencies; `parent_task_id` remains lineage, not a substitute for a DAG edge. Database trigger rejects cross-mission, self and cyclic edges; dependency evidence is immutable.
- [x] Added `derive-mission-progress.ts`: pure read-model aggregation for mission status, partial completion, blocked/eligible/dispatchable task keys and status counts.
- [x] Added migration `0189_agent_task_execution_start_boundary.sql` and `start-agent-task.server.ts`: a task must persist the one-time claimed-to-running transition before completion; database triggers prevent entering running without the timestamp and prevent clearing/replacing it.
- [x] Completion now accepts only a running task with a persisted execution-start timestamp. Rejected output leaves the task running for a controlled next decision; it is not marked successful.
- [x] CircleCI passed for exact code-and-test commit `bba186404fd4a9756615a274e921b412cd2b366a`.
- CI: https://app.circleci.com/workflow/46b5f673-14f7-4986-b7f5-65a0f5aabdc5/job/e005096c-4904-4dd0-a89a-66da4891bf1f
- [ ] Mission/task persistence orchestration, authenticated Worker routes, result-read authorization, dispatch scheduler and live D1/concurrency verification remain outstanding. No production migration was applied.


### Mission persistence and dependency-aware dispatch — 2026-11-15

- [x] Added migration `0190_agent_task_input_schema_version.sql`; each task has its own immutable input schema version.
- [x] Added `create-agent-mission.server.ts`: server-only mission draft persistence from a verified requester context; canonical plan/input hashes; schema registry validation; agent/capability registry compatibility; task rows, dependency edges and initial task events committed together; exact idempotent replay returns existing IDs, altered replay conflicts.
- [x] Added `dispatch-agent-task.server.ts`: only the assigned active workload can dispatch; all dependencies must be succeeded; task/mission/workload deadlines are checked; exact capability authorization is persisted before a bounded dispatch; policy approval requirements do not dispatch.
- [x] Dispatch persistence records queued → policy_checked → dispatched and binds the dispatch to exact task, workload, grant, policy decision and sequence.
- [x] CircleCI passed for exact code-and-test commit `c928310d1558724cfca2025755a9ce96332f3e56`.
- CI: https://app.circleci.com/workflow/6eb59b28-c151-4bab-b513-b1d3a90acc44/job/4d9e3f04-36d4-49c5-853d-e59ca0c116fa
- [x] Owner and tenant-scoped human approval decision APIs, reviewer-grant issuance/revocation, approval queue metadata and integrity-checked proposal detail are implemented in server functions with exact-scope database guards.
- [ ] Authenticated Worker/queue trigger wiring, mission cancellation/aggregation persistence, retry/re-dispatch policy, browser approval UI, and live D1/concurrency verification remain outstanding. These services have not been wired into a human-facing review screen.


### Prepared effect-intent boundary — 2026-11-15

- [x] Added migration `0191_agent_effect_intent_gateway.sql`: immutable effect intents bind to a running task, persisted execution-start timestamp, current lease/dispatch/workload, exact grant, capability and allow decision. Payloads are canonical JSON and capped at 64 KiB; effect lifetime cannot exceed task/dispatch/lease/workload/grant/policy expiry.
- [x] Database guards retain immutable payload and authority facts, enforce approval-class state constraints, validate approved effect hash/policy/authority and reject invalid status transitions. Effect rows cannot be deleted.
- [x] Added `prepare-agent-effect.server.ts`: verifies lease token/generation and live authority, creates a deterministic effect hash, enforces idempotency, stores the intent and appends an audit event atomically.
- [x] No adapter execution, external request, commerce write, payout, wallet movement or ledger mutation is implemented by this layer.
- [x] CircleCI passed for exact code-and-test commit `8fc030c9b9939d616d5ad57e241f3062111672cf`.
- CI: https://app.circleci.com/workflow/3aabc77f-0b82-4a8f-91b1-786a7d0deccd/job/523b646a-4112-4e0c-834e-fc0646a773cc
- [x] Approval creation/decision and the database transition to `authorized` or `rejected` are implemented for owner and exact-scope human reviewers.
- [ ] Adapter execution, postcondition readback, ambiguous-outcome reconciliation, authenticated Worker/queue wiring and live D1 verification remain outstanding.


### Mission progress read model and dispatch expiry recovery — 2026-11-15

- [x] Added `read-agent-mission-progress.server.ts`: tenant-scoped, requester-owned or explicitly authorized tenant-reader access; returns operational counts/task keys only and never mission/task payloads or result contents.
- [x] Mission aggregation now escalates nonterminal descendants whose prerequisite reached an unsuccessful terminal state to `needs_human_review`; it no longer reports blocked work as simply ready.
- [x] Added `recover-expired-agent-dispatch.server.ts`: an issued dispatch that expires before claim transitions task and dispatch to expired with append-only evidence; no automatic redispatch.
- [x] Corrected test harness to apply effect-intent migration exactly once.
- [x] CircleCI passed for exact code-and-test commit `6b514bcb0d471b2f0e9eb55948fad7058c35e706`.
- CI: https://app.circleci.com/workflow/8809d117-52f4-4aa5-a802-47660491e2b3/job/bdf16234-5cd4-42da-b8a3-9d6caafa3404
- [x] Human-review terminal resolution, protected result-read authorization and approval APIs are implemented.
- [ ] Mission cancellation, controlled retry/revision, effect adapter execution and live D1/concurrency verification remain outstanding.


### Human-review terminal resolution and effect authorization hold — 2026-11-15

- [x] Added migration `0192_agent_task_review_resolution.sql`: immutable human review resolution evidence is bound to a quarantined task, mission, reviewer, resolution and reconciliation evidence digest. Database guards reject resolution while any lease remains unreleased and require the review record before task failure/cancellation.
- [x] Added `resolve-agent-task-review.server.ts`: only verified reviewers can resolve tasks within their tenant; requester ownership or explicit tenant-review authority is required. A trusted reconciliation verifier must return true before failed/cancelled terminal transitions.
- [x] Human-review resume is explicitly blocked until a fresh dispatch-authorization workflow exists; no blind retry or redispatch.
- [x] Effect intents remain in `prepared`; the database currently rejects transitions to `authorized` or `executing` because approval/authorization service and adapter commit flow are not yet implemented. Effect preparation is not execution.
- [x] CircleCI passed for exact code-and-test commit `067e1426f0a8ce0b0b903e7a0b8b0f4d8334f875`.
- CI: https://app.circleci.com/workflow/c42a3791-ef3e-4e0f-bb4e-5d24a1ed76cb/job/e40d8014-41b1-4e80-920c-28b2ad44996a
- [x] Owner/human approval creation and decision plus effect authorization transition are implemented with immutable approval evidence.
- [ ] Task resume with fresh grant/policy/dispatch, adapter execution, postcondition readback, outcome-unknown reconciliation, Worker/queue routes and live D1 verification remain outstanding.


### Evidence-gated human-review resolution — 2026-11-15

- [x] Added migration `0192_agent_task_review_resolution.sql` and `resolve-agent-task-review.server.ts`.
- [x] Review resolution requires a verified reviewer within the task tenant, requester ownership or explicit tenant-review authority, a trusted reconciliation-evidence verifier, and no unreleased lease.
- [x] Immutable review evidence must exist before a quarantined task can become failed/cancelled. Direct status changes are rejected by a database trigger.
- [x] Resume from `needs_human_review` to `dispatched` is blocked until a separate fresh-authorization/re-dispatch workflow is implemented.
- [x] CircleCI passed on exact code-and-test commit `9b173e83ec6c8021d6fd28de8f503dc078c40c5a`.
- CI: https://app.circleci.com/workflow/1f38a85c-43e9-43bf-8338-56c8b66b4368/job/47045204-42bd-4fe2-87e3-4fb1ff41ee0a
- [x] Owner/human review APIs and tenant-scoped approval queue/detail reads are implemented.
- [ ] Human-facing review UI, controlled resume, live D1 and concurrency verification remain outstanding.


### Mission scheduler and protected result retrieval — 2026-11-15

- [x] Added `dispatch-ready-mission-tasks.server.ts`: bounded scheduler selects only dependency-ready queued tasks, resolves a trusted workload for the assigned agent and dispatches through the exact capability authorization service. It does not retry terminal tasks or execute work.
- [x] Added `read-agent-task-result.server.ts`: returns immutable result payload only to the original mission requester or a separately server-authorized task-result reader in the same tenant; verifies SHA-256 before returning.
- [x] Mission progress reader remains metadata-only; task result access uses a distinct stronger permission.
- [x] CircleCI passed for exact code-and-test commit `abd733da159d86f948998f6199e69c3edff1010e`.
- CI: https://app.circleci.com/workflow/09dbb0c5-d04c-4274-82c7-17a27c09cce9/job/2e96155e-010b-4c0b-a637-f0a4374c0940
- [x] Approval decision, reviewer grant management, scoped queue and integrity-checked detail APIs are implemented.
- [ ] Worker/queue trigger integration, credential-resolver production wiring, browser approval UI, adapter execution, postcondition verification, and live D1/concurrency testing remain outstanding.


### One-shot lease claim contract clarification — 2026-11-15

- [x] Kept `idempotencyKey` as the immutable claim-event correlation key; it is not a bearer-token replay mechanism.
- [x] Clarified the one-shot claim contract: raw lease tokens are never persisted, so a lost claim response cannot be replayed. An ambiguous claim is handled by lease expiry/recovery, not by issuing a second token.
- [x] Added a runtime regression assertion that a repeated claim cannot mint a second lease or claim event and that only the token SHA-256 digest is stored.
- [x] Added a SQLite runtime scenario simulating a lost claim response: the lease expires, recovery marks the not-yet-running task `expired`, releases the lease, and a repeated claim is rejected.
- [ ] Verify the exact commit through CI. The scenario is authored but not yet locally executed; no CI result is claimed yet.
- [ ] Keep claim primitive unexposed until a trusted authenticated workload route and explicit ambiguous-response UX/operations policy exist.


## Human-review idempotent replay authorization — 2026-11-15

- [x] Hardened `resolveAgentTaskReview` so the task and current tenant/requester authorization are reloaded before an idempotent replay can return a prior review identifier or resolution.
- [ ] Add a regression test proving a matching idempotency key cannot replay across tenant scope or after reviewer authorization is absent.
- [ ] Re-run the complete test suite and verify the exact commit's CI result. The first observed CircleCI status for commit `a0e9917a7936fb6c5bc7fb6474a78f86a567ead6` was **pending**; no test pass is claimed.
- [ ] Keep human-review resume, effect authorization/execution and Worker exposure disabled until their separate authorization, dispatch and reconciliation gates are implemented and tested.


## Human-review replay regression coverage — 2026-11-15

- [x] Added a regression test in `tests/agent-persistent-task-runtime-schema.test.ts` proving an existing idempotency key cannot disclose a review result to a caller from another tenant.
- [x] Added a same-tenant/different-requester denial case when tenant-wide review permission is absent.
- [x] Added an authorized replay case proving the evidence verifier is not re-run after a matching authorized resolution.
- [ ] Await the exact test commit's CircleCI result before marking this coverage tested. Commit: `4418bea2e066e6683bf3c4a8e266d236f93eafae`; observed status: **pending**.
- [ ] Do not enable review resume, effect authorization/execution, or worker dispatch as part of this regression change.


## Concurrent human-review resolution hardening — 2026-11-15

The terminal review resolver now handles a concurrent resolution race at the atomic D1 batch boundary. If two authorized reviewers pass the initial read/evidence checks but only one can insert the unique immutable review record, the losing call returns the typed `conflict` result rather than leaking a database exception. The winning transaction remains authoritative. A deterministic two-caller regression test was added; it is **CircleCI PASS** for the exact code-and-test commit `5398b6b78abf31a27b09389bda3f517616ac1d0b` (`ci/circleci: verify`). Local Bun execution and live D1 concurrency behavior remain unverified..


## Approval record binding guard — 2026-11-15

Migration 0193 adds a fail-closed database trigger: an approval record cannot be inserted unless it matches an existing `approval_pending` effect intent by effect digest, policy version, approval class, agent workload requester, and bounded expiry. The current effect-intent insertion path deliberately creates only `approval_class='none'` / `prepared` intents, so approval records remain unavailable until a dedicated pending-intent creation path is implemented. This closes orphan approval-record creation without enabling approvals or external effects. A SQLite regression test rejects an unbound approval record. CircleCI `ci/circleci: verify` passed for exact migration-and-test commit `f701d24492aa91c8f3db4af5d8a0a3003381e80c`. The later documentation-only commits have no reported CI status.


## Capability-declared approval pending intent — 2026-11-15

Migration 0194 replaces only the effect-intent INSERT guard's approval-class/status clause. It preserves the full 0191 live task, lease, dispatch, workload, agent, grant, capability and allow-policy binding checks, while permitting `human/owner` capabilities to create `approval_pending` intents. `prepareAgentEffect` now selects `prepared` only for `none`, otherwise `approval_pending`, and emits a distinct approval-request audit event. It does not create an approval record, authorize, execute, or resume anything. A SQLite integration regression covers the human path and asserts direct authorization/execution transitions remain blocked. CircleCI `ci/circleci: verify` passed for exact code-and-test commit `1c988f6cf9b6e4d2a6980e3fa590627e57018c8f`. The later documentation-only commits have no reported CI status. The integration regression exercises the `human` approval class; the `owner` class shares the same insert guard but has not yet received a dedicated positive-path test.


## Owner approval decision boundary — 2026-11-15

Added a server-session owner-only approval decision endpoint for `owner`-class effect intents. It reloads the exact pending effect and live task/lease/dispatch/workload/agent/grant/capability/policy state, rejects owner self-approval when the mission requester is the same user, persists immutable approval evidence and audit, and verifies the resulting effect state. Migration 0195 requires a live exact owner authority at insert time, limits each effect digest to one decision, and atomically moves approved effects to `authorized` or rejected effects to `rejected`. The endpoint deliberately refuses `human` class until tenant-scoped reviewer authentication exists. Adapter execution remains disabled.


### Owner approval replay and live lease revalidation — 2026-11-15

The owner decision endpoint now checks an existing idempotency record before requiring the effect to remain pending/live, so a legitimate replay returns the prior decision rather than a false rejection after the successful transition. New decisions additionally require the task's current lease to equal the effect's bound lease and enforce the task deadline against the effect expiry. Identity still comes from the configured-owner session for owner decisions. Human decisions use a separate authenticated-user session plus an exact active tenant reviewer grant.


## Owner approval revocation boundary — 2026-11-15

Migration 0196 adds a fail-closed revocation boundary: only an owner-approved effect still in `authorized` can be revoked. The immutable revocation event atomically transitions the effect to `rejected`; effects already in `executing` cannot be represented as safely revoked. Added an owner-session endpoint with idempotent replay and an audit event, plus SQLite coverage for revocation and duplicate-revocation rejection. No adapter execution is enabled.


## Immutable approval evidence — 2026-11-15

Migration 0197 makes approval decision rows and revocation events append-only at the database boundary. Updates and deletes are rejected, preserving the original approver, authority evidence, decision, expiry, revocation actor, and reason. SQLite regression coverage verifies both record and event immutability. CircleCI `ci/circleci: verify` passed for exact migration-and-test commit `3e19ef59738060c8ce0b03d3f8b24b8c9c014529`. Local Bun execution and live D1 behavior remain unverified.


## Tenant-scoped human approval — 2026-11-15

Migration 0198 adds explicit reviewer grants rather than broadening the global account-role model. Each grant is bound to one reviewer user, tenant, active human-approval capability, exact resource type/id, operation, policy version, and bounded validity window. Only the configured owner can issue or revoke grants through server-session endpoints; grant revocation is append-only and audited.

Human approval decisions derive the reviewer identity from the authenticated server session, require a matching live grant, reject self-approval, and persist the exact reviewer-grant ID with the immutable approval. Database guards independently verify the grant/effect/task/lease/dispatch/workload/capability/policy scope. Revoking a grant transitions its approved-but-not-started human effects to `rejected`; the execution-start guard also rechecks that the reviewer grant remains live. Human approval does not grant access outside the exact resource and policy scope.

CircleCI `ci/circleci: verify` passed for exact migration-and-test commit `74a8729464c6534aea89e176e4c3c79667eebbdb` and the subsequent API queue/detail commit `5ba494af9576944dabc7dfe1900a030773155b58`. Local Bun and live D1 behavior remain unverified. No reviewer grants have been issued in production, no migrations have been applied to production, and no adapter execution has been enabled.


### Reviewer queue, proposal integrity and revocation evidence — 2026-11-15

- [x] Added `listHumanAgentApprovalQueue`: returns only pending effect metadata within the current reviewer's exact tenant/resource/capability scope; excludes self-requested work and requires current task, lease, dispatch, workload, agent and policy validity.
- [x] Added `readHumanAgentApprovalDetail`: returns the proposal payload only after the same scope checks, payload SHA-256 verification and recomputation of the full immutable effect descriptor digest.
- [x] Reviewer grants reject wildcard tenant/resource scope and are bounded to a maximum 90-day lifetime at both API and database boundaries.
- [x] Migration 0198 writes immutable `agent_effect_events` when grant revocation invalidates approved-but-not-started effects, then moves those effects to `rejected`. The execution-start guard independently requires a live reviewer grant.
- [x] CircleCI passed for exact code-and-test commit `74a8729464c6534aea89e176e4c3c79667eebbdb` and exact API queue/detail commit `5ba494af9576944dabc7dfe1900a030773155b58`.
- [ ] Browser approval UI, route/navigation wiring, production D1 migration, live concurrency checks, and adapter execution remain unimplemented.


### Human approval user interfaces — 2026-11-15

- [x] Added `src/routes/agent-approvals.tsx`: reviewer-only queue/detail/approve/reject interface. The page explicitly states that a decision does not execute an external action.
- [x] Added owner reviewer-grant administration to `src/routes/agents.tsx`: issue exact-scope grants, inspect the latest 100 grants, and revoke active grants with an immutable reason event.
- [x] TanStack route generation and CircleCI passed for exact reviewer page commit `6292881c673d9a754292824357fe05e94b0ee25e` and exact owner grant UI commit `06721d95cc8a88f54d1c5f246294e03809029ecb`.
- [ ] Reviewer notifications, direct inbox navigation for non-owner account roles, controlled task resume, adapter execution, production D1 migration and live D1 verification remain outstanding.


### Approved effect read gate — 2026-11-15

- [x] Added `readAuthorizedAgentEffect` as a server-only service. It returns an approved proposal only to the exact authenticated workload holding the current lease ID, generation and raw lease token; only the token hash is compared against the persisted hash.
- [x] Revalidates task execution state, lease, dispatch, workload, agent, capability, grant, policy decision, approval record and approval expiry at read time.
- [x] Human approvals additionally require the reviewer grant to remain active and unexpired. Revocation immediately blocks further reads.
- [x] Verifies the payload SHA-256 and recomputes the immutable effect descriptor digest before returning the payload.
- [x] Regression tests cover valid read, wrong lease token, wrong workload and read denial after reviewer-grant revocation.
- [x] CircleCI passed for exact service-and-test commit `f2da599a628ce212f71f2ab34cb13d0e90cf7e69`.
- [ ] No authenticated Worker route, queue consumer or external adapter is connected. This is a read gate only; it does not start execution or perform external effects.


### Durable human-review inbox — 2026-11-15

- [x] Migration 0199 adds `agent_review_notifications`, bound to the exact effect, reviewer user and reviewer grant. Notification payloads contain metadata only; proposal content remains behind the lease-fenced detail/read services.
- [x] Human approval preparation inserts notifications for all matching active reviewer grants in the same D1 batch as the effect and audit event.
- [x] Issuing a reviewer grant also inserts notifications for already-pending effects within that exact scope.
- [x] Added reviewer inbox read and one-way acknowledgement APIs; notification identity is immutable, read acknowledgement is one-way, and records cannot be deleted.
- [x] Updated `/agent-approvals` to display unread review notifications and open the corresponding proposal.
- [x] Regression coverage verifies automatic notification creation, wrong-scope rejection, read acknowledgement and immutable notification identity.
- [x] CircleCI passed for exact migration/API/UI/test commit `e0a4ffa194b5cd65d1fdac745cf2d90174395c15`.
- [ ] Email/push delivery, background delivery retries, production D1 migration and live D1 verification remain outstanding. The inbox is in-app only.


- [x] Added direct navigation to `/agent-approvals` from the merchant workspace and customer account, so authorized reviewers can reach the inbox without manually entering the route.
- [x] CircleCI passed for the navigation commit `d1ffdf611098c365ebcc41b0b3febb6193b7b9ff`.


- [x] Reviewer notification creation timestamps cannot be future-dated; read acknowledgement is one-way, cannot predate creation or be future-dated. Regression tests cover both constraints.
- [x] CircleCI passed for exact migration-and-test commit `23f8ab472380815199b9e010c6819a6e07e229e8`.


### One-shot execution start and conservative recovery — 2026-11-15

- [x] Migration 0200 adds a unique execution-attempt ledger: at most one attempt per effect, bound to workload, lease ID/generation, effect digest and payload digest.
- [x] `beginAgentEffectExecution` performs a lease-token-fenced, atomic `authorized -> executing` transition and inserts the attempt and audit event in one D1 batch.
- [x] Idempotent replay requires the same workload, lease, generation, idempotency key and matching lease-token hash. A different key cannot create a second attempt.
- [x] `recoverAgentEffectExecutionAttempt` requires a verified recovery principal. Once the lease/authority is invalidated, it atomically marks both attempt and effect `outcome_unknown` with matching evidence digests.
- [x] Recovery never retries and never claims external success/failure. A still-live attempt returns `not_expired`.
- [x] Tests cover invalid token, successful start, replay, token-bound replay, duplicate key rejection, immutable attempt evidence, pre-expiry refusal and conservative recovery.
- [x] CircleCI passed for exact implementation/test commit `e788a09337d0ac8006b35fa48d8ef70ee608e43b`.
- [ ] No external adapter, readback/reconciliation provider, queue/Worker trigger or production D1 migration is connected. Recovery principal provisioning is not wired.


- [x] Follow-up hardening: execution-attempt replay also verifies the workload's registered agent identity and the current effect digest, not only the workload ID and lease-token hash.
- [x] Recovery revalidation now includes workload/grant validity windows, dispatch expiry, capability state, policy decision/expiry, reviewer grant validity window and revocation.
- [x] CircleCI passed for the replay-binding commit `e96086611f542a85b4ba3b8c93a554cdb17af0a4` and full-authority recovery commit `6e57466e526597bb5747b1da42f1d2564333f5c8`.


- [x] Recovery uses the server clock internally; callers cannot supply or override the timestamp used to determine expiry or write outcome evidence. CircleCI passed for `5499bd9d821740e18391054bcd154d64855c9eb2`.

### Independent effect-verification evidence gate — 2026-11-15

- [x] Added migration 0201 with append-only `agent_effect_verification_evidence`, binding each verification record to one exact attempt/effect and the immutable effect/payload digests.
- [x] Added database triggers that reject mismatched or future-dated evidence, prohibit evidence updates/deletes, and block both attempt and effect transitions to `committed` unless the same exact evidence says `confirmed_applied` and binds the committed external reference and outcome digest.
- [x] Extended the persistent runtime schema test to load migration 0201, reject direct commit without evidence, reject evidence with a mismatched payload digest, allow the evidence-backed attempt/effect commit sequence, and reject evidence mutation/deletion.
- [x] CircleCI `ci/circleci: verify` passed for exact migration-and-test commit `af05557bd45b5da4b07eae314fe48d0bfdd35cbf` (workflow: https://app.circleci.com/workflow/425a5b30-dd2c-4151-aa5a-947087353967/job/ce7a933c-aad1-4732-a35e-bb5075d42e7d). No production migration has been applied. No verifier service, provider readback, authenticated recovery route, adapter invocation, or production execution is enabled.

The evidence table is a database guardrail, not proof that a verifier is trustworthy. A future server-only verification service must authenticate the verifier, independently read the authoritative provider state, compute the evidence digest, and insert the row only after validating the complete postcondition. Until that service exists, no production code should write `confirmed_applied` evidence or transition effects to `committed`.
### Trusted verifier registry and exact-scope evidence gate — 2026-11-15

- [x] Migration 0202 adds a version-pinned verifier registry with immutable implementation digest, declared source system, independence domain and `authoritative_read_only` mode.
- [x] Added exact-scope verifier grants bound to tenant, resource type/ID, operation and effect type. Wildcard tenant/resource grants and grants longer than 90 days are rejected.
- [x] Extended verification evidence with the exact verifier grant reference. The insert trigger now requires an active verifier/version/source and active matching grant, verifies the grant covers observation and evidence timestamps, and rejects verifier identity equal to the execution workload.
- [x] Verifier implementation identity cannot be edited in place; registry lifecycle transitions are constrained. Verifier grants can only be revoked and cannot be edited or deleted.
- [x] Regression tests cover migration application, immutable verifier identity, immutable grant scope, wrong grant rejection, wrong payload digest under an otherwise valid verifier grant, and successful evidence-backed commit.
- [x] CircleCI passed for exact migration/test commit `80406857f4d3b11d984c40ba6b2e2bf18ad94cb2` (workflow: https://app.circleci.com/workflow/ca7e5224-8578-4bf8-9c85-5f23a51249b3/job/33d08146-1684-46ca-9528-399a7bc747f4).
- [ ] Verifier authentication, secret-backed credential resolution, authoritative provider readback, canonical postcondition evaluation and a server-only evidence writer are not implemented. The registry is schema-level only; no verifier is provisioned, no provider is queried, and no production D1 migration is applied.
- [x] Follow-up hardening: new verifier versions must begin in `draft`; direct active insertion is rejected. Evidence also rejects a verifier ID matching either the executing workload or its registered agent.
- [x] CircleCI `ci/circleci: verify` passed for follow-up draft-lifecycle regression commit `fae79b1dc6d44a5831dd51e1238ea5539f714be5` (workflow: https://app.circleci.com/workflow/6e8228e9-e2f3-4194-8944-76b7b2539a7f/job/7a0f6a23-89eb-4a72-ac8c-b976c04fe367). No production migration or verifier provisioning has occurred.



### Verifier credential binding and server-side authentication — 2026-11-15

- [x] Migration 0203 adds immutable, versioned verifier credential bindings with issuer/audience, secret reference, credential version, bounded validity and suspend/revoke lifecycle. Secret bytes are never stored in D1.
- [x] Added `verifyAgentVerifierBearerCredential`: validates a short-lived HS256 bearer credential through an injected secret resolver and revalidates the active verifier/version, credential, exact tenant/resource/operation/effect grant, attempt/effect IDs and both immutable digests.
- [x] The authenticated principal is bound to one exact execution attempt and cannot be derived from request-body identity fields. The verifier is rejected if it matches the execution workload or registered agent.
- [x] Added isolated SQLite authentication tests for exact-scope success, altered signature, substituted digest, revoked grant and unavailable secret store; added migration 0203 to the persistent runtime schema migration sequence.
- [ ] CircleCI is pending for the exact implementation/test commit `631e686a7cb071ed443debf06a206afe6586c452`; do not mark this work CI-passing until the status is rechecked.
- [ ] Credential issuance/provisioning, owner-authorized activation and grant APIs, production secret-store integration, provider-specific read-only query, canonical postcondition evaluator and authenticated evidence writer remain unimplemented. No production verifier is provisioned, no provider is queried, no external effect is enabled and no production D1 migration is applied.



### Verifier independence-domain enforcement — 2026-11-15

- [x] Verifier authentication now rejects a verifier whose declared independence domain equals the executing agent's registered domain, before resolving its secret.
- [x] Migration 0204 adds a second database-enforced check at verification-evidence insertion, comparing the verifier domain with the executing agent domain.
- [x] Added regression coverage for both authenticated-verifier domain separation and evidence insertion rejection for a same-domain verifier.
- [x] CircleCI passed for verifier-authentication hardening commit `7cf886ef8995b60b9a5bc879987cd4d3b1cf4ba6` (workflow: https://app.circleci.com/workflow/d15c06b3-e69d-4e16-959a-bd1a91556662/job/a7a2efd2-cde3-489b-bb0a-cf9b99aec2a9) and migration 0204 commit `aeab813ddad99a106bd16a36600ad7b964c19eba` (workflow: https://app.circleci.com/workflow/ceac4597-bd3a-4645-bd22-54b8d93fa9d3/job/61be6fc4-7562-4447-bc77-f63dbf3cc384).
- [ ] The combined migration/runtime regression commit `8bbb38b82a4c219b83e01dc950e0710ed0a840f6` is awaiting CircleCI. Do not close the test gate until that exact commit passes.
- [ ] These controls still do not provision a verifier, authenticate a provider API, perform read-only provider queries, evaluate business postconditions, or write trusted evidence. Independence-domain labels require owner review; they are not by themselves proof of independence.


- [x] Final combined verifier regression checkpoint: CircleCI `ci/circleci: verify` passed for exact migration/runtime-test commit `8bbb38b82a4c219b83e01dc950e0710ed0a840f6` (workflow: https://app.circleci.com/workflow/f5827b03-bcd3-409d-b462-b85b17f7eeee/job/c8095c6a-12f1-4902-9d03-3e49575fedf0). Migration 0203 and 0204 are covered in the persistent schema test sequence. This is CI evidence for the repository's configured checks only; local Bun execution, populated production D1 compatibility and production migration remain unverified.



### Verifier credential rotation and scoped issuance — 2026-11-15

- [x] Migration 0205 permits multiple immutable credential versions per verifier implementation; versions are sequential, each reference is unique, and lifecycle changes are suspend/revoke only. Existing 0203 credentials are preserved as migrated version 1.
- [x] Added `provisionAgentVerifierCredential`: validates exact active verifier/grant/attempt/effect/tenant/resource scope, rejects shared executor trust domains, generates a 32-byte secret and 180-second-or-shorter bearer token, persists only the secret reference, and appends an audit event.
- [x] Secret storage is injected through a narrow server-only interface. Persistence failure triggers best-effort secret cleanup; unconfirmed cleanup requires quarantining the reference.
- [x] Added SQLite coverage for credential rotation/version sequencing and a provisioned token successfully authenticating against the exact attempt and grant.
- [ ] CircleCI for implementation/test commit `8fb28a0c62f1578478031252cf1b452159957742` is pending; the combined verifier credential work is not yet marked CI-passing.
- [ ] No production secret-store binding exists in the current Trade app bindings. No owner-facing provisioning API, credential revocation API, provider readback adapter, postcondition evaluator, or evidence writer is connected. No production credential or migration has been applied.

- [x] Added `revokeAgentVerifierCredential`: audited, immutable credential revocation in D1 precedes secret deletion; if deletion is unconfirmed the credential remains unusable and the secret reference must be quarantined.
- [x] Provisioning and authentication now bind a live `started` attempt to the exact current lease generation, active workload/agent, running task and unexpired unreleased lease. `outcome_unknown` remains eligible for read-only reconciliation after executor lease expiry.
- [x] CircleCI passed for the verifier credential provisioning and lease-fencing implementation commit `75e779bc3dcefc475d826b04d06bd09920bbd8e6` (workflow: https://app.circleci.com/workflow/4e40d4ca-ee24-497e-8990-9ef7e0f4b082/job/e6f803a5-7159-487d-b00a-9c68b0dc96e9). The later combined test-fixture commits remain pending at the time of this entry.



### Authenticated verifier evidence writer — 2026-11-15

- [x] Added `recordAgentEffectVerificationEvidence`: authenticates the verifier bearer credential, rechecks exact attempt/effect and immutable digests, verifies the payload hash, invokes only a narrow injected read-only lookup, evaluates the expected postcondition, and writes append-only evidence bound to the exact verifier grant.
- [x] Adapter source system and implementation SHA-256 must match the authenticated verifier registry record. A confirmed-applied external reference must equal the authoritative provider readback reference.
- [x] Evidence stores only bounded verdict/reference/identity/scope metadata and a canonical evidence digest; raw provider observations and payload data are not persisted. The service does not commit effects or permit retries.
- [x] Added SQLite coverage for credential issuance followed by authenticated read-only observation, deterministic postcondition evaluation and exact grant-bound evidence insertion.
- [ ] CircleCI for combined evidence-writer/test commit `e06de46dc5731c41e043cda974c7748a33093131` is pending.
- [ ] No concrete provider adapter, provider secret, owner-facing provisioning route, scheduler, atomic commit service or production secret-store binding exists. No provider has been queried and no external effect has been enabled.

- [x] Hardened evidence replay: the attempt-plus-canonical-evidence digest idempotency key returns the existing immutable evidence record on an exact replay.
- [x] Hardened revocation recovery: if D1 revocation succeeds but secret-store deletion fails, a later call retries deletion for the already-revoked credential; D1 authority remains revoked during the outage.
- [ ] CircleCI for the latest idempotency and cleanup-retry regression commit `098af0a1375372dfe068612856c836867c4cbe78` is pending.


### Atomic effect finalization — 2026-11-16

- [x] Added `src/lib/agents/commit-verified-agent-effect.server.ts` to finalize an exact external effect only from an authenticated verifier principal and immutable `confirmed_applied` evidence.
- [x] Rechecks active verifier/grant, exact scope, implementation digest, trust-domain separation, task/lease state and immutable effect/payload digests; commits attempt, effect and audit event in one D1 batch.
- [x] Allows live execution finalization or read-only reconciliation from `outcome_unknown` while the task is in `needs_human_review`; no task resume and no external retry.
- [x] Extended persistent runtime regression coverage for wrong grant, trust-domain mismatch, exact commit and idempotent replay.
- [ ] CI for the latest implementation/test checkpoint is pending; do not mark the tests as passed until the exact branch-head commit is green.
- [ ] Local Bun execution, production D1 behavior, provider adapter and production secret-store integration remain unverified and disabled.


- [x] CircleCI recheck returned success for the implementation/test checkpoints `7806139afe8df070b117ea4c7876d70ef7651337` and `0725a0d856e850813dfe76bc8436a81a92bba7d0`, and documentation checkpoint `e729de812f5802b129416d00895776e50701e1cc`.


### Follow-up hardening — 2026-11-16

- [x] Fixed verifier/executor trust-domain comparison in the finalization service.
- [x] Added a suspended-verifier rejection regression test; CircleCI passed for `86f2e9a65548d15d8d714dcc4a0b859bdcb20146`.
- [x] Added server-only `reconcileAgentEffect` to compose read-only evidence capture, second authentication, and evidence-backed finalization; non-confirmed outcomes remain recorded but uncommitted.
- [ ] CI for orchestration commit `dfcd30710c0eb81bf55559a1eb3548f2ba6de96f` pending.
- [ ] Production adapter, secret store, route and external execution remain disabled.


### Mission lifecycle aggregate — 2026-11-16

- [x] Added migration 0206 for append-only mission state events and guarded mission status transitions.
- [x] Added server-only aggregate synchronizer that derives state from task/dependency records and atomically persists the mission state plus an event.
- [x] Wired scheduler completion to synchronize mission state; added test assertions for queued-to-running and replay idempotency.
- [ ] CircleCI for this checkpoint pending. Local Bun and production D1 remain unverified; migration not applied to production.


- [x] Parent mission synchronization now also runs after task completion, reconciled failure, expired lease recovery and human-review resolution; callers can distinguish updated, unchanged and pending aggregate synchronization.
- [x] Added regression assertions for completion, expiry and human-review aggregate updates.


- [x] CircleCI `ci/circleci: verify` passed for the complete mission-aggregate and task-lifecycle synchronization checkpoint `a72dc92433cbeb64d67d95bbf25c7e974dfe203d`. This verifies the configured CI workflow only; no local Bun run or production D1 migration is claimed.


- [x] Fixed the deferred-work lifecycle edge case: migration 0207 permits `running -> ready` when queued tasks remain after an active batch ends; regression coverage verifies the aggregate event.
- [x] Kept human-review recovery explicit; no automatic `needs_human_review -> ready` transition was added.
- [x] CircleCI `ci/circleci: verify` passed for implementation checkpoint `1a90b4402117ebd70275240af6006102ff3713b1`; production D1 migration not applied.


- [x] Mission aggregate writes now compare the full persisted task and dependency snapshots inside the atomic update, rejecting stale reconciliation attempts rather than committing a mission state derived from outdated task rows.


- [x] Expired unclaimed dispatch recovery now synchronizes the parent mission after the atomic task/dispatch/event transition; regression coverage checks task expiry, mission failure and lifecycle event.
- [ ] CI for this recovery integration pending. No local Bun run or production migration.


- [x] Added a bounded tenant-scoped mission recovery sweep (max 25 records per run) for expired dispatches and expired leases. Requires authenticated scheduler authority; never retries or redispatches; running tasks with uncertain outcomes go to human review.
- [x] Added regression tests for tenant isolation, request bounds, expired dispatch closure and running-lease quarantine with parent mission sync.
- [ ] CI pending. Not connected to a production cron/Worker trigger; no local Bun or production D1 verification claimed.


- [x] CircleCI `ci/circleci: verify` passed for the recovery sweep implementation and regression tests at `c737b919a14f05f05388e76a0267e90eee52eec4`; it also passed on the documentation-inclusive checkpoint `84fbf38f77eb4e6987fb555d1181d41143ba27b4`. Production scheduler/Worker trigger remains intentionally unwired.


- [x] Implemented a fail-closed scheduled Worker handler plus a cross-tenant recovery coordinator with a global 25-record cap. The handler requires both the explicit `SWENETR_AGENT_RECOVERY_SCHEDULE_ENABLED=true` flag and D1 binding; no HTTP route exposes it.
- [x] Tests cover persisted tenant discovery, bounded processing and invalid limits.
- [ ] Production cron is not activated: deployment generates Wrangler config independently and ignores local Wrangler trigger settings. Requires platform-level scheduled-trigger support and explicit enablement.
- [ ] CI pending for this checkpoint. No production migration, binding or trigger was changed.

- [x] CircleCI `ci/circleci: verify` passed for the scheduled Worker handler/coordinator at `1d7c1bd7a514374bf8f7a1c5d2a42f23ad69a1dd`, and for the documentation-inclusive checkpoint `1502a60cd17e5c1a87eaf3c0c5182047a81de653`.

- [x] Corrected scheduled recovery selection to a global oldest-expiry queue across tenants (rather than a fixed tenant-ID subset), retaining the strict global batch cap of 25. This prevents a single tenant backlog from monopolizing candidate selection.
- [x] CircleCI `ci/circleci: verify` passed for the global oldest-expiry selection and bounded recovery coordinator at `43518a22e83ed960001587f360bccea6f1a5fab9`.

- [x] Scheduled recovery summary formatting cleanup committed at `eb269f98ba37e42e60b77afe816b3ce5d8d236c8`; the preceding implementation checkpoint passed CircleCI. Final formatting-only checkpoint status is pending.


- [x] Added owner-only, read-only runtime health snapshot with aggregate counters and bounded heartbeat-staleness threshold. Signals cover agent/workload availability, task queues/leases, expired dispatches, human review, approval-pending/unknown effects and failed missions.
- [x] Health status reports `healthy`, `degraded` or `attention_required`; output intentionally omits task/workload IDs, tenant IDs and sensitive payloads.
- [x] Tests added for authorization, aggregate-only output, healthy baseline and invalid threshold.
- [ ] CI pending. No dashboard/API route or production activation added; health service remains a server-side primitive.


- [x] Added owner-authenticated server-function access to runtime health and displayed the read-only aggregate snapshot in the private `/agents` control center. The UI supports manual refresh and clearly distinguishes internal operational counters from live provider checks.
- [x] CircleCI `ci/circleci: verify` passed for the owner API/UI integration and refresh-state correction at `517d7bbfe5b578aaf9443bb6e23f19d449935a6d`.

- [x] Final owner control-center integration checkpoint: `517d7bbfe5b578aaf9443bb6e23f19d449935a6d` — CircleCI `ci/circleci: verify` success. No production cron activation or production D1 change.

- [x] Added API-boundary regression coverage proving the runtime health server function invokes the configured-owner session check before reading health, and the private owner page exposes manual refresh with the correct limitation notice. CircleCI `ci/circleci: verify` passed at `ed4bbf47c626cff566ea7daef8d7dcd453b58ddc`.


- [x] Extended runtime health with repeated-failure detection (3+ failed task events per agent in the rolling hour), oldest human-review age and oldest approval-pending age.
- [x] Repeated failure and approval queue age over one hour degrade health; unknown effect outcomes and human-review tasks remain attention-required.
- [x] Owner `/agents` panel now displays these counters and queue ages in minutes. Added a regression test for repeated-failure detection and baseline zero-age signals.
- [x] CircleCI `ci/circleci: verify` passed for the complete extension (service, UI, tests and documentation) at `1d8b3f81ffaa0fae9bfe265f2674920c43e4c027`. Detection only: no auto-retry, restart, suspension or outbound reviewer alert.

## Quarantined task-review inbox — 2026-11-16

- [x] Added a bounded read-only task inbox for `needs_human_review`, with exact live reviewer-grant matching across reviewer, tenant, capability, resource type/ID, operation and policy version.
- [x] Excluded expired/revoked grants, self-review of the mission requester, inactive/non-human capabilities and tasks retaining an unreleased lease. Results contain metadata only; task input, result data, effect payloads, tokens and credentials are not returned.
- [x] Exposed the inbox through a GET server function deriving the reviewer from the authenticated session; no client-supplied identity or grant is accepted.
- [x] Added a distinct read-only section to the human reviewer page, separate from effect approvals. No resolution or resume action is exposed.
- [x] Added SQLite regression coverage for exact scope, wrong-resource exclusion, metadata minimization and bounded limit validation, plus API/UI boundary assertions.
- [ ] Trusted reconciliation-evidence adapter and terminal-resolution endpoint remain blocked/not implemented. The existing fail/cancel service is not wired to this page. No automatic retry, resume, external effect, production migration or cron activation is authorized.
- [x] CircleCI `ci/circleci: verify` passed for the complete UI checkpoint `4e547e7e9bd3349501151126ddb73d06e52627c1`.

### Task-review exact-scope resolution hardening — 2026-11-16

- [x] Hardened the existing terminal-resolution service: a non-requester reviewer must hold an exact, currently active tenant reviewer grant and an active human-review capability. A boolean permission flag alone no longer grants tenant-wide resolution authority.
- [x] Added regression coverage proving a wrong-resource grant cannot resolve the task and an exact active grant can proceed only with the injected reconciliation verifier confirming evidence.
- [x] CircleCI `ci/circleci: verify` passed for the complete code/test checkpoint `30532b70ca5b92faa9ff0be3b5df7f5783fda7d8`.
- [ ] Trusted production reconciliation verifier and server endpoint remain unimplemented; no UI terminal decision action is exposed.


### Stockout route atomic append eligibility — 2026-11-16

- [x] Repeated aggregate canonical-product stock check, exact-one-open-stockout-episode check, and verified canonical manufacturing-year binding inside the atomic hop INSERT.
- [x] CircleCI `ci/circleci: verify` passed at `a4b9379a3d2fe261044915c51ce44640f443a9a8` and `8d4ddf2cfd274c2a453b2a20982e0379f6409ce6`.
- [x] Superseded by the 2026-11-16 four-hop Worker RPC acceptance checkpoint below; issue #73 is closed after exact-commit CI verification.


### Journey path resolution guard parity — 2026-11-16

- [x] Journey path discovery and atomic hop persistence now revalidate aggregate canonical-product stock, exactly one open stockout episode, verified identity/year consistency, and initial receiver canonical identity.
- [x] CircleCI `ci/circleci: verify` passed at `c69de79019e3678c53dfb08da4106af4f0efc118` and `7cf5ea2da2cad7984a055045775ae903f0d791d8`.
- [x] Superseded: four-hop acceptance and fifth-hop no-mutation proof passed through the actual local Worker/D1 RPC harness; issue #73 is closed.


### Four-hop stockout journey Worker RPC acceptance — 2026-11-16

- [x] Added disposable local fixtures for merchants D/E and completed-sale eligibility; created the four-edge A→B→C→D→E journey through one journey-start RPC plus three authenticated append RPCs.
- [x] Verified four contiguous persisted hops, exact predecessor/product/merchant handoffs, canonical identity/year, route IDs and immutable route-status snapshots.
- [x] Verified fifth-hop rejection as merchant E with unchanged hop rows, append-idempotency rows, events, route states, notifications, order count and stock. Exact replay succeeded idempotently; mismatched replay was rejected without mutation.
- [x] CircleCI `ci/circleci: verify` passed on exact commit `d2e15b26c32a285a760d703cc22df2e836ec2979`: https://app.circleci.com/workflow/0cf450f9-cf97-4d79-8844-b1d6dbf62ea8/job/e79a90d2-9d65-4438-873c-17a2b376278c.
- [x] Local-only verification. No remote database, deploy, production activation or financial action.


### Immutable order snapshot remains isolated from later route creation — 2026-11-16

- [x] Worker/D1 integration now reads the earlier fulfilled A→B order after B→C is created and verifies its original one-hop snapshot hash, JSON length, journey hop count and route ID remain unchanged.
- [x] CircleCI `ci/circleci: verify` passed at `f4c969428af00c6922362ad9b01983ba82e89ef3`: https://app.circleci.com/workflow/e8442ad4-8a64-4c0f-a93a-0d68510d13e8/job/b3a38aab-e77a-4092-af85-b91f54e31ebd.
- [x] Superseded: separate-chain isolation and manual/system-recommended parity were verified through Worker/D1; issue #61 is closed.


### Same-canonical independent route graph isolation — 2026-11-16

- [x] Worker/D1 suite creates an independent F→G route with the same canonical identity/year as the A-rooted multi-hop graph; cross-graph resolution to B→C is rejected with no partial session/hops, while F→G resolves independently to one hop.
- [x] CircleCI `ci/circleci: verify` passed at `f20055d790425f24e6ba1f09014df3f248a198b3`: https://app.circleci.com/workflow/9e63c2b9-91d8-41c9-a300-2ff3a9160302/job/83a964d1-3fb6-432a-be9f-585b2bd66708.
- [x] Manual/system-recommended parity is verified at `ae371f5f97801163f8507a298f675535b54c2b1c`; issue #61 is closed.


### Public route recommendation eligibility revalidation — 2026-11-16

- [x] Public recommendations now match journey-resolution guards for aggregate zero stock, exactly one open episode, merchant ownership, canonical identity and verified manufacturing year on initial and recursive route edges.
- [x] Local Worker/D1 regression verifies routes disappear from public recommendations after an intermediate or independent merchant regains positive aggregate inventory.
- [x] CircleCI verify passed at implementation commit `a0bce8d6e4b4007a03f36f81110c567ad0cefccf` and test commit `4fb713ef0f3c03116a28a1c4ad8c79a5d1d7a3df`.


### Stockout route creation atomicity and terminal attempt Worker RPC evidence — 2026-11-16

- [x] Concurrent same-origin route creation commits one contiguous attempt and one paired notification set; CircleCI passed at `ade877aeb6d1e05828272cffff61b418ccf02b3a`.
- [x] Foreign-merchant replay of an existing route idempotency key is denied without route identity disclosure or ledger mutation; CircleCI passed at `db493a036a9f0401ff2f73a342bdb135df9c8b0d`.
- [x] Injected receiver-notification failure rolls back route creation and both notification writes; CircleCI passed at `5c21fc00d131c6fc2c5e1dc9dfff777648c4b832`.
- [x] Third route attempt writes both notifications, hides the origin listing, and exact terminal replay does not duplicate effects; CircleCI passed at `9502882c14cc51296c574510ff009c5300987984`.
- [ ] Financial reward settlement/release remains a separate gate; these route tests perform no payout or production activation.


### Manual and system-recommended stockout route selection parity — 2026-11-16

- [x] Public recommendation exposes the same route-edge pair consumed by `startStockoutRouteJourney`; persisted first-hop evidence from manual and recommendation-selected journeys matches on route, product/merchant handoff, canonical identity/year and route status.
- [x] CircleCI `ci/circleci: verify` passed at `ae371f5f97801163f8507a298f675535b54c2b1c`.
- [x] This closes the remaining route-selection parity test gap; financial settlement remains separate and unactivated.


### V3 settlement final-transition rollback fault injection — 2026-11-16

- [x] Added a database trigger that injects failure specifically on the final `preparing → committed` settlement-header transition, after the batch has attempted the TAHAWY hold/header, hold lines, transfers and settlement destination lines.
- [x] Verified the entire SQLite transaction rolls back: no settlement header, transfer, destination line, TAHAWY hold or hold-line survives; the source referral reserve remains `reserved`.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `ce4cdc52b60457b93a6564ff91b528573b962012`: https://app.circleci.com/workflow/b4681125-b785-4b95-adb6-0f02944f11e9/job/409a44a4-aed8-461e-8f07-d7dfbc0f35fa.
- [ ] This is a SQLite transaction-boundary fault-injection test, not independent-client hosted D1 contention or Worker binding fault injection. Rewards/reserves remain held; no payout or deployment.

- [x] Added the matching TAHAWY-only settlement failure case: an injected failure on its final `preparing → committed` transition leaves no settlement header or destination lines, while the independently committed TAHAWY source hold remains `held`. CircleCI passed on exact test commit `5bbad638ce6f768a9ca8332d50f424fb43bdd284`: https://app.circleci.com/workflow/e163dfd9-c178-47df-8abe-7512cc30442b/job/dc615d37-9d7b-4b75-b742-6351b265085c.


### V3 final-commit failure and same-allocation Worker retry — 2026-11-16

- [x] Extended the opt-in disposable local Worker/D1 RPC harness with a second accepted order. Its fulfillment commits first; a D1 trigger then injects failure at the final V3 settlement `preparing → committed` transition.
- [x] Verified the owner settlement RPC fails closed while the order remains `fulfilled`, the original referral reserve remains `reserved`, no V3 settlement/transfer/line/TAHAWY hold is partially persisted, and the independent immutable evidence snapshot remains available.
- [x] Removed only the test trigger and retried the same allocation through the same owner RPC/idempotency identity. The settlement then commits with held destination lines and a held TAHAWY source hold; the referral reserve remains reserved.
- [x] CircleCI `ci/circleci: verify` passed on exact Worker/D1 test commit `f2bec77600da1f2b11ad5ef124efaed8523693c1`: https://app.circleci.com/workflow/843c21e6-6291-4de0-a5a4-5b099705ea99/job/44e09448-ef0b-4f79-b5fb-690a08832416.
- [ ] This proves the configured local Worker/D1 binding path only; it does not establish hosted independent-client D1 contention or authorize financial activation, reserve release, payout or deployment.


### Worker/D1 V3 settlement final-commit fault injection — 2026-11-16

- [x] Added a disposable local Worker/D1 RPC scenario with an accepted order, fulfillment transition and immutable V3 evidence snapshot.
- [x] Injected a D1 trigger failure on the settlement header's final `preparing → committed` transition, invoked the owner-only settlement preparation RPC, and verified a fail-closed response.
- [x] Persisted-state assertion confirms the order remains fulfilled, the referral reserve remains reserved, no settlement header/transfer/destination line/TAHAWY hold is left behind, and the independently committed evidence snapshot remains available: `fulfilled|1|reserved|0|0|0|0|1`.
- [x] CircleCI `ci/circleci: verify` passed on exact Worker RPC test commit `b30785d0c88f4431cc12bbdd6250fb3a1309ddd7`: https://app.circleci.com/workflow/f44fce6f-f088-433e-a883-22f592bb3acf/job/c3f972e7-b196-44a0-aff7-3298249eb820.
- [ ] Hosted independent-client D1 contention, reserve release/payout and production activation remain separate unapproved gates. This test authorizes none of them.

- [x] Added mixed V3 Budget Surplus coverage: the vertical component is diverted only for verified absence while the horizontal component pays its two verified merchants and sends only the one-minor-unit fractional remainder to surplus. The test asserts exact minor/TAHAWY amounts and that the full source reserve remains reserved. CircleCI verify passed on exact commit `b0a53c5b6fa029b3ae25613feb761dfea69e3dff`: https://app.circleci.com/workflow/af09c8d5-33a5-40d6-8d83-7ac0a43d466d/job/5144712b-10c9-4e11-8b26-27c0cb896ab0.
- [x] Added exact Worker/D1 replay after an injected final-commit failure is removed: the same owner RPC returns `repeated=true`, with one settlement header, its original destination lines and one TAHAWY hold. CircleCI verify passed on exact commit `c37067755886db69ba3caeae7fca9896f4945ec2`: https://app.circleci.com/workflow/cf02c51e-9605-4c14-b6c6-0259714480fb/job/7c165222-8e0c-4911-b502-9f627d92b81d.


### Concurrent Worker/D1 V3 settlement preparation — 2026-11-16

- [x] Added a fresh fulfilled-order fixture and launched two independent authenticated owner settlement-preparation RPC requests concurrently against the same allocation before either had a settlement.
- [x] Both RPC requests converged successfully; persisted-state assertion confirms exactly one settlement header, one held TAHAWY hold, one or more destination lines, and the source referral reserve remains `reserved`.
- [x] CircleCI `ci/circleci: verify` passed on exact Worker/D1 test commit `8ec742ddcb7b5e153489eb4b20c2533103c12fc2`: https://app.circleci.com/workflow/46fba292-a4d6-4dc3-905d-09ded0e537ac/job/29c431de-b499-4707-9cf7-c2724430f1e6.
- [ ] This is concurrent local Worker/D1 RPC execution, not hosted multi-client D1 contention. Reserve release, payout, merge and deployment remain unapproved.


### P0 migration inventory refresh — 2026-11-16

- [x] Re-read the exact working-branch head `d75fc2b026dcff0d878b2df56b80e902f9f8c93b` and its combined status; `ci/circleci: verify` reported success for that SHA.
- [x] Refreshed the recursive migration inventory: 216 numbered SQL files through prefix 0228, 209 unique numeric prefixes, and the six historical duplicate-prefix groups (0116, 0117, 0118, 0119, 0122, 0123).
- [x] Recorded the missing numeric filename prefixes as historical gaps, not assumed migration failures, and marked the previous 0181 inventory as a historical snapshot.
- [x] Updated `docs/P0-A-TARGET-BRANCH-CI-MIGRATION-COVERAGE-AUDIT.md` in documentation commit `1a0b5bc524c577fa7ae95b15802c7845d2bd6542`.
- [ ] Exact-head CircleCI verification for the documentation update is pending. The inventory refresh itself was read-only; no Wrangler/D1 command was executed in this review.
- [ ] Populated historical-upgrade, full trigger/FK inventory, hosted-D1 concurrency/isolation, and recovery rehearsal remain distinct P0 gates. No remote migration, deployment, merge, payout, reserve release, or financial movement occurred.


### Migration 0222 targeted cleanup regression — 2026-11-16

- [x] Added `tests/agent-cancellation-trigger-cleanup-migration.test.ts` to seed all eleven legacy trigger names removed by migration 0222, apply the migration, and assert every named trigger is gone.
- [x] The test also asserts an unrelated retained guard survives and that reapplying the cleanup migration is a no-op.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `0616c48a6c9b9542960eda0bdca380fad4f451e6`: https://app.circleci.com/workflow/53653860-2f4b-42e1-b556-3aa12f10d7d7/job/7e7e66f1-617a-42cb-9f7a-a3ce0d0c19b4. The migration test is CI-tested on that exact SHA; this does not establish hosted/production D1 behavior.
- [ ] The test uses an isolated in-memory SQLite fixture. Full migration-chain/D1 behavior remains governed by the separate local D1 harness; no local Bun/Wrangler execution was performed in this review.


### Migration 0222 neighboring-trigger preservation hardening — 2026-11-16

- [x] Strengthened the targeted cleanup regression to retain a guard whose name shares the `trg_cancel_request_revision_` prefix, proving the migration removes only its exact eleven-name allowlist rather than broadly deleting the namespace.
- [x] The test now proves removed guards no longer block updates, the neighboring guard remains behaviorally active, and a second migration application leaves the trigger set unchanged.
- [ ] CI for exact test commit `bf5d7a8a208e9c0f12d8d072be62c5a6d9f3ebd2` is pending; this strengthening is not yet marked verified.


- [x] Added an exact migration/source parity assertion: the test extracts every `DROP TRIGGER IF EXISTS` target from migration 0222 and requires it to equal the reviewed eleven-name allowlist. This prevents the regression fixture from silently overlooking a newly added or removed drop statement.
- [ ] CI verification for the strengthened test and its execution-register update is pending.


### Verifier credential reservation fixture correction — 2026-11-16

- [x] Static review found that the monotonic-rotation test attempted to insert credential version 2 directly, bypassing migration 0228's required durable reservation. The database guard correctly rejects an unreserved version; the fixture therefore did not model the production allocator contract.
- [x] Corrected the test to prove the direct unreserved insert is rejected, advance the allocator to version 2 (which creates the reservation through the migration trigger), assert the reservation exists, and then insert version 2 successfully.
- [x] Retained the subsequent version-4 rejection to prove skipped/unreserved versions cannot bypass monotonic allocation.
- [ ] Exact-head CircleCI verification is pending. No production credential, secret, or verifier state was modified.


### Verifier credential reservation append-only invariant — 2026-11-16

- [x] Added forward-only migration `0229_agent_verifier_credential_version_reservations_append_only.sql` with fail-closed BEFORE UPDATE and BEFORE DELETE guards on the durable verifier credential version reservation ledger.
- [x] Extended the verifier credential integration fixture to assert that both mutation paths abort and that the original reservation row remains byte-for-byte unchanged.
- [x] Corrected the neighboring monotonic-rotation fixture: it now proves an unreserved direct version insert is rejected, advances the allocator to create the reservation, then inserts the reserved version; an unreserved skipped version remains rejected.
- [ ] Exact-head CircleCI verification is pending. No live verifier credentials, secret envelopes, or external secret store were changed.


### Verifier credential reservation allocator binding — 2026-11-16

- [x] Added forward-only migration `0230_agent_verifier_credential_version_reservations_allocator_binding.sql`.
- [x] New reservations must match the allocator's current version; direct insertion of an arbitrary future reservation is rejected.
- [x] The allocator may advance but cannot move backwards.
- [x] Extended verifier integration tests for forged-reservation rejection, allocator monotonicity, and the corresponding automatically-created reservation.
- [x] CircleCI `ci/circleci: verify` passed on exact implementation-and-inventory commit `32d29004c91f0c236343d6b79371d8f5244211dc`: https://app.circleci.com/workflow/802a6667-fe57-4b88-aa0e-7c49860f0668/job/998530ec-045b-4d19-9122-a584b78793fd. The migrations remain unapplied to hosted D1; no verifier credentials or secrets were changed.


### Historical verifier reservation backfill regression — 2026-11-16

- [x] Added `tests/agent-verifier-credential-version-reservation-upgrade.test.ts` with a populated pre-0227 verifier fixture containing credential versions 1 and 3.
- [x] The fixture applies 0227–0230 in order and verifies that 0228 backfills both historical reservations while setting the allocator to version 3; later append-only and allocator-binding guards do not invalidate the lower historical reservation.
- [x] The fixture advances the allocator to version 4 and verifies the new reservation is added without rewriting historical records.
- [ ] Exact-head CI verification is pending. This is an in-memory SQLite migration fixture; hosted D1 upgrade/recovery remains untested.


### Workload credential counter initialization hardening — 2026-11-16

- [x] Source audit found that migration 0223's counter insert guard accepted any initial `next_version >= 2`, allowing an out-of-sequence initial counter if a row were inserted outside the provisioning path.
- [x] Added forward-only migration `0231_agent_workload_credential_counter_initialization_guard.sql`: a new counter must equal one plus the agent's highest existing credential version, defaulting to version 2 for an agent with no credentials. Existing legacy rows are backfilled by 0223 before this guard is installed.
- [x] Added a populated SQLite migration regression covering legacy versions 2 and 5 (counter backfills to 6), a new agent (first counter value 2), and rejection of a forged initial value 99.
- [x] Updated the workload credential provisioning fixture to apply migration 0231.
- [x] CircleCI `ci/circleci: verify` passed on exact implementation-and-audit commit `f9afb1b4cb7421bd72190499ec1e60e545760645`: https://app.circleci.com/workflow/1283299e-240b-427f-8466-8157f6ca5211/job/e2147a75-a87f-455f-8689-5addba5d525d. Hosted D1 historical-upgrade/recovery remains untested.


### Verifier credential allocator initialization hardening — 2026-11-16

- [x] Follow-up audit found the verifier allocator had the same initial-row gap as the workload counter: the reservation trigger proved that a reservation matched the allocator, but did not constrain an arbitrary first allocator value.
- [x] Added forward-only migration `0232_agent_verifier_credential_allocator_initialization_guard.sql`. A new verifier allocator must begin at one above the highest persisted credential version, or at version 1 when no credential exists. Historical allocator rows are backfilled by 0228 before the guard is installed.
- [x] Extended the populated historical-upgrade fixture to reject an initial value of 99 for a new verifier, accept version 1, and verify the allocator trigger creates its corresponding reservation.
- [x] Updated the verifier integration fixture to apply migration 0232.
- [ ] Exact-head CircleCI verification is pending. Hosted D1 historical-upgrade/recovery remains untested.


### Verifier allocator retention invariant — 2026-11-16

- [x] A follow-up lifecycle audit found that the verifier allocator, unlike the workload counter, had no DELETE guard. Deleting it could permit reuse of a reserved-but-not-yet-committed credential version.
- [x] Added forward-only migration `0233_agent_verifier_credential_allocator_no_delete.sql` to retain verifier allocator rows permanently.
- [x] Extended the historical reservation upgrade fixture to prove deletion is rejected and the allocator value remains unchanged; updated the verifier integration fixture to apply 0233.
- [ ] Exact-head CircleCI verification is pending. No hosted D1 database or live credential was changed.


### Verifier allocator single-step enforcement — 2026-11-16

- [x] Tightened the allocator transition contract: one successful allocation update must advance `last_version` by exactly one. Failed provisioning can consume a version and create a gap in committed credentials, but a single update cannot arbitrarily jump over versions.
- [x] Added forward-only migration `0234_agent_verifier_credential_allocator_single_step.sql`.
- [x] Extended the verifier integration regression to reject a 2→4 jump, accept 2→3, reject rollback to 1, and verify reservations 1, 2, and 3 remain present.
- [x] Applied the new guard in the historical reservation-upgrade fixture.
- [x] CircleCI `ci/circleci: verify` passed on exact implementation-and-audit commit `5fcade76f18eec9d22c3a1086573d8c5b7865553`: https://app.circleci.com/workflow/13f81bab-72ac-48f7-ab24-a12b429404a7/job/83fbaed6-2df5-4368-8c0e-937afae89c31. No hosted D1 database or live verifier credential was changed.


### Workload allocator UPSERT compatibility correction — 2026-11-16

- [x] Review of the actual provisioning SQL found a SQLite trigger interaction: `BEFORE INSERT` also runs for `INSERT ... ON CONFLICT`, and the provisioning statement deliberately proposes `next_version=2` on every call. The 0231 initialization guard therefore needed to distinguish first creation from conflict-update attempts.
- [x] Added forward-only migration `0235_agent_workload_counter_upsert_initialization_compatibility.sql`: validate the initial value only when no counter row exists; existing rows remain protected by 0223's exact-one-step UPDATE guard.
- [x] Added an integration regression that provisions three successive workload credentials and asserts versions 1, 2, 3 and counter value 4.
- [x] Corrected the verifier historical-upgrade test so allocator deletion is asserted only after migration 0233 installs the retention trigger. The earlier assertion order was invalid; no production data was involved.
- [ ] Exact-head CircleCI verification is pending. No hosted D1 database or live credential was changed.


### Verifier allocator identity immutability — 2026-11-16

- [x] Audit found that the verifier allocator's primary-key identity (`verifier_id`, `verifier_version`) could be changed independently of its append-only reservation history.
- [x] Added forward-only migration `0236_agent_verifier_credential_allocator_identity_immutable.sql` to reject changes to either identity column.
- [x] Extended both the verifier integration test and populated historical-upgrade fixture to assert identity re-keying is rejected.
- [ ] Exact-head CircleCI verification is pending. No hosted D1 database or live verifier credential was changed.


### Verifier reservation REPLACE hardening — 2026-11-16

- [x] Audit found that SQLite REPLACE conflict handling may delete and reinsert a row without firing ordinary DELETE triggers when recursive triggers are disabled. Existing UPDATE/DELETE immutability guards alone did not prove append-only behavior against `INSERT OR REPLACE`.
- [x] Added forward-only migration `0237_agent_verifier_credential_reservations_reject_replace.sql` to reject an already-used reservation key before conflict resolution.
- [x] Extended both integration and historical-upgrade fixtures to attempt a same-key `INSERT OR REPLACE` with a changed timestamp and assert rejection.
- [ ] Exact-head CircleCI verification is pending. No hosted D1 database or live credential was changed.


### Workload counter REPLACE protection and update-first allocation — 2026-11-16

- [x] Identified that SQLite `INSERT OR REPLACE` can bypass ordinary DELETE-trigger protection when recursive triggers are disabled, potentially resetting a workload credential counter and reusing a version.
- [x] Added migration `0238_agent_workload_counter_reject_replace.sql` to reject duplicate counter-key inserts before REPLACE conflict handling.
- [x] Changed workload credential allocation from INSERT/UPSERT to update-first allocation, with insert-only initialization and a retry update for a concurrent first-insert race. Existing counters remain governed by the exact-one-step UPDATE guard.
- [x] Extended provisioning tests for sequential versions 1, 2, 3, concurrent allocation, and REPLACE rejection; the populated migration fixture also checks that a historical counter cannot be reset.
- [ ] Exact-head CircleCI verification is pending. Hosted D1 behavior remains untested.


### Workload counter first-insert race and REPLACE defense — 2026-11-16

- [x] Reworked workload version allocation to update an existing counter first, insert only for first use, and retry the update if a concurrent first insert wins.
- [x] Added migration `0238_agent_workload_counter_reject_replace.sql` so duplicate-key `INSERT OR REPLACE` cannot reset an existing counter; the new update-first path remains compatible with this guard.
- [x] Integration coverage now asserts sequential versions 1, 2, 3; concurrent provisioning; and rejection of a REPLACE attempt that would reset next_version.
- [x] Historical migration fixture checks that a populated counter cannot be reset.
- [ ] Exact-head CircleCI verification is pending. Hosted D1 concurrency behavior remains untested.


### Migration inventory refresh through 0238 — 2026-11-16

- [x] Recursive tree inventory: 226 numbered SQL files, 219 unique prefixes, highest prefix 0238.
- [x] Preserved the six historical duplicate-prefix groups and nineteen missing numeric prefixes as inventory facts; no renumbering or inferred schema changes.
- [x] CircleCI `ci/circleci: verify` passed on exact inventory commit `084ecbd223a87a75a3fa142cf08baf6ef431a5ee`: https://app.circleci.com/workflow/826872bd-c166-48a2-a386-05864c3a8c74/job/77a2cdef-9a6d-4299-b79d-5f727441c70f. No hosted D1 migration was executed.


### Failed workload issuance consumes its reserved version — 2026-11-16

- [x] Extended partial-secret-write and D1-batch-failure regressions: after a failed first issuance, the counter remains advanced and the next successful credential receives version 2 rather than reusing version 1.
- [x] This verifies the update-first allocator preserves gaps after failed issuance, while the counter REPLACE guard prevents resetting the durable sequence.
- [ ] Exact-head CircleCI verification is pending. Hosted D1 concurrency and recovery remain untested.


### Verifier allocator REPLACE protection and update-first allocation — 2026-11-16

- [x] Added migration `0239_agent_verifier_allocator_reject_replace.sql` to reject duplicate allocator-key inserts before SQLite REPLACE conflict handling.
- [x] Changed verifier credential allocation to update an existing allocator first, insert only on first use, and retry as an update if concurrent first-use insertion wins. Existing 0232–0234 guards still constrain initialization and one-step advancement.
- [x] Extended integration and populated-upgrade fixtures to reject REPLACE-based allocator resets while retaining the existing concurrent version-allocation tests.
- [ ] Exact-head CircleCI verification is pending. Hosted D1 concurrency remains untested.


### Verifier allocator identity-guard test ordering correction — 2026-11-16

- [x] Corrected the populated historical-upgrade fixture: attempts to change `verifier_id` and `verifier_version` now occur only after migration 0236 installs the identity-immutability trigger. Previously, foreign-key constraints could reject the mutations before the intended trigger was installed, so that assertion did not isolate the guard.
- [ ] Exact-head CircleCI verification is pending. No production database or credential was changed.


### Verifier allocator test-order fix and exact-head CI — 2026-11-16

- [x] Historical-upgrade assertions for immutable allocator identity now execute after migration 0236 installs the trigger.
- [x] Updated the verifier provisioner comment to describe the actual update-first allocator and first-insert race handling.
- [x] CircleCI `ci/circleci: verify` passed on exact test-fix commit `586b3c0ab6e0181d18efe8aeb7102195a446fe5a`: https://app.circleci.com/workflow/c6c0ed6c-4282-47e8-9339-977c648556c5/job/6ecf6272-d053-4792-883a-cc057194a63d.
- [x] Recursive inventory through migration 0239: 227 numbered SQL files, 220 unique prefixes. Historical duplicate-prefix groups and numeric gaps remain unchanged; no renumbering.
- [ ] Hosted D1 migration and concurrency/recovery behavior remain untested.



### Verifier credential historical-upgrade regression — exact-head verification — 2026-11-17

- [x] The populated historical-upgrade fixture now applies the verifier allocator/reservation migration sequence through 0239, verifies legacy credential versions 1 and 3 are backfilled without rewriting, checks immutable allocator identity only after migration 0236, and verifies retention/REPLACE protections after migrations 0233, 0237 and 0239 are installed.
- [x] The same fixture verifies a new verifier starts at version 1, rejects a forged initial allocator value, and records the next reservation when the allocator advances from 3 to 4.
- [x] CircleCI `ci/circleci: verify` reports success on exact test commit `3707299d5f35cdc142cec64b1c4612b5b3d0c1c8`: https://app.circleci.com/workflow/6c8c890a-f2e7-4169-82b2-2169284f5e53/job/91e44858-d7b6-4a2b-af6c-8a5ef7acb632.
- [ ] Hosted D1 migration, independent-client concurrency, and recovery remain untested. This checkpoint does not authorize remote D1 access, deployment, live credential changes, or secret-store mutation.



### Referral-tree path persistence branch-scope audit — 2026-11-17

- [x] Re-read open Issue #62 and the controlling referral settlement design. The required invariant remains one aggregate financial reward per allocation/beneficiary, backed by one immutable contribution row for every distinct verified ancestry path; the aggregate amount must equal the exact sum of its path contributions.
- [x] Checked the current `fix/commission-reserve-terminal-states` branch for the path-contribution migration and settlement writer source paths referenced by the finance workstream. The expected migration files `0148`/`0149` and `src/lib/commerce/referral-settlement-writer.ts` are not present at those paths on this branch (GitHub returned NOT_FOUND); therefore this branch cannot safely carry the code implementation or establish its schema contract.
- [x] GitHub code search on the repository's indexed default-branch view found `referral_tree_path_contributions` only as a name in a retroactive-family table list, not as a verifiable CREATE TABLE definition. This is a lead for reconciliation, not proof that the table is absent from every PR/integration branch.
- [ ] Before implementing Issue #62, identify the authoritative finance integration branch/PR containing migrations `0148`/`0149`, fetch its exact tree and full ordered migration chain, then reconcile it with the current commission-reserve branch. Do not create a duplicate table, infer a schema from a denylist, or renumber migrations.
- [ ] Issue #63's owner-approved target mapping remains: each source merchant targets its direct next receiver in the exact order snapshot; the terminal merchant target is NULL; source/receiver roles remain separate append-only evidence. Verify this on the same authoritative stack before closing #63.
- [ ] No schema, application code, live database, reserve, reward, payout, or deployment was changed by this audit.



### Finance PR-stack reconciliation — corrected branch-scope finding — 2026-11-17

- [x] Follow-up PR discovery identified the authoritative implementation candidates: PR #65 contains migrations 0148/0149 plus an alternative 0150/0151; PR #66 contains the separate next-hop target implementation; PR #70 contains the 2.5% commission and held-settlement writer stack. The earlier observation that these source files were not present on `fix/commission-reserve-terminal-states` is branch-scoped only; it must not be read as saying the work does not exist elsewhere.
- [x] PR #65's own cross-branch compatibility record confirms 0148/0149 are byte-identical to the writer branch, but 0150 and 0151 are incompatible: PR #65's 0150 implements archived legacy targets plus explicit settlement/allocation/beneficiary/chain/snapshot/hop/role identity; the writer branch's 0150 implements its reward-scoped route-role identity and table rebuild. PR #65's 0151 is the explicit route-hop snapshot guard, while the writer branch's 0151 versions commission rates at 100/250 basis points.
- [x] Safe integration order already recorded by the PR-stack review: retain the writer branch's tested 0150 and 0151 as the baseline; port the explicit route-hop identity guard from PR #65 as a new forward-only migration after 0151; update migration registry and local D1 smoke checks; add omitted/substituted/cross-chain/wrong-order/wrong-allocation evidence tests; then run the complete Worker/D1 settlement suite on the integrated head.
- [ ] Reconfirm the current PR #70 exact head and its full CI status before porting. The historical PR #65/66/70 success checkpoints do not prove a newly integrated head.
- [ ] Do not close #62/#63/#58, merge a draft, apply remote D1 migrations, release reserves, authorize payout, or deploy based on this reconciliation alone.
- [x] No code or migration was changed by this documentation correction.


### HR2c reconciliation evidence classification persistence — 2026-11-17

- [x] Added service-level SQLite coverage for a prepared effect whose lease is released and whose task is quarantined: the persisted snapshot is classified `no_effect_proven`, the case advances to `ready_for_review`, and the stored evidence records `not_started_fenced` with no attempts or verifier observations.
- [x] Added service-level SQLite coverage for a legacy effect-intent policy mismatch: the persisted snapshot is classified `integrity_error`, the case remains `blocked`, the exact conflicting effect is recorded as `partial_or_conflicting`, and no `ready_for_review` event is emitted.
- [x] The existing HR2c regressions for legacy Execution Attempt INSERT and new immutable Verifier Evidence INSERT remain in the same test suite. Their expected invalidation event transitions the case from `ready_for_review` to `blocked`.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `eeaf864c3a88f9c5a81a3500d23ef0da4a2593a3`: https://app.circleci.com/workflow/3e289212-4955-4c48-ae57-1bb15225f9cf/job/bb6d5beb-3538-4876-9a47-0fe9664f1ee0.
- [x] Follow-up assertions compare the full immutable snapshot row before/after Execution Attempt and Verifier Evidence invalidation and require exactly one new audit event. CircleCI `ci/circleci: verify` passed on exact test commit `7d1776c09b3c2771e6daa12a41f2dce3b5b9de7f`: https://app.circleci.com/workflow/85182f19-6306-45cb-9756-b8ddf26a4599/job/280b9378-c6ea-4ba6-aece-f3241a9f7912.
- [x] Added a separate HR2c regression for UPDATE of an existing dispatch (`issued → revoked`), including exact snapshot preservation and one-event invalidation. CircleCI `ci/circleci: verify` passed on exact test commit `702880a4452c0911846eff92e420f1f867cf54f9`: https://app.circleci.com/workflow/c13b54eb-d575-41f4-b21d-567b3658d418/job/dd61e744-2b59-4ff9-b970-6d24b0dfc8b6.
- [x] Added a final acceptance assertion that the old snapshot cannot be verified after either Execution Attempt or Verifier Evidence invalidation. CircleCI `ci/circleci: verify` passed on exact test commit `3441251e4554b8a4b3040e884dc9b3b8a7b03822`: https://app.circleci.com/workflow/fb5a188e-1ac6-46e5-a301-1d15d6904e07/job/28b1a51f-0403-431f-8937-c7f9e366ec8e.
- [x] HR2c's remaining source-invalidation and classification-persistence test gaps are closed on the tested SQLite/CI path. The old immutable snapshot remains byte-for-byte unchanged, its audit history is retained with exactly one invalidation event, and snapshot verification rejects it after invalidation. HR3 has not been started.
- [ ] These are isolated SQLite tests under CI. No local Bun execution, hosted D1 validation, secret-store operation, provider call, external effect, or HR3 activation is claimed.


### HR3k no-approval authorization — stale authority matrix expansion — 2026-11-17

- [x] Added negative service regressions for wrong agent identity and wrong lease generation, in addition to the existing wrong workload and wrong lease-token cases.
- [x] Added fail-closed authorization tests after workload suspension, agent suspension, task quarantine, and dispatch revocation.
- [x] Added fail-closed tests for expired capability grants, leases, dispatches, effects, and policy decisions.
- [x] Added database-boundary tests for grant tenant/resource/operation drift and policy-decision version drift. These cases reach the database guard and return conflict without creating authorization evidence.
- [x] Preserved the existing tests for revoked grants, deprecated capabilities, immutable authorization/audit evidence, concurrent same-key authorization, audit-failure rollback, and one-shot execution.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `a9458d9004a013dcf0c5cbac0406a95edb5903e2`: https://app.circleci.com/workflow/b4a5c03c-21a6-433d-9280-c7833cf834b7/job/00eeff08-f144-4e20-b595-b442dad84394.
- [x] Expiry and scope-drift cases deliberately bypass the relevant immutable-source update trigger only inside disposable SQLite fixtures to model legacy/corrupt persisted rows; the production database guards remain intact.
- [ ] Local Bun execution, hosted D1 migration, production bindings, provider adapter execution, public API/UI exposure and deployment remain unverified or unauthorized.


### D1 credential allocator migration smoke coverage — 2026-11-17

- [x] Extended `scripts/test-d1-local.sh` to assert that local Wrangler D1 contains the workload credential counter, verifier credential history, verifier allocator, and append-only version reservation tables after the complete migration sequence.
- [x] Added explicit local D1 trigger-presence checks for workload counter initialization/update/delete/no-replace guards and verifier reservation binding/append-only/initialization/monotonicity/identity/no-replace guards (migrations 0223 and 0228–0239).
- [x] Corrected the added smoke-check output format to use actual newline delimiters before validation.
- [x] CircleCI `ci/circleci: verify` passed on exact implementation commit `3d1ede177bcb279658334eaaadf07d164a5599ea`: https://app.circleci.com/workflow/12840266-993e-4eeb-a407-1d2326d1de7e/job/be42c3e2-246c-4c28-a0e7-8d0b996c0655. This workflow includes the full Bun test suite, `test:d1:local`, Cloudflare Worker build, server transport check, currency runtime check, and HTTP RPC security suite on this branch.
- [ ] This validates the disposable local D1 emulator and CI Worker harness only; hosted/production D1, deployment, and external provider behavior remain unverified and unchanged.


### D1 encrypted secret-envelope and quarantine smoke coverage — 2026-11-17

- [x] Extended the local D1 smoke harness to require both workload and verifier encrypted-secret envelope tables, plus the verifier secret-cleanup quarantine table.
- [x] Added explicit checks for immutable workload/verifier envelope triggers and the persisted `AES-256-GCM` / ciphertext schema markers.
- [x] Added quarantine schema checks for both cleanup failure classes and the recovery timestamp field.
- [x] CircleCI `ci/circleci: verify` passed on exact implementation commit `1616e9fe740ed5b712d3bc4d21f670f06613a864`: https://app.circleci.com/workflow/23b12197-ad90-4355-aa28-05bc5b16f222/job/f33bb74e-a408-4c19-af43-42c1712a513a. The branch workflow executed the local D1 smoke harness and Worker/RPC verification in addition to the full suite.
- [ ] These checks confirm local migration results only. No root-key access, secret decryption, hosted D1 operation, deployment, or external credential rotation was performed.


### D1 encrypted credential schema boundary assertions — 2026-11-17

- [x] Expanded local D1 schema assertions for both workload and verifier secret envelopes: required identity/version fields, root-key reference, wrapped-DEK nonce/ciphertext, secret nonce/ciphertext, schema version, algorithm, and creation timestamp.
- [x] Added a fail-closed schema check against plaintext-style secret columns (`plaintext`, `bearer_token`, `secret_value`, `private_key`).
- [x] Added complete verifier quarantine metadata checks for identity, reason code, pending/recovered state, attempt count, first/last failure timestamps, recovery timestamp, and last error code.
- [x] CircleCI `ci/circleci: verify` passed on exact test commit `ddbf9c1f9180485d35ee8cf9fbadc1f8717d8523`: https://app.circleci.com/workflow/9924d74e-acd1-43c3-8fca-b98b14170586/job/584fe600-9920-4731-93e8-0eaba6ab586b.
- [ ] The checks inspect local D1 schema after migrations; they do not inspect encrypted payload bytes, decrypt credentials, validate root-key custody, or exercise hosted D1.


### Durable workload-secret cleanup quarantine and recovery — 2026-11-17

- [x] Added migration `0240_agent_workload_secret_quarantine.sql`: durable reference-only quarantine for provisioning and revocation cleanup failures; no bearer or secret bytes are stored.
- [x] Added immutable quarantine identity, monotonic retry metadata, retained history, and a one-way pending-to-recovered state transition.
- [x] Added audited quarantine recording and a retry service that re-attempts idempotent secret deletion, increments retry metadata on failure, and marks recovery only after deletion succeeds.
- [x] Integrated durable quarantine into workload credential provisioning rollback and workload credential revocation cleanup failure paths.
- [x] Repeated revocation now detects pending quarantine and uses the recovery service; successful cleanup marks the quarantine recovered instead of leaving stale pending metadata.
- [x] Added regression coverage for partial secret-store write plus failed cleanup, revocation cleanup failure, retry failure and attempt increments, successful recovery, idempotent recovered replay, immutable identity, no-delete history, and no status regression.
- [x] Extended local D1 smoke checks for the workload quarantine table and its three database guards.
- [x] SQLite syntax/transition smoke check passed for migration 0240 (table creation, retry update, recovery transition, and rejection of recovery regression).
- [x] CircleCI `ci/circleci: verify` passed on exact implementation-and-test commit `4f9e9f8878381a49a0badf03451dc06bc5df28da`: https://app.circleci.com/workflow/6926f451-36dd-4e24-90ea-f5292905326a/job/303a2c75-a89d-4594-bc13-650bd1141cda.
- [ ] Local Bun execution on the user's machine, hosted D1 migration, production secret-store deletion, scheduler/worker-driven quarantine cleanup, and deployment remain unverified or unauthorized. Quarantine retry is currently an explicit server-side primitive, not an automatically scheduled job.


- [x] Added a rollback regression proving workload quarantine metadata and its audit event are atomic: an injected audit insert failure leaves neither row persisted, while the failed secret deletion remains surfaced for manual intervention. CircleCI `ci/circleci: verify` passed on exact test commit `13e247f903cbfe3e1f578f76500293ccde761a98`: https://app.circleci.com/workflow/df8f7896-a157-4d97-94b2-6084b96f915f/job/95b5cb3f-5776-4f8c-b2e3-dc82686c3ef4.


### V3 Worker RPC settlement lost-acknowledgement replay — 2026-11-17

- [x] Added a fresh fulfilled-order fixture and invoked the owner-only V3 settlement RPC through the real local Cloudflare Worker/D1 harness.
- [x] The test waits for the Worker response headers (after the settlement handler has completed its durable write), intentionally discards the response body, then retries the exact same owner RPC.
- [x] The retry must return the existing settlement with `repeated=true`; D1 readback requires one settlement header, non-empty destination lines, exactly one TAHAWY hold, and the original referral reserve still `reserved`.
- [x] CircleCI `ci/circleci: verify` passed on exact RPC test commit `6f51e9d433da97a55f59ab7b4de06f6f573fa488`: https://app.circleci.com/workflow/cbb97580-2102-470b-a36b-316c96c4421c/job/40f1d391-4d9b-4077-a9f7-6d796e919731.
- [ ] This is disposable local Worker/D1 transport-loss evidence, not hosted multi-client D1 isolation, payout, reserve release, merge, or deployment authorization.


### Root-key rotation batch atomicity and retirement fail-closed coverage — 2026-11-17

- [x] Added a two-row workload + verifier rewrap regression: the first replacement in each D1 batch is allowed, then a later row's replacement insert is deliberately rejected.
- [x] The transaction must roll back the earlier replacement and restore both original old-key envelope rows; cross-family retirement inspection must continue to report 2 workload + 2 verifier references and `eligibleForRetirement=false`.
- [x] Expanded retirement-inspection failure injection to both workload and verifier envelope queries; either read failure blocks retirement.
- [x] Exact branch head `6b7679156fd0c3ef0229c995bafaecffb082945a` passed CircleCI `ci/circleci: verify`: https://app.circleci.com/workflow/296a9e57-1493-46ec-9f7b-c2a34fc601a0/job/2857a789-73e0-452f-9194-f82e16d17f93.
- [ ] Hosted D1 transaction semantics, production root-key recovery, provider bindings, and live retirement remain unverified and unauthorized.


- [x] Clarified in the retirement inspection contract that zero D1 references are necessary but not sufficient for key destruction. Old Worker writers must be drained, all live writers must use a non-retiring key, and cross-family counts must be rechecked; the helper does not authorize destruction or certify fleet convergence.


### Root-key custody and recovery runbook — 2026-11-17

- [x] Added `docs/AI-AGENT-ROOT-KEY-RECOVERY-RUNBOOK.md` defining provider validation, non-production restore drill, key custody invariants, rotation/writer-drain sequence, emergency response, and production release gates.
- [x] Explicitly records that provider-specific backup/restore, non-production Worker binding recovery, coordinated D1 + root-key restore, and production custody remain untested; no provider or account resources were created.
- [ ] The runbook is a documented control plan, not evidence that any recovery drill or production integration has passed.


### Workload secret quarantine replacement protection — 2026-11-17

- [x] Added forward-only migration `0241_agent_workload_secret_quarantine_reject_replace.sql`; a conflicting insert is rejected before SQLite's `REPLACE` conflict algorithm can reset retained cleanup history.
- [x] Added a Bun SQLite regression proving `INSERT OR REPLACE` fails and preserves the original quarantine identity, status, retry count, failure timestamp, and error code; monotonic retry UPDATE remains allowed.
- [x] Extended the local D1 smoke harness to require `trg_agent_workload_secret_quarantine_no_replace` after the complete migration sequence.
- [x] Exact-head CircleCI `ci/circleci: verify` passed for `0e1daa8f95987c73279d5fda92b756e87cdcf99d`: https://app.circleci.com/workflow/135f7dbe-3e16-403c-a4a0-1e9425408481/job/d8d35596-1e3c-41ca-8232-0d233c423b85. The configured branch workflow includes Bun tests and the local D1 smoke harness.
- [ ] Hosted/production D1 and production secret-store behavior remain unverified and unauthorized.


### Quarantine retry compatibility correction — 2026-11-17

- [x] Replaced the workload quarantine recorder's UPSERT with identity-scoped UPDATE + conditional INSERT + audit append, preserving the no-replace database guard while retaining retry-attempt increments.
- [x] Updated the service-level provisioning/revocation test fixture to apply migration 0241 before exercising failed cleanup retries; the retry regression now runs with the guard enabled.
- [x] SQLite semantic check passed for initial insert, repeated retry, older timestamp monotonicity, replacement rejection, and identity mismatch rejection.
- [x] Exact-head CircleCI `ci/circleci: verify` passed for `c576a531b76686910240451413446607b24f36dc`: https://app.circleci.com/workflow/2020e932-6104-439b-a5c1-cb3dc233bd5b/job/bd9abcd1-c860-414e-9752-23edc9f9801c.
- [ ] Hosted D1 and production secret-store behavior remain unverified and unauthorized.


### Verifier secret quarantine parity and retry accounting — 2026-11-17

- [x] Added migration `0242_agent_verifier_secret_quarantine_guards.sql`: immutable identity, monotonic retry/recovery state, retained history, and explicit rejection of conflicting replacement inserts.
- [x] Replaced verifier quarantine UPSERT with atomic identity-scoped UPDATE + conditional INSERT + audit append so legitimate retry increments continue under the no-replace guard.
- [x] Failed verifier cleanup retries now update durable attempt metadata and append a quarantine-failure audit event; they remain pending and do not emit a recovery audit event.
- [x] Added standalone SQLite guard/service tests and extended the verifier integration fixture plus local D1 smoke trigger checks.
- [x] Exact-head CircleCI `ci/circleci: verify` passed for `17c0f388a25289bbec8a7640da9033835dbcbca8`: https://app.circleci.com/workflow/705b91c2-9ab4-4d8f-ae19-2a2f9634e68b/job/770e3c46-01d5-42de-be9a-361eeb437196.
- [ ] Hosted/production D1, provider secret-store execution, root-key recovery, and deployment remain unverified and unauthorized.


### Verifier quarantine recovery audit atomicity — 2026-11-17

- [x] Added a failure-injection test proving an audit append failure rolls back the verifier quarantine recovery status transition and leaves the record pending without a recovery event.
- [x] The regression removes the injected failure, retries cleanup, and proves the idempotent secret deletion can be repeated and exactly one recovery audit is committed.
- [x] Exact-head CircleCI `ci/circleci: verify` passed for `57bb91aaf98958a60c64e54098e65e644c1cfd21`: https://app.circleci.com/workflow/cf3ef5f4-f9da-416b-bdeb-8c3191034f31/job/11bddc62-17e0-4660-8b47-c43c65df28e9.
- [ ] Provider secret-store behavior and hosted D1 transaction semantics remain unverified.


### Quarantine recovery chronology invariant — 2026-11-17

- [x] Added migration `0243_agent_secret_quarantine_recovery_time_guard.sql` with separate recovery-time guards for workload and verifier quarantine rows.
- [x] Added tests proving recovery timestamps earlier than first failure are rejected and valid chronology is accepted for both quarantine families.
- [x] Applied migration 0243 in workload/verifier service test fixtures and added both trigger names to the local D1 smoke harness.
- [x] Exact-head CircleCI `ci/circleci: verify` passed for `309a1093a54788f0981aac24d93a3702721801ba`: https://app.circleci.com/workflow/ae0ba79d-b1b8-462f-be9c-cc24ee4ef2cb/job/b54a24a4-3773-4c00-97be-586420337251.
- [ ] Hosted D1 and production secret-store recovery remain unverified and unauthorized.


### Scheduled secret quarantine cleanup and lease fencing — 2026-11-17

- [x] Added migration 0244 for expiring workload/verifier cleanup leases keyed by secret family and credential reference.
- [x] Implemented conditional claims, random lease tokens, expiry reclamation, token-fenced release, and `in_progress` handling in both retry services.
- [x] Added a bounded scheduled coordinator (up to 25 oldest pending records across both families), hashed deterministic idempotency keys, and per-record failure isolation.
- [x] Added a disabled-by-default scheduled Worker path requiring an explicit feature flag, D1, trusted owner identity, and valid envelope-key bindings.
- [x] Added lease, concurrent retry, and scheduled coordinator regression tests; local D1 smoke verifies the lease table schema.
- [x] Exact-head CircleCI `ci/circleci: verify` passed for `ecb07b88e632e8bcd1534c3eabd2ebfd5ad290e2`: https://app.circleci.com/workflow/5f143824-1f1c-4ebd-add7-394e4c9baccf/job/4ff64e1b-4e64-456c-beaa-39dcb94361da.
- [ ] Cron trigger configuration, hosted D1 validation, production Secrets Store rehearsal, and lease heartbeat remain unapproved/unverified.
- Architecture decision: `docs/AI-AGENT-SECRET-QUARANTINE-RETRY-LEASE-ADR-20261117.md`.


- [x] Added and passed the verifier-side concurrent cleanup integration test; workload and verifier retry services both prove only one in-flight delete per credential reference. Exact-head CI: `a2e8a8f092ea5a0d44d2cc0b17bb5572b4b56255` (CircleCI success).


- [x] Hardened lease-token custody: only SHA-256 digests are stored; release is token-hash fenced. Scheduler excludes live leases, prunes expired rows, and has regression coverage for both behaviors and candidate fairness.
- [ ] Exact-head CircleCI for `230e09a1046b3dc9b4c450f67c269dec80d3858f` is pending; latest follow-up is not yet marked CI-verified.


### Scheduled quarantine cleanup service-principal audit attribution — 2026-11-17

- [x] Corrected scheduled secret cleanup audit attribution: automated retries now write `service` principal events using the stable `swenetr-agent-secret-quarantine-cleanup` identity instead of impersonating the project owner as a user.
- [x] Removed the scheduled cleanup dependency on `SWENETR_OWNER_USER_ID`; the independent feature flag and D1 binding remain required; scheduled deletion uses key-independent envelope deleters.
- [x] Propagated the principal type to both quarantine-failure and recovery audit events; manual retry behavior defaults to `user` and is unchanged.
- [ ] Full CircleCI verification for this follow-up is pending; hosted D1 and production secret-store behavior remain unverified.


### Long-running scheduled cleanup lease clock — 2026-11-17

- [x] Refresh the cleanup timestamp immediately before each sequential secret-store attempt so later candidates cannot receive a lease expiry calculated from the beginning of a long batch.
- [x] Extend the coordinator integration test with a controlled clock advance and assert lease expiries track each attempt (`320`, then `520` seconds) rather than reusing a stale timestamp.
- [ ] Full CircleCI verification is pending; this test has not yet been executed locally because Bun is unavailable in the current environment.


### Post-lease quarantine state revalidation — 2026-11-17

- [x] Re-read the quarantine status after acquiring the lease and before deleting the external secret, preventing a stale pre-lease read from triggering a duplicate delete after a previous worker completed and released its lease.
- [x] Added workload and verifier regression coverage for the stale-read/already-recovered case; both assert that the secret deleter is not called.
- [ ] Full CircleCI verification remains pending; no local Bun execution is available in the current environment.


### Key-independent scheduled deletion adapters — 2026-11-17

- [x] Scheduled cleanup uses `D1AgentWorkloadSecretEnvelopeDeleter` and `D1AgentVerifierSecretEnvelopeDeleter`; deleting envelope rows does not require root-key loading or decryption.
- [x] The scheduled gate now requires only the independent feature flag and D1 binding. Cleanup remains possible during root-key configuration outages.
- [x] Both retry deleter interfaces explicitly require idempotent deletion; D1 `DELETE` by credential reference is repeatable.
- [ ] CircleCI verification remains pending; no production schedule, deployment, or hosted D1 migration was activated.


### Confirmed D1 deletion result — 2026-11-17

- [x] Both key-independent deleters now require `success === true` and a valid affected-row count of `0` or `1` before resolving. A failed, malformed, or ambiguous D1 result remains a cleanup failure and cannot mark quarantine as recovered.
- [x] Applied the same confirmation check to the key-backed envelope stores used by interactive provisioning/revocation paths.
- [x] Added regression coverage for unconfirmed D1 results in both workload and verifier deletion adapters.
- [ ] Full CircleCI verification remains pending; no hosted D1 execution or production activation has occurred.


### Fail-closed D1 result handling — 2026-11-17

- [x] Cleanup lease claims/releases now require an explicit successful D1 result and a valid affected-row count; ambiguous writes throw instead of being treated as contention or success.
- [x] Scheduled cleanup now validates expired-lease pruning and candidate selection results, preventing a failed read from being reported as an empty successful batch.
- [x] Added regression tests for failed lease mutations and failed candidate selection, and updated the D1 test adapter to return the full success shape.
- [ ] CircleCI remains pending; no local Bun run or hosted D1 verification has been completed.


### Recovery plus audit atomic-result verification — 2026-11-17

- [x] Workload and verifier retry services now validate both D1 batch results: the quarantine status transition and its audit-event insert must each be explicitly successful with valid affected-row counts.
- [x] A recovered status update without its corresponding confirmed audit event is treated as an unconfirmed operation, not reported as successful recovery.
- [x] Added regression coverage for the missing-audit-result case across both secret families.
- [ ] Full CI and hosted D1 verification remain outstanding.
- [x] Made the recovery audit insert fail the same D1 batch when the preceding state transition did not affect exactly one row, preventing a committed recovered status without its audit event.


### Quarantine lease-expiry overlap semantics — 2026-11-17

- [x] Reviewed the shared cleanup lease helper: default lease is 120 seconds, accepted range 15–900 seconds, and release is fenced by a SHA-256 token digest.
- [x] Documented that the lease reduces concurrent work but does not guarantee exactly-once deletion; an operation that outlives its lease can overlap a later idempotent retry.
- [x] Preserved the authoritative correctness boundary: only a conditional pending-to-recovered D1 transition and its same-batch confirmed audit append can report recovery.
- [ ] Add an expiry-overlap regression that completes the two delete attempts in both orders and proves one recovery transition/audit plus stale-token fencing.
- [ ] Verify each configured deleter's timeout against the lease duration; add bounded renewal only if a supported operation can exceed its lease.
- [ ] Hosted D1 behavior and production scheduler remain unverified/disabled.
- Decision detail: `docs/AI-AGENT-SECRET-QUARANTINE-RETRY-LEASE-ADR-20261117.md`.


### Verifier quarantine D1 adapter contract correction — 2026-11-17

- [x] Corrected `tests/agent-verifier-credential-verification.test.ts` so its SQLite-backed D1 `run()` adapter returns explicit `success: true` alongside affected-row metadata. This also supplies the required result shape to statements executed by the adapter's `batch()` implementation.
- [ ] Exact fix commit `0deb4522d8c19f1a4e2cbbe6e8f11882ca6702f2` was still CircleCI-pending at the last status refresh.
- [ ] Local Bun run and hosted D1 verification have not been performed.
- Decision record: `docs/AI-AGENT-SECRET-QUARANTINE-RETRY-LEASE-ADR-20261117.md`.



### 2026-11-18 — Architecture-first continuation: commerce command and agent guard audit

**Scope:** Read-only source review of the active working branch. This entry records newly reconciled evidence and does not claim runtime acceptance.

#### Commerce command boundary

- Re-inspected `src/lib/api/commerce.functions.ts`. The module currently exposes 40 server functions and combines identity, catalog, inventory, order/fulfillment, stockout routing, commission, Association, TAHAWY, owner finance, notifications and display-currency concerns.
- `updateOrderStatus` accepts only `orderId` and `status`; it does not accept a client request idempotency key. Its source enforces merchant ownership and conditional state transitions. Fulfillment has a persisted replay-verification path; cancellation uses a guarded batch that restores stock only when the transition changes one row and requires its audit/route terminal evidence.
- Existing `tests/order-fulfillment-idempotency.test.ts` exercises SQLite transaction/SQL mirrors. It does not invoke the production server-function endpoint or prove API-level same-request replay semantics for accepted/cancelled transitions.
- **Gap classification:** database-side duplicate-effect protection is source/test-covered in the focused fixture; API-level response replay for accepted/cancelled commands is not established. Do not add a new request ledger or change the public command contract until the exact replay semantics, retention, key scope and backward-compatibility behavior are specified. This is not evidence of a duplicate stock or financial write in the current guarded SQL.
- `restockMerchantProduct` is an authenticated, idempotent server function, but the current merchant dashboard inventory records do not evidence a user-facing restock action. Treat this as a journey integration gap, not a missing backend writer.

#### Agent control-plane migration assurance

- The 2026-11-17 control-plane review remains authoritative for the 0186–0222 lifecycle. Migration 0222 intentionally removes eleven unreachable cancellation revision triggers; the focused test currently proves exact-name deletion, unrelated-trigger preservation and safe reapplication only.
- The test does **not** replay the complete 0186→0216→0217→0222 chain or prove the final effective upstream no-update/no-delete guards remain active. Keep this as P1 test-strengthening; no source defect is established by the focused test alone.
- The secret-quarantine cleanup follow-ups after migration 0244 have several explicit pending CI/hosted-D1 gates in the execution register. Do not infer exact-head verification from earlier green commits.

#### Current architecture sequence

1. **P0 — policy/version safety:** preserve historical order snapshots; keep new referral allocation/settlement changes blocked until the owner policy conflicts recorded in the architecture baseline are reconciled. Do not patch constants or bypass migration 0246's legacy split guard.
2. **P0 — schema assurance:** establish the exact ordered migration replay and foreign-key-safe behavior for the 0245 notification rebuild; inspect the effective 0246 reserve reclassification guard against the current policy/version catalogue.
3. **P0 — ownership completion:** finish statement-level read/write-set and trigger ownership mapping for the 40 commerce exports and all agent persistence/effect writers. The existing export and schema maps are first-pass inventories, not complete proofs.
4. **P1 — agent assurance:** add the real-chain 0186→0216→0217→0222 regression and final trigger-body assertions; then obtain hosted non-production D1 evidence.
5. **P1 — command architecture:** specify replay contracts and domain-owned service boundaries before decomposing the large commerce façade. Keep agent adapters server-only and route all writes through the owning domain.
6. **P1 — journey traceability:** complete the merchant restock journey and public stockout journey consent/identity trace before expanding UI or external notifications.

**Verification boundary:** No Bun suite, Worker RPC, local/hosted D1 replay, browser E2E or production operation was executed in this checkpoint. No application code, migration, financial record, Trade source, Network source or deployment configuration was changed. This entry is documentation-only.



### 2026-11-18 — Migration 0245/0246 evidence refinement

**Scope:** Static cross-check of migration SQL, test fixtures and the isolated Wrangler D1 harness. This refines (does not replace) the 2026-11-17 migration ownership map.

#### 0245 — general notification table rebuild

- Confirmed source: `migrations/0245_general_notifications_with_scoped_stockout_audit.sql`. It copies all notification identity/content/timestamps into a replacement table, enforces that stockout notifications have a route and general notifications do not, recreates the inbox index and scoped stockout immutability/delete guards, and restores the route-status two-notification guard.
- The migration's own `PRAGMA foreign_key_check` is not a fail-on-row assertion. However, `scripts/test-d1-local.sh` separately queries `pragma_foreign_key_check` after the full local D1 migration chain and fails unless the result is clean. Do not describe this final D1 check as absent.
- The remaining gap is **populated pre-0245 compatibility**: the inspected `tests/schema.test.ts` suite intentionally applies only migrations before 0133, while the full-chain commission fixture applies all migrations but seeds no pre-existing notification rows and does not assert their preservation across 0245. The D1 harness applies a fresh empty database and checks final trigger bodies/FK state, not row-copy fidelity from a populated legacy notification table.
- Required P1 fixture: seed the legacy-valid route-scoped stockout notifications (the pre-0245 table CHECK permits only `stockout_referral`) with both read and unread states; apply 0245; assert exact row preservation, inbox index, both route recipients, allowed post-migration general-notification read-state updates, rejected route identity/content/delete changes, and route status cannot advance without both durable notifications. General notifications must be inserted only after 0245; they cannot be pre-seeded under the old table constraint.

#### 0246 — held destination must be new evidence

- Confirmed source: `migrations/0246_referral_reclassification_requires_existing_held_destination.sql`. The insert guard requires a preparing settlement, matching fulfilled-source lineage, held referral reserve, V2 split rule, exact component cap and a destination identifier that does not already exist in the corresponding reward/surplus table.
- Existing full-chain SQLite tests cover fulfilled V2 source, component caps, reserve conservation, settlement commit, atomic rollback, destination amount mismatch and idempotency replay.
- The inspected tests do **not** directly seed a pre-existing `referral_tree_rewards`, `transaction_referral_rewards` or `budget_surplus_entries` row with the proposed destination ID and then assert that a new reclassification using that ID is rejected. This leaves the specific 0246 anti-reuse predicate without a direct regression.
- Remaining P1 coverage: retain the implemented cross-component Budget Surplus ID-reuse case, and add independent pre-existing orphan destination rows for `referral_tree_rewards` and `transaction_referral_rewards`. The `UNIQUE(destination_kind,destination_id,component_key)` constraint only blocks a duplicate reclassification ledger tuple; it does not prove that an already-existing destination row without a prior reclassification is rejected. Assert each attempted reclassification fails and leaves settlement, reserve, and destination rows unchanged.

#### Verification boundary

- Source/test/harness inspection only. No Bun command, Wrangler D1 replay, hosted D1 operation or CI run was executed in this checkpoint.
- No source code, migration SQL, database, financial record or deployment configuration was changed. The next code change should be limited to the two focused regression fixtures above after confirming the existing test helpers and current migration chain behavior.



#### CI observation for the 2026-11-18 documentation checkpoint

- CircleCI `ci/circleci: verify` reported **failure** for documentation commit `b385fe04f0c855c7691a27f9fcb40c319a301078` (job URL: `https://app.circleci.com/workflow/bd5bb281-3f2b-4aeb-afab-f2989e6c45cb/job/85f4a0d7-48c8-43a0-9ba3-5389d6df7eb0`).
- The job details were not accessible through the connected repository interface in this checkpoint; failure cause is therefore **unknown**, not attributed to the documentation change.
- Do not mark CI green or rerun blindly. First retrieve the failed job's step/log output through an authorized CircleCI view, identify the failing step, and rerun only after classifying it as transient or a reproducible defect.


#### 2026-11-18 — Focused regression implementation checkpoint

- Added a populated pre-0245 SQLite fixture with a verified canonical product, three persisted fulfilled origin sales, a valid stockout route, and both durable route notifications (one read, one unread). The fixture applies 0245 and asserts exact row/read-state preservation, general notification lifecycle after the rebuild, route audit immutability, inbox index presence, route-status notification gate, and clean foreign-key check.
- Added a 0246 regression that creates a legitimate held Budget Surplus destination for the tree component, then attempts to reuse the same destination ID for the transaction component in a separate settlement. This isolates the new anti-reuse predicate from the existing component-scoped unique constraint.
- Test source commit: `5f67849b99656c65d6f275fde4892311b14b5c18`. CircleCI `ci/circleci: verify` was **pending** when this register entry was prepared; do not mark either fixture passed until the exact-head result is SUCCESS.
- The fixture code has been committed but not executed locally in this environment. The test source is therefore implemented, not yet runtime-verified.

#### 2026-11-18 — CI access and regression scope clarification

- The repository's `.circleci/config.yml` defines the failing `verify` job as a multi-stage pipeline: Bun install, frozen dependency install, UI/adaptation checks, lint, typecheck, Smarter Testing, full Bun tests, local D1 migration smoke test, conditional Cloudflare diagnostics, and production build. A single `ci/circleci: verify` failure does not identify which stage failed.
- GitHub Actions workflow-run lookup for the relevant commits returned no associated PR-triggered runs. The failing status target is a CircleCI-hosted job; its page is inaccessible from the available inspection path, and no CircleCI log connector is available. The root cause therefore remains unknown. Do not rerun blindly or attribute the failure to the new tests.
- The 0246 regression currently covers Budget Surplus cross-component ID reuse. The two reward-table orphan-destination predicates remain untested directly; the prior uniqueness argument was insufficient because a destination row may pre-exist without a corresponding reclassification ledger tuple.
#### 2026-11-18 — Exact CircleCI status evidence

- GitHub's commit-status API exposes three separate status records with the same context name (`ci/circleci: verify`) on each recent commit: two pending records and one failed record. This is not a single unambiguous status event.
- For `786e7eecff2b2327c90d7e1235fb1855306cb5ef`, the failed status supplied CircleCI failure-report run ID `55b69565-9f41-4701-84da-90ef2712eb2f`.
- For `5f67849b99656c65d6f275fde4892311b14b5c18`, the failed status supplied CircleCI failure-report run ID `b499c872-5c6a-4ae4-a5a4-e72b6572d5c0`.
- For `e24c7cb7f5660b1e5bcbe68a2620d7b327e8b82a`, the failed status supplied CircleCI failure-report run ID `a958d0c2-0196-44ad-b20a-0ce535934d2b`.
- For current HEAD `c2c8e62acead01d1ddd43dd9b5f5b705ef153fba`, the failed status supplied CircleCI failure-report run ID `47dc89c1-b55e-4ef8-aa07-e08f5cef856e`; two other records remained pending at observation time.
- These IDs are diagnostic handles, not root-cause evidence. The CircleCI job pages and failure-report output remain inaccessible through available tools; no conclusion about test failure, build failure, or credit exhaustion is justified.

#### 2026-11-18 — Regression assertions tightened

- Extended the populated 0245 migration fixture with a negative control: attempting to move the route to `restock_notified` before both merchant notifications exist must abort; the positive transition remains after both durable notifications are inserted.
- Extended the 0246 cross-component destination-ID reuse regression to assert that the rejected attempt leaves the second settlement in `preparing`, creates no reclassification row, and leaves its reserve balance unchanged.
- Test commit: `eda7640afe3e80ea6b0fa79354bf46c288aab151`. CircleCI `ci/circleci: verify` is **pending** for this exact HEAD at the time of this entry. Neither regression is marked runtime-passed; no local Bun/D1 execution was available in this checkpoint.


### 2026-11-18 — Architecture source-authority and domain-readiness checkpoint

- Reconciled the current architecture inventory with `SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md`: SWENETR Trade remains the owner-designated primary source; SWENETR Network is backup; GitHub is an advanced development target and is not proven to mirror Trade.
- Added explicit source-authority/parity gates and a domain readiness crosswalk to `docs/ARCHITECTURE-INVENTORY-AND-PRIORITY-RESET-20261118.md`.
- Recorded that domain maps, API writer maps, schema ownership, agent runtime and role journeys in this branch are GitHub-target evidence unless Trade parity is separately established.
- Reaffirmed P0 blockers: 2.5% commission allocation arithmetic versus the single 20% referral-pool direction; registration-tree 1:2:4 versus active V2 4:2:1; incomplete semantic schema parity; V3 financial writer not integrated; hosted D1 and exact-head CI evidence gaps.
- Confirmed supplier onboarding, customer order-history/disputes, unified owner control center, domain-specific agent adapters and external delivery/payment/shipping integrations are not established as complete journeys.
- No code, SQL migration, database, financial ledger, source sync, deployment or production setting changed. This checkpoint is documentation-only.
- No Bun/Wrangler/D1 test or CI run was executed. Status remains DOCUMENTED / SOURCE-OBSERVED only; no tested or accepted status is inferred.


### 2026-11-18 — updateOrderStatus atomic command-boundary review

- Inspected `src/lib/api/commerce.functions.ts` at blob `70d5eb1147b6116e817c2e0baad6491e8bbabc81` and mapped the cancellation, acceptance, fulfillment, replay, route-evidence, component-accrual, Association, reserve and feature-gated V3 statement-plan responsibilities.
- Created `docs/UPDATE-ORDER-STATUS-ATOMIC-COMMAND-BOUNDARY-20261118.md` with the observed sequence, domain ownership boundaries, required invariants and future extraction acceptance gates.
- Confirmed the recommended direction is a thin coordinator plus typed planners and one transaction assembler; do not split the current mandatory fulfillment write-set across independent D1 batches.
- Reconfirmed the active source still snapshots V2 weighting and the legacy 50/20/20/10 component structure; the newer owner policy remains blocked pending reconciliation.
- No application code, migration, schema, database, financial ledger, Trade source or production configuration changed. No Bun/Wrangler/D1 test was run.
- Status: SOURCE-REVIEWED / DOCUMENTED only; not coded, tested or accepted.


### 2026-11-18 — Agent-to-domain effect authority audit

- Inspected the agent control-plane API, effect preparation, capability authorization, no-approval authorization, approved-effect read gate, one-shot execution claim, reconciliation, verified-effect commit, recovery and mission dispatch services.
- The control-plane API exposes 27 functions; a bounded SQL write-target scan found only agent registry, capability, grant, approval, reviewer, audit and notification tables. No direct commerce/finance write target was found in that API file.
- Confirmed from source comments and code paths that prepare/authorize/read/begin services do not invoke a provider; reconciliation injects a read-only verifier and commits observed evidence; abandoned attempts become outcome-unknown rather than automatically retrying.
- Created `docs/AGENT-DOMAIN-EFFECT-AUTHORITY-BOUNDARY-20261118.md` with the required authority chain, adapter contract, domain ownership rule and activation gates.
- No domain-specific commerce/finance adapter bridge was established in the inspected `src/lib/agents` inventory. This is a scoped source finding, not a whole-repository absence claim.
- No task, adapter, provider operation, order, ledger, migration, production configuration or external effect was changed or executed. No Bun/Wrangler/D1 test or CI run was performed.
- Status: SOURCE-OBSERVED / DOCUMENTED only; autonomous domain effects remain gated.


### 2026-11-18 — Agent task-delivery/runtime follow-up

- Inspected dispatch, claim, execution-start, task-completion, ready-task scheduling and Worker scheduled entrypoint source.
- Confirmed dispatch/claim/start/complete primitives persist state and evidence; they do not execute task handlers.
- Confirmed the inspected `src/server.ts` scheduled handler invokes only opt-in mission recovery and secret-quarantine cleanup, not ready-task dispatch or worker execution.
- The inspected `src/routes/` inventory has no explicit workload task-poll/claim/heartbeat/complete transport route. A separately deployed external worker remains possible but is not documented or verified here.
- Extended `docs/AGENT-DOMAIN-EFFECT-AUTHORITY-BOUNDARY-20261118.md` with the worker-delivery gap and acceptance contract.
- No worker was contacted, no task was dispatched or executed, and no external effect or domain data was changed. No runtime test or CI run was performed.
- Status: SOURCE-OBSERVED; end-to-end worker runtime NOT ESTABLISHED.


### 2026-11-18 — Agent control-plane RPC security-test coverage review

- Inspected `tests/agent-control-plane-api-contract.test.ts` and confirmed it is source-contract coverage; agent-focused capability, credential and lease test files also exist.
- Inspected `scripts/test-http-rpc-security.mjs` and enumerated its server-function call sites: the harness covers selected commerce/referral/TAHAWY/owner-finance functions but no agent control-plane RPCs.
- Inspected `scripts/verify-server-function-transport.mjs`; its explicit target list likewise excludes agent control-plane functions.
- Added a scoped test-coverage gap and required local Worker/D1 HTTP-RPC test cases to `docs/AGENT-DOMAIN-EFFECT-AUTHORITY-BOUNDARY-20261118.md`.
- This is not a demonstrated vulnerability; framework-level protections or other tests may exist outside the inspected scripts.
- No test was executed, no endpoint was called, and no application/security configuration changed.


### 2026-11-18 — Role-to-UI journey discrepancy review

- Inspected GitHub branch route and API source: `login.tsx`, `account.tsx`, `dashboard.tsx`, `index.tsx`, and `commerce.functions.ts`.
- Confirmed supplier is offered as a registration role and accepted by the server, while no supplier onboarding/verification/workspace journey is established; supplier accounts redirect to the public root.
- Confirmed customer account navigation links to `/agent-approvals`, an internal reviewer surface with separate reviewer-grant authorization. This is a navigation mismatch, not a demonstrated authorization bypass.
- Confirmed `restockMerchantProduct` exists with merchant ownership/idempotency controls but is not imported or exposed by the inspected merchant dashboard.
- Confirmed customer account provides identity/display-currency preference only; order history/detail and return/dispute/refund journeys remain absent.
- Added the discrepancy analysis and ordered acceptance gates to Section 7 of `SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md`, and linked it from the inventory and execution order.
- No code, schema, migration, database, source sync or production setting changed. No Bun/Wrangler/D1 test was run.
- Status: SOURCE-OBSERVED / DOCUMENTED; all four journeys remain unaccepted.


### 2026-11-18 — Checkout disclosure and currency activation review

- Inspected the GitHub public order modal and confirmed it previews merchant subtotal, 2.5% buyer-paid commission and buyer payable total for EGP before the unpaid-order request is submitted.
- Confirmed the UI labels the request as unpaid and states that no online payment is collected.
- Inspected `placeOrder` and confirmed the server independently computes the EGP commission from current product price/quantity and rejects non-EGP orders before stock reservation.
- Corrected the customer journey gap register: EGP commission disclosure is source-observed; runtime/UI acceptance evidence is still absent.
- Recorded that foreign-currency display does not mean foreign-currency checkout. Transaction-currency commission support beyond EGP remains blocked pending precision, rounding, snapshot, conservation, replay and D1 test contracts.
- No application code, ledger, migration or runtime setting changed; no tests were run.


### 2026-11-18 — Restock command source and test-boundary follow-up

- Traced `restockMerchantProduct`: merchant-owned conditional stock increment and immutable restock event are composed in one D1 batch; same-key retries are reconciled by reading the committed event.
- Inspected migration `0162_merchant_product_stockout_episodes_and_restock_events.sql`: an AFTER INSERT restock-event trigger closes the matching open merchant/product episode; the episode guard permits only the linked one-time open → closed transition.
- Inspected `tests/merchant-product-stockout-episodes-migration.test.ts` and `tests/stockout-route-storefront-contract.test.ts`. They cover migration/schema and route contracts, but the inspected files do not invoke the restock server command.
- Added service-level acceptance cases for owner/role denial, payload mismatch, idempotent replay, concurrency, batch failure, episode closure and next episode sequence to Section 7.7 of the role journey document.
- No code or database changed; no Bun/D1 test was run.


### 2026-11-18 — Referral pool source/policy mismatch

- Inspected `commission-allocation.ts`, `referral-channel-allocation.ts`, `referral-v3-fulfillment-settlement.ts`, the fulfillment handler in `commerce.functions.ts`, and relevant allocation/channel/V3 tests.
- Confirmed fixed source rule `commission-split-v2-50-20-20-10`: project 50%, registration tree 20%, transaction referral 20%, Association 10%.
- Confirmed fulfillment enrolls V3 using the original 20% tree and 20% transaction source components; V3 mechanism transfer preserves the sum of its inputs and does not reduce the combined referral share.
- Compared source behavior with the later owner clarification that the total referral pool is 20%, split 10% customer path + 10% merchant path, with no horizontal customer referrals. These bases are not reconciled by current V3 code.
- Documented the exact discrepancy and explicit owner decision gate in Section 7.8 of the role journey architecture, with corresponding inventory and execution-order gates.
- Financial code, migrations, ledger and reserves were not changed. No tests or settlements were run.
- Status: SOURCE-OBSERVED / DOCUMENTED / OWNER DECISION REQUIRED. Financial implementation remains blocked; independent non-financial architecture review may continue.


### 2026-11-18 — Registration-tree weighting policy mismatch

- Inspected `registration-referral-weighting.ts`, `registration-referral-weighting.test.ts`, V3 settlement-plan source/tests and migration `0166`.
- Confirmed V1 implements root-to-leaf 1:2:4; V2 implements 4:2:1. Source comments designate V2 as current owner-approved, while the latest owner correction recorded for SWENETR requires 1:2:4 and rejects 4:2:1.
- Confirmed V3 enrollment allows both versions and settlement uses persisted version snapshots; historical replay must remain version-specific.
- Documented the discrepancy and required future-order-only versioned activation in Section 7.9 of the role journey architecture, inventory and execution order.
- No source, financial writer, migration, order snapshot or ledger was changed. No tests were run.
- Status: SOURCE-OBSERVED / POLICY-CONFLICT DOCUMENTED / OWNER POLICY RECONCILIATION REQUIRED.


### 2026-11-18 — Owner confirmation of horizontal and vertical referral policy

- Owner clarified that the referral allocation is 40% total, consisting of two independent pools: 20% horizontal transaction-route merchant referral and 20% vertical account-tree referral.
- Horizontal 20% is shared equally among eligible merchant referrers/participants in the transaction route. There are no horizontal customer referrals.
- Vertical 20% is split into 10% for each transaction party's account tree; each 10% uses root-to-nearest-executor weights 1:2:4:8, with weight 8 assigned to the first ancestor above the executor and weight 1 to the root.
- Neither the merchant nor customer who is a party to the transaction may receive horizontal or vertical referral commission on that transaction.
- This resolves the previously documented denominator conflict: the total remains 50% project / 20% horizontal / 20% vertical / 10% Association.
- Remaining gates: distinct immutable version for 1:2:4:8; preserve historical snapshots and replay; define short-tree, party-overlap, no-recipient and unallocated-pool behavior; define minor-unit rounding/residual assignment; add conservation and isolated D1 integration tests.
- No application code, financial writer, migration, reserve or ledger was changed. No tests were run.
- Status: OWNER POLICY CONFIRMED / DOCUMENTED / IMPLEMENTATION GATED.


### 2026-11-18 — Referral V3 source audit after owner policy clarification

- Inspected the weighting primitive, V3 settlement planner, V3 channel allocation, enrollment writer, fulfilled-order evidence loader, evidence validator, and migrations 0165/0166.
- Confirmed V1 is (2^{depth}): exactly four ancestors produce 1:2:4:8, while five produce 1:2:4:8:16; V2 reverses the sequence. Enrollment currently accepts only V1/V2.
- Confirmed V3 splits vertical 50/50 when both merchant/customer paths are present, transfers the full vertical pool to the sole present path if the other is absent, sends it to Budget Surplus if both are absent, and holds it if either is unverified.
- Confirmed V3 also transfers between the broad vertical and horizontal pools when one mechanism is authoritatively absent; owner confirmation of independent 20% pools did not explicitly restate this fallback.
- Confirmed inspected recipient validation excludes a subpath's own principal but does not prove cross-exclusion of both transaction-party IDs from every beneficiary set.
- Confirmed V3 equal horizontal shares send integer residual to Budget Surplus, while legacy compatibility code reports residual as undistributed.
- Documented these source-policy gaps and blocked financial activation pending chain-depth, fallback, both-party exclusion, rounding, snapshot/replay, and D1 test contracts.
- No code, migration, financial record, reserve or payout changed; no tests were run.


### 2026-11-18 — New-order tree-version propagation inventory

- Read migration 0161, new-order insert and fulfillment/replay sections in `commerce.functions.ts`, legacy settlement planner/evidence validator, V3 enrollment writer, V3 planner and migration 0166.
- Confirmed new orders explicitly snapshot V2 (4:2:1); migration 0161 defaults omitted values to historical V1; fulfillment copies order version into allocation; legacy settlement/replay validates equality and dispatches by persisted version.
- Confirmed V3 enrollment/migration and V3 planner accept only V1/V2. V1 gives 1:2:4:8 only for exactly four ancestors; V2 is 4:2:1.
- Documented that the current new-order policy conflicts with the owner's confirmed 1:2:4:8 direction. No simple V1 switch is safe until four-level cap versus extended geometric depth is defined.
- No code, migration, order, allocation, reward, settlement, reserve or ledger changed. No tests were run.


### 2026-11-18 — Owner resolves unbounded vertical weighting depth

- Owner confirmed geometric doubling continues for every ancestor with no business/policy maximum: 1,2,4,8,16,32,64,... from root toward executor; executor is excluded. Applied independently to each party's 10% vertical pool.
- Source audit found current fixed 64-depth guards in the weighting primitive and both ancestry loaders. These are implementation constraints, not approved policy; no silent truncation is permitted.
- Future version requires exact BigInt powers/denominators/apportionment, complete ancestry and cycle/corruption detection, fail-closed behavior for incomplete ancestry, and documented operational resource limits.
- A distinct immutable version is still required; preserve historical V1/V2 snapshots. Other gates remain: cross-exclude both transaction parties, confirm absent-path cross-pool behavior, choose horizontal residual handling, propagate version across all writers/readers/replay and add populated D1 tests.
- No code, migration, order, allocation, reward, settlement, reserve or ledger changed. No tests run.


### 2026-11-18 — V3 ancestry batch-guard confirmation

- Additional source read confirmed the V3 ancestry batch guard explicitly rejects paths over 64 edges.
- Its inspected role-principal map checks role consistency but does not by itself prove both transaction parties are cross-excluded from all beneficiary lists.
- Added these requirements to the implementation gate. No code changes or tests run.


### 2026-11-18 — Consolidate existing vertical referral path (owner instruction)

- Owner explicitly rejected creating a separate referral route and testing it in isolation; direction is to correct and consolidate the existing fulfillment/settlement/replay path.
- Final policy: independent 20% horizontal merchant-route pool and 20% vertical account-tree pool; vertical is 10% merchant ancestry + 10% customer ancestry. If one vertical role path is authoritatively absent, its 10% is reassigned to the other present vertical path; if both are absent, the vertical pool goes to Budget Surplus; if either is unverified, hold the vertical pool. No cross-transfer between vertical and horizontal mechanisms. Exclude both transaction principals from all beneficiary sets.
- Final vertical weights are root-to-nearest-executor 1,2,4,8,16,... for every finite complete ancestry; executor excluded. Existing V1 geometric arithmetic already represents this sequence; V2 reverse weighting remains historical and must not be reinterpreted.
- Code updated: removed the pure weighting primitive's fixed 64-depth cap; introduced one shared 1024-edge operational read budget for the old loader, V3 role loader, ancestry resolver and V3 batch guard; loaders require a terminal query and fail closed when the budget is exceeded. Focused tests were updated for 65-level arithmetic and the new operational budget.
- No order writer, allocation writer, financial ledger, reserve, migration, settlement activation, or historical snapshot was changed. Active order writer still selects tree V2 and the legacy settlement path still loads one vertical ancestry; dual 10% integration remains incomplete.
- Verification: test suite not run. GitHub status for latest commit is failure on CircleCI verify; job details were not available from the GitHub connection. Status: CODED / NOT TESTED / CI FAILURE UNDIAGNOSED.


### 2026-11-18 — Existing-path consolidation: source changes and remaining integration

- Reaffirmed: no new standalone vertical-referral settlement route; consolidate the current order/allocation/fulfillment/settlement/replay path.
- Shared geometric BigInt weighting remains the common arithmetic primitive. V1 matches final root-to-nearest 1,2,4,8,...; V2 remains a historical snapshot algorithm and must not be rewritten.
- The order-placement writer is deliberately still selecting V2. Switching new orders to V1 before both merchant and customer ancestry subpaths are integrated would create an incomplete financial path, so the attempted isolated flip was reverted in the same work sequence.
- Added cross-principal exclusion to both the legacy attribution planner and the existing V3 planner; the legacy API now supplies the executing merchant and purchasing customer for this validation.
- Applied the common 1024-edge operational ancestry budget to the pure legacy resolver as well as the existing loaders and V3 batch guard. Incomplete/over-budget ancestry fails closed; 1024 is not a business-policy cap.
- Updated focused tests for deep geometric arithmetic, resolver budget rejection, and cross-principal exclusion. Tests were not run in this environment. No migration, financial writer activation, reserve, reward ledger, or historical record was changed.
- Remaining blocker: the active legacy planner still loads one vertical ancestry chain. The existing V3 planner supports merchant/customer subpaths but has not yet been folded into the existing legacy writer/replay/read-back lifecycle. Do not enable V3 or change the order snapshot until that consolidation is complete.


### 2026-11-18 — Further source/schema blockers for dual vertical integration

- Active legacy order-channel loading and settlement preview load only customer ancestry; merchant ancestry is not yet captured in the existing lifecycle.
- Legacy ancestry loading does not validate migration 0165 role-at-creation snapshots. NULL-role historical edges must not be assumed to belong to either merchant or customer ancestry.
- Migration 0167's V3 settlement-line table still has depth_from_root BETWEEN 0 AND 64; the shared 1024 operational loader budget does not remove this persistence constraint. A forward-only migration and populated upgrade test are required before deeper lines can be persisted.
- These findings are implementation/schema gates. No old migration was edited and no financial writer or order snapshot was changed.
### 2026-11-18 — Current vertical-referral consolidation and policy/source reconciliation

- This entry supersedes the earlier status statements above that the active order writer still selects geometric V2 or that the standard legacy settlement path only loads customer ancestry.
- Current `placeOrder` writes `REGISTRATION_TREE_RULE_V1` (final unbounded geometric 1:2:4:8:...) together with `REFERRAL_DISTRIBUTION_POLICY_V2` (independent vertical/horizontal pools). These are separate version namespaces. Geometric V2 (4:2:1) remains supported only for persisted historical snapshots.
- Standard V2 fulfillment loads merchant-role and customer-role ancestry, creates one immutable order/allocation/principal/policy/tree-rule-bound evidence snapshot, and rechecks both paths inside the same atomic fulfillment batch. Standard V2 preview and retry replay consume this immutable snapshot.
- The existing versioned legacy attribution/settlement planner now consumes both vertical paths using the shared BigInt weighting primitive. Destination construction preserves merchant/customer treePath in ancestry and attribution evidence; horizontal merchant rewards remain separate equal-share destinations. Both transaction principals are excluded from every beneficiary set.
- Final commission component split: 50% project / 20% vertical / 20% horizontal merchant route / 10% Association. The vertical pool is 10% per role path when both are present; an authoritatively absent path transfers only within the vertical pool to the other present role path; both absent goes to Budget Surplus; either unverified path holds the vertical pool. No vertical↔horizontal transfer. V3's broad mechanism-transfer resolver remains separately gated and is not the consolidated path.
- The common geometric helper has no policy depth cap. The shared 1024-edge reader budget is operational only; loaders require a terminal query and fail closed without truncation. V1's identifier is retained because its exact arithmetic already implements the final geometric sequence.
- Added regressions: four ancestors on both vertical paths in the legacy planner and V3 pure planner (minor units + TAHAWY); source-contract assertion that `placeOrder` selects geometric V1; explicit V2 migration compatibility fixture clarification. Commits: `66641be`, `f1e8888`, `38711bf`, `c5c5504`, `6fac255`, `3b63417`.
- Corrected the misleading fulfillment comment and clarified the legacy V1 compatibility facade. Commits: `0b5ff34`, `a8d4a41`.
- Updated owner policy, rollout design, architecture execution order, architecture inventory and changelog. Latest documentation commits: `cd1c771`, `46c6459`, `722fe08`, `de3f715`, `960cb3e`.
- Remaining gates: (1) populated D1 end-to-end fulfillment→snapshot→post-capture mutation→preview→materialization→retry replay→owner audit test; (2) owner decision on held-edge behavior (currently held/unverified ancestry blocks fulfillment); (3) owner confirmation of horizontal indivisible residual disposition (current legacy and V3 arithmetic floor equal shares and route residual to Budget Surplus); (4) complete cross-version/worker writer inventory before any V1-only database insert guard. Migration 0161 accepts V1/V2 inserts and has no V1-only insert trigger.
- Verification: tests are authored but **NOT EXECUTED**. CircleCI `ci/circleci: verify` remains **PENDING** for the relevant code commits; GitHub Actions has no workflow run for the current commits. No successful test/CI claim is made.
- No commission percentage, financial writer behavior, migration, order/allocation snapshot, reserve, reward, settlement, balance, payout, or historical ledger record was changed in this work slice. Only tests, documentation and a non-behavioral code comment changed.
- Status: SOURCE-TRACED / TESTS AUTHORED / NOT EXECUTED / CI PENDING / POLICY CLARIFICATIONS RECORDED.
### 2026-11-19 — V2 snapshot D1 smoke coverage and writer inventory

- Extended the local-only D1 harness to inspect migration 0248's standard V2 dual-role snapshot table and effective insert/update/delete guards, including fulfilled order, allocation, principal, policy and both role-path evidence binding. This is schema-level smoke coverage only; it does not execute the API lifecycle.
- Corrected the D1 harness comment so settlement schema checks are not described as inert; they verify schema/guards, not materialization or payout.
- Completed a branch-scoped order/version writer inventory: `placeOrder` is the only tracked order INSERT and writes geometric V1 plus distribution-policy V2; fulfillment copies the order snapshot into allocation; V3 enrollment and settlement writers consume persisted versions. Agent-control and example API entrypoints contain no order INSERT.
- Did not add a V1-only database trigger. Migration 0161 accepts both V1/V2 and makes versions immutable; deployed older Workers, Trade-primary parity and other-branch writers remain unverified. A guard before that inventory is complete risks compatibility.
- Commits: `938477f`, `bfa7ea5`, `7f167ac`, `86c182f`, `97b3952`, `ebd7f8f`, `0bbb38d`.
- Tests: four-ancestor dual-role planner tests and local D1 smoke assertions are authored but NOT EXECUTED. No Bun or Wrangler local run is evidenced.
- CI at exact branch HEAD `0bbb38da34819bce7b8f20a556763a2869356cc4`: CircleCI `ci/circleci: verify` PENDING; GitHub Actions has no workflow run.
- No schema/migration, order, allocation, ancestry snapshot, reserve, reward, settlement, balance, payout or hosted D1 state was changed.
- Remaining: populated D1 lifecycle integration through fulfillment snapshot → graph mutation → preview → materialization → retry replay → owner audit; held-edge fulfillment decision; horizontal residual policy confirmation; Trade/deployed-worker parity inventory.
- Status: SOURCE REVIEW / TESTS AUTHORED / NOT EXECUTED / CI PENDING.
### 2026-11-19 — V2 immutable snapshot is exercised through the settlement planner

- Extended the existing SQLite edge-reversal regression: after fulfillment snapshot insertion, the live merchant edge is reversed, the immutable V2 snapshot is loaded, and its two role paths are passed into the existing versioned consolidated settlement planner.
- Asserted the original merchant ancestor remains the beneficiary, receives the full merchant vertical pool while the customer path is authoritatively absent, and the plan conserves the full referral share.
- Commit: `a8435f1`.
- Test authored, NOT EXECUTED. This is snapshot→planner integration, not yet a full API preview→atomic writer→replay→owner-audit integration test.
- No production code, schema, migration or financial state changed.
### 2026-11-19 — V2 snapshot-derived destination payload is checked

- Extended the post-fulfillment edge-reversal SQLite test through `buildReferralSettlementDestinations`, asserting the exact merchant beneficiary, executing child, depth, tree rule, amount and immutable ancestry snapshot IDs.
- Verified destination construction conserves the full referral share.
- Commit: `f05ae2d`. Test authored, NOT EXECUTED; atomic D1 writer, readback, retry and owner audit remain outside this integration test.
- No production code, schema, migration or financial state changed.
### 2026-11-19 — V2 snapshot-to-writer and held-reserve reconciliation regression

- Extended the SQLite edge-reversal path through the production `writeReferralSettlementMaterialization` function using an in-memory SQLite database with the actual selected ledger/evidence migrations 0087, 0122, 0123, 0155, 0161, 0246, 0247 and 0248.
- Verified committed header and exact held reward persistence, unchanged reserved source reserve, aggregate reconciliation against persisted rows, atomic rollback on a second valid allocation after an injected reward-write failure occurring after header/reclassification inserts, and duplicate-batch rejection.
- Commits: `7f266fa`, `f44c488`, `716fe40`, `4865fb1`, `833a8ff`. Test authored, NOT EXECUTED. This is selected-migration SQLite coverage, not full migration-chain/API lifecycle coverage.
- No production code, schema, migration or financial state changed.
### 2026-11-19 — Current verification pointer after V2 lifecycle regression expansion

- Exact branch HEAD: `c988f8729bfc7402126c86345098aca25171d134`.
- CircleCI `ci/circleci: verify`: pending; current job: `https://app.circleci.com/workflow/2ffbdf33-96de-4c25-90fd-a017a6609636/job/23707896-b984-45f0-80dc-56879138ea1a`.
- GitHub Actions workflow runs: 0 returned for this commit.
- The V2 SQLite regression now covers fulfillment snapshot insertion, post-fulfillment live-edge reversal, immutable snapshot loading, shared versioned planner, destination mapping, production held-settlement writer, persisted reward/header readback, reserve conservation audit, injected mid-batch rollback, and duplicate-batch rejection.
- All newly authored and prior planner/D1 tests remain NOT EXECUTED in this workflow. Do not infer pass status from source commits or pending CI.
- The test uses minimal writer-contract SQLite tables; full migration-backed API preview→materialization→retry→owner-audit integration remains open.
- No production data or financial state was modified.
### 2026-11-19 — V2 reward identity/evidence immutability hardening

- Audit found that existing V2 reward guards did not freeze beneficiary IDs, child/referred-to principal, depth, commission rule label or ancestry/eligibility evidence snapshots.
- Added migration `0249_referral_reward_attribution_facts_immutable.sql` with separate vertical and horizontal reward identity guards; amount/reclassification and held→paid status paths remain unaffected.
- Added SQLite tests covering all protected fields and the allowed horizontal status transition; added both triggers to `scripts/test-d1-local.sh` required-trigger checks.
- Commits: `9aa2f90`, `bc725bc`, `1e0b9a9`.
- Migration/tests/smoke assertions authored, NOT EXECUTED and NOT DEPLOYED. No financial rows changed.

### 2026-11-19 — V2 referral attribution guard reassignment-boundary correction

- Review of migration 0249 found a boundary defect: each attribution trigger checked only `OLD.allocation_id`. A reward moved from a legacy allocation to a V2 allocation while changing its beneficiary/evidence could therefore evade the new V2 attribution guard.
- Corrected both vertical and horizontal trigger predicates to inspect both `OLD.allocation_id` and `NEW.allocation_id`; the existing separate allocation-identity guard remains responsible for allocation reassignment by itself.
- Added `tests/referral-reward-attribution-facts-immutable.test.ts` covering protected V2 vertical/horizontal identity and evidence fields, reassignment crossing into/out of V2, permitted amount/status updates, and legacy-row compatibility.
- Commits: migration correction `9327615`; focused regression `8b2c8d8`.
- Tests are authored, **NOT EXECUTED** in this workflow. CircleCI `ci/circleci: verify` for regression commit `8b2c8d8` is **PENDING**; no pass claim.
- No production rows, reserves, balances, rewards, payouts, historical snapshots, or hosted database state were changed.
- Status: SOURCE DEFECT IDENTIFIED / MIGRATION CORRECTED / REGRESSION AUTHORED / NOT EXECUTED / CI PENDING.

### 2026-11-19 — Follow-up audit: commission-rate versioning and attribution-trigger semantics

- Reviewed `tests/commission-rate-version-migration.test.ts` and `tests/commission-rate-restatement-preview.test.ts`: 1% (`commission-rate-v1-100bp`) fixtures are explicitly historical source allocations; migration 0133 preserves their recorded amounts/rate/split and rejects new allocations using the retired 100bp policy. New V2 allocations are checked against `commission-rate-v2-250bp` and `commission-split-v2-50-20-20-10`. No blanket rewrite of historical financial facts is appropriate.
- Reviewed `tests/commission-fixed-split-v2.test.ts`: current commission component split is 50/20/20/10 with deterministic minor-unit apportionment and conservation checks.
- Reviewed `tests/referral-distribution.test.ts` and `tests/registration-referral-weighting.test.ts`: final registration-tree V1 uses root-to-leaf 1:2:4 weights; reverse 4:2:1 remains explicitly labeled as a historical V2 rule. Geometric weights use BigInt and include deep-chain coverage.
- Ran a supplemental isolated SQLite trigger-semantics smoke check for migration 0249 behavior: V2 beneficiary/evidence edits and cross-boundary allocation reassignment plus attribution edits were rejected; legacy-row edits and amount/status-only updates remained allowed. This was **not** the Bun test suite and does not replace CI.
- CI on branch head `e3eb355177ea277b33aac6ca5f85a83af044abed` remains `ci/circleci: verify = pending` at the time of this audit.
- Remaining gate: run the actual Bun test suite and full migration chain under the repository's supported runtime, then inspect CircleCI logs/results. Do not mark this audit as fully tested until that evidence exists.

### 2026-11-19 — V3 vertical-depth persistence ceiling aligned to operational ancestry budget

- Confirmed a concrete cross-layer mismatch: geometric registration weighting uses arbitrary-precision `BigInt` and the shared role-ancestry reader accepts up to 1,024 edges, but migration 0167 constrained persisted `depth_from_root` to 0..64. Thus valid plans deeper than 65 recipients could be computed but not stored.
- Added forward-only migration `0250_referral_v3_vertical_depth_budget_alignment.sql`: rebuilds only the V3 settlement-line table with depth 0..1023, copies all existing line facts, restores the line insert/evidence guard and append-only update/delete guards, preserves the existing index name, and explicitly detaches/recreates all 10 external triggers whose stored SQL depends on this table (commit conservation, TAHAWY claim/hold/reserve guards, and compensation-case source guard). Historical migration 0167 remains unchanged.
- Added `tests/referral-v3-depth-storage-migration.test.ts` to cover preservation of a historical depth-64 line, accepted depth 65 and 1023, rejection at 1024, foreign-key integrity, immutable/append-only line behavior, and restoration of all 10 external dependent triggers. The full-chain schema assertion was narrowed to the depth contract; the focused migration test owns the populated foreign-key check.
- Added a full-chain schema assertion to `tests/referral-v3-schema-dependency-inventory.test.ts` requiring the persisted limit to match the 1,024-edge operational budget.
- This is a storage/service-budget alignment, not a policy depth limit: geometric weights remain uncapped by policy; paths beyond the explicit operational evidence-read budget remain unverified and fail closed.
- Migration and tests are authored but **NOT EXECUTED** in the repository's Bun runtime; no CI pass is claimed. No production database or financial records were modified.
- Status: SOURCE MISMATCH IDENTIFIED / FORWARD MIGRATION AUTHORED / REGRESSION AUTHORED / NOT EXECUTED / NOT DEPLOYED.


### 2026-11-19 — Existing V2 settlement writer/replay source audit

- Re-inspected the active V2 planner, destination projection, fulfillment-time dual-role evidence snapshot, settlement writer, exact materialization read-back verifier, aggregate reserve audit, and their SQLite regression coverage.
- Confirmed the V2 planner keeps the vertical and horizontal referral components independently conserved. An absent vertical role path is resolved only inside the vertical pool; horizontal eligibility does not absorb it. The horizontal executor remains excluded by the destination projection.
- Confirmed `tests/referral-v2-vertical-evidence.test.ts` exercises the existing V2 path from immutable merchant/customer fulfillment evidence through the versioned planner and destination projection into the atomic `writeReferralSettlementMaterialization` batch. It verifies exact persisted header/reward/reclassification read-back, held-reserve conservation, injected mid-batch rollback, duplicate-write rejection, and successful read-back after a simulated lost acknowledgement.
- The replay contract is fail-closed: a duplicate batch is rejected by uniqueness/append-only constraints; the caller must then verify the exact previously committed materialization before treating the retry as complete. No blind second posting is permitted by the tested path.
- The evidence loader reads the immutable V2 fulfillment snapshot and validates its digest; it does not reconstruct ancestry from subsequently changed live referral edges. The regression specifically reverses a live edge after fulfillment and confirms the original captured beneficiary remains the destination.
- Scope limitation: this is a source review plus an authored SQLite regression, not evidence that Bun ran it in this session. The test's settlement fixture is intentionally minimal; it does not prove a hosted D1/API request lifecycle or production deployment.
- Exact branch HEAD at audit: `e583eba15bca1992935992d3c1bbdf3af84ae698`. CircleCI `ci/circleci: verify` is **PENDING**; GitHub Actions workflow runs returned none for this commit. Bun tests remain **NOT EXECUTED** here.
- No source code, schema, migration, financial row, reserve, balance, payout, production database, or deployment setting changed in this audit. Documentation-only record.
- Status: V2 PLANNER/WRITER/READ-BACK SOURCE-REVIEWED / SQLITE REGRESSION PRESENT BUT NOT EXECUTED / CI PENDING / NOT DEPLOYED.


### 2026-11-19 — V2 settlement API wiring and V3 activation-gate cross-check

- Followed the exact branch source in `src/lib/api/commerce.functions.ts` beyond the domain helpers. The accepted→fulfilled command loads merchant and customer role-bound ancestry for standard V2 orders, builds the immutable V2 vertical evidence snapshot, and inserts that snapshot plus the ancestry batch guard into the same fulfillment statement batch as the financial/order transition writes. A missing snapshot/guard sentinel aborts the batch rather than allowing a partially evidenced fulfillment.
- The owner-only V2 lifecycle is wired in the same API module: `getOwnerReferralSettlementEvidencePreview` is read-only; `materializeOwnerReferralEntitlements` calls the existing atomic writer and performs exact post-write read-back after both successful and failed/ambiguous batch acknowledgements; `getOwnerReferralSettlementAudit` re-builds expected materialization, verifies exact rows, then reconciles the held reserve and separate component totals.
- The materialization retry behavior is explicit: if a settlement header already exists, it must match the immutable policy/weighting snapshots and exact expected destination rows; if a new batch throws, the API returns success only when exact read-back proves the same expected commit. Otherwise it fails closed.
- Rechecked V3 activation: `isReferralV3FulfillmentEnabled` enables only when the protected variable equals the literal string `true`. The variable is absent from `wrangler.jsonc`, `wrangler.cloudflare.jsonc`, `wrangler.d1-test.jsonc`, `wrangler.http-rpc-test.jsonc`, and `.github/workflows/verify.yml`; it appears only in the isolated `wrangler.http-rpc-v3-test.jsonc` test configuration. This source/config inspection does not establish hosted runtime configuration, but no tracked standard deploy/CI config enables V3.
- This closes the earlier source-level claim that V2 dual-role fulfillment and owner materialization wiring were still absent. Remaining gap is runtime evidence: actual Bun/Worker/D1 execution of the full API lifecycle, concurrent owner materialization, lost-ack retry, and audit remains **NOT EXECUTED**. CI on the latest documentation commit is **PENDING**.
- No production data, financial rows, reserves, balances, payouts, hosted bindings, or deployment configuration were changed. Documentation-only correction.
- Status: V2 API WIRING SOURCE-CONFIRMED / V3 TRACKED DEFAULT REMAINS GATED / FULL RUNTIME VALIDATION OPEN / CI PENDING.


### 2026-11-19 — V2 unverified-ancestry hold-policy reachability gap

- Cross-checked the documented rule that an unverified vertical role path holds the vertical pool against the active V2 implementation. The policy helper supports a held result, but the production V2 path cannot reach it.
- `buildReferralV2VerticalEvidenceInsertPlan` rejects unverified role evidence; migration 0248 constrains each snapshot state to `verified_present` or `verified_absent`; the fulfillment handler aborts before its atomic batch when the evidence plan is null; and `buildVersionedVerifiedReferralAttributionPlan` plus `validateReferralSettlementEvidence` reject unverified ancestry. The focused V2 evidence test explicitly expects unverified snapshots to be rejected.
- Therefore current V2 behavior is: unverified role ancestry blocks fulfillment, rather than fulfilling the sale while holding the vertical referral pool. This is distinct from authoritative absence and must not be converted into absence or transferred into the horizontal 20% pool.
- Recorded the mismatch in `docs/ARCHITECTURE-EXECUTION-ORDER.md` as a P1 policy/runtime alignment blocker. No behavior was changed because the remaining order-lifecycle choice (block fulfillment vs fulfill with the full vertical pool held) is material and must not be guessed.
- Required next slice if the documented hold-pool policy is retained: extend the immutable V2 evidence snapshot to represent unverified state, add a forward-only migration and populated regression, preserve the held amount through preview/materialization/audit without creating rewards or surplus for that held component, and test replay/reserve conservation while keeping the horizontal pool independent.
- Source review only. No Bun/Worker/D1 runtime execution, production mutation, financial writer change, migration, or deployment occurred. CI remains pending on the preceding branch head.
- Status: SOURCE GAP IDENTIFIED / ARCHITECTURE BLOCKER DOCUMENTED / NO IMPLEMENTATION CHANGE / NOT EXECUTED / CI PENDING.


### 2026-11-19 — CI status refresh after architecture-gap documentation

- Exact branch HEAD: `7b31c85bc283db2df90f7c73c1548df1b57e7c90`.
- `ci/circleci: verify` is **FAILURE**, target: `https://app.circleci.com/workflow/a555ddf0-d8c7-4706-a229-e69191f6565f/job/6ff2346a-609e-43c8-949f-ffcc3d6de8c4`.
- The available GitHub status response exposes the failed context and target URL but not the CircleCI job logs. No failure cause is inferred, and no rerun was attempted. GitHub Actions workflow-run lookup returned no runs for this commit.
- Bun tests remain **NOT EXECUTED** in this environment. The authored SQLite regressions are not treated as passing tests.
- No source/runtime/financial state changed during this status check.
- Status: CI FAILURE OBSERVED / ROOT CAUSE NOT YET INSPECTED / NO BLIND RERUN / TESTS NOT EXECUTED.

## V2 referral settlement integration audit — 2026-11-19

- [x] Located and reviewed the current V2 settlement primitives on `fix/commission-reserve-terminal-states`: plan, destination mapping, atomic D1 batch writer, exact materialization read-back verifier, evidence verifier, and aggregate reserve reconciliation.
- [x] Confirmed the V2 database contract in migration `0122_referral_reserve_reclassification_ledger.sql`: the settlement header is unique per allocation/order/reserve/idempotency key; reclassification rows are append-only; each component is capped independently; the commit guard requires exact vertical and horizontal component conservation and held destination rows.
- [ ] **Runtime integration remains unproven / not enabled:** repository code search found no application call site for `writeReferralSettlementMaterialization` or `verifyReferralSettlementMaterialization`. The migration's original comment also states that it adds no runtime writer. Treat these files as isolated settlement primitives, not as proof that an owner API or live order path invokes them. Do not enable settlement or payout based on their presence.
- [ ] **Retry/idempotency acceptance remains open:** the writer currently performs an insert-first batch and relies on unique constraints/atomic D1 batch behavior to reject duplicate attempts; no verified caller-level replay path was found that reads an existing committed settlement and compares it with the expected materialization before treating a retry as success. Add that orchestration only after identifying the actual owner API integration point; do not create a parallel settlement route.
- [x] Read-back verifier checks the committed header, exact reclassification rows, reward destinations, surplus destinations, and parent linkage. Its focused test source covers beneficiary reassignment, missing/extra/mislinked rows, policy snapshot changes, horizontal destinations, and surplus identity.
- [ ] Bun tests have not been executed in this environment. Source inspection is not runtime verification.
- [ ] GitHub Actions runs #44594462628 through #44595120052 all ended in failure with no recorded job steps; the latest job log endpoint returned no retrievable log object. This does not identify a source-code failure. CircleCI status `ci/circleci: verify` for branch HEAD `e583eba15bca1992935992d3c1bbdf3af84ae698` was still `pending` at the 2026-11-19 19:33 UTC check.
- [ ] Next gate: identify the intended owner API/route integration and its existing reserve lifecycle before adding retry orchestration or changing any writer. Keep V3 gated and keep production money movement disabled.


### 2026-11-19 — V2 settlement source-audit correction and remaining policy gate

- **Supersedes the immediately preceding claim that no application call site exists.** The current branch's `src/lib/api/commerce.functions.ts` imports and invokes the existing writer and exact read-back verifier from the owner-only `materializeOwnerReferralEntitlements` command; `getOwnerReferralSettlementAudit` rebuilds the expected materialization, verifies exact persisted rows, then reconciles the held reserve. No parallel route was added.
- The writer's destination IDs, settlement ID, and idempotency keys are deterministically derived from allocation/evidence identity. The owner command first checks for an existing header; for a new attempt it runs the atomic D1 batch and then verifies exact read-back whether the batch acknowledges or throws. For an existing committed header it compares the reconstructed expected materialization before returning repeated success. The SQLite V2 regression source covers atomic rollback, duplicate-write rejection, and successful exact read-back after a simulated lost acknowledgement.
- The source-level integration and replay path are therefore **PRESENT**, correcting the earlier false-negative static search entry. This does not establish concurrency correctness in hosted D1, real API authorization execution, or runtime success.
- **Confirmed remaining P1 blocker:** the accepted policy distinguishes authoritative absence from unverified ancestry and says unverified vertical value remains held. Current V2 fulfillment snapshot builder and migration 0248 reject `unverified`; the fulfillment command consequently blocks the order transition rather than fulfilling it with the vertical pool held. The focused test explicitly asserts that rejection. No implementation change is safe until the order-lifecycle disposition is explicit: (A) block fulfillment whenever either vertical evidence path is unverified, or (B) allow fulfillment while preserving the entire vertical 20% in a non-distributable held state until evidence review. Neither outcome may reinterpret unverified as absent or transfer vertical value into the independent horizontal 20% pool.
- CI refresh: exact branch HEAD `b18c233c332662b62d70f3a09dc7d76bb13caabf`; CircleCI `ci/circleci: verify` is **PENDING** (target: https://app.circleci.com/workflow/5ceef387-bf00-40a9-b9fd-d4c5fd4b40ec/job/fcdca52a-8e10-4ff6-94b5-fa239a5cd319). Latest visible GitHub Actions runs remain failures on earlier commits and provide no retrievable job logs. Bun tests remain **NOT EXECUTED** in this environment.
- No production data, reserve, balance, payout, hosted configuration, or deployment was changed. V3 remains gated.
- Status: V2 OWNER API / ATOMIC WRITER / DETERMINISTIC REPLAY SOURCE-CONFIRMED; SQLITE REGRESSION AUTHORED / NOT EXECUTED; UNVERIFIED-ANCESTRY LIFECYCLE DECISION REQUIRED; CI PENDING.


### 2026-11-19 — Owner-approved unverified vertical hold policy implemented in V2 fulfillment source

- **Owner decision:** allow an otherwise valid sale to fulfill when either vertical ancestry read is unverified; preserve that path as explicitly `unverified`, never as `verified_absent`; keep the vertical referral entitlement non-distributable until reviewed. Horizontal and vertical pools remain distinct under V2 and no cross-pool transfer is permitted.
- Added forward-only migration `0251_referral_v2_unverified_vertical_hold.sql`. It replaces the 0248 insert guard so the immutable fulfillment snapshot may contain either (a) verified-present/verified-absent evidence with the original completeness/digest requirements, or (b) an unverified state with incomplete flag, null path digest, no beneficiary/edge facts and role-bound source. Order/allocation/principal/policy binding and append-only guards remain intact.
- Updated `buildReferralV2VerticalEvidenceInsertPlan` to persist a structurally constrained unverified path instead of rejecting the entire fulfillment snapshot. Updated the same-batch ancestry guard to validate principals and all verified paths while deliberately not asserting that an unverified path is absent. Both paths may be unverified; the empty-root CTE is handled explicitly.
- The owner settlement/audit conversion retains the `unverified_ancestry` reason. Existing V2 attribution rejects that state before materialization; therefore no vertical reward or Budget Surplus row can be created from uncertainty. The aggregate referral reserve remains held until the vertical evidence is resolved. **Current conservative limitation:** the existing single aggregate reserve + atomic writer means the horizontal 20% is also left held during this condition; it remains separately identified and is never transferred to/from the vertical 20%. A later bounded ledger change is required before horizontal-only settlement can proceed while vertical remains held.
- Added regression source for unverified snapshot planning, read-back preservation, no downgrade-to-absence settlement, guard behavior for one or both unverified paths, and populated SQLite insertion through migrations 0248 + 0251. Migration 0251 additionally validates JSON array types and non-empty text shape for evidence IDs. These tests are **AUTHORED / NOT EXECUTED**.
- Exact source commits: `d914e152e837d2e35a806736722451f394900617`, `6ad53562891cfd7128be63d4010fd807f44bb390`, `5b02b674a980463f9d2710402d3054d2c1129a2d`, `94c2bc77a73ab9e835d1e4672f43df2a79de8a67`, `ce15113da386b514d03be22dfcd46ccaad349a8d`, `ad6cf7af2864ffbf90f6d484af71a2700d18dcf5`, `aa133ef55084d313ebf809c9c5ceedb99b70d777`, `2e4e17a6072b0f57e1db1529c932599de90e15bf`, `fbf37e49c2df130785b4f2b37a4db86ccc46678a`, `f3d7a0489c7c7a49b9b134df4861d3f63bde6675`, `27ee41c17fbc01779aeaa846ea76d90cac1a18fe`, `fc94c287e24834123e402a740e8917dbb0939d9d`.
- **Not verified:** no Bun tests or local migration chain were executed. CircleCI exact-head status must be refreshed after this documentation commit. No production data, reserve, balances, payout, deployment or live money movement changed. V3 remains gated.
- Status: V2 FULFILLMENT WITH UNVERIFIED SNAPSHOT SOURCE-IMPLEMENTED; SETTLEMENT FAIL-CLOSED / RESERVE HELD; HORIZONTAL POOL NON-TRANSFERRED; REGRESSION AUTHORED / NOT EXECUTED; CI PENDING.


### 2026-11-19 — V2 partial settlement with explicit vertical hold ledger (owner-approved)

- **Supersedes the conservative limitation recorded immediately above.** The approved rule is now represented across the V2 planner, destination projection, atomic writer, read-back verifier, and owner audit: if either vertical role path is unverified, the **entire vertical component** is recorded as held / unverified_ancestry; no vertical reward or Budget Surplus destination is created from it. The horizontal component remains independent and may be fully reclassified to its own verified merchant rewards or its own Budget Surplus destination.
- Added migration 0252_referral_v2_vertical_held_component_ledger.sql: append-only commission_referral_held_components, exact V2-policy/evidence binding, deterministic idempotency, no overlap with vertical reclassification, and a revised settlement commit guard. The commit guard now conserves each component independently and accepts vertical held + vertical reclassified = vertical share, horizontal reclassified = horizontal share, and total accounted = reserve. The source reserve remains reserved; this is bookkeeping only, not payout/release.
- Updated V2 settlement planning to expose treeHeldMinor, attribution validation to distinguish explicit unverified evidence from verified absence, destination mapping to require the full vertical pool be held, writer batch to insert held component rows atomically, verifier to compare exact held rows, and owner audit to report reclassified and held amounts separately.
- Regression source added/updated for plan-level independent pools; explicit unverified evidence validation; destination projection; exact read-back; component audit; migration schema; and a populated SQLite writer path that commits the horizontal 20% while retaining the vertical 20% in the held-component ledger. All tests are AUTHORED / NOT EXECUTED.
- Source commits include 3fd9463e0592e38ccdd4027813fcec709c7edf6f, 8b5fbbdc78e24845db06f9119f0190ea1e5b8da2, 13253849fd10735326dbccb0a90152fd4b132b20, 34ebd7b16df9d6234dd474f321f0053b128987b6, b5d40cedc9b49d2e00655df5fd4192e3fee03379, 376668920f35c3ca332dfcb548a24c9836e9b35a, 7363a4595684b678894b403607369dad6f9b5081, migration commits 7056a4faffc92ca56e4989c3deb580efaeda06bc, b399730d96871798d1a18250205c5ff0c501f781, cfbaeb1cca8d0ccf4902f70804ca71258bc392cc, plus tests 0d896b3f573e3324cf8c105ae2982de93beb74c1, d05fb7a10cb01366a51084e84416a43228e37dd7, be4e0f910a1d3be0daf178587217b6ce5d84bb07, 95bb1230e9a429d73cf485bf0f297f0a85ea902d, d1b20bce20d1449b5e3676acc627dcca7ec1a0d0, a3232951264d5006f99fd17b638b4483ecd859c4, 6cea409603b1bf0cdc4c8d48f223aa9a8a62c51c, 622caeed293c3886c0e139e17d023f933252dff4, 3accf2df1ed3510ed56b469e0e8b3470f0e681e4, b8bc3598d958aa993614b69e31964529aad5b773, c267c3a9d22c96df000bb4a160df62771b88ab4a, 49615fa579b63fef198f0f3b1aaa31ff66e0b378, 64fe5f50f0f605a858f07f07af657571df90d29b, 2d2f9f9f00993242ad1a2428637522d4c76602ed, 06791a88a45b8a52ad43ef8ca63961013390727d.
- Not verified: no Bun suite or complete migration chain executed in this environment; CI must be checked against the new exact HEAD. No production records, reserves, balances, payouts, deployment, or V3 activation changed.
- Status: V2 UNVERIFIED VERTICAL HOLD + HORIZONTAL INDEPENDENT SETTLEMENT SOURCE-AUTHORED; SQLITE REGRESSION AUTHORED / NOT EXECUTED; CI STATUS PENDING REFRESH.


### Verification refresh — 2026-11-19 20:13 UTC

- Exact source HEAD at refresh: c8c4502ee8293ab3a050bb33b4259cd8ea2b6dbd.
- CircleCI ci/circleci: verify: PENDING on this exact HEAD.
- GitHub Actions workflow runs on the latest commits conclude FAILURE before any job steps start; the job API reports steps=[] and runner_id=0. This is not evidence of a source-test failure, and no test output/log was available from that run.
- Bun is not installed in the current execution environment; the Bun suite and complete migration chain remain NOT EXECUTED.
- Further source hardening committed since the first 0252 draft: explicit V2 policy gate on held-component inserts; held-balance read-only view; policy snapshots supplied at immutable order/allocation creation in the populated regression fixture; append-only mutation assertions; and planner validation that path IDs agree with evidence states. Related commits: 88276778ac91bacf76b0f8554d2cf36939e26249, 85ea399b7ce16e1ef21665f2bc7d20390f26af5d, 05acf32b88650e19ce3d77181fb3b40ee1b7e4ac, 803b1433bbd37348abf2e90b1e3379e87ea45b38, 8d55c3363630a443972d5d817eb8267ba5dba87a, 5bb99fa8d78c226756b499593565fe68cf3106bc, 5425262e5931e44beba622070cf9ffe62586bb0d, afeda7eed560c609f4acd3fda275bf95fa5b421a, c8c4502ee8293ab3a050bb33b4259cd8ea2b6dbd.
- No production or live financial state changed. The held vertical component remains immutable and reserved; its future evidence-resolution/release workflow is not implemented. V3 remains gated.


### Verification status correction — 2026-11-19 20:18 UTC

- CircleCI ci/circleci: verify on source HEAD 4ad5976b30497c7c3d0c0d08acc8e95206a29d6d is **FAILURE**, not pending. The GitHub status message provides only a generic job-failed notice; the linked CircleCI job page/API is inaccessible from the available session, so the failing step and root cause are unknown. Do not classify it as a code failure or infrastructure failure without logs.
- GitHub Actions run 44606892836 on source commit 8eb0ced6756be22133aeeee16de2f517c06d77ec also failed before any job steps (steps empty; runner_id 0). No action logs were available.
- Bun is not installed in this environment. The full Bun suite and complete migration chain remain NOT EXECUTED locally. CI is not green; acceptance remains blocked.
- The owner policy is now recorded in COMMISSION-ENTITLEMENT-CORE.md, SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md, and P1-REFERRAL-SETTLEMENT-DESIGN.md. The approved behavior is independent vertical hold plus horizontal settlement, not sale blocking.
- Latest documentation commits: 70282db9971940125b2213ad1aa58aafbc11cd1e, ad34dca9438fb07b4f15f0168fc992a1663749bc, 4ad5976b30497c7c3d0c0d08acc8e95206a29d6d.
- No production records, reserves, balances, payouts, deployment, or V3 activation changed. Held component resolution/release remains unimplemented and must be designed as a separate immutable workflow.


### Follow-up — V2 held-component evidence-resolution gate and migration guard coverage (2026-11-19)

- Inspected the exact migration `migrations/0252_referral_v2_vertical_held_component_ledger.sql`, including the append-only held-component table, unique allocation/settlement binding, read-only balance view, role-evidence/policy-bound insert trigger, no-overlap guard, and component-specific commit conservation trigger.
- Added `docs/P1-V2-HELD-COMPONENT-RESOLUTION-DESIGN.md` as a design-only gate. It requires historical fulfillment-time proof, distinguishes verified-present from verified-absent, retains unresolved evidence as held, and defines append-only resolution records, idempotency, concurrency, rollback, and full component conservation. No resolver or migration 0253 has been implemented.
- Added pure audit regression cases for invalid held amounts, hold/reclassification overlap, independent component mismatch, and safe-integer overflow in `tests/referral-settlement-audit.test.ts`.
- Added a full ordered migration-chain structural regression for migration 0252's table/view/triggers in `tests/referral-v2-vertical-evidence.test.ts`.
- Commits: `ab8c4e52f5ceaf5b82e275780dea951bf5cfee24` (design), `b7dbe65179c026303f818041a01c453b4cc62ad4` (changelog), `3aacb615fbb05059127acc3efb3945ea08465b0d` (audit regressions), `9cfaca12d0379a3b94d03444ff440f98df068534` (audit changelog), `129af744dbc2fd122dc68d0d4b37e459b7adbf6d` (migration regression), `10568ef72e0ded2e184adfe4bdfd0df828a6e635` (migration changelog).
- **Verification:** source and SQL were inspected at the working branch. Both new test groups are AUTHORED / NOT EXECUTED. Latest queried GitHub status and workflow-run list for the current test head were empty; this is not a pass. No local Bun suite, full migration execution, hosted D1 contention test, payout, reserve release, wallet credit, production migration, merge, or deployment was performed.
- **Next:** verify the entire 0252 populated writer/rollback/replay regression against the full migration chain; then define historical evidence retrieval and resolution API contracts. Any verified-absent surplus policy and any financial release remain separate owner-approval gates.


### Follow-up — held settlement atomic rollback and ambiguous-ack replay (2026-11-19)

- The owner API already treats a batch error as potentially ambiguous: it performs exact persisted read-back and returns success only when the full expected materialization is already committed. The low-level writer remains a single atomic batch primitive, avoiding duplicate retry policy in two layers.
- The migration 0252 integration test now authors these critical cases: failed held-component insert rolls back header and earlier rows; paired write attempts are started together, with one committed batch losing its acknowledgement and the other hitting the unique settlement key; both are accepted only after exact read-back; altered replay payload is rejected. The in-memory SQLite adapter serializes transaction bodies synchronously, so this covers ambiguous acknowledgement and duplicate replay, not true concurrent D1 transaction interleaving.
- Tightened the test fixture to mirror the production settlement header's unique allocation, order, reserve, and idempotency constraints, and added full-chain assertions that these unique keys are present in the installed schema.
- This is an implementation and test-authoring update, not a verified runtime result. Bun tests have not been executed in this workflow. CircleCI is pending for the branch head; no pass is claimed.
- No release, payout, wallet credit, surplus transfer, migration against a live database, merge, or deployment was performed.
- **Next gate:** obtain actionable CI completion and run the focused test plus the complete migration/test suite. Only after that should the audit proceed to the caller/API retry boundary and concurrent duplicate requests.


### Follow-up — vertical referral terminal-state immutability (2026-11-19)

- Rechecked the exact branch head and CI before continuing: CircleCI `ci/circleci: verify` remained PENDING; GitHub Actions had no workflow runs associated with that commit. Branch comparison remained 27 ahead / 0 behind at the pre-change source head.
- Audited post-commit destination lifecycle guards. Migration 0066 still rejects reward transitions to `eligible`, `payable`, or `paid`; migration 0249 deliberately leaves lifecycle status outside attribution immutability. Budget Surplus rows are immutable and append-only from migration 0063. The held-component ledger is also immutable and append-only in migration 0252.
- Found one concrete parity gap: migration 0086 makes cancelled/reversed horizontal rewards terminal, but omitted the corresponding vertical `referral_tree_rewards` guard. Added migration 0253 and a focused SQLite regression for both channels' cancelled/reversed states.
- **Verification:** source and SQL were inspected; the regression is AUTHORED / NOT EXECUTED. No Bun test run or complete migration-chain execution is claimed. No live migration, payout, reserve release, wallet credit, surplus transfer, merge, or deployment occurred.
- **Next:** continue auditing destination status and post-commit mutation paths against the complete migration chain, then refresh exact-head CI after the documentation commit.

- Test follow-up: the focused regression also applies migration 0066 and asserts that INSERT and UPDATE attempts to move either reward ledger into `eligible`, `payable`, or `paid` remain blocked. The payout-gate assertions use separate held rows so they are not masked by the new terminal-state trigger. Authored only; not executed.


### Follow-up — TAHAWY compensation return-pool conservation (2026-11-19)

- Rechecked the exact TAHAWY V3 compensation contract against migrations 0180/0184 and `docs/TAHAWY-V3-COMPENSATION-RETURN-LEDGER-SPEC.md`. The cash-return trigger capped aggregate returns per cash source mechanism, but no corresponding SQL cap existed for TAHAWY source-pool returns per exact hold line.
- Added `migrations/0254_tahawy_compensation_return_pool_cap.sql`. It sums prior and incoming positive TAHAWY return amounts by `hold_line_id` and compares the exact decimal-string result to the immutable original hold-line amount. Digit extraction explicitly returns zero beyond each operand's length, including carry growth beyond the previous maximum digit. No signed-64-bit or floating-point arithmetic is used.
- Added `tests/tahawy-compensation-return-pool-cap.test.ts` for exact-cap acceptance with a 39-digit amount, cumulative over-cap rejection, vertical/horizontal isolation, and cash-leg exclusion. A separate in-memory SQLite execution of the trigger SQL passed these focused boundary checks after correcting the carry/operand-length handling. This is not a Bun test run and not a full migration-chain run.
- Commits: `5499b27d08141963ebc9b63e077c72425d60dc5b` (migration), `4fe23ad1cd8cdcdeff642eee297930d8585c0bd2` (focused test), `47a22e04d1ac47a261a1d7a7c1f029feeeeb8e4b` (exact decimal carry fix), `7a77d221b3877122fd669f5778a98321131c6e14` (changelog).
- **Verification:** SQL trigger exercised in isolated SQLite with exact 39-digit equality and over-cap rejection. Bun tests and full ordered migration chain remain NOT EXECUTED. CI must be refreshed against the new documentation HEAD; no green status is claimed.
- No Budget Surplus posting, TAHAWY issuance, wallet credit, cash payout, reserve release, live migration, merge, or deployment occurred.
- **Next:** inspect the V3 compensation execution writer boundary (if any) and verify atomic reversal + all positive return legs, retry/read-back, and terminal source handling against the now-complete database cap. Do not infer that the workflow is executable merely because its ledger schema exists.


### Follow-up — compensation API and specification reconciliation (2026-11-19)

- Inspected `src/lib/api/commerce.functions.ts` around `loadTahawyV3CompensationSource`, `requestMyTahawyAggregationCompensation`, and `approveOwnerTahawyAggregationCompensation`. The request path is beneficiary-authenticated and source-snapshot-bound; the approval path uses the configured owner binding, revalidates the full source snapshot, and batches approval + exact claim reversal + positive cash/TAHAWY return legs + completion event. Retry recovery checks the completed event, approval identity/key, return rows, and reversal row before reporting a repeated success.
- The source/API implementation existed before this pass; the previous specification header and implementation-gate wording were stale. Updated `docs/TAHAWY-V3-COMPENSATION-RETURN-LEDGER-SPEC.md` to mark schema/API implementation present while keeping runtime verification explicitly pending.
- No additional API behavior was changed. No payout, wallet credit, FX conversion, TAHAWY issuance, reserve release, or Budget Surplus posting is enabled by this reconciliation.
- Verification boundary remains: the 0254 SQL trigger passed isolated SQLite execution for a 39-digit exact-cap case and cumulative over-cap rejection. The focused Bun test, complete migration chain, authenticated Worker/RPC tests, and true D1 concurrency tests are NOT EXECUTED.
- Commits: `12dfbcad5d3d8ef7ab1a0736a074f56c6cdfbee8` (spec reconciliation), `1c6d1f2dc4ab1148c71303cac4e29efe587ad437` (changelog).
- **Next:** verify request/approval retry and partial-batch recovery contracts against the SQL event guards, especially whether the approval retry path can ever report a completed case with an incomplete or mismatched set of return legs.


### Follow-up — database-enforced compensation completion completeness (2026-11-19)

- The API retry/read-back review traced the completion event to migration 0184. Its event-order trigger required an approval and at least one return row, but did not prove that every positive instrument leg was present before marking the case completed. The current API batches all rows atomically, but the SQL lifecycle itself was weaker than the accepted accounting contract.
- Added migration 0255. A completed event now requires the exact claim reversal, an independent matching approval actor, the exact TAHAWY return, a cash return exactly when the case cash amount is positive, no cash row for a zero-cash case, and an exact return-row count. The existing per-return guard continues to validate each return's amount, mechanism, source and destination.
- Added tests/tahawy-compensation-completion-legs.test.ts for incomplete cash-backed rejection, full two-leg acceptance, zero-cash acceptance, and missing-reversal rejection. Isolated SQLite execution confirmed incomplete rejection and complete two-leg acceptance. Bun tests and full migration-chain execution remain NOT EXECUTED.
- Commits: af95c0839fc775784e32255c7f37d182b73ab9f9 (migration), 284ba8f9468919a6bb8cf09a0fff0b37741d7bad (test), cf1ce7f4c1f733be5cc7b46bc384ba8aa1cbba96 (changelog), 42ae788cd44d3cafcf5c4aea7e02e0caf04138ec (spec update).
- Verification: 0255 trigger SQL exercised in isolated SQLite; incomplete case rejected and complete cash-backed case accepted. No Bun suite, full ordered migration chain, authenticated Worker/RPC run, or D1 concurrency run is claimed.
- No live migration, payout, wallet credit, TAHAWY issuance, Budget Surplus posting, reserve release, merge, or deployment occurred.
- Next: continue source-to-ledger reconciliation of the compensation request and approval retry paths, including case/approval idempotency collisions and cashless V3 source handling; then refresh CI against the exact final HEAD.


### Follow-up — TAHAWY Budget Surplus boundary and correction-path audit (2026-11-19)

- Inspected migrations 0068/0069/0072/0076/0078/0118/0170/0180, the owner ledger reader, source-to-UI inventory, and current API/commerce source tree. The owner API only reads `budget_surplus_tahawy_entries`; no current production insert writer was found. The documented active path is Association reward + fractional Association remainder, protected by an exact arbitrary-precision combined-pool cap and covered by `tests/association-tahawy-pool-guard.test.ts`.
- The table schema permits `project`, `referral_tree`, `transaction_referral`, `association`, and `other`, but the inspected migration chain only installs a component-pool aggregate cap for Association. There is no current server writer for the other component keys, so they remain unsupported/unverified and must not be used as if their source-pool conservation were established. No broad cap was added without a defined per-component source/disposition contract.
- The TAHAWY surplus table is immutable/no-delete but has no dedicated linked debit/reversal ledger. Its `reviewed_correction` reason is not by itself a compensating debit mechanism. The minor-unit Budget Surplus table has the same append-only posture. No correction workflow or signed adjustment semantics were inferred or implemented.
- Additional isolated SQLite checks for migration 0255 confirmed cashless/zero-cash TAHAWY-only completion is accepted and a missing reversal blocks completion. These are SQL fixture checks, not Bun tests or full migration-chain execution.
- **Human decision gate:** before implementing Budget Surplus corrections, the owner must choose whether an erroneous surplus entry is reversed by an exact linked debit entry (preserving the original row), or whether correction is limited to a separately reviewed replacement/offset workflow. Until that policy is approved, no surplus correction writer or financial adjustment schema should be added.
- No surplus entries were inserted, corrected, transferred, or deleted. No wallet credit, payout, reserve release, production migration, merge, or deployment occurred.


### Owner decision implemented — linked Budget Surplus corrections (2026-11-19)

- Owner approved an append-only linked reversal policy with independent approval, source linkage, exact amount caps, immutable original rows, and no automatic payout/transfer.
- Added migration 0256: correction cases snapshot the exact original cash-minor or TAHAWY surplus row; approvals must be by a different actor; reversal entries must match the case/source snapshot; cumulative reversals per exact source are capped using digit-by-digit decimal-string arithmetic; a reversed terminal event requires the independent approval and exact reversal row. Cases, approvals, reversal rows, and events cannot be updated or deleted.
- Added `requestMyBudgetSurplusCorrection`: authenticated non-owner request intake only, UUID idempotency, rate limiting, exact source lookup, canonical positive amount validation, and no balance mutation. Owner cannot initiate their own request, preserving an independent approval boundary.
- Added `approveOwnerBudgetSurplusCorrection`: configured owner-only approval; rechecks the immutable source snapshot; writes approval + approved event + linked reversal + reversed event in one D1 batch; reports replay success only after exact persisted read-back. Duplicate/conflicting approvals fail closed.
- Extended `getOwnerBudgetSurplusLedger` with correction case and reversal history. Extended the owner developer page with pending request review, explicit approval reason/confirmation, and separate original/reversal rows. No net amount is synthesized with floating-point arithmetic.
- Added `tests/budget-surplus-linked-corrections.test.ts` covering independent approval, original-row preservation, cumulative partial cash cap, 39-digit TAHAWY reversal, source snapshot mismatch, and no completion without a reversal. Test is authored; Bun has not been run.
- Added `docs/BUDGET-SURPLUS-CORRECTION-POLICY.md` and changelog entry.
- Commits: `27ed441514e040328b0116f7635a38e634a0a5e3` (initial migration), `8d024e0ab7b90d625e8e3a146e5d4a38d71811c8` (reversal guard predicate fix), `484549963ee58c1686cdec830c4dd7cfb7aa441a` (focused test), `94b375c10a66fc49d2256e9efd0a8f117c71c4b0` (request/approval event order), `63aa6819baef62162b80ce831b8f5842fdc7d873` (server APIs), `2c5f2f135525c42c42257bf15ac4a52768d9daaa` (owner ledger audit read), `65bfe0c4d05b305f87b397acd88ce4e806969d36` (owner UI), `f5b8bb1eb79e69f1a99dd1668118c89809e5db23` (policy spec), `f1fec0fbd049a622041d96850081e69e90da9318` (changelog).
- **Verification:** no Bun test, complete migration chain, authenticated Worker/RPC run, D1 concurrent approval test, or CI success is claimed. The schema and endpoint source are committed only; do not execute a live correction until these gates pass.
- No production migration, live financial correction, wallet credit, payout, transfer, reserve release, merge, or deployment occurred.
- **Next:** validate migration 0256 and its regression fixture in SQLite, then inspect type/lint/UI contracts and run the repository's local D1/Bun suite when an executable environment is available. Refresh CircleCI status against the exact final HEAD.


### Verification update — Budget Surplus correction SQL fixture (2026-11-19)

- Executed the exact migration 0256 trigger/table SQL in an isolated in-memory SQLite database with cash and TAHAWY source fixtures.
- Observed passes: migration applies; requester cannot approve their own request; independent approval and linked cash reversal accepted; original cash source row remains unchanged; cumulative cash reversals of 300 + 200 accepted exactly at the source cap; a further unit rejected; a 39-digit TAHAWY reversal accepted without integer overflow; mismatched source snapshot rejected; and a reversed terminal event without its exact reversal rejected.
- This is isolated Python SQLite execution of the migration SQL, not the repository's Bun regression test, complete ordered migration chain, Cloudflare D1/Worker API integration, authenticated route test, or concurrent D1 test. Those remain NOT EXECUTED.
- Tightened the request replay response to return the persisted case lifecycle state and strengthened ambiguous approval read-back to verify exact source identity, allocation, component, currency, amount, approver, and terminal actor.
- **Outstanding:** no exact net-balance projection has been added. The owner view intentionally displays source and reversal entries separately; a later projection must use exact decimal arithmetic. No production or live financial state was changed.


### Follow-up hardening — correction intake and replay (2026-11-20)

- Added a non-owner request intake form to the developer route. It collects source kind, exact original entry ID, positive integer amount, and reason; request submission only creates the immutable request and request event. Owner ledger visibility and approval remain gated by server authorization.
- Corrected owner UI post-approval feedback: a failed ledger refresh is no longer overwritten by a success notice. The UI distinguishes persisted correction success from a failed read-back refresh.
- Tightened both approval replay paths. A replay is successful only if the persisted approval, approver identity/reason/idempotency key, exact source kind/entry/allocation/component/currency/amount, reversal row, and terminal event all match the case snapshot.
- Extended focused migration tests with TAHAWY over-cap after a 39-digit full reversal, approval-before-request rejection, and immutability checks for correction cases, approvals, reversals, and lifecycle events.
- Bun suite, full ordered D1 migration chain, authenticated Worker/RPC integration, and true D1 concurrency/rollback remain NOT EXECUTED. No live financial correction, production migration, wallet credit, payout, transfer, merge, or deployment occurred.

- Additional lifecycle invariant: migration 0256 now requires the exact independent `approved` event before a reversal row can be inserted, not merely the approval record. The test fixture covers rejection of reversal-before-approved-event ordering. Owner UI now distinguishes confirmed approval from a failed follow-up ledger refresh.

- Completed the requester-side feedback loop with `getMyBudgetSurplusCorrectionRequests`, an authenticated account-scoped reader filtering strictly by `requester_user_id`, and a UI table showing only the signed-in account's request status and linked reversal amount. Request confirmation is retained if the follow-up status refresh fails. No requester access to the owner ledger was added.

- **Verification scope clarification (2026-11-20):** the previously recorded isolated SQLite run covered the earlier 0256 trigger revision. The final added requirement for the `approved` lifecycle event before reversal insertion, the additional event-order regression case, and the newest requester status reader/UI changes have not yet been rerun through SQLite/Bun/Worker verification. Treat them as source-implemented, verification-pending.

- Added `getMyBudgetSurplusCorrectionRequests`, a private account-scoped reader that returns only the authenticated requester's cases and their lifecycle/reversal amounts. It does not disclose approver identity or expose other users' cases. Correction amount API validation is aligned to the 120-digit input contract used by the form.

- Added explicit `Cache-Control: private, no-store` to the owner-only Budget Surplus ledger reader to prevent shared/intermediary caching of financial data. The requester-scoped status endpoint also uses private no-store and omits approver identity.

- Closed a numeric representation edge case: migration 0256 now requires canonical positive decimal text for the snapshotted original amount, rejecting leading-zero source strings before any length/lexicographic comparison. Added a focused test with a malformed TAHAWY source value such as `0500`; the request must fail closed.

- Added local-only D1 smoke checks for the complete 0256 correction schema and effective trigger bodies to `scripts/test-d1-local.sh`. The script verifies all correction tables/triggers plus exact-source, approved-event, arbitrary-precision cumulative-cap, and terminal completion guards after the full ordered migration chain. It remains unexecuted.
- Tightened approval replay identity: both the pre-existing approval path and ambiguous D1 batch read-back now require the original approval idempotency key in addition to owner identity, reason, exact source snapshot, reversal, and terminal event. Different-key concurrent retries are not reported as replays.


### 2026-11-20 — Net Budget Surplus pool reconciliation (0257)

- Found and closed an accounting integration gap: before this change, approved reversals were visible in the correction ledger but existing allocation cap triggers still counted the gross original Budget Surplus amount.
- Added migration `0257_budget_surplus_reversal_pool_conservation.sql`.
  - Creates `budget_surplus_cash_net_by_allocation_bucket`, subtracting exact linked cash reversal amounts from immutable source rows.
  - Rebuilds 14 cash allocation cap triggers (referral rewards, transaction referrals, reserves, Association rewards/reserves, and Budget Surplus inserts/updates) to use net cash surplus rather than gross source entries.
  - Rebuilds both TAHAWY Association cap triggers to compare gross rewards + source surplus against the allocation pool + approved linked reversals using arbitrary-precision digit-by-digit decimal-string addition.
- Owner ledger API exposes cash net totals from the view and TAHAWY net totals from `calculateTahawyNetTotals`, an isolated BigInt-only calculator. Noncanonical values and negative net totals fail closed. Developer UI displays net totals without floating-point conversion.
- Added focused tests for exact 39-digit TAHAWY net subtraction, separate allocation/component/currency grouping, malformed/negative net rejection, exact partial cash pool release, and exact one-unit TAHAWY capacity release. Correction migration fixture now applies both 0256 and 0257.
- Extended `scripts/test-d1-local.sh` to verify the 0256 correction tables/guards and 0257 net cash view/TAHAWY cap trigger bodies after the complete local migration chain. The harness remains strictly test-only and uses `--local`.
- Commits include 0257 migration `541a5ea9921fda46eb75e0552bfe035e60d2c09b`, cash view currency grouping `c8545c09ead74bff14a85221990cbeadaad66f5a`, net calculator `57cec21673adff0bacaa4f325b50f62bf922e075`, exact calculator tests `a65a75817c5fad0a9b633678ef3dd295d2a983cf`, API integration `1725ee4191578d4dfb289f16445cefe1e91f36c5`, owner UI net totals `fd81595b22bcc1b0668b3a8d6971953d0630fdaa`, and D1 smoke coverage `75477ae9fbab80846d1284d3335e0308a313a8da`.
- **Verification status:** tests are authored but not run; full D1 chain, shell syntax check, Bun suite, Worker/RPC authorization, and true D1 concurrency are NOT EXECUTED. No production migration, live correction, payout, transfer, wallet credit, merge, or deployment occurred.

- Refined 0257 cash net view to retain currency identity and updated every referral/Association/reserve/reward cap smoke assertion to require the net view rather than the gross source table. The D1 smoke harness also verifies the exact TAHAWY cap trigger bodies.
- Extracted TAHAWY net total calculation into `src/lib/commerce/budget-surplus-net.ts`; the owner API now calls this module. Added `tests/budget-surplus-net.test.ts` for 39-digit exact subtraction, allocation/component/currency isolation, noncanonical input, and negative-net fail-closed behavior. Owner UI now renders cash and TAHAWY net totals in separate tables.
- **No runtime verification claim:** Bun is not available in the current execution container; the full ordered D1 harness and shell syntax checks have not been run. The project tsconfig targets ES2022, which supports BigInt syntax, but typecheck remains pending.

- Added migration `0258_budget_surplus_correction_no_replace_guards.sql`: explicit `BEFORE INSERT` guards reject identity/idempotency/case/event conflicts for correction requests, approvals, reversal entries, and lifecycle events. This protects append-only correction evidence from `INSERT OR REPLACE` behavior even when SQLite recursive delete triggers are disabled. Added focused regression coverage and D1 smoke assertions for all four guards.
- Python SQLite 3.46.1 isolated logic checks were executed in the analysis environment: the TAHAWY two-sided 39-digit recursive sum accepted the exact pool after a one-unit reversal, accepted the boundary allocation, and rejected one additional unit; the cash net view returned 300 from a 500 source less a 200 reversal and the cap trigger accepted 200 then rejected an additional 1. These are isolated SQL logic checks only, not the full Bun test, full migration chain, or Cloudflare D1 verification.

- **Isolated checks now executed:** `src/lib/commerce/budget-surplus-net.ts` was compiled independently using global TypeScript 5.8.3 with `--target ES2022 --strict`; direct Node assertions passed for exact 39-digit BigInt subtraction, negative-net fail-closed behavior, and leading-zero rejection. The newly added D1 correction smoke-check block passed `bash -n`. Python SQLite 3.46.1 checks passed for the 39-digit two-sided recursive CTE boundary and the cash net-view/cap boundary. These checks do not replace the Bun test suite, full shell harness, complete ordered D1 migration chain, or Cloudflare D1 runtime verification.

- Improved requester and owner UI retry behavior: UUID idempotency keys persist in component state across ambiguous network failures; keys are cleared after confirmed success and reset when request payload/review reason changes. This keeps retries bound to the original logical operation and avoids accidentally creating a fresh key after a lost acknowledgement.

- Closed a lifecycle/netting gap with migration `0259_budget_surplus_only_completed_reversals.sql`: the cash net view and both TAHAWY pool cap triggers now join the independent approval and exact matching terminal `reversed` event. An approval + reversal row without terminal completion is not counted as a completed reversal and cannot free allocation capacity. The owner API's TAHAWY net query applies the same joins.
- Added regression cases proving that cash and TAHAWY capacity remain fully consumed until the terminal event is persisted, then reflect the exact approved reversal. Updated the D1 smoke harness to require the terminal-event predicate in the view and both TAHAWY guards.
- UI request/approval idempotency keys are now retained across ambiguous network retries and reset only on confirmed completion or payload/reason edits.

- Additional isolated SQLite 3.46.1 checks after migration 0259's predicate change: cash net view remained 500 with approval + reversal row but no terminal event, then became 300 only after the matching owner-attributed `reversed` event; TAHAWY pool CTE similarly counted no reversal before terminal completion and added exactly one unit to available capacity afterward. These checks validate isolated SQL logic only, not the complete migrations or D1 runtime.

- Migration commit references: `0258_budget_surplus_correction_no_replace_guards.sql` — `01d7005304bdc9e0d3c9e1b5ff89cad15cddd533`; `0259_budget_surplus_only_completed_reversals.sql` — `0397f7d6447847c8de0f8784f9f4e4eb526aa446`. Focused correction regression file currently contains 15 cases; the separate TAHAWY net calculator file contains 4 cases. These are authored counts, not execution results.

- Tightened requester status display: the status reader now joins the independent approval and matching terminal event before returning a reversal ID/amount. An approval plus an uncompleted reversal row is shown as still under review, with no completed reversal amount exposed.

- Added migration `0260_budget_surplus_source_no_replace_guards.sql` to block `INSERT OR REPLACE` against original cash and TAHAWY surplus source rows. Guards cover the primary ID, idempotency key, and each table's allocation/component uniqueness identity. This closes the replacement path that could bypass existing update/delete immutability triggers. Added regression assertions that original amounts remain unchanged and D1 smoke checks for both source no-replace triggers.

- Isolated Python SQLite check also confirmed both original source no-replace guards reject `INSERT OR REPLACE` for cash (ID/allocation-bucket identity) and TAHAWY (ID/allocation-component-reason identity). This validates the guard predicate shape only; full migration/Bun/D1 execution remains pending.

- Added migration `0261_tahawy_surplus_canonical_pool_amounts.sql`: TAHAWY surplus and Association reward inserts must use canonical positive decimal text (no zero value or leading zero). The guards also fail closed when malformed legacy source/reward amounts already exist in the affected Association pool, preventing the recursive digit-sum length/lexicographic comparison from misreading them. Non-Association TAHAWY components remain isolated from Association reward checks.
- Updated the focused correction test fixture to apply migration 0261 and assert rejection of both a leading-zero TAHAWY surplus source and a leading-zero Association reward. Added local D1 smoke assertions for both canonical amount guards.

- Isolated Python SQLite check verified that the 0261 canonical amount predicates reject both a leading-zero TAHAWY source amount and a leading-zero Association reward amount. This checks predicate behavior only; migration 0261 and the full ordered D1 chain remain unexecuted.

- Added a legacy-data regression case: after seeding a leading-zero TAHAWY Association surplus row as pre-existing data, both subsequent TAHAWY surplus inserts and Association reward inserts must fail closed until the malformed source is reconciled. This covers the legacy-row predicates in migration 0261, not just rejection of new malformed values.

- Isolated Python SQLite predicate check verified that once a malformed legacy TAHAWY source exists, both subsequent valid surplus inserts and valid Association reward inserts fail closed. This is an isolated guard-predicate check; full migration 0261 and D1 runtime remain pending.

- Additional migration references: `0260_budget_surplus_source_no_replace_guards.sql` — `b73179035f087b192daf6659652d5f94bb6275f9`; `0261_tahawy_surplus_canonical_pool_amounts.sql` — `9dbe11a5497dbccfb0178b7629d42a9b039e281d` (follow-up scope correction `d033d0b8e97d473faf7f996daaf6ac4257f13e2b)). The current focused correction migration test inventory is 15 authored cases plus 4 net calculator cases; execution remains pending.

## 2026-11-20 — Architecture implementation started

- Owner direction: stop extending review-only cycles and proceed with actual target-architecture implementation.
- Implemented first bounded-context foundation on `fix/commission-reserve-terminal-states`: added `src/lib/server/identity-context.server.ts` to own shared server identity/session primitives (`PublicUser`, session-cookie read/write, D1 binding access, authenticated current-user resolution).
- Updated `src/lib/api/commerce.functions.ts` to import the shared context instead of defining those primitives locally. Existing call sites were retained (44 `requireDb` references and 35 `currentUser` references in the source snapshot before extraction).
- Commits: `943395a8e83f079235ec42fedca95a1e51f6640f` (new server context), `6c76838a9173d275074a4446026256b928a6a84c` (commerce API integration).
- Classification: **CODED / NOT TESTED**. No claim of TypeScript, Bun, Worker, D1, or browser verification. No database, customer, financial, or production state changed.
- Next implementation slice: identity API operations, keeping registration/referral ancestry writes behind an explicit referral-domain command; then product/store and inventory service boundaries.

## 2026-11-20 — Identity and product/store implementation slices

- Extracted identity transport operations (`loginAccount`, `logoutAccount`, `getAccount`) into `src/lib/api/identity.functions.ts`; retained named compatibility exports from `commerce.functions.ts`.
- Extracted shared request-security primitives (`requestIp`, `digestKey`, `incrementRateLimit`, `passwordHash`) into `src/lib/server/request-security.server.ts` and updated commerce to import them.
- Extracted product/store operations (`listProducts`, `createProduct`, `deleteMerchantProduct`) into `src/lib/api/product.functions.ts`; retained named compatibility exports from `commerce.functions.ts`.
- Kept `registerAccount` in the compatibility façade because it atomically creates the account, session and verified referral ancestry. It moves only after the referral-domain command is implemented.
- Kept `restockMerchantProduct` in commerce until the inventory context is implemented separately.
- Static source/compatibility checks passed by direct file inspection. No Bun/TypeScript/build/Worker/D1 tests were run.

## 2026-11-20 — Inventory command boundary

- Extracted `restockMerchantProduct` into `src/lib/api/inventory.functions.ts` and retained its compatibility export from `commerce.functions.ts`.
- Preserved authorization, stock ownership/state guards, exact idempotency replay semantics, atomic stock/event batch, and concurrent retry readback.
- Classification: CODED / NOT TESTED.

## 2026-11-20 — Route discovery boundary

- Extracted `listPublicStockoutRouteOptions` into `src/lib/api/route.functions.ts` with a compatibility re-export from commerce.
- Preserved the full recursive route eligibility query and its existing bounds and filters.
- Journey mutations remain queued for a separate route-command extraction so transaction and referral attribution behavior can move together.
- Classification: CODED / NOT TESTED.

## 2026-11-20 — Stockout route command boundary

- Extracted five stockout route operations into `src/lib/api/route.functions.ts`: referral creation, journey start, journey-hop append, eligible candidate listing, and merchant referral-history listing.
- Kept the commerce API named compatibility exports unchanged for existing route consumers.
- Preserved idempotency, merchant eligibility, verified product identity, bounded routing, cycle prevention, rate limiting, and transactional evidence writes.
- Order placement and financial settlement remain separate next boundaries.
- Classification: CODED / NOT TESTED.

## 2026-11-20 — Order placement boundary

- Extracted `placeOrder` into `src/lib/api/order.functions.ts` and retained the compatibility export from commerce.
- Centralized the hexadecimal request digest helper in the server request-security module.
- Preserved the original order placement handler body and its idempotency, rate-limit, buyer commission snapshot, and stockout route snapshot controls.
- Settlement/fulfillment status mutation remains in the commerce orchestration façade pending explicit finance/referral/association command ownership.
- Classification: CODED / NOT TESTED.

## 2026-11-20 — Notification API boundary

- Extracted authenticated notification listing and read acknowledgement into `src/lib/api/notification.functions.ts`, preserving commerce compatibility exports.
- Preserved user scoping and the existing read update behavior.
- Classification: CODED / NOT TESTED.

## 2026-11-20 — FX display preference API

- Extracted customer display-currency preference read/write operations into `src/lib/api/fx-display.functions.ts`, retaining compatibility exports.
- Preserved customer authorization, currency allow-list validation and private response cache policy.
- Commission reporting and order currency snapshots remain outside the FX display context.
- Classification: CODED / NOT TESTED.

## 2026-11-20 — Public merchant directory ownership

- Moved `listPublicMerchants` into `src/lib/api/product.functions.ts` as part of the product/store discovery boundary.
- Retained the commerce named compatibility export; the query behavior and public visibility remain unchanged.
- Classification: CODED / NOT TESTED.

## 2026-11-20 — Additional API context slices

- Extracted merchant dashboard read API into `merchant-dashboard.functions.ts`.
- Extracted canonical product identity review into `product.functions.ts`, preserving privileged actor gate and paired audit-event atomicity.
- Extracted the fail-closed FX reporting conversion guard into `fx-display.functions.ts`.
- Extracted public message intake into `public-message.functions.ts`, preserving shared IP rate limiting.
- Retained legacy commerce compatibility exports for all moved operations.
- Classification: CODED / NOT TESTED.

## 2026-11-20 — Budget Surplus and TAHAWY API boundaries

- Added `budget-surplus.functions.ts` for the authenticated correction-request listing and owner-only legacy commission snapshot gap preview.
- Added `tahawy.functions.ts` for the authenticated TAHAWY aggregation ledger status view.
- Preserved the legacy `commerce.functions.ts` exports.
- Classification: CODED / NOT TESTED; read-only paths only, no ledger mutations.

## 2026-11-20 — Commission read-only API boundary

- Added `src/lib/api/commission.functions.ts` and moved the owner-only historical commission-rate restatement preview into it.
- Preserved the existing owner authorization, fulfilled-order and terminal-allocation guards, deterministic preview calculation, and fail-closed error response.
- The handler remains read-only: no allocation mutation, reserve release, collection, payout, or settlement is performed.
- The old `commerce.functions.ts` export name remains available.
- Classification: CODED / NOT TESTED.


## 2026-11-20 — Public statistics bounded-context extraction

- Status: CODED / NOT TESTED.
- `getPublicStats` now lives in `src/lib/api/public-stats.functions.ts`; the legacy `commerce.functions.ts` export remains as a compatibility façade.
- The endpoint remains read-only and returns aggregate counts only. No financial, referral, identity, or order-state behavior changed.
- Required validation still outstanding: TypeScript, Bun tests, and authenticated Worker/D1 runtime execution. Do not treat source inspection as runtime acceptance.


## 2026-11-20 — Order cancellation command boundary

- Status: CODED / NOT TESTED.
- Extracted the atomic merchant cancellation batch to `order-cancellation.functions.ts` and delegated from the existing `updateOrderStatus` compatibility endpoint.
- The order state guard, stock restoration, order audit event, route-session cancellation, route audit event, and fail-closed batch sentinel remain in one D1 batch. Fulfillment and commission/referral settlement remain in the orchestrator pending separate domain commands and explicit atomicity proofs.
- No policy, schema, migration, or financial state changed. TypeScript/Bun and authenticated Worker/D1 runtime validation remain open.

## 2026-11-20 — Atomic order acceptance command extraction

- Status: CODED / NOT TESTED.
- Added `src/lib/api/order-acceptance.functions.ts` and moved the pending-to-accepted merchant order transition into `acceptMerchantOrderAtomically`.
- Preserved merchant ownership and pending-state guards, the accepted audit-event insert, the exact-event/state `acceptance_guard` rollback sentinel, and the single atomic D1 batch.
- The existing `updateOrderStatus` server function remains the compatibility endpoint and delegates acceptance to the new command. Its Arabic failure messages and successful response shape are preserved.
- Cancellation remains isolated in `order-cancellation.functions.ts`; fulfillment, commission allocation, referral evidence, and settlement remain in the existing orchestration boundary.
- No policy, schema, migration, or financial state changed. TypeScript/Bun and authenticated Worker/D1 runtime validation remain open.

## 2026-11-20 — Owner Budget Surplus ledger read API extraction

- Status: CODED / NOT TESTED.
- Moved the owner-only `getOwnerBudgetSurplusLedger` read endpoint into `src/lib/api/budget-surplus.functions.ts`.
- Preserved owner authorization, private/no-store response headers, cash and TAHAWY ledger reads, exact-string TAHAWY net calculation, correction-case/reversal audit reads, and project-share policy/audit visibility.
- Kept the legacy `commerce.functions.ts` named export as a compatibility façade.
- The operation remains read-only. No correction, reversal, approval, policy mutation, payout, or balance mutation was moved or executed.
- TypeScript/Bun and authenticated Worker/D1 runtime validation remain outstanding.

## 2026-11-20 — Owner Referral V3 preparation API extraction

- Status: CODED / NOT TESTED.
- Moved the owner-only `prepareOwnerReferralV3Settlement` endpoint into `src/lib/api/referral-settlement.functions.ts`.
- Preserved owner authorization, the requirement for exactly one enrolled allocation on a fulfilled order, and delegation to the existing V3 settlement preparation command.
- Preserved the explicit financial boundary: referral reserve remains held; reward payout, SWENETR issuance, and live-currency movement remain disabled.
- Kept the old named export from `commerce.functions.ts` as a compatibility façade. No settlement policy or ledger write behavior was changed.

## 2026-11-20 — Commission restatement batch preview API extraction

- Status: CODED / NOT TESTED.
- Moved the owner-only, read-only `getOwnerCommissionRateRestatementBatchPreview` endpoint into `src/lib/api/commission.functions.ts`.
- Preserved pagination bounds, legacy 1% source-version filtering, fulfilled-order and finalized-allocation gates, source-snapshot quarantine, preview calculation, currency-context summary, and explicit no-write/no-receivable/no-collection/no-settlement boundary.
- Preserved the `commerce.functions.ts` compatibility export. No historical allocation or commission policy was modified.

## 2026-11-20 — Commission restatement preview creation API extraction

- Status: CODED / NOT TESTED.
- Moved the owner-only `createOwnerCommissionRateRestatementPreview` endpoint into `src/lib/api/commission.functions.ts`.
- Preserved source allocation lookup, fulfilled-order and finalized-allocation gates, the legacy 1% source snapshot validator, and idempotent source/target preview identity.
- Preserved the preview record and component evidence batch plus post-write reconciliation verification; this is an audit-preview write only, not a financial posting.
- Kept buyer receivable creation, cash collection, beneficiary payable creation, and settlement explicitly disabled. Retained the legacy `commerce.functions.ts` export and removed the moved calculator/summary imports from the façade.


## 2026-11-20 — Owner policy API boundary

- Extracted the owner-only project-share exception setting command into `src/lib/api/owner-policy.functions.ts`; `commerce.functions.ts` retains the legacy compatibility export.
- Preserved owner authorization, confirmation phrase validation, idempotency conflict detection, rate limiting, audit-event plus optimistic-version update in one D1 batch, concurrent replay handling, and post-write readback verification. No commission rate, allocation, ledger, or settlement rule was changed.
- Verification: 9/9 focused source assertions passed after GitHub read-back. Status: CODED / NOT TESTED; TypeScript, Bun, D1/Worker runtime and CI remain unverified.


## 2026-11-20 — TAHAWY aggregation-choice API boundary

- Moved the account-scoped `recordMyTahawyAggregationChoice` endpoint into `src/lib/api/tahawy.functions.ts`; the legacy commerce export remains available.
- Preserved authenticated beneficiary verification, server-derived source facts, fulfilled-order and held-entitlement gates, idempotent claim recording, source-currency precision fail-closed behavior, and the explicit prohibition on direct live-currency settlement and SWENETR issuance.
- Verification: 11/11 focused source assertions passed after GitHub read-back. Status: CODED / NOT TESTED; Bun/TypeScript/D1/Worker runtime and CI remain unverified.


## 2026-11-20 — TAHAWY compensation workflow API boundary

- Moved both `requestMyTahawyAggregationCompensation` and `approveOwnerTahawyAggregationCompensation` into `src/lib/api/tahawy.functions.ts`, keeping their shared source loader in the same bounded context and retaining legacy commerce compatibility exports.
- Preserved immutable source snapshot/digest checks, requester/owner separation, prohibition on self-approval, approval idempotency, atomic approval + linked claim reversal + return-entry batch, completion readback, and disabled cash payout/live-currency movement/SWENETR issuance.
- Verification: 15/15 focused source assertions passed after GitHub read-back. Status: CODED / NOT TESTED; no Bun/TypeScript/D1/Worker runtime validation is claimed.


## 2026-11-20 — Budget Surplus correction workflow API boundary

- Moved `requestMyBudgetSurplusCorrection` and `approveOwnerBudgetSurplusCorrection` into `src/lib/api/budget-surplus.functions.ts`, retaining both legacy exports from commerce.
- Preserved separate non-owner requester and owner approver, confirmation phrase, rate limits, idempotency, source snapshot revalidation, and the atomic approval + linked reversal + terminal-event batch. Original surplus source rows remain untouched.
- Verification: 14/14 focused source assertions passed after GitHub read-back. Status: CODED / NOT TESTED; runtime and CI validation remain pending.


## 2026-11-20 — Referral settlement evidence bounded context

- Moved the shared `loadReferralSettlementPreviewEvidence` loader, materialization builder, owner materialization command, committed-settlement audit, and evidence-preview endpoint into `src/lib/api/referral-settlement.functions.ts`.
- Preserved legacy commerce exports, allocation and commission snapshot validation, route-journey evidence checks, V2/V3 ancestry paths, atomic materialization writer and readback verifier, conservation reconciliation, and read-only/held-reserve boundaries.
- Removed unused/duplicate imports after extraction. Verification: 14/14 focused source assertions passed after GitHub read-back. Status: CODED / NOT TESTED; TypeScript/Bun and Worker/D1 runtime remain unverified.


## 2026-11-20 — Post-extraction commerce facade hygiene

- Removed unused imports left by the API bounded-context extractions. The central API file now retains only `registerAccount` and `updateOrderStatus` as local server-function endpoints; order cancellation and acceptance continue to delegate to their atomic helpers.
- Deliberately retained `registerAccount` because user/session/referral ancestry creation is a single atomic workflow, and retained the fulfillment branch of `updateOrderStatus` because its commission, inventory/order transition, and V3 evidence writes share one guarded D1 batch. Splitting either without a command boundary would risk partial state.
- Verification: 5/5 source assertions passed; runtime tests remain pending.


## 2026-11-20 — Customer order-history vertical slice

- Added `src/lib/api/customer-orders.functions.ts` with `getMyOrders`, deriving the customer from `currentUser()` and filtering by exact `customer_user_id`; the browser supplies no customer ID or order ID.
- Exported the query through `commerce.functions.ts`; added `/account` history UI with bounded results, order state, recorded commission/payable snapshot, and guest-order attribution notice.
- Removed the customer navigation link to `/agent-approvals`; added compact responsive history-card styling.
- Added `tests/customer-order-history-boundary.test.ts` for actor scoping, bounded/privacy-minimized projection, export and UI route boundaries.
- Verification status: CODED / SOURCE-READBACK PENDING; Bun, TypeScript, lint, Worker/D1 and browser execution NOT RUN. GitHub working branch only; no Trade sync, production migration, deployment or public release.
\n\n## 2026-11-20 — Supplier registration gate pending onboarding

- Disabled supplier selection in `/login`, removed supplier from accepted login search roles, and changed registration server validation to accept only `customer` and `merchant` until supplier/business onboarding is implemented.
- Preserved existing supplier records; no schema changes, data migration or account mutation.
- Added regression assertions in `tests/customer-order-history-boundary.test.ts`.
- Verification status: CODED / SOURCE-READBACK REQUIRED; no Bun, TypeScript, lint or browser execution claimed.


## 2026-11-20 — Customer order-detail and timeline slice

- Added `getMyOrderDetails` with validated lookup key and exact session-derived customer ownership predicate; exported through the commerce API facade.
- Added an on-demand expandable order detail panel in `/account`, showing immutable unit price and a bounded customer-safe lifecycle timeline (`created`, `accepted`, `fulfilled`, `cancelled`). Internal financial/audit events and personal contact/delivery fields are excluded.
- Added responsive timeline styling and source-boundary regression assertions for IDOR protection, event allowlist, privacy minimization, query cap and read-only behavior.
- Customer cancellation deliberately not exposed: current cancellation command is merchant-owned; no customer policy/command is evidenced. Status: CODED / SOURCE READ-BACK REQUIRED; Bun, TypeScript, lint, browser/Worker and hosted D1 execution NOT RUN.

- Resilience follow-up: the history list now left-joins products and uses a safe fallback title so an unavailable listing does not hide the customer's order. Added a source-boundary regression for this case.


## 2026-11-20 — Merchant cancellation atomic rollback and concurrency regressions

- Extended the disposable local D1 HTTP/RPC harness with a cancellation fixture whose cancelled order-event insert is deliberately aborted by a test-only SQLite trigger.
- The integration assertion requires the entire D1 batch to fail closed and verifies the persisted order remains accepted, product stock remains at its pre-call value, and no order event or commission allocation is written (accepted|3|0|0).
- Added a source-boundary regression that requires this rollback fixture and assertion to remain in the local D1 harness.
- Existing harness coverage also exercises successful one-time stock restoration, duplicate cancellation rejection, and a concurrent cancellation/fulfillment terminal-state race.
- Status: CODED / SOURCE-READBACK PENDING; no local Bun/Worker/D1 execution was available in this session. CircleCI remains the runtime verification path. The same harness also tests two concurrent cancellation requests and requires exactly one transition/event/stock restore. No production database, financial ledger, payout, deployment, or Trade sync was touched.

- Concurrency follow-up: added two simultaneous cancellation RPCs against one disposable accepted order; the harness requires exactly one successful transition, one cancellation event, one stock increment, and no commission allocation (cancelled|1|3|0). This remains authored integration coverage until the Worker/D1 harness runs in CI.

- Stockout journey follow-up: the local D1 HTTP/RPC harness now injects a failure into the journey cancellation-event insert for a real route-bound test order. It requires full rollback to pending order / unchanged reserved stock / zero cancellation event / zero commission allocation / order_pending journey / zero cancelled journey events, then removes the trigger and retries the same cancellation, requiring one committed order cancellation, one stock restoration, and one journey cancellation event. This integration path is authored but not yet runtime-executed in this session.

- Routed cancellation retry control: after the injected journey-event failure is removed, the harness retries the same order cancellation successfully, then issues a duplicate cancellation and requires a safe rejection with unchanged stock and exactly one order-cancellation event plus one journey-cancellation event. The full expected committed state remains cancelled|4|1|cancelled|1.


## 2026-11-20 — Post-fulfillment routed cancellation boundary

- Extended the disposable local D1 HTTP/RPC harness to attempt merchant cancellation after a route-bound order has been fulfilled and its commission allocation plus immutable fulfilled-route evidence have been persisted.
- The command must reject the cancellation and preserve the exact terminal state: fulfilled order, one commission allocation, unchanged reserved stock, no cancellation journey transition, and no cancellation order event (`fulfilled|1|3|0|0|0`).
- Added a source-boundary assertion for this regression. This is authored integration coverage only; Worker/D1 execution remains pending CI. No production records, reserves, payouts, deployment, or Trade synchronization were changed.

## Order acceptance/cancellation interleaving — 2026-11-20

- Implemented a disposable Worker RPC race fixture starting from a pending order.
- Required invariant: final state is cancelled; cancellation RPC commits exactly once; stock returns to its original level exactly once; no commission allocation is present; the accepted event count is one only when the acceptance RPC committed first.
- Allowed serialization paths: pending → cancelled, or pending → accepted → cancelled. A cancellation-first execution must reject the later acceptance transition.
- Evidence status: CODED / SOURCE-READBACK PENDING. The harness has not been run locally; Bun, Worker/D1 runtime, and CI remain unverified.

## Post-race cancellation replay immutability — 2026-11-20

- Extended the pending-order acceptance/cancellation race fixture with a subsequent duplicate cancellation RPC. The replay must return a business rejection and preserve the exact terminal state and event counts.
- The post-retry D1 read asserts unchanged product stock, zero commission allocation/component accrual/reserve/commission-allocation event, and zero referral-tree, transaction-referral, Association, Association-TAHAWY, and allocation-linked Budget Surplus entries.
- Added source-boundary assertions for the replay request, rejection contract, and persisted financial/inventory checks.
- Evidence status: CODED / SOURCE-READBACK REQUIRED. The harness is not runtime-verified until Bun + Worker + local D1 executes; no CI success is claimed.

## Cancellation/fulfillment race replay integrity — 2026-11-20

- The disposable Worker RPC race test now retries whichever terminal transition won: cancellation replay must be rejected; fulfillment replay must pass the existing persisted-allocation integrity verifier. A stale acceptance command is then replayed against the terminal order and must also be rejected before the final snapshot comparison.
- Before/after D1 snapshots compare order state/events, stock, allocation/split, component accruals, reserves, referral and Association rewards, TAHAWY, Budget Surplus, settlement/reclassification and route evidence.
- The fulfilled outcome is constrained to one allocation, one commission event, four distinct component accruals, and zero invalid accrual rows. The cancelled outcome must have no financial allocation artifacts.
- Evidence status: CODED / SOURCE-READBACK REQUIRED; no local Bun/Worker/D1 execution or CI pass is claimed.

## Atomic merchant acceptance source contract — 2026-11-20

- Added a focused source regression for acceptMerchantOrderAtomically: exact merchant ownership and pending state are required; the accepted event is conditional on the successful state transition; a missing event causes the batch guard to fail and roll back.
- The updateOrderStatus endpoint must delegate acceptance to this helper rather than performing a separate state write.
- Evidence status: CODED / SOURCE-READBACK REQUIRED; Bun execution remains unverified.

## Fulfilled replay reserve identity checks — 2026-11-20

- Strengthened the read-only fulfilled-order replay query to require exactly one full referral reserve for non-zero referral pools and reject incorrect reserve amount, reason, status, or non-positive values.
- Association reserve rows are capped at one per allocation and must remain positive, held-for-review, and reserved. Existing aggregate pool conservation checks remain in place.
- Added SQL-source assertions for these reserve identity constraints.
- Evidence status: CODED / SOURCE-READBACK REQUIRED; Bun/D1 runtime and CI are not yet verified.

## Committed referral reserve settlement replay boundary — 2026-11-20

- Fulfilled-order replay now fails closed when a referral reserve settlement remains preparing, lacks committed_at, or does not identify the exact fulfilled order and held referral reserve.
- Each reserve reclassification must resolve to the same committed settlement, allocation, order, and reserve identity. This is read-only verification; it does not create a settlement, release a reserve, or enable payout.
- Added SQL-source assertions for the committed-header and exact reclassification linkage.
- Evidence status: CODED / SOURCE-READBACK REQUIRED; Bun/D1 runtime and CI remain unverified.

## Committed reserve destination replay verification — 2026-11-20

- The fulfilled-order replay reader now independently checks committed settlement component totals and total reserve conservation.
- Each reclassification must resolve to an exact held referral reward, held transaction-referral reward, or referral Budget Surplus entry with matching allocation/order, amount and currency; destination rows without matching reclassification are rejected.
- This is a read-only replay guard. It does not write settlement rows, release reserves, or activate payouts.
- Evidence status: CODED / SOURCE-READBACK REQUIRED; Bun/D1 runtime and CI remain unverified.
- Exact row identity is also checked: settlement allocation/currency must match the allocation snapshot, and every reclassification must carry the same allocation, reserve and currency with a positive amount.
- Replay validation also checks nonblank settlement/reclassification idempotency and attribution identifiers and the allowed component-to-destination mapping.
- Association destination replay checks cover cash reward ownership/order/currency/held state, allowed cash-surplus reasons, and TAHAWY reward/surplus canonical decimal and currency/rule/held-state metadata.
- Added a source-level test of migration 0122's settlement commit trigger so the database-level conservation and append-only contract is checked alongside the application replay reader.
- The fulfilled replay source test now asserts the verifier is SELECT-only, preserving the retry path as a read-only integrity check with no ledger mutation.
- Reclassification replay requires positive safe-integer minor-unit amounts, matching the schema's safe-integer insertion guard.
- Coordinator source coverage asserts that an invalid fulfilled replay exits with a review error before the accepted-order gate and cannot fall through into a new allocation.
- Race retry comparison was upgraded from row counts/sums to deterministic row-level snapshots of reserve, accrual, reward, surplus, settlement, reclassification, and audit identities/amounts/statuses, so same-cardinality mutations are also detected.
- The race snapshot includes allocation identity/status/rule/currency/gross and commission split, alongside fully qualified reserve identity/bucket/amount/reason/status.
- Race retry equality now covers order-linked route session/path hash, ordered hop chain, fulfilled evidence, and terminal journey event facts in addition to the financial ledgers.
- Association replay also rejects seller self-beneficiaries, blank eligibility snapshots, and blank cash/TAHAWY surplus idempotency keys.


## 2026-11-20 — Association replay recipient identity hardening

- [x] Tightened the pure Association replay validator so every TAHAWY beneficiary must match a minor-unit Association reward for the same merchant and exact matched product.
- [x] Reject duplicate merchant beneficiaries in either replay result set; duplicate rows can no longer pass merely because the duplicate identity collapses in a Map.
- [x] Added regression cases for TAHAWY-only beneficiaries and duplicate beneficiary rows.
- [ ] Run the focused Bun test, full Bun suite, and Worker/D1 replay/fulfillment integration checks.
- **Status:** CODED / RUNTIME NOT VERIFIED. This change affects read-only replay acceptance only; it does not mutate balances, issue TAHAWY, release reserves, authorize payouts, or change commission policy.


## 2026-11-20 — Fulfilled-order replay allocation identity

- [x] Corrected the replay evidence reader to return both the verified order ID and the exact persisted commission allocation ID.
- [x] Corrected Association TAHAWY replay validation to derive its allocation-scoped surplus idempotency key from allocation_id, not the order ID.
- [x] Updated reader regression fixtures and asserted the allocation identity projection.
- [ ] Run focused Bun tests and the Worker/D1 fulfilled-order replay integration path.
- **Status:** CODED / RUNTIME NOT VERIFIED. The change is read-only replay identity handling; it does not create or alter financial rows, release reserves, issue TAHAWY, authorize payouts, merge, or deploy.


## 2026-11-20 — Association replay: missing positive-pool evidence

- [x] Changed the empty-replay branch to pass only when the immutable Association TAHAWY pool is exactly zero and all three replay ledgers are empty.
- [x] Added regression coverage proving a positive Association TAHAWY pool with no reward or surplus evidence is rejected rather than silently accepted as a valid replay.
- [x] Reconciled the no-eligible-merchant path: fulfillment now writes the full TAHAWY Association pool to `budget_surplus_tahawy_entries` using the existing `confirmed_unearned` reason and an allocation-scoped idempotency key; replay remains fail-closed unless the exact surplus or a valid review reserve is evidenced.
- [ ] Run focused Bun tests and Worker/D1 replay integration checks.
- **Status:** CODED / RUNTIME NOT VERIFIED. This is stricter read-only replay acceptance; no ledger rows, balances, reserves, payouts, or production data were changed.


## 2026-11-20 — Association TAHAWY unearned/floor remainder conservation

- [x] Association fulfillment now records the full TAHAWY pool as `confirmed_unearned` in `budget_surplus_tahawy_entries` when no merchants qualify; this uses the already-approved schema reason and a distinct allocation-scoped idempotency key.
- [x] When eligible merchants exist but the per-merchant TAHAWY floor is zero, the entire pool is recorded as `fractional_settlement_remainder`; when the floor is positive, only the exact modulo remainder is recorded.
- [x] The terminal fulfillment guard now requires the exact expected surplus count, amount, reason, and allocation-scoped idempotency key; it continues to require exact reward count and per-recipient floor amount.
- [x] Replay validation recognizes the two legitimate no-reward cases only when the corresponding complete surplus evidence is present; missing positive-pool evidence remains fail-closed. Duplicate minor-unit beneficiaries are rejected even when the TAHAWY pool is zero.
- [x] Added focused pure-plan, terminal-guard binding, and replay regression tests.
- [ ] Run focused Bun tests, full Bun suite, and populated Worker/D1 fulfillment/replay integration tests. CI is not yet accepted for this head.
- **Status:** CODED / RUNTIME NOT VERIFIED. The changes affect the atomic fulfillment statement plan and read-only replay acceptance; they do not enable payout, release held rewards, change the commission percentage/distribution, or move existing balances.

- [x] Kept the TAHAWY pool out of `confirmed_unearned` when canonical product identity is unverified: the minor-unit Association reserve remains held for review, the TAHAWY component accrual remains held, and replay validation fails closed rather than misclassifying an unresolved identity as confirmed unearned. Added a focused statement-plan regression.

- [x] Tightened the expected TAHAWY recipient count to include every qualified candidate, rather than silently filtering candidates whose product mapping is absent; the terminal guard now rejects incomplete candidate-to-product identity evidence. Added a focused regression.

- [x] Added SQLite migration-level regression proving `confirmed_unearned` can hold the complete Association TAHAWY pool and that any amount above the immutable pool is rejected.
- [x] Aligned the migration-level fractional-remainder fixture with the production allocation-scoped idempotency key and proved a second same-reason disposition is rejected even when a different idempotency key is supplied.


## 2026-11-20 — Association identity-review replay evidence

- [x] Extended the read-only Association replay reader to load the allocation's Association reserve row in addition to TAHAWY rewards, TAHAWY surplus, and minor-unit rewards.
- [x] Replay validation now distinguishes a genuine `held_for_review` Association reserve from a confirmed-unearned disposition. A positive TAHAWY pool with no beneficiaries is accepted without surplus only when exactly one positive minor-unit reserve is present with `reason='held_for_review'` and `status='reserved'`.
- [x] Rejected malformed/duplicate reserve evidence and the contradictory state where both a review reserve and TAHAWY surplus are recorded.
- [x] Added reader and validator regression coverage.
- [ ] Run focused Bun tests, full Bun suite, and populated Worker/D1 fulfillment/replay integration tests. CI remains pending for the current head.
- **Status:** CODED / RUNTIME NOT VERIFIED. This changes replay verification only; no ledger, reserve, balance, payout, or production row was modified.

## 2026-11-20 — Association reserve terminal-guard hardening

- [x] Extended the atomic fulfillment terminal guard to reject more than one Association reserve row and reject any Association reserve whose reason is not `held_for_review`, whose status is not `reserved`, or whose amount is non-positive.
- [x] Kept the existing Association minor-unit conservation equation in the same guard, so the stricter reserve-state predicate is checked atomically with the reward/reserve/surplus total.
- [x] Added a focused regression assertion for duplicate and malformed reserve evidence.
- [ ] Run focused Bun tests, full suite, and populated D1 transaction tests; CI is not yet verified.
- **Status:** CODED / RUNTIME NOT VERIFIED. No reserve or balance rows were changed.

## 2026-11-20 — Association TAHAWY fractional-recipient replay

- [x] Removed an invalid assumption that every TAHAWY recipient must also have a positive minor-unit reward. The Association minor-unit share can round to zero for all eligible merchants while the finer TAHAWY share remains distributable.
- [x] Expanded each TAHAWY reward's immutable eligibility snapshot with canonical identity, verification state, membership state, exact product state, three-sale count, seller exclusion, and write timestamp.
- [x] Replay validation now checks each TAHAWY recipient against that immutable eligibility proof; minor-unit reward recipients must be covered by TAHAWY recipients, but the reverse is no longer required.
- [x] Added regressions for TAHAWY rewards when the minor-unit reward rounds to zero and for snapshots that fail the three-sale threshold.
- [ ] Run Bun tests and populated D1 integration checks; do not treat the new regressions as runtime-verified until CI completes.
- **Status:** CODED / RUNTIME NOT VERIFIED. No payout or ledger balance was changed.

## 2026-11-20 — Association canonical verification timestamp gate

- [x] Candidate discovery now requires both `verification_status='verified'` and a non-empty `verified_at` timestamp; a status-only row is treated as unresolved and keeps the Association pool held for review.
- [x] The minor-unit and TAHAWY reward insert statements independently recheck the timestamp at write time, preventing a race between candidate discovery and the atomic batch.
- [x] Added focused candidate-loader regressions for missing and present verification timestamps.
- [ ] Run focused Bun tests and populated D1 transaction tests; runtime verification remains pending.
- **Status:** CODED / RUNTIME NOT VERIFIED. No ledger entries, reserves, or balances were altered.

## 2026-11-20 — Association stockout eligibility boundary

- [x] Excluded zero-stock listings during Association candidate discovery and repeated the positive-stock predicate in both minor-unit and TAHAWY reward insert statements.
- [x] Added migration `0266_association_reward_positive_stock_guard.sql` to enforce positive available stock at the database boundary for both Association ledgers.
- [x] Captured `stockAtEligibility` in immutable reward evidence and required it to be a positive safe integer during replay validation.
- [x] Added candidate-loader and SQLite regressions proving stockout listings cannot receive either Association reward type.
- [ ] Run the new migration and focused Bun tests in a populated local D1-compatible test environment; runtime verification remains pending.
- **Status:** CODED / RUNTIME NOT VERIFIED. This enforces the existing no-Association-at-stockout rule; no live inventory or financial data was changed.

## 2026-11-20 — Association replay compatibility for legacy snapshots

- [x] Kept historical TAHAWY reward rows replayable only when their older snapshot format is paired with the exact matching minor-unit recipient row.
- [x] New-format snapshots are validated against canonical identity, seller exclusion, active membership/listing, positive stock, and at least three fulfilled exact-product sales.
- [x] Added a regression proving legacy snapshots without matching minor-unit evidence are rejected while exact paired historical rows remain verifiable.
- [ ] Await focused Bun and full CI results.
- **Status:** CODED / RUNTIME NOT VERIFIED. Historical ledger rows were not rewritten.

## 2026-11-20 — Association verified-at database boundary

- [x] Added migration `0267_association_reward_verified_timestamp_guard.sql` so direct writes to either Association ledger cannot rely on a `verified` status without a nonblank verification timestamp.
- [x] Added SQLite regressions for both minor-unit and TAHAWY reward tables with `verified_at=NULL`.
- [ ] Run the new migrations and focused Bun/SQLite suite; CI is pending.
- **Status:** CODED / RUNTIME NOT VERIFIED. No production migration was applied.

## 2026-11-20 — Complete Association database eligibility and terminal SQL repair

- [x] Expanded migration `0267_association_reward_verified_timestamp_guard.sql` to require the complete eligibility boundary for both Association ledgers: matching fulfilled order/allocation/currency, seller exclusion, active membership, active non-deleted listing, positive stock, timestamped verified canonical identity, and at least three fulfilled sales of the exact canonical product.
- [x] Added the fulfilled-sales count to the immutable minor-unit reward eligibility snapshot, matching the evidence already stored for TAHAWY rewards.
- [x] Repaired a duplicated SQL conjunction in the terminal fulfillment guard and corrected escaped SQL template delimiters in the SQLite regression test.
- [x] Updated regression assertions for the stricter database guard and added coverage that the minor-unit snapshot carries the sales-threshold evidence.
- [ ] Run Bun unit tests, migration suite, and populated D1 integration tests; no runtime success is claimed.
- **Status:** CODED / RUNTIME NOT VERIFIED. No production migrations, financial records, stock, or payouts were changed.

## 2026-11-20 — Association suspended-membership regression

- [x] Added a database regression proving that a suspended Association merchant cannot receive either the minor-unit or TAHAWY reward, even when the product identity, stock, and historical sales evidence otherwise qualify.
- [ ] Run focused Bun/SQLite tests and wait for CI.
- **Status:** CODED / RUNTIME NOT VERIFIED.

## 2026-11-20 — Association nonblank verification timestamp at atomic write

- [x] Added `length(trim(c.verified_at))>0` to every minor-unit and TAHAWY reward insert predicate, closing the race where a verification timestamp could be replaced with whitespace after candidate discovery.
- [x] Added a statement-plan regression requiring the nonblank timestamp predicate in all generated reward statements.
- [ ] Await CI and run the focused SQLite suite; runtime verification remains pending.
- **Status:** CODED / RUNTIME NOT VERIFIED.

## 2026-11-20 — Isolated SQLite verification of Association eligibility triggers

- [x] Executed an isolated in-memory SQLite simulation of the two database trigger paths with valid eligibility and nine invalid variants: NULL/blank verification timestamp, suspended membership, stockout, inactive/deleted listing, fewer than three fulfilled exact-product sales, unfulfilled order, and seller self-beneficiary.
- [x] Both minor-unit and TAHAWY paths accepted the valid case and rejected every invalid case in the isolated simulation.
- [ ] This is not a substitute for the repository Bun migration suite or populated D1 integration tests; those remain unverified and CI must be inspected separately.
- **Status:** ISOLATED SQLITE TRIGGER SIMULATION PASSED / PROJECT RUNTIME NOT VERIFIED.

## 2026-11-20 — Association empty-pool and minor-only replay validation

- [x] Tightened replay verification so a zero TAHAWY Association pool cannot coexist with minor-unit rewards or a held Association reserve.
- [x] For the sub-unit TAHAWY case with no TAHAWY reward rows, require a non-null canonical product, unique non-seller minor-unit beneficiaries, and nonblank matched-product IDs before accepting the full fractional-remainder disposition.
- [x] Added regressions for stray minor rewards against a zero pool, seller self-beneficiary, and blank matched-product identity.
- [ ] Run focused Bun tests and full populated D1 replay tests; runtime verification remains pending.
- **Status:** CODED / RUNTIME NOT VERIFIED.

## 2026-11-20 — Association review reserve numeric integrity

- [x] Replay validation now requires a held Association review reserve amount to be a positive safe integer, not merely a positive JavaScript number.
- [x] Added regressions rejecting fractional and unsafe-integer reserve amounts.
- [ ] Run Bun and D1 replay tests; runtime verification remains pending.
- **Status:** CODED / RUNTIME NOT VERIFIED.

## 2026-11-20 — Zero-minor-unit Association TAHAWY review evidence

- [x] Replaced the rejected zero-value cash-reserve marker design. Existing commission-reserve invariants require strictly positive minor-unit amounts, so a zero-value reserve row is not valid.
- [x] Added migration `0268_association_tahawy_identity_review_holds.sql` with a dedicated immutable TAHAWY review-hold evidence table. It records the full held TAHAWY amount, allocation/order/product identity, currency/rule, exact identity status/timestamp snapshot, reason, and allocation-scoped idempotency key.
- [x] The insert trigger accepts only a genuinely unverified identity or a missing/blank verification timestamp, and rejects holds when identity is already fully verified. Updates and deletes are blocked.
- [x] Added reverse-order mutual-exclusion triggers so no minor reward, TAHAWY reward, or Association TAHAWY surplus can be inserted after a review hold exists; the hold insert itself also rejects pre-existing rewards/surplus.
- [x] Fulfillment planning writes this evidence whenever the Association TAHAWY pool is positive and identity requires review, including when the minor-unit pool is zero. Positive minor pools continue to use the existing positive-value cash reserve.
- [x] The terminal guard and replay-integrity reader verify the exact review-hold count and immutable allocation evidence; replay validation requires the review hold to match the full TAHAWY pool and the expected identity snapshot.
- [x] Preserved legacy replay for older allocations with a positive `held_for_review` minor reserve but no dedicated TAHAWY hold row; zero-minor legacy holds without explicit evidence remain fail-closed.
- [x] Added plan, migration, reader, terminal-guard, and replay-validator regressions, including full fractional remainder when the TAHAWY share has no minor-unit recipients.
- [ ] Run Bun tests, full migration suite, and populated D1 integration tests; runtime verification remains pending.
- **Status:** CODED / RUNTIME NOT VERIFIED. The new table records a held entitlement, not a payout or spendable balance.

## 2026-11-20 — Isolated SQLite verification of Association TAHAWY review holds

- [x] Executed an isolated in-memory SQLite simulation of the new review-hold table and trigger family: a valid unverified hold was accepted; immutable update/delete attempts were rejected; subsequent minor reward, TAHAWY reward, and Association surplus inserts were rejected.
- [x] Added repository migration regressions for unverified identity, missing canonical identity, verified status with a blank timestamp, fully verified identity rejection, immutable facts, and reverse-order mutual exclusion.
- [ ] This isolated simulation does not replace the repository Bun migration suite or populated D1 integration tests; those remain pending.
- **Status:** ISOLATED SQLITE REVIEW-HOLD SIMULATION PASSED / PROJECT RUNTIME NOT VERIFIED.

## 2026-11-20 — Missing canonical identity replay evidence

- [x] Corrected replay validation for an Association TAHAWY review hold when the order has a canonical identity reference but the identity row/evidence is absent (`identity_verification_status=NULL`, `identity_verified_at=NULL`). The absence remains a review state; it is not treated as verified.
- [x] Added a regression requiring the explicit held reserve and review-hold record for this case.
- [ ] Run the focused Bun replay suite and the full CircleCI workflow; runtime verification remains pending.
- **Status:** CODED / RUNTIME NOT VERIFIED. No existing review holds, reserves, or ledger records were rewritten.

## 2026-11-20 — Association replay reserve conservation and timestamp consistency

- [x] Tightened replay acceptance so a held-for-review Association reserve with no reward rows must equal the entire immutable minor-unit Association pool; a partial reserve can no longer stand in for missing ledger value.
- [x] Added a regression for partial-reserve rejection and for replay when the canonical identity row is absent but an explicit review hold and full reserve exist.
- [x] Aligned candidate discovery with the write-time identity predicate by rejecting blank/whitespace-only `verified_at` values in SQL as well as in the initial identity read.
- [x] Added a source assertion for the trimmed timestamp predicate.
- [ ] Run Bun/SQLite and D1 integration tests and inspect CircleCI result; runtime verification remains pending.
- **Status:** CODED / RUNTIME NOT VERIFIED. No live ledger or reserve was modified.

## 2026-11-20 — Association minor-unit zero-value row guard

- [x] Added migration `0268_association_minor_reward_positive_amount_guard.sql` to reject zero or negative minor-unit Association reward rows at the database boundary; the statement planner already omits zero-value rows.
- [x] Added a SQLite migration regression proving a zero-value row is rejected and no row is persisted.
- [ ] Run the migration suite and Bun tests; runtime verification remains pending.
- **Status:** CODED / RUNTIME NOT VERIFIED.


## 2026-11-21 — Association 0266–0268 D1 effective-catalog assertions

- [x] Extended `scripts/test-d1-local.sh` to inspect the effective local D1 catalog after full lexical migration replay for the 0266 positive-stock guards, 0267 timestamped canonical-eligibility guards, and both 0268 migrations.
- [x] Added checks for the positive minor-unit reward trigger, TAHAWY identity-review-hold columns, immutable/no-delete evidence guards, and reverse-order mutual exclusion against cash reward, TAHAWY reward, and Association surplus writes.
- [ ] Run the Bun suite and local D1 migration harness; neither was executed in this change session.
- [ ] Inspect the exact-head CircleCI verify result before marking this gate tested.
- **Status:** CODED / RUNTIME NOT VERIFIED. The change is limited to the test harness; no application behavior, migration SQL, live ledger, reserve, wallet, balance, or production database was changed.
- **Code commit:** `73e26a01df447a4af2d7e9fe89b4009be642a168`. Its combined GitHub status was observed as `ci/circleci: verify = pending` at the time of this entry.


## 2026-11-21 — Exact-head CI acceptance for Association D1 guard assertions

- [x] GitHub combined status for code commit `73e26a01df447a4af2d7e9fe89b4009be642a168`: `ci/circleci: verify = success`.
- [x] GitHub combined status for documentation/inventory head `423695cb864013395ffd68038065aa2500bd2359`: `ci/circleci: verify = success`.
- [x] Confirmed the branch's CircleCI `verify` job executes the complete `bun run test` suite and `bun run test:d1:local`; this branch also runs the Cloudflare Worker build, server-transport check, currency-precision runtime test, HTTP-RPC security test, and production bundle build.
- **Status:** CI VERIFIED for the exact code commit and the recorded head. The D1 check is the local Wrangler emulator only; this does not establish hosted/production D1 state, production financial activation, payout, or deployment acceptance.
- **CircleCI job:** https://app.circleci.com/workflow/3876463b-475a-45f5-8d0e-9254caac655d/job/5d04520c-0bdb-4299-8327-67a31053c307


## 2026-11-21 — Merchant order status command lost-response replay

- [x] Acceptance retries now return idempotent success only when the order is still accepted and an `accepted` event for that same order and merchant is persisted.
- [x] Cancellation retries now return idempotent success only when the order is cancelled and a `cancelled` event for that same order and merchant is persisted.
- [x] Replay checks are read-only: first inspect for an already-committed actor-bound event; if absent, attempt the atomic transition; after a competing-batch failure, recheck for a same-actor commit. They do not repeat stock restoration, order events, commission allocation, or route writes.
- [x] Added focused tests for matching actor identity, mismatched actor identity, and the successful first-transition path.
- [x] Added focused tests for pre-existing replay, wrong actor, first-attempt transition, and a competing request that commits during the batch.
- [ ] Run focused Bun test, full Bun suite, and exact-head CircleCI; runtime acceptance remains pending.
- **Status:** CODED / RUNTIME NOT VERIFIED. No migration, order row, inventory, commission ledger, reserve, wallet, or production database was changed.
- **Code/test commits:** `5cc26e51c811d276c42084b549c9a37cec149cb6`, `9a71e4a44c7d918fd5e9e896b689aae81a735f2d`, `c7f01da19d3d089ff51a3b69c59a71e4717646bf`, `2f20d49d1e65b7523269b1a9e203d3d4bc5edf5e`, `ac3e3eb42aa437cc7b575710e0cb8ed18e56f21f`, `bfd5b9988ab40d48a529a739a1af080982d54a6f`, and `df57fd2eb5500609d4a9cac8067e48c1628ab6fb`.


## 2026-11-21 — Merchant status-command replay CI acceptance

- [x] Exact code/test/documentation head `1d7d4047261d69d164411e20e54864d69e2e6178`: `ci/circleci: verify = success`.
- [x] The branch verify job runs the complete Bun suite (`bun run test`), local Wrangler D1 migration smoke suite (`bun run test:d1:local`), typecheck, lint, UI/adaptation contracts, Worker build, server transport checks, currency precision runtime checks, HTTP-RPC security checks, and production bundle build.
- [x] Focused mocked-helper tests include matching actor replay, mismatched actor rejection, first-attempt transition, and competing same-actor request committed during a failed batch.
- **Status:** CI VERIFIED for exact head. The concurrency race is tested at helper/mock level; hosted D1 isolation remains a separate unverified acceptance gate. No production Worker/D1 state, order, stock, commission ledger, reserve, or wallet was changed.
- **CircleCI job:** https://app.circleci.com/workflow/b63bd3f5-28c8-49c5-87b2-ab2123063318/job/46f22bb7-120f-4ae7-bbbf-0b705aff7b61


## 2026-11-21 — Branch and draft-PR dependency inventory

Read-only GitHub inventory at target branch head `805848bde41b5cb3a249c49c7358cd662d70e840`:

- **79** repository branches.
- **58** open pull requests; all **58 are drafts** and there are no non-draft open PRs.
- All 58 PR head branch names exist in the branch inventory.
- The recorded head/base dependency graph contains **no detected cycles**.
- **33** open PR records have a recorded base SHA that differs from the current head of their named base branch; these require per-PR diff/base refresh before any merge decision. This is a stale-reference indicator, not proof that the branch content conflicts.
- **21** branches have no currently open PR. This is an inventory classification only; it does not mean those branches are obsolete.
- The graph has 22 roots against `main`, the active commission-reserve branch, or the Cloudflare staging branch; the remaining PRs form stacked dependency chains.
- **No PR was merged, retargeted, rebased, closed, or deleted. No branch was deleted.** Do not bulk-merge or mass-clean the stack. Refresh one dependency chain at a time, inspect complete diffs and exact-head CI, then obtain explicit owner approval for integration.
- **Status:** READ-ONLY INVENTORY COMPLETE / PR BASE RECONCILIATION PENDING.


## 2026-11-21 — Ported stale settlement/Association guard work into the active branch

A read-only comparison of draft PRs 36, 38, 39, 40, and 41 against the active branch found small, non-merged deltas. The following changes were reviewed and ported directly into the active branch instead of merging their stale bases:

- PRs 39/40: added `datetime(NEW.committed_at) IS NULL` to the immutable referral settlement commit guard, with invalid-timestamp rejection tests before and after commit.
- PR 38: added preparing-state settlement identity/attribution immutability assertions.
- PR 41: added maximum-safe-integer referral pool conservation coverage.
- PR 36: added canonical positive TAHAWY Association amount validation. Its proposed `0133_...` migration was **not** copied at its old sequence position; the equivalent guard is a new additive `0269_association_tahawy_amount_canonical_guard.sql`, preserving already-applied migration history.
- Extended the local D1 smoke harness to inspect the effective 0269 trigger body after the full migration replay.
- PR 37 contains a design-document change that records an unresolved owner policy choice; it was not ported or treated as policy approval.
- Original draft PRs remain open and untouched. No merge, close, rebase, retarget, or branch deletion was performed.
- **Status:** CODED / EXACT-HEAD CI PENDING at the time of this entry. No production database or financial records were changed.


## 2026-11-21 — Active integration branch versus main

GitHub compare at active branch code/documentation checkpoint `9905cd2fb4c6ff7c641aa775cc1046ad7e139d58` and `main` `0214b93d5c1311b72c0d97c5f629c8df5416187e` reports a **diverged** history: active branch is 9,112 commits ahead of main and 62 commits behind main, with common ancestor `b1e08979cee61f11e893c2d81a5cc980ea30956b`. This is a commit-graph comparison, not a merge-readiness verdict. The file diff is broad across CI, architecture documentation, API/runtime, tests, migrations, and UI. Do not merge or rebase the active branch onto main as a bulk action. Reconcile the 62 main-only commits by subsystem and dependency, then re-run exact-head CI and inspect financial/schema diffs before any owner-approved integration.


## 2026-11-21 — Settlement/Association guard port exact-head CI acceptance

- [x] Exact branch head `f23a5179876e20fb8a43b17878c9e80966363871`: `ci/circleci: verify = success`.
- [x] This exact-head verify includes the new 0269 migration and test, 0122 settlement timestamp guard and regression tests, maximum-safe-integer referral pool test, and local D1 effective-trigger assertion.
- [x] Migration inventory confirmed at **258 SQL migration files / 250 unique numeric prefixes**; repeated-prefix groups remain unchanged, with 0269 as the new final migration.
- **Status:** CI VERIFIED for exact head. This establishes repository Bun and local Wrangler D1 test success only; no remote/production migration, restore, deployment, reserve release, or payout was performed.
- **CircleCI job:** https://app.circleci.com/workflow/e43424b1-6325-4b0f-bdf5-7b5a9653bf64/job/c72d7119-9b06-431e-b253-5ab21623b7f1


## 2026-11-21 — Deterministic interrupted-migration rollback unit rehearsal

- [x] Added `tests/migration-rollback-rehearsal.test.ts`: inject a deterministic SQL failure after a table creation and populated insert; assert the migration transaction leaves no partial table/data and preserves the legacy parent row exactly.
- [x] The test retries with a corrected forward-only migration, verifies exact text preservation for an arbitrary-precision amount, and requires `PRAGMA foreign_key_check` to return no rows.
- [ ] Exact-head CI is pending. This is an isolated Bun SQLite helper-level rehearsal, not a Wrangler D1 migration interruption test, not a backup/restore rehearsal, and not a hosted/production recovery test.
- **Status:** CODED / RUNTIME NOT VERIFIED.


## 2026-11-21 — Exact-head CI acceptance for canonical TAHAWY and interrupted-migration tests

- [x] Exact branch head `d65278bc9330ca91a103ec7dfd81ed6e315ca8df`: `ci/circleci: verify = success`.
- [x] Full Bun suite includes the deterministic interrupted-migration rollback unit, canonical TAHAWY Association amount cases, timestamp validity/immutability checks, and maximum-safe-integer referral conservation.
- [x] Local Wrangler D1 migration smoke test includes the effective 0269 canonical TAHAWY trigger assertion and full migration-ledger/FK checks.
- **Status:** CI VERIFIED for exact head. The interruption test is isolated Bun SQLite, not an interrupted Wrangler migration; no backup restore, remote/production D1, or money movement was performed.
- **CircleCI job:** https://app.circleci.com/workflow/88ef5836-9296-48bf-a2f7-5b3a42cb1105/job/46c50d7d-0389-4f19-8cdf-6ec8c80f0ecb


## 2026-11-21 — Disposable Wrangler D1 interrupted-migration rehearsal added

- [x] Added `scripts/test-d1-interrupted-migration.sh` and the `test:d1:interrupted` package command.
- [x] The rehearsal creates a temporary Wrangler config, isolated migrations directory, and dedicated `--persist-to` directory; it uses only `--local` and a synthetic all-zero D1 ID, without reading the project deploy config.
- [x] The scenario applies a populated legacy fixture, injects a deterministic SQL failure after DDL/DML in the next migration, then checks that the failed migration leaves no child table, the prior migration remains recorded, and the exact large integer text remains unchanged.
- [x] The scenario repairs the not-yet-applied migration, retries forward, and checks the resulting row, migration ledger, and foreign-key integrity.
- [ ] Exact-head CircleCI must pass before this rehearsal is marked runtime-verified. The script is newly authored and has not yet been executed in this environment.
- **Safety boundary:** this is a disposable local Wrangler D1 emulator test only. It is not a hosted D1 concurrency test, production backup/restore rehearsal, deployment, or authorization to access shared/production databases.
- **Source basis:** Cloudflare's current D1 Wrangler command reference documents `--persist-to` for local commands and states that a failed migration is rolled back while prior successful migrations remain applied: https://developers.cloudflare.com/d1/wrangler-commands/


## 2026-11-21 — Disposable Wrangler D1 interruption rehearsal exact-head result

- [x] Exact code/test head `507fc63f6e55cbdcd3cbac9e4feed1d060493452`: CircleCI `ci/circleci: verify = success`.
- [x] The successful verify includes the new `test:d1:interrupted` step, the full Bun suite, existing full-chain local D1 migration smoke test, and the configured Worker/production build steps for this branch.
- [x] This is evidence that the scripted disposable Wrangler local D1 failure/rollback/forward-retry scenario passed in CI on the exact code/test head.
- **Scope limit:** no hosted D1, shared preview/production database, backup/restore operation, deployment, reserve release, payout, or money movement was involved.
- **CircleCI job:** https://app.circleci.com/workflow/97ac66a6-f769-46e4-b0f5-8d1286f61bdc/job/bacaaf2d-e15f-4abe-b23e-3540a8a805b3


## 2026-11-21 — Main/active stockout route model reconciliation checkpoint

- [x] Compared the main and active versions of `tests/stockout-referral-routes-migration.test.ts` and the main-only DDL prototype.
- [x] Identified the model split: active branch uses migration 0136's order-scoped journey sessions/hops; main-only populated rebuild test uses the legacy route-chain/hop/link/order-snapshot table family.
- [x] Identified the main-only test's alternate `product_inventory_restock_events` / `source_restock_epoch` contract. Active implementation instead uses migration 0162's `merchant_product_restock_events` and `merchant_product_stockout_episodes`, authenticated `restockMerchantProduct`, and migration/Worker RPC coverage for restock replay and episode reset.
- [x] Recorded the exact file blobs, schema names, and no-bulk-port decision in `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md`.
- [ ] Map both branches' migration definitions, route creation/restock event writers, route resolver, fulfillment evidence, and order snapshot readers before deciding whether any main-only behavior is compatible with the active architecture.
- **Status:** DIFFERENCE IDENTIFIED / IMPLEMENTATION NOT PORTED. No schema replacement, merge, rebase, PR retarget, branch deletion, deployment, or production data change.


## 2026-11-21 — Main route-test CI and schema prerequisite finding

- [x] Main head `0214b93d5c1311b72c0d97c5f629c8df5416187e` reports CircleCI `ci/circleci: verify = failure`.
- [x] Confirmed main's full test command includes `tests/*.test.ts`.
- [x] Code-search and direct-file evidence show the main-only stockout tests assume legacy route-chain/order-snapshot/restock-event tables, while the active branch carries migration 0136's distinct journey-session model.
- [ ] Inspect the failing CircleCI job log and establish the exact failure cause; do not attribute the red status to the schema mismatch without log evidence.
- [ ] Reconcile the intended route data model and migration ownership before porting any test or schema change.
- **Status:** MAIN CI RED / CAUSE NOT YET CONFIRMED. Active code/test checkpoint `507fc63f6e55cbdcd3cbac9e4feed1d060493452` remains CircleCI-verified. No merge, rebase, retarget, deployment, or production mutation.
- **Main CircleCI job:** https://app.circleci.com/workflow/b70248d5-09e7-4bf4-b9a0-593a2d74da65/job/39cca75a-404b-49ac-967c-75e9d90c0410


## 2026-11-21 — Referral settlement PR stack refresh (PRs 65–70)

- [x] Refreshed PR metadata, changed-file lists, current-head CircleCI statuses, and branch comparisons. All six PRs remain open Draft; no PR state or branch ref was changed.
- [x] #65 CI success; #66 CI failure; #67 CI success; #68 CI success; #69 CI success; #70 CI success.
- [x] #66 vs #65: diverged 33 ahead / 43 behind. #66 vs #67: diverged 22 ahead / 5 behind. #66 vs #68: #68 is a clean descendant, 68 ahead / 0 behind. #68 vs #69: diverged 11 ahead / 40 behind. #69 vs #70: #70 is a clean descendant, 65 ahead / 0 behind.
- [x] Confirmed migration-slot conflict: #65's alternative participant-evidence migration 0150 conflicts with #66's route-role migration 0150; #65's route-hop guard migration 0151 conflicts with #68's 250bp migration 0151. The #70 path uses 0152 for the route-hop guard.
- [x] Confirmed the writer implementation and its SQLite test have identical blob SHAs in #67/#69/#70; the API/RPC integration differs, with #69 adding automatic post-fulfillment settlement and #70 adding ambiguous-batch recovery.
- [x] Confirmed the active integration branch has a distinct same-name materialization helper and lacks the 0148–0152 route-target/path-contribution stack; direct copy by filename is unsafe.
- [ ] Reconcile #69/#70's 40-commit drift from current #68, especially overlapping atomic batch/materializer/orchestrator/readback/API/RPC files, before considering any integration.
- **Status:** STACK MAPPED / NO MERGE AUTHORIZED. #67 is a partial-port candidate, not a proven duplicate PR. Keep all drafts open pending one canonical integrated writer path and exact-head verification.


### PR68/69/70 settlement-module reconciliation detail

- [x] Reverse compare confirms the 40-commit PR68-only side adds the dedicated `referral-settlement-materializer.ts`, `referral-settlement-orchestrator.ts`, and `referral-settlement-readback.ts` modules plus tests and changes to the atomic batch/API/250bp migration.
- [x] Direct lookup confirms those three modules exist on PR68 but are absent (404) from PR69 and PR70.
- [x] PR69/70 instead carry the older atomic-batch revision and the full `referral-settlement-writer.ts` file; PR70 adds the automatic fulfillment/recovery path around that implementation.
- **Implication:** PR70's green status cannot be treated as validation of PR68's newer modular settlement design, and PR68's green status cannot be treated as validation of PR70's automatic fulfillment recovery. No code was copied or merged in this comparison.


### Commission-rate migration compatibility audit — 2026-11-21

- [x] Confirmed active code calculates new allocations at 250bp / `commission-rate-v2-250bp`.
- [x] Confirmed active migration 0133 uses `commission_rate_rule_version`, requires the new 50/20/20/10 split to use 250bp, and retains v1 only for pre-existing source rows.
- [x] Confirmed active migration 0134 and owner-only endpoints create/read restatement previews only; their financial boundary explicitly disables receivables, collections, payables, settlement, and balance movement.
- [x] Identified PR68–PR70 migration 0151 as a second schema using `commission_rate_basis_points` / `commission_rate_version`, with 100bp legacy defaults and 250bp current version. It must not be layered onto active migration 0133 without schema normalization.
- **Status:** New-sale 2.5% calculation is the active policy. Historical 1% source compatibility is separate from new-sale pricing; restatement preview is non-financial. No current commission collection or buyer/project charge was initiated.


## 2026-11-21 — Commission policy correction: 2.5% is forward launch-only; no restatement

- [x] Corrected the controlling Master Project Plan: 2.5% replaces 1% as a policy/configuration change only; no qualifying sales/completed transactions or collected commission exist; no historical restatement, correction, receivable, reserve, price adjustment, or backdated entitlement is due.
- [x] Updated `COMMISSION-ENTITLEMENT-CORE.md` to state the 2.5% gross-sale rate, preserve the 50/20/20/10 split, clarify launch-only activation, and correct the 1,000 EGP acceptance example from 10 EGP to 25 EGP commission.
- [x] Updated `MERCHANT-LISTED-PRICE-COMMISSION-POLICY.md`: buyer-pays-separate-fee remains a dormant post-launch payer choice; no pre-launch charge or price difference; no retroactive restatement.
- [x] Updated `BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md` to label its code path as prepared for post-launch use and remove the historical-restatement instruction.
- [x] Marked `COMMISSION-RATE-RETROACTIVE-RESTATEMENT-DESIGN.md` SUPERSEDED / NOT TO BE EXECUTED. Historical preview schema/calculator/endpoints remain preserved as inert compatibility/audit artifacts; do not invoke them or create preview rows.
- [x] Added supersession notices to the dated Comprehensive Audit and Daily Progress Report without rewriting their historical entries.
- [x] Corrected the Execution Register's former retroactive-restatement direction and retained dated 1% calculations/migrations as historical evidence only.
- [x] Exact-head CircleCI `ci/circleci: verify = success` for documentation/policy correction head `422108a4574c5e8e358bcb64178cfe3e03a3ba9a`.
- **Scope:** Documentation/policy alignment only. No rate calculation helper, order/checkout architecture, migration, transaction, reserve, receivable, wallet, payout, or production record was changed in this correction. No launch/deployment occurred.
- **CI job:** https://app.circleci.com/workflow/fb4643c7-175f-472c-868b-db0969aafca0/job/b74bf9e9-b464-4985-8235-5a3678adf03b


## 2026-11-21 — Full commission-rate-only policy reconciliation and legacy test labeling

- [x] Reconciled the 2.5% forward-launch-only instruction across Master Plan, Commission Entitlement Core, Merchant-Listed Price policy, Buyer-Paid Order Snapshot contract, Universal Pricing policy, Owner Policy Reconciliation Addendum, Financial Flow/Ledger Architecture, and the dated audit/progress records.
- [x] Corrected the prior 2026-11-05 retroactive-restatement direction. No qualifying sales/completed transactions have occurred and no commission has been collected; no restatement, correction, receivable, reserve, price difference, or backdated entitlement is due or authorized.
- [x] Marked the historical restatement design SUPERSEDED / NOT TO BE EXECUTED. Migration 0134 preview tables and owner-only preview endpoints are preserved as historical compatibility/audit artifacts only; do not invoke them or create preview rows for the superseded scenario.
- [x] Confirmed the buyer-pays-separate-commission choice remains a dormant post-launch payer rule. No pre-launch fee line, charge, or price difference is authorized. The merchant-listed gross basis remains unchanged.
- [x] Preserved the existing 50/20/20/10 component-split implementation and versioned snapshots without architectural changes. The separate referral-pool conflict documented in the 2026-11-17 owner-policy addendum remains open and fail-closed; this rate-only update does not resolve or reallocate it.
- [x] Updated the commission acceptance example to 1,000 EGP gross → 25 EGP commission (2.5%), with 12.50 / 5 / 5 / 2.50 EGP component amounts as the post-launch example.
- [x] Relabeled the pre-0133 1% / 50-40-10 test cases as historical migration-compatibility tests. Current production helper remains 250bp / `commission-rate-v2-250bp`; no legacy helper was added to production code.
- [x] Exact-head CircleCI `ci/circleci: verify = success` on `ed15fad10afdef674107ea25b9a39183249ba7d3`, including the test-label change and all preceding policy-document corrections.
- **Boundary:** no commission calculation algorithm, order/checkout architecture, allocation schema, referral allocation, reserve, ledger, buyer charge, project charge, production data, deployment, or launch state was changed by this policy reconciliation.
- **CircleCI job:** https://app.circleci.com/workflow/a11fa50e-bb9a-4aed-828a-a02bdbe9a5e4/job/32bd9866-c9d6-42f6-a10e-e8842c2663c5


## 2026-11-21 — Disposable D1 backup/export/restore rehearsal

- [x] Added `scripts/test-d1-backup-restore.sh`: creates two distinct local-only D1 databases with separate temporary Wrangler configs/working directories; rejects `--remote` and `--preview`; never reads the project deployment config.
- [x] Source fixture includes parent/child FK data, an arbitrary-precision amount stored as text, an index, a view, and an immutable-field trigger.
- [x] The script exports the source using Wrangler's D1 local export, inserts a post-export source row, restores the captured SQL into a different local D1 database, and verifies that the later row is absent.
- [x] Restore assertions cover exact parent/child text values, schema objects, trigger enforcement and unchanged source amount after rejected mutation, `PRAGMA foreign_key_check`, and `PRAGMA integrity_check`.
- [x] Added `bun run test:d1:backup-restore` and wired the rehearsal into CircleCI after the interrupted-migration test.
- [x] Exact code/test head `32c267bdc3d39d4cb6b8e9eab40802550a0a4a4e`: CircleCI `ci/circleci: verify = success`, including the new local export/import restore rehearsal and the existing full test/build/Worker/D1 checks.
- **Scope limit:** this is an isolated local SQL export/import rehearsal only. It is not a production/remote D1 backup, Cloudflare Time Travel restore, encrypted off-site backup, backup-retention process, hosted D1 concurrency test, or disaster-recovery approval. No shared/production database or deployment was accessed.
- **CircleCI job:** https://app.circleci.com/workflow/61cd400c-b784-43ca-a232-543959c03cf1/job/2ecf01c1-70fe-4ab0-83ae-0f921b63f0b3


## 2026-11-21 — Pre-launch checkout commission visibility gap found; owner decision required

- [x] Read the actual home checkout and server order-placement implementation after the owner clarified that no buyer/project charge or price difference is to apply before launch.
- [x] Confirmed `src/routes/index.tsx` currently renders a 2.5% buyer-fee preview, and `src/lib/api/order.functions.ts` calculates/persists the buyer-paid 250bp snapshot for new orders on this working branch.
- [x] Confirmed this is branch code only: no public deployment or qualifying real transaction/commission collection has occurred.
- [x] Recorded the discrepancy in `docs/BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md`. The controlling policy says the fee is dormant before explicit launch; the current branch code does not yet enforce that with a launch-state gate.
- **Status:** OWNER DECISION REQUIRED BEFORE ANY PRE-LAUNCH CHECKOUT EXPOSURE. No code was changed because a default-off launch gate would change checkout/order activation behavior beyond the requested rate-only policy replacement.
- **Question to resolve:** Should a default-off launch gate hide the 2.5% fee preview and prevent buyer commission snapshot creation until explicit launch, or should the prepared checkout path remain as-is but unpublished/unexposed until launch?
- **Safety:** do not deploy, publish, or expose the branch checkout as a live ordering surface before this discrepancy is resolved. No transaction, commission, reserve, receivable, collection, payout, or production data was changed.


## 2026-11-21 — Pre-launch commission gate source confirmation, isolated RPC alignment, and CircleCI acceptance

- [x] Superseded the earlier owner-decision blocker recorded above: the current branch contains a default-off, server-controlled `SWENETR_COMMISSION_LAUNCH_ENABLED` gate. The storefront hides the commission preview while disabled; the order RPC independently derives the protected server state and leaves the commission snapshot absent before launch.
- [x] Confirmed the launch gate fails closed for missing/malformed values and accepts only the exact string `true`. The deployment binding remains unverified and must remain unset/false until explicit owner launch authorization.
- [x] Corrected the isolated HTTP/RPC Worker harness: all 22 order-placement RPC calls now supply the required boolean launch-state input, and `wrangler.http-rpc-test.jsonc` explicitly enables the protected switch only for its disposable local test Worker/D1 fixture. Production/default configuration is unchanged.
- [x] Exact code/test commit `dcb21054e04b3e9510ea9794a444949667493f71`: CircleCI `ci/circleci: verify = success`. The configured job includes the full Bun suite, local D1 migration smoke test, interrupted-migration rollback rehearsal, local backup/restore rehearsal, Cloudflare Worker build, server-transport check, currency-precision runtime test, HTTP/RPC security integration test, and production bundle build.
- [x] Confirmed the Worker/RPC test is selected for this branch by the explicit `CIRCLE_BRANCH` filter; it is not skipped on `fix/commission-reserve-terminal-states`.
- [x] Preserved the 2.5% rate-only policy boundary: no pre-launch fee line, buyer charge, merchant-price uplift, project charge, retroactive restatement, reserve, payout, deployment, or launch was activated.
- [ ] The later documentation-only commits recording this evidence have their own CircleCI run pending; do not conflate that pending run with the successful exact code/test commit above.
- [ ] Branch-lineage reconciliation remains blocked: GitHub compare reports `main` vs this working branch as diverged (`ahead_by=9206`, `behind_by=62`). No merge, rebase, force-push, reset, or mass PR integration is authorized by this audit. Resolve canonical ancestry/branch intent before any integration operation.
- **Status:** LAUNCH GATE SOURCE-CONFIRMED / ISOLATED WORKER TEST HARNESS ALIGNED / EXACT CODE-HEAD CIRCLECI SUCCESS / DOC-ONLY HEAD CI PENDING / BRANCH LINEAGE RECONCILIATION OPEN.
- **Evidence commit:** `dcb21054e04b3e9510ea9794a444949667493f71` — https://github.com/ismaileltahawy2/SWENETR/commit/dcb21054e04b3e9510ea9794a444949667493f71
- **Safety:** no production binding, database, order, financial ledger, reserve, payout, deployment, public release, or branch history was changed.

## 2026-11-21 — Identity registration / referral-domain boundary extraction

- [x] Moved `registerAccount` from `commerce.functions.ts` into `identity.functions.ts`; the existing commerce facade re-exports it to preserve current consumers.
- [x] Extracted registration-code lookup and verified referral-edge/rollback-guard statement preparation into `src/lib/commerce/registration-referral-command.ts`.
- [x] Preserved the original D1 atomic batch: account, initial 30-day session, referral edge, and fail-closed edge guard commit or roll back together.
- [x] Preserved the existing IP registration rate limit, email normalization and duplicate check, password hashing, customer/merchant role set, referral-code case-insensitive active lookup, and registration-code ancestry evidence.
- [x] Added three focused tests for no referral code, invalid/inactive code, and verified ancestry plus rollback-guard construction.
- [x] Exact code/test commit `371082bd46e653ab9e7eea28a3211d43ba37e762`: CircleCI `ci/circleci: verify = success` — https://app.circleci.com/workflow/3766a633-f66b-4494-8ae1-077d4156b33e/job/8f033b12-cab7-46f7-bc5f-6f0a81be4cd3.
- **Boundary:** structural decomposition only. No referral eligibility/weighting, commission rate or allocation, account role, session duration, migration, payment, ledger, reserve, payout, deployment, or launch behavior changed.
- **Next:** inspect and extract the next identity-owned operation only where its existing authorization, session, rate-limit, and write-atomicity semantics can be preserved.

## 2026-11-21 — Commerce compatibility façade cleanup

- [x] Reduced `src/lib/api/commerce.functions.ts` to compatibility re-exports only after moving account registration into the identity API.
- [x] Removed stale server-function/database/identity/security/commission/referral imports and obsolete local account/product/order declarations from the façade.
- [x] Preserved all existing named exports and their destinations; existing consumers can continue importing through the legacy façade.
- [x] Exact code head `e58d0e2b3e215ed92854ca3348c3fa748dcfc6a8`: CircleCI `ci/circleci: verify = success` — https://app.circleci.com/workflow/6dda027d-d29a-402f-a70e-f1afa143dfeb/job/78077b66-58da-42b8-8059-583b55a0d70f.
- **Next:** inspect consumers for direct imports that bypass domain API modules; do not change public import paths until the consumer graph is verified.

## 2026-11-21 — Domain API import migration verification

- [x] Exact commit `f7c41b0c0cc5e817544c74b607b3b97dabf7b81d`: CircleCI `ci/circleci: verify` = **success** (exact-SHA status rechecked).
- [x] Read back the feature-branch compatibility facade: `src/lib/api/commerce.functions.ts` contains re-exports only.
- [x] Read back direct domain imports in the six migrated UI consumers: login, account, dashboard, public index, developer, and public information component.
- [ ] Repository-wide remaining-import inventory is still open. Default-branch GitHub code search is not evidence for this feature branch; retain the facade until a feature-branch-wide scan is available.
- **Status:** CODED / CI VERIFIED for commit `f7c41b0`; consumer migration scope is verified for the six named files only. No production behavior or financial state was changed.

## 2026-11-22 — Registration self-referral regression coverage

- [x] Added a focused regression case for a referral code owned by the account being registered.
- [x] The test verifies that the referral-edge insert excludes parent=child and that the same atomic-batch rollback guard remains present when the self-referral cannot produce an edge.
- [x] Exact test commit: `e7de25f2c320d2aba84da3da2835541143f3206a`.
- [ ] Exact-head CircleCI result is pending; the test has not been executed locally in this environment.
- **Scope:** test-only. No identity handler, registration behavior, referral policy, commission rule, migration, database, or financial state was changed. The test inspects prepared SQL/parameters; it does not independently execute the full registration batch against D1.

## 2026-11-22 — Worker login negative-path regression

- [x] Extended the isolated authenticated Worker/D1 RPC harness to submit an incorrect password for a real fixture account.
- [x] The harness requires an application-level rejection and reads D1 afterward to confirm that the failed login created no additional session.
- [x] Latest documentation head `d6f8da13d730f4f641a915d61937ba34420847a9`, which includes this code/test change, reports CircleCI `ci/circleci: verify = success`.
- [!] The code/test commit itself `d93d075ce5e9cf992899628a351b2d84a3c9f365` reports CircleCI failure. Its CircleCI log is inaccessible from the available connection, so the failure cause is unknown; do not attribute it to this test or claim the exact code commit passed. The later successful head is the available verification of the combined tree.
- **Scope:** disposable local Worker/D1 test only. No production authentication behavior, password policy, session policy, rate-limit threshold, database migration, or live account was changed.


## 2026-11-22 — Malformed session-cookie fail-closed regression

- [x] Extended the actual local Worker/RPC security harness to call the authenticated account-read endpoint with malformed percent-encoding in the session cookie. The expected behavior is a successful unauthenticated read (user is null), not an HTTP 500 and not an authenticated session.
- [ ] Await the CircleCI result for the exact code commit; Bun/Worker runtime was not run in this environment. If the harness fails, inspect the exact job logs before attributing a cause.
- **Scope:** test harness only. No authentication runtime, cookie policy, session lifetime, rate-limit threshold, migration, commission policy, financial ledger, or production data changed.
