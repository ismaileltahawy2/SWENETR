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
| Execution order and dependency priorities | [Architecture Roadmap](../roadmap/ARCHITECTURE-ROADMAP.md) | Reconcile when dependencies or evidence change |
| Source-of-truth index | This file | Update when a canonical path or decision changes |
| Business and regulatory boundary | [Business Model](../business-model/BUSINESS-MODEL-BOUNDARIES.md) | Update when payer, revenue, provider, legal or value-stream policy changes |
| IP, authorship and licensing | [IP Register](../ip-registry/IP-REGISTER.md) | Update for every new asset, contributor, license, assignment or disclosure |
| Repository source-migration state | [README](../../README.md) and source evidence | Never claim deployability without parity proof |
| Historical decisions and supersession | [Changelog](../../CHANGELOG.md) | Append-only; do not erase old decisions |

## 3. Owner-approved policy sources

The policy files below are pinned to an implementation-history commit so that the referenced source does not silently move with a branch. These links are evidence references; they do not make that implementation branch merged or production-authorized.

| Policy area | Decision source | Current rule to propagate |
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
- Historical order, price, currency, payer, destination, referral, cancellation and approval snapshots remain immutable. Corrections are linked append-only evidence.

## 5. Active implementation and verification evidence

Snapshot refreshed: **2026-12-02**. Each result is tied to the exact SHA or merge ref named; no result transfers to a later head or another branch.

## 5.1 Current branch evidence

| Workstream | Ref / exact SHA | Evidence | Interpretation |
|---|---|---|---|
| Architecture baseline / PR #220 | Merged to `main`; merge commit `663bea31c13fef748ae6dcd969ac8d1e31b00a22` | GitHub confirms merge on 2026-11-30 | Control Plane, Roadmap, Knowledge Base, Business Model and IP baseline are integrated documentation; source implementation remains separately gated |
| Architecture evidence reconciliation / PR #226 | `arch/implementation-evidence-reconciliation-20261202` @ `121bf7bdab9ed940f72fceffe80e6223c4122a29`; Draft/open | 30 ahead / 0 behind `main`; GitHub reports mergeable=true; current exact-head `ci/circleci: verify` = FAILURE; no step logs available | Docs-only candidate; current check failed; still Draft/open and not merged |
| V4 read-only reconciliation / PR #218 | `feat/issue-217-v4-pending-promotion-20261128` @ `7b7157a06563910cfa34161562fe8a82d1cf308d`; Draft/open | CircleCI succeeds. Actions run `46882625855` is in progress: UI/adaptation, lint and typecheck passed; full Bun suite running. Package/D1/rollback/backup-restore/Worker/transport/currency/security/build pending. Issue #215 targets this SHA; no Termux result / exit code 0. | **Hosted full-suite in progress; device pending; read-only scope only** |
| Integrated Issue #200 / PR #202 | `fix/termux-issue-200-full-suite-20261127` @ `7606aa1f0b4493aeb7607d11a7d4f4bb55ca53b7`; Draft/open | CircleCI failure; graph diverged from current PR #169 base `2ed47cd67b572d5ebcc9f969b042ce08f177862d`: 123 ahead / 78 behind; GitHub non-mergeable | **Not accepted**; diagnose CI and reconcile branch ancestry |
| Shared payer split / PR #169 | `fix/shared-commission-payer-split-20261124` @ `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; Draft/open | CircleCI failure. Full Actions run `46775915097` failed on merge ref `7f6f0c1c0fd14342163d48d9e3df6b3aba467661`: 1,840 passed / 187 failed across 2,027 tests in 230 files. Focused TAHAWY run `46775915172` passed 64 tests / 7 files. D1/rollback/backup/restore, Worker, security and production-build steps skipped. | **Not accepted; stabilize before using as #202 base** |
| Termux verification defects / PR #97 | `fix/termux-verification-defects-20261122` @ `a7793adcd7302e012163980dd5657685d02bffb4`; Draft/open | CircleCI success on this exact SHA; GitHub reports mergeable=false | Hosted CI green does not resolve branch ancestry or authorize merge |
| PR #224 | Closed unmerged, superseded by #218 | Duplicate migration/reconciliation path consolidated into #218; synthetic guest identity excluded | Historical only; do not reopen |
| PR #225 | Closed unmerged; final head `e1ca7bd15599d33c4e6b8434c9ccf45fe13f9252` | CircleCI failure on final head | Historical rejected candidate |
| Device verification / Issue #215 | Runner payload targets PR #218 head `7b7157a06563910cfa34161562fe8a82d1cf308d` | Issue body targets this exact SHA; no runner result/comment or exact Termux exit code 0 | Device acceptance remains open |

## 5.2 Dependency interpretation

PR #218 remains stacked on PR #202. Compared with its base branch, #218 is 490 commits ahead / 2 behind and GitHub currently reports its PR graph mergeable; those two base-only commits still require explicit integration, including migration-0161's corrected V1 header prose. PR #202 remains based on PR #169 and diverges by 123 commits ahead / 78 behind; it is CircleCI-failing and non-mergeable. PR #169's full Actions merge verification failed (1,840 passed / 187 failed); its focused TAHAWY pass does not satisfy full acceptance. PR #218's current CircleCI check is green; Actions run `46882625855` has passed UI/adaptation, lint and typecheck and is now running the full Bun suite. The prior run failed one legacy-effect fixture test; the new head uses dynamic trigger discovery/deletion for that fixture, but the repair is not accepted until run `46882625855` completes green. Issue #215 targets the current #218 head without a device result. PR #226 is at `121bf7bdab9ed940f72fceffe80e6223c4122a29`, 30 ahead / 0 behind `main`, graph-mergeable, but current exact-head CircleCI-failing.

All financial scope in PR #218 remains read-only evidence/projection: no second canonical journal writer, funded promotion, collection, reserve release, settlement, payout, wallet transfer, FX, deployment or public publication is authorized or claimed.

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
