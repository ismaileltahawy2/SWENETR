> **ACTIVE TECHNICAL DESIGN — CURRENT POLICY BOUNDARY (2026-11-27).** The unified engine must implement the canonical 2.50% rate, shared 1.25%/1.25% payer split, 50/10/20/20 destination allocation, independent V4 vertical/horizontal pools and root-to-leaf 1:2:4:8 weighting. Old V2/V3 transfer behavior is historical replay only. Policy source: [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md).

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
- New ordinary-sale payer policy: buyer 125bp and seller 125bp. Calculate both shares independently from immutable gross in exact TAHAWY precision (1 minor unit = 100,000,000 TAHAWY); do not round total commission to a minor unit before splitting and do not assign a whole minor-unit remainder to either payer or Budget Surplus. Merchant gross is unchanged.
- Total-commission destinations: project 50%, Association 10%, horizontal merchant transaction referral 20%, vertical two-sided registration referral 20%. This is independent of payer responsibility.
- Equal-share fractional remainder is represented in exact TAHAWY precision and routed to Budget Surplus only when it is genuinely indivisible under the applicable allocation rule. Do not route a whole payer minor unit to surplus. Each verified-present vertical transaction-side path receives its configured 10%; if one side is authoritatively verified absent, the other eligible side may receive the full vertical 20%; if both are verified absent, the vertical amount goes to Budget Surplus; if either required side's evidence is unverified, hold the entire vertical component. Within each eligible ancestry chain, use root-to-leaf weights 1:2:4:8... .
- Commission is not finally earned until verified product receipt, except that a buyer's explicitly prepaid commission is treated as collected subject to the separately approved pre-receipt cancellation refund rule. That interaction remains a policy reconciliation item and must fail closed.
- Currency amount, precision, currency-definition version and policy snapshots are immutable per order/line. Commission calculations and reports remain in transaction currency; FX is presentation-only for indicative foreign-product price display and never enters commission reports, payer amounts, reserves, wallets, settlement or payouts.
- TAHAWY is exact sub-minor-unit precision within the original live-currency context (100,000,000 TAHAWY = one smallest currency unit), not a spendable currency or parallel commission ledger. Persist its exact values in the canonical financial journal with currency/precision/definition provenance; keep Budget Surplus as a separate destination, and do not mix unlike currency contexts or user wallet balances.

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
- V4 independent vertical/horizontal settlement planner, two-sided vertical ancestry and root-to-leaf 1:2:4:8... weighting; verify TAHAWY/minor-unit parity before activation.
- Currency precision registry snapshots and order immutability guards.
- Existing order atomic statement plan, fulfillment evidence, replay readers, route attribution, Association evidence, Budget Surplus access controls, audit/materialization verification and authored regression tests.
- Existing wallet/refund/withdrawal/conversion components only after proving their contracts fit this commission lifecycle.

No implementation is considered complete solely because a helper or test file exists. Each reused component must have a defined owner, canonical caller, input/output contract, atomic persistence boundary, failure semantics and current test evidence.

## 5. Retirement rules
- One canonical engine entry point owns all new commission writes and lifecycle transitions.
- Old V1/V2/V3/V4 planners/writers are not callable by new transaction paths after cutover. Keep them only where needed to read immutable persisted historical records or to support a documented one-time compatibility adapter.
- Do not delete or rewrite applied migration files, historical policy records, immutable snapshots, audit events or existing ledgers. Mark obsolete source adapters explicitly as superseded and remove their new-write call sites only after replacement coverage is proven.
- No new 1% policy, legacy 50/20/20/10 destination split, full-buyer-paid payer rule, buyer-favored minor-unit payer rounding, or historical referral transfer behavior may be selected for new orders.
- No historical order/transaction is assumed to exist; the project has no real transactions or balances yet.

## 6. Required invariants
- Per-line commission basis = merchant-approved line price × live quantity, excluding all non-item charges and platform-funded discount.
- Total commission and each payer share are calculated exactly from eligible line gross in TAHAWY precision; any required minor-unit projection is presentation/settlement-specific and cannot overwrite the exact source amounts.
- Buyer share + seller share = total commission exactly; gross = buyer payable excluding commission; seller net = gross less seller share.
- Destination lines sum exactly to commission; source component subtotals also reconcile exactly.
- No beneficiary receives a share without verified evidence; neither transaction principal nor executing merchant is rewarded where excluded by policy.
- Only a genuinely indivisible fractional allocation remainder may be an explicit Budget Surplus entry; never assign a whole buyer/seller minor unit as a rounding gift.
- Pending entitlement is never spendable and never equivalent to collected cash.
- Receipt, cancellation, refund, conversion, withdrawal and payout state transitions are idempotent, monotonic where applicable and evidence-bound.
- Currency and financial policy snapshots are immutable.
- Every write path is authenticated, authorized, append-only where financial facts are concerned, concurrency-safe and auditable.
- No automated workflow can activate collection, promotion, payout, reserve release, migration or deployment without explicit owner authorization.

## 7. Unresolved implementation/product gates — fail closed
1. **Resolved:** merchant price/currency changes apply only to new orders; the original order price, currency, precision and policy snapshots remain immutable. Any in-order amendment must be represented by a separately authorized append-only line/event, not by editing the original snapshot.
2. Question 26 says unreceived lines are automatically cancelled in a partial-receipt case; question 27 says a non-received line remains pending review. Separate confirmed non-delivery from disputed/unknown delivery before enabling the transition.
3. **Boundary clarified:** customer and merchant partial cancellation are permitted under distinct role guards, but this does not by itself authorize a refund, cash movement or reversal of a funded journal entry. Define any refund/reversal lifecycle separately and keep it fail-closed until its legal/accounting contract and evidence rules are approved.
4. Future wallet conversion/withdrawal fee behavior must charge only fees actually incurred by a provider. This is outside the current commission/FX policy and does not authorize wallet conversion.
5. Future conversion-record immutability must use append-only correction events; never edit/delete a financial audit fact. No FX financial conversion is active.
6. If a future wallet conversion feature is separately approved, retain every attempt (success/failure) with quote, source, fee, provider reference and terminal state. This does not alter the current FX display-only boundary.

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


## 2A. Mandatory canonical precision and payer correction — 2026-11-27

This section resolves any conflicting implementation prose elsewhere in this dated design. The canonical policy baseline and the active payer implementation contract govern. The payer split is exactly 1.25% of gross for each side, calculated independently in TAHAWY: 100,000,000 TAHAWY per smallest live-currency unit. Do not first round the 2.50% commission to integer minor units, do not assign the indivisible minor-unit difference to the buyer, and do not send a whole minor unit to Budget Surplus. A 25-minor-unit commission on a 1,000-minor-unit gross is represented as 2,500,000,000 TAHAWY total, with 1,250,000,000 TAHAWY per payer.

TAHAWY is not a separate commission ledger or spendable currency. It is exact arithmetic precision carried with the original currency/precision/approved-definition context. Commission source facts and destination facts remain in the canonical financial journal; Budget Surplus remains a distinct destination. The separate account-scoped TAHAWY aggregation/claim feature, where retained for its explicitly versioned source claims, must not be confused with the commission journal or used to move commission balances between currencies.

The unresolved-items list below is technical workflow evidence, not authority to reopen settled owner policy. Merchant price/currency edits affect new orders only; old order snapshots remain immutable. Customer and merchant partial cancellation are both allowed under distinct role guards, but refund/payment movement is not implied. FX does not authorize wallet conversion. Any old statement to the contrary is superseded for new work.


## 9A. Exact TAHAWY payer implementation checkpoint — 2026-11-27

The earlier implementation checkpoint above predates the corrective source work and must not be used to describe the latest source state. PR #202 branch `fix/termux-issue-200-full-suite-20261127` at `0f707a9ee2a77f81ca0b6e468627402a981b45e3` includes payer rule `commission-payer-v3-equal-125bp-tahawy` and forward-only migrations 0296/0297. Source inspection confirms exact payer snapshot creation and idempotent replay in `order.functions.ts`, immutable schema guards in migration 0296, exact append-only partial-cancellation deltas in migration 0297 and `order-partial-cancellation.functions.ts`, original/effective payer snapshot validation in the pending-vault writer and fulfillment flow, canonical commission journal entries, and exact customer/merchant read-model projections.

This is source-presence evidence, not a claim of Termux success or production migration. CircleCI verify is recorded successful on this exact PR #202 SHA; Termux Issue #203 is still the separate exact-SHA device verification gate. No production D1 migration, settlement, payout or deployment is claimed. The remaining payer lifecycle work is reversal/refund and post-fulfillment correction semantics, plus full-suite and populated SQLite/D1 acceptance.
