# SWENETR — P0-A Schema-to-UI Inventory (Initial Evidence Pass)

**Date:** 2026-10-27  
**Branch reviewed:** `fix/commission-reserve-terminal-states`  
**Branch head observed before this document:** `c361f51eab1366db43cfc78c514ecff3226fb2d9`  
**Status:** Initial repository-source inventory; not an end-to-end acceptance report.  
**Scope:** Record the visible schema → server/service → ledger/helper → test/UI evidence, identify confirmed gaps, and preserve the dependency order. No production data or deployment changes.

## 1. Confirmed source-of-truth layers

| Domain | Schema/migrations observed | Server/helper observed | Tests observed | Evidence status / gap |
|---|---|---|---|---|
| Commerce orders, stock, immutable snapshots | `0002_commerce_core.sql`, `0009_order_snapshot_integrity.sql`, `0010_order_state_machine.sql`, `0060_order_request_idempotency.sql`, `0061_commission_basis_matches_merchant_sale_total.sql`, `0062_order_snapshot_immutable.sql`, `0098_order_snapshot_guard_exception.sql` | `src/lib/api/commerce.functions.ts` includes `placeOrder`; `src/lib/commerce/merchant-listed-price.ts` and `included-price.ts` | `order-placement-stock-claim.test.ts`, `order-stock-concurrency.test.ts`, `order-fulfillment-idempotency.test.ts`, `commission-basis-invariants.test.ts` | Schema and focused tests exist. Must still prove clean full migration chain plus disposable local Worker/D1 behavior and concurrent order/cancel/fulfillment races. |
| Commission calculation and component ledgers | `0043_commission_allocation_split_rule.sql`, `0064_fixed_commission_components_and_referral_ledgers.sql`, `0065_versioned_commission_split_guard.sql`, `0067_referral_component_caps.sql`, `0103_referral_rewards_share_pool_conservation.sql`, `0104_budget_surplus_referral_share_conservation.sql` | `src/lib/commerce/commission-allocation.ts`, `commission-tahawy.ts`, `referral-distribution.ts`; server imports both legacy and fixed split helpers | `commission-allocation.test.ts`, `commission-fixed-split-v2.test.ts`, `commission-reserve-terminal-states.test.ts`, `budget-surplus-ledger.test.ts`, `commerce-ledger-sqlite.test.ts` | Both legacy 50/40/10 compatibility and authoritative 50/20/20/10 paths exist. The helper explicitly says legacy remains until consumers migrate atomically; verify every live call site and persisted schema path before removing compatibility. |
| Budget Surplus | `0063_budget_surplus_unearned_commission.sql`, `0081_budget_surplus_exact_safe_integer.sql`, `0104_budget_surplus_referral_share_conservation.sql` | `src/lib/commerce/budget-surplus-access.ts`; `commerce.functions.ts` imports owner-access guard | `budget-surplus-access.test.ts`, `budget-surplus-ledger.test.ts` | Owner-only helper and ledger tests exist. Still require server-route authorization proof and confirmation that no client/UI path leaks entries. |
| TAHAWY source accrual and aggregation | `0068_exact_tahawy_component_accrual_ledger.sql`, `0069_association_reward_tahawy_ledger.sql`, `0072_tahawy_aggregation_book.sql`, `0074_tahawy_aggregation_fx_snapshot_consistency.sql`, `0075_tahawy_aggregation_source_owner_guard.sql`, `0077_tahawy_aggregation_active_source_guard.sql`, `0079_tahawy_source_reversal_requires_compensation.sql`, `0080_tahawy_source_terminal_states_immutable.sql`, `0116_tahawy_aggregation_source_reservation.sql`, `0117_tahawy_claim_requires_fulfilled_order.sql`, `0119_tahawy_aggregation_source_amount_required.sql` | `src/lib/commerce/commission-tahawy.ts`, `tahawy-aggregation.ts`, `tahawy-fx-conversion.ts`, `tahawy-units.ts`; API imports currency-context summarization | `commission-tahawy.test.ts`, `tahawy-aggregation-book.test.ts`, `tahawy-aggregation-context-integrity.test.ts`, `tahawy-currency-context-reversals.test.ts`, `tahawy-fx-conversion.test.ts` | Schema and arithmetic/test coverage exist. The aggregation helper explicitly does not issue, settle, value, or authorize routes. Runtime end-to-end source ownership, atomic claim choices, and compensation remain to be proven. |
| Product identity, stockout rerouting, Association | `0049_association_reward_eligibility_database_guard.sql`, `0108_stockout_referral_routes.sql`, `0114_stockout_referral_notifications.sql` | `canonical-product-identity.ts`, `stockout-referral-eligibility.ts`, `commerce.functions.ts` product creation path | `stockout-referral-eligibility.test.ts`, `stockout-referral-routes-migration.test.ts`, Association ledger and TAHAWY pool tests | Pure exact-match/eligibility guards and migration tests exist. Do not infer durable reroute orchestration, notification delivery, or complete server-side eligibility from helper tests alone. |
| Identity/session/security | Commerce API contains account registration/login/logout, session cookie handling, rate limiting and role checks; `.circleci/config.yml` defines lint/typecheck/tests/security transport checks | `src/lib/api/commerce.functions.ts` | `commerce-security.test.ts` and targeted account/referral tests exist in repository | Must verify current CI and perform endpoint-level authorization, CSRF/origin, tenant isolation, and local Worker/D1 integration. Static review is not a security sign-off. |
| User interface / owner control center | UI source exists in repository; this pass did not yet trace each screen to a live server contract | Not fully mapped in this pass | UI/contract checks are configured in `package.json` and CircleCI | **Unverified.** Do not call finance dashboards, owner controls, wallets, or stockout screens operational without a traced route, server authorization, data contract, and interaction test. |

## 2. Confirmed policy and compatibility notes

- Current approved new commission split is **50% project / 20% registration-referral tree / 20% transaction referral / 10% Association**. Older 50/40/10 code and tests are labeled compatibility/history; do not change them independently of all call sites, migrations, and tests.
- The project-share owner exception is policy metadata only; it does not authorize money movement or change the commission formula.
- TAHAWY source currency and minor-unit precision must remain partitioned; nominal amounts from different currencies must not be summed without an approved timestamped FX basis.
- No SWENETR buying/selling, issuance, redemption, payout, or settlement is authorized by the existence of schema or pure helper functions.
- Budget Surplus remains separate from the TAHAWY aggregation book, wallets, Association, and referral ledgers.
- The historical first project milestone remains **2026-10-01 — birth of the idea and choosing the name**.

## 3. Immediate dependency-ordered gaps

1. **P0: CI evidence.** Current branch head observed at the start of this inventory is `c361f51eab1366db43cfc78c514ecff3226fb2d9`. GitHub Actions API results are not evidence of the latest CircleCI result for this branch. Check the exact CircleCI run/commit before declaring status; no inferred failure cause.
2. **P0: Migration and runtime proof.** Run the full ordered migration chain on a disposable local database, then local Worker/D1 tests. Record exact command, commit, and result.
3. **P0: Security and transaction proof.** Verify authorization, ownership scoping, idempotency, concurrency, rollback, and terminal-state invariants through the actual server/database path.
4. **P1: Commission call-site reconciliation.** Enumerate every use of legacy and v2 allocation helpers, persisted allocation schema, referral component writers, and reads before any compatibility migration.
5. **P0-A remaining: UI trace.** Map each wallet, ledger, owner-only Budget Surplus, merchant product/order, and stockout control to its server function, authorization check, schema source, and tests.

## 4. Evidence discipline

- This document records source files and tests observed on the stated branch. It does **not** assert that those tests passed during this review.
- No local test runner was available through the GitHub source-reading operations used for this pass; CI results must be checked separately.
- No code runtime, migration, deployment, merge, or financial operation was executed by this documentation pass.
- Advance each gap only after attaching the exact commit and observed test/CI evidence.