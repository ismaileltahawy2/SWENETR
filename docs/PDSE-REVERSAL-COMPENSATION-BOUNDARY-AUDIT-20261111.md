# PDSE Reversal vs Compensation Boundary Audit — 2026-11-11

## 1. Audit question

Does the current financial stack implement a general, end-to-end order/commission reversal workflow, or does it only prevent unreviewed terminal transitions while supporting a narrower TAHAWY aggregation-choice compensation path?

## 2. Finding

The inspected migration/test evidence supports the second interpretation.

The current controls are intentionally fail-closed:
- Commission reserve reversal is rejected until reviewed reconciliation controls exist; released/reversed reserve states are terminal and financial facts are immutable.
- Commission allocation cancellation/reversal is rejected until reviewed reconciliation controls exist; terminal allocation status cannot be reopened.
- Commission component TAHAWY accruals reject unreviewed reversal and reversed terminal insertion.
- Association, Referral Tree and Transaction Referral reward ledgers reject unreviewed cancelled/reversed transitions and terminal insertion; tested terminal states cannot be reopened.
- Referral reward and settlement facts are append-only; deletion is rejected in favor of compensating entries.

These are meaningful anti-corruption controls, but they do not themselves create the compensating entries, calculate the affected beneficiary set, reverse reserve reclassifications, restore/reclassify surplus, or prove the post-reversal conservation equation.

## 3. Separate TAHAWY aggregation-choice compensation

The existing TAHAWY aggregation book has a narrower compensation mechanism:
- A claim is unique per source and has at most one reversal.
- The reversal must match the original claim's account, route choice, entitlement identity, TAHAWY amount, source amount/currency/precision, FX snapshot/context and policy version.
- A source claimed into the aggregation book is prevented from later moving to a reversed/cancelled terminal state until the exact compensating aggregation-book entry exists.

This mechanism compensates the user's prior aggregation choice. It must not be interpreted as a general order refund, commission allocation reversal, reward entitlement reversal, reserve unwind, or fiat payout workflow. The source audit recorded in `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md` makes this scope distinction explicitly.

## 4. Component-level evidence

| Ledger/source | Existing guard evidence | What is not established |
|---|---|---|
| Commission allocation | Rejects direct terminal insertion and unreviewed cancelled/reversed updates; terminal status immutable | General order refund/reversal orchestrator and allocation-level compensating ledger |
| Commission reserve | Rejects unreviewed reversal/release; terminal status and financial facts immutable | Atomic reserve reversal/reclassification executor and exact residual reconciliation |
| Project/referral/transaction/Association TAHAWY accruals | Reversed insertion/update guarded; immutable terminal status | Complete component-wise compensating destination protocol |
| Association minor-unit rewards | Direct terminal insertion and held-to-terminal transition rejected absent reviewed controls | General compensation writer and exact beneficiary/surplus/residual reversal equation |
| Referral Tree minor-unit rewards | Terminal insertion/update guarded; append-only deletion protection | General compensation writer including ancestry/path-level reversal evidence |
| Transaction Referral minor-unit rewards | Terminal insertion/update guarded; terminal state immutable | General compensation writer including route-role/path reversal evidence |
| Referral reserve settlement | Append-only settlement/reclassification, conservation and SQLite rollback/retry tests | General post-commit reversal workflow and hosted D1 concurrency/lost-ack proof |
| TAHAWY aggregation book | Exact one-time claim-choice reversal matching original claim | Order/commission/refund reversal; live-money settlement or payout |

## 5. Required future reversal identity and equation

Any future general reversal must be a separately approved immutable event linked to the original order, allocation, component, source entitlement, settlement/reclassification, beneficiary, currency provenance tuple and rule version.

For every affected allocation/component and amount domain, the reversal contract must reconcile:

`original destination facts = remaining active destination facts + exact compensating reversal facts`

This equation is not a substitute for the original source-to-destination equation. Both must remain independently reproducible. The implementation must preserve original rows and create linked counter-events; it must never rewrite or delete historical amounts to make current totals balance.

The workflow must also define, before implementation:
- eligible trigger events (refund, return, chargeback, fulfillment dispute, duplicate fulfillment, legal correction);
- requester, reviewer, executor and auditor roles;
- whether the reversal is full or partial and how partial quantities/amounts are allocated;
- how each of the four commission components and any existing beneficiary/surplus/held residual are affected;
- how already-claimed TAHAWY, pending claims, aggregation-choice reversals and any future live-currency payouts interact;
- beneficiary notification, negative balances/offset policy, unavailable beneficiaries and recovery priority;
- idempotency, concurrency, lost acknowledgement, retry and audit semantics;
- first-primary transactional readback and exact post-event conservation.

No such policy or recipient liability is inferred by this audit.

## 6. Minimum acceptance tests before implementation

1. Unreviewed reversal remains rejected for each source and destination family.
2. Approved full reversal creates exactly one linked compensating event per affected destination.
3. Partial reversal conserves exact minor units and TAHAWY decimal strings without rounding drift.
4. Duplicate/replayed requests cannot duplicate compensation.
5. Concurrent same-key and different-key requests cannot over-reverse.
6. Commit-then-lost-ack recovery returns the original verified outcome.
7. Missing, duplicate, mismatched allocation/component/beneficiary/source/release identity fails closed.
8. Already claimed TAHAWY is reconciled against the exact aggregation-book claim/reversal identity without treating it as cash payout.
9. Reserve, rewards, surplus and held residuals reconcile both before and after compensation.
10. Historical source and destination rows remain immutable.
11. Failure at each batch stage leaves no partial compensating event or financial mutation.
12. Hosted D1 concurrency and first-primary session tests supplement, not get replaced by, SQLite adapter tests.

## 7. Disposition

- Current status: reversal is deliberately blocked at the general commission/order level; TAHAWY aggregation-choice reversal exists as a separate, narrower workflow.
- Implementation: not authorized by this audit. Do not add migrations, endpoints, writer logic, new terminal transitions or payout behavior.
- Owner decisions: required to define general reversal triggers, component treatment, beneficiary recovery and partial reversal semantics.
- Sequencing: close P0-A provenance and allocation-scoped reconciliation identity first; then approve the reversal policy; then design a dedicated compensating writer and tests. Preserve the current fail-closed guards until the replacement controls are reviewed and proven.

## 8. Evidence boundary

Static source, migration, test and existing design-document inspection on base branch `feat/partial-reversal-on-referral-settlement-stack-20261104`. The inspected test file includes explicit assertions for commission allocation/reserve guards, Association reward terminal guards, Transaction Referral terminal immutability, TAHAWY component accrual reversal guards, Referral Tree terminal guards and append-only reward behavior. Existing referral-settlement tests establish SQLite transaction rollback/retry for the bounded settlement fixture only.

No tests were executed in this audit. No runtime code, migration, schema, test, financial row, reserve, entitlement, claim, payout, UI, merge or deployment was changed.
