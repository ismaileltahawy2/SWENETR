# SWENETR — Historical Policy Archive Register

> **Current archive-control refresh — 2026-12-04:** This register is historical classification, not a source of current business policy. The controlling current policy is [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](../SWENETR-CANONICAL-POLICY-BASELINE-20261127.md), and the current implementation/acceptance mapping is [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](../SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md). Current source integration review is PR #238 on `integration/issue-202-218-architecture-20261203`; PR #202 and PR #218 remain Draft/open/unmerged source paths preserved as ancestors. Historical snapshots below are evidence only. Do not use this register to authorize new writes, merge paths, D1 application or financial activation.

**Created:** 2026-11-27  
**Purpose:** Prevent superseded policy drafts and dated implementation snapshots from being used as current architecture or new-write authority.

The current policy authority is [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](../SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). The archive preserves provenance, compatibility requirements and the meaning of immutable historical snapshots. It does not authorize new behavior.

## Archive classification

| Document / material | Classification from 2026-11-27 | Permitted use |
|---|---|---|
| `SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md` | Superseded, internally conflicting policy drafts | Provenance only; not a current policy source |
| `COMMISSION-ENTITLEMENT-CORE.md` | Cumulative historical policy record with superseded allocations and wallet drafts | Historical explanation only; new policy comes from canonical baseline |
| `REFERRAL-TREE-WEIGHTING-OWNER-DECISION.md` | Historical weighting decision contains obsolete 4:2:1 rule | Historical snapshot interpretation only; new writes use 1:2:4:8... |
| `P1-REFERRAL-SETTLEMENT-DESIGN.md` | V2/V3 design and implementation history | Replay/compatibility evidence only; V4 is the independent-pool model for new policy |
| `SWENETR-FINANCIAL-FLOW-AND-LEDGER-ARCHITECTURE-20261117.md` | Dated architecture snapshot with stale V2/V3 transfer descriptions | Evidence of implementation history only until reconciled |
| `BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md` | Historical buyer-pays-full-2.50% payer contract | Interpret only historical v4 snapshots; not new-order payer authority |
| `COMMISSION-PAYER-SPLIT-CORRECTION-20261126.md` | Superseded v2 payer design and migration checkpoint | Historical engineering provenance; active payer contract is the 2026-11-27 v3 specification |
| `COMPREHENSIVE-AUDIT-2026-10-18.md`, dated October commission notes, and 1%/50-40-10 records | Historical product/policy snapshots | Project history only; not current commission settings |
| Earlier V2/V3 referral transfer helpers, policy labels and tests | Historical compatibility behavior | Read-only replay for records carrying those exact versions; never select for new allocations |
| Earlier 4:2:1 weighting constants and snapshots | Historical weighting version | Read-only replay for rows carrying that version; never select for new orders |

## Additional historical architecture documents

| Document / material | Classification | Permitted use |
|---|---|---|
| `ARCHITECTURE-INVENTORY-AND-PRIORITY-RESET-20261118.md` | Historical architecture inventory with superseded 20%-total-referral and 4:2:1 conflict gates | Source/architecture chronology only |
| `SWENETR-BOUNDED-CONTEXT-OWNERSHIP-MATRIX-20261117.md` | Dated domain inventory with superseded commission/referral conflict gates | Domain ownership/source map only |
| `SWENETR-CROSS-DOMAIN-INVARIANTS-20261117.md` | Dated invariant register; referral conflict section is historical | Technical invariant inventory only; current policy comes from canonical baseline |
| `SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md` | Dated journey model with older payer/V3 transfer statements | Journey implementation evidence only; new journeys follow canonical policy |
| `AI-AGENT-PLATFORM-ARCHITECTURE-20261115.md` | Dated agent architecture with stale commission/referral summary | Agent authority/security design only; agents consume current policy |
| `CURRENCY-PRECISION-REGISTRY-PLAN.md` | Historical design contains old 1% and unresolved-rate audit notes | Currency-registry technical history only |
| `COMMISSION-ENGINE-UNIFICATION-DESIGN-20261126.md` and `COMMISSION-ENGINE-UNIFICATION-PLAN-20261126.md` | Technical implementation plans subordinate to the canonical policy | Implementation sequencing only; no policy authority |
| `P1-REFERRAL-V3-PERSISTENCE-AND-SETTLEMENT-SCHEMA.md` and `P1-V3-REFERRAL-LEDGER-MIGRATION-INVENTORY.md` | V3 schema/migration history | Historical V3 replay/compatibility only |
| `P1-HORIZONTAL-REFERRAL-CURRENT-INTEGRATION-AUDIT.md` | Dated integration audit | Source gap evidence only |
| `REFERRAL-SETTLEMENT-EVIDENCE-INTEGRITY-GAP-20261118.md` | Dated V2 evidence audit | Evidence/replay history only |
| `TAHAWY-SOURCE-TO-UI-INVENTORY.md` | Dated TAHAWY inventory with V3 settlement references | Source-to-UI history only; current TAHAWY rules are canonical |


## Newly restored archive entries — 2026-12-04

- **PR #202 canonical-policy baseline snapshot:** `SWENETR-CANONICAL-POLICY-BASELINE-20261127-PR202-HISTORICAL.md` — exact PR #202 source-branch policy snapshot; superseded by the current canonical baseline and later owner amendments.
- **PR #202 policy-to-architecture traceability snapshot:** `SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127-PR202-HISTORICAL.md` — historical source/architecture mapping; superseded by the reconciled 2026-12-03 traceability map and Issue #209.
- **Termux Issue #200 integrated acceptance review:** `TERMUX-ISSUE-200-INTEGRATED-ACCEPTANCE-REVIEW-20261127-HISTORICAL.md` — immutable failure evidence for SHA `d2c9534158b256efd161d23aa84d41c05bc02a0c`; not current runner acceptance.

## Required handling

1. Do not delete historical migrations, immutable financial rows, order snapshots, allocation snapshots, evidence, or ledger entries to make the repository appear current.
2. Do not let an archived document, test fixture, enum name or historical source helper authorize new policy behavior.
3. Keep old runtime branches only where required to read/replay exact historical versioned records. Isolate them behind explicit historical policy versions and ensure new writers select the current policy version.
4. New tests must distinguish current V4/new-order behavior from historical V2/V3 replay. A test that asserts a historical rule is not evidence that the rule remains active.
5. When a document is fully superseded, put a visible archive banner at its top and link to the canonical baseline. When it remains useful as an implementation contract, keep the technical details but explicitly subordinate its policy statements to the canonical baseline.
6. Update the Knowledge Base index, architecture priority record, master plan, business model, UI journey references and source policy registry whenever a new owner-approved policy version is adopted.

## Non-goals

This archive register does not rewrite historical orders, change database migration behavior, delete compatibility code, activate pending entitlements, release reserves, collect fees, issue payouts or authorize deployment.

## Physical archive organization — 2026-12-07

The following documents have been moved out of the active `docs/` namespace. Their full text is preserved under `docs/archive/historical/`; former paths remain as short compatibility pointers.

| Historical source | Current classification |
|---|---|
| `SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md` | Superseded policy drafts; canonical baseline only |
| `COMMISSION-ENTITLEMENT-CORE.md` | Legacy cumulative commission policy record |
| `REFERRAL-TREE-WEIGHTING-OWNER-DECISION.md` | Historical weighting rule; no new 4:2:1 allocations |
| `P1-REFERRAL-SETTLEMENT-DESIGN.md` | V2/V3 settlement history; V4 controls new behavior |
| `SWENETR-FINANCIAL-FLOW-AND-LEDGER-ARCHITECTURE-20261117.md` | Dated V2/V3 financial architecture snapshot |
| `BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md` | Historical payer snapshot only |
| `COMMISSION-PAYER-SPLIT-CORRECTION-20261126.md` | Superseded payer implementation checkpoint |
| `ARCHITECTURE-INVENTORY-AND-PRIORITY-RESET-20261118.md`, `ARCHITECTURE-EXECUTION-ORDER.md` | Superseded planning queues |
| `COMPREHENSIVE-AUDIT-2026-10-18.md`, `MARKET-RADAR-2026-11-09.md` | Dated research/readiness snapshots |
| `BRANCH-CI-INTEGRATION-SAFETY-CHECKPOINT-20261121.md`, `CLOUDFLARE-STAGING-BRANCH-STATUS.md` | Historical branch and staging state |
| `PR-83-INTEGRATION-READINESS-AUDIT-20261122.md`, `P0-A-STALE-DRAFT-PR-MIGRATION-INVENTORY-20261122.md` | Historical PR/migration graph snapshots |
| `SWENETR-SEMANTIC-PARITY-REVIEW-15-FILES-20261117.md` | Historical partial parity sample |
| `REFERRAL-END-TO-END-AUDIT-2026-10-27.md`, `REFERRAL-SETTLEMENT-EVIDENCE-INTEGRITY-GAP-20261118.md` | Dated referral audits |
| `BUDGET-SURPLUS-VERIFICATION-REPORT-20261120.md` | Historical verification snapshot |
| `P1-V3-REFERRAL-LEDGER-MIGRATION-INVENTORY.md`, `P1-V3-LIVE-FULFILLMENT-INTEGRATION-AUDIT.md` | V3 compatibility/migration provenance |
| `COMMERCE-SECURITY-TEST-COVERAGE-AUDIT-20261123.md`, `P0-A-TARGET-BRANCH-CI-MIGRATION-COVERAGE-AUDIT.md` | Historical coverage/CI evidence, not current acceptance |
| `P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md`, `P0-A-CLDR-49-PRESENTATION-METADATA-AUDIT.md` | Dated access/metadata audit evidence |
| `DAILY-PROGRESS-REPORT.md` | Cumulative log preserved through 2026-12-06; active path is now a concise status dashboard |

The archive navigation contract is `docs/archive/README.md`. The full archived files are preserved under `docs/archive/historical/`. No migration, test, ledger, immutable financial record, product code or source branch was removed by this document cleanup.


| `REPOSITORY-STATUS.md`, `SAFE-HOSTING-NEXT-STEP.md`, `CLOUDFLARE-ADAPTER-STATUS.md` | Dated repository/hosting/adapter evidence; exact current runtime and binding checks required |
| `COMMISSION-RATE-RETROACTIVE-RESTATEMENT-DESIGN.md` | Explicitly withdrawn contingency; no historical sales/restatement is due or authorized |
