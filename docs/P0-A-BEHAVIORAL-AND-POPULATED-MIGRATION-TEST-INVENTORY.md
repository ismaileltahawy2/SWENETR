# P0-A — Behavioral and populated-migration test inventory

**Date:** 2026-11-07  
**Repository:** `ismaileltahawy2/SWENETR`  
**Branch:** `fix/commission-reserve-terminal-states`  
**Base audited commit:** `9fa807f9b5f9522a3fff43b96d033d84e1a057f6`

## Correction to the previous coverage audit

The previous document correctly identified the D1 local migration smoke harness but understated the existing test-suite depth. A complete listing of `tests/` on this branch returned 75 test files. Targeted source inspection found additional behavioral and populated-fixture tests that materially strengthen coverage. This document supersedes any broad reading that populated migration tests or behavioral trigger tests are absent.

## Confirmed test files and observed coverage

- `tests/buyer-paid-commission-order-snapshot-migration.test.ts`: builds an in-memory SQLite database from migrations, inserts legacy order/allocation rows before applying 0153/0154, verifies those rows remain present, and verifies a legacy accepted order without the required immutable buyer-paid snapshot cannot transition to fulfilled. It also covers valid new snapshots, invalid/partial/wrong-currency snapshots, allocation-to-order snapshot matching, and snapshot immutability.
- `tests/referral-settlement-populated-upgrade.test.ts`: creates populated referral reserve and Budget Surplus facts before migrations 0121–0123, applies the upgrade, and checks preservation plus reason-scoped/aggregate caps.
- `tests/referral-reserve-reclassification-migration.test.ts`: applies migrations and tests conservation view and fail-closed guards, source evidence, settlement commit prerequisites, destination identity/currency, idempotency uniqueness, append-only and immutability behavior.
- `tests/order-fulfillment-idempotency.test.ts`: covers duplicate fulfillment/cancellation, mutual exclusion, rollback on injected batch failures, zero-row transitions, immutable order commercial snapshots, stale price/referral attribution rejection, and audit-event failure rollback.
- `tests/stockout-referral-routes-migration.test.ts`: applies migrations and exercises route notification atomicity, recipient correctness, sequential attempts, idempotency, exact product identity, merchant ownership, the three-attempt limit, and route-order/allocation evidence.
- `tests/order-placement-idempotency.test.ts`: verifies replay only for an identical request identity and rejects changed request fields.
- `tests/fx-quote-freshness.test.ts` and `tests/fx-source-registry.test.ts`: cover freshness metadata, stale/future timestamps, malformed inputs, approved-source allowlisting, and fail-closed behavior. These are pure logic tests, not proof of CBE page retrieval or Worker network access.
- `tests/commission-allocation.test.ts`: tests gross commission arithmetic, the 50/20/20/10 allocation, integer conservation, Association equal distribution and undistributed remainder behavior.

## Interpretation and remaining limits

These are meaningful in-memory SQLite migration and behavioral tests, including populated pre-migration fixtures. They are not tests against the actual production D1 database. A populated synthetic fixture is not equivalent to a production backup or a representative anonymized production snapshot.

Source inspection establishes test intent and assertions; it does not independently execute the tests in this review. CircleCI success for a commit that runs the configured suite is evidence that the CI job passed, but the job's exact commit must be checked before attributing that success to a new documentation commit.

No evidence from these tests establishes:
- direct ordinary GET access to CBE from a Cloudflare Worker runtime;
- validity of an authentic current CBE HTML fixture/parser;
- production D1 schema/data state;
- real concurrent production traffic behavior or full end-to-end payment/payout behavior.

## Safety and next gates

No application code, SQL migration, provider integration, cache, financial ledger, or deployment was changed. No shared preview/production D1 query, migration, seed, or write was run.

Continue with the exact-head CircleCI status, then audit whether the test suite's current migrations and fixtures include the exact stockout compensation rule (three entitlements after stockout), horizontal merchant-only attribution, vertical half-step ancestry, and no customer horizontal referral. Any uncovered behavior should be added as tests only after comparing against the current architecture decisions; do not change policy based on inferred intent.

Keep FX display fail-closed: original product price only until an ordinary CBE retrieval path and authentic official response fixture are independently verified. FX must remain outside orders, commission calculations, settlement, payout, wallets, and financial reporting.


## 2026-11-08 — migration 0180 historical FX evidence preservation

- Extended `tests/referral-v3-tahawy-only-settlement.test.ts` so legacy TAHAWY claim and exact reversal rows are seeded against the original 0072 schema, before subsequent migrations 0171, 0175, 0177, 0179 and 0180 are applied.
- The populated fixture now includes a legacy referral reward claim/reversal with non-EGP source currency and a populated historical FX snapshot (snapshot ID, rule version, provider label, effective timestamp, context). The test compares the complete `SELECT * ORDER BY id` row set before/after the migration chain, explicitly verifies the preserved FX fields and compensation link/timestamp, and runs `PRAGMA foreign_key_check`.
- CircleCI `ci/circleci: verify` passed on exact test head `97f901fd35dff568c0979399906f0d90e3f50969`: https://app.circleci.com/workflow/f47026ee-23b5-4882-89db-2d107c720f12/job/c2886b3c-c322-465d-a2e8-ae807629e40a.
- This is populated synthetic SQLite migration evidence only. It does not establish hosted/production D1 history, a rollback path, or production financial acceptance.


## 2026-11-08 — precision note on V3 writer concurrency evidence

Reviewed `tests/referral-v3-settlement-writer.test.ts` through the adapter implementation, not only the test names.

- The V3 suite includes same-key concurrent-call tests for the TAHAWY hold, mixed settlement writer, and TAHAWY-only settlement writer; it also checks conflicting eligible plans, injected line-insert failure, and a simulated lost acknowledgement after commit followed by exact readback/retry.
- These tests use `createDatabase()` backed by one in-memory `bun:sqlite` connection. The test adapter's `batch()` executes statements through `sqlite.transaction(...)` synchronously on that same connection, then optionally throws to simulate a lost acknowledgement. Its `prepare().all()` is an async wrapper around synchronous SQLite reads.
- Consequently, `Promise.all` in these tests exercises deterministic same-process/same-connection interleaving and idempotency behavior. It does **not** reproduce independent Cloudflare D1 requests, separate connections, edge-region scheduling, D1 transaction isolation, or production contention. The simulated lost acknowledgement is valuable readback-path coverage, but is not a network fault injected into a live D1 service.
- Do not describe these tests as proof of production concurrency safety. Preserve the positive local evidence while keeping a separate hosted-D1 gate: isolated test database, two independent clients issuing same-key and conflicting-key writes concurrently, exact row-count/conservation/readback assertions, and captured request/job evidence. No hosted or production D1 calls were made in this review.

This is a test-evidence classification correction only. No financial policy, application behavior, schema, or migration was changed.


## 2026-11-08 — post-stockout entitlement evidence cross-check

Cross-checked the current eligibility rules against unit tests and the stockout episode migration tests.

- `tests/horizontal-referral-eligibility.test.ts` asserts the independent three-fulfilled-sale qualification threshold, continued eligibility while in stock, exactly three post-stockout entitlements (counts 0–2 accepted; count 3 rejected), and exhaustion behavior. It also checks that cancellation stock restoration does not reset an exhausted still-open episode, and that eligibility fails closed when a zero-stock merchant has no persisted episode.
- The same suite checks route-order preservation, exclusion of exhausted participants, exclusion of the executing merchant, and rejection of malformed, duplicate, unordered, or incomplete participant evidence.
- `tests/merchant-product-stockout-episodes-migration.test.ts` checks that an episode entitlement sequence cannot be reserved by two orders: the unique key on `(stockout_episode_id, entitlement_sequence)` rejects the duplicate, leaving one recorded order/sequence. It also covers explicit restock closing an episode, a subsequent depletion opening a later episode, immutable restock evidence, and migration backfill without fabricating historical entitlement events.
- `tests/stockout-referral-eligibility.test.ts` independently asserts the three-attempt route limit and the origin merchant's inability to mutate a stockout referral.

**Disposition:** the three-entitlement compensation rule and the separate three-reroute limit have distinct tests and must not be conflated. Current unit/migration evidence is materially present; it does not by itself prove that every production order writer reserves the sequence atomically under independent D1 request concurrency. Keep that integration/concurrency check as a hosted-D1 gate. No policy or implementation change was made.
