# PDSE Allocation Reconciliation Acceptance Crosswalk — 2026-11-11

## Purpose and evidence boundary

Translate `PDSE-ALLOCATION-SCOPED-FINANCIAL-RECONCILIATION-CONTRACT-20261111.md` into a source-evidence crosswalk. This is static documentation only; it does not authorize or implement a schema, writer, API, migration, UI, payout, reserve release, policy change or historical backfill.

Financial source baseline used by the referenced audits: `feat/partial-reversal-on-referral-settlement-stack-20261104` at `ecf899708af53f78ceb8d01b1d982aa6977102fe`, unless an individual audit states otherwise. Documentation branch: `docs/parallel-development-engine-20261110`, PR #74 Draft. These are separate branches; documentation evidence is not a financial-code change.

## Contract-to-evidence matrix

| Obligation | Evidence found | Acceptance state |
|---|---|---|
| Immutable allocation/component identity | Allocation snapshot and four component-accrual rows exist in inspected fulfillment path | Source identity exists; full descendant provenance is not proven |
| Exact minor-unit arithmetic | Referral settlement exact row-set readback and minor-unit conservation | Partial; limited to writer-owned referral destinations |
| Exact TAHAWY arithmetic | Four source accruals; Tree planner; Association award/surplus path | Not end-to-end reconciled |
| Mutually exclusive destinations | Referral minor-unit reserve/reward/surplus exact readback | Partial; does not prove four-component TAHAWY disposition |
| Explicit held residual | Held source/reward states exist | No universal residual identity; avoid double-counting source and hold |
| Complete destination scan | Referral writer scans full allocation/settlement row sets | Writer-specific; owner ledgers remain capped samples |
| Currency provenance | Product/order snapshots exist; P0-A audits identify missing immutable currency-release lineage in descendants | Open P0-A gate |
| Idempotency/lost acknowledgement | Allocation-scoped deterministic settlement identity and exact recovery readback | Partial; populated beneficiary/path/role fault fixture and hosted D1 remain open |
| First-primary session | Referral settlement and fulfillment handlers use first-primary session in inspected trace | Bounded; owner control-plane operations still lack same-session proof |
| Reversal/compensation | Terminal guards block unreviewed reversal; aggregation-choice reversal is narrower | General order/commission compensation writer absent by design |
| Owner read-model completeness | Budget Surplus owner page exposes bounded recent rows and aggregates | Not an exhaustive ledger export |
| UI aggregation/formatting | Existing audits find fixed `/100`, two-digit formatting and scalar aggregation gaps | Blocked until P0-A and API/read-model contracts freeze |

## Component disposition

- **Project:** immutable source accrual exists; no verified project-share TAHAWY destination/disposition writer was identified. Keep source evidence held; do not invent a project account or payout.
- **Referral Tree:** minor-unit writer/readback exists. Its fixed insert/readback projections omit `amount_tahawy`; the pure planner is not a persisted TAHAWY writer. Minor-unit success is not TAHAWY settlement.
- **Transaction Referral:** minor-unit A/B source-merchant rewards and route-role evidence exist; terminal receiver C is evidence-only. No TAHAWY beneficiary cohort/destination or claim route is established.
- **Association:** minor-unit conservation is guarded. TAHAWY award/surplus rows exist, but fulfillment, recovery and replay predicates do not prove allocation-scoped equality across awards, surplus and explicit held residual.
- **Agency/future systems:** no fifth active component is evidenced. Excluded unless separately approved.

## Acceptance oracle

For each allocation, component, amount domain and complete provenance/rule identity, a future reconciler must return exactly one state: `reconciled`, `unresolved`, `mismatch`, or `unverifiable`. Only `reconciled` is positive financial proof. The other states fail closed and cannot authorize claim, release, payout, conversion or a green owner-facing accounting total.

The result must expose exact source/destination amounts, complete row counts and pagination metadata, provenance tuple, rule version, snapshot timestamp, reconciliation version and stable reason codes. A display sample must never feed the accounting equation.

## Sequenced closure

1. Close P0-A currency-definition release/provenance and legacy-unknown semantics.
2. Approve canonical source/destination/residual identity and amount representations.
3. Obtain owner decisions for Project and Transaction Referral TAHAWY disposition.
4. Separately approve and implement Tree TAHAWY persistence and Association exact readback.
5. Add populated Worker/local-D1 lost-ack evidence; hosted D1 remains a separate gate.
6. Close owner control-plane same-session and exactly-one-row conditional-update proof.
7. Build complete cursor/snapshot read models after source-family equations pass.
8. Freeze API/shared UI contracts, then implement formatting and aggregation.
9. Design general compensation only after separate owner policy approval; retain fail-closed terminal guards until then.

## Retroactive 2.5% rate-change extension

The specialized design contract `docs/PDSE-RETROACTIVE-250BP-COMMISSION-ADJUSTMENT-CONTRACT-20261111.md` applies the existing allocation/component reconciliation proof model to the historical rate change. It is read-only design only. The target 250-basis-point calculation is distinct from a collectible/payable amount; historical buyer liability, funding, eligibility and any future append-only adjustment require separate evidence and owner decisions. The existing source-family reversal gates remain in force.

## Non-claims

No component is declared fully reconciled. No TAHAWY entitlement, claimability, conversion or payout is inferred. No agency component or general refund/reversal behavior is introduced. No historical currency provenance is fabricated. No local Bun suite, exact-head CircleCI result, hosted D1 behavior or production readiness is claimed. No runtime source, test, schema, migration, financial row, reserve, reward, ledger, policy, UI, merge or deployment changed.

## Sources

`PDSE-ALLOCATION-SCOPED-FINANCIAL-RECONCILIATION-CONTRACT-20261111.md`; `PDSE-FINANCIAL-LINEAGE-MATRIX-20261110.md`; `PDSE-P0A-IMPLEMENTATION-READINESS-20261110.md`; `PDSE-P0A-READ-MODEL-UI-ACCEPTANCE-MATRIX-20261110.md`; `PDSE-P0A-TEST-COVERAGE-AUDIT-20261110.md`; `PDSE-REFERRAL-SETTLEMENT-EXACT-READBACK-IDENTITY-AUDIT-20261111.md`; `PDSE-REFERRAL-SETTLEMENT-LOST-ACK-RECOVERY-AUDIT-20261111.md`; `PDSE-REVERSAL-COMPENSATION-BOUNDARY-AUDIT-20261111.md`.

Claims remain bounded by the exact branch/commit stated in each source audit; this document does not upgrade static evidence into hosted-runtime or production proof.