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
| Architecture and policy | Owner decisions mapped to canonical domain contracts; no unresolved active-policy contradictions | **In progress** — PR #218 source snapshots active `REGISTRATION_TREE_RULE_V1` and preserves V2 for historical records; migration 0161 still has stale V2-writer header prose. PR #202 contains corrected V1 header prose, but PR #218 is now 491 ahead / 81 behind its base branch (current base head `da856c5d081a61c9fe3ecf67f8bd496f658834de`, merge base `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`). Source/migration parity and integration remain open; preserve historical V2 snapshots unchanged. |
| Legal, provider and privacy | Jurisdiction-specific activity classification, contracts, licensed payment-provider roles, privacy/consumer/tax review | **Open** — design boundary documented; no professional clearance claimed |
| Security and authorization | Least privilege, scoped roles, abuse controls, secrets handling, audit and negative authorization tests | **Open** — must be verified on the final source head |
| D1 and migrations | Disposable isolated D1, ordered migration, rollback, interrupted migration and backup/restore evidence | **Open** — local emulator evidence is not equivalent to real isolated D1 acceptance |
| Runtime and platform | Worker SSR/build, HTTP/RPC security, currency runtime, anonymous/static access and auth journey | **Open** — hosted/environment acceptance is not established |
| Full test suite | Full Bun suite and workspace suites green on exact candidate head | **Open** — PR #218 head `dea19caba74433700d6eafec8ce5272f821d33e4`: CircleCI succeeds; Actions `46884328553` passed setup/install/UI/adaptation/lint/typecheck and is running the complete Bun suite. Package suites and D1 smoke/rollback/backup-restore, Worker, transport, currency, security and production build remain pending. The earlier `7b7157a...` head passed Bun + three package suites but failed clean local D1 replay at migration 0191's monolithic effect-intent guard (expression depth 100); `dea19c...` splits that proof in 0191/0194 and awaits exact-head verification. |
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
| Architecture evidence reconciliation / PR #226 | `arch/implementation-evidence-reconciliation-20261202` @ `fa70b9df1ad4a36849ae6f8a7027be095a5ffea0`; Draft/open | 31 ahead / 0 behind `main`; GitHub graph mergeable=true; exact-head `ci/circleci: verify` FAILURE (job `211270b6-34fa-4212-9283-f1ea3e6d5594`) | **Docs-only candidate; exact-head check failed; not merged** |
| V4 read-only reconciliation / PR #218 | `feat/issue-217-v4-pending-promotion-20261128` @ `dea19caba74433700d6eafec8ce5272f821d33e4`; Draft/open | CircleCI SUCCESS. Actions `46884328553`: UI/adaptation, lint and typecheck passed; full Bun suite running. Prior head `7b7157a...` passed 2,107 Bun tests and FNF/FNF React/Quanta, then failed D1 smoke at monolithic effect-intent guard (SQLite depth 100). Current head splits the guard in migrations 0191/0194; this repair remains unverified until new D1 smoke passes. Rollback/backup-restore/Worker/transport/currency/security/build and Termux pending; Issue #215 targets `dea19c...`, no device result/exit 0. | **Hosted verification in progress; dependency diverged; read-only scope only** |
| Integrated Issue #200 / PR #202 | `fix/termux-issue-200-full-suite-20261127` @ `7606aa1f0b4493aeb7607d11a7d4f4bb55ca53b7`; Draft/open | Compared with PR #169 base `2ed47cd67b572d5ebcc9f969b042ce08f177862d`: 124 ahead / 0 behind (base is ancestor); current PR metadata still reports `mergeable=false`; exact-head CircleCI FAILURE | **Not accepted**; CI failure and PR mergeability remain blockers |
| Shared payer split / PR #169 | `fix/shared-commission-payer-split-20261124` @ `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; Draft/open | Current combined CircleCI status PENDING. Last known full Actions run `46775915097` failed on merge ref `7f6f0c1c0fd14342163d48d9e3df6b3aba467661`: 1,840 / 2,027 passed, 187 failed. Focused TAHAWY run `46775915172` passed 64 tests / 7 files. | **Not accepted; full-suite failure unresolved; upstream of #202** |
| Termux verification defects / PR #97 | `fix/termux-verification-defects-20261122` @ `a7793adcd7302e012163980dd5657685d02bffb4`; Draft/open | CircleCI success on exact SHA; GitHub reports mergeable=false | **Hosted CI green, ancestry unresolved**; no merge |
| PR #224 | Closed unmerged; superseded by #218 | Migration and V4 reconciliation consolidated into #218; synthetic guest identity intentionally excluded | Historical duplicate integration path; do not reopen |
| PR #225 | Closed unmerged; final head `e1ca7bd15599d33c4e6b8434c9ccf45fe13f9252` | CircleCI failure on exact final head | Historical rejected candidate; do not merge |
| Issue #215 — Termux/device full suite | Runner payload targets PR #218 exact head `dea19caba74433700d6eafec8ce5272f821d33e4` | Issue body retargeted to this SHA; no runner result/comment or exact Termux exit code 0 | Device acceptance remains open |

Current evidence overrides older PR-body summaries. PR #218 is at `dea19caba74433700d6eafec8ce5272f821d33e4`; CircleCI succeeds and Actions `46884328553` has passed UI/adaptation, lint and typecheck and is running the full Bun suite. The previous head `7b7157a...` passed all 2,107 Bun tests and FNF/FNF React/Quanta suites, then failed the clean local D1 migration smoke at `trg_agent_effect_intent_insert_guard` with SQLite expression depth 100. Root cause: the original monolithic authorization proof was created in migration 0191, before forward repair 0325. The current head splits that proof into bounded guards in 0191 and rebinds approval states in 0194, preserving every predicate; its D1 result is pending. All later rollback/backup-restore/Worker/transport/currency/security/build stages and Termux remain open. PR #218 is now 491 ahead / 81 behind base head `da856c5d...` (merge base `d0523937...`) and the compare is diverged; do not merge or rewrite history. PR #202 compares 124 ahead / 0 behind PR #169 base `2ed47cd...`, but GitHub still reports non-mergeable and CircleCI fails. PR #169 combined CircleCI is currently pending; its last known full Actions run failed 1,840/2,027 (187 failures), while focused TAHAWY passed 64/7. PR #226 is at `fa70b9df1ad4a36849ae6f8a7027be095a5ffea0`, 31 ahead / 0 behind `main`, graph-mergeable, but exact-head CircleCI failed. No status from another SHA, focused suite, cancelled run or skipped step can be treated as full acceptance.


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

1. Finish the current exact-head Actions run `46884328553` on PR #218 and inspect the exact D1 failure/pass, not just the aggregate workflow result. If the full Bun suite fails, fix each source regression or test-fixture defect on a follow-up commit and rerun to green; do not weaken production authorization or financial invariants.
2. After the Bun suite passes, complete the remaining FNF, FNF React and Quanta package suites, D1 migration smoke, interrupted rollback, backup/restore, Worker build, server-function transport, currency precision runtime, HTTP/RPC security and production build on the same exact candidate head. Record each gate separately.
3. Run Termux Issue #215 against exact PR #218 SHA `dea19caba74433700d6eafec8ce5272f821d33e4`; require captured logs and exit code 0. A queued runner payload is not device acceptance.
4. Reconcile PR #218 with its base PR #202 without force-pushing: #218 is 491 commits ahead / 81 behind current base head `da856c5d081a61c9fe3ecf67f8bd496f658834de` (merge base `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`). This is a true divergent graph; identify and review the base-only commits, then integrate explicitly and rerun exact-head checks. Include the two base-only commits and verify migration 0161's V1 comment agrees with the order writer that snapshots V1; rerun exact-head tests after integration.
5. Reconcile PR #202 with PR #169 without rewriting history. The current graph compare says #202 is 124 ahead / 0 behind PR #169 head `2ed47cd67b572d5ebcc9f969b042ce08f177862d`, but PR metadata still reports non-mergeable and CircleCI fails; inspect actual PR conflict metadata and resolve the blocker before any merge decision. PR #169's old 1,840/187 merge-ref result is not evidence about the newer #218 head, but #169 itself remains failed and cannot be accepted as-is.
6. Verify V1 order snapshot → allocation → referral reward/settlement propagation, V2 historical replay, migration immutability and populated-migration fixtures; preserve all existing historical snapshots.
7. Close source-to-domain traceability, isolated D1/Worker/security/backup-restore and legal/provider/privacy acceptance. Finish Arabic/English responsive UX and design QA against stable contracts. No deploy, collection, settlement, reserve release, payout or public release without all gates and the owner's explicit command.
