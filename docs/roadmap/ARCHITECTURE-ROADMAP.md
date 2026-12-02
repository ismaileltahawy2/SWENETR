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
| Architecture and policy | Owner decisions mapped to canonical domain contracts; no unresolved active-policy contradictions | **In progress** — PR #218 order source snapshots active `REGISTRATION_TREE_RULE_V1` and preserves V2 only for historical records; migration 0161 still has stale V2-writer header prose. PR #202 has corrected V1 header prose and is now 125 commits ahead / 0 behind PR #169; however PR #218 is 492 ahead / 82 behind its current base head `80e66d99168ba4454358180138f9ec7d76a92dbf` (merge base `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`). Explicit integration and order → allocation → reward/settlement snapshot-version parity remain open; preserve historical V2 snapshots unchanged. |
| Legal, provider and privacy | Jurisdiction-specific activity classification, contracts, licensed payment-provider roles, privacy/consumer/tax review | **Open** — design boundary documented; no professional clearance claimed |
| Security and authorization | Least privilege, scoped roles, abuse controls, secrets handling, audit and negative authorization tests | **Open** — must be verified on the final source head |
| D1 and migrations | Disposable isolated D1, ordered migration, rollback, interrupted migration and backup/restore evidence | **Open** — local emulator evidence is not equivalent to real isolated D1 acceptance |
| Runtime and platform | Worker SSR/build, HTTP/RPC security, currency runtime, anonymous/static access and auth journey | **Open** — hosted/environment acceptance is not established |
| Full test suite | Full Bun suite and workspace suites green on exact candidate head | **Open** — PR #218 current head `431a5f911cab6f40cc9da361b0d0f9900cc744b3`: CircleCI SUCCESS, but no GitHub Actions run is yet associated with this SHA. Predecessor run `46884328553` completed 1,717 pass / 343 fail / 2 errors across 2,060 tests because migration 0325 recreated six effect-intent guards already installed by 0191/0194. Current commit `431a5f9` adds six `DROP TRIGGER IF EXISTS` statements before recreation; this fix awaits exact-head full-suite and clean D1 replay. Package suites, D1 rollback/backup-restore, Worker, transport, currency, security and production build are not yet accepted on this head. |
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
| Architecture evidence reconciliation / PR #226 | `arch/implementation-evidence-reconciliation-20261202` @ `2ae61434629509ebcc7ab43a518851dc2935e89a`; Draft/open | 38 ahead / 0 behind `main`; GitHub graph mergeable=true; exact-head `ci/circleci: verify` FAILURE | **Docs-only candidate; latest exact-head check failed; not merged** |
| V4 read-only reconciliation / PR #218 | `feat/issue-217-v4-pending-promotion-20261128` @ `431a5f911cab6f40cc9da361b0d0f9900cc744b3`; Draft/open | CircleCI SUCCESS. No Actions run is currently associated with this exact SHA. Prior run `46884328553` on predecessor `dea19c...` completed 1,717 pass / 343 fail / 2 errors: migration 0325 collided with six guards created earlier. Current commit `431a5f9` adds the missing six trigger drops before recreating; full-suite/D1 verification remains pending. PR #218 is 492 ahead / 82 behind current base, graph diverged/non-mergeable. Issue #215 targets `431a5f9`; no device result / exit code 0. | **Candidate repair committed; exact-head hosted/device gates remain open; read-only financial scope only** |
| Integrated Issue #200 / PR #202 | `fix/termux-issue-200-full-suite-20261127` @ `80e66d99168ba4454358180138f9ec7d76a92dbf`; Draft/open | 125 ahead / 0 behind current PR #169 head `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; GitHub reports mergeable=true; exact-head CircleCI SUCCESS | **Dependency ancestry and hosted CircleCI are reconciled; full acceptance and device gates remain separate** |
| Shared payer split / PR #169 | `fix/shared-commission-payer-split-20261124` @ `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; Draft/open | Exact-head CircleCI FAILURE. Last known full Actions run `46775915097` failed on merge ref `7f6f0c1c0fd14342163d48d9e3df6b3aba467661`: 1,840 / 2,027 passed, 187 failed. Focused TAHAWY run `46775915172` passed 64 tests / 7 files. | **Full acceptance remains open; focused pass is insufficient** |
| Termux verification defects / PR #97 | `fix/termux-verification-defects-20261122` @ `a7793adcd7302e012163980dd5657685d02bffb4`; Draft/open | CircleCI success on exact SHA; GitHub reports mergeable=false | **Hosted CI green, ancestry unresolved**; no merge |
| PR #224 | Closed unmerged; superseded by #218 | Migration and V4 reconciliation consolidated into #218; synthetic guest identity intentionally excluded | Historical duplicate integration path; do not reopen |
| PR #225 | Closed unmerged; final head `e1ca7bd15599d33c4e6b8434c9ccf45fe13f9252` | CircleCI failure on exact final head | Historical rejected candidate; do not merge |
| Issue #215 — Termux/device full suite | Runner payload targets PR #218 exact head `431a5f911cab6f40cc9da361b0d0f9900cc744b3` | Issue body targets this SHA; no posted runner result, logs or exact Termux exit code 0 | Device acceptance remains open |

Current evidence overrides older PR-body summaries. PR #218 current head is `431a5f911cab6f40cc9da361b0d0f9900cc744b3`; CircleCI succeeds, while no GitHub Actions run is currently associated with this exact SHA. Its predecessor `dea19c...` failed the complete Bun suite with 1,717 pass / 343 fail / 2 errors across 2,060 tests; the test logs identify `0325_split_agent_effect_intent_insert_guards.sql` attempting to recreate `trg_agent_effect_intent_insert_dispatch_guard` and sibling guards already installed by earlier migrations. Commit `431a5f9` adds `DROP TRIGGER IF EXISTS` for all six names before recreating them; this is the candidate idempotency repair and has not yet passed a fresh exact-head full suite or D1 replay. Issue #215 targets `431a5f9` without a device result. PR #218 is 492 ahead / 82 behind current base head `80e66d99168ba4454358180138f9ec7d76a92dbf`, merge base `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`; graph is diverged and PR metadata says non-mergeable. PR #202 is now 125 ahead / 0 behind PR #169, GitHub reports mergeable=true, and CircleCI succeeds on exact head `80e66d9`; this resolves the earlier #202/#169 ancestry divergence but does not integrate #218's 82 missing base commits. PR #169's exact-head CircleCI remains failed; its last known full Actions merge-ref run failed 1,840/2,027 while the focused TAHAWY suite passed 64/7. PR #226 is at `2ae61434629509ebcc7ab43a518851dc2935e89a`, 38 ahead / 0 behind `main`, graph-mergeable, but exact-head CircleCI fails. No focused pass, old SHA, skipped stage or queued device payload is counted as full acceptance.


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

1. Require a fresh GitHub Actions run on exact PR #218 head `431a5f911cab6f40cc9da361b0d0f9900cc744b3`. Confirm the 0325 trigger-drop repair through the full Bun suite and clean local D1 migration replay; do not reuse predecessor run `46884328553` as evidence for the new SHA.
2. After the Bun suite passes, complete the remaining FNF, FNF React and Quanta package suites, D1 migration smoke, interrupted rollback, backup/restore, Worker build, server-function transport, currency precision runtime, HTTP/RPC security and production build on the same exact candidate head. Record each gate separately.
3. Run Termux Issue #215 against exact PR #218 SHA `431a5f911cab6f40cc9da361b0d0f9900cc744b3`; require captured logs and exit code 0. A queued runner payload is not device acceptance.
4. Reconcile PR #218 with its current base PR #202 without force-pushing: #218 is 492 commits ahead / 82 behind base head `80e66d99168ba4454358180138f9ec7d76a92dbf` (merge base `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`). This is a true divergent graph; review the 82 base-only commits, integrate explicitly, then rerun every exact-head gate. Verify migration 0161's V1 comment agrees with the order writer that snapshots V1; rerun exact-head tests after integration.
5. PR #202 now compares 125 ahead / 0 behind PR #169 head `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; GitHub reports mergeable=true and CircleCI SUCCESS on `80e66d9`. Keep its full Actions/device acceptance separate; do not infer that PR #169's own exact-head CircleCI failure or prior full-suite result has been repaired.
6. Verify V1 order snapshot → allocation → referral reward/settlement propagation, V2 historical replay, migration immutability and populated-migration fixtures; preserve all existing historical snapshots.
7. Close source-to-domain traceability, isolated D1/Worker/security/backup-restore and legal/provider/privacy acceptance. Finish Arabic/English responsive UX and design QA against stable contracts. No deploy, collection, settlement, reserve release, payout or public release without all gates and the owner's explicit command.
