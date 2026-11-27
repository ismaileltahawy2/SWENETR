# SWENETR — Historical Policy Archive Register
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

## Required handling

1. Do not delete historical migrations, immutable financial rows, order snapshots, allocation snapshots, evidence, or ledger entries to make the repository appear current.
2. Do not let an archived document, test fixture, enum name or historical source helper authorize new policy behavior.
3. Keep old runtime branches only where required to read/replay exact historical versioned records. Isolate them behind explicit historical policy versions and ensure new writers select the current policy version.
4. New tests must distinguish current V4/new-order behavior from historical V2/V3 replay. A test that asserts a historical rule is not evidence that the rule remains active.
5. When a document is fully superseded, put a visible archive banner at its top and link to the canonical baseline. When it remains useful as an implementation contract, keep the technical details but explicitly subordinate its policy statements to the canonical baseline.
6. Update the Knowledge Base index, architecture priority record, master plan, business model, UI journey references and source policy registry whenever a new owner-approved policy version is adopted.

## Non-goals

This archive register does not rewrite historical orders, change database migration behavior, delete compatibility code, activate pending entitlements, release reserves, collect fees, issue payouts or authorize deployment.
