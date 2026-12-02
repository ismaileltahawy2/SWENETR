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
| Architecture and policy | Owner decisions mapped to canonical domain contracts; no unresolved active-policy contradictions | **In progress** — architecture baseline is integrated; source-to-domain traceability and exact implementation/evidence reconciliation remain open. PR #218's order writer snapshots `REGISTRATION_TREE_RULE_V1` and the versioned weighting module keeps V2 for historical snapshots, but migration 0161 on the current #218 head still claims new writers use V2. PR #202 contains the corrected V1 header prose, and #218 is 490 commits ahead / 2 behind that base. Integrate the two missing base commits and verify order → allocation → reward/settlement version propagation before treating the migration/source pair as reconciled. |
| Legal, provider and privacy | Jurisdiction-specific activity classification, contracts, licensed payment-provider roles, privacy/consumer/tax review | **Open** — design boundary documented; no professional clearance claimed |
| Security and authorization | Least privilege, scoped roles, abuse controls, secrets handling, audit and negative authorization tests | **Open** — must be verified on the final source head |
| D1 and migrations | Disposable isolated D1, ordered migration, rollback, interrupted migration and backup/restore evidence | **Open** — local emulator evidence is not equivalent to real isolated D1 acceptance |
| Runtime and platform | Worker SSR/build, HTTP/RPC security, currency runtime, anonymous/static access and auth journey | **Open** — hosted/environment acceptance is not established |
| Full test suite | Full Bun suite and workspace suites green on exact candidate head | **Open** — PR #218 head `7b7157a06563910cfa34161562fe8a82d1cf308d`: CircleCI succeeds; Actions run `46882625855` passed UI/adaptation, lint and typecheck and is running the full Bun suite. Package/D1/Worker/transport/currency/security/build and Termux acceptance remain open |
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
| Architecture evidence reconciliation / PR #226 | `arch/implementation-evidence-reconciliation-20261202` @ `121bf7bdab9ed940f72fceffe80e6223c4122a29`; Draft/open | 30 ahead / 0 behind `main`; GitHub graph mergeable=true; current exact-head CircleCI failure | **Docs-only candidate; current check failed; not merged** |
| V4 read-only reconciliation / PR #218 | `feat/issue-217-v4-pending-promotion-20261128` @ `7b7157a06563910cfa34161562fe8a82d1cf308d`; Draft/open | CircleCI success. Actions run `46882625855` passed setup/install/UI/adaptation/lint/typecheck and is running the full Bun suite. Package/D1/Worker/transport/currency/security/build pending. Issue #215 targets exact SHA; no device result. | **Hosted full-suite in progress; device pending; read-only boundary remains** |
| Integrated Issue #200 / PR #202 | `fix/termux-issue-200-full-suite-20261127` @ `7606aa1f0b4493aeb7607d11a7d4f4bb55ca53b7`; Draft/open | CircleCI failure; 123 ahead / 78 behind current payer-split base PR #169 at `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; graph diverged and GitHub non-mergeable | **Not accepted**; reconcile dependency divergence and exact-head failure |
| Shared payer split / PR #169 | `fix/shared-commission-payer-split-20261124` @ `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; Draft/open | CircleCI failure. Full Actions merge verification `46775915097` failed on `7f6f0c1c0fd14342163d48d9e3df6b3aba467661`: 1,840 / 2,027 passed, 187 failed. Focused run `46775915172` passed 64 / 7 files; later checks skipped. | **Not accepted; upstream dependency of #202** |
| Termux verification defects / PR #97 | `fix/termux-verification-defects-20261122` @ `a7793adcd7302e012163980dd5657685d02bffb4`; Draft/open | CircleCI success on exact SHA; GitHub reports mergeable=false | **Hosted CI green, ancestry unresolved**; no merge |
| PR #224 | Closed unmerged; superseded by #218 | Migration and V4 reconciliation consolidated into #218; synthetic guest identity intentionally excluded | Historical duplicate integration path; do not reopen |
| PR #225 | Closed unmerged; final head `e1ca7bd15599d33c4e6b8434c9ccf45fe13f9252` | CircleCI failure on exact final head | Historical rejected candidate; do not merge |
| Issue #215 — Termux/device full suite | Runner payload targets PR #218 head `7b7157a06563910cfa34161562fe8a82d1cf308d` | Issue body targets the current exact SHA; no posted execution result or exact exit code 0 | Device acceptance remains open |

Current evidence overrides older PR-body summaries. PR #218 is at `7b7157a06563910cfa34161562fe8a82d1cf308d`: CircleCI succeeds and Actions run `46882625855` has passed UI/adaptation, lint and typecheck and is executing the full Bun suite. Package/D1/Worker/transport/currency/security/build checks and Termux acceptance remain pending; Issue #215 targets this exact SHA without a posted device result. The current test fixture dynamically discovers and removes all insert-time guards only inside the legacy-writer test setup; no production guard is removed. PR #218 is stacked on PR #202 and is 490 ahead / 2 behind that base, with GitHub reporting mergeable. PR #202 remains CircleCI-failing and diverged from PR #169 by 123 ahead / 78 behind; PR #169's full Actions merge verification failed 1,840/2,027 with 187 failures, while focused TAHAWY verification does not certify full acceptance. PR #226 is at `121bf7bdab9ed940f72fceffe80e6223c4122a29`, 30 ahead / 0 behind `main`, graph-mergeable, but current exact-head CircleCI-failing. No status from another SHA, focused suite, cancelled run or skipped step can be treated as full acceptance.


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

1. Finish the current exact-head Actions run `46882625855` on PR #218. If the full Bun suite fails, fix each source regression or test-fixture defect on a follow-up commit and rerun to green; do not weaken production authorization or financial invariants.
2. After the Bun suite passes, complete the remaining FNF, FNF React and Quanta package suites, D1 migration smoke, interrupted rollback, backup/restore, Worker build, server-function transport, currency precision runtime, HTTP/RPC security and production build on the same exact candidate head. Record each gate separately.
3. Run Termux Issue #215 against exact PR #218 SHA `7b7157a06563910cfa34161562fe8a82d1cf308d`; require captured logs and exit code 0. A queued runner payload is not device acceptance.
4. Reconcile PR #218 with its base PR #202 without force-pushing: #218 is 490 commits ahead / 2 behind that base. Include the two base-only commits and verify migration 0161's V1 comment agrees with the order writer that snapshots V1; rerun exact-head tests after integration.
5. Reconcile PR #202 with PR #169 without rewriting history. #202 is 123 commits ahead / 78 behind PR #169 and is CircleCI-failing/non-mergeable; inspect the dependency graph and resolve conflicts before any merge decision. PR #169's old 1,840/187 merge-ref result is not evidence about the newer #218 head, but #169 itself remains failed and cannot be accepted as-is.
6. Verify V1 order snapshot → allocation → referral reward/settlement propagation, V2 historical replay, migration immutability and populated-migration fixtures; preserve all existing historical snapshots.
7. Close source-to-domain traceability, isolated D1/Worker/security/backup-restore and legal/provider/privacy acceptance. Finish Arabic/English responsive UX and design QA against stable contracts. No deploy, collection, settlement, reserve release, payout or public release without all gates and the owner's explicit command.
