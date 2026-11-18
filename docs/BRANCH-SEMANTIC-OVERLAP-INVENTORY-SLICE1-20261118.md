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
