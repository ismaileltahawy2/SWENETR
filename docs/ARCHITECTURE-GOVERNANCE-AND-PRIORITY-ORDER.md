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

- **Repository readiness conflict:** README.md says the full application source migration is incomplete and the repository must not be treated as deployable, while the Master Plan describes a deployed first release. These statements require evidence-based reconciliation; do not infer deployability from either statement alone.
- **Product/source of truth:** one shared merchant/product/order/inventory model; do not create duplicate module-specific sources of truth.
- **Server trust boundary:** server-derived identity, tenant/owner scope, amounts, eligibility, and trusted configuration; client state or route visibility is never authorization.
- **Transaction integrity:** atomic writes, idempotency, concurrency-safe state transitions, immutable snapshots, append-only audit evidence, and explicit compensating entries for reversals.
- **Financial separation:** keep project commission, registration-referral tree, transaction-referral/reroute, Association, TAHAWY aggregation, ordinary live-currency wallets, and Budget Surplus distinct. Shared orchestration does not mean shared balances.
- **Policy immutability:** current approved commission split is 50% project / 20% registration-referral tree / 20% transaction referral or reroute / 10% Merchant Association. Older 50/40/10 references are historical and superseded for current implementation. Only the owner can personally and directly authorize a split change.
- **TAHAWY/SWENETR:** 100,000,000 eligible TAHAWY represents one planned SWENETR unit, not a fiat exchange rate. No buying/selling SWENETR. Ordinary-holder conversion/threshold paths remain gated by the latest owner decision plus legal, accounting, security, FX, reconciliation, and explicit activation gates. The owner's separate exception applies only to the project's own 50% share and does not by itself change any financial calculation or move money.
- **No false completion:** code exists, unit tests pass, local Worker/D1 integration passes, CI passes, and production acceptance are different statuses. Cite exact commit and observed check. Never infer the reason for a failed CI run without logs.

## 3. Ordered implementation queue

### P0 — Re-establish one reliable source of truth and protect the foundation
1. Reconcile contradictory or stale governance instructions and decision records, including the README-versus-Master-Plan readiness mismatch. The current root `AGENTS.md` describes a scroll-scrub/Higgsfield website template and gives instructions inconsistent with the SWENETR commerce architecture and package scripts. Treat this as a documented repository-governance conflict; do not silently rewrite or follow it to change product scope. Determine its intended scope before using it as project architecture authority.
2. Keep Master Plan, Execution Register, Error Triage, commission policy, wallet policy, owner-control contract, and test plan consistent. Preserve history; label superseded decisions instead of erasing them.
3. Verify current branch head and status for the exact commit before planning around CI. Diagnose one reproducible failure at a time; do not add unrelated features while a P0 regression is unresolved.
4. Review migration order and dependencies, immutable order/commission snapshots, schema constraints, clean local migration chain, and local-only test isolation. No production migration or data mutation.
5. Harden and prove server-side authentication, owner/tenant authorization, CSRF/origin/session rules, rate limits, direct RPC transport, idempotency, and fail-closed behavior.
6. Complete real local Worker + disposable D1 integration for order creation, final-stock concurrency, cancellation/fulfillment races, commission accrual, rollback, and ledger invariants.

### P1 — Close financial correctness and accounting invariants
1. Prove gross-sale basis, merchant-listed price, integer minor-unit arithmetic, currency precision, 1% total commission, and exact 50/20/20/10 conservation including remainders and large values.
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
