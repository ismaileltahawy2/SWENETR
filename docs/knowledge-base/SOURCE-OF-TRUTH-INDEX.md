# SWENETR Knowledge Base — Source-of-Truth Index

**Last reconciled:** 2026-11-30  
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

Snapshot date: **2026-11-30**. Branches are intentionally isolated. Do not combine their check results.

| Workstream | Ref / exact SHA | Evidence | Interpretation |
|---|---|---|---|
| Integrated Issue #200 / PR #202 | `fix/termux-issue-200-full-suite-20261127` @ `d0523937c935a9f14a1bd2f37ce3802e17a5cd91` | [CircleCI success](https://app.circleci.com/workflow/1e265c3a-a8ed-45b0-9c0c-6e97b8c65a8e/job/825d781e-2eeb-441d-858d-226f153fe9a0) | Hosted CI green on this exact head; PR still Draft/open |
| Architecture baseline / PR #220 | `docs/architecture-control-plane-20261129` @ `009e44df4348bef8640f6c5beb8c5f5f8d2e77c8` | [CircleCI failure](https://app.circleci.com/workflow/716be13a-ff23-4879-9dbd-46863b17cbdb/job/2e5ddf53-be8f-4eb0-b538-da522f65e8f5); preceding `edf1080e002f6a8e004b3680522b8f279953957d` was green | Latest recorded run failed; exact cause is not proven because authenticated CircleCI logs are unavailable through this connection |
| V4 reconciliation / PR #218 | @ `76e78dfaec0321a9e90353ccf8021532db4470da` | [CircleCI failure](https://app.circleci.com/workflow/eb448585-f84c-4644-ad7a-f61ff8450fbc/job/e6c22eb4-e743-4b3d-a6e0-991a6a8ad19e) | Current PR head is not CI-accepted |
| Source/migration repair / PR #224 | @ `9137ed1372c79c939f3cffb5d04729a2e94f430a` | [CircleCI failure](https://app.circleci.com/workflow/4e3d4b2c-43d8-4286-a33f-d435760c7bb7/job/640234d9-423b-4942-b6af-919ade9dc2a7) | Current PR head is not CI-accepted |
| Six-domain implementation branch | `feat/six-domain-unification-20261130` @ `58efcadd74166f3b1c5b735728747dff70ffb32c` | [CircleCI failure](https://app.circleci.com/workflow/c43e9b37-9edf-45c5-82aa-82775a5a4275/job/fe2a7201-7a4f-4f41-b06b-5d803acf038b) | Implementation is not accepted on this exact head |
| Device verification / Issue #215 | Issue open; latest requested run has no posted result/comment | No exact Termux exit code 0 | Device acceptance remains open |

A successful run on PR #202 does not certify PR #218, #220, #224 or the six-domain implementation branch. The failure pages did not expose diagnostic logs through the available repository connection; no failure root cause is invented here.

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
