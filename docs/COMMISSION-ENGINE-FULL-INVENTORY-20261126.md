> **CURRENT POLICY AUTHORITY — 2026-12-07:** This dated technical plan/inventory is retained for implementation provenance only. The canonical new-write policy is `docs/SWENETR-CANONICAL-POLICY-BASELINE-20261127.md`; current acceptance and sequencing are controlled by `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` and `docs/COMMISSION-LAUNCH-GATE.md`. Do not treat historical branch/CI status or embedded policy summaries as current evidence.

---

> **Current policy and verification note — 2026-11-28:** The canonical commission engine follows [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md). The gate is default-OFF; OFF orders retain commercial/currency snapshots only and fulfillment is blocked. After ON, the same accepted OFF order is activated in place from its immutable commercial snapshot with complete v5 shared-payer and exact TAHAWY snapshots; no replacement order is created. The owner-confirmed new payer rule is 1.25% buyer / 1.25% seller, with exact TAHAWY precision and deterministic buyer-ceil / seller-floor integer-minor projection; historical v4 buyer-paid snapshots remain immutable. Destination allocation is 50/10/20/20: 20% vertical and 20% horizontal are independent, with no cross-transfer; verified-unclaimable shares go to Budget Surplus and unverified evidence is held. The prior CI success on head `d3d37cc08e7a5a27f4e05d68d06f78d262f1881b` is historical only. Do not reuse it as current verification; inspect the combined status of the exact PR #213 head after the latest source/documentation commit. No separate local Termux run is recorded.



# Commission Engine — Full Prior-Work Inventory
**Date:** 2026-11-26  
**Initial inventory reference:** PR #169 branch at commit 43cdfa666b48dd138e024ef73c2dc408810bbd5b. See the current-head addendum below.  
**Purpose:** Preserve prior work, establish the exact integration surface, and prevent duplicate implementations.

## Scope and counting
The repository tree contains 178 directly relevant or adjacent paths in this inventory: 19 documents, 49 source modules, 43 migrations, 63 tests and 4 scripts. The list is generated from exact paths in the inspected Git tree. It is a path inventory, not a claim that every file has passed semantic review or test execution.

## Current disposition
- Canonical new-write boundary: src/lib/commerce/commission-engine.ts.
- Reuse existing integer-minor-unit arithmetic, shared-payer snapshots, V2 destination policy, pending-vault writer, pending destination writer, currency precision snapshots, route/Association evidence and V4 independent referral planner only through a reviewed canonical call path.
- Legacy calculators/planners/writers are candidates for historical-read-only or compatibility adapters. They must not receive new v5 writes after cutover.
- Existing migrations are immutable schema history. Never delete or rewrite them as a way of retiring runtime behavior.
- Referral, Association, FX, currency registry and TAHAWY remain separate domain modules with explicit contracts; the commission engine orchestrates them without owning their internal policy.
- Tests are authored source, not evidence of passing behavior. The latest exact-head CircleCI verification is recorded in the current-head addendum below; this does not prove live D1 or production acceptance.

## Classification key
- **Core policy/engine:** commission rate, payer split, destination allocation, entitlement snapshots and launch gate.
- **Lifecycle/persistence:** order placement/fulfillment, pending vault, allocation/reserve/accrual, settlement, replay and atomic writers.
- **Adjacent financial domain:** currency precision/registry, FX, wallet/TAHAWY, Association and merchant-listed pricing.
- **Migration history:** append-only schema and data-integrity guards; preserve even when runtime policy is superseded.
- **Regression evidence:** source tests to be mapped to a canonical engine operation and acceptance stage.

## Policy and architecture documents (19)

- `docs/BUDGET-SURPLUS-CORRECTION-POLICY.md`
- `docs/BUDGET-SURPLUS-VERIFICATION-REPORT-20261120.md`
- `docs/BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md`
- `docs/COMMISSION-CURRENCY-PRECISION-SNAPSHOT-20261125.md`
- `docs/COMMISSION-ENGINE-UNIFICATION-DESIGN-20261126.md`
- `docs/COMMISSION-ENGINE-UNIFICATION-PLAN-20261126.md`
- `docs/COMMISSION-ENTITLEMENT-CORE.md`
- `docs/COMMISSION-LAUNCH-GATE.md`
- `docs/COMMISSION-PENDING-VAULT-DESIGN-20261124.md`
- `docs/COMMISSION-RATE-RETROACTIVE-RESTATEMENT-DESIGN.md`
- `docs/CURRENCY-CONVERSION-WRITE-BOUNDARY.md`
- `docs/CURRENCY-PRECISION-CONTRACT.md`
- `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md`
- `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`
- `docs/MERCHANT-LISTED-PRICE-COMMISSION-POLICY.md`
- `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`
- `docs/P1-REFERRAL-V3-PERSISTENCE-AND-SETTLEMENT-SCHEMA.md`
- `docs/REFERRAL-SETTLEMENT-EVIDENCE-INTEGRITY-GAP-20261118.md`
- `docs/TAHAWY-SWENETR-WALLET-CORE.md`

## Source modules and API coordinators (49)

- `src/lib/api/budget-surplus.functions.ts`
- `src/lib/api/commission.functions.ts`
- `src/lib/api/order-fulfillment.functions.ts`
- `src/lib/api/order.functions.ts`
- `src/lib/api/referral-settlement.functions.ts`
- `src/lib/commerce/association-fulfillment-candidate-loader.ts`
- `src/lib/commerce/association-fulfillment-plan.ts`
- `src/lib/commerce/budget-surplus-access.ts`
- `src/lib/commerce/budget-surplus-net.ts`
- `src/lib/commerce/buyer-paid-commission-pricing.ts`
- `src/lib/commerce/commission-allocated-event-writer.ts`
- `src/lib/commerce/commission-allocation-insert-plan.ts`
- `src/lib/commerce/commission-allocation.ts`
- `src/lib/commerce/commission-component-accrual-writer.ts`
- `src/lib/commerce/commission-destination-allocation-v2.ts`
- `src/lib/commerce/commission-engine.ts`
- `src/lib/commerce/commission-fulfillment-plan.ts`
- `src/lib/commerce/commission-launch-gate.ts`
- `src/lib/commerce/commission-pending-destination-ledger-writer.ts`
- `src/lib/commerce/commission-pending-referral-v4-fulfillment-evidence.ts`
- `src/lib/commerce/commission-pending-referral-v4-writer.ts`
- `src/lib/commerce/commission-pending-vault-writer.ts`
- `src/lib/commerce/commission-restatement-batch-summary.ts`
- `src/lib/commerce/commission-restatement-preview.ts`
- `src/lib/commerce/commission-tahawy.ts`
- `src/lib/commerce/currency-conversion-arithmetic.ts`
- `src/lib/commerce/currency-conversion-idempotency.ts`
- `src/lib/commerce/currency-conversion-writer.ts`
- `src/lib/commerce/currency-conversion.ts`
- `src/lib/commerce/format-merchant-listed-price.ts`
- `src/lib/commerce/fx-conversion-evidence.ts`
- `src/lib/commerce/fx-conversion-priority.ts`
- `src/lib/commerce/merchant-listed-price.ts`
- `src/lib/commerce/order-fulfillment-atomic-statement-plan.ts`
- `src/lib/commerce/order-fulfillment-transition-writer.ts`
- `src/lib/commerce/referral-commission-reserve-writer.ts`
- `src/lib/commerce/referral-settlement-audit.ts`
- `src/lib/commerce/referral-settlement-destinations.ts`
- `src/lib/commerce/referral-settlement-evidence.ts`
- `src/lib/commerce/referral-settlement-materialization-verifier.ts`
- `src/lib/commerce/referral-settlement-plan.ts`
- `src/lib/commerce/referral-settlement-writer.ts`
- `src/lib/commerce/referral-v3-fulfillment-settlement.ts`
- `src/lib/commerce/referral-v3-settlement-persistence-payload.ts`
- `src/lib/commerce/referral-v3-settlement-plan.ts`
- `src/lib/commerce/referral-v3-settlement-writer.ts`
- `src/lib/commerce/referral-v3-tahawy-only-settlement-writer.ts`
- `src/lib/commerce/referral-v4-settlement-plan.ts`
- `src/lib/commerce/tahawy-fx-conversion.ts`

## Database migrations (43)

- `migrations/0008_commission_order_consistency.sql`
- `migrations/0014_commission_reserve_terminal_states.sql`
- `migrations/0015_commission_reserve_initial_status_guard.sql`
- `migrations/0016_commission_reserve_split_cap.sql`
- `migrations/0017_commission_rounding_reserve_fail_closed.sql`
- `migrations/0028_included_price_commission_basis.sql`
- `migrations/0029_commission_reserve_reversal_guard.sql`
- `migrations/0033_commission_reserve_identity_immutable.sql`
- `migrations/0034_commission_allocation_financial_facts_immutable.sql`
- `migrations/0035_commission_allocation_identity_immutable.sql`
- `migrations/0036_commission_reserve_id_immutable.sql`
- `migrations/0040_commission_reserve_terminal_status_immutable.sql`
- `migrations/0041_commission_reserve_reason_bucket_consistency.sql`
- `migrations/0043_commission_allocation_split_rule.sql`
- `migrations/0044_commission_allocation_terminal_status_immutable.sql`
- `migrations/0045_commission_allocation_initial_status_guard.sql`
- `migrations/0046_commission_allocation_reconciliation_guard.sql`
- `migrations/0047_commission_reserve_positive_amount.sql`
- `migrations/0061_commission_basis_matches_merchant_sale_total.sql`
- `migrations/0063_budget_surplus_unearned_commission.sql`
- `migrations/0064_fixed_commission_components_and_referral_ledgers.sql`
- `migrations/0065_versioned_commission_split_guard.sql`
- `migrations/0082_commission_reserve_exact_safe_integer.sql`
- `migrations/0083_commission_allocation_exact_safe_integers.sql`
- `migrations/0089_commission_referral_components_immutable.sql`
- `migrations/0090_commission_reserve_update_exact_safe_integer.sql`
- `migrations/0132_referral_reward_attribution_immutable_after_settlement.sql`
- `migrations/0133_versioned_commission_rate_rebuild.sql`
- `migrations/0134_commission_rate_restatement_preview.sql`
- `migrations/0153_buyer_paid_commission_order_snapshot.sql`
- `migrations/0154_commission_allocation_order_snapshot_guard.sql`
- `migrations/0156_commission_referral_channel_rule_version_immutable.sql`
- `migrations/0167_referral_v3_settlement_plan_ledger.sql`
- `migrations/0180_tahawy_only_referral_settlement_and_claims.sql`
- `migrations/0262_referral_v3_settlement_preparer_audit.sql`
- `migrations/0278_shared_commission_payer_split.sql`
- `migrations/0279_commission_pending_vault_and_gate_independent_snapshots.sql`
- `migrations/0280_commission_destination_policy_snapshot.sql`
- `migrations/0281_pending_destination_and_budget_surplus_ledgers.sql`
- `migrations/0282_currency_definition_precision_snapshots.sql`
- `migrations/0283_all_orders_require_approved_currency_snapshot.sql`
- `migrations/0284_currency_registry_current_version_and_lifecycle.sql`
- `migrations/0285_referral_v4_pending_currency_plans.sql`

## Tests and verification scripts (67)

- `tests/association-fulfillment-candidate-loader.test.ts`
- `tests/budget-surplus-access.test.ts`
- `tests/budget-surplus-ledger.test.ts`
- `tests/budget-surplus-linked-corrections.test.ts`
- `tests/budget-surplus-net.test.ts`
- `tests/buyer-paid-commission-order-snapshot-migration.test.ts`
- `tests/buyer-paid-commission-pricing.test.ts`
- `tests/commission-allocation.test.ts`
- `tests/commission-basis-invariants.test.ts`
- `tests/commission-destination-allocation-v2.test.ts`
- `tests/commission-destination-snapshot-migration.test.ts`
- `tests/commission-engine-integration-contract.test.ts`
- `tests/commission-engine.test.ts`
- `tests/commission-fixed-split-v2.test.ts`
- `tests/commission-launch-gate.test.ts`
- `tests/commission-pending-destination-ledger-writer.test.ts`
- `tests/commission-pending-referral-v4-atomic-integration.test.ts`
- `tests/commission-pending-referral-v4-writer.test.ts`
- `tests/commission-pending-vault-contract.test.ts`
- `tests/commission-policy-ui-copy.test.ts`
- `tests/commission-rate-restatement-preview.test.ts`
- `tests/commission-rate-version-migration.test.ts`
- `tests/commission-reserve-terminal-states.test.ts`
- `tests/commission-restatement-batch-summary.test.ts`
- `tests/commission-restatement-preview.test.ts`
- `tests/commission-tahawy.test.ts`
- `tests/currency-conversion-arithmetic.test.ts`
- `tests/currency-conversion-idempotency-sqlite.test.ts`
- `tests/currency-conversion-idempotency.test.ts`
- `tests/currency-conversion-write-guard-migration.test.ts`
- `tests/currency-conversion-writer.test.ts`
- `tests/currency-conversion.test.ts`
- `tests/currency-definition-precision-migration.test.ts`
- `tests/currency-precision-runtime-cases.test.ts`
- `tests/currency-precision-source-comparison.test.ts`
- `tests/currency-registry-lifecycle-migration.test.ts`
- `tests/format-merchant-listed-price.test.ts`
- `tests/fx-conversion-evidence.test.ts`
- `tests/fx-conversion-priority.test.ts`
- `tests/included-price-commission-basis-migration.test.ts`
- `tests/included-price-commission-contract.test.ts`
- `tests/merchant-listed-price.test.ts`
- `tests/order-fulfillment-atomic-statement-plan.test.ts`
- `tests/order-fulfillment-idempotency.test.ts`
- `tests/product-currency-registry-contract.test.ts`
- `tests/referral-distribution-settlement-snapshot-migration.test.ts`
- `tests/referral-settlement-ancestry-policy-dispatch.test.ts`
- `tests/referral-settlement-audit.test.ts`
- `tests/referral-settlement-destinations.test.ts`
- `tests/referral-settlement-evidence.test.ts`
- `tests/referral-settlement-materialization-verifier.test.ts`
- `tests/referral-settlement-plan.test.ts`
- `tests/referral-settlement-populated-upgrade.test.ts`
- `tests/referral-v3-fulfillment-settlement-sqlite.integration.test.ts`
- `tests/referral-v3-fulfillment-settlement.test.ts`
- `tests/referral-v3-owner-settlement-api-boundary.test.ts`
- `tests/referral-v3-owner-settlement-ui-boundary.test.ts`
- `tests/referral-v3-settlement-persistence-payload.test.ts`
- `tests/referral-v3-settlement-plan.test.ts`
- `tests/referral-v3-settlement-writer.test.ts`
- `tests/referral-v3-tahawy-only-settlement.test.ts`
- `tests/referral-v4-independent-settlement-plan.test.ts`
- `tests/tahawy-fx-conversion.test.ts`
- `scripts/check-currency-precision-runtime.mjs`
- `scripts/compare-currency-precision.mjs`
- `scripts/currency-precision-runtime-cases.mjs`
- `scripts/currency-precision-worker-probe.mjs`

## Required file-by-file follow-up
1. Trace every API coordinator import and new-write path to the canonical engine.
2. Map each pure planner and writer to one engine operation and remove duplicate policy calculation only after equivalent test coverage exists.
3. Separate historical readers from new-write adapters. Do not change historical snapshot validation to pretend old records were created under the current policy.
4. Map each migration to its owning tables, triggers, indexes, immutable facts and successor migration requirements.
5. Map each test to a requirement and mark it authored/unrun, executed/pass, or executed/fail with exact commit SHA.
6. Add explicit retirement assertions so new v5 order and fulfillment paths cannot import superseded engines.

## Known incomplete areas
- Exactly-once promotion from pending vault to posted destination ledgers is not complete.
- Posted destination snapshot schema and all-component atomic Budget Surplus cash ledger/reconciliation remain incomplete.
- V4 referral evidence/enrollment/settlement persistence and promotion orchestration remain incomplete.
- Commission refund and wallet withdrawal/conversion orchestration is not yet composed into the unified engine.
- Conflicting policy answers 9/10, 26/27, 46/47 and unanswered 70 remain fail-closed items.
- Full migration compatibility, populated D1 upgrade, concurrency, replay, interruption and reversal acceptance are not proven.

## Preservation rule
Reuse completed, compatible implementation rather than duplicating it. Retire old behavior by removing new-write call sites and marking source superseded; retain immutable snapshots, applied migration lineage, ledger rows, audit evidence and historical readers. Physical source deletion is a separate cleanup step only after zero active callers and verified replacement coverage.

## Current-head integration addendum — 2026-11-26

**Verified head:** `d196ecc035ada3d1d12d913f935899d35ac32247` on `fix/shared-commission-payer-split-20261124`.

- CircleCI `ci/circleci: verify` = success for this exact head: https://app.circleci.com/workflow/c9d02f0c-1922-42e4-927d-f89b75d8b353/job/42835a9a-cdc9-4df2-a6e6-89bb07c04bac.
- Migration 0286 introduces `commission_ledger_entries` as the canonical append-only journal for pending commission holds, buyer/seller payer-share memo entries and V2 destination entitlement memo entries.
- The owner Budget Surplus read API now exposes canonical journal rows and grouped counts, preserving currency-minor and TAHAWY unit domains. The developer owner view labels this journal as authoritative and the older pending-surplus rows as compatibility projections, explicitly preventing double-counting.
- V5 fulfillment uses the split vault-anchor and destination-statement builders with the order fulfillment transition between them. The combined builder remains only as a deprecated compatibility surface; the active V5 fulfillment coordinator does not call it.
- Stale source-contract tests were aligned with the canonical engine imports, order snapshot builder and split fulfillment sequence.
- Remaining incomplete areas are unchanged: exactly-once promotion after verified receipt, posted-ledger settlement and payout integration, full legacy-ledger projection, TAHAWY source-pool integration, refunds/wallet integration, policy conflicts 9/10, 26/27, 46/47 and unanswered 70, populated D1/concurrency/replay/interruption acceptance.
- PR #169 remains Draft/open/unmerged and GitHub reports mergeable=false. No live D1 migration, deployment, collection, payout, reserve release, settlement or real-money operation was performed.
