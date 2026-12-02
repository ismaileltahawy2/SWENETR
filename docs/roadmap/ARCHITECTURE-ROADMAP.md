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
| Full test suite | Full Bun suite and workspace suites green on exact candidate head | **Open** — PR #218 head `22ed4e1df0f58e20258cb3c1eb048b4cb6fe88c1`: CircleCI succeeds; rerun Actions job passed UI/adaptation, lint and typecheck and is running the full Bun suite. Package/D1/Worker/security/build and Termux acceptance remain open |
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
| Architecture control plane / PR #220 | Merged to `main` on 2026-11-30; merge commit `663bea31c13fef748ae6dcd969ac8d1e31b00a22` | GitHub confirms merge; control plane, roadmap, Knowledge Base, business-model and IP baseline integrated | **Integrated documentation baseline**; implementation remains open |
| Architecture evidence reconciliation / PR #226 | `arch/implementation-evidence-reconciliation-20261202` @ `720fa027665c27fd0331d72b8ea914bab79b8e18`; Draft/open | 27 ahead / 0 behind `main`; GitHub graph mergeable=true; exact-head `ci/circleci: verify` FAILURE (latest combined status; earlier success records superseded) | **Docs-only candidate; exact-head verification unresolved; not merged** |
| V4 read-only reconciliation / PR #218 | `feat/issue-217-v4-pending-promotion-20261128` @ `22ed4e1df0f58e20258cb3c1eb048b4cb6fe88c1`; Draft/open | CircleCI success. Rerun Actions run `46878923502` passed setup/install/UI/adaptation, lint and typecheck; full Bun suite in progress. Package/D1/Worker/security/build pending. Issue #215 targets exact SHA; no device result. | **Hosted full-suite in progress; device pending; read-only boundary remains** |
| Integrated Issue #200 / PR #202 | `fix/termux-issue-200-full-suite-20261127` @ `7606aa1f0b4493aeb7607d11a7d4f4bb55ca53b7`; Draft/open | CircleCI failure; 123 ahead / 78 behind current payer-split base PR #169 at `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; graph diverged and GitHub non-mergeable | **Not accepted**; reconcile dependency divergence and exact-head failure |
| Shared payer split / PR #169 | `fix/shared-commission-payer-split-20261124` @ `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; Draft/open | CircleCI failure. Full Actions merge verification `46775915097` failed on `7f6f0c1c0fd14342163d48d9e3df6b3aba467661`: 1,840 / 2,027 passed, 187 failed. Focused run `46775915172` passed 64 / 7 files; later checks skipped. | **Not accepted; upstream dependency of #202** |
| Termux verification defects / PR #97 | `fix/termux-verification-defects-20261122` @ `a7793adcd7302e012163980dd5657685d02bffb4`; Draft/open | CircleCI success on exact SHA; GitHub reports mergeable=false | **Hosted CI green, ancestry unresolved**; no merge |
| PR #224 | Closed unmerged; superseded by #218 | Migration and V4 reconciliation consolidated into #218; synthetic guest identity intentionally excluded | Historical duplicate integration path; do not reopen |
| PR #225 | Closed unmerged; final head `e1ca7bd15599d33c4e6b8434c9ccf45fe13f9252` | CircleCI failure on exact final head | Historical rejected candidate; do not merge |
| Issue #215 — Termux/device full suite | Runner payload targets PR #218 head `22ed4e1df0f58e20258cb3c1eb048b4cb6fe88c1` | Issue body retargeted; no posted execution result or exact exit code 0 | Device acceptance remains open |

Current evidence overrides older PR-body summaries. PR #218 is at `22ed4e1df0f58e20258cb3c1eb048b4cb6fe88c1`: CircleCI succeeds and rerun Actions run `46878923502` is executing the full Bun suite after UI/adaptation, lint and typecheck passed. Package/D1/Worker/security/build checks and Termux acceptance remain pending; Issue #215 targets this exact SHA without a posted device result. PR #218 is stacked on PR #202, which is 123 ahead / 78 behind current PR #169 base and CircleCI-failing/non-mergeable. PR #169's full Actions merge verification failed 1,840/2,027 with 187 failures; focused 64-test TAHAWY verification does not certify the entire suite. PR #226 is 27 ahead / 0 behind `main` and graph-mergeable; its exact-head combined status is FAILURE, superseding earlier success records. Step-level CircleCI logs are unavailable, so the cause remains unverified. No status from another SHA, focused suite, cancelled run or skipped step can be treated as full acceptance.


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

1. Stabilize payer-split dependency PR #169 first. Diagnose the 187 failures recorded by full Actions merge verification `46775915097` on merge ref `7f6f0c1c0fd14342163d48d9e3df6b3aba467661`; separate production-source regressions from outdated source assertions and malformed fixtures, then rerun the full suite and every skipped downstream check on a newly verified exact head.
2. Reconcile PR #202 with its current PR #169 base without force-pushing or rewriting history. Its graph currently diverges by 123 commits ahead / 78 behind; choose and execute an explicit dependency reconciliation, then verify the resulting integrated head before using it as a base.
3. Keep PR #218 stacked until #202 is stable. Complete Actions run `46878684417`, including package suites, local D1 migration/rollback/backup-restore, Worker, server transport, currency precision, security and production build. Run the Termux full suite against the exact current #218 SHA `88ac68c415b0bd87484fd75bdf0286a88d0ba98b`; do not transfer results from an earlier commit.
4. Integrate owner-approved V1 weighting as one dependency-ordered unit: order snapshot, allocation/reward/settlement propagation, V2 historical replay, migration guards and populated migration tests. Do not alter historical snapshots or rewrite the legacy splitter in place.
5. Reconcile active owner policies to source, migrations, tests and journeys; preserve superseded decisions as archive-only history.
6. Close source-to-domain traceability, isolated D1/Worker/security/backup-restore and legal/provider/privacy acceptance before any deployability claim.
7. Finish Arabic/English responsive UX and design QA against stable contracts. Do not deploy, collect, settle, release reserves, pay or publish without all gates and the owner's explicit command.
