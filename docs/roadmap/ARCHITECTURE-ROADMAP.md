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
| Architecture and policy | Owner decisions mapped to canonical domain contracts; no unresolved active-policy contradictions | **In progress** — PR #218 order source snapshots active `REGISTRATION_TREE_RULE_V1` and preserves V2 only for historical records; PR #234 carries the matching migration 0161 header correction on a follow-up branch based on exact PR #218 head `431a5f911cab6f40cc9da361b0d0f9900cc744b3` (3 ahead / 0 behind); the correction commit is `b7e8d4b8b1aadb0b83d796d3575c0d2ccca90bc1`, with no SQL/schema/runtime change; latest exact-head CircleCI `ci/circleci: verify` FAILURE (the earlier SUCCESS is superseded); failure logs unavailable, no cause inferred. Full D1/device/integration acceptance remains open. PR #202 has corrected V1 header prose and is now 125 commits ahead / 0 behind PR #169; however PR #218 is 492 ahead / 82 behind its current base head `80e66d99168ba4454358180138f9ec7d76a92dbf` (merge base `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`). Explicit integration and order → allocation → reward/settlement snapshot-version parity remain open; preserve historical V2 snapshots unchanged. |
| Legal, provider and privacy | Jurisdiction-specific activity classification, contracts, licensed payment-provider roles, privacy/consumer/tax review | **Open** — design boundary documented; no professional clearance claimed |
| Security and authorization | Least privilege, scoped roles, abuse controls, secrets handling, audit and negative authorization tests | **Open** — must be verified on the final source head |
| D1 and migrations | Disposable isolated D1, ordered migration, rollback, interrupted migration and backup/restore evidence | **Open** — local emulator evidence is not equivalent to real isolated D1 acceptance |
| Runtime and platform | Worker SSR/build, HTTP/RPC security, currency runtime, anonymous/static access and auth journey | **Open** — hosted/environment acceptance is not established |
| Full test suite | Full Bun suite, package suites, clean D1 chain, rollback/restore, Worker, transport, security and build green on exact candidate head | **Open** — PR #218 head `431a5f911cab6f40cc9da361b0d0f9900cc744b3` Actions run `46885379369`: full Bun PASS and FNF/FNF React/Quanta PASS; D1 smoke failed at migration 0195 owner-authority trigger (SQLite expression depth 100). PR #235 cumulative head `3677ddc04dd4ab6c18a12b9745d695f5eef4e853` includes the correlated row-value owner-approval guard repair and the migration 0133 `legacy_alter_table` guard. The configured CircleCI workflow includes full Bun, all three package suites, local Wrangler D1 migration smoke, interrupted-migration rollback, backup/restore, Worker build, server transport, HTTP/RPC security, currency precision runtime and production build. However, the latest exact-head combined status for `3677ddc04dd4ab6c18a12b9745d695f5eef4e853` is FAILURE, superseding an earlier SUCCESS; no step-level failure logs were accessible in this review. Termux/device run remains open; no device exit code 0 yet. |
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
| Architecture evidence reconciliation / PR #226 | `arch/implementation-evidence-reconciliation-20261202` @ `f2cab79048cb787399842e97df512dbdec96a526` (latest checked head); Draft/open | 130 ahead / 0 behind `main`; latest exact-head `ci/circleci: verify` FAILURE; GitHub PR metadata reports mergeable=false | Docs-only architecture/evidence candidate; earlier SUCCESS on `ec0519f` is superseded. Step-level logs unavailable; no failure cause inferred; not merged |
| Registration weighting parity / PR #234 | `arch/registration-tree-v1-parity-20261202` @ `b7e8d4b8b1aadb0b83d796d3575c0d2ccca90bc1`; Draft/open | 3 ahead / 0 behind exact PR #218 head `431a5f911cab6f40cc9da361b0d0f9900cc744b3`; comment-only migration 0161 V1 correction; latest exact-head `ci/circleci: verify` FAILURE supersedes an earlier SUCCESS; failure logs unavailable here | **Source-comment parity corrected on isolated follow-up; CI currently failing; D1/device/integration remain open** |
| TAHAWY order-to-vault weighting guard / PR #236 | `test/referral-tree-order-vault-version-guard-20261202` @ `427c58bb07e5094585ec3641f7ffe33d8ff103d1`; Draft/open | Test-only: 22 lines in `tests/commission-pending-tahawy-ledger.test.ts`; a V2 order paired with a V1 pending TAHAWY vault is rejected and no vault row remains. 1 ahead / 0 behind exact PR #218 base `431a5f911cab6f40cc9da361b0d0f9900cc744b3`; exact-head CircleCI SUCCESS; GitHub mergeable=true | **Negative guard regression covered on isolated branch; review/integration remain open** |
| SQLite rebuild compatibility / PR #235 | `fix/termux-d1-migration-chain-20261202` @ `3677ddc04dd4ab6c18a12b9745d695f5eef4e853`; Draft/open | Based on PR #233 exact head; adds `PRAGMA legacy_alter_table = ON/OFF` around migration 0133 table replacement, matching the PR #202 correction. The earlier exact-head CircleCI SUCCESS is superseded by the latest combined-status FAILURE for this SHA; failure logs unavailable here. Termux Issue #215 remains open with no runner result/comment or device exit code 0 | **Migration compatibility candidate; CI currently failing; device acceptance open** |
| V4 read-only reconciliation / PR #218 | `feat/issue-217-v4-pending-promotion-20261128` @ `431a5f911cab6f40cc9da361b0d0f9900cc744b3`; Draft/open | Actions `46885379369`: full Bun + FNF/FNF React/Quanta PASS; D1 smoke FAIL at migration 0195 owner-authority trigger, expression depth 100. Migration 0325 duplicate-trigger defect corrected by `431a5f9`. PR #218 remains 492 ahead / 82 behind current #202 head; diverged/non-mergeable. PR #233 provides row-value owner-approval guard repair; its standalone check currently FAILURE. PR #235 cumulative head `3677ddc04dd4ab6c18a12b9745d695f5eef4e853` contains both the owner-approval depth repair and the 0133 SQLite pragma repair. Its earlier exact-head CircleCI SUCCESS has been superseded by the latest combined-status FAILURE on the same SHA; step-level failure logs are unavailable here, so the cause is not inferred. Issue #215 targets this exact SHA but has no runner result, captured device logs or exit code 0. The Android workflow branch filter includes this candidate and uses `bun install --ignore-scripts` for Android ARM64 compatibility. | **Combined candidate not accepted; CI currently failing; device and integration remain open; read-only financial scope only** |
| Integrated Issue #200 / PR #202 | `fix/termux-issue-200-full-suite-20261127` @ `80e66d99168ba4454358180138f9ec7d76a92dbf`; Draft/open | 125 ahead / 0 behind current PR #169 head `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; GitHub reports mergeable=true; latest exact-head CircleCI `ci/circleci: verify` FAILURE | **Dependency ancestry reconciled; hosted verification regressed/failed; full acceptance and device gates remain open** |
| Shared payer split / PR #169 | `fix/shared-commission-payer-split-20261124` @ `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; Draft/open | Exact-head CircleCI FAILURE. Last known full Actions run `46775915097` failed on merge ref `7f6f0c1c0fd14342163d48d9e3df6b3aba467661`: 1,840 / 2,027 passed, 187 failed. Focused TAHAWY run `46775915172` passed 64 tests / 7 files. | **Full acceptance remains open; focused pass is insufficient** |
| Termux verification defects / PR #97 | `fix/termux-verification-defects-20261122` @ `a7793adcd7302e012163980dd5657685d02bffb4`; Draft/open | CircleCI success on exact SHA; GitHub reports mergeable=false | **Hosted CI green, ancestry unresolved**; no merge |
| PR #224 | Closed unmerged; superseded by #218 | Migration and V4 reconciliation consolidated into #218; synthetic guest identity intentionally excluded | Historical duplicate integration path; do not reopen |
| PR #225 | Closed unmerged; final head `e1ca7bd15599d33c4e6b8434c9ccf45fe13f9252` | CircleCI failure on exact final head | Historical rejected candidate; do not merge |
| Issue #215 — Termux/device full suite | Runner payload targets PR #235 exact head `3677ddc04dd4ab6c18a12b9745d695f5eef4e853` on `fix/termux-d1-migration-chain-20261202` | Issue body retargeted; no runner result/comment, logs or exact Termux exit code 0 | Device acceptance remains open |

Current evidence overrides older PR-body summaries. PR #218 head is `431a5f911cab6f40cc9da361b0d0f9900cc744b3`; Actions `46885379369` completed with the full Bun suite and FNF/FNF React/Quanta package suites passing, then D1 smoke failed at migration 0195 trigger `trg_agent_approval_requires_live_owner_authority` with SQLite expression depth 100. The prior migration 0325 duplicate-trigger blocker was corrected by `431a5f9`, which drops all six existing effect-intent guards before recreation. PR #233 follow-up head `d61a4a68e62d8ee3632d7395dc065474f24d05cd` rewrites migration 0195 as one correlated authorization proof using row-value comparisons, preserving same-effect-row binding and all original task/mission/lease/dispatch/workload/agent/grant/capability/policy checks. Local SQLite compilation at expression depth 100 and synthetic exact-positive/mismatched-grant-negative checks passed; exact-head CircleCI passed. Hosted D1 smoke, GitHub Actions full run and Termux remain pending. Issue #215 targets PR #233 exact SHA; no device result or exit code 0. PR #218 remains 492 ahead / 82 behind current #202 head `80e66d99168ba4454358180138f9ec7d76a92dbf`, merge base `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`; graph diverged and PR metadata says non-mergeable. PR #202 is 125 ahead / 0 behind PR #169, GitHub reports mergeable=true but latest exact-head CircleCI is FAILURE on `80e66d9`; PR #169 exact-head CircleCI remains FAILURE. PR #226 last recorded evidence head is `beccc98f18cfd9d858d8376cf847ff5c8c7b137b`, 89 ahead / 0 behind `main`; GitHub metadata reports mergeable=false while exact-head CircleCI is SUCCESS. PR #232 is a closed redundant draft; its underlying five-drop correction is already on PR #218 head `431a5f9`. No focused pass, CircleCI-only pass, old SHA, skipped stage or queued device payload is counted as full acceptance.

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
3. Run Termux Issue #215 against exact PR #235 SHA `3677ddc04dd4ab6c18a12b9745d695f5eef4e853`; require captured logs and exit code 0. The issue is still open with no runner comment/result. A queued runner payload is not device acceptance.
4. Reconcile PR #218 with its current base PR #202 without force-pushing: #218 is 492 commits ahead / 82 behind base head `80e66d99168ba4454358180138f9ec7d76a92dbf` (merge base `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`). This is a true divergent graph; review the 82 base-only commits, integrate explicitly, then rerun every exact-head gate. Carry PR #234's migration 0161 V1 comment correction through review and exact-head verification; then rerun all affected gates after any integration.
5. PR #202 compares 125 ahead / 0 behind PR #169 head `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; GitHub reports mergeable=true but latest exact-head CircleCI is FAILURE on `80e66d9`. Keep its full Actions/device acceptance separate; do not infer that PR #169's own exact-head CircleCI failure or prior full-suite result has been repaired.
6. Review PR #236's test-only V2-order/V1-vault rejection case. It is 1 commit ahead / 0 behind PR #218 and its exact-head CircleCI passed; keep it draft/unmerged until the #218/#202 integration graph is reconciled, then rerun the regression on the integrated exact head. Verify V1 order snapshot → allocation → referral reward/settlement propagation, V2 historical replay, migration immutability and populated-migration fixtures; preserve all historical snapshots.
7. Close source-to-domain traceability, isolated D1/Worker/security/backup-restore and legal/provider/privacy acceptance. Finish Arabic/English responsive UX and design QA against stable contracts. No deploy, collection, settlement, reserve release, payout or public release without all gates and the owner's explicit command.
