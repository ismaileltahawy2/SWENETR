# SWENETR — Architecture Governance and Dependency-Ordered Priority

**Status:** Owner-directed working rule, recorded 2026-10-27.  
**Applies to:** Every future owner request, change, feature, migration, test, UI change, and integration.  
**Authority:** This document governs *ordering and intake only*. It does not silently approve new business rules, erase history, authorize deployment, or activate financial operations. The Master Project Plan preserves the full approved vision; the Execution Register remains the task/evidence ledger; ERROR-TRIAGE remains the single active defect index.

## 1. Operating rule: document first, implement second

Every new request is first recorded as a requirement/change proposal with:
1. Exact owner wording or a faithful summary, date, and approval status.
2. Affected architecture layers, data contracts, financial/security invariants, and existing decisions.
3. Dependencies, conflicts, migration impact, and whether it changes historical data or behavior.
4. Priority and reason, acceptance criteria, required automated tests, and evidence needed to call it complete.
5. Status: `PROPOSED`, `OWNER-APPROVED`, `IN PROGRESS`, `BLOCKED`, `CODED`, `TESTED`, or `ACCEPTED`.

An idea is not approved merely because it was discussed. A new approved request is added to the roadmap and ranked; it does not automatically interrupt the active P0 task. No accepted requirement is deleted: when a later decision supersedes one, mark the older decision **SUPERSEDED** and link the replacement. Do not change code to satisfy two conflicting rules at once.

Before implementation, write a small change-impact note: source-of-truth files, server/API contracts, schema/migration, data/financial effects, security implications, regression tests, rollback/compensation approach, and documentation to update. Prefer one coherent vertical slice over parallel unrelated feature work.

## 2. Architecture boundaries

- **Repository readiness reconciled:** README.md and the current release-gate section of the Master Plan both state that source migration is incomplete and the repository is not deployable. The earlier builder deployment is explicitly historical; public paths returned unauthenticated responses. Do not infer current deployability from that history.
- **Product/source of truth:** one shared merchant/product/order/inventory model; do not create duplicate module-specific sources of truth.
- **Server trust boundary:** server-derived identity, tenant/owner scope, amounts, eligibility, and trusted configuration; client state or route visibility is never authorization.
- **Transaction integrity:** atomic writes, idempotency, concurrency-safe state transitions, immutable snapshots, append-only audit evidence, and explicit compensating entries for reversals.
- **Financial separation:** keep project commission, registration-referral tree, transaction-referral/reroute, Association, TAHAWY aggregation, ordinary live-currency wallets, and Budget Surplus distinct. Shared orchestration does not mean shared balances.
- **Policy immutability:** current approved commission split is 50% project / 20% registration-referral tree / 20% transaction referral or reroute / 10% Merchant Association. Older 50/40/10 references are historical and superseded for current implementation. Only the owner can personally and directly authorize a split change.
- **TAHAWY/SWENETR:** 100,000,000 eligible TAHAWY represents one planned SWENETR unit, not a fiat exchange rate. No buying/selling SWENETR. Ordinary-holder conversion/threshold paths remain gated by the latest owner decision plus legal, accounting, security, FX, reconciliation, and explicit activation gates. The owner's separate exception applies only to the project's own 50% share and does not by itself change any financial calculation or move money.
- **No false completion:** code exists, unit tests pass, local Worker/D1 integration passes, CI passes, and production acceptance are different statuses. Cite exact commit and observed check. Never infer the reason for a failed CI run without logs.

## 3. Ordered implementation queue

### P0 — Re-establish one reliable source of truth and protect the foundation
1. Preserve the resolved repository-scope guard: root `AGENTS.md` starts with an explicit notice that inherited scroll-scrub/Higgsfield instructions are historical scaffold notes and are not authoritative for SWENETR product/architecture/security/financial work. Keep that notice; do not follow the inherited template body as SWENETR scope and do not delete scaffold files without a separate dependency review. README and Master Plan release status are aligned.
2. Keep Master Plan, Execution Register, Error Triage, commission policy, wallet policy, owner-control contract, and test plan consistent. Preserve history; label superseded decisions instead of erasing them.
3. Verify current branch head and status for the exact commit before planning around CI. Diagnose one reproducible failure at a time; do not add unrelated features while a P0 regression is unresolved.
4. Review migration order and dependencies, immutable order/commission snapshots, schema constraints, clean local migration chain, and local-only test isolation. This P0 gate includes P0-A currency provenance: finish the exhaustive monetary writer/read-model/export/fixture matrix, source-artifact integrity and licensing review, and legacy-unknown contract before proposing one coordinated registry/product/order/allocation/descendant migration. Registry release, activation, historical backfill, and production data mutation remain separately gated and are not authorized by this queue.
5. Harden and prove server-side authentication, owner/tenant authorization, CSRF/origin/session rules, rate limits, direct RPC transport, idempotency, and fail-closed behavior.
6. Complete real local Worker + disposable D1 integration for order creation, final-stock concurrency, cancellation/fulfillment races, commission accrual, rollback, and ledger invariants.

### P1 — Close financial correctness and accounting invariants
1. Prove gross-sale basis, merchant-listed price, integer minor-unit arithmetic, versioned currency precision, 2.5% (250bp) new-sale commission, and exact 50/20/20/10 conservation; preserve historical 1%/100bp rows without recalculation including remainders and large values.
2. Prove eligibility and isolation for each component; verified referral ancestry and transaction reroute are separate evidence paths. Test reversal/compensation and no double consumption.
3. Prove Association exact-product identity, three confirmed completed-sale threshold, seller exclusion, deduplication, eligibility races, and reserve conservation.
4. Prove TAHAWY aggregation source ownership, source/terminal-state guards, idempotent retry, concurrent claims, reversal compensation, immutable records, and unchanged wallets/Budget Surplus.
5. Keep the owner project-share exception as audited policy metadata only until a separately designed, reviewed, and tested financial path exists. No payout or money movement is enabled by the setting.

### P2 — Finish dependable core commerce and operational acceptance
1. Authenticated merchant/customer journeys, product lifecycle, inventory, orders, pricing, stock restoration, and privacy/tenant isolation.
2. Product canonical identity and verified matching, durable outbox/notifications, stockout routing limits, customer consent, cancellation/return/dispute handling.
3. Reconciliation, backup/restore drills, privacy/terms, support and legal/accounting review before any pilot or financial activation.

### P3 — Build approved user-facing capability on stable contracts
1. Owner control-center modules, merchant dashboards, Store OS/POS, barcode/QR, multilingual RTL/English UI, accessibility, responsive black/gold brand.
2. Expose only features with real data contracts and tested authorization. Mark unconnected modules as unavailable, not live. UI must not imply that a policy setting performs a financial operation.

### P4 — Future integrations and scale
1. Referral/agency/dropshipping, alternative suppliers, Local Brand Launchpad, external channels, payments, shipping, multi-agent orchestration, government/trade gateway, globalization.
2. Each integration requires owner-approved scope, lawful/technical permission, cost assessment, server-side contract, test doubles/isolated tests, audit, reconciliation, and failure/reversal handling.

## 4. Change-control checklist (required for every future addition)

- [ ] Capture requirement, provenance/date, and approved/proposed status.
- [ ] Check existing decisions and mark any superseded rule explicitly.
- [ ] Identify architecture layer, data owners, server contracts, schema and migration impact.
- [ ] Identify security, privacy, financial, concurrency, idempotency, reversal, and audit effects.
- [ ] Rank by dependency and risk; explain why it belongs before the next task.
- [ ] Define acceptance criteria and regression tests before coding.
- [ ] Implement the smallest coherent slice; do not bundle unrelated refactors/features.
- [ ] Update Master Plan + Execution Register + relevant domain document; update Error Triage only for active defects.
- [ ] Run the narrow regression test, then required CI suite; record exact commit and observed result.
- [ ] Keep unresolved items blocked/open; never infer production acceptance from CI.

## 5. Current next task

The next task is a **documentation and evidence reconciliation pass**, not another new feature: resolve the governance conflict above, align stale 50/40/10 references with the current 50/20/20/10 policy without deleting historical records, reconcile old immediate-work queues with the current P0/P1 order, and verify the exact current CI state. Then continue P0 Worker/D1, migration, authorization, concurrency, and rollback gaps. Do not start P2/P3 feature work while a reproducible P0 failure remains.



## Owner decision sequence — currency-scoped TAHAWY, isolated wallets, SWENETR backing — 2026-10-27

This ordered sequence is authoritative for implementation order. It records approved requirements; it does not authorize monetary movement or activation.

### P0-A — Reconcile data contracts before changing runtime behavior
1. Inventory every TAHAWY source, recipient reward, aggregation-book entry, wallet balance, reserve/surplus entry, claim/reversal, FX snapshot, SWENETR unit balance, and UI/report consumer. Trace schema → server write → ledger → read model → UI.
2. Verify currency code and minor-unit precision are mandatory and immutable at each source entry; partition TAHAWY by source_currency + source_minor_digits. Mixed-origin TAHAWY (e.g. 500 units from USD/EUR/SAR transactions) must remain separate currency-context balances. Do not sum unlike currencies into a convertible balance.
3. Mark every assumed TAHAWY-to-SWENETR ratio/threshold as planning-only unless independently approved in a reconciled denomination contract. Existing 100,000,000 TAHAWY-per-live-currency-minor-unit rule does not define a universal SWENETR ratio.
4. Acceptance: migration-chain tests; mixed-currency/precision tests; ownership/source linkage; immutable audit history; no change to existing balances; exact current-head CI status.

### P0-B — Model and prove mutually exclusive user choices
1. Keep the ordinary live-currency wallet separate from the user's SWENETR wallet. For a direct-currency choice, credit only the original transaction currency under its currency-specific minor-unit rules. For a future SWENETR choice, consume the exact source entitlement once and credit only the separate SWENETR ledger after all gates are approved.
2. Implement source-entitlement claims as idempotent, atomic, auditable entries with explicit compensation/reversal linkage. Prevent a retry, race, or reversal from consuming/crediting both routes or counting the same entitlement twice.
3. Acceptance: 0/1/many sources, mixed currencies, concurrent choices, duplicate retries, reversal/compensation, insufficient/held/reversed entitlements, and isolated disposable Worker/D1 tests.

### P0-C — Restricted multi-currency SWENETR backing subledger; valuation remains blocked
1. Design a dedicated future-conversion/backing ledger partitioned by original currency. It is not ordinary Budget Surplus, not the project's 50% commission share, and not an Association/referral remainder. Only an approved future SWENETR-route claim can move an entitlement into this restricted ledger; use double-entry reconciliation and never double count.
2. Developer/owner reporting must retain each source currency and valuation evidence. User-facing aggregate USD value is allowed only after every input is converted through an approved, timestamped FX basis; never add nominal USD/EUR/SAR amounts directly.
3. Before any operational SWENETR valuation, specify and test the FX source and fallback, timestamp/staleness, valuation frequency, eligible backing assets, liabilities/fees/held/reversed treatment, total outstanding-unit denominator, rounding/precision, custody, reconciliation, and disclosure. Until then, no live SWENETR price, issuance, mining, redemption, cash-out, settlement, or trading.
4. Permanent current restriction: no buying/selling SWENETR with live currencies. Any future trading requires a separate legal/accounting/security review and direct owner authorization.

### P1 — Complete commission component separation and allocation proofs
1. Finish independent 20% transaction-referral and 20% registration-referral paths; never release the combined compatibility reserve into an unverified recipient path.
2. Finish Association and referral floor-remainder conservation, reversals, race handling, and arbitrary-precision pool caps.
3. Prove exact 50/20/20/10 commission conservation and all ledger boundaries before considering financial activation.

### P2 and later — Only after P0/P1 gates
Continue core commerce, user-facing owner/merchant/customer modules, integrations and scale in the already defined P2–P4 order. Do not skip ahead because a UI or isolated unit test exists.

### Next action, single workstream at a time
**Start at P0-A, task 1:** produce the schema-to-UI inventory and identify exact gaps; then finish P0-A before altering wallet writes. After each slice: add targeted regression tests, run CI, record the exact commit and status, update this queue and the Execution Register, then advance to the next numbered task. If a test fails, stop feature progression and fix that failure first. No merge/deploy or financial activation.


## Owner-approved change — 2.5% SWENETR conversion fee (2026-10-27)

- Future approved TAHAWY-to-SWENETR conversion must apply a **2.5% fee to gross SWENETR conversion value**, borne by the user and deducted from the user's net conversion result. Record the fee as additional project income.
- Treat the fee as its own ledger/accounting component; it is not part of the sales commission split and cannot change the fixed 50/20/20/10 policy. Do not post it to Budget Surplus, the project's 50% commission entitlement, Association/referral ledgers, or the restricted backing ledger.
- Preserve source-currency partitions and valuation evidence. Never sum raw nominal values across currencies. A common-currency fee basis requires approved timestamped FX, and the fee requires explicit precision/rounding and reconciliation rules.
- Required acceptance tests: 2.5% calculation boundaries; source-currency partitioning; fee plus net-result conservation; retry idempotency; failed/cancelled conversion; reversal/compensation; no double counting; ledger isolation; and owner-only reconciliation.
- **Activation gate:** denomination and valuation remain unresolved. Document the policy now, but do not implement/activate monetary debits, fee income credits, or conversion execution until legal, accounting, FX, security, disclosure, reconciliation and explicit owner-approval gates are satisfied.


## 2026-11-04 — P0-A currency and settlement inventory update

- The current branch has completed bounded source-text inspection of all 155 SQL migrations and a static review of the principal commission, order, FX, TAHAWY, referral settlement, and stockout route writers/readers.
- P0-A task 1 is PARTIALLY COMPLETE, not accepted as complete: all migration files were inventoried and key runtime writers were traced, but the full currency-bearing schema-to-writer-to-ledger-to-read-model-to-UI/export-to-fixture matrix and structured dependency graph remain to be completed.
- New-sale commission is owner-approved at 2.5% gross eligible sale value (250bp), separate from merchant-listed price, with 50/20/20/10 split. Historical 1%/100bp and 50/40/10 data are preserved as historical versions only. Current fulfillment code explicitly writes 250bp/v2.
- Currency precision remains P0: runtime ICU/Intl still supplies minor digits to reporting/comparison FX; the immutable internal registry and full precision tuple are not yet implemented. SIX is the approved external evidence authority, but raw artifact bytes/checksum and release-level review/activation remain open.
- Next task remains P0-A: complete the source/read/write/consumer matrix and design the registry/legacy-unknown migration contract. No schema migration, backfill, activation, payout, merge, or deployment is authorized by this checkpoint.
- Exact-head CircleCI was failure on the branch head observed before this new documentation commit; the failure root cause is not available from status-only output. Refresh exact-head CI after commit and do not infer a cause.

## 2026-11-05 — P0-A currency provenance progress update

- Product → order → allocation → fulfillment descendants have now been traced at writer and migration level. P0-A source inventory is more complete, but still not accepted as complete because the internal currency registry release/evidence package and the full reader/export/test matrix remain open.
- SIX Group / ISO 4217 is owner-approved as external evidence authority. This is not an internal registry release approval. Original artifact bytes/checksum/validated EGP evidence and explicit internal release activation remain blockers. Keep EGP-only runtime behavior unchanged; no currency migration/seed/activation.
- The next safe sequence is: (1) acquire and verify original SIX evidence; (2) prepare the internal release proposal for owner approval; (3) only after approval, draft the coordinated product/order/allocation/descendant migration and writer contract; (4) update existing SQLite fixtures with valid test tuples while preserving staged pre-migration NULL legacy cases; (5) run Worker/D1 and exact-head CI acceptance. Do not split this into a product-only or settlement-only production patch.
- Exact branch evidence and acceptance detail are in docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md. The execution sequence is in docs/ARCHITECTURE-EXECUTION-ORDER.md. No runtime implementation or financial activation is authorized by this update.


## 2026-11-06 — P0-A execution pointer reconciled

The 2026-11-06 customer-referral exclusion is a binding owner policy implemented as a narrow change inside the existing referral-settlement workstream. It does not replace or reorder the active P0-A currency-provenance dependency. P0-A remains partially complete: the uploaded List One candidate has a recorded SHA-256 and successful XML parse, and its normalized rows were previously compared against the official SIX endpoint; however, byte-preserving official-source acquisition/authenticity, commercial reuse permission, and the complete writer/read-model/export/test-fixture inventory remain open. Continue Stage 0 evidence closure before any registry schema, source tuple writer, historical backfill, or currency activation. Preserve the existing EGP-only runtime behavior and all historical financial snapshots.


## 2026-11-10 — Owner-approved PDSE coordination architecture

The owner approved the SWENETR Parallel Development & Synchronization Engine. This is an additive coordination decision, not a replacement for the existing P0-A financial/source-provenance order or any prior approved business rule.

Authoritative records:
- docs/ADR-PARALLEL-DEVELOPMENT-SYNCHRONIZATION-ENGINE.md
- docs/PARALLEL-DEVELOPMENT-EXECUTION-PLAN.md
- schemas/change-manifest.schema.json
- changes/SWN-20261110-PDSE-001.json

**Priority:** first complete the evidence-based branch/PR/governance inventory and domain/dependency graph. Then freeze contracts and implement a deterministic read-only impact analyzer. Only then consider dry-run task orchestration. UI/design/UX/test planning can run concurrently after stable contracts; shared financial schema/writers, currency provenance, ledger/reversal and authorization work remain gated and sequential. No merge, deployment, migration, payout, reserve release or money movement is authorized by this architecture decision.

## PDSE baseline and dependency map — 2026-11-10

The initial branch/PR metadata inventory and evidence-linked domain dependency map are recorded in:
- docs/PDSE-REPOSITORY-BASELINE-20261110.md
- docs/PDSE-DOMAIN-DEPENDENCY-MAP-20261110.md

This coordination work is additive. It does not reorder Phase 0/P0-A currency provenance, alter the financial backlog, or authorize any financial writer, migration, payout, reserve release, merge, or deployment. All 53 open PRs were found to be Draft/unmerged at the snapshot. Major stacks are documented; full SHA/patch reconciliation remains open.


## 2026-11-12 — Owner-directed architecture review before test expansion

The owner directed that architecture review and dependency priority must precede further test expansion. The review is recorded in `docs/ARCHITECTURE-REVIEW-PRIORITY-RESET-20261112.md` against exact HEAD `fb4ed156dede87ac85b367034b82b1461e0885af` on `docs/parallel-development-engine-20261110`; CircleCI `ci/circleci: verify` was success at review time.

Immediate order is: (1) reconcile stale branch/commit pointers in active governance records; (2) prepare the PDSE package-to-functional-contract consumer model for owner review before changing analyzer semantics; (3) continue the evidence-backed monetary source/writer/ledger/read-model/API/export/UI/test matrix; (4) reconcile/freeze evidence-backed UI surfaces and journeys; (5) complete security, migration-chain and disposable Worker/D1 acceptance inventory; (6) resume the already-defined TAHAWY race matrix only after P0 architecture prerequisites are closed.

The PDSE remains advisory: no executor, task dispatch, autonomous writes, or UI code generation is authorized. The UI surface contract remains draft. The currency-definition release provenance and exhaustive consumer matrix remain open. Further TAHAWY race-test expansion is deferred, not cancelled. No policy, financial writer, migration, payout, production data, branch protection, merge or deployment is authorized by this review.


## 2026-11-12 — PDSE artifact reconciliation correction

The architecture review reconciliation is recorded in `docs/PDSE-ARCHITECTURE-REVIEW-RECONCILIATION-20261112.md`. The earlier simplified package-only consumer proposal is superseded; the existing registry/schema/resolver and the richer manifest-v2 migration design remain the canonical basis.

Important distinction: the 15-workstream consumer registry and its pure resolver exist, but all registry consumers remain unreviewed. That resolver does not implement the manifest-v2 exact consumer binding model. The current manifest schema/analyzer remain legacy. Do not infer assignments or exemptions, and do not cut over the global legacy gate until explicit owner adoption, versioned schema/validator, parity and migration acceptance are complete.

Next P0 work is to reconcile exact source hashes and current branch pointers, review consumer evidence individually, resolve existing v2 migration decisions, and continue the source-backed monetary writer/read-model/export/UI lineage inventory. The 3,299-line currency writer inventory is explicitly partial and carries a historical branch/checkpoint header; its size must not be treated as completeness or current-head verification. The 0184 numeric precision snapshot does not establish currency-definition release provenance.

No runtime behavior, financial policy, migration, manifest, test, production data, merge, or deployment was changed by this documentation reconciliation.


## Current dependency queue reconciliation — 2026-11-21

The 2026-11-18 comprehensive architecture inventory remains the controlling dependency order. The current navigation and evidence sources are:

1. `SWENETR-ARCHITECTURE-COMPREHENSIVE-INVENTORY-AND-PRIORITY-RESET-20261118.md` — Phase A–G and G-01 through G-14.
2. `SWENETR-CORE-GAP-TO-EVIDENCE-MATRIX-20261121.md` — P0 G-01 through G-11 source/contract/test/journey map.
3. `SWENETR-ARCHITECTURE-DECISION-INDEX-20261121.md` — approved, proposed, superseded and blocked decision status.
4. `SWENETR-EXECUTION-CONTROL-INDEX-20261120.md`, `EXECUTION-REGISTER.md` and `ERROR-TRIAGE.md` — live branch/PR/CI, implementation evidence and defect status.

**Current work order:** finish G-01 pointer/decision reconciliation; continue G-02 system context, bounded-context and aggregate ownership evidence; then G-03 identity/authorization, G-04 product/offer/inventory and G-05 order/route lifecycle. G-06 currency provenance and G-07 financial source-family closure follow those dependencies; G-08–G-11 migration, Worker/D1, recovery/security and read-model/UI acceptance remain separate gates. Do not expand AI Mission DAG, autonomous dispatch, supplier workflows, external connectors or UI breadth ahead of the core dependencies.

The approved 2026-11-21 vertical referral allocation decision is ADR-009 in the decision index and is implemented in the PR #77 review branch. The 2.5% commission applies from the first post-launch transaction; the owner confirmed no sales have occurred. No retrospective adjustment, payout, reserve release or settlement activation is in scope.

Branch topology remains unchanged: PR #77 is Draft/open/unmerged and stacked on PR #76; PR #76 currently has a failing CircleCI verify status whose exact failure detail is not available from the status response. PR #81 remains a separate Draft against main with its documented test-discovery/migration-source contradiction. Do not merge, retarget, rebase or delete these branches as part of pointer reconciliation.

This is an execution-order update only. It authorizes no schema or runtime change, merge, deployment, publication, financial operation or paid dependency.
