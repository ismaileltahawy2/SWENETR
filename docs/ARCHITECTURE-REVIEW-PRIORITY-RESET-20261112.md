# SWENETR Architecture Review and Priority Reset — 2026-11-12

## Status and scope

**Status:** source-based architecture review and dependency-order recommendation; no new business policy approval, runtime authorization, migration authorization, or release authorization.
**Repository:** `ismaileltahawy2/SWENETR`
**Reviewed branch:** `docs/parallel-development-engine-20261110`
**Exact reviewed HEAD:** `fb4ed156dede87ac85b367034b82b1461e0885af`
**Exact-head CircleCI:** `ci/circleci: verify = success` at review time.
**Method:** GitHub source/tree inspection and exact-commit CI status. No local Bun run, local D1 run, hosted D1 concurrency test, production access, or deployment is claimed.

This review was requested by the owner on 2026-11-12: review the architecture and work by priority before expanding tests. It supersedes any implied instruction to continue expanding the TAHAWY race matrix as the immediate next task. It does not cancel the existing race contract or its acceptance requirements.

## Executive assessment

The project has a substantial documented architecture and several implemented financial safeguards, but its readiness is constrained by contract governance and evidence propagation rather than by a shortage of test cases. The PDSE is currently an advisory planning/impact-analysis system, not an autonomous synchronization engine: its execution and write flags remain false, its functional contract-consumer bindings are incomplete, and its UI surface contract remains draft. Therefore, parallel implementation across backend, finance, design and UI is not yet safe. Parallel read-only audits and non-conflicting documentation work are safe.

The current exact HEAD has a green CircleCI verify status. The working branch response reports `protected=false` and no required status checks; CI success is therefore evidence for this commit, not an enforced branch protection rule.

## Architecture findings

### A. Governance and source-of-truth drift — P0

1. `docs/ARCHITECTURE-EXECUTION-ORDER.md` still names `feat/partial-reversal-on-referral-settlement-stack-20261104` as its working branch and retains older phase snapshots. The current reviewed branch is `docs/parallel-development-engine-20261110`. Treat old branch/PR/head references in historical sections as dated evidence, not current execution pointers.
2. `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` is the controlling dependency-order rule and already requires a documentation/evidence reconciliation pass.
3. Root `AGENTS.md` contains inherited Higgsfield scroll-scrub template instructions. Its opening scope notice correctly says those instructions are historical and non-authoritative for SWENETR. Do not follow template instructions as product architecture and do not delete scaffold files without a scoped audit.
4. `README.md` explicitly says full application source migration is incomplete and the repository is not deployable. This is a release-readiness warning, not something contradicted or overridden by the existence of working routes and APIs.
5. The current branch is not protected and has no required status checks according to the branch endpoint. Consider this a governance control gap; do not change repository settings without explicit owner authorization.

**Required action:** maintain one current branch/commit/CI pointer in the active execution register and progress report; mark old branch snapshots historical; preserve the README non-deployable warning until a complete source migration and release audit proves otherwise.

### B. PDSE contract-consumer scoping — P0 architecture blocker

The source-evidence record `PDSE-BASELINE-SOURCE-EVIDENCE-20261111.md` documents a material analyzer design defect: the analyzer treats all declared contracts as one global unresolved list. A draft manifest contract can therefore block unrelated DB/BE/UI/EXT packages, while freezing an unrelated contract can misleadingly reduce the global blocker list. The analyzer does not yet establish which exact functional contract is required by each package/workstream/domain.

The analyzer remains advisory and hard-codes `execution_authorized=false` and `write_operations=false`. The change manifest currently declares only `PDSE-CHANGE-MANIFEST@1.0.0` as draft and has no consumer bindings. The existing baseline explicitly requires owner approval before changing the consumer model and requires versioned schema migration plus legacy dual-evaluation.

**Required action:** do not add task dispatch or executor behavior. Prepare the scoped consumer-binding architecture proposal first: stable contract IDs/versions, exact package-to-contract bindings, required/optional semantics, fail-closed missing bindings, legacy-manifest compatibility, and deterministic resolver output. Obtain owner approval before implementing that model.

### C. Architecture-to-UI synchronization — P0/P1 boundary

`PDSE-ARCHITECTURE-TO-UI-SYNCHRONIZATION-CONTRACT-20261111.md` is a design contract proposed for owner review. `schemas/pdse-ui-surface-contract.json` is version 1.5.0 and remains `draft`. The contract has explicit route/journey mappings and source fingerprints, but it does not authorize UI implementation. The contract itself identifies missing direct journey mappings for some domains and requires source evidence rather than inferred mappings.

**Required action:** complete the evidence-backed schema/API/read-model-to-screen-and-journey consumer matrix. Freeze only mappings supported by source and authorization evidence. Do not implement monetary UI states from draft contracts or imply unavailable financial operations are live.

### D. Monetary source provenance — P0

Recent work has materially advanced numeric precision snapshots: migration 0183 adds source precision to new TAHAWY reward sources; migration 0184 adds product/order precision snapshots; order placement copies the product exponent; fulfillment and referral settlement consume persisted source precision; reporting conversion verifies source precision against the fulfilled order. Exact-head CI is green for the reviewed commit.

Remaining boundary: source minor digits are not yet tied to a versioned internal currency-definition release and immutable raw evidence; target FX precision still uses runtime Intl/ICU. Legacy unknowns and non-EGP rows intentionally remain NULL/fail closed. The full amount-bearing writer/read-model/export/fixture inventory is not yet accepted as exhaustive. Do not seed synthetic currency metadata or backfill from current runtime values.

**Required action:** continue the source→writer→ledger/read-model→API/export/UI→test matrix, then prepare one coordinated provenance proposal. Do not add a partial registry migration, alter historical values, enable conversions, or activate settlement.

### E. Financial event lifecycle and TAHAWY reversal — P1 after P0 contracts

The 2026-11-12 TAHAWY claim/reversal contract correctly distinguishes historical claim acceptance from current active entitlement. It requires the exact first-primary readback to serve as the claim linearization point and preserves a later reversal as a subsequent immutable fact. It also states that the compensation writer is not authorized and that hosted D1 concurrency evidence is still required.

The most recent commits added local test-only fault-injection scenarios. Their presence does not establish production compensation behavior or hosted D1 concurrency correctness.

**Required action:** retain the current guards and contract. Defer further race-matrix expansion until the P0 consumer/provenance and authorization boundaries are reconciled. After those gates, execute the already-defined matrix; do not invent a new compensation policy.

### F. Security, migration, and release boundaries — P0

The architecture governance queue still requires actual server-side authentication/tenant authorization, CSRF/origin/session rules, rate limits, direct RPC transport, idempotency, concurrency, rollback and local Worker/D1 evidence. A green CI check does not prove these hosted/runtime properties. README continues to prohibit treating the repository as deployable until source migration and bindings are complete.

**Required action:** keep local-only Worker/D1 integration, migration-chain validation and security/authorization review as release-critical acceptance gates. No production writes, financial activation, merge or public deployment.

## Dependency-ordered priority queue

| Priority | Work package | Deliverable | Exit evidence | Parallelism |
|---|---|---|---|---|
| P0-1 | Governance reconciliation | Current branch/commit/CI pointer; stale plan references labeled historical; consistent active status register | Exact GitHub refs and reconciled docs | Documentation-only work may run in parallel |
| P0-2 | PDSE scoped contract model | Owner-review proposal for exact package/workstream contract consumers and legacy migration semantics | Reviewed proposal + owner decision; no executor | Architecture design sequential; independent read-only audits parallel |
| P0-3 | Monetary provenance matrix | Exhaustive amount-bearing source/writer/ledger/read-model/API/export/UI/test map; explicit unknowns | Source paths, schema references, writer/read-model evidence and gap list | Read-only domain inventories parallel; shared financial changes serialized |
| P0-4 | UI/UX impact evidence | Source-backed screen and journey mapping; identify unmapped consumers and authorization/state contracts | Frozen mapping only after owner approval; fingerprint evidence | Route-level audit parallel; shared CSS/tokens serialized |
| P0-5 | Security and persistence proof | Authentication/tenant/owner boundary, migration-chain and disposable Worker/D1 acceptance inventory | Exact commands, environment, commit and observed results | Threat-model review parallel; shared schema/writer changes serialized |
| P1-1 | Financial lifecycle | Execute existing TAHAWY claim/reversal and commission/referral acceptance matrices only after P0 prerequisites | Unit + local Worker/D1 + required hosted evidence; no false production claim | Tests may be authored earlier, execution follows implementation gates |
| P2 | Core commerce journeys | Customer, merchant, inventory, order, stockout and recovery UX | Frozen API/role/state contracts and end-to-end evidence | Parallel after contracts freeze |
| P3/P4 | Owner UI, integrations and scale | Owner center, POS, multilingual polish and external integrations | Separate scope, cost, legal/security and release approval | Later |

## Immediate next actions

1. Reconcile the active project status documents against the exact reviewed HEAD and stop using stale branch metadata as current state.
2. Draft the PDSE scoped contract-consumer proposal; do not implement it before owner approval.
3. Continue the monetary provenance and UI-consumer inventory in read-only mode, prioritizing missing source evidence over new test volume.
4. Keep TAHAWY race-test expansion queued, not active, until P0 architecture gates are closed.
5. Recheck exact-head CI after every committed change; never equate CI with local/hosted D1 or production acceptance.

## Explicit non-claims

This review does not claim the entire architecture is complete, the PDSE can execute or dispatch tasks, all UI consumers are mapped, the currency registry is implemented, compensation is production-ready, hosted D1 concurrency is proven, or the repository is deployable. No code, schema, financial policy, wallet, ledger, payout, reserve, production data, branch protection, merge or deployment was changed by this review document.
