> **Superseding owner clarification (2026-11-21):** No sales or completed transactions have occurred. The approved 2.5% rate is to apply prospectively from SWENETR public launch, beginning with the first transaction. There is no historical 1% customer/project difference to calculate, collect, fund, adjust, or post. This document's historical-transaction population scan, payer/funding decision, and retroactive adjustment workflow are not an active implementation requirement. Do not implement or execute them unless the owner later explicitly changes this decision.

**Status:** SUPERSEDED for live business application; retained as historical design research only.

# PDSE Retroactive 2.5% Commission Adjustment Contract — 2026-11-11

## 1. Status and authority

**Status:** design proposal; static documentation only.  
**Policy source:** current owner-approved `docs/commerce/universal-pricing-multi-currency-policy.md`.  
**Financial controls:** `docs/PDSE-ALLOCATION-SCOPED-FINANCIAL-RECONCILIATION-CONTRACT-20261111.md`, `docs/OWNER-APPROVED-REVERSAL-AUTHORIZATION-POLICY.md`, and `docs/PDSE-REVERSAL-COMPENSATION-BOUNDARY-AUDIT-20261111.md`.

This contract translates the owner's retroactive 2.5% rate decision into a safe, testable read-only reconciliation design. It is not a production schema, migration, writer, API, accounting instruction, debit/credit authorization, payout instruction, buyer receivable, or release approval. All write/execution flags remain false. Existing terminal-state and immutable-fact guards remain unchanged.

## 2. Policy target and non-assumptions

The target commission rate is **250 basis points of the immutable gross eligible sale basis**, not profit. The target allocation split is:

| Target component | Share of target commission | Effective gross-sale share |
|---|---:|---:|
| Project | 50% | 1.25% |
| Vertical merchant referral tree | 20% | 0.50% |
| Horizontal merchant transaction referral | 20% | 0.50% |
| Association | 10% | 0.25% |

The historical 1% / 50-40-10 allocation is evidence of what was originally calculated and recorded; it is not the target policy. A historical 1% row must not be overwritten or relabeled as a 2.5% row.

For a historical order, the target amount is calculated from its original immutable commission basis and original transaction currency context. The proposed difference is computed against the exact historical amount already recognized, not against a reconstructed display amount.

The phrase “retroactive” establishes that prior eligible transactions are in scope. It does **not** authorize:
- charging a buyer after the original checkout or creating a buyer receivable;
- debiting a merchant, referrer, Association participant, wallet or reserve;
- clawing back previously paid or settled funds;
- treating an unpaid or uncollected commission as cash received;
- assigning an unverified beneficiary or missing route to SWENETR as if no claimant existed;
- changing an old order, allocation, reserve, reward, payout, or ledger row.

No historical effective-date cutoff is invented here. The exact historical population and any exclusions must be derived from source evidence and the owner's existing retroactive instruction; ambiguous dates or missing evidence remain unresolved.

## 3. Reconciliation unit and immutable evidence

The unit of evaluation is one historical order/allocation pair, then each of the four target commission components. The reconciliation identity must include at minimum:

- order ID and immutable source event;
- allocation ID and allocation status;
- original gross basis in canonical minor units;
- original transaction currency, source minor digits and currency-definition release ID, or an explicit legacy-unverified marker;
- original commission amount, original rate basis/version and split-rule version;
- target rate/version and target split-rule version;
- original order/fulfillment timestamp and source evidence;
- all existing allocation component accruals, reserves, beneficiary rewards, surplus entries, settlement/reclassification entries, reversals and compensations;
- complete destination row identity, beneficiary/role/path evidence and row status;
- refund, return, dispute, cancellation, reversal and payout state.

A matching order ID, currency code or amount alone is insufficient. Missing historical source precision/release provenance must produce `unverifiable`; current `Intl` metadata, present-day currency registry defaults, or a guessed two-digit exponent must not be used to reconstruct historical precision.

The reconciliation must reuse the allocation-scoped source/destination/residual identity and equations in the shared financial reconciliation contract. It must not introduce a second accounting truth or a new destination category.

## 4. Calculation model

### 4.1 Target commission total

For each eligible historical allocation:

`target_commission_minor = round_half_up(original_gross_basis_minor × 250 / 10,000)`

The arithmetic must use the established exact integer/BigInt implementation and the approved source amount scale. It must not use floating point, SQLite REAL, or unsafe JavaScript numbers.

The proposed total difference is:

`target_commission_minor − historically_recognized_commission_minor`

The historical recognized amount is read from complete immutable source allocation/component evidence. It is not inferred from the nominal 100-basis-point rate where stored amounts or rounding differ.

### 4.2 Target component amounts

The target commission is split using the versioned 50/20/20/10 largest-remainder rule, preserving exact sum to the target total. Component target values are calculated independently for Project, Vertical Referral, Horizontal Transaction Referral and Association.

The historical allocation may contain a legacy combined referral component rather than independently attributable vertical and horizontal components. The reconciler must not divide that old combined amount 50/50, infer route participants, or rewrite old referral rows. It must compare the target component requirements with verified historical destination evidence and return unresolved where a target path/beneficiary cannot be proven.

### 4.3 Rounding and residuals

The target total is rounded once under the existing approved commission rule; the component split then uses the established deterministic largest-remainder allocation. A per-component delta must reconcile exactly to the difference between target and historically recognized amounts under the approved identity. No independent rounding of each component may create or erase a minor unit.

Fractional or indivisible remainder, no-beneficiary, no-route, zero-floor, missing-path and eligibility-race cases must follow the existing source/component policy and reconciliation contract. A missing evidence case is not equivalent to a verified no-claimant case. Verified no-claimant disposition may route to SWENETR only where the approved policy expressly says so; unverifiable cases remain unresolved/held.

## 5. Eligibility and population classification

Every candidate historical allocation is classified independently. At minimum:

- `eligible_for_read_only_reconciliation`: complete immutable source and destination evidence exists and transaction status can be evaluated;
- `excluded_by_policy`: a documented policy exclusion applies, with a stable reason code;
- `unresolved`: a material source, beneficiary, route, status or destination fact is missing or ambiguous;
- `unverifiable`: historical currency precision/release or amount provenance cannot be authenticated;
- `mismatch`: complete evidence exists but target/source/destination conservation fails.

The population scan must include all historical 100-basis-point allocations, not a newest-N sample. It must distinguish fulfilled/settled, fulfilled/unsettled, reserved/held, cancelled, reversed, refunded, returned, disputed, partially refunded and unpaid/uncollected cases. A status label alone is not enough; the underlying source and destination facts must be inspected.

An order that was never fulfilled and has no commission allocation is not silently turned into a commission accrual by this contract. A fulfilled transaction whose commission was calculated but not collected is not represented as cash received. A cancelled/refunded/disputed transaction requires the corresponding source-family policy and evidence before any target delta can be considered.

## 6. Buyer-payer boundary — unresolved funding decision

The current commercial policy says the buyer bears SWENETR commission as a separately disclosed fee. The current storefront flow is explicitly unpaid and does not collect this fee. The retroactive rate change therefore cannot be implemented by assuming that the historical buyer was charged or can now be charged.

Before any financial adjustment, the owner must explicitly decide the funding and liability treatment for each historical status cohort, including:
- whether the retroactive difference is only a platform policy restatement or a collectible amount;
- if collectible, who is legally and contractually liable for the historical difference and what consent/disclosure/payment basis exists;
- whether the project absorbs an uncollected historical delta, and from which authorized non-customer funding source;
- whether historical transactions without buyer-fee collection are excluded from collection but remain included in policy analytics;
- treatment of completed, refunded, disputed, cancelled and unpaid orders.

Until that decision is versioned, no buyer, merchant, referrer, Association participant, project account, wallet or reserve may be debited or credited because of this reconciliation. Do not create a receivable or payable merely to force the target total to balance.

## 7. Read-only reconciliation output

The first deliverable is a read-only report. It must contain:

- run ID, policy/rule versions, source snapshot timestamp and completeness proof;
- full population counts by classification and transaction status;
- per-order original gross basis, original rate/split, historical commission recognized, target commission, proposed total difference and reason codes;
- per-component historical source amount, complete verified destination amount, target amount, proposed difference and disposition status;
- beneficiary/path evidence references without exposing unnecessary personal data;
- original currency provenance tuple and explicit legacy-unknown marker;
- counts and exact identifiers for missing, duplicate, mismatched or unverified rows;
- totals grouped strictly by currency, precision/release tuple and amount domain;
- deterministic pagination/cursor evidence proving the scan is complete;
- a reproducible policy and calculation version.

A summary may not be green if any included order is unresolved, mismatched, unverifiable, incompletely paginated or based on a capped display sample. Report separate reconciled and unresolved totals; never net them together.

The report must state **proposed difference, not payable amount**. It must not call an amount a receivable, liability, collectible balance, surplus, or beneficiary entitlement unless a separate approved policy and persisted evidence establish that classification.

## 8. Eventual adjustment design boundary

Only after the read-only report is reviewed and the funding/liability decision is explicitly approved may a source-specific append-only adjustment design be considered.

Any future adjustment must:
1. Link to one exact original order/allocation and affected component; never mutate the original facts.
2. Carry original and target policy/rule versions, source amount/currency provenance, exact delta, reason, evidence, approval, requester, executor, independent auditor, timestamps and stable idempotency key.
3. Be created only from server-resolved authoritative source facts; client input cannot select amount, source, beneficiary, actor, status or destination.
4. Use the owner-approved request/approval/execution/audit role separation. The same principal cannot perform incompatible duties for one adjustment.
5. Enforce append-only and direct-SQL protections in the database, not only in the API.
6. Reconcile each component and amount domain against the shared allocation-scoped conservation equation before and after the adjustment.
7. Preserve separate cash and TAHAWY amount domains. Do not imply that a cash delta creates TAHAWY or vice versa.
8. Use deterministic idempotency and exact commit-then-lost-ack readback; conflicting payload replay fails.
9. Use first-primary transactional consistency where required, exact conditional updates and complete destination scans.
10. Keep refunds, clawbacks, reserve releases, payouts and live-money movement behind their own independently approved source-family gates.

The existing general reversal/compensation policy and source-family readiness gates remain authoritative. This contract does not make any currently blocked source family reversible and does not weaken terminal-state guards.

## 9. Acceptance tests for a future read-only reconciler

- Historical 100-basis-point rows are discovered across the complete dataset; no newest-N truncation.
- Exact original gross basis and currency provenance are used; missing release/digits return `unverifiable`.
- Target 250-basis-point total matches the established exact rounding rule at zero, one-minor-unit, tie, large integer and safe-integer-boundary cases.
- 50/20/20/10 target components sum exactly to target commission for every rounding remainder pattern.
- Historical 50/40/10 snapshots remain unchanged and are represented as historical evidence.
- Combined legacy referral component is never silently split into vertical/horizontal beneficiaries.
- Missing route evidence differs from verified no-claimant; the former is unresolved, the latter follows the explicitly approved disposition.
- Duplicate, missing, wrong-order, wrong-allocation, wrong-component, wrong-beneficiary and wrong-currency-release destination rows fail closed.
- Settled, held, cancelled, reversed, refunded, partially refunded, disputed and unpaid cases receive distinct deterministic classifications.
- Historical commission not collected is never represented as cash received or as an automatically collectible buyer receivable.
- More than 500 allocations and more than 20 audit events are completely scanned with stable cursor evidence.
- Currency and TAHAWY domains never aggregate together; mixed currency/release groups remain separate.
- One-unit-under/over, missing destination, duplicated destination and component-level mismatch all fail closed.
- Repeated read-only runs over the same immutable snapshot produce identical calculations and reason codes.

## 10. Stop conditions and release gates

Stop and return unresolved if any of the following occurs:
- missing or mutable source gross basis;
- missing/ambiguous currency precision or release provenance;
- legacy referral amount cannot be attributed to verified target paths;
- incomplete destination pagination or inconsistent snapshot;
- unknown refund/chargeback/settlement status;
- beneficiary eligibility or route evidence cannot be proven;
- component conservation does not hold;
- historical buyer-fee collection or liability is assumed rather than evidenced;
- funding, payer or effective-scope decision is not versioned and approved.

Sequence:
1. Freeze this read-only contract against the existing allocation-scoped reconciliation and reversal authorization contracts.
2. Inventory the exact historical 100-basis-point population and source evidence; no writes.
3. Produce a read-only prototype/report and tests only after the source query contract is reviewed.
4. Review every unresolved cohort and the funding/liability decision with the owner.
5. Only then design source-specific append-only adjustment persistence and tests.
6. Keep all financial writes, collection, clawback, payout, reserve release, deployment and production activation disabled until their separate approvals and CI gates pass.

## 11. Explicit non-claims

This document does not state that historical 2.5% has been recalculated, that any historical delta is owed or collectible, that buyers were charged, that a beneficiary is entitled to additional funds, that the platform has received additional commission, or that any balance has changed. It does not implement a read-only reconciler or run database queries/tests. No production code, schema, migration, ledger, order, reserve, reward, policy state, UI, merge or deployment is changed by this design.


## 2026-11-11 read-only population query design

The next safe artifact is now documented in `docs/PDSE-RETROACTIVE-250BP-READ-ONLY-POPULATION-QUERY-DESIGN-20261111.md`.

That design specifies an allocation-to-order keyset scan, separate source/destination evidence reads, per-row classification, raw minor-unit diagnostics, unknown currency-release handling, snapshot/pagination completeness, and read-only acceptance tests. It remains documentation only: no historical database scan was executed, no production query was connected, and no historical target delta was calculated or posted.

The query design deliberately includes any non-current rate basis, rate version, or split version. It preserves historical allocation facts and does not infer a split of the old combined referral amount into vertical/horizontal beneficiaries. The payer/funding decision and P0-A currency release provenance remain open gates.
