> **Authority and status correction — 2026-12-03:** This document is subordinate to [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) and [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md). Implementation design subordinate to current policy; not independent policy authority. Any older 1% rate, buyer-pays-full rule, integer-minor 13/12 payer rule, 4:2:1 weighting, cross-mechanism transfer, old destination semantics, NULL-only gate wording, or stale CI/branch status is historical evidence only and must not govern current writes. Current source integration is PR #218; source presence and hosted CI do not prove hosted D1, Termux, production, settlement or payout acceptance. No financial activation or deployment is authorized.

> **Current owner amendment — 2026-11-28:** The canonical engine uses the default-closed commission gate. OFF permits ordinary order creation/acceptance with immutable commercial/currency snapshots only and blocks fulfillment. After ON, the same accepted order is activated in place from its stored gross, quantity, currency precision and currency-definition version; the activation attaches complete v5 shared-payer and exact TAHAWY snapshots, preserves the order ID/idempotency key and all commercial fields, and appends an audit event. No replacement order is created. Full and partial cancellation remain available while OFF; partial adjustments are append-only with zero commission deltas and are reconciled against the activated snapshot for the remaining quantity without rewriting the adjustments. Opening the gate does not authorize collection, settlement, payout, vault promotion, deployment, or public release. Controlling contract: [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md).

> **Owner-confirmed financial and referral policy — 2026-11-28:** The ordinary-sale commission is 2.50% of the merchant-approved gross sale basis. The buyer bears 1.25% and the seller bears 1.25%. Exact rate responsibility is recorded in TAHAWY precision (100,000,000 TAHAWY per currency minor unit; each side is gross minor units × 1,250,000 TAHAWY). The exact TAHAWY payer snapshot is authoritative: each side receives gross minor units × 1,250,000 TAHAWY and total commission is gross minor units × 2,500,000 TAHAWY. Existing whole-minor payer/payable/net columns are compatibility projections required by the current schema and historical validation; they do not replace exact payer liabilities or serve as new entitlement inputs. When the exact TAHAWY snapshot is present, the order response suppresses those whole-minor payer fields and returns exact TAHAWY payables/net; the customer-order read model derives the same values from the immutable snapshot. Historical v4 buyer-pays-full-2.50% snapshots remain immutable and validate under their historical rule. Destination allocation is separate from payer responsibility: 50% project, 10% Association, 20% vertical registration referrals, and 20% horizontal merchant-only transaction referrals. The vertical and horizontal pools are independent; neither transfers to the other. Vertical registration referrals are available to both merchant and customer principals. The 20% vertical pool is split equally (10% each) when both paths have verified eligible beneficiaries. If exactly one path is authoritatively verified absent, the other verified-present path receives the full 20% vertical pool. If both are verified absent, the full vertical pool goes to vertical Budget Surplus. If either side is unverified, the entire vertical pool remains held until the evidence is resolved; unverified is never treated as absent. This reallocation is confined to the two vertical sides and never transfers to or from the independent 20% horizontal merchant-only pool. Customer product suggestions and horizontal transaction referrals never create customer entitlements. There are no horizontal customer referrals. Each eligible vertical side uses the versioned root-to-leaf 1:2:4:8... weighting rule.

# SWENETR Unified Commission Engine — Canonical Design
**Date:** 2026-11-26  
**Status:** Owner-directed implementation baseline; implementation and runtime acceptance are not yet complete.

## 1. Owner direction
Consolidate the existing commission engines, files and completed work into one authoritative commission engine. Reuse verified compatible components; do not discard completed functionality. Superseded commission paths must not be used for new transactions. Old source and migration history may remain as non-authoritative historical records where deletion would destroy auditability or migration lineage. This is not permission to rewrite historical financial facts, erase migrations, enable payouts, apply migrations to a live database, or deploy.

## 2. Active financial policy
- Ordinary-sale commission is 250 basis points (2.50%) of the merchant-approved listed item value after merchant discount.
- Exclude shipping, tax, administrative charges, platform-funded discounts and all other fees outside the merchant item value.
- Platform-funded discounts are a separate marketing expense and do not reduce merchant proceeds or commission basis.
- Calculate per order line using the immutable unit price, quantity and currency precision snapshot; aggregate only after line-level calculation. Partial quantity cancellation removes only the cancelled quantity's commission before final completion.
- New ordinary-sale payer policy: buyer 125bp and seller 125bp. The authoritative payer snapshot uses exact TAHAWY arithmetic: each side receives gross minor units × 1,250,000 TAHAWY and the total commission is gross minor units × 2,500,000 TAHAWY. Do not allocate an indivisible whole-minor commission remainder to either payer. Merchant gross is unchanged. Existing whole-minor payer/payable/net fields are compatibility projections only and must not be treated as payer liabilities or new entitlement inputs when an exact TAHAWY snapshot exists.
- Total-commission destinations: project 50%, Association 10%, horizontal merchant transaction referral 20%, vertical customer-and-merchant registration referrals 20%. This is independent of payer responsibility. Vertical registration referrals are available to both merchant and customer principals. The 20% vertical pool is split equally (10% each) when both paths have verified eligible beneficiaries. If exactly one path is authoritatively verified absent, the other verified-present path receives the full 20% vertical pool. If both are verified absent, the full vertical pool goes to vertical Budget Surplus. If either side is unverified, the entire vertical pool remains held until the evidence is resolved; unverified is never treated as absent. This reallocation is confined to the two vertical sides and never transfers to or from the independent 20% horizontal merchant-only pool. Customer product suggestions and horizontal transaction referrals never create customer entitlements.
- Equal-share minor-unit remainder goes to a separate Budget Surplus line. Vertical ancestry within each eligible side remains root-to-leaf weighted 1:2:4:8...; when both sides are present, the vertical pool splits equally first, while an authoritatively absent side allows the other side to receive the full vertical pool.
- Commission is not finally earned until verified product receipt, except that a buyer's explicitly prepaid commission is treated as collected subject to the separately approved pre-receipt cancellation refund rule. That interaction remains a policy reconciliation item and must fail closed.
- Currency amount, precision, currency-definition version and policy snapshots are immutable per order/line. Commission reports remain in transaction currency; FX is only for a user-requested wallet conversion and is not part of commission reporting.
- TAHAWY is a distinct precision/accounting ledger, never a live wallet currency and never mixed with Budget Surplus or user funds.

## 3. Unified engine boundaries
The engine is the only entry point for new commission lifecycle decisions. It is a deterministic domain orchestrator over pure calculators, evidence validators, statement planners and append-only ledgers. It does not bypass the order command, identity/authentication, D1 atomic batch or owner authorization boundaries.

The engine exposes cohesive operations:
1. snapshotOrderLine: validate merchant item price, merchant discount, quantity and currency definition; calculate gross basis, total commission and payer shares; return immutable line snapshot and policy versions.
2. reviseUnfulfilledLine: process buyer-requested quantity reductions, seller stock-shortage notices, seller-defined response deadlines/extensions, separate added-quantity lines and cancellation before completion. Never mutate the original financial snapshot; append a versioned line event and recompute only the still-live line quantities.
3. recordFulfillmentEvidence: bind verifiable receipt evidence, evidence source, timestamp, responsible party and line/quantity. Partial receipt is line-specific. Ambiguous non-receipt stays held for review.
4. buildEntitlementPlan: produce the conserved project/Association/horizontal/vertical/Budget Surplus plan from immutable order snapshots and verified beneficiary evidence. Unverified evidence is held, never treated as verified absence.
5. stagePendingEntitlement: persist the full policy/evidence/amount envelope idempotently in the pending vault in the same atomic fulfillment transaction. Pending entitlements are not cash, not spendable, and not payout-authorizing.
6. promoteEntitlement: exactly-once transition from pending to posted ledgers only after every acceptance gate, evidence and destination line is complete. Replay, concurrent invocation and partial failure must be safe.
7. refundAndWallet: apply the approved cancellation/refund outcome; retain currency-specific wallet balances; withdrawals and currency conversion are separate user-authorized commands with fee and provider evidence snapshots.
8. auditAndReconcile: immutable event history, per-currency conservation, idempotency, evidence hashes, retry/replay, discrepancy reporting and owner-only Budget Surplus access.

## 4. Existing work to preserve and integrate
Reuse after full contract and caller review:
- Integer-minor-unit 250bp calculation and safe-integer validation in commission-allocation.ts.
- New shared payer snapshot and immutable v4/v5 compatibility validator in buyer-paid-commission-pricing.ts; historical snapshots remain read-only and are not recalculated.
- V2 destination planner's 50/10/20/20 policy, evidence-state handling, principal exclusion, destination conservation and explicit Budget Surplus lines.
- Pending vault and pending destination ledger writers, including order binding, policy/evidence digests, idempotency keys and pending-vs-cash distinction.
- V4 independent vertical/horizontal settlement planner, two-sided vertical ancestry and 1:2:4 weighting; verify and correct TAHAWY/minor-unit parity before activation.
- Currency precision registry snapshots and order immutability guards.
- Existing order atomic statement plan, fulfillment evidence, replay readers, route attribution, Association evidence, Budget Surplus access controls, audit/materialization verification and authored regression tests.
- Existing wallet/refund/withdrawal/conversion components only after proving their contracts fit this commission lifecycle.

No implementation is considered complete solely because a helper or test file exists. Each reused component must have a defined owner, canonical caller, input/output contract, atomic persistence boundary, failure semantics and current test evidence.

## 5. Retirement rules
- One canonical engine entry point owns all new commission writes and lifecycle transitions.
- Old V1/V2/V3/V4 planners/writers are not callable by new transaction paths after cutover. Keep them only where needed to read immutable persisted historical records or to support a documented one-time compatibility adapter.
- Do not delete or rewrite applied migration files, historical policy records, immutable snapshots, audit events or existing ledgers. Mark obsolete source adapters explicitly as superseded and remove their new-write call sites only after replacement coverage is proven.
- No new 1% policy, legacy 50/20/20/10 destination split, full-buyer-paid payer rule, or historical referral transfer behavior may be selected for new orders.
- No historical order/transaction is assumed to exist; the project has no real transactions or balances yet.

## 6. Required invariants
- Per-line commission basis = merchant-approved line price × live quantity, excluding all non-item charges and platform-funded discount.
- Total commission source = eligible line gross minor units × 2,500,000 TAHAWY; each payer share = gross minor units × 1,250,000 TAHAWY. Whole-minor commission/payable/net projections are non-authoritative compatibility values when the exact TAHAWY snapshot exists.
- Exact buyer TAHAWY share + exact seller TAHAWY share = exact TAHAWY commission source. Buyer payable and seller net are represented from those same exact shares in TAHAWY; whole-minor projections must not alter either payer's liability.
- Destination lines sum exactly to commission; source component subtotals also reconcile exactly.
- No beneficiary receives a share without verified evidence; neither transaction principal nor executing merchant is rewarded where excluded by policy.
- Equal-share remainder is explicit Budget Surplus, not a selected user's reward.
- Pending entitlement is never spendable and never equivalent to collected cash.
- Receipt, cancellation, refund, conversion, withdrawal and payout state transitions are idempotent, monotonic where applicable and evidence-bound.
- Currency and financial policy snapshots are immutable.
- Every write path is authenticated, authorized, append-only where financial facts are concerned, concurrency-safe and auditable.
- No automated workflow can activate collection, promotion, payout, reserve release, migration or deployment without explicit owner authorization.

## 7. Unresolved policy conflicts — fail closed
1. Question 9 (seller changing a price after order confirmation) versus question 10 (storefront repricing affects new orders only). Clarify whether question 9 meant a listing-only change or an in-order amendment.
2. Question 26 says unreceived lines are automatically cancelled in a partial-receipt case; question 27 says a non-received line remains pending review. Separate confirmed non-delivery from disputed/unknown delivery before enabling the transition.
3. Question 46 says prepaid commission becomes finally due on payment; question 47 says cancellation before receipt refunds it. Implement a guarded refund path only after a single precedence rule is approved.
4. Wallet conversion/withdrawal fee behavior must charge only fees actually incurred by the provider; the recorded answer to question 56 must not debit an uncharged fee.
5. Question 70 (immutability of conversion records) is unanswered. Use append-only correction events by default; never edit/delete a financial audit fact.
6. For wallet conversion request history, retain every attempt (success/failure) with quote, source, fee, provider reference and terminal state.

Unresolved transitions must return an explicit blocked/review state and must not create a payable entitlement, refund or cash movement.

## 8. Delivery and acceptance sequence
A. Inventory every commission-related source, caller, schema migration, test and UI surface; classify as reusable, adapter, historical-read-only or retire-after-cutover.
B. Publish the implementation plan and canonical contracts.
C. Build the unified pure engine and focused tests for calculation, line snapshots, payer split, destination split, equal remainder, weighted ancestry, TAHAWY, evidence and conservation.
D. Route order placement, line revision, fulfillment, pending vault, promotion, referral/Association and Budget Surplus through the single engine.
E. Complete refund/wallet/withdrawal/conversion integration and resolve the fail-closed policy conflicts.
F. Add persistence, migration compatibility, authorization, concurrency, idempotency, replay, reversal and reconciliation acceptance.
G. Run focused tests, full test suite, lint, typecheck and build only after the user lifts the existing automatic-test pause.
H. Keep the commission launch gate closed until explicit owner approval; no deployment, payout or live D1 writes.

## 9. Current verified repository checkpoint
PR #169 is open, Draft and unmerged; recorded head at start of this work: b098840bb788655fb82d8b1b89a61183a06980b8. The commission inventory at that commit spans policy docs, API coordinators, commerce calculators/writers, migrations and tests. CI status is not a substitute for a local/focused runtime test; prior project records document exact-head CI failure and incomplete V4 persistence/promotion. This design does not claim those gaps are fixed.

## 9. Current implementation evidence — 2026-11-26

- Migration 0286 adds the append-only `commission_ledger_entries` journal. It currently records pending-vault holds, buyer/seller payer-share memo entries and V2 destination entitlements. These are non-cash states; promotion, collection, payout and settlement remain separate unimplemented lifecycle stages.
- The owner Budget Surplus read API and owner page now use the canonical journal as the authoritative view for pending commission surplus. Older V2/V4 pending surplus tables remain compatibility projections and are displayed separately to prevent duplicate counting. TAHAWY is represented by its own `unit_domain`; no cash/TAHAWY aggregation is allowed.
- The V5 fulfillment caller now emits the vault anchor, performs the order fulfillment transition, then emits destination rows. This ordering satisfies the destination commit's fulfilled-order precondition. The combined statement builder remains a deprecated compatibility adapter; it is not called by the active V5 fulfillment path.
- Exact head `d196ecc035ada3d1d12d913f935899d35ac32247` passed CircleCI verify. Documentation commits after that head require their own exact-head CI result.
- Remaining release blockers: exactly-once receipt promotion, posted successor-ledger entries, legacy V3/V4 projection and settlement migration, TAHAWY source-pool snapshot persistence, refund/wallet lifecycle integration, and unresolved policy precedence questions 9/10, 26/27, 46/47 and question 70. The engine must fail closed for these unresolved cases.
- PR #169 remains open and Draft. No live D1 migration, deployment, collection, payout or settlement has been performed.
