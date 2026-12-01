# SWENETR — Semantic Branch Overlap Inventory, Slice 1

**Date:** 2026-11-18  
**Repository:** `ismaileltahawy2/SWENETR`  
**Refs compared:** `main` and `docs/core-architecture-boundary-map-20261114`  
**Method:** exact-path GitHub file reads and source/test declaration inspection. No branch mutation or test execution.

## 1. Commerce API surface

| Ref | Blob SHA | Bytes | Exported server functions observed |
|---|---|---:|---:|
| `main` | `dd37b744eea043724a91ccf9cfbbff91d38e6e98` | 17,192 | 13 |
| Architecture | `2d787526d320582e9b404977b825fc8c76ab94d2` | 191,968 | 36 |

The 13 exports on `main` are account registration/login/logout/read, product list/create/delete, public merchant list, order placement, merchant dashboard, order status update, public message submission, and public stats.

The architecture ref retains these core functions and adds observed paths for public stockout route options, merchant restock, customer order/timeline reads, AI commerce read and supplier prepare, reporting conversion, canonical-product review, owner Budget Surplus/project-share controls, TAHAWY aggregation choice/status, stockout referral creation/candidate/listing, notifications, fulfilled-referral reserve settlement, and AI task approval/inbox/audit/results.

**Risk: critical.** This is not a safe whole-file transfer. The architecture file imports additional domain read models and server-side workflows; the two versions must be reconciled by endpoint/domain, preserving authentication, tenant scoping, idempotency, financial boundaries, and existing response contracts. The larger byte count is not itself proof of correctness.

## 2. Referral settlement planner

| Ref | Blob SHA | Bytes | Public types observed |
|---|---|---:|---|
| `main` | `80db334d94dca4933439c4ebd7feee385cc4efde` | 4,997 | `ReferralSurplusReason`, `ReferralSettlementPlanInput`, `ReferralSettlementPlan` |
| Architecture | `a9d73aa8ea2790adbcf84841f02a460dd1371f24` | 11,516 | Same plus `VerifiedMerchantReferralAncestry`, `MerchantTreePathAllocation`, `TreeBeneficiaryPathContribution`, `TreeBeneficiaryAggregate` |

The architecture planner explicitly documents that customer accounts cannot receive referral commission and retains compatibility projections with zero customer share/empty customer rewards. It models independently verified merchant ancestry per distinct horizontal-route merchant and aggregates contributions by beneficiary path.

The `main` planner input exposes a verified eligible merchant ID list, but does not expose the additional merchant ancestry/path allocation types found in the architecture version.

**Risk: critical.** The planner represents financial attribution. Preserve the owner-approved policy: customer referral rewards are excluded; registration-code vertical referral and merchant-only horizontal transaction referral are distinct attribution paths; executor merchant is excluded from horizontal referral rewards; absent eligible paths route their relevant pool to the correct surplus reason. No code transfer is authorized by this inventory.

## 3. Planner regression tests

| Ref | Blob SHA | Bytes | Test cases observed |
|---|---|---:|---:|
| `main` | `8f674000ec95943fc7f4594d8c6bcbd14438cab1` | 3,678 | 4 |
| Architecture | `012532bfb0f55dbc41eb0122b24d123089bf86d2` | 15,686 | 16 |

Both versions cover pool conservation, missing beneficiaries/surplus, attribution failure/remainder separation, and malformed/unsafe/duplicate input rejection. The architecture tests additionally cover exhausted horizontal cohorts, 53 persisted beneficiary positions and depth ceiling, small-pool conservation, executor exclusion, no-customer-beneficiary rules, seller-only ancestry, absent ancestry, equal fallback across active merchant ancestries, and independent attribution of the same referrer across multiple merchant paths.

**Risk: critical.** A planner integration is incomplete unless its corresponding test contract is reconciled. Test presence is not test execution evidence.

## 4. Migration and local-D1 acceptance boundary

The architecture ref contains `migrations/0207_ai_execution_plan_capability_registry_parity.sql` (blob `674ef0b3585daa54a4080096b6e8a272a57ba4f5`, 5,449 bytes) and `scripts/test-d1-local.sh` (blob `ced47390ed5124c38264e11ddf74e9b4a03df1f5`, 24,394 bytes). The reviewed register says the migration repairs both execution-plan SQL capability allowlists and has in-memory clean/upgrade tests, but Wrangler local D1 execution and exact-head CI remain acceptance gates.

The migration path is not yet reconciled against `main` in this slice. Do not copy migration files across refs or infer migration order from numeric prefix alone. Before any schema integration, compare the complete filename sequence, duplicate prefixes, trigger dependencies, migration-runner ordering and both refs' bootstrap tests.

## 5. Domain ownership and next slice

| Domain | Current evidence-based disposition | Next required inspection |
|---|---|---|
| Commerce API | Architecture ref has materially broader endpoint surface; no whole-file replacement | Endpoint-by-endpoint auth/tenant/contract diff, grouped by domain |
| Referral settlement | Architecture ref has richer merchant ancestry/path attribution and stronger tests | Compare exact planner behavior and the actual SQL writer/ledger call sites on both refs |
| Migrations | Architecture ref has forward-only 0207 repair; D1 execution unverified | Full migration inventory and test bootstrap comparison across refs |
| AI task/policy | Architecture ref contains read/prepare and task review paths; V2 delegation remains non-dispatchable | Resolve immutable policy-release semantics across task factory, authorization, plan, manifest and capability registry |
| CI/adaptation | Prior compare evidence shows materially different workflows/checks | Compare command inventory and branch/PR triggers; do not remove checks by file replacement |
| Routes/UI | Prior inventory shows materially broader merchant stockout/dashboard journeys on architecture ref | Trace each route to its server contract and authorization tests |

## 6. Disposition

This is a source-backed discovery artifact, not a merge recommendation. No source, test, migration, database, branch topology, financial behavior, deployment, or public access was changed. No tests were executed. Continue the next semantic slice with the commerce API's endpoint groups and the referral writer/ledger call graph; keep all financial attribution differences blocked from automatic transfer.


## 7. Referral reserve writer and transactional test coverage — follow-up

The architecture branch contains `src/lib/commerce/referral-settlement-writer.ts` (blob `6e44d764b20c11b3fa6ba58dcdfed209bbb009e3`, 33,068 bytes) exporting `settleHeldReferralReserve`. Its observed dependencies include `executeD1BatchWithReadback`, verified attribution loading, and bulk settlement SQL construction. The writer's full control flow still requires a focused line-by-line review before any behavior is called accepted.

The SQLite writer test comparison is materially different:

| Ref | Blob SHA | Bytes | Named test cases observed |
|---|---|---:|---:|
| `main` | `7462952983aaef8028e3a3d7a2e145a4b485e2ce` | 7,919 | 4 |
| Architecture | `763fe1370ace3d3b0ea0c214e2dd1e16f208ad9e` | 25,866 | 10 |

Both observed suites cover atomic settlement to private Budget Surplus, same-key idempotency, rollback after a final audit insert failure, lost-ack readback, and rejection of non-merchant/non-owner actors. Architecture-only named cases additionally cover a confirmed pre-commit race and attribution rebuild, concurrent same-allocation attempts, reward-insert rollback, merchant-ancestry-only vertical rewards (customer ancestry ignored), full 53-beneficiary path materialization, and rejection at 54 beneficiaries.

**Risk: critical.** These are writer/ledger correctness controls, not cosmetic test differences. Any selective integration must preserve atomic conservation, stable idempotency, exact readback after ambiguous acknowledgement, actor/ownership authorization, race handling, and all-or-nothing reward projection. No test was run in this review.

An exact-ref follow-up resolved this observation: at main HEAD `bd7f6a834b3f740dc40969461a0b5c6925824135`, the writer SQLite test exists and imports `src/lib/commerce/referral-settlement-writer.ts`, but that source path returns NOT_FOUND at the same SHA. This is a confirmed test/source path mismatch at the inspected main HEAD; it is not a CI result. Full resolution and coupled integration implications are recorded in `docs/REFERRAL-RESERVE-SETTLEMENT-WRITER-VERTICAL-REVIEW-20261118.md`.

## 8. Updated next slice

1. Inspect the full architecture writer and its SQL builder/attribution loader as one vertical path, including every statement, guard, retry branch, and post-commit readback.
2. Resolve the main-ref writer path observation against its exact branch HEAD and compare its writer implementation and migration dependencies if present.
3. Map the writer's source tables, reserve states, destination ledgers, audit rows, and rollback constraints to migration definitions on both refs.
4. Only then prepare a per-invariant transfer map. No code or financial behavior transfer is authorized by this inventory.


## 9. Referral reserve settlement writer — completed source review — 2026-11-18

The focused review is recorded in `docs/REFERRAL-RESERVE-SETTLEMENT-WRITER-VERTICAL-REVIEW-20261118.md`. It covers the 710-line writer, verified attribution resolver, snapshot/planner, closed bulk SQL builder, D1 readback helper, all ten named SQLite writer cases, and the migration guards governing reclassification, audit, path contributions, route-role evidence, horizontal entitlements and payout disablement.

The writer uses one atomic D1 batch for the settlement header, reserve reclassifications, held reward/surplus destinations, path/route evidence, actor audit, and final preparing-to-committed transition. Exact primary readback is required after ambiguous acknowledgement; retry rebuild is allowed only after a successful primary read confirms no settlement header. Reserve status remains `reserved`; the balance is fully reclassified to held destinations and is not paid out. Fulfillment and referral settlement are separate stages; failed referral settlement remains explicitly pending for retry.

**Main-ref resolution:** compare identifies exact main HEAD `bd7f6a834b3f740dc40969461a0b5c6925824135`. At that SHA, the four-case writer SQLite test exists and imports `src/lib/commerce/referral-settlement-writer.ts`, but the imported source path is NOT_FOUND. This is a confirmed source/test path mismatch at the inspected main HEAD, not a CI result. The architecture branch contains the writer and ten named cases. Do not transfer the writer alone; it depends on a coupled helper/migration/trigger/test vertical slice.

P0 remains: reconcile duplicate migration numeric prefixes and real Wrangler/D1 ordering; verify all callers use first-primary and server-authenticated merchant identity; run the SQLite/Bun suite, typecheck/build, Wrangler local D1 clean/replay/upgrade and exact-head CI; close adversarial cross-allocation entitlement-cap and trigger-drift cases. No tests or migrations were executed in this review; no code, financial behavior, database or branch topology changed.


## 10. Migration-order review follow-up — 2026-11-18

The current branch migration directory was enumerated directly and contains 214 SQL files through 0207. The old filename catalog is historical (its table ends at 0202 and its original summary predates 0207). Nine duplicate-prefix groups were inspected; the only same-name DDL collision found is the intermediate 0118 notification trigger collision, explicitly repaired by 0119. Other reviewed same-prefix pairs define distinct DDL object names.

The SQLite fixture sorts full filenames. The local D1 test script delegates application to Wrangler with `--local`, applies twice and checks the ledger, but has no explicit isolated fresh-state/reset mechanism. Thus actual Wrangler order/ledger, clean replay and upgrade remain unverified. The 0207 AI capability-registry parity migration has focused source tests for upgrade, registry parity and SQL boundary acceptance, but these tests were not run. Full evidence: `docs/MIGRATION-ORDER-AND-DUPLICATE-PREFIX-AUDIT-20261118.md`.


## Exact-main writer path mismatch resolved — 2026-11-18

The earlier `NOT_FOUND` was rechecked against exact main HEAD `bd7f6a834b3f740dc40969461a0b5c6925824135` using its complete, non-truncated Git tree. Under `src/lib/commerce/`, main contains `referral-settlement-plan.ts` only among the writer/settlement implementation paths; `referral-settlement-writer.ts` is absent. The same exact main tree contains `tests/referral-settlement-writer-sqlite.test.ts` (blob `7462952983aaef8028e3a3d7a2e145a4b485e2ce`), whose first imports include `settleHeldReferralReserve` from the absent `../src/lib/commerce/referral-settlement-writer` path. Main `package.json` defines `"test": "bun test tests/*.test.ts"`, so this test is within the configured test glob.

This resolves the previous uncertainty: at that exact main SHA, a checked-in test imports a source module absent from the full repository tree. Static evidence predicts module-resolution failure when that test is run, but no Bun test was executed and no actual CI failure is claimed. The architecture branch's writer is a coupled vertical slice; do not copy a single source file to main without the associated attribution, SQL, readback, migration and test dependency mapping.
