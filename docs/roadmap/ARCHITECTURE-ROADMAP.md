# SWENETR Architecture Roadmap

**Status:** Dependency-ordered planning baseline with current workstream evidence  
**Authority:** docs/architecture/CONTROL-PLANE.md  
**Last reconciled:** 2026-12-02  
**Rule:** A roadmap item is not complete because it is documented or because a different branch passed CI.

## 1. Release gates

These gates apply before any public release or production financial behavior:

| Gate | Required evidence | Current disposition |
|---|---|---|
| Product/source parity | Complete source/config/binding migration from the current Higgsfield project; tracked-file and approved-feature comparison | **Open** — README still states full source migration is incomplete |
| Architecture and policy | Owner decisions mapped to canonical domain contracts; no unresolved active-policy contradictions | **In progress** — architecture baseline is integrated; source-to-domain traceability and exact implementation/evidence reconciliation remain open. V1 weighting source, order snapshot propagation, settlement dispatch, tests and migration exist on an isolated source branch, but are not integrated into `main`; the migration header's V2-writer comments were corrected on PR #202 at `7606aa1f0b4493aeb7607d11a7d4f4bb55ca53b7` (comment-only; SQL unchanged), but integration remains open. |
| Legal, provider and privacy | Jurisdiction-specific activity classification, contracts, licensed payment-provider roles, privacy/consumer/tax review | **Open** — design boundary documented; no professional clearance claimed |
| Security and authorization | Least privilege, scoped roles, abuse controls, secrets handling, audit and negative authorization tests | **Open** — must be verified on the final source head |
| D1 and migrations | Disposable isolated D1, ordered migration, rollback, interrupted migration and backup/restore evidence | **Open** — local emulator evidence is not equivalent to real isolated D1 acceptance |
| Runtime and platform | Worker SSR/build, HTTP/RPC security, currency runtime, anonymous/static access and auth journey | **Open** — hosted/environment acceptance is not established |
| Full test suite | Full Bun suite and workspace suites green on exact candidate head | **Open** — PR #218 head `9d1e19c882747899f1844aa5b690a5fa25fb337e`: CircleCI succeeds; Actions run `46767715154` passed UI/adaptation, lint and typecheck and is running the full Bun suite after targeted repairs to the three prior failures. No full-suite result yet. Termux Issue #215 targets this head; execution pending |
| Device acceptance | Full requested device run with exact SHA, logs and exit code 0 | **Open** — Issue #215 has no posted runner result |
| UI/design readiness | Approved design system, complete Arabic/English journeys, responsive/accessibility checks and final design QA | **Open** — this architecture PR does not implement UI |
| Owner release command | Explicit owner command after all required gates | **Not authorized** |

## 2. Dependency-ordered work packages

| ID | Priority | Work package | Depends on | Exit criteria |
|---|---|---|---|---|
| ARCH-01 | P0 | Canonical policy and source-of-truth | Owner decisions and repository history | One index maps each active decision, superseded source, domain owner, implementation branch and evidence |
| ARCH-02 | P0 | Source migration and repository integrity | Repository access and source system | Full tracked-file/config/binding parity; every exception resolved or explicitly blocked |
| ARCH-03 | P0 | Legal, provider, trust and privacy boundaries | Business model and jurisdictions | Written role map for buyer/seller/platform/provider, no-custody boundary, consumer/privacy/tax and professional review |
| CORE-01 | P1 | Identity and scoped authorization | ARCH-01/02, ARCH-03 | Role lifecycle, tenant/ownership boundaries, consent and negative authorization tests |
| CORE-02 | P1 | Business entities and delegation | CORE-01 | Verified merchant/supplier entity, membership, branches, teams and delegation tests |
| CORE-03 | P1 | Product identity, store and currency | CORE-01/02 | Exact canonical identity/spec, merchant-approved price snapshot, currency definition/precision and history invariants |
| CORE-04 | P1 | Inventory and channels | CORE-03 | One stock/product identity across Store OS, POS, online, QR/barcode; atomic reservation and replay tests |
| CORE-05 | P1 | Orders and cancellation | CORE-01/03/04 | Immutable accepted-price/quantity facts; idempotent order; atomic full/partial cancellation and append-only adjustment |
| CORE-06 | P1 | Fulfillment and route network | CORE-05 | Sequential route evidence, stockout and restock episodes, merchant-only rerouting, route cap, retry/concurrency tests |
| FIN-01 | P1 | Commission engine and launch gate | CORE-05/06 and approved policy | One central engine; 2.5% basis; exact 1.25%/1.25% payer snapshot; gate-off/in-place activation guards |
| FIN-02 | P1 | Destination allocation and isolated pools | FIN-01 and owner-approved rules | 50/10/20/20 conservation; vertical/horizontal isolation; Association separate; missing-path surplus/hold behavior |
| FIN-03 | P1 | Canonical journal and pending evidence | FIN-01/02 | One append-only journal, source identity/digest, atomic pending vault; no duplicate V4 canonical writer |
| FIN-04 | P1 | Referral evidence and versioning | CORE-06, FIN-02/03 | Customer/merchant vertical ancestry; horizontal route; exact beneficiary identity; approved weighting version; historical compatibility |
| FIN-05 | P1 | Reconciliation, reversals and controls | FIN-03/04 | One-to-one reconciliation, idempotent reversals/compensation, reserve conservation and explicit settlement boundary |
| OPS-01 | P1 | Security, audit, backup and recovery | All write domains | Threat/abuse controls, isolated D1, rollback, backup/restore, observability and recovery rehearsal |
| UX-01 | P2 | Customer and merchant journeys | Stable CORE contracts | Complete responsive Arabic/English flows; Store OS/POS; customer order/cancellation and merchant fulfillment |
| UX-02 | P2 | Owner/developer control plane | FIN/OPS contracts and scoped access | Read-only reconciliation and policy visibility first; approval/audit boundaries; no direct balance mutation |
| AI-01 | P2 | Bounded AI orchestration | Stable APIs, CORE/OPS and capability contracts | Agent capabilities, task lifecycle, scoped grants, approvals, revocation and independent reconciliation |
| SUP-01 | P3 | Supplier and expanded business network | CORE-02/03/06 | Verified supplier/business, sourcing, fulfillment and trust contracts |
| EXP-01 | P4 | Buy Anywhere, C2C, customer AI and country expansion | Stable commerce/identity/settlement plus per-jurisdiction review | Separate fraud, legal, trust, data and operational acceptance per capability/country |

## 3. Parallelization rules

Parallel work is allowed only where contracts are stable and write ownership does not overlap. Approved candidates:
- Identity/business entities.
- Product identity/currency and inventory/channels.
- Order lifecycle and alternative routing.
- Financial source/journal and referral evidence, only after shared schema contracts are frozen.
- UI/design system and journey mapping against stable APIs.
- Agent governance and security audit.

Do not run two branches that independently rewrite the same migration sequence, commission writer, destination allocator or order lifecycle without an agreed integration owner. Do not merge a branch solely because it is ahead or mergeable.

## 4. Current candidate branches and evidence

This is a live evidence snapshot refreshed **2026-12-02**. Statuses are tied to the exact refs below; a green result never transfers between branches.

| Scope | Exact head / state | Current evidence | State |
|---|---|---|---|
| Architecture control plane / PR #220 | Merged to `main` on 2026-11-30; merge commit `663bea31c13fef748ae6dcd969ac8d1e31b00a22` | GitHub confirms merged; control plane, roadmap, Knowledge Base, business-model and IP baseline are now in main | **Integrated documentation baseline**; implementation and cross-domain traceability remain open |
| V4 read-only reconciliation / PR #218 | `feat/issue-217-v4-pending-promotion-20261128` @ `7c14d5373b7d9e49b461e6b2d2bae7ca9d93d31b`; Draft/open | CircleCI succeeds on exact head. Actions run `46770028992` passed UI/adaptation, lint and typecheck; full Bun suite is running after correction of the last trigger-order-dependent assertion. Issue #215 targets this exact head; Termux result pending. | **Hosted full-suite in progress; device pending** |
| Integrated Issue #200 / PR #202 | `fix/termux-issue-200-full-suite-20261127` @ `7606aa1f0b4493aeb7607d11a7d4f4bb55ca53b7`; Draft/open | CircleCI `ci/circleci: verify` failure; branch 123 ahead / 42 behind its upstream payer-split branch and GitHub reports non-mergeable | **Not accepted**; diagnose exact-head failure and reconcile ancestry |
| Shared payer split / PR #169 | `fix/shared-commission-payer-split-20261124` @ `726115661283583648372611c0b07f3ecac00b15`; Draft/open | CircleCI succeeds; focused Actions run passes 64 tests / 7 files; full Actions run `46769991808` is running. Two fixture defects corrected after prior 1,859/168 result. | **Full-suite verification in progress**; upstream dependency of #202 |
| Termux verification defects / PR #97 | `fix/termux-verification-defects-20261122` @ `a7793adcd7302e012163980dd5657685d02bffb4`; Draft/open | CircleCI `ci/circleci: verify` success on this exact SHA; GitHub reports mergeable=false | **Hosted CI green, ancestry/mergeability unresolved**; no merge |
| PR #224 | Closed unmerged; superseded by #218 | Migration and V4 reconciliation work consolidated into #218; synthetic guest identity intentionally excluded | Historical duplicate integration path; do not reopen |
| PR #225 | Closed unmerged; final head `e1ca7bd15599d33c4e6b8434c9ccf45fe13f9252` | CircleCI failure on exact final head | Historical rejected candidate; do not merge |
| PR #220 | Merged to main | Merge commit `663bea31c13fef748ae6dcd969ac8d1e31b00a22` | Integrated; do not describe as isolated or unmerged |
| Issue #215 — Termux/device full suite | No posted runner result for the current #218 head | No device exit code 0 established | Device acceptance remains open |

The #218 audit is intentionally read-only. Its current exact head is `7c14d5373b7d9e49b461e6b2d2bae7ca9d93d31b`; CircleCI succeeds and GitHub Actions run `46770028992` is executing the full Bun suite after correcting its last observed assertion failure. Termux Issue #215 targets this exact head; no device result/exit code 0 is posted. PR #218 remains stacked on PR #202, whose current head is `7606aa1f0b4493aeb7607d11a7d4f4bb55ca53b7`, CircleCI is failing and the branch is non-mergeable (123 ahead / 42 behind its upstream payer-split branch). PR #169 current head is `726115661283583648372611c0b07f3ecac00b15`; CircleCI succeeds, its focused suite passes 64 tests, and its full suite remains in progress. The current source-level financial boundary remains read-only: no duplicate journal posting, funded promotion, collection, reserve release, settlement, payout, deployment or publication. The architecture baseline from #220 is already integrated into main; remaining architecture work is source-to-domain traceability and implementation/evidence gaps.

PR #223 contains a superseded 1% commission policy and must not be treated as the current policy baseline or merged as a policy source.

## 5. Work-package acceptance template

Each implementation package must include:
- Stable ID, bounded context, accountable owner and explicit source decision/version.
- Scope, non-goals, dependencies and blockers.
- API/event/data contracts and write ownership.
- Legal, security, privacy and financial effects.
- UI/user-journey impact.
- Migration, rollback and historical-data compatibility.
- Acceptance tests, including negative, idempotency, concurrency and failure cases.
- Exact implementation commit and exact test/CI/device/environment result.
- Explicit status and remaining blockers.

## 6. Immediate execution sequence

1. Integrate the isolated owner-approved V1 weighting implementation as one dependency-ordered unit: order snapshot, allocation/reward/settlement propagation, V2 historical replay, migration guards and populated migration tests. The isolated source shows new order placement snapshots V1; migration 0161's header comment saying current writers snapshot V2 is stale. Do not change historical records or rewrite the legacy splitter in place.
2. Reconcile all active policy decisions to code, migrations, tests and user journeys; keep older decisions archived as history.
3. Resolve source-level defects and merge conflicts on isolated implementation branches before running another full suite.
4. Obtain accessible exact-head CI logs for the red heads and correct actual source causes, not fixture-only symptoms.
5. Complete isolated D1/Worker/security/backup-restore and Termux acceptance.
6. Finish design and Arabic/English experience QA against stable domain contracts.
7. Do not deploy, collect, settle, release reserves, pay or publish without all gates and the owner's explicit command.
