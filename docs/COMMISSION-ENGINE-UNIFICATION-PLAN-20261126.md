> **Authority and status correction — 2026-12-03:** This document is subordinate to [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) and [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md). Historical sequencing and implementation checkpoint; re-evaluate every item against current source and current acceptance evidence. Any older 1% rate, buyer-pays-full rule, integer-minor 13/12 payer rule, 4:2:1 weighting, cross-mechanism transfer, old destination semantics, NULL-only gate wording, or stale CI/branch status is historical evidence only and must not govern current writes. Current source integration is PR #218; source presence and hosted CI do not prove hosted D1, Termux, production, settlement or payout acceptance. No financial activation or deployment is authorized.

> **Execution amendment — 2026-11-28:** Resolve source, migration, policy, and fixture contradictions in one coherent correction pass before intentionally triggering further test runs. The earlier successful CircleCI status on PR #213 head `d3d37cc08e7a5a27f4e05d68d06f78d262f1881b` is historical evidence only and does not establish success for later commits. Every new commit requires verification against that exact current head; no prior-head status may be reused. The commission gate is default-OFF: ordinary commercial order creation/acceptance continues with commercial snapshots only; commission preview/basis/snapshots remain absent and fulfillment is blocked. After ON, the same accepted order is activated in place from its original commercial snapshot with complete v5 + exact TAHAWY snapshots; no replacement order is created. Full/partial cancellation remains available while OFF, with zero commission deltas on append-only partial adjustments; activation reconciles only the remaining quantity. A passing result must be evidenced at the exact final head with exit code 0; no skipped suite or bypass counts as success. See [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md).

> **Owner-confirmed payer and referral policy — 2026-11-28:** New ordinary-sale commission is 2.50% of gross, with 1.25% borne by the buyer and 1.25% by the seller. The immutable TAHAWY payer snapshot is authoritative: each side is gross minor units × 1,250,000 TAHAWY and total commission is gross minor units × 2,500,000 TAHAWY. Whole-minor payer/payable/net fields are compatibility projections only when an exact TAHAWY snapshot exists; order responses suppress those fields and return exact TAHAWY payable/net values, while the customer-order read model independently validates and derives the same exact values. Do not use a rounded whole-minor projection as a payer liability or entitlement input. Historical v4 buyer-paid snapshots remain immutable. Destination allocation is independent: 50% project / 10% Association / 20% vertical / 20% horizontal. Vertical and horizontal are separate mechanisms with no cross-transfer; verified unclaimable amounts go to their own Budget Surplus line and unverified evidence stays held. Horizontal referrals are merchant-only. Vertical registration referrals are available to both customers and merchants: split the 20% vertical pool 10%/10% when both sides are verified present; when one side is authoritatively absent, the other receives the full 20%; when both are absent, route the pool to vertical Budget Surplus; if either side is unverified, hold the entire vertical pool. This vertical-side rule never transfers funds to/from the separate horizontal pool.

# Unified Commission Engine — Implementation Plan
**Date:** 2026-11-26  
**Parent design:** docs/COMMISSION-ENGINE-UNIFICATION-DESIGN-20261126.md  
**Execution rule (superseding the initial pause):** owner authorized commits and resumption of automated verification on 2026-11-26. Run CI after each coherent implementation stage; report only exact-head evidence. No merge, deployment, live D1 migration or money movement is authorized.

## Task 1 — Freeze canonical policy and inventory
- Record this design as the single current commission policy/engine baseline.
- Inventory all 130 commission-related paths found in the current PR tree, including docs, migrations, source and tests.
- Trace every production import/call site from order placement, acceptance/cancellation, fulfillment, referral settlement, Association settlement, Budget Surplus and wallet operations.
- Classify each module: canonical reusable, adapter, historical-read-only, superseded-new-write.
- Acceptance: every write entry point has exactly one canonical owner and every legacy caller has a disposition.

## Task 2 — Canonical pure engine
- Add src/lib/commerce/commission-engine.ts as the sole public domain API for new commission operations.
- Compose validated existing pure functions; do not duplicate formula logic.
- Define discriminated input/result types for order-line snapshots, line changes, fulfillment evidence, destination planning, pending staging and promotion preconditions.
- Enforce safe integer minor units, per-line pricing, immutable currency/policy snapshots and conservation.
- Add unit tests first for each exported operation, including invalid identities, overflows, rounding, zero and boundary amounts.

## Task 3 — Line lifecycle and immutable order pricing
- Integrate merchant price-after-merchant-discount as the only commission basis.
- Exclude shipping, taxes, administrative fees and platform-funded discounts.
- Preserve confirmed order snapshots; represent quantity changes, partial cancellation, seller shortage notices, deadlines/extensions and added quantities as append-only line events/new lines.
- Keep question 9/10 ambiguity blocked until clarified.

## Task 4 — Fulfillment and pending entitlement
- Make verified receipt evidence line/quantity-scoped.
- Reconcile partial fulfillment and disputed non-receipt using explicit states; keep question 26/27 unresolved cases held.
- Atomically write order transition, pending vault, destination plan, evidence digests, referral/Association evidence and route completion records.
- Enforce exactly-once/idempotent staging and fail-closed behavior.

## Task 5 — One destination planner
- Use only the current 50/10/20/20 destination policy for new entitlements.
- Reconcile customer-and-merchant vertical registration paths: 10%/10% when both are verified present, full 20% to the sole verified-present side when the other is authoritatively absent, full vertical Budget Surplus when both are absent, and hold the full vertical pool when either side is unverified. Preserve root-to-leaf 1:2:4 ancestry, merchant-only horizontal referrals, and Association eligibility; never cross-transfer between vertical and horizontal pools.
- Route every unclaimable amount and equal-share remainder to the separate Budget Surplus component with provenance.
- Preserve unverified evidence as held; never treat unknown as absent.
- Enforce total and per-component conservation in both minor units and TAHAWY.

## Task 6 — Promotion, ledgers and Budget Surplus
- Complete the V4 pending evidence/enrollment/settlement writer and exactly-once promotion coordinator.
- Add posted destination snapshot fields and atomic append-only successor ledgers.
- Add atomic Budget Surplus postings for every source component; preserve owner-only access and separate TAHAWY ledger.
- Add concurrency, replay, idempotency, interruption and reversal tests.
- Keep all posting/payout/promotion endpoints disabled until acceptance.

## Task 7 — Refund and wallet lifecycle
- Integrate the approved pre-receipt cancellation refund after question 46/47 precedence is resolved.
- Keep refund balances in their original transaction currency.
- Add explicit wallet conversion request quote/snapshot, user consent, provider fee snapshot, provider reference, attempt history and immutable terminal result.
- Withdrawal/conversion failure must preserve the original currency balance; charge only provider fees actually incurred.
- Conversion record edits/deletes prohibited; corrections append new events pending question 70.

## Task 8 — Retire superseded new-write paths
- Replace all new-write imports of historical commission/referral planners and writers with the canonical engine.
- Keep historical readers and migration lineage intact.
- Add architecture-boundary tests preventing new call sites from importing superseded engines.
- Delete obsolete source only after zero production callers and test proof; never delete migration history.

## Task 9 — Full acceptance and release gates
- After explicit authorization to resume tests: focused commission suite, related commerce suite, full test suite, lint, typecheck, build.
- Run migration clean replay, second-apply, populated-upgrade, rollback/interruption and D1 atomic batch acceptance in a supported environment.
- Verify actual exact commit SHA and logs; do not treat skipped CI as successful test evidence.
- Keep gate closed; no live migration, money movement, payout or deployment without separate explicit approval.

## Progress ledger
- 2026-11-26: inventory discovered 130 commission-related files/paths at PR #169 head b098840bb788655fb82d8b1b89a61183a06980b8.
- 2026-11-26: source review confirmed separate calculators, destination planner, pending vault, V3/V4 settlement writers and multiple API coordinators.
- 2026-11-26: added the canonical pure engine facade at src/lib/commerce/commission-engine.ts. It composes the existing shared-payer calculator and current 50/10/20/20 destination planner; adds immutable currency-bound per-line snapshots, merchant-discount basis, quantity-revision conservation, aggregate checks and a unified pending-vault/destination statement builder.
- 2026-11-26: new order placement now creates its v5 price snapshot through the unified engine using the product's approved currency precision/version snapshot.
- 2026-11-26: gate-closed fulfillment now calls the unified engine for destination planning and pending-vault plus destination-line staging. The caller retains the existing single atomic D1 batch, route evidence, V4 pending evidence and terminal guard.
- 2026-11-26: added focused tests in tests/commission-engine.test.ts and updated the pending-vault source contract to assert the unified staging boundary. These tests have not been run.
- 2026-11-26: added tests/commission-engine-integration-contract.test.ts to guard the new-order, v5 pending-vault and unified destination-planning entry points. This test is authored only and has not been run.
- 2026-11-26: inventory expanded to 178 directly relevant and adjacent paths: 19 docs, 49 source/API modules, 43 migrations, 63 tests and 4 scripts. Full exact-path list is in docs/COMMISSION-ENGINE-FULL-INVENTORY-20261126.md.
- 2026-11-26: reviewed the import/export surfaces of the 49 source/API modules and enumerated the schema objects in migrations 0278–0285. This is dependency mapping, not a claim that all historical migrations have been runtime-tested.
- 2026-11-26: consolidated order placement and fulfillment engine imports; routed the V4 pending referral plan builder through the canonical engine and updated the related source-contract tests.
- 2026-11-26: the earlier 2f7d691... and 94ff6ff... status notes are historical and superseded by the current-head addendum below.
- 2026-11-26: migration 0285 explicitly omits TAHAWY pending persistence because the immutable commission vault lacks TAHAWY source-pool snapshot fields. Commission refund, wallet withdrawal and conversion endpoints are also absent from the current source inventory. These are open integration gaps, not completed engine capabilities.
- 2026-11-26: legacy V3 settlement and historical replay code remain in place; the live exactly-once promotion writer, posted successor ledgers, complete Budget Surplus cash postings and wallet/refund/conversion orchestration are not yet unified. Do not call the migration complete.
- Tests: the initial owner pause was lifted; see the exact-head CI evidence below.
- Migrations: not applied.
- Production writes/deployment/payout: not performed.

## Current implementation and verification addendum — 2026-11-26

- Owner authorization resumed commits and automated CI on 2026-11-26. The branch now runs `.circleci/config.yml` verification rather than retaining the prior branch-specific skips.
- Migration 0286 adds `commission_ledger_entries` as the canonical append-only journal for pending-vault holds, buyer/seller payer-share memo entries and V2 destination entitlement entries. These are non-cash memo/entitlement rows; no collection or payout is implied.
- The owner Budget Surplus API exposes canonical journal entries and grouped counts, separating `currency_minor` from `tahawy_units`. The developer page shows the canonical journal as authoritative and the pending V2/V4 table as a compatibility projection, with an explicit no-double-counting warning.
- The V5 fulfillment coordinator uses the split sequence: pending-vault anchor → order fulfillment transition → destination/surplus rows. The legacy combined builder remains exported as deprecated compatibility surface because removing it caused the branch verification to fail; no active V5 fulfillment call site uses it.
- Updated source-contract tests now match the canonical snapshot API, engine import surface and split fulfillment order.
- Exact head `d196ecc035ada3d1d12d913f935899d35ac32247` passed CircleCI `ci/circleci: verify`: https://app.circleci.com/workflow/c9d02f0c-1922-42e4-927d-f89b75d8b353/job/42835a9a-cdc9-4df2-a6e6-89bb07c04bac.
- Documentation updates are now committed after that passing head; the latest documentation-inclusive head is `840e1213b375db183eb2acbfcee3042f306423e2` and its CI status must be checked separately before claiming it passed.
- Still open: exactly-once promotion after verified receipt; posted successor-ledger and settlement/payout integration; full legacy allocation projection; TAHAWY source-pool integration; refund/wallet integration; unresolved policy conflicts 9/10, 26/27 and 46/47, plus unanswered question 70; populated D1, concurrency, replay, interruption and rollback acceptance.
- No live D1 migration, merge, deployment, collection, payout, reserve release or settlement was performed.
