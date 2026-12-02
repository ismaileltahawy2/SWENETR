# SWENETR Knowledge Base — Source-of-Truth Index

**Last reconciled:** 2026-12-02  
**Official origin:** 2026-10-01 — ولادة الفكرة واختيار الاسم  
**Purpose:** One entry point for approved decisions, current architecture, source implementation and verification evidence.

## 1. Authority order

1. Newest explicit owner-approved decision, with date and scope.
2. Canonical versioned architecture/policy decision record.
3. Domain architecture specification and implementation contract.
4. Master Plan and dependency roadmap.
5. Source code and migrations, for what is implemented on a named branch/commit.
6. Tests and exact-head CI/device/hosted evidence, for what has actually been verified.
7. Changelog, archived documents and superseded decisions, for history only.

Source code demonstrates implementation, not owner approval or legal authorization. Documentation demonstrates a decision only when its approval status is explicit. Test files do not prove tests were executed. A green check applies only to the exact commit and check that produced it.

## 2. Canonical control documents

| Concern | Canonical location | Authority / update rule |
|---|---|---|
| Product vision, domain boundaries and non-negotiables | [Architecture Control Plane](../architecture/CONTROL-PLANE.md) | Owner-governed baseline; material changes require owner approval |
| Current business policy | [Canonical Policy Baseline](../SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) | Sole current policy reference for new writes, architecture, UI and tests; historical snapshots retain their recorded versions |
| Policy-to-architecture mapping | [Policy-to-Architecture Traceability](../SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127.md) | Implementation obligations only; does not amend policy |
| Superseded policy archive | [Policy Archive Register](../archive/POLICY-ARCHIVE-REGISTER-20261127.md) | History and provenance only; never authority for new behavior |
| Execution order and dependency priorities | [Architecture Roadmap](../roadmap/ARCHITECTURE-ROADMAP.md) | Reconcile when dependencies or evidence change |
| Source-of-truth index | This file | Update when a canonical path or decision changes |
| Business and regulatory boundary | [Business Model](../business-model/BUSINESS-MODEL-BOUNDARIES.md) | Update when payer, revenue, provider, legal or value-stream policy changes |
| IP, authorship and licensing | [IP Register](../ip-registry/IP-REGISTER.md) | Update for every new asset, contributor, license, assignment or disclosure |
| Repository source-migration state | [README](../../README.md) and source evidence | Never claim deployability without parity proof |
| Historical decisions and supersession | [Changelog](../../CHANGELOG.md) | Append-only; do not erase old decisions |

## 3. Owner-approved policy sources

The policy files below are pinned to an implementation-history commit so that the referenced source does not silently move with a branch. These links are evidence references; they do not make that implementation branch merged or production-authorized.

| Policy area | Decision source | Current rule to propagate |
| All current commerce/finance policy domains | [Canonical Policy Baseline](../SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) | Controlling source for commission rate/payer split, 50/10/20/20 destinations, independent horizontal/vertical pools, default-closed launch gate, TAHAWY precision, currency/FX and append-only cancellation/reversal rules |
|---|---|---|
| Commission launch gate | [Default-closed gate and same-order activation](https://github.com/ismaileltahawy2/SWENETR/blob/58efcadd74166f3b1c5b735728747dff70ffb32c/docs/COMMISSION-LAUNCH-GATE.md) | OFF stores no commission snapshot and blocks fulfillment; ON activates the same accepted order in place |
| Seller price and commission basis | [Merchant-listed-price commission policy](https://github.com/ismaileltahawy2/SWENETR/blob/58efcadd74166f3b1c5b735728747dff70ffb32c/docs/MERCHANT-LISTED-PRICE-COMMISSION-POLICY.md) | 2.5% of seller-approved merchandise value at order time; non-merchandise fees excluded |
| Vertical tree weighting | Owner-approved correction (2026-11-05), with versioned implementation pinned to [source](https://github.com/ismaileltahawy2/SWENETR/blob/58efcadd74166f3b1c5b735728747dffb32c/src/lib/commerce/registration-referral-weighting.ts), [tests](https://github.com/ismaileltahawy2/SWENETR/blob/58efcadd74166f3b1c5b735728747dffb32c/tests/registration-referral-weighting.test.ts), and [versioned migration](https://github.com/ismaileltahawy2/SWENETR/blob/58efcadd74166f3b1c5b735728747dffb32c/migrations/0161_registration_tree_weighting_version_snapshots.sql) | Active policy is V1 child-double-parent, root-to-leaf 1:2:4 (1:2:4:8 for four); V2 root-heavy 4:2:1 / 8:4:2:1 is historical only. The implementation is on a separate branch and is not yet integrated into main. The 2026-11-07 root-heavy interpretation is superseded; no later owner reversal is recorded |
| Horizontal referral eligibility | [Merchant horizontal referral decision](https://github.com/ismaileltahawy2/SWENETR/blob/58efcadd74166f3b1c5b735728747dffb32c/docs/HORIZONTAL-MERCHANT-REFERRAL-ELIGIBILITY-OWNER-DECISION.md) | Merchant-only, exact-product qualification, three fulfilled sales and up to three entitlements per stockout cycle |
| Merchant Association | [Association pool and current amendment](https://github.com/ismaileltahawy2/SWENETR/blob/58efcadd74166f3b1c5b735728747dffb32c/docs/MERCHANT-ASSOCIATION-POOL.md) | Current Association share is 10% of total commission; historical 1%/50-40-10 examples are superseded |
| Pending V4 referral persistence | [V4 pending-persistence design](https://github.com/ismaileltahawy2/SWENETR/blob/58efcadd74166f3b1c5b735728747dffb32c/docs/REFERRAL-V4-PENDING-PERSISTENCE-DESIGN-20261125.md) | V4 is pending evidence/projection; do not create a second canonical journal writer |
| Central commission engine | [Commission engine unification design](https://github.com/ismaileltahawy2/SWENETR/blob/58efcadd74166f3b1c5b735728747dffb32c/docs/COMMISSION-ENGINE-UNIFICATION-DESIGN-20261126.md) | One central engine and one canonical source path; historical records remain versioned |

**Conflict-resolution rule:** when a legacy document shows 1%, 50/40/10, an old payer model or an older referral rule, retain it as history and use the newest explicit owner-approved decision for new behavior. Do not delete history or silently promote a proposed implementation to approved policy.

## 4. Canonical financial invariants

- Ordinary-sale commission: 2.50% of merchant-approved product value captured at order time; shipping, taxes, administration and platform-funded discounts are excluded.
- Payer split: 1.25% buyer / 1.25% seller in exact TAHAWY precision.
- Destination split: 50% project / 10% Association / 20% vertical / 20% horizontal.
- Vertical and horizontal are separate pools. No cross-transfer. A missing eligible path follows that channel's own explicit surplus rule; unverified evidence remains held.
- The canonical append-only commission journal is the financial source of truth. V4 rows are projections/evidence and reconciliation is read-only.
- TAHAWY is precision representation, not a spendable coin or customer wallet. Association is a distinct incentive subsystem, not a TAHAWY wallet.
- Gate OFF means no commission-specific snapshot/entitlement and no fulfillment. Gate ON activates the same accepted order in place; no replacement order.
- **Gate-off storage encoding is schema-bound:** PR #218 uses `0` as the explicit no-commission-snapshot sentinel because its migration lineage has `commission_basis_minor NOT NULL`; `total_minor` remains the immutable merchant gross. Its order writer retains baseline V1 referral-version values required for same-order activation. These are not commission amount, payer, rate or destination snapshots. PR #202's divergent line uses `NULL`; do not copy either representation across branches without reconciling schema, triggers, order writer and activation migration.
- Historical order, price, currency, payer, destination, referral, cancellation and approval snapshots remain immutable. Corrections are linked append-only evidence.

## 5. Active implementation and verification evidence

Snapshot refreshed: **2026-12-02**. Each result is tied to the exact SHA or merge ref named; no result transfers to a later head or another branch.

## 5.1 Current branch evidence

| Workstream | Ref / exact SHA | Evidence | Interpretation |
|---|---|---|---|
| Architecture baseline / PR #220 | Merged to `main`; merge commit `663bea31c13fef748ae6dcd969ac8d1e31b00a22` | GitHub confirms merge on 2026-11-30 | Control Plane, Roadmap, Knowledge Base, Business Model and IP baseline are integrated documentation; source implementation remains separately gated |
| Architecture evidence reconciliation / PR #226 | `arch/implementation-evidence-reconciliation-20261202` @ `131559a3e23fb5539257382466b924af9e34ab3d` (pre-current-state-refresh head); Draft/open | 106 ahead / 0 behind `main`; exact-head `ci/circleci: verify` FAILURE | Docs-only candidate; latest checked head failed. Current documentation commits are newer and require fresh exact-head verification; failure logs were not accessible and no cause is inferred; not merged |
| Registration weighting parity / PR #234 | `arch/registration-tree-v1-parity-20261202` @ `b7e8d4b8b1aadb0b83d796d3575c0d2ccca90bc1`; Draft/open | 3 commits ahead / 0 behind exact PR #218 head `431a5f911cab6f40cc9da361b0d0f9900cc744b3`; comment-only migration 0161 correction to active V1 child-double-parent; SQL/schema/runtime unchanged. Latest exact-head `ci/circleci: verify` FAILURE (prior SUCCESS is superseded); failure logs unavailable here. Full D1/device/integration acceptance remains open | **Source-comment parity corrected on isolated follow-up; checks/review/integration remain open** |
| TAHAWY order-to-vault weighting guard / PR #236 | `test/referral-tree-order-vault-version-guard-20261202` @ `427c58bb07e5094585ec3641f7ffe33d8ff103d1`; Draft/open | Test-only negative SQLite regression: historical V2 order + V1 pending TAHAWY vault is rejected by migration 0290; zero vault rows remain. 1 commit ahead / 0 behind exact PR #218 base `431a5f911cab6f40cc9da361b0d0f9900cc744b3`; exact-head `ci/circleci: verify` SUCCESS; GitHub reports mergeable=true | **Guard regression covered on isolated test branch; not merged** |
| SQLite rebuild compatibility / PR #235 | `fix/termux-d1-migration-chain-20261202` @ `3677ddc04dd4ab6c18a12b9745d695f5eef4e853`; Draft/open | Based on PR #233; adds `legacy_alter_table` ON/OFF around migration 0133 table replacement; the earlier exact-head CircleCI SUCCESS record is superseded by the latest GitHub combined status FAILURE for `3677ddc04dd4ab6c18a12b9745d695f5eef4e853`; failure logs unavailable here. Termux has no runner result/comment or exit code 0 | **Migration compatibility candidate; CI currently failing; not merged** |
| V4 read-only reconciliation / PR #218 | `feat/issue-217-v4-pending-promotion-20261128` @ `431a5f911cab6f40cc9da361b0d0f9900cc744b3`; Draft/open | Actions `46885379369`: full Bun + FNF/FNF React/Quanta PASS; D1 smoke FAIL at migration 0195 owner-authority trigger, expression depth 100. Migration 0325 duplicate-trigger fix committed on this head. PR #233's row-value guard repair is included in cumulative PR #235 head `3677ddc04dd4ab6c18a12b9745d695f5eef4e853`, which also adds the 0133 `legacy_alter_table` repair. Earlier exact-head CircleCI SUCCESS on #235 was later superseded by a current combined-status FAILURE for the same SHA `3677ddc04dd4ab6c18a12b9745d695f5eef4e853`; the configured workflow still contains those gates, but their current outcome is not verified as passing. The CircleCI failure logs were unavailable here. GitHub Actions and Termux have no exact-head run result. PR #218 remains 492 ahead / 82 behind #202 and non-mergeable. Issue #215 targets exact #235 SHA; no device result / exit code 0. The Android workflow now includes the candidate branch and uses `bun install --ignore-scripts` for ARM64. | **Combined CI currently failing; device and branch integration remain open; read-only scope only** |
| Integrated Issue #200 / PR #202 | `fix/termux-issue-200-full-suite-20261127` @ `80e66d99168ba4454358180138f9ec7d76a92dbf`; Draft/open | 125 ahead / 0 behind PR #169 head `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; GitHub reports mergeable=true; latest exact-head CircleCI FAILURE | **Base ancestry reconciled; hosted verification failed; full-suite/device gates remain separate** |
| Shared payer split / PR #169 | `fix/shared-commission-payer-split-20261124` @ `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; Draft/open | Exact-head CircleCI FAILURE. Last known full Actions run `46775915097` failed on merge ref `7f6f0c1c0fd14342163d48d9e3df6b3aba467661`: 1,840 passed / 187 failed across 2,027 tests in 230 files. Focused TAHAWY `46775915172` passed 64 tests / 7 files; D1/Worker/security/build were skipped. | **Not accepted; full acceptance remains open** |
| Termux verification defects / PR #97 | `fix/termux-verification-defects-20261122` @ `a7793adcd7302e012163980dd5657685d02bffb4`; Draft/open | CircleCI success on this exact SHA; GitHub reports mergeable=false | Hosted CI green does not resolve branch ancestry or authorize merge |
| PR #224 | Closed unmerged, superseded by #218 | Duplicate migration/reconciliation path consolidated into #218; synthetic guest identity excluded | Historical only; do not reopen |
| PR #225 | Closed unmerged; final head `e1ca7bd15599d33c4e6b8434c9ccf45fe13f9252` | CircleCI failure on final head | Historical rejected candidate |
| Device verification / Issue #215 | Runner payload targets PR #235 exact head `3677ddc04dd4ab6c18a12b9745d695f5eef4e853` | Issue body retargeted; no runner result/comment, logs or exact Termux exit code 0 | Device acceptance remains open |

## 5.2 Dependency interpretation

PR #218 remains stacked on PR #202, but the live compare against current base head `80e66d99168ba4454358180138f9ec7d76a92dbf` is **492 ahead / 82 behind**, merge base `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`; the graph is diverged and GitHub reports non-mergeable. Actions `46885379369` on #218 head `431a5f9` completed with full Bun and all three package suites passing, then failed local D1 smoke at migration 0195 due expression depth 100 in `trg_agent_approval_requires_live_owner_authority`. The earlier 0325 duplicate-trigger defect is corrected on #218 head by dropping all six existing guards before recreation. PR #233 head `d61a4a68e62d8ee3632d7395dc065474f24d05cd` keeps one correlated owner-approval proof and uses row-value comparisons to reduce expression depth without cross-row matching. Local SQLite depth-100 compilation and synthetic exact/negative authorization checks passed on that head. Latest head `1c55c6c6289ec0402a51dee3f844a2c637e30624` adds persistent owner-approval rejection tests and exercises the trusted deferred-approval path while retaining the default pre-dispatch gate. Latest exact-head CircleCI status on cumulative PR #235 is FAILURE (earlier SUCCESS superseded); no step-level logs were available. Full hosted GitHub Actions and Termux/device remain pending. Issue #215 now targets PR #235 exact `3677ddc04dd4ab6c18a12b9745d695f5eef4e853`; no runner result or exit code 0. PR #202 is 125 ahead / 0 behind PR #169 head `2ed47cd...`, GitHub reports mergeable=true but latest exact-head CircleCI is FAILURE on `80e66d9`; this resolves the earlier #202/#169 ancestry divergence but does not integrate #218's 82 base-only commits. PR #169 exact-head CircleCI remains FAILURE. PR #226 documentation branch was last checked at pre-refresh head `131559a3e23fb5539257382466b924af9e34ab3d` (106 ahead / 0 behind `main`), where exact-head CircleCI was FAILURE; subsequent commits update this evidence index and related architecture docs, so the current documentation head needs its own exact-head check. No failure cause is inferred.

All financial scope in PR #218 remains read-only evidence/projection: no second canonical journal writer, funded promotion, collection, reserve release, settlement, payout, wallet transfer, FX, deployment or public publication is authorized or claimed.

### Registration weighting source-to-database trace (reviewed 2026-12-02)

- Order writer `src/lib/api/order.functions.ts` snapshots `REGISTRATION_TREE_RULE_V1`; fulfillment builds one version-bound evidence object and uses the saved order version in the currency and TAHAWY planners. The active V4 new-write branch fails closed unless that saved version is V1.
- Migration `0290_pending_tahawy_commission_ledger.sql` binds `commission_pending_vault.tahawy_tree_weighting_rule_version` to the same order's `referral_tree_rule_version`, and checks the payload snapshot/TAHAWY plan version. Subsequent pending TAHAWY lines and their commit must copy the vault version.
- Migrations `0285_referral_v4_pending_currency_plans.sql` and `0308_referral_v4_pending_tahawy_plans.sql` constrain new V4 plans to V1, link them to the exact fulfilled vault and prior source commits, verify line materialization and independent pool totals, and enforce append-only records. The vault-held event is guarded until currency and TAHAWY V4 commits both exist.
- This confirms source-level propagation and database guards on the inspected PR #218 lineage, not successful full migration replay. The inspected tests exercise V1 success, pool mismatch, exact canonical-line projection and atomic rollback. Draft PR #236 adds the missing negative test for a V2 order paired with a V1 pending TAHAWY vault; exact-head CircleCI SUCCESS is recorded on `427c58bb07e5094585ec3641f7ffe33d8ff103d1`. The test branch remains separate/unmerged; retain it as a required review/integration item.

## 6. Decision and artifact requirements

Every material decision must record:
- Stable decision ID/date, owner approval or proposal state, scope and rationale.
- Alternatives considered and why the selected rule wins.
- Superseded policy and the exact date/scope at which it stopped applying.
- Impacted domains, APIs, events, tables, migrations, UI journeys, business model and IP.
- Historical compatibility, idempotency, concurrency, rollback and reversal behavior.
- Implementation commits, test names actually executed and exact-head results.
- Legal, privacy, security and owner-release gates.

## 7. Propagation checklist

- [ ] Knowledge Base index and decision record.
- [ ] Architecture and domain specifications.
- [ ] Master Plan and dependency graph.
- [ ] Roadmap, acceptance criteria and release gates.
- [ ] Business Model and financial flows.
- [ ] IP ownership, contributor and licensing register.
- [ ] Append-only changelog and supersession links.
- [ ] Customer, merchant, supplier/business and owner journeys.
- [ ] API, event, schema and migration contracts.
- [ ] Test matrix, operational runbooks and exact evidence.

This checklist defines required governance. Automated cross-document propagation is not claimed as implemented.
