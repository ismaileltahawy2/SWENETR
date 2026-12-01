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

Snapshot refreshed: **2026-12-02**. Each row is independent evidence for the named exact head.

| Workstream | Ref / exact SHA | Evidence | Interpretation |
|---|---|---|---|
| Architecture baseline / PR #220 | Merged to `main`; merge commit `663bea31c13fef748ae6dcd969ac8d1e31b00a22` | GitHub confirms merge on 2026-11-30 | Architecture Control Plane, Roadmap, Knowledge Base, Business Model and IP baseline are integrated documentation; source implementation is still separately gated |
| V4 read-only reconciliation / PR #218 | `feat/issue-217-v4-pending-promotion-20261128` @ `b5138fa3fa3fd443c0e9f334a6dd1ae5dde126b2` | PR head is `b5138fa3fa3fd443c0e9f334a6dd1ae5dde126b2`. CircleCI `ci/circleci: verify` is FAILURE on this exact head. GitHub Actions run `46761628497` executed PR merge ref `337e4ce198c38bebba4ef337c71b7eb0f17e3661` (head merged with #202 base): UI/adaptation, lint and typecheck passed; Bun suite ran 2,107 tests across 241 files: 2,104 passed / 3 failed. Failures: `tests/referral-reserve-reclassification-migration.test.ts` (expected immutable-attribution guard but aggregate referral-share guard fired first), `tests/buyer-paid-commission-order-snapshot-migration.test.ts` (pending destination builder received undefined `vault`), and `tests/agent-persistent-task-runtime-schema.test.ts` (cancellation invalidation expected source-revision entries missing from actual trigger contract). Downstream package/D1/Worker/security/build steps were skipped. Termux Issue #215 targets this exact head; no device result or exit code 0 is posted. | **Not accepted; 3 reproducible suite failures plus hosted CI failure; Termux pending** |
| Integrated Issue #200 / PR #202 | `fix/termux-issue-200-full-suite-20261127` @ `2f7e7ecf03e719a8a857cf9886164a0d14ef8f28` | CircleCI failure on this exact SHA | Not accepted; failure must be diagnosed on this head |
| Shared payer split / PR #169 | `fix/shared-commission-payer-split-20261124` @ `7bc5ffc7e58b8437d58d1a7dc1df3d8d0288a8cc` | CircleCI failure on this exact SHA; GitHub Actions run `46754056236`: 1,859 passed / 168 failed (2,027 tests across 230 files) | Not accepted; upstream dependency of #202, not an independent merge target |
| Termux verification defects / PR #97 | `fix/termux-verification-defects-20261122` @ `a7793adcd7302e012163980dd5657685d02bffb4` | CircleCI success on this exact SHA; PR remains mergeable=false | CI success does not resolve branch ancestry or authorize merge |
| PR #224 | Closed unmerged, superseded by #218 | Duplicate migration/reconciliation path consolidated into #218; synthetic guest identity excluded | Historical only; do not reopen |
| PR #225 | Closed unmerged; final head `e1ca7bd15599d33c4e6b8434c9ccf45fe13f9252` | CircleCI failure on final head | Historical rejected candidate |
| Device verification / Issue #215 | No posted result for current #218 head | No exact Termux exit code 0 | Device acceptance remains open |

PR #218 is not accepted: its current head is `b5138fa3fa3fd443c0e9f334a6dd1ae5dde126b2`, CircleCI fails on that SHA, and Actions run `46761628497` failed three tests on PR merge ref `337e4ce198c38bebba4ef337c71b7eb0f17e3661`. Issue #215 targets the exact PR head but has no posted Termux execution result or exit code 0. PR #202 remains non-mergeable with CircleCI failure on `2f7e7ecf03e719a8a857cf9886164a0d14ef8f28`. PR #169 is at `7bc5ffc7e58b8437d58d1a7dc1df3d8d0288a8cc` with 168 failing tests and CircleCI failure. The architecture PR #220 is merged to main at `663bea31c13fef748ae6dcd969ac8d1e31b00a22`; do not repeat stale PR-body statements that it is unmerged. A CircleCI failure status without accessible diagnostic logs does not identify its root cause; do not invent one.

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
