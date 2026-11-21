# SWENETR — Architecture Decision Index

**Document ID:** SWN-GOV-ADR-001  
**Version:** 0.1.0  
**Date:** 2026-11-21  
**Status:** Consolidated decision register for owner review; it does not create or supersede owner decisions  
**Current documentation branch:** `docs/execution-control-index-20261120` (PR #77)  
**Authorities:** `ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` governs intake/order; `SWENETR-MASTER-PLAN.md` preserves cumulative vision and dated owner decisions; `EXECUTION-REGISTER.md` records evidence.

## 1. Decision-status rules

- **OWNER-APPROVED:** an explicit owner decision is recorded in the Master Plan or a dated owner-decision packet. Implementation may still be separately gated.
- **DESIGNED — OWNER REVIEW REQUIRED:** architecture is documented but not frozen as an implementation contract.
- **PROPOSED:** a candidate direction; not approved by inclusion in a design document.
- **SUPERSEDED:** retained for history but must not guide current implementation.
- **BLOCKED / NOT AUTHORIZED:** implementation or activation depends on missing evidence, legal/technical gates or separate explicit authorization.
- **SOURCE-CONFIRMED:** code/schema is present; this is not a policy approval or runtime acceptance status.

No entry in this index silently changes a percentage, eligibility rule, ledger, role, migration, or release permission. A future owner decision must be recorded with its date, exact scope, affected artifacts and supersession link.

## 2. Current owner-approved decisions

| ID | Decision | Current status | Authoritative record / implementation boundary |
|---|---|---|---|
| ADR-001 | Official project founding milestone is **2026-10-01 — «ولادة الفكرة واختيار الاسم»**. 17 October is not the founding date. | OWNER-APPROVED / HISTORICAL ANCHOR | `SWENETR-MASTER-PLAN.md`; preserve the milestone in all brand/history artifacts. |
| ADR-002 | Current commission is **2.5% of gross sale value**, allocated 50% project / 20% registration-referral tree / 20% transaction referral or reroute / 10% Association. | OWNER-APPROVED; financial execution separately gated | Master Plan and financial source-of-truth architecture. Older 1% and 50/40/10 material is SUPERSEDED for current calculations; preserve only as history. |
| ADR-003 | Retroactive 2.5% policy does not authorize rewriting historical financial rows. Any accepted adjustment must be a separate linked, append-only correction with its own approval and reconciliation. | OWNER-APPROVED POLICY; correction execution NOT AUTHORIZED | Master Plan financial policy and financial reversal/compensation trace. Historical population scan and approval packet remain prerequisites. |
| ADR-004 | Financial source families remain separate: commission, registration referral, transaction referral, Association, TAHAWY aggregation, Budget Surplus, ordinary live-currency wallet and reporting FX. | OWNER-APPROVED | Financial source-of-truth/ledger architecture and Master Plan. No balance pooling or implied settlement across books. |
| ADR-005 | TAHAWY is not live currency. The planning denomination is 100,000,000 TAHAWY per planned SWENETR unit; it does not imply fiat value or an exchange rate. | OWNER-APPROVED DENOMINATION; issuance/settlement BLOCKED | Master Plan TAHAWY decisions. Keep the aggregation book separate from Budget Surplus and ordinary wallets. |
| ADR-006 | Buying/selling SWENETR is prohibited. Issuance/mining and real-money settlement remain disabled until legal, accounting/tax, security, authorization, atomic-ledger, reversal/reconciliation and explicit owner-approval gates pass. | OWNER-APPROVED RESTRICTION; future threshold route CONDITIONAL / NOT ENABLED | Master Plan TAHAWY threshold and prohibited-market decisions. No payout, redemption or market-value promise. |
| ADR-007 | No public deployment, publication or public URL exposure before build, design, security and acceptance gates and the owner's explicit release command. | OWNER-APPROVED RELEASE GUARD | Master Plan current release gate and README. Historical deployment wording is not current acceptance. |
| ADR-008 | Prefer free/local tools and zero-cost operation until a paid dependency is unavoidable and separately accepted. | OWNER-APPROVED BUDGET CONSTRAINT | Master Plan budget and publishing constraints. |
| ADR-009 | Vertical registration-referral pool is split equally across distinct verified source/referring merchants in the transaction route first; each share is then distributed only within that merchant's own verified registration ancestry using root-to-leaf weights 1:2:4:8…. The vertical cohort is independent of the horizontal three-entitlement cap; terminal executor is excluded unless it sourced an earlier hop; without a stockout route the fulfilled seller is the sole vertical subject; shares without active ancestry and indivisible remainders go to referral Budget Surplus. | OWNER-APPROVED 2026-11-21; planner/writer implementation source-confirmed; exact-head CircleCI verified on implementation checkpoint | `SWENETR-MASTER-PLAN.md`, `REFERRAL-RESERVE-SETTLEMENT-WRITER-VERTICAL-REVIEW-20261118.md`, PR #77. No customer referral beneficiaries; no payout/settlement authorization. |

## 3. Architecture baselines requiring owner review before contract freeze

| ID | Baseline | Status | Required owner review / boundary |
|---|---|---|---|
| BASE-001 | SWENETR is one connected commerce network, not disconnected storefront, POS, dropshipping, referral and supplier products. | DESIGNED — OWNER REVIEW REQUIRED | `SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md` §1–2. |
| BASE-002 | Initial technical shape is a modular monolith; do not introduce microservices or paid infrastructure without a concrete need. | DESIGNED — OWNER REVIEW REQUIRED | Core baseline and architecture governance. |
| BASE-003 | One authoritative owner per business fact; other contexts consume contracts/events/read models rather than silently writing another context's tables. | DESIGNED — OWNER REVIEW REQUIRED | Core baseline. Must be reconciled with actual SQL writer/trigger inventory. |
| BASE-004 | The order is the transaction anchor; commercial and fulfillment evidence is immutable; route history is append-only; one active execution route exists per order. | DESIGNED — OWNER REVIEW REQUIRED | Core baseline and CORE-012/013 source maps. Current order/route lifecycle is only partial relative to the target. |
| BASE-005 | Product identity, merchant offer/listing terms and inventory quantity are distinct facts even where the current schema co-locates them. | DESIGNED — OWNER REVIEW REQUIRED | Core baseline; CORE-012/013. No schema extraction until all writers, readers, triggers and restock epochs are mapped. |
| BASE-006 | AI proposes and coordinates within policy; no independent money movement, legal-right changes, entitlement creation or external publication. | OWNER-DIRECTED SAFETY BASELINE; execution remains NOT AUTHORIZED | Master Plan, AI governance artifacts and execution-control index. Existing service-principal/delegation tables are not a dispatcher. |

## 4. Open owner decisions — do not infer or implement

| ID | Open question | Current safe boundary | Required decision point |
|---|---|---|---|
| OPEN-001 | Is a merchant workspace initially personal, or must it always belong to a verified business entity? | Existing account role is not a business-membership model. Do not add membership schema or role expansion. | Before identity/membership contract freeze. |
| OPEN-002 | Can one order contain multiple products or sellers? | Conservative current design remains one seller and one active route per order until approved. | Before order aggregate and checkout contract freeze. |
| OPEN-003 | Are Route and Fulfillment separate aggregates or one aggregate with immutable attempts? | Preserve existing atomic route/order evidence; do not extract or split writes. | Before route lifecycle refactor. |
| OPEN-004 | What is the supplier operating model: supply offer to merchant, assigned fulfillment partner, or direct seller? | Supplier account/landing is not supplier commercial capability. No supplier write API expansion. | Before supplier domain implementation. |
| OPEN-005 | Are staff/membership roles fixed roles or scoped permission bundles, and how do active workspace, location, expiry and revocation interact? | Existing coarse role/session checks remain; no universal evaluator or staff grants are implied. | Before authorization contract/schema freeze. |
| OPEN-006 | What retention, deletion and anonymization periods apply to identity, customer, order, financial and audit evidence? | Preserve current immutable evidence and legal holds; do not invent retention periods. | Before privacy/retention implementation and release. |
| OPEN-007 | What is the legal and operational policy for revocation after an external action has already been claimed or initiated? | No dispatcher or external side effect is enabled; active-grant read view is not an execution lock. | Before any dispatcher/lease/execute mode design is approved. |

## 5. Superseded decisions and historical references

| Historical item | Status | Current replacement / handling |
|---|---|---|
| 1% gross commission | SUPERSEDED | 2.5% gross sale value; preserve old calculations and approvals as historical evidence only. |
| 50/40/10 commission split | SUPERSEDED | 50/20/20/10 split. |
| Earlier wording that placed TAHAWY aggregation original-currency amounts inside Budget Surplus | SUPERSEDED | Dedicated TAHAWY aggregation financial book, separate from Budget Surplus. |
| Earlier concepts allowing buying/selling SWENETR | SUPERSEDED / PROHIBITED | No SWENETR buying or selling; conditional future threshold wallet route remains gated and disabled. |
| 17 October as project foundation date | INCORRECT AS FOUNDING MILESTONE | Preserve 1 October 2026 as the official founding milestone; 17 October remains a later commerce-ecosystem direction record. |

## 6. Implementation and evidence gates

1. This index does not freeze BASE-001 through BASE-006. Owner review is required before those contracts become implementation authority.
2. Phase A/B remains the active queue: reconcile document pointers and aggregate ownership, then identity/authorization and commerce authority. The G-01–G-11 evidence map is `SWENETR-CORE-GAP-TO-EVIDENCE-MATRIX-20261121.md`.
3. The current server-function source contains 48 exported `createServerFn` declarations on blob `ffe42ff3c5a36f2854548d0ae73f2cbb47f19e70`; this includes the owner-admin reviewer authorization roster and bounded duplicate-case history read models. The 47-, 46- and historical 38-export maps are dated snapshots. This count is not route reachability or complete writer coverage.
4. Tests, exact-SHA CI, local Worker/D1 acceptance, hosted D1 evidence and production acceptance are distinct. Record each separately.
5. No schema, runtime, financial writer, role model, UI journey, AI dispatch, deployment or public release is authorized by this index.

## 7. Current source pointers

- Full product vision and dated owner decisions: `SWENETR-MASTER-PLAN.md`.
- Change intake and dependency order: `ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md`.
- Core system baseline: `SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md`.
- Current source/evidence gaps: `SWENETR-CORE-GAP-TO-EVIDENCE-MATRIX-20261121.md`.
- Current branch/PR/CI and implementation evidence: `SWENETR-EXECUTION-CONTROL-INDEX-20261120.md`.
- Cumulative implementation ledger: `EXECUTION-REGISTER.md`.
- Defect history: `ERROR-TRIAGE.md`.

