# Archived Termux Issue #200 integrated acceptance review — historical evidence

> **Historical execution evidence only.** This report records the exact Termux Issue #200 execution on SHA `d2c9534158b256efd161d23aa84d41c05bc02a0c`. Its failure applies only to that tested revision; it is not a result for the current integration branch, the corrected fixtures, or the current DroidRunner run. Current architecture mapping is [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](../SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md), and current policy authority is [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](../SWENETR-CANONICAL-POLICY-BASELINE-20261127.md).

---
# Termux Issue #200 — Integrated Acceptance Review (2026-11-27)

> **Historical acceptance evidence — 2026-12-03:** This report records the exact Termux Issue #200 execution on SHA `d2c9534158b256efd161d23aa84d41c05bc02a0c`; its failure is immutable and applies only to that tested revision. It is not current PR #218 status, not a current rerun, and not authority to mark any later revision accepted. Current Termux Issue #215 has no runner result. CircleCI, local SQLite/D1 and hosted D1 evidence are separate. Current architecture and policy authority are [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](../SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) and [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](../SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md).


**Status: BLOCKING / NOT ACCEPTED.** This record consolidates the full-suite result into the active SWENETR review. Closing the runner issue records completion of the execution job only; it does not mean the test suite passed.

## Exact execution evidence

- Repository: `ismaileltahawy2/SWENETR`
- Tested branch: `fix/shared-commission-payer-split-20261124`
- Tested commit: `d2c9534158b256efd161d23aa84d41c05bc02a0c`
- Runner issue: [#200](https://github.com/ismaileltahawy2/SWENETR/issues/200)
- Runner result comment: [SWENETR_TERMUX_RESULT](https://github.com/ismaileltahawy2/SWENETR/issues/200#issuecomment-7209800236)
- Command task: full `bun test` suite
- Result: exit code 1; 1,667 passed; 360 failed; 2,027 tests across 230 files; 631,429 assertions.

This result applies only to the exact source SHA above. It is not a result for PR #201's documentation branch or any later source commit.

## Confirmed fixture/schema mismatch

The runner output directly shows repeated failures in `tests/tahawy-aggregation-context-integrity.test.ts`. Its `seedReferralEntitlement` helper inserts an EGP product using only `id, owner_id, title, price_minor, currency, stock`; it does not provide `currency_minor_unit_precision` or `currency_definition_version_id`, and it does not seed an approved current registry pointer.

The migration chain establishes:
- `0282_currency_definition_precision_snapshots.sql` inserts the EGP definition as `source_verified_pending_owner_approval`, not approved.
- `0284_currency_registry_current_version_and_lifecycle.sql` permits product creation only when the currency points to a current, active, owner-approved immutable definition.
- The resulting SQLite error in the runner output is: `product currency must use the current approved immutable registry definition`.

**Required correction:** repair the test fixture to seed a complete owner-approved EGP definition and matching active registry event/pointer, then insert products with the exact precision and definition-version snapshot. Do not weaken or bypass the production currency guards, and do not mark the bootstrap EGP definition approved merely to make tests pass.

The 12 TAHAWY source-precision test cases shown in the failure output are downstream of this shared fixture setup failure; one later case also times out after the repeated setup failures.

## Remaining failure inventory

The runner's final failure list spans these independently reviewable areas:

1. Persistent agent task runtime, effect reconciliation, cancellation and reviewer snapshots (migrations 0186 and 0208).
2. Workload credential envelope provisioning and bearer verification.
3. TAHAWY Association context/identity holds, pool caps, compensation and Budget Surplus guards.
4. Commission payer snapshots, order placement, fulfillment guards, pending-vault anchors and destination persistence.
5. Currency registry, currency conversion, display preference and immutable precision snapshots.
6. Stockout route episodes, merchant eligibility, notification ordering, journey hops and route-bound order intent.
7. Referral V2/V3/V4 evidence, settlement plans, replay compatibility, reserve reclassification and independent pool conservation.
8. Legacy commission allocation, historical split/version guards, cancellation, idempotency, stock and order snapshot immutability.

The runner output is a tail, not a complete per-test diagnostic bundle: outside the repeated currency fixture exception, it mostly provides failing test names and timeout annotations rather than the first assertion/SQLite error for each test. Therefore these groups are an inventory, not a claim that one cause explains all 360 failures. The remaining failures must be reproduced and classified by exact test file and first underlying error before changes are selected.

## Policy-sensitive review boundaries

- New order creation on this source branch stores `REFERRAL_DISTRIBUTION_POLICY_V2`; the current fulfillment path builds and commits the pending V4 referral plan inside the atomic fulfillment batch.
- `src/lib/api/order.functions.ts` writes `REFERRAL_DISTRIBUTION_POLICY_V2` and `COMMISSION_DESTINATION_POLICY_V2` into each newly created order snapshot on this branch.
- `src/lib/api/order-fulfillment.functions.ts` constructs `buildCommissionReferralV4PendingPlan` from the immutable destination plan and V4 fulfillment evidence, appends its statements to the same atomic D1 batch, and checks the V4 commit sentinel before returning success. Its legacy V1/V2 resolver is confined to the already-fulfilled replay-verification path.
- `commission-fulfillment-plan.ts` still exposes a V1/V2 resolver dispatch, including V1 historical channel-transfer semantics. It is not imported by the current order-fulfillment handler; retain it only for explicitly versioned compatibility callers and do not route new writes through it.
- `referral-settlement.functions.ts` exposes owner-only V3 preparation, but `guardLegacyReferralSettlementPolicy` rejects the canonical V5 commission policy and any order with a non-null destination-policy snapshot before the V3 writer can run. The V3 settlement orchestrator also requires an enrollment with the exact historical `referral-channel-v3-sole-available-mechanism-transfer` policy version.
- `referral-v3-fulfillment-batch-plan.ts` remains explicitly opt-in and is not imported by the current order-fulfillment handler; V3 evidence readers used for replay/preflight do not by themselves activate V3 transfer settlement.
- Preserve historical V1/V3 records and replay semantics. New writes must remain on the current independent vertical/horizontal V4 policy; never cross-transfer a pool between mechanisms.
- Existing tests that assert historical 50/20/20/10 snapshots or V3 cross-mechanism transfer are valid only when explicitly scoped to those historical versioned records. Tests for new writes must assert the current canonical policy.

## Acceptance gate

Task #200 is accepted only after:
1. The currency fixture defect is repaired without relaxing production guards.
2. Every remaining failure from the 360-failure run is classified against its first underlying diagnostic and corrected at its actual root cause; historical replay assertions remain intact.
3. One full Termux suite passes on a new exact source SHA, with runner output tied to that SHA.
4. Exact-head CI and the required Worker/D1 migration/replay checks are independently green; skipped or disabled checks are not success.

No code, migration, ledger, payout, reserve release, production D1 activation, deployment or merge is authorized by this review record.


## 2026-11-28 follow-up — corrected runner request and launch-gate conflict

- Termux Issue #206 was claimed by the authorized runner but rejected before test execution: exit code 2, diagnostic `RUNNER REJECTED JOB: Issue body must contain only the documented JSON job object.`. This is a runner request-format rejection, not a Bun test result and not a source-code failure.
- A corrected retry was created as Issue #208 with only the documented JSON job object, targeting the exact PR #202 SHA `78676ad8df7c482c28b3b10356ffc28fcb71c8d8`. At this documentation update, no claim or test result is available. Do not report a pass until the runner returns exit 0 for this exact SHA.
- The original Issue #200 failure (1,667 passed / 360 failed on `d2c9534`) and Issue #203 failure (1,663 passed / 364 failed on `0f707a9`) remain separate immutable results. Issue #206 is not a test-suite failure because the runner rejected its malformed request before execution.
- A separate policy blocker was confirmed: PR #202 exact head `78676ad` unconditionally sets `commissionSnapshotRequired=1`, and migration 0296 requires an exact TAHAWY payer snapshot for every new idempotent insert. This violates Issue #79's default-closed commission launch gate. The finding was added to Issue #207. The correction must be forward-only; do not edit migration 0296 or weaken the snapshotless-order fulfillment guard.
- PR #202's CircleCI success remains hosted CI evidence only. No Termux success, populated/hosted D1 acceptance, funded settlement, production migration, payout, deployment or merge is claimed.
