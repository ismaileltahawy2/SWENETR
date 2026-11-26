# Unified Commission Engine — Implementation Plan
**Date:** 2026-11-26  
**Parent design:** docs/COMMISSION-ENGINE-UNIFICATION-DESIGN-20261126.md  
**Execution rule:** keep automated tests paused until owner lifts the pause; author tests now, do not claim they pass.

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
- Reconcile the two-sided vertical 10%/10% allocation, absent-side reallocation, 1:2:4 ancestry, merchant-only horizontal path and Association eligibility.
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
- 2026-11-26: latest observed PR #169 head is 2f7d6915cd337f1eeb748a180f2616c3cee39f5e. GitHub reports CircleCI verify pending for this exact head. Earlier exact-head failure on 94ff6ff... remains unexplained; no current test result is claimed.
- 2026-11-26: migration 0285 explicitly omits TAHAWY pending persistence because the immutable commission vault lacks TAHAWY source-pool snapshot fields. Commission refund, wallet withdrawal and conversion endpoints are also absent from the current source inventory. These are open integration gaps, not completed engine capabilities.
- 2026-11-26: legacy V3 settlement and historical replay code remain in place; the live exactly-once promotion writer, posted successor ledgers, complete Budget Surplus cash postings and wallet/refund/conversion orchestration are not yet unified. Do not call the migration complete.
- Tests: not run (existing owner pause).
- Migrations: not applied.
- Production writes/deployment/payout: not performed.